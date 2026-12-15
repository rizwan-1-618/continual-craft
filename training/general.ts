// Fine-tune a private copy of the baseline. A full epoch sees every training
// case once. Keep the earliest checkpoint among tied validation scores.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { EvaluationControls } from '../src/benchmark-protocol.ts'
import { commonExperiences } from '../benchmark/diagnostics.ts'
import { changeInWeights } from '../benchmark/transfer.ts'
import { hash } from '../benchmark/evidence.ts'
import {
  createOnlineLearner, defaultOnlineCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint, type OnlineCheckpoint,
} from '../src/online-learner.ts'
import { curriculum, demonstrate, type Lesson } from './curriculum.ts'
import { runWorkshop, shuffle } from './workshop.ts'

export const candidatePath = '.learning/general-model.json'
export const output = 'benchmark/results/offline'
export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export function evaluate(lessons: Lesson[], state?: OnlineCheckpoint,
  { recall = true, history = true, rules }: { recall?: boolean; history?: boolean; rules?: EvaluationControls['rules'] } = {}) {
  const policy = state && createOnlineLearner(state, { learn: false, recall, rules })
  const rows = lessons.map(({ spec, task, condition }) => {
    policy?.resetContext()
    // With no persistent updates, skipping observation only clears the learner's
    // history. The workshop still tracks recent failures for the retry rule.
    const result = runWorkshop(spec, policy?.choose ?? demonstrate, history ? policy?.observe : undefined)
    const { stock, inventory, ...stats } = result
    return { seed: spec.seed, task, condition, wood: spec.wood, quantity: spec.order.quantity,
      target: spec.order.item, stocked: stock[spec.order.item], held: inventory[spec.order.item] ?? 0,
      second: spec.next?.item, secondStock: spec.next && (stock[spec.next.item] ?? 0),
      receiptTarget: spec.help?.quantity ?? 0, ...stats }
  })
  if (policy) assert.deepEqual(policy.snapshot(), state, 'Evaluation changed the checkpoint')
  return rows
}

export type Score = ReturnType<typeof evaluate>[number]
export function totals(rows: Score[]) {
  const sum = (f: (row: Score) => number) => rows.reduce((n, r) => n + f(r), 0)
  return { cases: rows.length, successes: rows.filter(r => r.success).length, steps: sum(r => r.steps),
    extraCrafts: sum(r => r.extraCrafts), wrongTools: sum(r => r.wrongTools),
    helpCases: rows.filter(r => r.receiptTarget).length,
    delivered: rows.filter(r => r.receiptTarget && r.received === r.receiptTarget).length }
}

export function fit(initial: OnlineCheckpoint, train: Lesson[], validation: Lesson[], epochs: number) {
  const seeds = new Set([...train, ...validation].map(l => l.spec.seed))
  assert.equal(seeds.size, train.length + validation.length, 'Duplicate case or validation leakage')
  assert.ok(train.length && validation.length && Number.isInteger(epochs) && epochs > 0)
  const learner = createOnlineLearner(initial)
  const history = []
  let selected = initial, best = 0
  for (let epoch = 0; epoch <= epochs; epoch++) {
    let failures = 0
    if (epoch > 0) {
      for (const { spec } of shuffle([...train], 395 + epoch)) {
        learner.resetContext()
        const result = runWorkshop(spec, demonstrate, row => learner.observe(row, 'demonstration'))
        assert.ok(result.success, 'Infeasible demonstration ' + spec.seed)
        failures += result.failed
      }
    }
    const state = learner.snapshot()
    const scores = totals(evaluate(validation, state))
    history.push({ epoch, updates: state.updates, demonstrationFailures: failures, ...scores })
    if (scores.successes > history[best].successes ||
        (scores.successes === history[best].successes && scores.steps < history[best].steps)) {
      selected = state
      best = epoch
    }
  }
  return { selected, best, history }
}

if (import.meta.main) {
  const base = hash(defaultOnlineCheckpoint)
  const initial = readOnlineCheckpoint(defaultOnlineCheckpoint)
  const train = curriculum('train'), validation = curriculum('validation')
  const { selected, best, history } = fit(initial, train, validation, 4)
  assert.ok(best > 0, 'No validation improvement')
  assert.equal(hash(defaultOnlineCheckpoint), base)
  if (existsSync(candidatePath)) {
    assert.equal(digest(readOnlineCheckpoint(candidatePath)), digest(selected),
      'A different candidate already exists. Preserve it before writing a new model.')
  } else saveOnlineCheckpoint(candidatePath, selected)
  assert.equal(digest(readOnlineCheckpoint(candidatePath)), digest(selected))
  const report = {
    base, candidate: hash(candidatePath), trainSha256: digest(train), validationSha256: digest(validation),
    trainCases: train.length, validationCases: validation.length,
    weights: changeInWeights(initial, selected), originalExamples: commonExperiences(initial, selected),
    selectedEpoch: best, newUpdates: selected.updates - initial.updates, memory: selected.memory.length, history,
  }
  mkdirSync(output, { recursive: true })
  writeFileSync(join(output, 'training.json'), JSON.stringify(report, null, 2) + '\n')
  console.table(history)
  console.log(candidatePath, report.candidate, 'epoch', best)
}
