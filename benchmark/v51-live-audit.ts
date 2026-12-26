// Read-only with respect to the server and its session files. Replay the
// same observed actions through both heads to isolate changes in ranking.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pythonPolicy, type PythonScores } from '../src/python-bridge.ts'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import type { FieldExperiment } from '../src/benchmark-protocol.ts'
import { courseFor } from './scenarios.ts'
import { productItem } from '../src/recipes.ts'
import { hash, json, lines, summarizeRun, type Result } from './evidence.ts'

type Arm = 'V5' | 'V51' | 'V52'
type Trial = Pick<Result, 'seed' | 'task' | 'scenario'> & { arm: Arm; preciseHandoff?: boolean; product?: FieldExperiment['product'] }
const [folder, old, next, output] = process.argv.slice(2)
const planFile = join(folder, 'plan.json')
const { plan, headHashes, baseHash, budgetSeconds } = json<{
  plan: Trial[]; headHashes: Record<Arm, string>; baseHash: string; budgetSeconds: number
}>(planFile)
const sequence = 'V52' in headHashes
const axeRepeat = sequence && plan.length === 2
const prior = sequence ? 'V51' : 'V5'
const candidate = sequence ? 'V52' : 'V51'
const fix = !sequence && plan.some(t => t.preciseHandoff !== undefined)
const followup = !sequence && !fix && plan.length === 2 && plan.every(t => t.seed === 308 && t.scenario === 'table_moved')
assert.equal(plan.length, followup || axeRepeat ? 2 : 8)
assert.equal(budgetSeconds, 150)
assert.deepEqual(headHashes, { [prior]: hash(old), [candidate]: hash(next) })
const base = readOnlineCheckpoint(join(folder, '01-' + (axeRepeat ? prior : candidate), 'online-initial.json'))
const trials = []
const setups = new Map<number, string>()
const workers = { previous: await pythonPolicy(base, { head: old }), current: await pythonPolicy(base, { head: next }) }
try {
  for (const [i, { arm, seed, task, scenario, product, preciseHandoff }] of plan.entries()) {
    const index = String(i + 1).padStart(2, '0')
    if (fix || sequence) {
      const pair = axeRepeat ? 3 : Math.floor(i / 2)
      assert.equal(seed, (sequence ? 311 : 305) + pair)
      assert.equal(task, 'wooden_tools')
      assert.equal(scenario, ['table_moved', 'path_blocked', 'stock_advanced', 'table_moved'][pair])
      assert.equal(product, [undefined, 'ladder', 'fence_gate', undefined][pair])
      assert.equal(preciseHandoff, sequence || [true, false, false, true][i % 4])
    }
    assert.equal(arm, fix ? 'V51' : axeRepeat ? [prior, candidate][i] : [candidate, prior, prior, candidate][i % 4])
    const batch = join(folder, index + '-' + arm)
    const dir = [task, seed, scenario, 'online'].join('-')
    const path = join(batch, dir)
    const file = join(path, 'result.json')
    if (!output && !existsSync(file)) break
    const result = json<Result>(file)
    assert.deepEqual([result.seed, result.scenario, result.task], [seed, scenario, task])
    const { info, rows, failures } = summarizeRun(batch, result, 'legacy', dir)
    assert.equal(info.beforeSha256, baseHash)
    assert.equal(info.item, product ? productItem(product, 'oak') : courseFor(seed, task).item)
    const events = lines<{ ms: number; type: string; course: unknown; controls: unknown; experiment: FieldExperiment
      selected?: string; choices: PythonScores[]; result?: string; detail?: {skill?: string; result?: string}
      target?: number; stacks?: { id: number; distance: number; position: { x: number; y: number; z: number } }[] }>(join(path, 'events.jsonl'))
    const setup = events.find(e => e.type === 'trial_setup')!
    assert.deepEqual(setup.controls, { rules: 'full', verifiedAccess: true })
    assert.ok(setup.experiment.confirmLateCraft)
    const { preciseHandoff: actual, ...settings } = setup.experiment
    assert.equal(actual, preciseHandoff)
    if (fix || sequence) assert.ok(settings.protectHandoff && settings.trackDrops && settings.rememberTables && settings.verifyGrid)
    const fixture = JSON.stringify([setup.course, settings, setup.controls, scenario])
    if (i % 2 === 0) setups.set(seed, fixture)
    else assert.equal(setups.get(seed), fixture)
    const scored = events.filter(e => e.ms <= result.observedUntilMs)
    const choices = scored.filter(e => e.type === 'field_choice')
    const replans = readFileSync(join(path, 'bot.log'), 'utf8').match(/^Movement stalled near /gm)?.length ?? 0
    const delayed = scored.filter(e => e.type === 'action' && e.result?.includes('confirmed after a delayed')).length
    const samples = scored.filter(e => e.type === 'server_sample')
    const ticks = [0, ...samples.map(e => e.ms), result.observedUntilMs]
    const largestGapMs = Math.max(...ticks.slice(1).map((t, j) => t - ticks[j]))
    const differences = []
    let project = 0, forced = 0, scores = 0, maxError = 0, maxTemporal = 0
    await Promise.all(Object.values(workers).map(w => w.reset()))
    for (const row of rows) {
      const [left, right] = await Promise.all([workers.previous.decide(row), workers.current.decide(row)])
      const current = arm === prior ? left : right
      assert.equal(current.selected, row.selected)
      if (left.selected !== right.selected) differences.push({ ms: row.ms,
        [prior.toLowerCase()]: left.selected, [candidate.toLowerCase()]: right.selected })
      if (sequence) {
        assert.deepEqual(left.rows, right.rows)
        assert.ok(left.rows.every(r => r.route === undefined))
      }
      if (current.rows.filter(x => x.eligible).length === 1) forced++
      if (row.phase === 'project') {
        const logged = choices[project++]
        assert.equal(logged.selected, row.selected)
        assert.equal(logged.choices.length, current.rows.length)
        for (const [j, score] of current.rows.entries()) {
          const observed = logged.choices[j]
          assert.deepEqual([score.id, score.eligible, score.temporal], [observed.id, observed.eligible, observed.temporal])
          maxError = Math.max(maxError, Math.abs(score.score - observed.score))
          maxTemporal = Math.max(maxTemporal, Math.abs(right.rows[j].temporal!))
          if (!sequence) assert.ok(Math.abs(right.rows[j].score - right.rows[j].temporal! - left.rows[j].score) < 1e-8)
          scores++
        }
      }
      // Use the actual outcome in both replays. We cannot observe what an
      // alternative action would have done on the server.
      await Promise.all(Object.values(workers).map(w => w.observe(row)))
    }
    assert.ok(maxError < 1e-8)
    assert.ok(project <= choices.length)
    const searches = scored.filter(e => e.type === 'receiver_search')
    const handoff = scored.filter(e => e.detail?.skill === 'handoff').map(e => e.detail!.result)
    const receiver = sequence || followup || fix ? { searches: searches.length, targets: searches.filter(e => e.target !== undefined).length,
      errors: scored.filter(e => e.type === 'receiver_move_error').length,
      firstTargets: searches.filter(e => e.target !== undefined).slice(0, 5).map(e => ({
        ms: e.ms, stack: e.stacks?.find(s => s.id === e.target),
      })) } : undefined
    const reserved = scored.find(e => e.detail?.skill === 'handoff' && e.detail.result === 'reserved')
    const collected = scored.find(e => e.detail?.skill === 'handoff' && e.detail.result === 'recipient')
    const delivery = sequence || fix ? { preciseHandoff, drops: info.handoffCount, reservedMs: reserved?.ms,
      announcedMs: info.handoffMs, firstReceiptMs: info.firstReceiptMs,
      pickupDelayMs: reserved && collected ? collected.ms - reserved.ms : null } : undefined
    const summary = { index, arm, delivery, seed, scenario, item: info.item, status: info.status,
      completedMs: info.completeMs, observedMs: info.observedMs, stock: info.stock, received: info.received,
      receiptMs: info.requestToReceiptMs, resumeMs: info.resumeDelayMs, deaths: info.deaths,
      failedActions: failures.length, handoff, receiver, replans, delayed, samples: samples.length, largestGapMs,
      decisions: rows.length, forced, scores, maxError, maxTemporal, differences,
      unmatchedProjectMenus: choices.length - project, meanProjectDecisionMs: info.meanDecisionMs,
      eventsHash: hash(join(path, 'events.jsonl')), trainingHash: hash(join(path, 'training.jsonl')) }
    trials.push(summary)
    console.log(index, arm, info.item, info.status, info.completeMs, rows.length, forced, differences.length, failures.length)
  }
  for (const worker of Object.values(workers)) assert.deepEqual((await worker.snapshot()).base, base)
} finally {
  workers.previous.close()
  workers.current.close()
}
if (output) {
  assert.equal(setups.size, followup || axeRepeat ? 1 : 4)
  const paper = readFileSync(join(folder, 'paper.log'), 'utf8')
  assert.match(paper, /Default game type: SURVIVAL/)
  assert.match(paper, /Stopping server/)
  mkdirSync(output, { recursive: true })
  writeFileSync(join(output, fix ? 'delivery-fix.json' : followup ? 'handoff.json' : 'survival.json'), JSON.stringify({ planHash: hash(planFile), baseHash,
    headHashes, budgetSeconds, trials }, null, 2) + '\n')
}
