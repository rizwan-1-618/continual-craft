import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createOnlineLearner, readOnlineCheckpoint } from '../src/online-learner.ts'
import { armNames, arms, budgetSeconds, models, plan, ports, type Arm } from './attribution-plan.ts'
import { ledger } from './attribution-ledger.ts'
import { inspectTrajectory } from './diagnostics.ts'
import { csv, hash, json, lines, summarizeRun, type Row } from './evidence.ts'

const name = process.argv[2] ?? ''
assert.match(name, /^attribution-[0-9a-zA-Z]{6}$/, 'Supply the private attribution session name')
const directory = join('.benchmark', name)
const { base, weights, generalHash, revisionHash } = models('.')
const weightsHash = hash(join(directory, 'weights.json'))
assert.equal(hash(join(directory, 'general.json')), generalHash)
assert.deepEqual(readOnlineCheckpoint(join(directory, 'weights.json')), weights)
assert.deepEqual(json(join(directory, 'manifest.json')), { budgetSeconds, ports, generalHash, revisionHash, weightsHash, plan })
const revision = readOnlineCheckpoint('.learning/general-revised.json')
const memorySwap = { ...base, memory: revision.memory }

const { results, audit, recovery } = ledger(directory)
assert.equal(new Set(results.map(x => x.id)).size, results.length)
const decisions: Record<string, unknown>[] = []
const actionFailures: Record<string, unknown>[] = []

// Advance on the actual observed transition even when an alternative differs.
// The extra memory swap is replay only. No movement prediction is possible here.
function compare(id: string, arm: Arm, rows: Row[]) {
  const run = (state: typeof base, rules: typeof arms[Arm]['rules']) => createOnlineLearner(state, { rules, learn: false })
  const legacy = run(base, 'legacy'), retry = run(base, 'retry'), full = run(base, 'full')
  const learned = run(weights, 'full'), memory = run(memorySwap, 'full'), both = run(revision, 'full')
  const actual = arm === 'weights' ? learned : { legacy, retry, full }[arms[arm].rules]
  let retryChanges = 0, otherRuleChanges = 0, weightChanges = 0, memoryChanges = 0
  let forced = 0, blockedStores = 0, repeatAttempts = 0, repeatSuccesses = 0
  for (const row of rows) {
    if (row.phase === 'project' && row.outcome !== 'cancelled') {
      const original = legacy.choose(row), retryOnly = retry.choose(row), rules = full.choose(row)
      const weightsOnly = learned.choose(row), memoryOnly = memory.choose(row)
      const options = actual.eligible(row)
      const { item, quantity } = row.objective
      const held = row.before.inventory[item] ?? 0, stock = row.before.stocked
      const offered = row.candidates.some(c => c.id === 'store_' + item)
      const permitted = options.some(c => c.id === 'store_' + item)
      if (stock !== null && stock < quantity && held + stock >= quantity && offered && !permitted) blockedStores++
      const repeated = row.candidates.some(c => c.id === row.selected && c.failedRecently) &&
        ['craft_' + item, 'store_' + item, 'inspect_supply_chest'].includes(row.selected)
      if (repeated) {
        repeatAttempts++
        if (row.outcome === 'succeeded') repeatSuccesses++
      }
      retryChanges += Number(original !== retryOnly)
      otherRuleChanges += Number(retryOnly !== rules)
      weightChanges += Number(rules !== weightsOnly)
      memoryChanges += Number(rules !== memoryOnly)
      if (options.length === 1 && row.candidates.length > 1) forced++
      assert.equal(actual.choose(row), row.selected)
      decisions.push({ id, ms: row.ms, item, quantity, held, stock, offered: row.candidates.length, eligible: options.length,
        storeOffered: offered, storeAllowed: permitted, selected: row.selected, outcome: row.outcome, repeated,
        original: original ?? 'stop', retryOnly: retryOnly ?? 'stop', full: rules ?? 'stop',
        weightsOnly: weightsOnly ?? 'stop', memoryOnly: memoryOnly ?? 'stop', revised: both.choose(row) ?? 'stop' })
    }
    for (const model of [legacy, retry, full, learned, memory, both]) model.observe(row)
  }
  return { blockedStores, repeatAttempts, repeatSuccesses, forced, retryChanges, otherRuleChanges, weightChanges, memoryChanges }
}

