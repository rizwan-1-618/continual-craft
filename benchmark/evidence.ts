import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BenchmarkEvent } from '../src/benchmark-protocol.ts'
import type { TrainingEpisode, TrainingTransition } from '../src/training-data.ts'
import type { TrialRunner } from './run.ts'
import type { TransferEntry } from './transfer.ts'
import { interventionCommands, type courseFor } from './scenarios.ts'

export function json<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8'))
}
export function lines<T>(path: string): T[] {
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map(s => JSON.parse(s))
}
export function hash(path: string) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}
export function csv(path: string, rows: Record<string, unknown>[]) {
  assert.ok(rows.length, 'Empty export ' + path)
  const keys = [...new Set(rows.flatMap(Object.keys))]
  function cell(value: unknown) {
    if (value === undefined || value === null) return ''
    const s = String(value)
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
  }
  writeFileSync(path, keys.join(',') + '\n' + rows.map(row => keys.map(k => cell(row[k])).join(',')).join('\n') + '\n')
}

export type Result = Awaited<ReturnType<TrialRunner>> &
  Partial<Pick<TransferEntry, 'arm' | 'branch' | 'stage' | 'id' | 'repeat' | 'fixtureSha256'>> &
  { dir?: string; attempt?: number }
export type Row = TrainingTransition & { type: 'transition'; ms: number }
type Trace = { ms: number } & (BenchmarkEvent |
  { type: 'trial_setup'; course: ReturnType<typeof courseFor>; budgetSeconds: number } |
  { type: 'interruption_requested'; checkpointStock: number; checkpointHeld: number } |
  { type: 'intervention_applied'; commands: string[] } |
  { type: 'server_sample'; stock: number; received: number } |
  { type: 'trial_started' | 'shutdown_sample' | 'trial_error' })

export function directory(r: Result) {
  return r.dir ?? [r.task, r.seed, r.scenario, r.policy].join('-')
}
export function training(path: string) {
  const [header, ...rows] = lines<TrainingEpisode | Row>(join(path, 'training.jsonl'))
  assert.equal(header.type, 'episode')
  assert.ok(rows.every(r => r.type === 'transition'))
  return { header, rows: rows as Row[] }
}

export function actionKind(id: string) {
  if (id.startsWith('store_')) return 'store'
  if (id.startsWith('forage_')) return 'harvest'
  if (id.startsWith('pickup_')) return 'pickup'
  if (id.startsWith('gather_log_')) return 'log'
  if (id.startsWith('explore_')) return 'explore'
  if (id.startsWith('craft_wooden_')) return 'craft_tool'
  if (id.startsWith('craft_')) return 'craft_material'
  if (id.startsWith('place_')) return 'place'
  if (id.startsWith('inspect_')) return 'inspect'
  return 'other'
}

export function failureKind(message: string) {
  if (/could not reach/i.test(message)) return 'reach'
  if (/crafting did not produce/i.test(message)) return 'noOutput'
  if (/pick up|dropped item|collect/i.test(message)) return 'pickup'
  if (/walkable|route|navigation|explore/i.test(message)) return 'navigation'
  return 'other'
}

