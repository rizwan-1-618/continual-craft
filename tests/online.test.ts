import assert from 'node:assert/strict'
import { execFileSync, fork } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { onlineBatch } from '../benchmark/online.ts'
import { usesOpenAIPlanner, type BenchmarkBotConfig, type BenchmarkEvent } from '../src/benchmark-protocol.ts'
import {
  createOnlineLearner, newOnlineCheckpoint, neutralCompass, openOnlinePolicy, readOnlineCheckpoint,
  recipeSlots, saveOnlineCheckpoint, workshopCheckpoint,
} from '../src/online-learner.ts'
import { attempt, context, orders, routes } from '../training/junctions.ts'
import type { DecisionContext } from '../src/training-data.ts'

function temporary(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'online-minecraft-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}

test('one mistake changes a choice even after restart with retrieval and the retry guard off', t => {
  const path = join(temporary(t), 'weights.json')
  const learner = createOnlineLearner(undefined, { guard: false, recall: false })
  const c = context()
  const chosen = learner.choose(c)!
  assert.equal(chosen, routes[0])
  learner.observe(attempt(c, chosen, false))
  assert.notEqual(learner.choose(c), chosen)
  saveOnlineCheckpoint(path, learner.snapshot())
  const checkpoint = readOnlineCheckpoint(path)
  assert.equal(checkpoint.updates, 1)
  const frozen = createOnlineLearner({ ...checkpoint, memory: [] }, { learn: false, guard: false })
  assert.ok(frozen.score(c, c.candidates[0]) < frozen.score(c, c.candidates[1]))
  const recalled = createOnlineLearner(checkpoint)
  assert.ok(recalled.score(c, c.candidates[0]) < frozen.score(c, c.candidates[0]))
  const old = frozen.snapshot()
  frozen.observe(attempt(c, routes[1], true))
  assert.deepEqual(frozen.snapshot(), old)
  const followup = attempt(c, routes[1], true)
  learner.resetContext()
  learner.observe(followup)
  recalled.observe(followup)
  assert.deepEqual(recalled.snapshot(), learner.snapshot())
})

test('repeated failures overturn a previously demonstrated route without a retry guard', () => {
  const c = context()
  const learner = createOnlineLearner(undefined, { guard: false, recall: false })
  for (let i = 0; i < 10; i++) {
    learner.resetContext()
    learner.observe(attempt(c, routes[1], true), 'demonstration')
  }
  learner.resetContext()
  assert.equal(learner.choose(c), routes[1])
  let failures = 0
  while (learner.choose(c) === routes[1] && failures < 6) {
    learner.observe(attempt(c, routes[1], false))
    learner.resetContext()
    failures++
  }
  const frozen = createOnlineLearner({ ...learner.snapshot(), memory: [] }, { learn: false, guard: false })
  assert.notEqual(frozen.choose(c), routes[1])
  assert.ok(failures < 6)
})

test('self-directed route acquisition and retention in all six task orders and route assignments', t => {
  // Each simulated junction has one open path leading to a dropped item.
  // Offer exactly the same actions for every task. Only the learner's own
  // choice gets a consequence. The correct route never enters the features.
  for (const replay of [false, true]) {
    let learned = 0
    let retained = 0
    for (const assignment of orders) for (const order of orders) {
      const learner = createOnlineLearner(undefined, { replay, guard: false })
      for (const [stage, task] of order.entries()) {
        for (let i = 0; i < 32; i++) {
          learner.resetContext()
          const c = context(task, i % 3)
          const selected = learner.choose(c)!
          learner.observe(attempt(c, selected, selected === routes[assignment[task]]))
        }
        const checkpoint = learner.snapshot()
        assert.equal(checkpoint.memory.length, Math.min(64, (stage + 1) * 32))
        const probe = createOnlineLearner({ ...checkpoint, memory: [] }, { learn: false, guard: false })
        for (const seen of order.slice(0, stage + 1)) {
          for (let rotation = 0; rotation < 3; rotation++) {
            assert.equal(probe.choose(context(seen, rotation)), routes[assignment[seen]])
          }
          if (seen === task) learned++
          else retained++
        }
      }
    }
    t.diagnostic(`replay=${replay}, acquired ${learned}/108, retained ${retained}/108, all candidate rotations`)
  }
})

test('history changes relative scores and resets on a new segment or cancellation', () => {
  const learner = createOnlineLearner()
  const c = context()
  for (let i = 0; i < 20; i++) learner.observe(attempt(c, routes[i % 2], i % 2 === 1))
  const checkpoint = learner.snapshot()
  assert.notDeepEqual(checkpoint.recurrent, newOnlineCheckpoint().recurrent)
  const margin = (d: DecisionContext) => learner.score(d, d.candidates[0]) - learner.score(d, d.candidates[1])
  const withHistory = margin(c)
  const fresh = margin({ ...c, segment: 2 })
  assert.notEqual(withHistory, fresh)
  assert.equal(margin(c), withHistory)
  assert.equal(learner.observe({ ...attempt(c, routes[0], false), outcome: 'cancelled' }), false)
  assert.equal(margin(c), fresh)
  assert.deepEqual(learner.snapshot(), checkpoint)
  assert.throws(() => learner.observe(attempt(c, 'unavailable', true)), /offered/)
  assert.equal(learner.choose({ ...c, candidates: [] }), undefined)
  const failed = { ...c.candidates[1], failedRecently: true }
  assert.equal(learner.choose({ ...c, candidates: [failed, c.candidates[0]] }), routes[0])
  assert.equal(learner.choose({ ...c, candidates: [failed] }), routes[1])
})

test('only bounded, player-visible progress supplies acquisition and deposit labels', () => {
  const learner = createOnlineLearner()
  const c = context()
  const item = c.objective.item
  const before = { ...c.before, inventory: { [item]: 2 } }
  const store = { ...c.candidates[0], id: 'store_' + item }
  const action = { ...attempt(c, store.id, true), candidates: [store], before }
  learner.observe({ ...action, after: { ...before, inventory: { [item]: 3 } } })
  learner.observe({ ...action, after: { ...before, stocked: 1 } })
  learner.observe({ ...action, after: { ...before, stocked: 1, inventory: { [item]: 1 } } })
  const [surplus, external, deposited] = learner.snapshot().memory
  assert.equal(surplus.target[1], 0)
  assert.equal(external.target[2], 0)
  assert.equal(deposited.target[2], 1)
  assert.ok(deposited.target[3] > 0)
})

test('development persists project and help outcomes. Evaluation and failed batches leave the source intact', t => {
  assert.equal(usesOpenAIPlanner('online'), false)
  const root = temporary(t)
  const dir = (name: string) => {
    const path = join(root, name)
    mkdirSync(path)
    return path
  }
  const batch = onlineBatch(root, dir('batch'), 'development')
  const trial = batch.start(dir('one'))
  const policy = openOnlinePolicy(trial.config)
  for (const task of [0, 2]) {
    const c = context(task)
    policy.observe(attempt(c, policy.choose(c)!, task === 2))
  }
  const final = trial.finish('deadline')
  assert.equal(final.updates, 2)
  const saved = readFileSync(trial.config.path)
  const next = batch.start(dir('two'))
  assert.deepEqual(next.before, final)
  openOnlinePolicy(next.config).observe(attempt(context(), routes[0], false))
  assert.equal(next.finish('error').updates, 3)
  assert.deepEqual(batch.start(dir('three')).before, final)
  const evaluation = onlineBatch(root, dir('eval'), 'evaluation', trial.config.path)
  const frozen = evaluation.start(dir('four'))
  const reader = openOnlinePolicy(frozen.config)
  reader.observe(attempt(context(), routes[1], true))
  assert.deepEqual(frozen.finish('joint_success'), final)
  assert.deepEqual(readFileSync(trial.config.path), saved)
  assert.deepEqual(readFileSync(frozen.config.path), saved)
  assert.throws(() => onlineBatch(root, dir('missing'), 'evaluation'), /ENOENT/)
})

test('invalid checkpoints cannot overwrite a working model', t => {
  const directory = temporary(t)
  const path = join(directory, 'weights.json')
  const initial = newOnlineCheckpoint()
  saveOnlineCheckpoint(path, initial)
  initial.heads[0].w[0] = NaN
  assert.throws(() => saveOnlineCheckpoint(path, initial), /Invalid/)
  assert.deepEqual(readOnlineCheckpoint(path), newOnlineCheckpoint())
  assert.deepEqual(readdirSync(directory), ['weights.json'])
  for (const change of [{ version: 'minecraft-online-v1' }, { features: [] }, { recurrent: [] }, { memory: [{}] }]) {
    writeFileSync(path, JSON.stringify({ ...newOnlineCheckpoint(), ...change }))
    assert.throws(() => readOnlineCheckpoint(path), /Invalid/)
  }
})

test('the bot learns across a mocked deposit, help interruption and resumption without recording', { timeout: 5000 }, async t => {
  const directory = temporary(t)
  const path = join(directory, 'checkpoint.json')
  saveOnlineCheckpoint(path, newOnlineCheckpoint())
  const config: BenchmarkBotConfig = {
    port: 0, policy: 'online', goal: 'Stock two berries', online: { split: 'development', path },
    stock: { chest: [0, 0, 0], item: 'sweet_berries', quantity: 2 },
    memoryFile: join(directory, 'repairs.json'), learnRepairs: false,
  }
  const child = fork(new URL('../src/bot.ts', import.meta.url), [], {
    execArgv: ['--import', new URL('../training/mock-gameplay.ts', import.meta.url).href],
    env: { BOT_OWNER: 'OfflinePlayer', PHASE4_CONFIG: JSON.stringify(config) },
    silent: true,
  })
  t.after(() => { child.kill() })
  let log = ''
  child.stderr!.on('data', chunk => { log += chunk })
  const actions: string[] = []
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', code => reject(new Error(`Test bot exited ${code} ${log}`)))
    child.on('message', (event: BenchmarkEvent) => {
      if (event.type === 'ready') child.send('start')
      if (event.type === 'first_deposit') child.send('ask')
      if (event.type === 'help_accepted') child.send('world_ready')
      if (event.type === 'stopped' || event.type === 'help_failed') reject(new Error(event.reason))
      if (event.type === 'model_call' || event.type === 'training_transition') reject(new Error(event.type))
      if (event.type === 'action') {
        actions.push(event.phase + '/' + event.id)
        if (actions.length === 3) child.send('stop')
      }
      if (event.type === 'quiescent') resolve()
    })
  })
  assert.deepEqual(actions, ['project/store_sweet_berries', 'help/gather_log_1', 'project/store_sweet_berries'])
  const model = readOnlineCheckpoint(path)
  assert.equal(model.updates, 3)
  assert.deepEqual(model.memory.map(e => e.target.slice(1, 3)), [[0, 1], [1, 0], [0, 1]])
})

