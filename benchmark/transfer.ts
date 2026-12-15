import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Coordinates } from '../src/benchmark-protocol.ts'
import {
  createOnlineLearner, readOnlineCheckpoint, saveOnlineCheckpoint, type OnlineCheckpoint,
} from '../src/online-learner.ts'
import { defaultRecoveryCheckpoint, readRecoveryCheckpoint } from '../src/recovery-model.ts'
import type { TrainingTransition } from '../src/training-data.ts'
import { json, lines, type Result } from './evidence.ts'
import { onlineBatch } from './online.ts'
import type { TrialRunner } from './run.ts'
import { courseFor, setupCommands, interventionCommands, type BenchmarkTask } from './scenarios.ts'

type Order = 'berries-first' | 'axes-first'
type Branch = Order | 'shared'
type Stage = 'T0' | 'T1' | 'T2'
type Arm = 'adapt' | 'full' | 'weights' | 'no-replay' | 'rule_based' | 'learned'
type Mode = { branch: Branch; stage: Stage; arm: Arm; repeat: number }
const orders: Order[] = ['berries-first', 'axes-first']
const tasks: BenchmarkTask[] = ['berry_harvest', 'wooden_tools']
const adaptationSeeds = [302, 304]
const probeSeeds = [402, 404, 406, 408]
const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

/** Two mirrors of each authored geometry. All tools are axes, on both sides.
 *  Keep the normal Survival skills, help request, quantities and time limit. */
export function transferCourse(seed: number, task: BenchmarkTask): ReturnType<typeof courseFor> {
  if (![...adaptationSeeds, ...probeSeeds].includes(seed)) throw new Error('Unknown transfer course')
  const development = adaptationSeeds.includes(seed)
  const family = development ? 'training' : seed < 406 ? 'south' : 'north'
  const direction = seed % 4 === 2 ? 1 : -1
  const xyz = (x: number, z: number): Coordinates => [direction * x, 80, z]
  const design = {
    training: { chest: xyz(3, 2), table: xyz(2, -2), alternate: xyz(5, 2), requester: xyz(11, 1),
      xs: [3, 6, 9], zs: [7, 11] },
    south: { chest: xyz(1, 3), table: xyz(3, -2), alternate: xyz(6, 2), requester: xyz(12, -2),
      xs: [4, 7, 10], zs: [6, 10] },
    north: { chest: xyz(3, -1), table: xyz(1, 2), alternate: xyz(4, -5), requester: xyz(10, 4),
      xs: [2, 5, 8], zs: [-7, -11] },
  }[family]
  const { xs, zs, ...locations } = design
  const patch = (side: number) => task === 'berry_harvest' ? xs.flatMap(x => zs.map(z => xyz(side * x, z))) : []
  return { ...courseFor(seed, task), ...locations, direction, offset: 0,
    berryPatch: patch(-1), alternateBerryPatch: patch(1) }
}

function caseFor(seed: number, task: BenchmarkTask) {
  const course = transferCourse(seed, task)
  const scenario = task === 'berry_harvest' ? 'berry_patch_moved' as const : 'table_moved' as const
  const fixture = { setup: setupCommands(course), change: interventionCommands(scenario, course), goal: course.goal }
  return { seed, task, scenario, course, fixtureSha256: sha(JSON.stringify(fixture)) }
}

export function transferSchedule() {
  const training = orders.flatMap(branch => {
    const ordered = branch === 'berries-first' ? tasks : [...tasks].reverse()
    return ordered.flatMap((task, index) => adaptationSeeds.map(seed => ({
      branch, stage: index === 0 ? 'T1' as const : 'T2' as const, arm: 'adapt' as const, repeat: 1,
      ...caseFor(seed, task),
    })))
  })
  // Save all checkpoints before any probes. Test each frozen condition on
  // each case, rotating which arm goes first. Repeat T0 to gauge run noise.
  const modes: Mode[] = []
  for (const [i, branch] of orders.entries()) {
    const repeat = i + 1
    modes.push(
      { branch: 'shared', stage: 'T0', arm: 'full', repeat },
      { branch, stage: 'T1', arm: 'weights', repeat: 1 },
      { branch, stage: 'T2', arm: 'no-replay', repeat: 1 },
      { branch: 'shared', stage: 'T0', arm: i === 0 ? 'rule_based' : 'learned', repeat: 1 },
      { branch, stage: 'T1', arm: 'full', repeat: 1 },
      { branch: 'shared', stage: 'T0', arm: 'weights', repeat },
      { branch, stage: 'T2', arm: 'full', repeat: 1 },
      { branch, stage: 'T2', arm: 'weights', repeat: 1 },
    )
  }
  const probes = probeSeeds.flatMap((seed, i) => (i % 2 === 0 ? tasks : [...tasks].reverse())
    .map(task => caseFor(seed, task))).flatMap((fixture, index) => {
    const shift = (index * 3) % modes.length
    return [...modes.slice(shift), ...modes.slice(0, shift)].map(mode => ({ ...mode, ...fixture }))
  })
  return [...training, ...probes].map((row, i) => ({
    id: [String(i + 1).padStart(3, '0'), row.branch, row.stage, row.arm, row.seed,
      row.task === 'berry_harvest' ? 'berries' : 'axes'].join('-'), ...row,
  }))
}

