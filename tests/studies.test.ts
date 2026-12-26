import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { inspectRouteRecall, inspectTrajectory } from '../benchmark/diagnostics.ts'
import { lines, pairedEffects, summarizeRun, type Result, type TrialInfo } from '../benchmark/evidence.ts'
import type { TrialRunner } from '../benchmark/run.ts'
import { defaultRecoveryCheckpoint } from '../src/recovery-model.ts'
import { initializeNetwork, seededRandom } from '../src/recovery-network.ts'
import { restoredChecks, routeAssignments, routeContext, routeSchedule } from '../benchmark/routes.ts'
import { courseFor, interventionCommands, setupCommands } from '../benchmark/scenarios.ts'
import { changeInWeights, replayFeedback, runTransfer, transferCourse, transferSchedule } from '../benchmark/transfer.ts'
import { createOnlineLearner, newOnlineCheckpoint, observedTargets, openOnlinePolicy, saveOnlineCheckpoint } from '../src/online-learner.ts'
import type { TrainingTransition } from '../src/training-data.ts'

test('route memory audit distinguishes missing, zero, negative and truncated matches without edits', () => {
  const ctx = routeContext('wooden_pickaxe', 20, 20, false)
  const model = createOnlineLearner(newOnlineCheckpoint())
  model.observe({ ...ctx, selected: 'explore_east', outcome: 'succeeded', after: ctx.before })
  const saved = model.snapshot()
  const entry = saved.memory[0]
  // The newest example need not be among the three closest. A silent
  // example still divides the other contributions by three.
  saved.memory = [[0, 0, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1], [0, 0, 0, 2]].map((target, i) => {
    const x = [...entry.x]
    if (i === 2) x[1] += 0.5
    if (i === 3) x[1] += 0.75
    return { x, target }
  })
  saved.updates = 4
  const before = structuredClone(saved)
  const rows = inspectRouteRecall(saved, ctx)
  const east = rows.filter(r => r.candidate === 'explore_east')
  const west = rows.filter(r => r.candidate === 'explore_west')
  assert.deepEqual(east.map(r => r.slot), [0, 1, 2])
  assert.ok(east.every(r => r.matches === 4 && r.used === 3))
  assert.ok(Math.abs(east[2].squaredDistance! - 0.25) < 1e-9)
  assert.ok(Math.abs(east[0].recallBonus + 0.025) < 1e-9)
  assert.equal(west.length, 1)
  assert.equal(west[0].slot, null)
  assert.equal(west[0].recallBonus, 0)
  assert.deepEqual(saved, before)
})

test('route worlds balance initial answers and end with both associations reversed', () => {
  assert.equal(new Set(routeAssignments.map(a => a.first + a.open)).size, 4)
  for (const { first, open } of routeAssignments) {
    const rounds = routeSchedule(first, open)
    const probes = rounds.filter(r => !r.update)
    assert.equal(probes.length, 9)
    assert.equal(rounds.length - probes.length, 32)
    for (const item of ['sweet_berries', 'wooden_pickaxe']) {
      const byCue = probes.filter(p => p.item === item)
      assert.notEqual(byCue[0].open, byCue.at(-1)!.open)
      assert.equal(byCue[0].open, byCue.find(p => p.stage === 'learn-B')!.open)
      assert.equal(rounds.filter(p => p.item === item && p.update && p.open === 'east').length, 8)
    }
    const c = routeContext(first, 20, 20, false)
    assert.deepEqual(c.candidates.map(a => a.distance), [14, 14])
    assert.deepEqual(c.candidates, routeContext(first, 20, 20, true).candidates.reverse())
    assert.deepEqual(c.before.inventory, {})
    assert.ok(c.candidates.every(a => !a.triedRecently && !a.failedRecently))
  }
})