export function summarizeRun(batch: string, r: Result, suite: 'legacy' | 'transfer') {
  const dir = directory(r)
  const path = join(batch, dir)
  assert.deepEqual(json(join(path, 'result.json')), r)
  const { header, rows } = training(path)
  const split = r.arm === 'adapt' ? 'development' : 'evaluation'
  const scored = r.status !== 'error' && r.status !== 'cancelled'
  assert.equal(header.split, split)
  assert.equal(header.status, r.status)
  assert.equal(header.policy, r.policy)
  assert.equal(header.seed, r.seed)
  assert.equal(header.task, r.task)
  assert.ok(rows.every(row => row.ms <= r.observedUntilMs))
  assert.equal(r.modelCalls, 0)
  if (r.policy === 'online') {
    assert.equal(hash(join(path, 'online-model.json')), r.onlineFinal?.sha256)
    assert.deepEqual(header.onlineCheckpoint, r.onlineCheckpoint)
    assert.equal(hash(join(suite === 'legacy' ? batch : path, 'online-initial.json')), r.onlineCheckpoint?.sha256)
    if (split === 'evaluation') assert.deepEqual(r.onlineFinal, r.onlineCheckpoint)
  }
  if (r.policy === 'learned') assert.equal(hash(join(batch, 'recovery-model.json')), r.recoveryCheckpoint?.sha256)
  const trace = lines<Trace>(join(path, 'events.jsonl')).filter(e => e.ms <= r.observedUntilMs)
  const setup = trace.find(e => e.type === 'trial_setup')!
  const requested = trace.find(e => e.type === 'interruption_requested')
  const intervention = trace.find(e => e.type === 'intervention_applied')
  const resumed = trace.find(e => e.type === 'resumed')
  const worksite = resumed?.changes as { returned: boolean; craftingTable: string; berrySource?: string } | undefined
  const reportedFixture = r.task === 'berry_harvest' ? worksite?.berrySource : worksite?.craftingTable
  const finished = trace.find(e => e.type === 'help_finished')
  const handoffs = trace.filter(e => e.type === 'help_handoff')
  const helpFailure = trace.find(e => e.type === 'help_failed')
  const samples = trace.filter(e => e.type === 'server_sample')
  const last = samples.at(-1)
  const received = samples.find(e => intervention && e.ms >= intervention.ms && e.received >= r.receiptTarget)
  const progress = samples.find(e => resumed && e.ms >= resumed.ms && e.stock > (requested?.checkpointStock ?? 0))
  const actions = trace.filter(e => e.type === 'action')
  const failed = actions.filter(e => !e.success)
  assert.equal(setup.budgetSeconds, 150)
  assert.equal(r.failedActions, failed.length)
  assert.equal(Boolean(intervention), r.applied)
  // The runner reads elapsed() when requesting help, then reads it again
  // inside trace(). The next rounded millisecond can fall between the two.
  assert.equal(Boolean(requested), r.requestedAtMs !== undefined)
  if (requested) assert.ok(requested.ms >= r.requestedAtMs! && (!intervention || requested.ms <= intervention.ms))
  if (requested) assert.equal(requested.checkpointStock, 1)
  if (intervention) assert.deepEqual(intervention.commands, interventionCommands(r.scenario, setup.course))
  if (scored) {
    assert.equal(last?.stock, r.lastInBudgetSample?.stock)
    assert.equal(last?.received, r.lastInBudgetSample?.received)
    assert.equal(r.jointSuccess, Boolean(intervention && resumed && last &&
      last.stock >= r.stockTarget && last.received >= r.receiptTarget))
    assert.equal(r.jointSuccess, r.status === 'joint_success')
    assert.equal(r.jointSuccess, r.completedAtMs !== undefined)
    assert.ok(r.observedUntilMs <= 150_000)
    assert.equal(Boolean(received), r.helpReceiptMs !== null)
  }
  const stage = !scored ? 'unscored' : r.jointSuccess ? 'complete' : !requested ? 'before_request'
    : !intervention ? 'before_change' : !received ? 'no_receipt' : !resumed ? 'no_resume'
    : !progress ? 'no_new_stock' : 'partial_stock'
  const failCounts = { reach: 0, noOutput: 0, pickup: 0, navigation: 0, other: 0 }
  const failures = failed.map(e => {
    const reason = failureKind(e.result)
    failCounts[reason]++
    return { suite, dir, ms: e.ms, phase: e.phase, selected: e.id, family: actionKind(e.id),
      reason, message: e.result, afterResume: Boolean(resumed && e.ms >= resumed.ms) }
  })
  const completedProject = rows.filter(row => row.phase === 'project' && row.outcome !== 'cancelled')
  const lastProject = completedProject.at(-1)
  const firstCovered = completedProject.find(row => row.after.stocked !== null &&
    row.after.stocked + (row.after.inventory[row.objective.item] ?? 0) >= row.objective.quantity)
  const unnecessaryCraft = completedProject.filter(row => row.selected === 'craft_' + row.objective.item &&
    (row.before.stocked ?? 0) + (row.before.inventory[row.objective.item] ?? 0) >= row.objective.quantity)
  const tableDetours = completedProject.filter(row => row.objective.item === 'sweet_berries' &&
    (row.selected === 'craft_crafting_table' || row.selected === 'place_crafting_table'))
  const otherTools = completedProject.filter(row => actionKind(row.selected) === 'craft_tool' &&
    row.selected !== 'craft_' + row.objective.item)
  const withTarget = otherTools.flatMap(row => row.candidates.filter(c => c.id === 'craft_' + row.objective.item))
  const info = {
    suite, dir, split, branch: r.branch ?? 'shared', stage: r.stage ?? 'T0', arm: r.arm ?? r.policy,
    repeat: r.repeat ?? 1, attempt: r.attempt ?? 1, seed: r.seed, task: r.task, item: setup.course.item,
    scenario: r.scenario, policy: r.policy, status: r.status, scored, success: r.jointSuccess, lastStage: stage,
    stock: last?.stock, stockTarget: r.stockTarget, received: last?.received, receiptTarget: r.receiptTarget,
    completeMs: r.completedAtMs, observedMs: r.observedUntilMs, costMs: scored ? r.completedAtMs ?? 150_000 : undefined,
    requestMs: r.requestedAtMs, heldAtRequest: requested?.checkpointHeld, interventionMs: intervention?.ms,
    handoffMs: handoffs[0]?.ms, handoffCount: handoffs.length,
    handoffWithoutReceipt: Boolean(handoffs.length && !received),
    helpFailed: Boolean(helpFailure), firstReceiptMs: received?.ms,
    requestToReceiptMs: r.helpReceiptMs, helpFinishedMs: finished?.ms,
    resumedMs: resumed?.ms, resumeDelayMs: r.resumeMs, firstNewStockMs: progress?.ms,
    resumeToStockMs: progress && resumed ? progress.ms - resumed.ms : undefined,
    finishHelpToStockMs: progress && finished ? progress.ms - finished.ms : undefined,
    reportedFixture, returnedToSite: worksite?.returned,
    tablePlacements: actions.filter(e => e.success && e.id === 'place_crafting_table').length,
    actions: actions.length, failedActions: failed.length, ...failCounts, deaths: r.deaths,
    projectDecisions: r.projectDecisions, meanDecisionMs: r.meanProjectDecisionMs,
    storeFailed: failed.filter(e => actionKind(e.id) === 'store').length,
    toolCraftFailed: failed.filter(e => actionKind(e.id) === 'craft_tool').length,
    lastProjectMs: lastProject?.ms,
    lastHeld: lastProject ? lastProject.after.inventory[lastProject.objective.item] ?? 0 : undefined,
    lastKnownStock: lastProject?.after.stocked, firstCoveredMs: firstCovered?.ms,
    toolCraftWhenEnough: unnecessaryCraft.length,
    extraToolSuccesses: unnecessaryCraft.filter(r => r.outcome === 'succeeded').length,
    berryTableActions: tableDetours.length,
    wrongToolAttempts: otherTools.length, wrongToolMade: otherTools.filter(row => row.outcome === 'succeeded').length,
    wrongWithTargetOffered: withTarget.length, wrongWithTargetGuarded: withTarget.filter(c => c.failedRecently).length,
    extraProduction: r.extraProductionVsCheckpoint, modelCalls: r.modelCalls,
    beforeUpdates: r.onlineCheckpoint?.updates, afterUpdates: r.onlineFinal?.updates,
    beforeSha256: r.onlineCheckpoint?.sha256 ?? r.recoveryCheckpoint?.sha256, afterSha256: r.onlineFinal?.sha256,
    fixtureSha256: r.fixtureSha256,
  }
  return { info, failures, rows }
}
export type TrialInfo = ReturnType<typeof summarizeRun>['info']

