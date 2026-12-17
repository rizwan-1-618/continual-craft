import assert from 'node:assert/strict'
import { join } from 'node:path'
import { csv, hash, json } from '../../benchmark/evidence.ts'
import type { Ranker } from '../../src/generalist.ts'
import { createOnlineLearner, readOnlineCheckpoint, saveOnlineCheckpoint } from '../../src/online-learner.ts'
import { measure, summarize } from '../building-experiment.ts'
import { curriculum } from '../curriculum.ts'
import { searchCases, searchTeacher } from './search.ts'
import { productionCases } from './tasks.ts'
import { runWorkshop } from '../workshop.ts'

const [dir, dest] = process.argv.slice(2)
const path = (name: string) => join(dir, name + '.json')
const first = readOnlineCheckpoint(path('v3-forward-replay'))
const learner = createOnlineLearner(first, { replay: true })
for (const { spec } of searchCases('train')) {
  learner.resetContext()
  assert.ok(runWorkshop(spec, searchTeacher, row => learner.observe(row, 'demonstration')).success)
}
const trained = learner.snapshot()
saveOnlineCheckpoint(path('v3-search'), trained)
const models = [{ id: 'v3-search', state: trained }]
const candidate = readOnlineCheckpoint(path('candidate'))
for (const { name, sha256 } of json<{ name: string; sha256: string }[]>(path('compact-training'))) {
  const file = path(name + '.net')
  assert.equal(hash(file), sha256)
  const ranker = json<Ranker>(file)
  models.push({ id: name, state: { ...candidate, ranker } })
}
const suites = { validation: searchCases('validation'), familiar: searchCases('test'),
  transfer: searchCases('test', true), prior: [...productionCases('test'), ...productionCases('test', true)],
  old: curriculum('test') }
const rows = []
for (const { id, state } of models) {
  for (const [suite, cases] of Object.entries(suites)) {
    const stats = summarize(measure(cases, state))
    rows.push({ id, suite, wins: stats.wins, cases: stats.cases, cost: stats.cost, digest: stats.digest })
    console.log(id, suite, stats.wins, stats.cases, stats.cost)
  }
}
csv(join(dest, 'search-size.csv'), rows)
