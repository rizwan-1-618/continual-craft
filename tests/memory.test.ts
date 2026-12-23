import assert from 'node:assert/strict'
import test from 'node:test'
import { completeMemory, createOnlineLearner, newOnlineCheckpoint } from '../src/online-learner.ts'
import { attempt, context, routes } from '../training/junctions.ts'

type Options = NonNullable<Parameters<typeof createOnlineLearner>[1]>
// Learn three goal-to-route associations, then reverse them. Returns wins per reversed goal.
function reversal(options: Options) {
  const learner = createOnlineLearner(newOnlineCheckpoint(), { guard: false, ...options })
  const train = (target: number[], task: number) => {
    let wins = 0
    for (let i = 0; i < 32; i++) {
      learner.resetContext()
      const c = context(task, i % 3)
      const selected = learner.choose(c)!
      const success = selected === routes[target[task]]
      wins += Number(success)
      learner.observe(attempt(c, selected, success))
    }
    return wins
  }
  const order = [0, 2, 1]
  for (const task of order) train([0, 1, 2], task)
  return { wins: order.map(task => train([1, 2, 0], task)), learner }
}

test('default learner can repeat a failing route for a whole block after a reversal', () => {
  // Documents the defect the opt-in settings address. Shared features push the
  // failure forecast of untried routes above 1, so the known failure stays on top.
  const { wins } = reversal({})
  assert.deepEqual(wins.slice(1), [0, 0])
})

test('bounded forecasts with earned, recency-weighted memory recover every reversed route', () => {
  const { wins, learner } = reversal({ boundedOutcomes: true, earnedMemory: true, recencyRecall: true })
  assert.ok(wins.every(n => n >= 12), wins.join(','))
  const { memory } = learner.snapshot()
  assert.equal(memory.length, 64)
})

test('earned memory keeps admitting surprising moments once full and stores the newest first', () => {
  const { learner } = reversal({ earnedMemory: true })
  const before = learner.snapshot().memory
  const c = { ...context(0, 0), objective: { item: 'oak_log', quantity: 3 } }
  learner.resetContext()
  learner.observe(attempt(c, routes[2], false))
  const after = learner.snapshot().memory
  assert.equal(after.length, 64)
  assert.equal(after[0].target[0], 1)
  assert.ok(!before.some(e => e.x.every((v, i) => v === after[0].x[i]) && e.target[0] === 1))
  assert.equal(after.filter(e => before.some(b => b.x === e.x || b.x.every((v, i) => v === e.x[i]))).length >= 62, true)
})

test('the new memory settings leave an unconfigured learner unchanged', () => {
  const a = reversal({}).learner.snapshot()
  const b = reversal({ earnedMemory: false, recencyRecall: false, boundedOutcomes: false }).learner.snapshot()
  assert.deepEqual(a, b)
})

test('a fresh success retires the failures stored for the same situation', () => {
  const stored = (options: Options) => {
    const learner = createOnlineLearner(newOnlineCheckpoint(), { guard: false, ...options })
    const c = context(0, 0)
    for (const success of [false, false, true]) {
      learner.resetContext()
      learner.observe(attempt(c, routes[1], success))
    }
    return learner.snapshot().memory.map(e => e.target[0])
  }
  assert.deepEqual(stored({ earnedMemory: true }), [0, 1, 1])
  assert.deepEqual(stored({ earnedMemory: true, supersede: true }), [0])
})

test('the complete memory setting keeps what it learned first and still reverses', () => {
  const { wins, learner } = reversal(completeMemory)
  assert.ok(wins.every(n => n >= 12), wins.join(','))
  assert.ok(learner.snapshot().memory.length <= 64)
})
