import { once, type EventEmitter } from 'node:events'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import mineflayer, { type Bot } from 'mineflayer'
import pathfinding from 'mineflayer-pathfinder'
import { createGameplay } from '../src/gameplay.ts'
import { createNavigation } from '../src/navigation.ts'
import {
  createOnlineLearner, readOnlineCheckpoint, saveOnlineCheckpoint, type OnlineCheckpoint,
} from '../src/online-learner.ts'
import type { DecisionContext, TrainingTransition } from '../src/training-data.ts'
import { launchPaper } from './paper.ts'
import { hash, lines } from './evidence.ts'

type Direction = 'east' | 'west'
type Cue = 'sweet_berries' | 'wooden_pickaxe'
type Stage = 'initial' | 'learn-A' | 'learn-B' | 'reverse-A' | 'reverse-B'
type Round = { restore?: 'original' | 'control'; stage: Stage; item: Cue; open: Direction; update: boolean; index: number }
const username = 'RouteProbe'
const directions: Direction[] = ['east', 'west']
const cues: Cue[] = ['sweet_berries', 'wooden_pickaxe']
export const routeAssignments = cues.flatMap((first, i) =>
  directions.map((open, j) => ({ first, open, seed: 701 + 2 * i + j })))

export function routeSchedule(first: Cue, open: Direction) {
  const second = cues.find(cue => cue !== first)!
  const opposite = directions.find(direction => direction !== open)!
  const rounds: Round[] = []
  function add(stage: Stage, item: Cue, direction: Direction, update = false) {
    const n = update ? 8 : 1
    for (let i = 0; i < n; i++) rounds.push({ stage, item, open: direction, update, index: i + 1 })
  }
  add('initial', first, open)
  add('initial', second, opposite)
  add('learn-A', first, open, true)
  add('learn-A', first, open)
  add('learn-B', second, opposite, true)
  add('learn-B', first, open)
  add('learn-B', second, opposite)
  add('reverse-A', first, opposite, true)
  add('reverse-A', first, opposite)
  add('reverse-A', second, opposite)
  // After reversing A the same answer works for both goals. Reverse B
  // as well so a constant-direction strategy cannot pass the final pair.
  add('reverse-B', second, open, true)
  add('reverse-B', first, opposite)
  add('reverse-B', second, open)
  return rounds
}

// The follow-up repeats every learning trip with rehearsal disabled. Then
// physically retest both end checkpoints *with* their saved examples.
// Read-only checks run after all training, in counterbalanced model order.
export function restoredChecks(assignment: typeof routeAssignments[number]): Round[] {
  const pair = routeSchedule(assignment.first, assignment.open).slice(-2)
  const models: ('original' | 'control')[] = ['original', 'control']
  if (assignment.seed % 2 === 0) models.reverse()
  return models.flatMap(restore => pair.map(r => ({ ...r, restore })))
}

// By construction the learner gets an item cue, two equal length options,
// and normal player vitals. No wall coordinates, look direction or round ID.
export function routeContext(item: Cue, health: number, hunger: number, swap: boolean): DecisionContext {
  const offered = swap ? [...directions].reverse() : directions
  return {
    segment: 1, phase: 'project', objective: { item, quantity: item === 'sweet_berries' ? 6 : 3 },
    before: { inventory: {}, health, hunger, stocked: null },
    tableVisible: false, chestVisible: false, nearbyHostiles: 0,
    candidates: offered.map(side => ({ id: 'explore_' + side, distance: 14, triedRecently: false, failedRecently: false })),
  }
}

const setup = [
  'gamerule minecraft:respawn_radius 0', 'gamerule minecraft:advance_time false',
  'gamerule minecraft:advance_weather false', 'time set noon', 'weather clear',
  'fill -19 79 -3 19 79 3 minecraft:stone',
  'fill -19 80 -3 19 83 -3 minecraft:stone', 'fill -19 80 3 19 83 3 minecraft:stone',
  'fill -19 80 -2 -19 83 2 minecraft:stone', 'fill 19 80 -2 19 83 2 minecraft:stone',
  'setworldspawn 0 80 0',
]