test('online trainer skips evaluation, broken runs, duplicate episodes and cancelled actions', t => {
  const root = temporary(t)
  const path = join(root, 'online.json')
  const trainer = fileURLToPath(new URL('../training/online.ts', import.meta.url))
  const c = context()
  const row = { ...attempt(c, routes[0], true), type: 'transition' }
  for (const [dir, split, status] of [['a', 'development', 'deadline'], ['b', 'development', 'deadline'],
    ['c', 'evaluation', 'joint_success'], ['d', 'development', 'error'], ['e', 'development', 'cancelled']]) {
    const header = { type: 'episode', version: 1, policy: 'rule_based', id: dir === 'b' ? 'a' : dir, split, status }
    mkdirSync(join(root, dir))
    writeFileSync(join(root, dir, 'training.jsonl'), [header, row, { ...row, outcome: 'cancelled' }]
      .map(x => JSON.stringify(x)).join('\n'))
  }
  const run = (...args: string[]) => JSON.parse(execFileSync(process.execPath,
    [trainer, '--input', root, '--output', path, ...args], { encoding: 'utf8' }))
  const summary = run('--demonstrations')
  assert.equal(summary.skippedFiles, 4)
  assert.equal(summary.updates, 1)
  assert.ok(readOnlineCheckpoint(path).memory[0].preference)
  assert.equal(run('--resume', path).updates, 2)
  assert.equal(readOnlineCheckpoint(path).memory[1].preference, undefined)
})

