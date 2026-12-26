// Offline episodic-memory comparison on the abstract three-way junction.
// Each arm learns three goal-to-route associations from its own outcomes,
// then every association is reversed. Nothing here starts a server.
//   node training/memory-study.ts NAME=CHECKPOINT [NAME=CHECKPOINT ...] [--out FILE.csv]
//   node training/memory-study.ts NAME=CHECKPOINT ... --random FIRST_SEED COUNT [--arms a,b] [--noise 0.1] [--out FILE.csv]
import assert from 'node:assert/strict'
import { csv, hash } from '../benchmark/evidence.ts'
import { createOnlineLearner, newOnlineCheckpoint, readOnlineCheckpoint, type OnlineCheckpoint } from '../src/online-learner.ts'
import { seededRandom } from '../src/recovery-network.ts'
import { measure } from './building-experiment.ts'
import { curriculum } from './curriculum.ts'
import { attempt, context, orders, routes } from './junctions.ts'

export const arms = {
  reservoir: {},
  recentQueue: { recentMemory: true },
  earned: { earnedMemory: true },
  earnedRecency: { earnedMemory: true, recencyRecall: true },
  bounded: { boundedOutcomes: true },
  boundedQueue: { boundedOutcomes: true, recentMemory: true },
  boundedEarned: { boundedOutcomes: true, earnedMemory: true },
  full: { earnedMemory: true, recencyRecall: true, boundedOutcomes: true },
  complete: { earnedMemory: true, recencyRecall: true, boundedOutcomes: true, supersede: true },
} as const
const perStage = 32

export function study(initial: OnlineCheckpoint, arm: keyof typeof arms, replay = true) {
  const options = { replay, guard: false, ...arms[arm] }
  const prior = curriculum('test')
  const score = { acquired: 0, retained: 0, reversed: 0, stale: 0, firstWins: 0, reversalWins: 0, earlyReversalWins: 0,
    novelSlots: 0, oldWins: 0, oldCases: 0, checks: 0, attempts: 0 }
  let run = 0
  for (const assignment of orders) for (const order of orders) {
    const learner = createOnlineLearner(initial, options)
    const probe = (target: number[]) => {
      const frozen = createOnlineLearner(learner.snapshot(), { ...options, learn: false })
      return order.map(task => routes.every((_, r) => frozen.choose(context(task, r)) === routes[target[task]]))
    }
    const train = (target: number[], task: number) => {
      const wins = []
      for (let i = 0; i < perStage; i++) {
        learner.resetContext()
        const c = context(task, i % 3)
        const selected = learner.choose(c)!
        wins.push(selected === routes[target[task]])
        learner.observe(attempt(c, selected, wins[i]))
      }
      return wins
    }
    for (const task of order) {
      score.firstWins += train(assignment, task).filter(Boolean).length
      score.acquired += Number(probe(assignment)[order.indexOf(task)])
    }
    score.retained += probe(assignment).filter(Boolean).length
    // Every goal now needs a different route. The old answer always fails.
    const flipped = assignment.map(route => (route + 1) % 3)
    for (const task of order) {
      const wins = train(flipped, task)
      score.reversalWins += wins.filter(Boolean).length
      score.earlyReversalWins += wins.slice(0, 8).filter(Boolean).length
    }
    score.reversed += probe(flipped).filter(Boolean).length
    score.stale += probe(assignment).filter(Boolean).length
    const saved = learner.snapshot()
    score.novelSlots += saved.memory.filter(x => !initial.memory.some(e => e.x.every((v, i) => v === x.x[i]))).length
    const index = run++
    const subset = prior.filter((_, i) => i % (orders.length ** 2) === index)
    const previous = measure(subset, saved)
    score.oldCases += previous.length
    score.oldWins += previous.filter(row => row.success).length
    score.checks += 3
    score.attempts += 3 * perStage
  }
  assert.equal(score.oldCases, prior.length)
  return score
}

// One randomized world per seed, shared by every arm: random routes, goal
// order, reversal direction, menu rotation and flipped feedback. Returns one
// row of counts so arms can be compared as paired differences over seeds.
export function randomWorld(initial: OnlineCheckpoint, options: object, seed: number, noise = 0.1) {
  const random = seededRandom(seed * 2654435761 + 97)
  for (let i = 0; i < 8; i++) random()
  const pick = (n: number) => Math.floor(random() * n)
  const assignment = orders[pick(6)], order = orders[pick(6)]
  const shift = 1 + pick(2)
  const flipped = assignment.map(route => (route + shift) % 3)
  // Drawn before any learner runs, so every arm meets the same world.
  const events = Array.from({ length: 6 * perStage }, () => ({ rotation: pick(3), flip: random() < noise }))
  const learner = createOnlineLearner(initial, { replay: true, guard: false, ...options })
  const probe = (target: number[]) => {
    const frozen = createOnlineLearner(learner.snapshot(), { guard: false, ...options, learn: false })
    return order.map(task => routes.every((_, r) => frozen.choose(context(task, r)) === routes[target[task]]))
  }
  let at = 0
  const train = (target: number[], task: number) => {
    let wins = 0
    for (let i = 0; i < perStage; i++) {
      const { rotation, flip } = events[at++]
      learner.resetContext()
      const c = context(task, rotation)
      const selected = learner.choose(c)!
      const hit = selected === routes[target[task]]
      wins += Number(hit)
      learner.observe(attempt(c, selected, hit !== flip))
    }
    return wins
  }
  const row = { acquired: 0, retained: 0, firstWins: 0, reversed: 0, reversalWins: 0, oldWins: 0, oldCases: 0 }
  for (const [i, task] of order.entries()) {
    row.firstWins += train(assignment, task)
    row.acquired += Number(probe(assignment)[i])
  }
  row.retained = probe(assignment).filter(Boolean).length
  for (const task of order) row.reversalWins += train(flipped, task)
  row.reversed = probe(flipped).filter(Boolean).length
  const prior = curriculum('test')
  const previous = measure(prior.filter((_, i) => i % 36 === seed % 36), learner.snapshot())
  row.oldCases = previous.length
  row.oldWins = previous.filter(r => r.success).length
  return row
}

