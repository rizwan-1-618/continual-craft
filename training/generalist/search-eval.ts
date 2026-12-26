import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { csv, hash, json } from '../../benchmark/evidence.ts'
import { validRanker, type Ranker } from '../../src/generalist.ts'
import { createOnlineLearner, readOnlineCheckpoint, saveOnlineCheckpoint, type OnlineCheckpoint } from '../../src/online-learner.ts'
import { buildingCases, negativeControls } from '../building.ts'
import { measure, summarize } from '../building-experiment.ts'
import { curriculum, type Lesson } from '../curriculum.ts'
import { readData, solve, type Rule, type Task } from './inventory.ts'
import { searchCases, searchTeacher } from './search.ts'
import { productionCases } from './tasks.ts'
import { runWorkshop } from '../workshop.ts'

const [dir, dest] = process.argv.slice(2)
const path = (name: string) => join(dir, name + '.json')
const candidate = readOnlineCheckpoint(path('candidate'))
const history = json<{ inputs: Record<string, string>; runs: { name: string; seed: number; sha256: string }[] }>(path('search-training'))
for (const [key, sum] of Object.entries(history.inputs)) assert.equal(hash(join(dir, key)), sum)
const all = history.runs.map(run => {
  assert.equal(hash(path(run.name + '.net')), run.sha256)
  const net = json<Ranker>(path(run.name + '.net'))
  assert.ok(validRanker(net))
  return { family: run.name.split('-')[0], id: run.name, seed: run.seed,
    state: { ...candidate, ranker: { ...net, scale: candidate.ranker!.scale } } }
})
function evaluate(id: string, suite: string, lessons: Lesson[], state?: OnlineCheckpoint) {
  const model = state && createOnlineLearner(state, { learn: false, rules: 'full' })
  let wins = 0, cost = 0, searches = 0, extra = 0, crafts = 0, stalls = 0
  const misses = []
  for (const { spec } of lessons) {
    model?.resetContext()
    let moves = 0
    const result = runWorkshop(spec, model?.choose ?? searchTeacher, row => {
      model?.observe(row)
      moves += Number(row.selected.startsWith('explore_'))
      crafts += Number(row.selected.startsWith('craft_'))
    })
    wins += Number(result.success)
    cost += result.success ? result.steps : spec.limit
    searches += moves
    extra += Math.max(0, moves - spec.reveal!.afterMoves)
    if (!result.success) {
      misses.push(spec.seed)
      if (!moves) stalls++
    }
  }
  if (model) assert.deepEqual(model.snapshot(), state)
  else assert.equal(wins, lessons.length, 'Unsolvable search fixture')
  const row = { id, suite, wins, cases: lessons.length, cost, searches, extra, crafts, stalls, misses }
  console.log(id, suite, wins, cost, searches, stalls)
  return row
}

const val = searchCases('validation')
const validation = [evaluate('original', 'validation', val, candidate),
  ...all.map(r => evaluate(r.id, 'validation', val, r.state))]
const groups = [...new Set(all.map(r => r.family))].map(family => {
  const rows = validation.filter(x => x.id.startsWith(family + '-'))
  assert.equal(rows.length, 3)
  return { family, wins: rows.reduce((s, r) => s + r.wins, 0), cost: rows.reduce((s, r) => s + r.cost, 0) }
})
groups.sort((a, b) => b.wins - a.wins || a.cost - b.cost)
const best = all.find(r => r.seed === 17 && r.family === groups[0].family)!
saveOnlineCheckpoint(path('search-candidate'), best.state)
writeFileSync(path('search-selection'), JSON.stringify({ selected: best.id, groups,
  hash: hash(path('search-candidate')), source: hash(path('candidate')) }, null, 2) + '\n', { flag: 'wx' })
console.log('Validation selection', best.id, groups)
const smaller = readOnlineCheckpoint(path('v3-forward-replay'))
const models = [{ id: 'teacher', state: undefined }, { id: 'original', state: candidate },
  { id: 'v3-trained', state: smaller }, ...all]
const results = [...validation]
for (const transfer of [false, true]) {
  const lessons = searchCases('test', transfer)
  for (const { id, state } of models) results.push(evaluate(id, transfer ? 'transfer' : 'familiar', lessons, state))
}
csv(join(dest, 'search.csv'), results.map(({ misses, ...r }) => ({ ...r, failedSeeds: misses.join(' ') })))
const checks = { production: productionCases('test'), transfer: productionCases('test', true),
  old: curriculum('test'), building: buildingCases('test', 'transfer'), negative: negativeControls() }
const taskList = readData<Task[]>('test-tasks')
const book = readData<Rule[]>('book')
const retention = []
for (const { id, state } of all.filter(r => r.family === best.family)) {
  for (const [suite, lessons] of Object.entries(checks)) {
    const { wins, cases, cost } = summarize(measure(lessons, state))
    retention.push({ id, suite, wins, cases, cost })
  }
  const external = taskList.map(t => solve(t, book, state.ranker))
  for (const impossible of [false, true]) {
    const rows = external.filter(t => t.impossible === impossible)
    retention.push({ id, suite: impossible ? 'impossible' : 'solvable', wins: rows.filter(r => r.correct).length,
      cases: rows.length, cost: rows.reduce((n, r) => n + r.steps, 0) })
  }
}
csv(join(dest, 'search-retention.csv'), retention)