function probe(state: OnlineCheckpoint) {
  return createOnlineLearner({ ...state, memory: [] }, { learn: false, guard: false })
}

async function runRouteWorld(source: string, port: number, directory: string, starting: OnlineCheckpoint,
  assignment: typeof routeAssignments[number], cancelled: AbortSignal, baseline?: string) {
  const scratch = mkdtempSync(join(tmpdir(), 'minecraft-route-'))
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, cancelled, AbortSignal.timeout(900_000)])
  const preflight = AbortSignal.any([signal, AbortSignal.timeout(90_000)])
  const schedule = routeSchedule(assignment.first, assignment.open)
  const original = baseline && readOnlineCheckpoint(join(baseline, String(assignment.seed), 'online-model.json'))
  if (original) schedule.push(...restoredChecks(assignment))
  const learner = createOnlineLearner(starting, { guard: false, replay: !original })
  const noReplay = createOnlineLearner(starting, { guard: false, replay: false })
  const frozen = probe(starting)
  const path = join(directory, 'online-model.json')
  saveOnlineCheckpoint(path, starting)
  let paper: ReturnType<typeof launchPaper> | undefined
  let bot: Bot | undefined
  let current: Direction | undefined
  let error: string | undefined
  let completed = 0
  try {
    paper = launchPaper(source, scratch, port, assignment.seed)
    await paper.ready(preflight)
    paper.write(['scoreboard objectives add phase4 dummy', 'forceload add -32 -16 31 15'])
    for (const x of [-19, 19]) for (const z of [-3, 3]) await paper.waitForChunk(x, z, preflight)
    await paper.batch(setup, preflight)
    bot = mineflayer.createBot({ host: '127.0.0.1', port, username, auth: 'offline', version: '1.21.11' })
    bot.on('error', cause => controller.abort(cause))
    bot.on('end', () => controller.abort(new Error('Route client disconnected')))
    bot.on('death', () => controller.abort(new Error('Route client died')))
    bot.loadPlugin(pathfinding.pathfinder)
    await once(bot as Bot & EventEmitter, 'spawn', { signal: preflight })
    await bot.waitForChunksToLoad()
    const game = createGameplay(bot)
    game.configureMovement()
    const returnPath = createNavigation(bot)
    returnPath.configure()
    for (const [i, round] of schedule.entries()) {
      signal.throwIfAborted()
      if (bot.game.gameMode !== 'survival') throw new Error('Expected Survival mode')
      // Return walks are part of the fixture. Let momentum settle, then verify
      // the same origin before changing the wall or offering another choice.
      let centered = false
      for (let attempt = 0; attempt < 3 && !centered; attempt++) {
        await returnPath.move(new pathfinding.goals.GoalBlock(0, 80, 0), signal)
        await delay(350, undefined, { signal })
        const feet = bot.entity.position.floored()
        centered = feet.x === 0 && feet.y === 80 && feet.z === 0 && await paper.playerInBox(username, 0, 0, signal)
      }
      if (!centered) throw new Error('Unverified return to the start')
      if (round.open !== current) {
        const wall = (x: number, block: string) => `fill ${x} 80 -2 ${x} 83 2 minecraft:${block}`
        const x = round.open === 'east' ? -4 : 4
        await paper.batch([...(current ? [wall(-x, 'air')] : []), wall(x, 'stone')], signal)
        await delay(250, undefined, { signal })
        current = round.open
      }
      if (bot.inventory.items().length) throw new Error('Route test requires empty inventory')
      const context = routeContext(round.item, bot.health, bot.food, round.index % 2 === 0)
      const { actions } = game.observe()
      learner.resetContext()
      noReplay.resetContext()
      const loaded = round.restore === 'original' && original ? original : readOnlineCheckpoint(path)
      const weights = probe(loaded)
      const withRecall = round.restore ? createOnlineLearner(loaded, { learn: false, guard: false }) : learner
      const selected = (round.update || round.restore ? withRecall : weights).choose(context)!
      const action = actions.find(a => a.id === selected)
      if (!action) throw new Error('Route unavailable in gameplay')
      const predictions = {
        frozen: frozen.choose(context), weights: weights.choose(context), withRecall: withRecall.choose(context),
        reversedOffer: weights.choose({ ...context, candidates: [...context.candidates].reverse() }),
        noReplayWeights: probe(noReplay.snapshot()).choose(context),
        scores: context.candidates.map(a => weights.score(context, a)),
      }
      let result: string
      let outcome: TrainingTransition['outcome'] = 'succeeded'
      const began = performance.now()
      try {
        result = await action.run(signal)
      } catch (cause) {
        signal.throwIfAborted()
        result = cause instanceof Error ? cause.message : String(cause)
        outcome = 'failed'
      }
      const ms = Math.round(performance.now() - began)
      const row: TrainingTransition = { ...context, selected, outcome, after: game.trainingObservation(round.item) }
      if (round.update) {
        learner.observe(row)
        noReplay.observe(row)
        saveOnlineCheckpoint(path, learner.snapshot())
      }
      // Paper's endpoint check is withheld from the learning rule.
      await delay(200, undefined, { signal })
      const reached = await paper.playerInBox(username, round.open === 'east' ? 10 : -18, 8, signal)
      const correct = selected === 'explore_' + round.open
      const record = { round: i + 1, ...round, predictions, selected, outcome, result, ms, correct, reached,
        updates: readOnlineCheckpoint(path).updates, transition: row }
      appendFileSync(join(directory, round.restore ? 'restored.jsonl' : 'routes.jsonl'), JSON.stringify(record) + '\n')
      if (!round.update) console.log('Probe', assignment.seed, round.restore ?? round.stage, round.item, selected, { reached })
      completed++
    }
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause)
    console.error('Route test interrupted:', error)
  } finally {
    bot?.quit('Route experiment finished')
    try {
      await paper?.stop()
    } finally {
      if (paper) writeFileSync(join(directory, 'paper.log'), paper.log())
      rmSync(scratch, { recursive: true, force: true })
    }
  }
  return { ...assignment, scheduled: schedule.length, completed, error }
}

