// Diagnostic for the movement skill, completely separate from learning runs.
// Every client spawns on a flat pad. Replacing the pad with a pool starts
// the timer once the feet touch water. No movement commands or model calls.
import { once, type EventEmitter } from 'node:events'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import mineflayer, { type Bot } from 'mineflayer'
import { configurePlayerCollision, createShoreRecovery } from '../src/shore.ts'
import { launchPaper, waitUntil } from './paper.ts'

const port = 25569
const budgetMs = 6_000
const paperSource = resolve('test-server')
const out = resolve('.learning/experiments')
mkdirSync(out, { recursive: true })
const evidence = mkdtempSync(join(out, 'shore-'))
const scratch = mkdtempSync(join(tmpdir(), 'minecraft-shore-'))
console.log('Shore checks', evidence)
const stop = new AbortController()
process.once('SIGTERM', () => stop.abort())
process.once('SIGINT', () => stop.abort())
const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(480_000)])
const paper = launchPaper(paperSource, scratch, port, 917)
const directions = ['east', 'north', 'west', 'south'] as const
const schedule = [1, 3].flatMap((distance, k) => directions.flatMap((side, j) =>
  ((k + j) % 2 ? [true, false] : [false, true]).map(adjusted => ({ side, distance, adjusted }))))
writeFileSync(join(evidence, 'plan.json'), JSON.stringify({ budgetMs, port, schedule }, null, 2) + '\n')

// The test changes the width of the collision box only. With all other
// sides walled off there is exactly one accessible shore.
function fixture({ side, distance: r }: typeof schedule[number]) {
  const x0 = side === 'west' ? 1 - r : -3
  const x1 = side === 'east' ? r - 1 : 3
  const z0 = side === 'north' ? 1 - r : -3
  const z1 = side === 'south' ? r - 1 : 3
  const high = (s: string) => s === side ? 79 : 84
  return {
    pad: [
      'fill -5 78 -5 5 84 5 minecraft:air',
      'fill -5 77 -5 5 77 5 minecraft:stone',
      'fill -5 78 -5 5 79 5 minecraft:sandstone',
      `fill -4 78 -4 ${x0 - 1} ${high('west')} 4 minecraft:sandstone`,
      `fill ${x1 + 1} 78 -4 4 ${high('east')} 4 minecraft:sandstone`,
      `fill ${x0} 78 -4 ${x1} ${high('north')} ${z0 - 1} minecraft:sandstone`,
      `fill ${x0} 78 ${z1 + 1} ${x1} ${high('south')} 4 minecraft:sandstone`,
    ],
    water: `fill ${x0} 78 ${z0} ${x1} 79 ${z1} minecraft:water`,
  }
}
async function verify(player: string, wet: boolean, id: string) {
  const test = wet ? 'if block ~ ~ ~ minecraft:water' :
    'if entity @s[nbt={OnGround:1b}] if block ~ ~-0.01 ~ minecraft:sandstone if block ~ ~ ~ minecraft:air'
  await paper.batch([`execute as @a[name=${player},gamemode=survival] at @s ${test} run say shore_${id}`], signal)
  return paper.log().includes('[' + player + '] shore_' + id)
}

async function trial(index: number) {
  const input = schedule[index]
  const username = 'ShoreTest' + (index + 1)
  const course = fixture(input)
  await paper.batch(course.pad, signal)
  const bot = mineflayer.createBot({ host: '127.0.0.1', port, username, version: '1.21.11', auth: 'offline' })
  bot.on('error', error => stop.abort(error))
  bot.on('death', () => stop.abort(new Error('Player died')))
  try {
    await once(bot as Bot & EventEmitter, 'spawn', { signal })
    await bot.waitForChunksToLoad()
    await waitUntil(() => bot.entity.onGround ? true : undefined, signal)
    const { x, y, z } = bot.entity.position.floored()
    if (bot.game.gameMode !== 'survival' || x !== 0 || y !== 80 || z !== 0) {
      throw new Error('Invalid start ' + bot.entity.position)
    }
    if (input.adjusted) configurePlayerCollision(bot)
    const events: object[] = []
    const shore = createShoreRecovery(bot, e => events.push(e))
    await paper.batch([course.water], signal)
    await waitUntil(() => bot.entity.isInWater ? true : undefined, AbortSignal.any([signal, AbortSignal.timeout(3000)]))
    if (!await verify(username, true, index + '_start')) throw new Error('Wet start not verified')
    const start = bot.entity.position.clone()
    let corrections = 0
    bot.on('forcedMove', () => { corrections++ })
    const timeout = AbortSignal.timeout(budgetMs)
    const trialSignal = AbortSignal.any([signal, timeout])
    const began = performance.now()
    try {
      while (shore.inWater() || !bot.entity.onGround) {
        trialSignal.throwIfAborted()
        await shore.swim(trialSignal)
      }
    } catch (e) {
      if (!timeout.aborted || signal.aborted) throw e
    }
    const elapsedMs = Math.round(performance.now() - began)
    const dry = !shore.inWater() && bot.entity.onGround && await verify(username, false, index + '_dry')
    await delay(450, undefined, { signal })
    const stable = dry && !shore.inWater() && bot.entity.onGround && await verify(username, false, index + '_stable')
    const landed = stable && elapsedMs <= budgetMs
    const row = { index, ...input, halfWidth: bot.physics.playerHalfWidth, start, landed, elapsedMs,
      corrections, finish: bot.entity.position.clone(), events }
    appendFileSync(join(evidence, 'results.jsonl'), JSON.stringify(row) + '\n')
    console.log(index + 1, input.side, input.distance, input.adjusted ? 'aligned' : 'stock',
      landed ? 'dry' : 'miss', elapsedMs, 'ms, corrections', corrections)
  } finally {
    bot.clearControlStates()
    bot.quit()
    await delay(300)
  }
}

try {
  await paper.ready(signal)
  paper.write(['scoreboard objectives add phase4 dummy', 'forceload add -16 -16 15 15'])
  for (const x of [-5, 5]) for (const z of [-5, 5]) await paper.waitForChunk(x, z, signal)
  await paper.batch(['gamerule minecraft:respawn_radius 0', 'gamerule minecraft:advance_time false',
    'gamerule minecraft:advance_weather false', 'time set noon', 'weather clear',
    'fill -5 79 -5 5 79 5 minecraft:stone', 'setworldspawn 0 80 0'], signal)
  for (const index of schedule.keys()) await trial(index)
} finally {
  await paper.stop()
  writeFileSync(join(evidence, 'server.log'), paper.log())
  rmSync(scratch, { recursive: true, force: true })
}