test('recent self-feedback uses eight slots, survives reload and leaves older examples available', t => {
  const start = createOnlineLearner()
  for (let i = 0; i < 64; i++) start.observe(attempt(context(), routes[0], true))
  const full = start.snapshot()
  const adapted = createOnlineLearner(full, { recentMemory: true })
  for (let i = 0; i < 12; i++) adapted.observe(attempt(context(1), routes[1], true))
  const snapshot = adapted.snapshot()
  assert.equal(snapshot.memory.length, 64)
  assert.deepEqual(snapshot.memory.slice(8), full.memory.slice(8))
  assert.ok(snapshot.memory.slice(0, 8).every(e => e.x.some((v, i) => v !== full.memory[0].x[i])))
  const file = join(temporary(t), 'recent.json')
  saveOnlineCheckpoint(file, snapshot)
  const restored = createOnlineLearner(readOnlineCheckpoint(file), { recentMemory: true })
  adapted.resetContext()
  for (const model of [restored, adapted]) model.observe(attempt(context(2), routes[2], true))
  assert.deepEqual(restored.snapshot(), adapted.snapshot())
  const frozen = createOnlineLearner(snapshot, { learn: false, recentMemory: true })
  frozen.observe(attempt(context(2), routes[2], false))
  assert.deepEqual(frozen.snapshot(), snapshot)
  const demonstration = createOnlineLearner(full, { recentMemory: true })
  const regular = createOnlineLearner(full)
  for (const model of [demonstration, regular]) model.observe(attempt(context(1), routes[1], true), 'demonstration')
  assert.deepEqual(demonstration.snapshot(), regular.snapshot())
})