test('held-out courses have new layouts, mirrored objectives and no overwritten resources', () => {
  const rows = transferSchedule()
  const seen = new Set(rows.map(r => r.fixtureSha256))
  assert.equal(seen.size, 12)
  const legacy = new Set([101, 102, 201, 202, 203].flatMap(seed =>
    (['berry_harvest', 'wooden_tools'] as const).map(task => JSON.stringify(setupCommands(courseFor(seed, task))))))
  for (const hash of seen) {
    const cases = rows.filter(r => r.fixtureSha256 === hash)
    const { course, seed, task, arm } = cases[0]
    assert.ok(cases.every(c => (c.arm === 'adapt') === (arm === 'adapt')))
    const setup = setupCommands(course)
    assert.ok(!legacy.has(JSON.stringify(setup)))
    const locations = setup.filter(s => s.startsWith('setblock ')).map(s => s.split(' ').slice(1, 4).join(' '))
    assert.equal(new Set(locations).size, locations.length)
    const mirror = transferCourse(seed + (course.direction === 1 ? 2 : -2), task)
    assert.equal(mirror.item, course.item)
    assert.equal(mirror.direction, -course.direction)
    assert.equal(course.item, task === 'berry_harvest' ? 'sweet_berries' : 'wooden_axe')
    assert.deepEqual(mirror.chest, [-course.chest[0], ...course.chest.slice(1)])
    for (const p of task === 'berry_harvest' ? course.alternateBerryPatch : [course.alternate]) {
      assert.ok(!locations.includes(p.join(' ')))
    }
  }
})

test('training precedes all probes and each comparison covers exactly the same cases', () => {
  const plan = transferSchedule()
  assert.equal(new Set(plan.map(r => r.id)).size, 136)
  assert.ok(plan.slice(0, 8).every(r => r.arm === 'adapt'))
  assert.ok(plan.slice(8).every(r => r.arm !== 'adapt'))
  assert.deepEqual(plan.slice(0, 8).map(r => r.task),
    ['berry_harvest', 'berry_harvest', 'wooden_tools', 'wooden_tools',
      'wooden_tools', 'wooden_tools', 'berry_harvest', 'berry_harvest'])
  const probes = plan.slice(8)
  const groups = Object.groupBy(probes, r => [r.branch, r.stage, r.arm, r.repeat].join('.'))
  assert.equal(Object.keys(groups).length, 16)
  const hashes = [...new Set(probes.map(p => p.fixtureSha256))].sort()
  assert.equal(hashes.length, 8)
  for (const rows of Object.values(groups)) assert.deepEqual(rows!.map(r => r.fixtureSha256).sort(), hashes)
})

test('rebuilding from executed transitions checks real weight changes and ignores cancellations', () => {
  const start = newOnlineCheckpoint()
  const reference = createOnlineLearner(start)
  const feedback: TrainingTransition[] = []
  for (const outcome of ['failed', 'succeeded', 'cancelled', 'failed'] as const) {
    const c = routeContext('sweet_berries', 20, 20, false)
    const row = { ...c, selected: reference.choose(c)!, outcome, after: c.before }
    reference.observe(row)
    feedback.push(row)
  }
  const replayed = replayFeedback(start, feedback, true)
  assert.deepEqual(replayed, reference.snapshot())
  assert.equal(replayed.updates, 3)
  assert.equal(start.updates, 0)
  const changes = changeInWeights(start, replayed)
  assert.equal(Object.values(changes).reduce((sum, group) => sum + group.count, 0), 1704)
  assert.ok(changes.outcomes.l2 > 0)
  assert.notDeepEqual(replayFeedback(start, feedback, false).heads, replayed.heads)
})

test('benchmark explanation agrees with the actual ranker and never updates it', () => {
  const c = routeContext('sweet_berries', 20, 20, false)
  const row = { ...c, selected: c.candidates[0].id, outcome: 'failed' as const, after: c.before }
  const live = createOnlineLearner()
  live.observe(row)
  const frozen = createOnlineLearner(live.snapshot(), { learn: false, recall: false })
  frozen.observe(row)
  for (const model of [live, frozen]) {
    const before = model.snapshot()
    for (const a of c.candidates) assert.equal(model.explain(c, a).total, model.score(c, a))
    assert.deepEqual(model.snapshot(), before)
  }
  assert.equal(frozen.explain(c, c.candidates[0]).recallBonus, 0)
  assert.equal(live.explain(c, c.candidates[0]).recallBonus, -0.3)
  assert.deepEqual(observedTargets(row), [1, 0, 0])
  assert.throws(() => observedTargets({ ...row, outcome: 'cancelled' }))
})

