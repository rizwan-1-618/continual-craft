// Rebuild the public tables from the private local run directories.
// No gameplay, API calls, checkpoint updates or edits to the original logs.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import type { TrainingTransition } from '../src/training-data.ts'
import { auditRoutes, commonExperiences, compareChoices, inspectAdaptation, inspectTrajectory } from './diagnostics.ts'
import { csv, directory, hash, json, lines, pairedEffects, summarizeRun, type Result, type TrialInfo } from './evidence.ts'
import { auditShore } from './shore-evidence.ts'
import { auditObservation, auditReach } from './session-evidence.ts'
import { changeInWeights, replayFeedback, transferSchedule } from './transfer.ts'

const { values } = parseArgs({ options: {
  berries: { type: 'string' }, tools: { type: 'string', multiple: true }, routes: { type: 'string' },
  control: { type: 'string' }, shore: { type: 'string' }, reach: { type: 'string' },
  'open-world': { type: 'string' }, transfer: { type: 'string' }, out: { type: 'string' },
} })
function input(key: Exclude<keyof typeof values, 'tools'>) {
  const path = values[key]
  if (!path) throw new Error('Expected --' + key + ' <directory>')
  return resolve(path)
}
const berries = input('berries'), routes = input('routes')
const tools = (values.tools ?? []).map(p => resolve(p))
if (!tools.length) throw new Error('Pass --tools once per tool batch, including interrupted batches')
const transfer = input('transfer'), out = input('out')
const copy = (file: string, data: unknown) => writeFileSync(join(out, file), JSON.stringify(data, null, 2) + '\n')
const initialPath = join(transfer, 'starting-model.json')
const initial = readOnlineCheckpoint(initialPath)
const initialSha = hash(initialPath)
for (const batch of [berries, ...tools]) {
  assert.equal(hash(join(batch, 'online-initial.json')), initialSha)
  assert.equal(hash(join(batch, 'recovery-model.json')), hash(join(transfer, 'recovery-model.json')))
}
assert.equal(hash(join(routes, 'starting-model.json')), initialSha)
const routeAudit = auditRoutes(routes)
const control = values.control && input('control')
const controlAudit = control ? auditRoutes(control, routes) : undefined
const manifest = json<{ plan: ReturnType<typeof transferSchedule>; initialSha256: string }>(join(transfer, 'plan.json'))
assert.deepEqual(manifest.plan, transferSchedule())
assert.equal(manifest.initialSha256, initialSha)
const transferRuns = lines<Result>(join(transfer, 'results.jsonl'))
const schedule = manifest.plan
assert.deepEqual(transferRuns.map(r => r.id), schedule.map(c => c.id))
// A cancelled attempt followed by a successful restart is still one
// scheduled case. Preserve the incomplete attempt, never count it twice.
const attempts = lines<Result>(join(transfer, 'attempts.jsonl'))
const completed = new Set(transferRuns.map(r => r.dir))
assert.equal(new Set(attempts.map(r => r.dir)).size, attempts.length)
assert.deepEqual(attempts.filter(a => completed.has(a.dir)), transferRuns)
const excludedAttempts = attempts.filter(a => !completed.has(a.dir)).map(a => {
  assert.ok(a.status === 'cancelled' || a.status === 'error')
  const planned = schedule.find(p => p.id === a.id)
  assert.ok(planned && a.fixtureSha256 === planned.fixtureSha256)
  assert.deepEqual(json(join(transfer, directory(a), 'result.json')), a)
  return { suite: 'transfer', dir: directory(a), id: a.id, attempt: a.attempt, status: a.status,
    observedMs: a.observedUntilMs, stock: a.lastInBudgetSample?.stock, received: a.lastInBudgetSample?.received }
})
const checks = []
const snapshots = new Map([['T0', initial]])
for (const branch of ['berries-first', 'axes-first']) {
  let full = initial
  let shadow = initial
  for (const stage of ['T1', 'T2']) {
    const prefix = branch + '-' + stage
    const previous = full
    const episodes = transferRuns.filter(r => r.branch === branch && r.stage === stage && r.arm === 'adapt')
    assert.equal(episodes.length, 2)
    for (const r of episodes) {
      const path = join(transfer, directory(r))
      const rows = json<{ transition: TrainingTransition }[]>(join(path, 'feedback.json')).map(r => r.transition)
      assert.deepEqual(readOnlineCheckpoint(join(path, 'online-initial.json')), full)
      full = JSON.parse(JSON.stringify(replayFeedback(full, rows, true)))
      shadow = replayFeedback(shadow, rows, false)
      assert.deepEqual(full, readOnlineCheckpoint(join(path, 'online-model.json')))
    }
    snapshots.set(prefix, full)
    snapshots.set(prefix + '-no-replay', shadow)
    assert.deepEqual(readOnlineCheckpoint(join(transfer, prefix + '-full.json')), full)
    assert.deepEqual(readOnlineCheckpoint(join(transfer, prefix + '-weights.json')), { ...full, memory: [] })
    assert.deepEqual(readOnlineCheckpoint(join(transfer, prefix + '-no-replay.json')),
      JSON.parse(JSON.stringify({ ...shadow, memory: [] })))
    checks.push({ branch, stage, updates: full.updates, changes: changeInWeights(previous, full),
      sha256: hash(join(transfer, prefix + '-full.json')), memory: full.memory.length,
      overlapWithStart: commonExperiences(initial, full), overlapWithPrevious: commonExperiences(previous, full),
      differencesFromShadow: changeInWeights(shadow, full) })
  }
}

