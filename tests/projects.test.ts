import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { auditPlay } from '../benchmark/free-audit.ts'
import { createOnlineLearner, newOnlineCheckpoint, saveOnlineCheckpoint, workshopCheckpoint } from '../src/online-learner.ts'
import { orderProfile } from '../src/order-policy.ts'
import { createProjects, type ProjectEvent } from '../src/projects.ts'
import type { TrainingObjective, TrainingTransition } from '../src/training-data.ts'
import { buildingTeacher } from '../training/building.ts'
import { runWorkshop } from '../training/workshop.ts'

const view = { sources: ['birch_log'], inventory: {}, tableVisible: true, chestVisible: true, stocked: () => 0 }

function deposit(objective: TrainingObjective): TrainingTransition {
  const { item, quantity } = objective
  const selected = 'store_' + item
  return { segment: 1, phase: 'project', objective, selected, outcome: 'succeeded',
    tableVisible: true, chestVisible: true, nearbyHostiles: 0,
    candidates: [{ id: selected, triedRecently: false, failedRecently: false }],
    before: { inventory: { [item]: 1 }, stocked: quantity - 1, health: 20, hunger: 20 },
    after: { inventory: {}, stocked: quantity, health: 20, hunger: 20 } }
}

test('a proposal uses the observed wood and a completed deposit advances the curriculum', () => {
  const events: ProjectEvent[] = []
  const p = createProjects(e => events.push(e))
  assert.equal(p.select({ ...view, sources: [] }), undefined)
  const start = { ...view, chestVisible: false, tableVisible: false, stocked: () => null }
  const order = p.select(start)!
  assert.ok(order)
  assert.equal(events[0].project.wood, 'birch')
  const result = runWorkshop({ seed: 777, order, wood: 'birch', building: true, table: null, chest: null,
    logs: Array.from({ length: 12 }, (_, i) => [i, 1]), bushes: [], limit: 36 }, buildingTeacher, p.observe)
  assert.ok(result.success)
  assert.deepEqual(events.map(e => e.reason), ['started', 'completed'])
  assert.notEqual(p.select(view)?.item, order.item)
  p.end('respawn')
  assert.equal(events.at(-1)?.reason, 'respawn')
})

test('stock alone, a cancellation or a different order cannot earn a completion', () => {
  const events: ProjectEvent[] = []
  const p = createProjects(e => events.push(e))
  const row = deposit(p.select(view)!)
  p.observe({ ...row, outcome: 'cancelled' })
  p.observe({ ...row, phase: 'help' })
  p.observe({ ...row, objective: { ...row.objective, quantity: 999 } })
  p.observe({ ...row, after: { ...row.after, inventory: row.before.inventory } })
  p.select({ ...view, stocked: () => row.objective.quantity })
  assert.equal(events[1].reason, 'already_stocked')
  assert.equal(events[1].project.steps, 1)
  assert.equal(events.some(e => e.reason === 'completed'), false)
})

test('failure and action budgets stop work and suppress immediate retries', () => {
  for (const [limit, reason] of [[6, 'blocked'], [36, 'budget']] as const) {
    const events: ProjectEvent[] = []
    const p = createProjects(e => events.push(e))
    const state = { ...view, sources: [], inventory: { birch_planks: 3 } }
    const order = p.select(state)!
    assert.equal(order.item, 'birch_slab')
    const row = deposit(order)
    for (let i = 0; i < limit; i++) {
      p.observe({ ...row, selected: 'explore_east', outcome: limit === 6 ? 'failed' : 'succeeded', after: row.before })
    }
    assert.equal(events.at(-1)?.reason, reason)
    for (let i = 0; i < 12; i++) assert.equal(p.select(state), undefined)
    assert.deepEqual(p.select(state), order)
  }
})

for (const frozen of [false, true]) {
  test('open-world audit verifies decisions and rejects forged scores or stock, frozen=' + frozen, async t => {
    const folder = mkdtempSync(join(tmpdir(), 'craft-audit-'))
    t.after(() => rmSync(folder, { recursive: true, force: true }))
    const initial = workshopCheckpoint(newOnlineCheckpoint())
    initial.orderProfile = orderProfile
    saveOnlineCheckpoint(join(folder, 'initial-model.json'), initial)
    writeFileSync(join(folder, 'settings.json'), JSON.stringify({ projects: true, frozen }))
    const model = createOnlineLearner(initial, { learn: !frozen, reserveMaterials: true })
    const events: object[] = [{ event: 'spawn' }]
    const p = createProjects(e => events.push(e))
    const row = deposit(p.select(view)!)
    const { selected, after, outcome, ...context }: TrainingTransition = row
    const scores = context.candidates.map(x => ({ id: x.id, eligible: true, ...model.explain(context, x) }))
    events.push({ event: 'decision', offered: [selected], selected, context, scores, forced: true })
    model.observe(row)
    p.observe(row)
    const end = model.snapshot()
    events.push({ event: 'skill', segment: 1, selected, outcome, after, updates: end.updates,
      position: { x: 1, y: 80, z: 2 }, result: 'stored' }, { event: 'disconnected' })
    saveOnlineCheckpoint(join(folder, 'open-model.json'), end)
    function audit() {
      writeFileSync(join(folder, 'activity.jsonl'), events.map(e => JSON.stringify({ time: '2026-12-16T00:00:00Z', ...e })).join('\n'))
      return auditPlay(folder)
    }
    const result = await audit()
    assert.equal(result.completions, 1)
    assert.equal(result.deposits, 1)
    assert.equal(result.projectActions, 1)
    assert.deepEqual(result.timeline.map(e => e.reason), ['started', 'completed'])
    assert.equal(result.updates, frozen ? 0 : 1)
    scores[0].total++
    await assert.rejects(audit, assert.AssertionError)
    scores[0].total--
    after.stocked = 0
    await assert.rejects(audit, assert.AssertionError)
  })
}