test('tool audit separates unavailable, excluded, outranked and selected storage', () => {
  const ctx = routeContext('wooden_pickaxe', 20, 20, false)
  const before = { ...ctx.before, inventory: { wooden_pickaxe: 2 }, stocked: 1 }
  const pick = (id: string, failedRecently = false) => ({ id, triedRecently: failedRecently, failedRecently })
  const store = pick('store_wooden_pickaxe')
  const craft = pick('craft_wooden_pickaxe')
  const wrong = pick('craft_wooden_axe')
  const failed = (action: typeof store) => pick(action.id, true)
  function inspect(candidates: typeof store[], selected: string, stock: number | null = 1) {
    const row = { ...ctx, before: { ...before, stocked: stock }, type: 'transition' as const, ms: 500,
      candidates, selected, outcome: 'failed' as const, after: before }
    return inspectTrajectory(newOnlineCheckpoint(), [row], true).tools[0]
  }
  const missing = inspect([craft], craft.id, null)
  assert.ok(!missing.covered && !missing.storeOffered && !missing.storeExcluded)
  const blocked = inspect([failed(store), craft], craft.id)
  assert.ok(blocked.covered && blocked.storeOffered && blocked.storeExcluded)
  assert.equal(blocked.storeRank, undefined)
  assert.equal(blocked.withoutGuard, store.id)
  const lost = inspect([craft, store], craft.id)
  assert.equal(lost.storeRank, 2)
  assert.equal(lost.recipeRank, 1)
  const fallback = inspect([failed(store), failed(craft)], store.id)
  assert.equal(fallback.storeRank, 1)
  assert.ok(!fallback.storeExcluded && !fallback.recipeExcluded)
  const alternate = inspect([failed(craft), wrong, store], wrong.id)
  assert.ok(alternate.recipeExcluded && alternate.wrongRecipe)
  assert.equal(alternate.withoutGuard, craft.id)
})