// The first session stopped mid-case. Preserve every recorded cancellation,
// exclude it from scores, and require one scored observation per policy/case.
const legacyAttempts = [berries, ...tools].flatMap(batch =>
  lines<Result>(join(batch, 'results.jsonl')).map(r => ({ batch, r, suite: 'legacy' as const })))
const cancelled = legacyAttempts.filter(({ r }) => r.status === 'cancelled')
  .map(({ batch, r, suite }) => ({ batch: basename(batch), ...summarizeRun(batch, r, suite).info }))
const legacy = legacyAttempts.filter(({ r }) => r.status !== 'cancelled')
assert.equal(legacy.length, 18)
for (const task of ['berry_harvest', 'wooden_tools']) {
  for (const seed of [201, 202, 203]) {
    const runs = legacy.filter(({r}) => r.task === task && r.seed === seed)
    assert.deepEqual(runs.map(({r}) => r.policy).sort(), ['learned', 'online', 'rule_based'])
    assert.ok(runs.every(({r}) => r.status !== 'error'))
  }
}
const entries = [...legacy, ...transferRuns.map((r, index) => {
  const plan = schedule[index]
  for (const field of ['seed', 'task', 'scenario', 'branch', 'stage', 'arm', 'repeat', 'fixtureSha256'] as const) {
    assert.equal(plan[field], r[field])
  }
  if (r.arm !== 'adapt' && r.policy === 'online') {
    assert.equal(r.onlineCheckpoint?.sha256, hash(join(transfer, [r.branch, r.stage, r.arm].join('-') + '.json')))
  }
  const [setup] = lines<{ course: unknown }>(join(transfer, directory(r), 'events.jsonl'))
  assert.deepEqual(setup.course, plan.course)
  return { batch: transfer, r, suite: 'transfer' as const }
})]
const results = entries.map(({ batch, r, suite }) => ({ ...summarizeRun(batch, r, suite), batch }))
const trials = results.map(r => r.info)
const ablations = [], examples = [], predictions = [], agreement = [], adaptation = []
const scoreRows = [], featured = [], toolDecisions = []
for (const { info, rows, batch } of results) {
  if (!info.scored) continue
  if (info.split === 'development') {
    const trace = inspectAdaptation(join(batch, info.dir), info.observedMs, initial)
    adaptation.push(...trace.map(d => ({ dir: info.dir, task: info.task, branch: info.branch, ...d })))
    continue
  }
  const { dir, suite, policy, stage, arm, branch, seed, task } = info
  if (policy === 'online') {
    const checkpoint = readOnlineCheckpoint(join(batch, dir, 'online-model.json'))
    const { scores, examples: decisions, margins, tools: actions } = inspectTrajectory(checkpoint, rows, true)
    toolDecisions.push(...actions.map(entry => ({ suite, dir, seed, success: info.success, ...entry })))
    scoreRows.push(...margins.map(row => ({ dir, ...row })))
    // Show one concrete comparison per frozen trial. Prefer the first
    // retrieval flip, then a history flip, then the first eligible pair.
    const pick = margins.find(m => m.selected !== m.withoutRecall) ??
      margins.find(m => m.selected !== m.withoutHistory) ?? margins[0]
    if (suite === 'transfer' && pick) featured.push({ dir, ...pick })
    ablations.push({ dir, suite, stage, arm, branch, seed, task, ...scores })
    examples.push(...decisions.map(d => ({ dir, ...d })))
  } else if (suite === 'transfer') {
    if (policy === 'rule_based') {
      for (const order of ['berries-first', 'axes-first']) {
        const choices = compareChoices(initial, snapshots.get(order + '-T1')!, snapshots.get(order + '-T2')!,
          snapshots.get(order + '-T2-no-replay')!, rows)
        agreement.push({ dir, order, seed, task, ...choices })
      }
    }
    for (const [model, checkpoint] of snapshots) {
      // All models see the same trajectories from external local baselines.
      // No direct retrieval in this cross-check. Each rollout starts fresh.
      const { scores } = inspectTrajectory({ ...checkpoint, memory: [] }, rows, false)
      predictions.push({ dir, policy, seed, task, model, ...scores })
    }
  }
}
function median(values: (number | undefined | null)[]) {
  const a = values.filter((v): v is number => typeof v === 'number').sort((a, b) => a - b)
  return a.length ? (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2 : null
}
function aggregate(runs: TrialInfo[]) {
  const rows = runs.filter(r => r.scored)
  return { scheduled: runs.length, scored: rows.length, requests: rows.filter(r => r.requestMs != null).length,
    changed: rows.filter(r => r.interventionMs != null).length, received: rows.filter(r => r.firstReceiptMs != null).length,
    resumed: rows.filter(r => r.resumedMs != null).length, newStock: rows.filter(r => r.firstNewStockMs != null).length,
    success: rows.filter(r => r.success).length,
    medianSuccessMs: median(rows.map(r => r.completeMs)), medianCostMs: median(rows.map(r => r.costMs)),
    medianReceiptMs: median(rows.map(r => r.requestToReceiptMs)), medianResumeMs: median(rows.map(r => r.resumeDelayMs)),
    medianProgressMs: median(rows.map(r => r.finishHelpToStockMs)),
    actions: rows.reduce((n, r) => n + r.actions, 0), failures: rows.reduce((n, r) => n + r.failedActions, 0),
    deaths: rows.reduce((n, r) => n + r.deaths, 0), modelCalls: rows.reduce((n, r) => n + r.modelCalls, 0) }
}
const groups = Object.groupBy(trials, r => [r.suite, r.branch, r.stage, r.arm, r.repeat, r.task].join('/'))
const byCondition = Object.fromEntries(Object.entries(groups).map(([key, rows]) => [key, aggregate(rows!)]))
const byStage = Object.fromEntries(Object.entries(Object.groupBy(routeAudit.trips.filter(r => !r.updating), r => r.stage))
  .map(([stage, probes]) => [stage, { probes: probes!.length, reached: probes!.filter(r => r.reached).length,
    correct: probes!.filter(r => r.correct).length, frozen: probes!.filter(r => r.expected === r.frozen).length,
    noReplay: probes!.filter(r => r.expected === r.noReplayWeights).length }]))
const shore = values.shore ? auditShore(input('shore')) : undefined
const reach = values.reach && auditReach(input('reach'))
const observation = values['open-world'] ? auditObservation(input('open-world'), initial) : undefined
const summary = {
  input: { berries: basename(berries), tools: tools.map(p => basename(p)), routes: basename(routes), control: control && basename(control), transfer: basename(transfer),
    shore: values.shore && basename(input('shore')), reach: values.reach && basename(input('reach')),
    observation: values['open-world'] && basename(input('open-world')), initialSha256: initialSha, recoverySha256: hash(join(transfer, 'recovery-model.json')),
    planSha256: hash(join(transfer, 'plan.json')) },
  cancelled, excludedAttempts,
  legacy: aggregate(trials.filter(r => r.suite === 'legacy')),
  adaptation: aggregate(trials.filter(r => r.split === 'development')),
  evaluation: aggregate(trials.filter(r => r.suite === 'transfer' && r.split === 'evaluation')),
  routes: byStage,
  followUp: controlAudit && { trips: controlAudit.trips.length,
    restored: controlAudit.restored.length, reached: controlAudit.restored.filter(r => r.reached).length },
  shore: shore && Object.fromEntries(['stock', 'aligned'].map(variant => {
    const runs = shore.filter(r => r.variant === variant)
    return [variant, { trials: runs.length, landed: runs.filter(r => r.landed).length,
      medianLandingMs: median(runs.filter(r => r.landed).map(r => r.elapsedMs)),
      serverCorrections: runs.reduce((n, r) => n + r.corrections, 0) }]
  })),
  reach: reach && Object.fromEntries(['face', 'center'].map(variant => {
    const rows = reach.filter(r => r.variant === variant)
    const accessible = rows.filter(r => r.expectedOpen)
    return [variant, { accessible: accessible.length, opened: accessible.filter(r => r.opened).length,
      sealed: rows.length - accessible.length, falseOpens: rows.filter(r => !r.expectedOpen && r.opened).length }]
  })),
  observation: observation?.summary,
  byCondition,
}
mkdirSync(out, { recursive: true })
if (shore) csv(join(out, 'shore.csv'), shore)
if (reach) csv(join(out, 'reach.csv'), reach)
if (observation) {
  csv(join(out, 'parameters.csv'), observation.parameters)
  csv(join(out, 'free-play.csv'), observation.actions)
}
if (excludedAttempts.length) csv(join(out, 'excluded-attempts.csv'), excludedAttempts)
csv(join(out, 'trials.csv'), trials)
csv(join(out, 'paired-effects.csv'), pairedEffects(trials))
csv(join(out, 'failures.csv'), results.flatMap(r => r.failures))
csv(join(out, 'route-trips.csv'), routeAudit.trips)
if (controlAudit) {
  csv(join(out, 'route-control.csv'), controlAudit.trips)
  csv(join(out, 'route-restored.csv'), controlAudit.restored)
  csv(join(out, 'route-memory.csv'), controlAudit.recall)
}
csv(join(out, 'ablations.csv'), ablations)
csv(join(out, 'adaptation.csv'), adaptation)
csv(join(out, 'changed-choices.csv'), examples)
csv(join(out, 'scores.csv'), scoreRows)
csv(join(out, 'tool-decisions.csv'), toolDecisions)
csv(join(out, 'held-out-predictions.csv'), predictions)
csv(join(out, 'retention.csv'), agreement)
copy('checkpoint-audit.json', { transfer: checks, routes: routeAudit.changes, control: controlAudit?.changes })
copy('summary.json', summary)
const template = readFileSync(new URL('./explorer.html', import.meta.url), 'utf8')
// Keep only per-trial counts here. The complete ranked action records
// stay in tool-decisions.csv and do not need to be loaded by the browser.
const storage = Object.entries(Object.groupBy(toolDecisions.filter(e => e.suite === 'transfer'), e => e.dir))
  .map(([dir, records]) => {
    const rows = records!.filter(e => e.covered)
    const missing = rows.filter(e => !e.storeOffered).length
    const excluded = rows.filter(e => e.storeExcluded).length
    const outranked = rows.filter(e => (e.storeRank ?? 0) > 1).length
    const attempted = rows.filter(e => e.storeRank === 1)
    assert.equal(missing + excluded + outranked + attempted.length, rows.length)
    assert.ok(rows.every(e => (e.storeRank === 1) === (e.selected === 'store_' + e.item)))
    return { dir, covered: rows.length, missing, excluded, outranked, attempted: attempted.length,
      stored: attempted.filter(e => e.outcome === 'succeeded').length }
  })
const embedded = JSON.stringify({
  storage, recall: controlAudit?.recall,
  trials: trials.filter(r => r.suite === 'transfer' && r.split === 'evaluation'),
  ablations: ablations.filter(r => r.suite === 'transfer'), featured, trips: routeAudit.trips, control: controlAudit?.trips, restored: controlAudit?.restored,
}).replaceAll('<', '\\u003c')
writeFileSync(join(out, 'explorer.html'), template.replace('__BENCHMARK_DATA__', () => embedded))
const tripCount = routeAudit.trips.length + (controlAudit?.trips.length ?? 0) + (controlAudit?.restored.length ?? 0)
console.log('Audited', trials.length, 'project trials and', tripCount, 'route trips. Tables in', out)
