// Exercise the original frozen conditions in the skill simulator. Never call
// the live runner or write to its ledgers, even when a live result is missing.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { csv, hash, json, lines, type Result } from '../benchmark/evidence.ts'
import { transferSchedule, type TransferEntry } from '../benchmark/transfer.ts'
import type { Coordinates } from '../src/benchmark-protocol.ts'
import { createOnlineLearner, readOnlineCheckpoint } from '../src/online-learner.ts'
import { loadRecoveryPlanner } from '../src/recovery-model.ts'
import { chooseRuleAction } from '../src/rule-planner.ts'
import { runWorkshop, type Point, type Policy, type WorkshopCase } from './workshop.ts'

const study = '.learning/experiments/transfer-cbaPyT'
const manifest = json<{ plan: TransferEntry[]; recoverySha256: string }>(join(study, 'plan.json'))
assert.deepEqual(manifest.plan, transferSchedule())
const scored = lines<Result>(join(study, 'pause-111/results.jsonl'))
assert.deepEqual(scored.map(r => r.id), manifest.plan.slice(0, 111).map(e => e.id))
const recovery = join(study, 'recovery-model.json')
assert.equal(hash(recovery), manifest.recoverySha256)
const learned = loadRecoveryPlanner(recovery)
const rule: Policy = c => chooseRuleAction(c.candidates.map(x => ({ ...x, description: x.id })),
  c.candidates.filter(x => x.triedRecently).map(x => ({ action: x.id, result: x.failedRecently ? 'Failed' : 'Done' })),
  { item: c.objective.item, project: c.phase === 'project', inventory: c.before.inventory,
    craftingTable: c.tableVisible ? 'table' : undefined })?.id

function simulate(e: TransferEntry) {
  const { course, seed, task, arm, branch, stage } = e
  const point = ([x, , z]: Coordinates): Point => [x, z]
  const tools = task === 'wooden_tools'
  const spec: WorkshopCase = {
    seed, wood: 'oak', order: { item: course.item, quantity: course.quantity }, limit: 48,
    chest: point(course.chest), table: tools ? point(course.table) : null,
    logs: [-5, -3, 5].flatMap(z => [3, 5, 7, 9].map((x): Point => [-course.direction * x, z])),
    bushes: course.berryPatch.map(point), help: { item: 'oak_log', quantity: 1 },
    movedTable: tools ? point(course.alternate) : undefined,
    movedBushes: tools ? undefined : course.alternateBerryPatch.map(point),
  }
  if (arm === 'learned' || arm === 'rule_based') return runWorkshop(spec, arm === 'learned' ? learned : rule)
  const path = join(study, [branch, stage, arm].join('-') + '.json')
  const initial = readOnlineCheckpoint(path)
  const policy = createOnlineLearner(initial, { learn: false })
  const result = runWorkshop(spec, policy.choose, policy.observe)
  assert.deepEqual(policy.snapshot(), initial)
  return result
}

const results = manifest.plan.filter(e => e.arm !== 'adapt').map(e => {
  const { success, steps, stock, received, extraCrafts, wrongTools } = simulate(e)
  return { id: e.id, seed: e.seed, task: e.task, arm: e.arm, branch: e.branch, stage: e.stage, repeat: e.repeat,
    livePendingAt111: !scored.some(r => r.id === e.id), simulatedSuccess: success, steps,
    simulatedStock: stock[e.course.item], received, extraCrafts, wrongTools }
})
assert.equal(results.length, 128)
assert.equal(results.filter(r => r.livePendingAt111).length, 25)
mkdirSync('benchmark/results/offline', { recursive: true })
csv('benchmark/results/offline/transfer-simulation.csv', results)
console.log('Simulated skill outcomes only. Paper trials unchanged.')
for (const task of ['wooden_tools', 'berry_harvest']) {
  const rows = results.filter(r => r.task === task)
  console.log(task, rows.filter(r => r.simulatedSuccess).length, '/', rows.length,
    'including', rows.filter(r => r.livePendingAt111).length, 'pending live conditions')
}
