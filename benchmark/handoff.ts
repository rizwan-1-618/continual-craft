// Paired physical skill check. No policy, crafting, pathfinding by the
// recipient, or score inferred from the sender's inventory.
import assert from 'node:assert/strict'
import { once, type EventEmitter } from 'node:events'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import mineflayer, { type Bot } from 'mineflayer'
import pathfinding from 'mineflayer-pathfinder'
import { createGameplay } from '../src/gameplay.ts'
import { launchPaper, waitUntil } from './paper.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const port = 25570
const budgetMs = 3000
const reverse = process.argv.includes('--reverse')
const plan = [1.5, 2, 2.5].flatMap(distance => [0, 30, 90, 180].map(offset => ({ distance, offset })))
  .flatMap((pair, i) => [i % 2 === 0, i % 2 !== 0].map(first => first !== reverse).map(preciseHandoff => ({ ...pair, preciseHandoff })))
mkdirSync(join(root, '.benchmark'), { recursive: true })
const folder = mkdtempSync(join(root, '.benchmark/handoff-'))
console.log('Session:', folder)
writeFileSync(join(folder, 'plan.json'), JSON.stringify({ budgetMs, plan }, null, 2) + '\n')
const controller = new AbortController()
for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => controller.abort())
const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(300_000)])
const scratch = mkdtempSync(join(tmpdir(), 'minecraft-handoff-'))
const clients: Bot[] = []
const paper = launchPaper(join(root, 'test-server'), scratch, port, 201, true, line => {
  const player = line.match(/INFO\]: ([A-Za-z0-9_]{3,16}) joined the game\s*$/)?.[1]
  if (player && !['Throw_Test', 'Catch_Test'].includes(player)) {
    paper.write([`gamemode spectator ${player}`, `tp ${player} 0 83 4 180 35`])
  }
})

async function client(username: string) {
  const bot = mineflayer.createBot({ host: '127.0.0.1', port, username, auth: 'offline', version: '1.21.11' })
  clients.push(bot)
  bot.on('error', error => controller.abort(error))
  bot.on('end', reason => controller.abort(new Error(reason)))
  bot.loadPlugin(pathfinding.pathfinder)
  await once(bot as Bot & EventEmitter, 'spawn', { signal })
  assert.equal(bot.game.gameMode, 'survival')
  await bot.waitForChunksToLoad()
  return bot
}

async function inventory(name: string) {
  const count = (slots: string) => paper.countItems(`entity ${name}`, slots, 'oak_log', signal)
  return await count('inventory.*') + await count('hotbar.*')
}

const trials = []
try {
  await paper.ready(signal)
  await paper.batch(['scoreboard objectives add phase4 dummy', 'forceload add -16 -16 15 15'], signal)
  await paper.waitForChunk(0, 0, signal)
  await paper.batch(['fill -12 79 -12 12 79 12 minecraft:stone', 'time set noon',
    'gamerule minecraft:respawn_radius 0', 'setworldspawn 0 80 0'], signal)
  const sender = await client('Throw_Test')
  const receiver = await client('Catch_Test')
  const skills = [false, true].map(preciseHandoff => {
    const gameplay = createGameplay(sender, { protectHandoff: true, preciseHandoff })
    gameplay.configureMovement()
    return gameplay
  })
  for (const trial of plan) {
    const { distance, offset, preciseHandoff } = trial
    const skill = skills[Number(preciseHandoff)]
    await paper.batch(['kill @e[type=minecraft:item]', 'clear Throw_Test', 'clear Catch_Test',
      // Decimal coordinates avoid Minecraft centering integer X on the block.
      'tp Throw_Test 0.5 80 0.5', `tp Catch_Test ${(0.5 + distance).toFixed(2)} 80 0.5`, 'give Throw_Test minecraft:oak_log 1'], signal)
    const ready = AbortSignal.any([signal, AbortSignal.timeout(5_000)])
    await waitUntil(() => {
      const target = sender.players[receiver.username]?.entity
      return target?.isValid && Math.abs(sender.entity.position.distanceTo(target.position) - distance) < 0.02 &&
        skill.availableItemCount('oak_log') === 1 ? true : undefined
    }, ready)
    assert.equal(await inventory(receiver.username), 0)
    const angle = offset * Math.PI / 180
    await sender.lookAt(sender.entity.position.offset(Math.cos(angle), sender.entity.eyeHeight, Math.sin(angle)), true)
    await sender.waitForTicks(3)
    const from = sender.entity.position.clone()
    const to = receiver.entity.position.clone()
    assert.ok(Math.abs(to.x - from.x - distance) < 0.02 && Math.abs(to.y - from.y) < 0.02 && Math.abs(to.z - from.z) < 0.02)
    const facing = Math.acos(-Math.sin(sender.entity.yaw) * Math.cos(sender.entity.pitch)) * 180 / Math.PI
    assert.ok(Math.abs(facing - offset) < 0.5)
    const start = performance.now()
    const dropped = await skill.deliver(receiver.username, 'oak_log', 1, signal)
    const announcedMs = Math.round(performance.now() - start)
    await delay(Math.max(0, 1000 - (performance.now() - start)), undefined, { signal })
    const stack = receiver.nearestEntity(e => e.getDroppedItem?.()?.name === 'oak_log')
    const distanceAt1s = stack?.position.distanceTo(receiver.entity.position) ?? null
    // Target lies due east, so zero degrees points to the recipient.
    const delta = stack?.position.minus(from)
    const headingAt1s = delta ? Math.atan2(delta.z, delta.x) * 180 / Math.PI : null
    await delay(Math.max(0, budgetMs - (performance.now() - start)), undefined, { signal })
    const sampledMs = Math.round(performance.now() - start)
    const received = await inventory(receiver.username)
    const retained = await inventory(sender.username)
    const recipientMotion = receiver.entity.position.distanceTo(to)
    assert.ok(recipientMotion < 0.02)
    const row = { ...trial, facing, dropped, announcedMs, distanceAt1s, headingAt1s, sampledMs, received, retained, recipientMotion }
    trials.push(row)
    appendFileSync(join(folder, 'results.jsonl'), JSON.stringify(row) + '\n')
    console.log(trials.length, distance, offset, preciseHandoff ? 'revised' : 'original', received)
  }
} finally {
  for (const client of clients) client.quit()
  await paper.stop()
  writeFileSync(join(folder, 'paper.log'), paper.log())
  rmSync(scratch, { recursive: true, force: true })
}
writeFileSync(join(folder, 'stationary.json'), JSON.stringify({ budgetMs, reverse, trials }, null, 2) + '\n')
console.log('Stationary pickup test finished. Server stopped.')