const report = results.sort((a, b) => a.id.localeCompare(b.id)).map(({ id, name, attempt, port, result: r }) => {
  const entry = plan.find(x => x.id === id)
  assert.ok(entry)
  const { trial, course, controls, arm, fixtureHash } = entry
  assert.equal(name, id + '-' + attempt)
  assert.ok(ports.includes(port))
  assert.deepEqual({ task: r.task, seed: r.seed, scenario: r.scenario, policy: r.policy }, trial)
  assert.equal(r.onlineCheckpoint?.sha256, arm === 'weights' ? weightsHash : generalHash)
  const batch = join(directory, name)
  const { info, rows, failures } = summarizeRun(batch, r, 'legacy')
  // Training feedback is sent immediately before the corresponding action report.
  // Use the next pre-action observation only when it belongs to this same segment.
  const failed = rows.map((row, i) => ({ row, i })).filter(x => x.row.outcome === 'failed')
  assert.equal(failed.length, failures.length, id + ' unmatched failure record')
  for (const [index, f] of failures.entries()) {
    const { row, i } = failed[index]
    assert.equal(row.selected, f.selected)
    assert.equal(row.phase, f.phase)
    assert.ok(row.ms <= f.ms)
    const next = rows[i + 1]?.segment === row.segment ? rows[i + 1] : undefined
    const c = row.candidates.find(x => x.id === row.selected)!
    const item = c.produces ?? row.objective.item
    actionFailures.push({
      id, ms: f.ms, phase: row.phase, action: row.selected, reason: f.reason, message: f.message,
      distanceBefore: c.distance, reachableBefore: c.withinReach, item,
      heldBefore: row.before.inventory[item] ?? 0, heldAfter: row.after.inventory[item] ?? 0,
      heldAtNextChoice: next && (next.before.inventory[item] ?? 0), nextAction: next?.selected,
      nextOutcome: next?.outcome, afterResume: f.afterResume,
    })
  }
  const path = join(batch, info.dir)
  const server = readFileSync(join(path, 'paper.log'), 'utf8')
  assert.ok(server.includes('Starting Minecraft server on 127.0.0.1:' + port))
  assert.match(server, /All dimensions are saved/)
  assert.equal(server.match(/logged in with entity id/g)?.length, 2)
  for (const username of ['BenchmarkPlayer', 'AgentTestBot']) {
    const spawn = server.split('\n').find(line => line.includes(username + '[/127.0.0.1:'))
    assert.ok(spawn?.endsWith('([benchmark-world]0.5, 80.0, 0.5)'), id + ' spawn')
  }
  const events = lines<{ ms: number; type: string; course?: unknown; controls?: unknown; id?: string; success?: boolean }>(
    join(path, 'events.jsonl'))
  assert.deepEqual(events[0].course, course)
  assert.deepEqual(events[0].controls, controls)
  assert.deepEqual(events.filter(e => e.type === 'evaluation_controls'),
    [{ ms: 0, type: 'evaluation_controls', ...controls, recheckStock: true }])
  assert.equal(events.filter(e => e.type === 'trial_started').length, 1)
  const helper = Number(r.applied && r.scenario === 'stock_advanced')
  const actions = events.filter(e => e.type === 'action' && e.ms <= r.observedUntilMs)
  const stores = actions.filter(e => e.id === 'store_' + course.item && e.success)
  const checkpoint = arm === 'weights' ? weights : base
  const { scores } = inspectTrajectory(checkpoint, rows, true, controls.rules)
  assert.equal(scores.matches, scores.decisions)
  assert.equal(r.stockTarget, course.quantity)
  assert.equal(r.receiptTarget, 1)
  return {
    id, arm, ...controls, weightSource: arm === 'weights' ? 'revised' : 'general',
    seed: trial.seed, scenario: trial.scenario, item: course.item, status: r.status, stage: info.lastStage,
    success: r.jointSuccess, stock: info.stock, target: r.stockTarget, helper, storeActions: stores.length,
    received: info.received, resumed: info.resumedMs !== undefined, firstDepositMs: stores[0]?.ms,
    completedMs: r.completedAtMs, observedMs: r.observedUntilMs, costMs: info.costMs!,
    actions: info.actions, failed: info.failedActions, reach: info.reach, pickup: info.pickup,
    noOutput: info.noOutput, navigationFailure: info.navigation, other: info.other, failedStores: info.storeFailed,
    explores: actions.filter(x => x.id?.startsWith('explore_')).length,
    craftedTables: actions.filter(x => x.id === 'craft_crafting_table' && x.success).length,
    wrongTools: info.wrongToolAttempts, craftWhenEnough: info.toolCraftWhenEnough, lastHeld: info.lastHeld,
    replayed: scores.matches, recallChanges: scores.recallSwaps, ...compare(id, arm, rows),
    lagWarnings: (server.match(/Can't keep up!/g) ?? []).length, deaths: info.deaths, modelCalls: info.modelCalls,
    port, attempt, fixtureHash, checkpointHash: info.beforeSha256,
  }
})
console.log('Verified', report.length, 'of', plan.length, 'worlds,', decisions.length, 'completed project choices,',
  audit.length - results.length, 'unscored attempts.')
for (const arm of armNames) {
  const group = report.filter(x => x.arm === arm)
  console.log(arm, group.filter(x => x.success).length + '/' + group.length, group.map(x => x.seed + '=' +
    (x.success ? x.completedMs : x.status + '(' + x.stock + ')')).join(' '))
}

type Trial = typeof report[number]
const contrasts: [Arm, Arm][] = [
  ['base', 'navigation'], ['retry', 'navRetry'], ['rules', 'combined'],
  ['base', 'retry'], ['navigation', 'navRetry'],
  ['retry', 'rules'], ['navRetry', 'combined'],
  ['base', 'rules'], ['navigation', 'combined'], ['base', 'combined'], ['combined', 'weights'],
]
const mean = (values: number[]) => values.length ? Math.round(values.reduce((s, x) => s + x, 0) / values.length) : null
function paired(before: Arm, after: Arm) {
  const pairs = report.filter(t => t.arm === before).map(a => {
    const b = report.find(t => t.arm === after && t.seed === a.seed)
    assert.ok(b && b.fixtureHash === a.fixtureHash)
    return { a, b }
  })
  const shared = pairs.filter(({ a, b }) => a.success && b.success)
  const count = (test: (a: Trial, b: Trial) => boolean) => pairs.filter(p => test(p.a, p.b)).length
  const change = (read: (t: Trial) => number) => pairs.reduce((n, { a, b }) => n + read(b) - read(a), 0)
  return {
    before, after, paired: pairs.length, gained: count((a, b) => !a.success && b.success),
    lost: count((a, b) => a.success && !b.success), sharedSuccess: shared.length, sharedMiss: count((a, b) => !a.success && !b.success),
    meanCostChangeMs: mean(pairs.map(({ a, b }) => b.costMs - a.costMs)),
    sharedWinTimeChangeMs: mean(shared.map(({ a, b }) => b.completedMs! - a.completedMs!)),
    failedActionChange: change(t => t.failed), reachChange: change(t => t.reach), pickupChange: change(t => t.pickup),
    failedStoreChange: change(t => t.failedStores), blockedStoreChange: change(t => t.blockedStores),
  }
}
if (report.length === plan.length) {
  const comparisons = contrasts.map(([before, after]) => paired(before, after))
  const groups = armNames.map(arm => {
    const rows = report.filter(t => t.arm === arm)
    assert.equal(rows.length, 6)
    const sum = (read: (t: Trial) => number) => rows.reduce((n, t) => n + read(t), 0)
    return { arm, trials: rows.length, successes: sum(t => +t.success), meanCostMs: mean(rows.map(t => t.costMs)),
      attempts: sum(t => t.actions), failed: sum(t => t.failed), reach: sum(t => t.reach), pickup: sum(t => t.pickup),
      noOutput: sum(t => t.noOutput), failedStores: sum(t => t.failedStores), blockedStores: sum(t => t.blockedStores),
      repeats: sum(t => t.repeatAttempts), repeatSuccesses: sum(t => t.repeatSuccesses),
      stops: sum(t => +(t.status === 'agent_stopped')), deadlines: sum(t => +(t.status === 'deadline')),
      wrongTools: sum(t => t.wrongTools), craftWhenEnough: sum(t => t.craftWhenEnough), explores: sum(t => t.explores),
      replayed: sum(t => t.replayed), forced: sum(t => t.forced), lagWarnings: sum(t => t.lagWarnings) }
  })
  assert.equal(decisions.length, groups.reduce((n, group) => n + group.replayed, 0))
  csv(join(directory, 'attempts.csv'), audit)
  csv(join(directory, 'trials.csv'), report)
  csv(join(directory, 'choices.csv'), decisions)
  if (actionFailures.length) csv(join(directory, 'failures.csv'), actionFailures)
  csv(join(directory, 'pairs.csv'), comparisons)
  csv(join(directory, 'summary.csv'), groups)
  const sources = { generalHash, revisionHash, weightsHash,
    recovery: recovery.length ? hash(join(directory, 'recovery.jsonl')) : undefined,
    audit: hash(join(directory, 'attempts.csv')),
    attempts: hash(join(directory, 'attempts.jsonl')), results: hash(join(directory, 'results.jsonl')),
    manifest: hash(join(directory, 'manifest.json')), trials: hash(join(directory, 'trials.csv')),
    failures: actionFailures.length ? hash(join(directory, 'failures.csv')) : undefined,
    choices: hash(join(directory, 'choices.csv')), summary: hash(join(directory, 'summary.csv')), pairs: hash(join(directory, 'pairs.csv')) }
  writeFileSync(join(directory, 'hashes.json'), JSON.stringify(sources, null, 2) + '\n')
} else console.log('Incomplete schedule. No aggregate files written.')