export type TransferEntry = ReturnType<typeof transferSchedule>[number]

export function changeInWeights(before: OnlineCheckpoint, after: OnlineCheckpoint) {
  function compare(from: number[], to: number[]) {
    return { count: from.length, changed: to.filter((v, i) => v !== from[i]).length,
      l2: Math.hypot(...to.map((v, i) => v - from[i])) }
  }
  return {
    outcomes: compare(before.heads.flatMap(p => p.w), after.heads.flatMap(p => p.w)),
    recurrent: compare(before.recurrent.flatMap(p => p.w), after.recurrent.flatMap(p => p.w)),
    value: compare(before.value.w, after.value.w),
    policy: compare(before.policy.w, after.policy.w),
  }
}

// A shadow update sees exactly the actions executed by the main model. With
// replay off, the memory reservoir's random stream also differs. Neither
// checkpoint can retrieve examples in the replay comparison at evaluation.
export function replayFeedback(start: OnlineCheckpoint, feedback: TrainingTransition[], replay: boolean) {
  const learner = createOnlineLearner(start, { replay })
  for (const row of feedback) learner.observe(row)
  return learner.snapshot()
}

export async function runTransfer(root: string, output: string, port: number, initial: string,
  cancelled: AbortSignal, runTrial: TrialRunner, resume = false) {
  const start = readOnlineCheckpoint(initial)
  const saved = (branch: Branch, stage: Stage, arm: Arm) => join(output, `${branch}-${stage}-${arm}.json`)
  const recoveryModel = readRecoveryCheckpoint(resume ? join(output, 'recovery-model.json') : join(root, defaultRecoveryCheckpoint))
  const recovery = JSON.stringify(recoveryModel, null, 2) + '\n'
  const checkpoint = { path: join(output, 'recovery-model.json'), updates: recoveryModel.updates, sha256: sha(recovery) }
  const memoryFile = join(output, 'repairs.json')
  const plan = transferSchedule()
  const budgetSeconds = 150
  const manifest = {
    port, budgetSeconds, initialSha256: sha(readFileSync(initial)), recoverySha256: checkpoint.sha256,
    training: 'Development feedback only. Two episodes per task in each order. Reset to T0 between orders.',
    probes: 'Frozen. Weights and no-replay clear retrieval. Repeat T0 to measure variability.',
    plan,
  }
  const manifestFile = join(output, 'plan.json')
  const resultFile = join(output, 'results.jsonl')
  const attemptFile = join(output, 'attempts.jsonl')
  if (resume) {
    assert.deepEqual(json(manifestFile), manifest, 'Schedule, port or checkpoint changed')
    assert.equal(sha(readFileSync(checkpoint.path)), checkpoint.sha256)
    assert.deepEqual(json(memoryFile), [])
    assert.deepEqual(readOnlineCheckpoint(saved('shared', 'T0', 'full')), start)
    assert.deepEqual(readOnlineCheckpoint(saved('shared', 'T0', 'weights')), { ...start, memory: [] })
  } else {
    writeFileSync(checkpoint.path, recovery, { flag: 'wx' })
    writeFileSync(memoryFile, '[]\n', { flag: 'wx' })
    saveOnlineCheckpoint(saved('shared', 'T0', 'full'), start)
    saveOnlineCheckpoint(saved('shared', 'T0', 'weights'), { ...start, memory: [] })
    writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  }
  const done = existsSync(resultFile) ? lines<Result>(resultFile) : []
  const attempts = existsSync(attemptFile) ? lines<Result>(attemptFile) : []
  assert.deepEqual(done.map(r => r.id), plan.slice(0, done.length).map(e => e.id))
  const updates: object[] = []
  let adaptive = start
  let shadow = start
  let branch: Branch | undefined
  let unscored = 0

  // A restart reconstructs both branches from captured development feedback.
  // No completed episode is replayed in Minecraft or added twice to the data.
  for (const [index, entry] of plan.entries()) {
    cancelled.throwIfAborted()
    const { task, seed, scenario, course, arm, stage } = entry
    const learning = arm === 'adapt'
    const split = learning ? 'development' : 'evaluation'
    const policy = arm === 'learned' || arm === 'rule_based' ? arm : 'online'
    if (learning && entry.branch !== branch) {
      branch = entry.branch
      adaptive = start
      shadow = start
    }
    const source = saved(entry.branch, stage, arm)
    let record: Result | undefined = done[index]
    if (!record) {
      const prior = attempts.filter(r => r.id === entry.id)
      const recorded = prior.find(r => r.status !== 'error' && r.status !== 'cancelled')
      if (recorded) record = recorded
      if (learning) saveOnlineCheckpoint(source, adaptive)
      let errors = prior.filter(r => r.status === 'error').length
      if (errors >= 2) record ??= prior.findLast(r => r.status === 'error')
      for (let attempt = prior.length + 1; !record; attempt++) {
        const dir = entry.id + (attempt === 1 ? '' : '-attempt-' + attempt)
        const directory = join(output, dir)
        if (existsSync(directory)) throw new Error('Review unfinished directory before resuming: ' + dir)
        mkdirSync(directory)
        console.log('Transfer', dir, '/', plan.length)
        const online = policy === 'online' ? onlineBatch(root, directory, split, source) : undefined
        const result = await runTrial({ seed, task, scenario, policy }, {
          directory, port, budgetSeconds, paperSource: join(root, 'test-server'), cancelled, studyCourse: course,
          memoryFile, learnRepairs: false, recordTraining: true, split, checkpoint, online,
        })
        const attemptRow = { id: entry.id, dir, attempt, branch: entry.branch, stage, arm, repeat: entry.repeat,
          fixtureSha256: entry.fixtureSha256, ...result }
        writeFileSync(join(directory, 'result.json'), JSON.stringify(attemptRow, null, 2) + '\n')
        appendFileSync(attemptFile, JSON.stringify(attemptRow) + '\n')
        cancelled.throwIfAborted()
        if (result.status === 'cancelled') throw new Error('Transfer cancelled')
        if (result.status === 'error' && ++errors < 2) continue
        record = attemptRow
      }
      appendFileSync(resultFile, JSON.stringify(record) + '\n')
      console.log('Outcome', record.status, record.completedAtMs ?? record.observedUntilMs, record.lastInBudgetSample)
    }
    const dir = record.dir!
    assert.equal(dir, entry.id + (record.attempt === 1 ? '' : '-attempt-' + record.attempt))
    const directory = join(output, dir)
    assert.deepEqual(json(join(directory, 'result.json')), JSON.parse(JSON.stringify(record)))
    assert.equal(record.fixtureSha256, entry.fixtureSha256)
    if (record.status === 'error' || record.status === 'cancelled') {
      unscored++
      if (learning) throw new Error('Cannot construct a matched training sequence after an unscored development trial')
    } else if (learning) {
      const rows = json<{ transition: TrainingTransition }[]>(join(directory, 'feedback.json'))
      const feedback = rows.map(r => r.transition)
      const live = readOnlineCheckpoint(join(directory, 'online-model.json'))
      const rebuilt = replayFeedback(adaptive, feedback, true)
      assert.equal(sha(JSON.stringify(adaptive) + '\n'), record.onlineCheckpoint?.sha256)
      assert.equal(sha(JSON.stringify(live) + '\n'), record.onlineFinal?.sha256)
      assert.equal(sha(JSON.stringify(rebuilt) + '\n'), record.onlineFinal?.sha256, 'Feedback mismatch in ' + dir)
      shadow = replayFeedback(shadow, feedback, false)
      updates.push({ dir, before: adaptive.updates, after: live.updates, feedback: feedback.length,
        failures: feedback.filter(r => r.outcome === 'failed').length,
        cancelled: feedback.filter(r => r.outcome === 'cancelled').length,
        checksumVerified: true, changes: changeInWeights(adaptive, live) })
      adaptive = live
      if (plan[index + 1].stage !== stage || plan[index + 1].branch !== entry.branch) {
        const copies: [Arm, OnlineCheckpoint][] = [['full', live], ['weights', { ...live, memory: [] }],
          ['no-replay', { ...shadow, memory: [] }]]
        for (const [type, state] of copies) {
          const file = saved(entry.branch, stage, type)
          if (existsSync(file)) assert.deepEqual(json(file), JSON.parse(JSON.stringify(state)))
          else saveOnlineCheckpoint(file, state)
        }
      }
      if (index >= done.length || index === done.length - 1) {
        writeFileSync(join(output, 'updates.jsonl'), updates.map(row => JSON.stringify(row)).join('\n') + '\n')
      }
    }
  }
  if (unscored) throw new Error(`${unscored} unscored probe(s) in results.jsonl`)
  console.log('Transfer study completed', output)
}