test('neutral compass preserves mean exploration, recipe slots, other actions and saved examples', () => {
  const learner = createOnlineLearner(workshopCheckpoint(newOnlineCheckpoint()))
  for (let i = 0; i < 12; i++) learner.observe(attempt(context(), routes[0], true), 'demonstration')
  const input = learner.snapshot()
  for (const [i, slot] of recipeSlots.entries()) input.policy.w[slot] = i + 1
  const original = structuredClone(input)
  const output = neutralCompass(input)
  assert.deepEqual(input, original)
  assert.deepEqual(output.memory, original.memory)
  assert.deepEqual(output.recurrent, original.recurrent)
  assert.deepEqual(output.value, original.value)
  assert.deepEqual(neutralCompass(output), output)
  for (const slot of recipeSlots) assert.equal(output.policy.w[slot], original.policy.w[slot])
  const prior = createOnlineLearner(input, { learn: false, recall: false })
  const neutral = createOnlineLearner(output, { learn: false, recall: false })
  for (const task of [0, 1, 2]) {
    const c = context(task)
    c.candidates.push({ ...c.candidates[0], id: 'explore_west' })
    const scores = c.candidates.map(x => prior.score(c, x))
    const mean = scores.reduce((a, b) => a + b, 0) / 4
    for (const x of c.candidates) assert.ok(Math.abs(neutral.score(c, x) - mean) < 1e-10)
    const other = { ...c.candidates[0], id: 'craft_stick', produces: 'stick' }
    assert.equal(neutral.score(c, other), prior.score(c, other))
  }
})
