import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createOnlineLearner, readOnlineCheckpoint } from '../src/online-learner.ts'
import type { DecisionContext, TrainingTransition } from '../src/training-data.ts'
import type { ProjectEvent } from '../src/projects.ts'
import { hash, json, lines } from './evidence.ts'
import { auditObservation } from './session-evidence.ts'

type Event = ProjectEvent | { event: 'spawn' | 'death' | 'disconnected' } |
  { event: 'decision'; context: DecisionContext; offered: string[]; selected?: string; scores: unknown; forced: boolean } |
  ({ event: 'skill'; updates: number } & Pick<TrainingTransition, 'selected' | 'after' | 'outcome' | 'segment'>)

// Recompute the winner, eligibility, scores and all weight updates from the
// recorded observations. An interrupted skill may lack a completion row.
export function auditPlay(folder: string) {
  const initial = readOnlineCheckpoint(join(folder, 'initial-model.json'))
  const { projects, frozen, seed, duration, recentMemory = false } = json<{
    projects: boolean; frozen: boolean; seed?: string; duration?: number; recentMemory?: boolean
  }>(join(folder, 'settings.json'))
  assert.equal(typeof projects, 'boolean')
  assert.equal(typeof frozen, 'boolean')
  assert.equal(typeof recentMemory, 'boolean')
  assert.ok(!(recentMemory && frozen))
  const { summary, actions } = auditObservation(folder, initial, frozen)
  const model = createOnlineLearner(initial, { learn: !frozen, reserveMaterials: projects, recentMemory })
  const events = lines<Event>(join(folder, 'activity.jsonl'))
  let pending: Extract<Event, { event: 'decision' }> | undefined
  let completions = 0, decisions = 0, forced = 0, replayed = 0, proposals = 0, stopped = 0
  let claimed: ProjectEvent['project'] | undefined
  let active: ProjectEvent['project'] | undefined
  const timeline: { item: string; quantity: number; reason: ProjectEvent['reason']; steps: number }[] = []
  let projectActions = 0, deposits = 0
  for (const e of events) {
    if (e.event === 'spawn' || e.event === 'disconnected' || e.event === 'death') {
      pending = undefined
      if (e.event === 'disconnected') active = undefined
      model.resetContext()
    } else if (e.event === 'project') {
      assert.ok(projects)
      const { item, quantity, steps } = e.project
      timeline.push({ item, quantity, steps, reason: e.reason })
      if (e.reason === 'started') {
        assert.equal(active, undefined)
        active = e.project
        proposals++
      } else {
        assert.equal(e.project.item, active?.item)
        assert.equal(e.project.quantity, active?.quantity)
        if (e.reason === 'completed') {
          assert.ok(pending && !claimed)
          claimed = e.project
        }
        active = undefined
      }
    } else if (e.event === 'decision') {
      const c = e.context
      assert.equal(claimed, undefined)
      if (c.objective.item !== 'free_play') {
        assert.ok(projects && active)
        assert.deepEqual(c.objective, { item: active.item, quantity: active.quantity })
        assert.ok(c.before.hunger >= 14 && !c.nearbyHostiles)
        assert.deepEqual(c.candidates.map(x => x.id), e.offered)
      }
      const eligible = new Set(model.eligible(c).map(x => x.id))
      assert.ok(c.candidates.every(x => e.offered.includes(x.id)))
      assert.equal(model.choose(c), e.selected)
      assert.equal(e.forced, eligible.size === 1)
      assert.deepEqual(e.scores, c.candidates.map(x => ({
        id: x.id, eligible: eligible.has(x.id), ...model.explain(c, x),
      })))
      decisions++
      if (e.forced) forced++
      if (!e.selected) stopped++
      pending = e.selected ? e : undefined
    } else if (e.event === 'skill') {
      assert.ok(pending)
      assert.equal(pending.selected, e.selected)
      assert.equal(pending.context.segment, e.segment)
      const row = { ...pending.context, selected: e.selected, outcome: e.outcome, after: e.after }
      if (row.objective.item !== 'free_play') {
        projectActions++
        const item = row.objective.item
        if (e.selected === 'store_' + item && e.outcome === 'succeeded') {
          assert.ok(row.before.stocked !== null && e.after.stocked !== null)
          assert.equal(e.after.stocked - row.before.stocked, 1)
          assert.equal((row.before.inventory[item] ?? 0) - (row.after.inventory[item] ?? 0), 1)
          deposits++
        }
      }
      if (claimed) {
        const { item, quantity } = claimed
        assert.equal(row.objective.item, item)
        assert.equal(row.objective.quantity, quantity)
        assert.equal(e.selected, 'store_' + item)
        assert.equal(e.outcome, 'succeeded')
        assert.equal(e.after.stocked, quantity)
        assert.ok(row.before.stocked !== null && row.before.stocked < quantity &&
          (row.before.inventory[item] ?? 0) > (e.after.inventory[item] ?? 0))
        completions++
        claimed = undefined
      }
      model.observe(row)
      replayed++
      pending = undefined
    }
  }
  assert.equal(claimed, undefined)
  assert.equal(replayed, summary.actions)
  assert.deepEqual(model.snapshot(), readOnlineCheckpoint(join(folder, 'open-model.json')))
  return { projects, frozen, recentMemory, seed, duration, decisions, forced, stopped, proposals, completions, replayed,
    projectActions, deposits, timeline, failedSkills: actions.filter(a => a.outcome === 'failed').map(a => a.action),
    initialSha256: hash(join(folder, 'initial-model.json')), activitySha256: hash(join(folder, 'activity.jsonl')),
    ...summary }
}

if (import.meta.main) {
  const name = process.argv[2] ?? ''
  assert.match(name, /^session-[a-zA-Z0-9]{6}$/)
  console.log(JSON.stringify(auditPlay(join('.learning/open-world', name)), null, 2))
}
