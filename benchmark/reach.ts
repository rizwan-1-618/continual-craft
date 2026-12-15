// Compare the two stopping rules on the same real movement controller.
// This fixture uses neither the project learner nor a player's world.
import { once, type EventEmitter } from 'node:events'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import mineflayer, { type Bot } from 'mineflayer'
import pathfinding from 'mineflayer-pathfinder'
import { Vec3 } from 'vec3'
import { createGameplay } from '../src/gameplay.ts'
import { createNavigation } from '../src/navigation.ts'
import { configurePlayerCollision } from '../src/shore.ts'
import { InteractionGoal, canInteract } from '../src/block-access.ts'
import { launchPaper, waitUntil } from './paper.ts'

type Case = { name: string; target: [number, number, number]; terrain: string[]; sealed?: boolean }
const cases: Case[] = [
  { name: 'flat', target: [9, 80, 0], terrain: [] },
  { name: 'diagonal', target: [-8, 80, 6], terrain: [] },
  { name: 'in-floor', target: [9, 79, 0], terrain: [] },
  { name: 'in-floor-mirrored', target: [-9, 79, 0], terrain: [] },
  { name: 'overhead', target: [0, 83, -9], terrain: ['fill 0 80 -9 0 82 -9 stone'] },
  { name: 'post', target: [-7, 82, 5], terrain: ['fill -7 80 5 -7 81 5 stone'] },
  { name: 'low-shelf', target: [9, 78, 2], terrain: ['fill 6 78 -3 12 79 5 air'] },
  { name: 'turn', target: [-8, 80, 0], terrain: ['fill -6 80 -4 -6 82 1 stone'] },
  { name: 'recess', target: [7, 79, -7], terrain: ['fill 6 80 -6 9 82 -6 stone', 'fill 6 80 -9 6 82 -7 stone'] },
  { name: 'window', target: [-8, 80, 0], terrain: ['fill -6 80 -4 -6 82 4 stone', 'setblock -6 81 0 air'] },
  { name: 'ledge', target: [9, 81, 3], terrain: ['fill 5 80 0 12 80 6 stone', 'fill 7 81 0 7 82 2 stone'] },
  { name: 'sealed', target: [8, 80, 0], terrain: ['fill 7 80 -1 9 82 1 stone'], sealed: true },
]
export const reachSchedule = cases.flatMap((course, i) =>
  (i % 2 ? [true, false] : [false, true]).map(precise => ({ ...course, precise })))
const pad = ['fill -14 77 -14 14 86 14 air', 'fill -14 76 -14 14 79 14 stone']
const port = 25569
const budgetMs = 10_000
const root = resolve('.learning/experiments')
mkdirSync(root, { recursive: true })
const evidence = mkdtempSync(join(root, 'reach-'))
const scratch = mkdtempSync(join(tmpdir(), 'minecraft-reach-'))
console.log('Reach checks', evidence)
const stop = new AbortController()
process.once('SIGTERM', () => stop.abort())
process.once('SIGINT', () => stop.abort())
const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(600_000)])
const paper = launchPaper(resolve('test-server'), scratch, port, 918)
writeFileSync(join(evidence, 'plan.json'), JSON.stringify({ budgetMs, port, schedule: reachSchedule }, null, 2) + '\n')

async function trial(index: number) {
  const { target, terrain, precise, name } = reachSchedule[index]
  const username = 'ReachTest' + (index + 1)
  const p = new Vec3(...target)
  const pos = target.join(' ')
  await paper.batch([...pad, ...terrain, 'kill @e[type=minecraft:item]',
    `setblock ${pos} chest{Items:[{Slot:0b,id:"minecraft:oak_log",count:1}]}`], signal)
  if (await paper.countItems('block ' + pos, 'container.*', 'oak_log', signal) !== 1) throw new Error('Empty fixture')
  const bot = mineflayer.createBot({ host: '127.0.0.1', port, version: '1.21.11', auth: 'offline', username })
  bot.loadPlugin(pathfinding.pathfinder)
  bot.on('error', error => stop.abort(error))
  bot.on('death', () => stop.abort(new Error('Player died')))
  try {
    await once(bot as Bot & EventEmitter, 'spawn', { signal })
    await bot.waitForChunksToLoad()
    await waitUntil(() => bot.entity.onGround ? true : undefined, signal)
    const start = bot.entity.position.clone()
    if (bot.game.gameMode !== 'survival' || !start.floored().equals(new Vec3(0, 80, 0))) throw new Error('Bad start ' + start)
    configurePlayerCollision(bot)
    const game = createGameplay(bot)
    game.configureMovement()
    game.trackStockChest(target)
    const action = game.observe({ item: 'oak_log', quantity: 1 }).actions.find(a => a.id === 'inspect_supply_chest')
    if (!action) throw new Error('Missing inspection skill')
    const navigation = createNavigation(bot)
    navigation.configure()
    let corrections = 0
    bot.on('forcedMove', () => { corrections++ })
    const timeout = AbortSignal.timeout(budgetMs)
    const testSignal = AbortSignal.any([signal, timeout])
    let result: string
    const began = performance.now()
    try {
      const goal = precise ? new InteractionGoal(bot, p) : new pathfinding.goals.GoalLookAtBlock(p, bot.world)
      await navigation.move(goal, testSignal)
      if (!canInteract(bot, p)) throw new Error('Could not reach the block')
      result = await action.run(testSignal)
    } catch (e) {
      signal.throwIfAborted()
      result = timeout.aborted ? 'Timed out' : e instanceof Error ? e.message : String(e)
    }
    const elapsedMs = Math.round(performance.now() - began)
    const opened = result === 'Verified 1 oak_log in the supply chest' && elapsedMs <= budgetMs
    const finish = bot.entity.position.clone()
    const remaining = await paper.countItems('block ' + pos, 'container.*', 'oak_log', signal)
    if (remaining !== 1 || bot.inventory.items().length) throw new Error('Inspection changed inventory')
    const row = { index, name, precise, target, start, finish, result, opened, elapsedMs, corrections, remaining }
    appendFileSync(join(evidence, 'results.jsonl'), JSON.stringify(row) + '\n')
    console.log(index + 1, name, precise ? 'center' : 'face', result, elapsedMs, 'ms')
  } finally {
    bot.clearControlStates()
    bot.quit()
    await delay(300)
  }
}

try {
  await paper.ready(signal)
  paper.write(['scoreboard objectives add phase4 dummy', 'forceload add -16 -16 15 15'])
  for (const x of [-14, 14]) for (const z of [-14, 14]) await paper.waitForChunk(x, z, signal)
  await paper.batch(['gamerule minecraft:respawn_radius 0', 'gamerule minecraft:advance_time false',
    'gamerule minecraft:advance_weather false', 'time set noon', 'weather clear', ...pad, 'setworldspawn 0 80 0'], signal)
  for (const index of reachSchedule.keys()) await trial(index)
} finally {
  await paper.stop()
  writeFileSync(join(evidence, 'server.log'), paper.log())
  rmSync(scratch, { recursive: true, force: true })
}
