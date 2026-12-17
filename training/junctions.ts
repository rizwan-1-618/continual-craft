// Same abstract three-way junction as the original online acquisition test.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { csv, hash } from '../benchmark/evidence.ts'
import { createOnlineLearner, newOnlineCheckpoint, neutralCompass, readOnlineCheckpoint,
  saveOnlineCheckpoint, type OnlineCheckpoint } from '../src/online-learner.ts'
import type { DecisionContext, TrainingTransition } from '../src/training-data.ts'
import { measure } from './building-experiment.ts'
import { curriculum } from './curriculum.ts'

export const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
export const routes = ['explore_north', 'explore_east', 'explore_south']
const goals = ['sweet_berries', 'wooden_pickaxe', 'oak_log']
export function context(task = 0, rotate = 0): DecisionContext {
  const help = task === 2
  return {
    segment: 1, phase: help ? 'help' : 'project', objective: { item: goals[task], quantity: 1 },
    before: { inventory: {}, stocked: help ? null : 0, health: 20, hunger: 20 },
    tableVisible: false, chestVisible: true, nearbyHostiles: 0,
    candidates: [...routes.slice(rotate), ...routes.slice(0, rotate)]
      .map(id => ({ id, distance: 14, triedRecently: false, failedRecently: false })),
  }
}

export function attempt(c: DecisionContext, selected: string, success: boolean): TrainingTransition {
  return { ...c, selected, outcome: success ? 'succeeded' : 'failed',
    after: success ? { ...c.before, inventory: { [c.objective.item]: 1 } } : c.before }
}

// Each run gets its own copy. Probe the same checkpoint twice, with
// memory retrieval disabled or enabled, without learning from the probes.
export function junctions(initial: OnlineCheckpoint, replay: boolean, recentMemory: boolean) {
  const prior = curriculum('test')
  const scores = [false, true].map(recall => ({
    replay, recentMemory, recall, acquired: 0, currentChecks: 0, priorCorrect: 0, priorChecks: 0, lost: 0, recovered: 0,
    byGoal: [0, 0, 0], byRoute: [0, 0, 0],
  }))
  let successes = 0, admissions = 0, run = 0, oldWins = 0, oldCases = 0
  for (const assignment of orders) for (const order of orders) {
    const learner = createOnlineLearner(initial, { replay, recentMemory, guard: false })
    const acquired = scores.map(() => new Set<number>())
    for (const [stage, task] of order.entries()) {
      for (let i = 0; i < 32; i++) {
        learner.resetContext()
        const c = context(task, i % 3)
        const selected = learner.choose(c)!
        const success = selected === routes[assignment[task]]
        successes += Number(success)
        learner.observe(attempt(c, selected, success))
      }
      const saved = learner.snapshot()
      assert.equal(saved.updates, initial.updates + 32 * (stage + 1))
      if (stage === 2) admissions += saved.memory.filter(x => !initial.memory.some(e =>
        e.x.every((v, i) => v === x.x[i]))).length
      for (const [j, score] of scores.entries()) {
        const probe = createOnlineLearner(saved, { learn: false, guard: false, recall: score.recall })
        for (const seen of order.slice(0, stage + 1)) {
          const correct = routes.every((_, rotation) => probe.choose(context(seen, rotation)) === routes[assignment[seen]])
          if (seen === task) {
            score.currentChecks++
            score.acquired += Number(correct)
            score.byGoal[seen] += Number(correct)
            score.byRoute[assignment[seen]] += Number(correct)
            if (correct) acquired[j].add(task)
          } else {
            score.priorChecks++
            score.priorCorrect += Number(correct)
            if (!correct && acquired[j].has(seen)) score.lost++
            if (correct && !acquired[j].has(seen)) score.recovered++
          }
        }
      }
    }
    // Score each older case exactly once per arm. The same 18 checks
    // follow each order/assignment pair in all arms. Retrieval is on.
    const subset = prior.filter((_, i) => i % (orders.length ** 2) === run)
    run++
    const previous = measure(subset, learner.snapshot())
    oldCases += previous.length
    oldWins += previous.filter(row => row.success).length
  }
  assert.equal(oldCases, prior.length)
  return scores.map(({ byGoal, byRoute, ...score }) => ({ ...score, oldWins, oldCases, trainingWins: successes,
    trainingAttempts: orders.length ** 2 * 96, novelFinalSlots: admissions, runs: orders.length ** 2,
    acquiredBerries: byGoal[0], acquiredPickaxe: byGoal[1], acquiredLog: byGoal[2],
    acquiredNorth: byRoute[0], acquiredEast: byRoute[1], acquiredSouth: byRoute[2] }))
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { from: { type: 'string' }, control: { type: 'string' },
    'neutral-start': { type: 'boolean', default: false } } })
  if (!values.from) throw new Error('Specify --from PATH and optionally --control PATH')
  mkdirSync('.benchmark', { recursive: true })
  const output = mkdtempSync('.benchmark/junctions-')
  const rows = []
  for (const [name, file] of [['untrained', undefined], ['candidate', values.from], ['control', values.control]] as const) {
    if (!file && name === 'control') continue
    const source = file ? readOnlineCheckpoint(file) : newOnlineCheckpoint()
    const sha = file ? hash(file) : undefined
    const before = structuredClone(source)
    const initial = values['neutral-start'] ? neutralCompass(source) : source
    const checkpoint = join(output, name + '.json')
    if (values['neutral-start'] && file) saveOnlineCheckpoint(checkpoint, initial)
    const tested = values['neutral-start'] && file ? hash(checkpoint) : sha
    const snapshot = structuredClone(initial)
    for (const replay of [false, true]) for (const recent of [false, true]) {
      for (const score of junctions(initial, replay, recent)) rows.push({ name, ...score, sha, neutral: values['neutral-start'], tested })
    }
    assert.deepEqual(source, before)
    assert.deepEqual(initial, snapshot)
    if (file) assert.equal(hash(file), sha)
  }
  csv(join(output, 'junctions.csv'), rows)
  console.table(rows.map(({ name, replay, recentMemory, recall, acquired, priorCorrect, lost, oldWins }) =>
    ({ name, replay, recentMemory, recall, acquired, priorCorrect, lost, oldWins })))
  console.log('Junction results:', output)
}
