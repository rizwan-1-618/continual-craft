import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { csv, hash, json } from '../../benchmark/evidence.ts'
import { createOnlineLearner, readOnlineCheckpoint, type OnlineCheckpoint } from '../../src/online-learner.ts'
import { featureMenu, rank } from '../../src/generalist.ts'
import { buildingTeacher } from '../building.ts'
import { measure } from '../building-experiment.ts'
import { runWorkshop } from '../workshop.ts'
import { productionCases, repairedCases, shortSupply } from './tasks.ts'
import type { solve } from './inventory.ts'

const [dir, baseline, dest] = process.argv.slice(2)
if (!dir || !baseline || !dest) throw new Error('Expected run directory, v3 file and export directory')
const from = (key: string) => join(dir, key + '.json')
const to = (key: string) => join(dest, key + '.csv')
mkdirSync(dest, { recursive: true })
const prior = readOnlineCheckpoint(baseline)
const candidate = readOnlineCheckpoint(from('candidate'))
const selection = json<{ source: string; checkpoint: string; family: string; scale: number; seed: number;
  groups: Record<string, unknown>[]; trainingHash: string }>(from('selection'))
assert.equal(hash(baseline), selection.source)
assert.equal(hash(from('candidate')), selection.checkpoint)
assert.equal(hash(from('training')), selection.trainingHash)
const { family, scale, seed } = selection
const chosen = family + '-' + seed
type Row = ReturnType<typeof measure>[number]
type Inventory = ReturnType<typeof solve>
type Rows = { rows: Row[]; unseen: Row[]; prior: Record<string, Row[]> }
const orders = (id: string) => json<Rows>(from('test-' + id + '-orders'))
const planning = (id: string) => json<Inventory[]>(from('test-' + id + '-paths'))
const training = json<{ runs: { name: string; parameters: number; sha256: string }[] }>(from('training'))
const old = orders('v3')
const greedy = planning('greedy')
const sum = (a: Row[], key: 'cost' | 'steps') => a.reduce((s, r) => s + r[key], 0)
const pair = (id: string, suite: string, a: Row[], b: Row[]) => {
  assert.deepEqual(a.map(x => x.seed), b.map(x => x.seed))
  return { id, suite, cases: a.length, wins: b.filter(x => x.success).length, cost: sum(b, 'cost'), steps: sum(b, 'steps'),
    gainedVsV3: b.filter((x, i) => x.success && !a[i].success).length,
    lostVsV3: b.filter((x, i) => !x.success && a[i].success).length,
    equalWins: b.filter((x, i) => x.success && a[i].success).length }
}
const recap = (id: string, b: Rows) => [
  pair(id, 'production', old.rows, b.rows), pair(id, 'transfer', old.unseen, b.unseen),
  pair(id, 'feasible_transfer', old.unseen.filter(x => !shortSupply.has(x.seed)), b.unseen.filter(x => !shortSupply.has(x.seed))),
  ...Object.keys(old.prior).map(k => pair(id, k, old.prior[k], b.prior[k])),
]
const orderResults = recap('v3', old)
function inventory(id: string, b: Inventory[]) {
  assert.deepEqual(greedy.map(x => x.id), b.map(x => x.id))
  const possible = b.filter(x => !x.impossible)
  const impossible = b.filter(x => x.impossible)
  return { id, possible: possible.length, solved: possible.filter(x => x.made).length,
    impossible: impossible.length, stopped: impossible.filter(x => x.correct).length,
    immediate: impossible.filter(x => x.correct && x.steps === 1).length,
    falseImmediate: possible.filter(x => x.steps === 1 && x.stopped).length,
    capped: b.filter(x => !x.made && !x.stopped).length,
    gainedVsGreedy: b.filter((x, i) => x.correct && !greedy[i].correct).length,
    lostVsGreedy: b.filter((x, i) => !x.correct && greedy[i].correct).length }
}
const inventories = [inventory('greedy', greedy)]
for (const { name, sha256 } of training.runs) {
  assert.equal(sha256, hash(from(name + '.net')))
  orderResults.push(...recap(name, orders(name + '-x' + scale)))
  inventories.push(inventory(name, planning(name)))
}
const selected = orders(chosen + '-x' + scale)
const all = (b: Rows) => b.rows.concat(b.unseen)
const groups = (key: 'task' | 'condition') => [...new Set(all(old).map(r => r[key]))].sort().flatMap(value => {
  const rows = (b: Rows) => all(b).filter(r => r[key] === value)
  return [pair('v3', value, rows(old), rows(old)), pair(chosen, value, rows(old), rows(selected))]
})
csv(to('orders'), orderResults)
csv(to('planning'), inventories)
csv(to('goals'), groups('task'))
csv(to('conditions'), groups('condition'))
csv(to('validation'), selection.groups)
csv(to('hashes'), [{ id: 'v3', sha256: selection.source }, { id: 'v4', sha256: selection.checkpoint },
  { id: 'training', sha256: selection.trainingHash }, { id: 'menus', sha256: hash(join(dir, 'train.jsonl')) },
  ...training.runs.map(({ name, sha256 }) => ({ id: name, sha256 }))])

// Keep all typed skills available in the unguarded arms. Even these
// arms rely on the simulator to expose executable actions.
const lessons = [...productionCases('test'), ...productionCases('test', true)]
function audit(label: string, state?: OnlineCheckpoint, guard = true, recall = true, reserve = false) {
  const learner = state && createOnlineLearner(state, { learn: false, rules: 'full', guard, recall, reserveMaterials: reserve })
  let decisions = 0, forced = 0, stopped = 0, cost = 0, wins = 0
  const outcome = lessons.map(({ spec }) => {
    learner?.resetContext()
    const r = runWorkshop(spec, c => {
      if (learner) {
        const n = learner.eligible(c).length
        if (n === 1) forced++
        if (n === 0) stopped++
        decisions++
        return learner.choose(c)
      }
      if (label === 'teacher') return buildingTeacher(c)
      const scores = featureMenu(c).map(row => rank(candidate.ranker!, row))
      decisions++
      return c.candidates[scores.indexOf(Math.max(...scores))].id
    }, row => learner?.observe(row))
    cost += r.success ? r.steps : spec.limit
    wins += Number(r.success)
    return r.success
  })
  if (learner) assert.deepEqual(learner.snapshot(), state)
  if (label === 'v3' || label === 'v4') assert.deepEqual(outcome,
    all(label === 'v3' ? old : selected).map(x => x.success))
  const repaired = measure(repairedCases(), state).filter(x => x.success).length
  return { label, cases: lessons.length, wins, cost, decisions, forced, stopped,
    repairedFullControl: ['teacher', 'v3', 'v4'].includes(label) ? repaired : undefined }
}
const arms = [audit('teacher'), audit('v3', prior), audit('v4', candidate),
  audit('v3_unguarded', prior, false), audit('v4_unguarded', candidate, false),
  audit('v4_no_recall', candidate, true, false), audit('v4_reservation', candidate, true, true), audit('offline_head_only')]
csv(to('attribution'), arms)
console.table(arms)