function interval(diffs: number[], random: () => number) {
  const means = Array.from({ length: 5000 }, () => {
    let sum = 0
    for (let i = 0; i < diffs.length; i++) sum += diffs[Math.floor(random() * diffs.length)]
    return sum / diffs.length
  }).sort((a, b) => a - b)
  return [means[124], means[4874]]
}

// Paired comparison against the default memory over fresh random worlds.
export function randomStudy(initial: OnlineCheckpoint, first: number, count: number, names = Object.keys(arms), noise = 0.1) {
  const worlds = Object.fromEntries(names.map(name => [name, [] as ReturnType<typeof randomWorld>[]]))
  for (let seed = first; seed < first + count; seed++) {
    for (const name of names) worlds[name].push(randomWorld(initial, arms[name as keyof typeof arms], seed, noise))
  }
  const random = seededRandom(5401)
  return names.map(name => {
    const rows = worlds[name], base = worlds[names[0]]
    const out: Record<string, number | string> = { arm: name, worlds: count }
    for (const k of ['acquired', 'retained', 'firstWins', 'reversed', 'reversalWins', 'oldWins'] as const) {
      const diffs = rows.map((r, i) => r[k] - base[i][k])
      const [low, high] = interval(diffs, random)
      out[k] = rows.reduce((sum, r) => sum + r[k], 0)
      out[k + 'Diff'] = +(diffs.reduce((a, b) => a + b, 0) / count).toFixed(3)
      out[k + 'Low'] = +low.toFixed(3)
      out[k + 'High'] = +high.toFixed(3)
    }
    out.oldCases = rows.reduce((sum, r) => sum + r.oldCases, 0)
    return out
  })
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const seeded = args.indexOf('--random')
  const [first, count] = seeded < 0 ? [0, 0] : args.splice(seeded, 3).slice(1).map(Number)
  const chosen = args.indexOf('--arms')
  const names = chosen < 0 ? undefined : args.splice(chosen, 2)[1].split(',')
  const noisy = args.indexOf('--noise')
  const noise = noisy < 0 ? 0.1 : Number(args.splice(noisy, 2)[1])
  if (count) {
    const at = args.indexOf('--out')
    const out = at < 0 ? undefined : args.splice(at, 2)[1]
    const rows: Record<string, number | string>[] = []
    for (const pair of ['untrained=', ...args]) {
      const [name, file] = pair.split('=')
      const initial = file ? readOnlineCheckpoint(file) : newOnlineCheckpoint()
      for (const row of randomStudy(initial, first, count, names, noise))
        rows.push({ model: name, first, noise, ...row, sha: file ? hash(file).slice(0, 16) : '' })
      console.table(rows.filter(r => r.model === name).map(r => ({ arm: r.arm, acquired: r.acquired, retained: r.retained,
        reversed: r.reversed, wins: r.reversalWins, winsDiff: r.reversalWinsDiff, low: r.reversalWinsLow, high: r.reversalWinsHigh,
        first: r.firstWins, firstDiff: r.firstWinsDiff, old: r.oldWins + '/' + r.oldCases })))
    }
    if (out) csv(out, rows)
    process.exit(0)
  }
  const at = args.indexOf('--out')
  const out = at < 0 ? undefined : args.splice(at, 2)[1]
  const rows = []
  for (const pair of ['untrained=', ...args]) {
    const [name, file] = pair.split('=')
    const initial = file ? readOnlineCheckpoint(file) : newOnlineCheckpoint()
    const before = structuredClone(initial)
    for (const arm of Object.keys(arms) as (keyof typeof arms)[]) {
      rows.push({ model: name, arm, ...study(initial, arm), sha: file ? hash(file).slice(0, 16) : '' })
      console.log(rows.at(-1))
    }
    assert.deepEqual(initial, before)
  }
  console.table(rows.map(({ sha, checks, attempts, oldCases, ...row }) => row))
  if (out) csv(out, rows)
}
