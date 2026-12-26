// Inspect a decision without starting a server or modifying the input model.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { createOnlineLearner, readOnlineCheckpoint, type OnlineCheckpoint } from '../../src/online-learner.ts'
import { runWorkshop, type WorkshopCase } from '../workshop.ts'
import { productionCases, repairedCases, shortSupply } from './tasks.ts'
import { searchCases } from './search.ts'

export function traceOrder(state: OnlineCheckpoint, spec: WorkshopCase) {
  const model = createOnlineLearner(state, { learn: false, rules: 'full' })
  const steps: { step: number; action: string; result: string; eligible: number; held: number; stored: number | null
    recall: number; offline: number; score: number; delta: Record<string, number> }[] = []
  const result = runWorkshop(spec, model.choose, row => {
    const action = row.candidates.find(a => a.id === row.selected)!
    const info = model.explain(row, action)
    const before = row.before.inventory
    const after = row.after.inventory
    const delta: Record<string, number> = {}
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const change = (after[key] ?? 0) - (before[key] ?? 0)
      if (change) delta[key] = change
    }
    steps.push({ step: steps.length + 1, action: row.selected, result: row.outcome,
      eligible: model.eligible(row).length, held: after[row.objective.item] ?? 0, stored: row.after.stocked,
      recall: info.recallBonus, offline: info.general ?? 0, score: info.total, delta })
    model.observe(row)
  })
  assert.deepEqual(model.snapshot(), state)
  return { result, steps }
}

export function scenario(task: string, condition: string, variant: number) {
  const cases = condition.startsWith('search-')
    ? [...searchCases('test'), ...searchCases('test', true)]
    : [...productionCases('test'), ...productionCases('test', true)]
  const options = cases.filter(x => x.task === task && x.condition === condition)
    .sort((a, b) => a.spec.seed - b.spec.seed)
  if (!options.length) throw new Error('Unknown order or condition. Available goals for ' + condition + ' include ' +
    [...new Set(cases.filter(x => x.condition === condition).map(x => x.task))].sort().join(', '))
  const choice = options[variant]
  if (!choice) throw new Error('Choose --variant 0 through ' + (options.length - 1))
  return shortSupply.has(choice.spec.seed) ? repairedCases().find(x => x.spec.seed === choice.spec.seed)!.spec : choice.spec
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    checkpoint: { type: 'string', multiple: true }, task: { type: 'string', default: 'book' },
    condition: { type: 'string', default: 'search-3' }, variant: { type: 'string', default: '0' },
    trace: { type: 'boolean' },
  } })
  if (!values.checkpoint?.length) throw new Error('Pass --checkpoint PATH once per model to compare')
  const spec = scenario(values.task, values.condition, Number(values.variant))
  console.log('Offline workshop', spec.seed, spec.order, values.condition)
  for (const file of values.checkpoint) {
    const state = readOnlineCheckpoint(file)
    const { result, steps } = traceOrder(state, spec)
    console.log(file, { version: state.version, complete: result.success, attempts: steps.length,
      stored: result.stock[spec.order.item], searches: steps.filter(x => x.action.startsWith('explore_')).length,
      forced: steps.filter(x => x.eligible === 1).length, failures: result.failed })
    if (values.trace) console.table(steps.map(x => ({ ...x, delta: JSON.stringify(x.delta),
      recall: x.recall.toFixed(3), offline: x.offline.toFixed(3), score: x.score.toFixed(3) })))
    else console.log(steps.slice(0, 12).map(x => x.action).join(' → '), steps.length > 12 ? '…' : '')
  }
}
