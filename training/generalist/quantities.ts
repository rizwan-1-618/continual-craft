import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { csv, hash, json } from '../../benchmark/evidence.ts'
import { type Ranker, validRanker } from '../../src/generalist.ts'
import { generalistCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint } from '../../src/online-learner.ts'
import { measure } from '../building-experiment.ts'
import { digest } from '../general.ts'
import { challenge } from './challenge.ts'
import { readData, solve, type Rule, type Task } from './inventory.ts'
import { productionCases } from './tasks.ts'

const [original, dir, baseline, dest] = process.argv.slice(2)
const book = readData<Rule[]>('book')
const tests = readData<Task[]>('test-tasks')
const fixtures = challenge(book, [...readData<Task[]>('train-tasks'), ...readData<Task[]>('val-tasks'), ...tests])
const challengeHash = digest(fixtures)
const out = (name: string) => join(dir, name + '.json')
const emit = (name: string, data: unknown) => writeFileSync(out(name), JSON.stringify(data) + '\n', { flag: 'wx' })
emit('challenge', fixtures)
const previous = readOnlineCheckpoint(baseline)
assert.equal(hash(baseline), json<{ source: string }>(join(original, 'selection.json')).source)
type Run = { name: string; sha256: string; seed: number }
function network(folder: string, name: string) {
  const path = join(folder, name + '.net.json')
  const entry = json<{ runs: Run[] }>(join(folder, 'training.json')).runs.find(r => r.name === name)
  assert.equal(hash(path), entry?.sha256)
  const net = json<Ranker>(path)
  assert.ok(validRanker(net))
  return net
}
const rows: Record<string, unknown>[] = []
function evaluate(arm: string, reserve: boolean, net?: Ranker, originalSplit = true) {
  const solved = fixtures.map(t => solve(t, book, net, reserve))
  const diag = originalSplit ? tests.map(t => solve(t, book, net, reserve)) : []
  emit(arm, { solved, diag })
  const result: Record<string, unknown> = { arm, reserve }
  for (const name of ['mixed', 'chain', 'short', 'diagnostic']) {
    const group = name === 'diagnostic' ? diag : solved.filter(r => r.id.startsWith(name + '-'))
    if (!group.length) continue
    result[name] = group.filter(r => r.correct).length
    result[name + 'N'] = group.length
    result[name + 'Immediate'] = group.filter(r => r.stopped && r.steps === 1).length
    result[name + 'Cap'] = group.filter(r => !r.stopped && !r.made).length
  }
  result.solved = diag.length ? diag.filter(r => !r.impossible && r.made).length : undefined
  result.stopped = diag.length ? diag.filter(r => r.impossible && r.correct).length : undefined
  result.challengeHash = challengeHash
  result.weights = net ? digest(net) : undefined
  rows.push(result)
  console.log(arm, result.mixed, result.chain, result.short, result.solved, result.stopped)
}
evaluate('greedy-types', false)
evaluate('greedy-counts', true)
const sets = [...productionCases('test'), ...productionCases('test', true)]
for (const seed of [17, 43, 91]) {
  const id = 'large-mixed-' + seed
  const local = 'large-local-' + seed
  const net = network(original, id)
  assert.deepEqual(network(original, local), network(dir, local))
  evaluate('original-' + seed, false, net)
  evaluate('projection-' + seed, true, net)
  const refit = network(dir, id)
  evaluate('refit-' + seed, true, refit)
  const state = generalistCheckpoint(previous, refit)
  const retained = measure(sets, state)
  rows.at(-1)!.localWins = retained.filter(x => x.success).length
  rows.at(-1)!.localCost = retained.reduce((s, x) => s + x.cost, 0)
  if (seed === 17) {
    saveOnlineCheckpoint(out('followup'), state)
    evaluate('local-only-counts', true, network(original, local))
    evaluate('small-counts', true, network(dir, 'small-mixed-17'))
    evaluate('small-types', false, network(original, 'small-mixed-17'))
  }
}
csv(join(dest, 'quantities.csv'), rows)