// Compare complete, scored pairs only. Keep which cases flip so a zero
// difference cannot hide losing one layout while gaining another.
export function pairedEffects(trials: TrialInfo[]) {
  const frozen = trials.filter(t => t.suite === 'transfer' && t.split === 'evaluation' && t.scored)
  const arm = (branch: string, stage: string, name: string, repeat = 1) =>
    frozen.filter(t => t.branch === branch && t.stage === stage && t.arm === name && t.repeat === repeat)
  const output: Record<string, string | number | null>[] = []
  function contrast(name: string, branch: string, mode: string, before: TrialInfo[], after: TrialInfo[]) {
    for (const task of ['berry_harvest', 'wooden_tools', 'both']) {
      const pairs = before.filter(t => task === 'both' || t.task === task).flatMap(a => {
        const match = after.filter(b => a.fixtureSha256 === b.fixtureSha256)
        assert.ok(a.fixtureSha256 && match.length <= 1)
        return match.map(b => ({ a, b }))
      })
      const wins = pairs.filter(({a, b}) => !a.success && b.success)
      const losses = pairs.filter(({a, b}) => a.success && !b.success)
      const caseId = ({ a }: { a: TrialInfo }) => a.seed + '-' + (a.task === 'berry_harvest' ? 'berry' : 'axe')
      const both = pairs.filter(({a, b}) => a.success && b.success)
      output.push({ name, branch, mode, task, pairs: pairs.length,
        fromWins: pairs.filter(p => p.a.success).length, toWins: pairs.filter(p => p.b.success).length,
        gained: wins.length, lost: losses.length, retained: both.length,
        gainedCases: wins.map(caseId).join(' '), lostCases: losses.map(caseId).join(' '),
        meanCostChangeMs: pairs.length ? pairs.reduce((n, p) => n + p.b.costMs! - p.a.costMs!, 0) / pairs.length : null,
        meanChangeBothWonMs: both.length ? both.reduce((n, p) => n + p.b.completeMs! - p.a.completeMs!, 0) / both.length : null })
    }
  }
  for (const mode of ['full', 'weights']) {
    const base = arm('shared', 'T0', mode)
    const repeat = arm('shared', 'T0', mode, 2)
    contrast('T0 to repeat', 'shared', mode, base, repeat)
    if (mode === 'full') {
      for (const policy of ['learned', 'rule_based']) {
        contrast(policy + ' to T0', 'shared', mode, arm('shared', 'T0', policy), base)
      }
    }
    for (const order of ['berries-first', 'axes-first']) {
      const first = arm(order, 'T1', mode)
      const second = arm(order, 'T2', mode)
      contrast('T0 to T1', order, mode, base, first)
      contrast('T1 to T2', order, mode, first, second)
      contrast('T0 to T2', order, mode, base, second)
      contrast('T0 repeat to T2', order, mode, repeat, second)
      if (mode === 'weights') contrast('T2 replay off to on', order, mode, arm(order, 'T2', 'no-replay'), second)
    }
    contrast('berries-first to axes-first', 'T2', mode, arm('berries-first', 'T2', mode), arm('axes-first', 'T2', mode))
  }
  for (const n of [1, 2]) {
    contrast('retrieval off to on', 'shared', 'T0 run ' + n, arm('shared', 'T0', 'weights', n), arm('shared', 'T0', 'full', n))
  }
  for (const order of ['berries-first', 'axes-first']) for (const stage of ['T1', 'T2']) {
    contrast('retrieval off to on', order, stage, arm(order, stage, 'weights'), arm(order, stage, 'full'))
  }
  return output
}
