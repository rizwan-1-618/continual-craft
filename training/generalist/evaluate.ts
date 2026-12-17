import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { hash } from '../../benchmark/evidence.ts'
import type { Ranker } from '../../src/generalist.ts'
import { generalistCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint, type OnlineCheckpoint } from '../../src/online-learner.ts'
import { buildingCases, negativeControls } from '../building.ts'
import { measure, summarize } from '../building-experiment.ts'
import { curriculum, stressCases, type Lesson } from '../curriculum.ts'
import { interruptions, reserveCases } from '../revision.ts'
import { readData, solve, type Rule, type Task } from './inventory.ts'
import { productionCases } from './tasks.ts'

const [dir, split, baseline] = process.argv.slice(2)
if (!dir || !baseline || (split !== 'validation' && split !== 'test'))
  throw new Error('Expected output directory, validation|test and baseline v3 path')
const path = (name: string) => join(dir, name + '.json')
const read = <T>(name: string): T => JSON.parse(readFileSync(path(name), 'utf8'))
const dump = (name: string, v: unknown) => writeFileSync(path(name), JSON.stringify(v, null, 2) + '\n', { flag: 'wx' })
const base = readOnlineCheckpoint(baseline)
const training = read<{ runs: { name: string; seed: number; sha256: string; parameters: number }[] }>('training')
const final = split === 'test'
const book = readData<Rule[]>('book')
const tasks = readData<Task[]>(final ? 'test-tasks' : 'val-tasks')
assert(tasks.every(t => !t.path))
const local = productionCases(split)
const held = final ? productionCases('test', true) : []
const checks: Record<string, Lesson[]> = final ? {
  old: curriculum('test'), building: buildingCases('test', 'transfer'), negative: negativeControls(),
  stress: stressCases(), interruption: interruptions('test'), reserve: reserveCases(),
} : {}
const summary = (rows: ReturnType<typeof measure>) => {
  const { wins, cases, steps, cost, extraCrafts, unrelated, wrongTools } = summarize(rows)
  return { wins, cases, steps, cost, extraCrafts, unrelated, wrongTools }
}
function localEval(id: string, state: OnlineCheckpoint) {
  const rows = measure(local, state)
  const unseen = measure(held, state)
  const prior = Object.fromEntries(Object.entries(checks).map(([name, lessons]) => [name, measure(lessons, state)]))
  dump(split + '-' + id + '-orders', { rows, unseen, prior })
  const by = (key: 'task' | 'condition') => {
    const all = rows.concat(unseen)
    return Object.fromEntries([...new Set(all.map(r => r[key]))].sort().map(k =>
      [k, summary(all.filter(r => r[key] === k))]))
  }
  return { local: summary(rows), ...(final ? { held: summary(unseen), goals: by('task'), scenarios: by('condition'),
    checks: Object.fromEntries(Object.entries(prior).map(([key, a]) => [key, summary(a)])) } : {}) }
}
function planning(id: string, net?: Ranker) {
  const rows = tasks.map(t => solve(t, book, net))
  dump(split + '-' + id + '-paths', rows)
  const possible = rows.filter(r => !r.impossible)
  const impossible = rows.filter(r => r.impossible)
  const made = possible.filter(r => r.made).length
  const stopped = impossible.filter(r => r.correct).length
  const immediate = impossible.filter(r => r.correct && r.steps === 1).length
  return { made, possible: possible.length, stopped, impossible: impossible.length, immediate,
    falseStop: possible.filter(r => r.stopped).length, capped: rows.filter(r => !r.stopped && !r.made).length,
    balanced: .5 * (made / possible.length + stopped / impossible.length) }
}

const candidate = path('candidate')
if (existsSync(path(split))) throw new Error('Output already exists')
const source = hash(baseline)
const trainingHash = hash(path('training'))
const select = final ? read<{ family: string; scale: number; source: string; trainingHash: string; checkpoint: string }>('selection') : undefined
if (select) {
  assert.equal(hash(candidate), select.checkpoint)
  assert.equal(select.source, source)
  assert.equal(select.trainingHash, trainingHash)
}
const results: (ReturnType<typeof localEval> & { family: string; seed: number; parameters: number
  scale: number; external: ReturnType<typeof planning> })[] = []
const original = localEval('v3', base)
const greedy = planning('greedy')
console.log('v3', original.local, 'greedy', greedy)
for (const run of training.runs) {
  assert.equal(hash(path(run.name + '.net')), run.sha256)
  const net = read<Ranker>(run.name + '.net')
  const family = run.name.slice(0, run.name.lastIndexOf('-'))
  const external = planning(run.name, net)
  for (const scale of select ? [select.scale] : [.5, 1]) {
    const state = generalistCheckpoint(base, { ...net, scale })
    if (select && family === select.family && run.seed === 17)
      assert.deepEqual(state, readOnlineCheckpoint(candidate))
    const scores = localEval(run.name + '-x' + scale, state)
    results.push({ family, seed: run.seed, parameters: run.parameters + 1704, scale, external, ...scores })
    console.log(run.name, scale, scores.local.wins, scores.local.cost, scores.held?.wins, external.made, external.stopped)
  }
}
dump(split, { split, source, trainingHash, original, greedy, results })
if (!final) {
  const groups = results.filter(r => r.seed === 17).map(({ family, scale, parameters }) => {
    const group = results.filter(r => r.family === family && r.scale === scale)
    const avg = (get: (r: typeof group[number]) => number) => group.reduce((a, r) => a + get(r), 0) / group.length
    return { family, scale, parameters, wins: avg(r => r.local.wins), balanced: avg(r => r.external.balanced),
      cost: avg(r => r.local.cost) }
  })
  groups.sort((a, b) => b.wins - a.wins || b.balanced - a.balanced || a.cost - b.cost ||
    a.parameters - b.parameters || a.scale - b.scale)
  const { family, scale } = groups[0]
  const net = read<Ranker>(family + '-17.net')
  if (existsSync(candidate)) throw new Error('Checkpoint exists')
  saveOnlineCheckpoint(candidate, generalistCheckpoint(base, { ...net, scale }))
  const selection = { family, scale, seed: 17, checkpoint: hash(candidate), source, trainingHash, groups }
  dump('selection', selection)
  console.log(selection)
}
