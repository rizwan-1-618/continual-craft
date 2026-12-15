import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createOnlineLearner, readOnlineCheckpoint, type OnlineCheckpoint } from '../src/online-learner.ts'
import { orderProfile } from '../src/order-policy.ts'
import { inspectTrajectory } from './diagnostics.ts'
import { csv, hash, json, lines, summarizeRun, type Result, type Row } from './evidence.ts'
import { courseFor } from './scenarios.ts'

const name = process.argv[2] ?? ''
if (!/^spectator-[a-zA-Z0-9]{6}$/.test(name)) throw new Error('Supply the local session name, e.g. spectator-XXXXXX')
const folder = join('.benchmark', name)
const training = json<{ base: string; candidate: string; revision: string }>('benchmark/results/revision/training.json')
const fingerprints = { T0: training.base, General: training.candidate, Revised: training.revision,
  Controller: hash(join(folder, 'controller.json')) }
type Arm = keyof typeof fingerprints
type Case = Pick<Result, 'task' | 'seed' | 'scenario'> & { arm: Arm }
const { plan, budgetSeconds, worldSeed, port } = json<{ plan: Case[]; budgetSeconds: number; worldSeed: number; port: number }>(
  join(folder, 'plan.json'))
assert.equal(budgetSeconds, 150)
assert.equal(worldSeed, 201)
assert.equal(port, 25570)
assert.equal(plan.length, 12)
for (const seed of [201, 202, 203]) {
  const matches = plan.filter(p => p.seed === seed)
  assert.deepEqual(matches.map(x => x.arm).sort(), Object.keys(fingerprints).sort())
  assert.ok(matches.every(x => x.task === matches[0].task && x.scenario === matches[0].scenario))
}
const general = readOnlineCheckpoint('.learning/general-model.json')
assert.equal(hash('.learning/general-model.json'), training.candidate)
assert.deepEqual(readOnlineCheckpoint(join(folder, 'controller.json')), { ...general, orderProfile })
const revised = readOnlineCheckpoint('.learning/general-revised.json')
assert.equal(hash('.learning/general-revised.json'), training.revision)

// Replay the recorded menus, never substitute a proposed choice into later history.
// The access goal runs in Minecraft and cannot be evaluated by a menu replay.
const choices: Record<string, unknown>[] = []
function compareMenus(index: string, arm: Arm, state: OnlineCheckpoint, rows: Row[]) {
  const variants: OnlineCheckpoint[] = [state, general, { ...general, orderProfile }, revised]
  const [actual, old, controller, revision] = variants.map(model => createOnlineLearner(model, { learn: false }))
  let single = 0, filteredToOne = 0, ruleDifferences = 0, retrainingDifferences = 0
  let covered = 0, blockedStores = 0, blockedExplores = 0, requiredStores = 0
  for (const row of rows) {
    if (row.phase === 'project' && row.outcome !== 'cancelled') {
      const eligible = actual.eligible(row)
      const options = eligible.length
      const { item, quantity } = row.objective
      const { stocked, inventory } = row.before
      if (stocked !== null && stocked < quantity && stocked + (inventory[item] ?? 0) >= quantity) {
        covered++
        const store = 'store_' + item
        if (row.candidates.some(c => c.id === store) && !eligible.some(c => c.id === store)) {
          blockedStores++
          if (row.selected.startsWith('explore_')) blockedExplores++
        }
        if (options === 1 && eligible[0].id === store) requiredStores++
      }
      if (options === 1) single++
      if (options === 1 && row.candidates.length > 1) filteredToOne++
      const oldChoice = old.choose(row), choice = controller.choose(row), revisedChoice = revision.choose(row)
      ruleDifferences += Number(choice !== oldChoice)
      retrainingDifferences += Number(choice !== revisedChoice)
      const store = 'store_' + item
      choices.push({ index, arm, ms: row.ms, item, quantity, stocked, held: inventory[item] ?? 0,
        offered: row.candidates.length, eligible: options,
        storeOffered: row.candidates.some(c => c.id === store), storeAllowed: eligible.some(c => c.id === store),
        selected: row.selected, outcome: row.outcome, general: oldChoice ?? 'stop',
        controller: choice ?? 'stop', revised: revisedChoice ?? 'stop' })
    }
    for (const learner of [actual, old, controller, revision]) learner.observe(row)
  }
  return { single, filteredToOne, ruleDifferences, retrainingDifferences,
    covered, blockedStores, blockedExplores, requiredStores }
}