test('interrupted transfer resumes from validated feedback without learning a cancelled attempt twice', async t => {
  const root = mkdtempSync(join(tmpdir(), 'transfer-restart-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const output = join(root, '.learning', 'test')
  mkdirSync(output, { recursive: true })
  const initial = join(output, 'starting-model.json')
  const state = newOnlineCheckpoint()
  saveOnlineCheckpoint(initial, state)
  const original = readFileSync(initial)
  writeFileSync(join(root, defaultRecoveryCheckpoint), JSON.stringify({
    version: 1, dataVersion: 1, features: state.features, horizon: 3, updates: 0,
    network: initializeNetwork(state.features.length, 16, seededRandom(2)),
  }))
  const quiet = t.mock.method(console, 'log', () => {})
  let calls = 0
  let ctl = new AbortController()
  const stub: TrialRunner = async (trial, config) => {
    calls++
    const online = config.online?.start(config.directory)
    if (config.split === 'development') {
      const c = routeContext('sweet_berries', 20, 20, false)
      const policy = openOnlinePolicy(online!.config)
      const row = { ...c, selected: policy.choose(c)!, outcome: 'failed' as const, after: c.before }
      policy.observe(row)
      writeFileSync(join(config.directory, 'feedback.json'), JSON.stringify([{ ms: 1, transition: row }]))
    }
    if (calls === 2 || calls === 11) ctl.abort()
    const status = ctl.signal.aborted ? 'cancelled' : calls === 4 ? 'error' : 'deadline'
    return { ...trial, status, observedUntilMs: 1, onlineCheckpoint: online?.before,
      onlineFinal: online?.finish(status) } as Awaited<ReturnType<TrialRunner>>
  }
  const resume = () => runTransfer(root, output, 25567, initial, ctl.signal, stub, true)
  await assert.rejects(runTransfer(root, output, 25567, initial, ctl.signal, stub), /abort/i)
  assert.equal(lines(join(output, 'results.jsonl')).length, 1)
  ctl = new AbortController()
  await assert.rejects(runTransfer(root, output, 25568, initial, ctl.signal, stub, true), /Schedule/)
  await assert.rejects(resume(), /abort/i)
  ctl = new AbortController()
  await resume()
  const results = lines<Result>(join(output, 'results.jsonl'))
  assert.equal(results.length, 136)
  assert.deepEqual(results.slice(0, 8).map(r => r.onlineFinal!.updates), [1, 2, 3, 4, 1, 2, 3, 4])
  assert.equal(lines(join(output, 'attempts.jsonl')).length, 139)
  assert.equal(lines(join(output, 'updates.jsonl')).length, 8)
  assert.deepEqual(readFileSync(initial), original)
  await resume()
  quiet.mock.restore()
  assert.equal(calls, 139)
})

test('a post-deadline deposit cannot turn a miss into a scored completion', t => {
  const batch = mkdtempSync(join(tmpdir(), 'benchmark-cutoff-'))
  t.after(() => rmSync(batch, { recursive: true, force: true }))
  const dir = 'cutoff'
  const folder = join(batch, dir)
  mkdirSync(folder)
  const trial = { seed: 202, task: 'wooden_tools', scenario: 'table_moved', policy: 'rule_based' } as const
  const course = courseFor(trial.seed, trial.task)
  const result = { ...trial, dir, applied: true, requestedAtMs: 1000, failedActions: 0, modelCalls: 0,
    stockTarget: 3, receiptTarget: 1, status: 'deadline', jointSuccess: false, observedUntilMs: 150000,
    lastInBudgetSample: { stock: 2, received: 1 }, shutdownSample: { stock: 3, received: 1 },
    helpReceiptMs: 1500 } as Result
  const events = [
    { type: 'trial_setup', ms: 0, course, budgetSeconds: 150 },
    { type: 'interruption_requested', ms: 1001, checkpointStock: 1, checkpointHeld: 0 },
    { type: 'intervention_applied', ms: 1100, commands: interventionCommands(trial.scenario, course) },
    { type: 'help_finished', ms: 1800 },
    { type: 'resumed', ms: 2200, changes: { craftingTable: 'present', returned: true } },
    { type: 'server_sample', ms: 2500, received: 1, stock: 1 },
    { type: 'server_sample', ms: 149999, received: 1, stock: 2 },
    { type: 'server_sample', ms: 150001, received: 1, stock: 3 },
    { type: 'shutdown_sample', ms: 150100, received: 1, stock: 3 },
  ]
  writeFileSync(join(folder, 'events.jsonl'), events.map(e => JSON.stringify(e)).join('\n'))
  writeFileSync(join(folder, 'result.json'), JSON.stringify(result))
  writeFileSync(join(folder, 'training.jsonl'), JSON.stringify({
    ...trial, type: 'episode', status: 'deadline', split: 'evaluation',
  }))
  const { info } = summarizeRun(batch, result, 'legacy')
  assert.equal(info.requestMs, 1000)
  assert.equal(info.stock, 2)
  assert.equal(info.success, false)
  assert.equal(info.lastStage, 'partial_stock')
  assert.equal(info.reportedFixture, 'present')
  assert.equal(info.finishHelpToStockMs, 149999 - 1800)
  assert.equal(info.costMs, 150000)
})

test('both restored checkpoints get the two final cues without training or unequal order', () => {
  let originalFirst = 0
  for (const assignment of routeAssignments) {
    const rows = restoredChecks(assignment)
    const final = routeSchedule(assignment.first, assignment.open).slice(-2)
    assert.equal(rows.length, 4)
    assert.ok(rows.every(r => !r.update))
    originalFirst += Number(rows[0].restore === 'original')
    for (const variant of ['control', 'original']) {
      assert.deepEqual(rows.filter(r => r.restore === variant).map(({ restore, ...r }) => r), final)
    }
  }
  assert.equal(originalFirst, 2)
})

test('paired effects match the actual fixture and expose losses even when net wins are tied', () => {
  const rows = [1, 2].flatMap(repeat => [402, 404, 406].map(seed => {
    const success = seed === (repeat === 1 ? 402 : 404)
    return { seed, task: 'wooden_tools', suite: 'transfer', split: 'evaluation', scored: seed !== 406 || repeat === 1,
      branch: 'shared', stage: 'T0', arm: 'full', repeat, fixtureSha256: 'case-' + seed, success,
      costMs: success ? 60000 : 150000, completeMs: success ? 60000 : undefined } as TrialInfo
  }))
  const effect = pairedEffects(rows.reverse()).find(row =>
    row.name === 'T0 to repeat' && row.task === 'both' && row.mode === 'full')!
  assert.equal(effect.pairs, 2)
  assert.equal(effect.fromWins, 1)
  assert.equal(effect.toWins, 1)
  assert.equal(effect.lostCases, '402-axe')
  assert.equal(effect.gainedCases, '404-axe')
  assert.equal(effect.meanCostChangeMs, 0)
  assert.equal(effect.meanChangeBothWonMs, null)
})