export async function runRoutes(root: string, output: string, port: number, checkpoint: string, signal: AbortSignal,
  baseline?: string) {
  const source = readOnlineCheckpoint(checkpoint)
  if (baseline) {
    const completed = lines<{ seed: number; completed: number; error?: string }>(join(baseline, 'results.jsonl'))
    if (!routeAssignments.every(a => completed.some(r => r.seed === a.seed && r.completed === 41 && !r.error))) {
      throw new Error('A complete original route study is required for the follow-up')
    }
  }
  const plan = routeAssignments.map(assignment => ({ ...assignment, schedule: [
    ...routeSchedule(assignment.first, assignment.open), ...(baseline ? restoredChecks(assignment) : []),
  ], originalSha256: baseline && hash(join(baseline, String(assignment.seed), 'online-model.json')) }))
  writeFileSync(join(output, 'plan.json'), JSON.stringify({
    port, replay: !baseline, original: baseline && basename(baseline), plan,
  }, null, 2) + '\n')
  const results = []
  for (const assignment of routeAssignments) {
    signal.throwIfAborted()
    const directory = join(output, String(assignment.seed))
    mkdirSync(directory)
    console.log('Route experiment', assignment)
    const result = await runRouteWorld(join(root, 'test-server'), port, directory, source, assignment, signal, baseline)
    appendFileSync(join(output, 'results.jsonl'), JSON.stringify(result) + '\n')
    results.push(result)
    if (result.error && result.completed === 0) break
  }
  if (results.some(r => r.error)) throw new Error('One or more route tests were incomplete')
}