const results = lines<Omit<Result, 'arm'> & { index: string; arm: Arm }>(join(folder, 'results.jsonl'))
assert.ok(results.length <= plan.length)
const report = results.map(({ index, arm, ...result }, i) => {
  const { seed, task, scenario } = result
  assert.deepEqual({ seed, task, scenario, arm }, plan[i])
  assert.equal(index, String(i + 1).padStart(2, '0'))
  assert.equal(result.policy, 'online')
  assert.equal(result.onlineCheckpoint?.sha256, fingerprints[arm])
  const batch = join(folder, index + '-' + arm)
  assert.deepEqual(lines(join(batch, 'results.jsonl')), [result])
  const { info, rows } = summarizeRun(batch, result, 'legacy')
  assert.ok(info.scored, 'Incomplete or unscored trial ' + index)
  const path = join(batch, info.dir)
  const log = readFileSync(join(path, 'paper.log'), 'utf8')
  for (const player of ['Request_', 'CLA_Test_']) {
    const spawn = log.split('\n').find(line => line.includes(player + index + '[/127.0.0.1:'))
    assert.ok(spawn?.endsWith('([benchmark-world]0.5, 80.0, 0.5)'), 'Unexpected spawn for ' + player + index)
  }
  const events = lines<{ type: string; course?: unknown; id?: string; success?: boolean; ms: number }>(join(path, 'events.jsonl'))
  assert.deepEqual(events[0].course, courseFor(seed, task))
  assert.equal(events.filter(e => e.type === 'trial_started').length, 1)
  const helperStock = Number(result.applied && scenario === 'stock_advanced')
  const stores = events.filter(e => e.ms <= result.observedUntilMs && e.type === 'action' && e.success && e.id === 'store_' + info.item)
  assert.equal(info.stock, stores.length + helperStock, 'Check server count against reported deposits for ' + index)
  const made = (id: string) => events.filter(e => e.type === 'action' && e.id === id && e.success && e.ms <= result.observedUntilMs).length
  const checkpoint = readOnlineCheckpoint(join(batch, 'online-initial.json'))
  const { scores } = inspectTrajectory(checkpoint, rows, true)
  assert.equal(scores.matches, scores.decisions)
  const explorations = rows.filter(row => row.phase === 'project' && row.outcome !== 'cancelled' && row.selected.startsWith('explore_'))
  return {
    index, arm, seed, scenario, item: info.item, status: result.status, stage: info.lastStage,
    stock: info.stock, target: info.stockTarget, helperStock, storeActions: stores.length,
    received: info.received, receiptTarget: info.receiptTarget, completedMs: info.completeMs, observedMs: info.observedMs,
    firstStoreMs: stores[0]?.ms, requestedMs: info.requestMs, interventionMs: info.interventionMs, receiptMs: info.firstReceiptMs,
    resumedMs: info.resumedMs, firstNewStockMs: info.firstNewStockMs,
    actions: info.actions, failedActions: info.failedActions, reach: info.reach, pickup: info.pickup,
    navigation: info.navigation, noOutput: info.noOutput, other: info.other, failedStores: info.storeFailed,
    explorations: explorations.length, chestsCrafted: made('craft_chest'), tablesCrafted: made('craft_crafting_table'),
    wrongToolAttempts: info.wrongToolAttempts, wrongToolMade: info.wrongToolMade,
    craftWhenEnough: info.toolCraftWhenEnough, lastHeld: info.lastHeld, deaths: info.deaths, modelCalls: info.modelCalls,
    replayed: scores.decisions, recallChanges: scores.recallSwaps, historyChanges: scores.historySwaps,
    guardChanges: scores.guardSwaps, ...compareMenus(index, arm, checkpoint, rows),
    updates: info.beforeUpdates, sha256: info.beforeSha256, unchanged: info.beforeSha256 === info.afterSha256, source: path,
  }
})
for (const r of report) console.log(r.index, r.arm, r.item, r.status, r.stock, r.received, r.completedMs ?? '-',
  'failed', r.failedActions, 'replayed', r.replayed, 'single', r.single, 'rules', r.ruleDifferences, 'retraining', r.retrainingDifferences,
  'blocked', r.blockedStores, 'explored', r.blockedExplores)
if (report.length === plan.length) {
  const server = readFileSync(join(folder, 'paper.log'), 'utf8')
  assert.match(server, /127\.0\.0\.1:25570/)
  assert.match(server, /All dimensions are saved/)
  assert.equal(choices.length, report.reduce((n, r) => n + r.replayed, 0))
  csv(join(folder, 'spectator-choices.csv'), choices)
  csv(join(folder, 'spectator.csv'), report)
  console.log('Verified', report.length, 'trials and wrote', join(folder, 'spectator.csv'))
} else console.log('Partial session. No CSV written.')
