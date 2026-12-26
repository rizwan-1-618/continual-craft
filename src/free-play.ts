import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join, basename } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import mineflayer from 'mineflayer'
import pathfinding from 'mineflayer-pathfinder'
import { configurePlayerCollision, createShoreRecovery } from './shore.ts'
import { createGameplay } from './gameplay.ts'
import { createProjects } from './projects.ts'
import { sessionPolicy, siteKey, type Settings } from './session-policy.ts'
import type { DecisionContext, TrainingTransition } from './training-data.ts'

const directory = resolve(process.argv[2] ?? '')
if (!/^session-[A-Za-z0-9]{6}$/.test(basename(directory)) ||
    directory !== resolve('.learning/open-world', basename(directory))) throw new Error('Expected a local observation world')
const settings = JSON.parse(readFileSync(join(directory, 'settings.json'), 'utf8')) as Settings
const policy = await sessionPolicy(directory, settings, 'open')
const bot = mineflayer.createBot({ host: '127.0.0.1', port: 25568, version: '1.21.11',
  username: 'CLA_Craft', auth: 'offline', respawn: true })
bot.loadPlugin(pathfinding.pathfinder)
const log = (event: object) => appendFileSync(join(directory, 'activity.jsonl'),
  JSON.stringify({ time: new Date().toISOString(), ...event }) + '\n')
const game = createGameplay(bot, settings.projects ? {
  confirmLateCraft: settings.python, building: true, production: settings.production, rememberTables: true, trackDrops: true, verifiedAccess: true, recheckStock: true,
  // The grid and reachability fixes are on for sessions launched after 23 December 2026.
  ...(settings.fieldFixes ? { verifyGrid: true, gridWaitMs: 150, confirmCells: true, confirmLateCraft: true, rememberUnreachable: true, returnToChest: true } : {}),
  report: detail => log({ event: 'field_observation', detail }),
} : {})
const projects = settings.projects ? createProjects(log) : undefined
const shore = createShoreRecovery(bot, log)
const recent: { id: string; description: string; failed: boolean }[] = []
let segment = 0
let shuttingDown = false
let controller: AbortController | undefined
let running: Promise<void> = Promise.resolve()
const kind = (id: string) => id.replace(/_\d+$/, '')

// Neutral by default. The optional curriculum proposes its own order
// from visible resources. Swimming and meals take priority in both modes.
async function play(signal: AbortSignal) {
  await bot.waitForChunksToLoad()
  signal.throwIfAborted()
  configurePlayerCollision(bot)
  game.configureMovement()
  const visited: { x: number; z: number }[] = []
  const headings: Record<string, [number, number]> = {
    explore_north: [0, -1], explore_south: [0, 1], explore_east: [1, 0], explore_west: [-1, 0],
  }
  // Once ashore, prevent the ordinary path search from cutting back
  // through a river while trying to reach another objective.
  for (const name of ['water', 'kelp', 'kelp_plant', 'seagrass', 'tall_seagrass', 'bubble_column']) {
    const block = bot.registry.blocksByName[name]
    if (block) bot.pathfinder.movements.blocksToAvoid.add(block.id)
  }
  await policy.reset()
  projects?.end('respawn')
  game.forgetTable()
  let priorObjective = ''
  recent.length = 0
  segment++
  log({ event: 'spawn', ...settings, position: bot.entity.position.floored(), mode: bot.game.gameMode, segment })
  console.log('Autonomous Survival ready at', bot.entity.position.floored().toString())
  while (!signal.aborted) {
    if (bot.game.gameMode !== 'survival') throw new Error('Survival is required')
    try {
      if (shore.inWater()) {
        writeFileSync(join(directory, 'current.json'), JSON.stringify({ time: new Date().toISOString(),
          selected: 'swim_to_land', position: bot.entity.position.floored(), health: bot.health,
          hunger: bot.food, inventory: game.trainingObservation().inventory }) + '\n')
        await shore.swim(signal)
        continue
      }
      const meal = game.meal()
      if (meal) {
        const result = await meal.run(signal)
        log({ event: 'meal', result })
        await delay(600, undefined, { signal })
        continue
      }
      const view = game.observe()
      const objective = view.state.hunger >= 14 && !view.state.nearbyHostiles.length ? projects?.select({
        fieldSupply: settings.production ? view.fieldSupply : undefined,
        inventory: view.state.inventory, tableVisible: !!view.state.craftingTable,
        chestVisible: !!view.state.supplyChest,
        sources: view.actions.flatMap(a => a.produces && (a.id.startsWith('gather_') || a.id.startsWith('pickup_'))
          ? [a.produces] : []),
        stocked: item => game.trainingObservation(item).stocked,
      }) : undefined
      const objectiveKey = objective ? objective.item + '/' + objective.quantity : ''
      if (priorObjective !== objectiveKey) {
        segment++
        recent.length = 0
        await policy.reset()
        priorObjective = objectiveKey
      }
      const { state, actions } = objective ? game.observe(objective) : view
      // Briefly rest a repeated skill when the world offers alternatives.
      // The learned ranker still picks every skill. Never accept chat orders.
      const last = recent.slice(-3)
      const variety = actions.filter(a => !(last.length === 3 && last.every(r => kind(r.id) === kind(a.id))))
      const pool = variety.length ? variety : actions
      visited.push(state.position)
      if (visited.length > 30) visited.shift()
      // Prefer interacting with new affordances over wandering in a loop.
      // Suppress duplicate equipment, resource hoarding and rapid retries.
      const novel = pool.filter(a => {
        if (a.id.startsWith('explore_')) return false
        if (recent.slice(-4).some(r => r.description === a.description && r.failed)) return false
        if (recent.filter(r => r.description === a.description).length >= 2) return false
        if (a.id === 'hunt_for_food' && (state.hunger > 13 || (state.inventory.sweet_berries ?? 0) > 1)) return false
        const n = a.produces ? state.inventory[a.produces] ?? 0 : 0
        if (a.id.startsWith('craft_') && a.produces?.includes('table') && state.craftingTable) return false
        if (a.id === 'craft_chest' && state.supplyChest) return false
        return n < (a.produces?.endsWith('_log') || a.produces?.endsWith('_planks') ||
          a.produces === 'sweet_berries' ? 6 : a.produces === 'stick' ? 4 : 1)
      })
      const fresh = objective ? [] : pool.filter(a => {
        if (!headings[a.id]) return false
        const [dx, dz] = headings[a.id]
        const { x, z } = state.position
        if (visited.some(v => Math.hypot(v.x - x - 12 * dx, v.z - z - 12 * dz) < 6)) return false
        return bot.pathfinder.getPathTo(bot.pathfinder.movements,
          new pathfinding.goals.GoalNearXZ(x + 14 * dx, z + 14 * dz, 2), 65).status === 'success'
      })
      const available = objective ? actions : novel.length ? novel : fresh.length ? fresh : pool
      const context: DecisionContext = {
        segment, phase: 'project', objective: objective ?? { item: 'free_play', quantity: 1 },
        before: game.trainingObservation(objective?.item), tableVisible: Boolean(state.craftingTable),
        chestVisible: Boolean(state.supplyChest), nearbyHostiles: state.nearbyHostiles.length,
        candidates: available.map(a => {
          const prev = recent.findLast(r => r.description === a.description)
          return { id: a.id, produces: a.produces, distance: a.distance, withinReach: a.withinReach,
            usesCraftingTable: a.usesCraftingTable, triedRecently: Boolean(prev), failedRecently: prev?.failed ?? false }
        }),
      }
      const site = settings.pythonHead ? siteKey(basename(directory), bot.game.dimension, state.position) : undefined
      const { selected, scores, forced } = await policy.decide(context, site)
      signal.throwIfAborted()
      const action = available.find(a => a.id === selected)
      log({ event: 'decision', context, site, selected, mode: objective ? 'project' : 'neutral',
        offered: actions.map(a => a.id), forced, scores })
      if (!action && objective) {
        projects?.end('blocked')
        await delay(250, undefined, { signal })
        continue
      }
      if (!action) throw new Error('No available skill')
      const start = { event: 'acting', selected, objective, description: action.description, position: state.position,
        health: state.health, hunger: state.hunger, inventory: state.inventory, segment }
      writeFileSync(join(directory, 'current.json'), JSON.stringify({ time: new Date().toISOString(), ...start }) + '\n')
      let result: string
      let outcome: TrainingTransition['outcome'] = 'succeeded'
      try {
        result = await action.run(signal)
      } catch (err) {
        signal.throwIfAborted()
        outcome = 'failed'
        result = err instanceof Error ? err.message : String(err)
      }
      signal.throwIfAborted()
      const row = { ...context, selected: action.id, outcome, after: game.trainingObservation(objective?.item) }
      const updates = await policy.observe(row, site)
      if (objective) projects?.observe(row)
      await policy.save()
      recent.push({ id: action.id, description: action.description, failed: outcome === 'failed' })
      if (recent.length > 6) recent.shift()
      log({ event: 'skill', selected, result, outcome, updates, segment,
        position: bot.entity.position.floored(), after: row.after })
    } catch (err) {
      if (signal.aborted) break
      if (settings.python) throw err
      log({ event: 'error', message: String(err) })
      game.stopMovement()
      await delay(1200, undefined, { signal })
    }
    await delay(900, undefined, { signal })
  }
}
function stop() {
  if (shuttingDown) return
  shuttingDown = true
  controller?.abort()
  game.stopMovement()
  bot.quit('Observation session ended')
}
bot.on('spawn', () => {
  if (shuttingDown) return
  controller?.abort()
  const next = new AbortController()
  controller = next
  running = running.then(() => play(next.signal)).catch(err => {
    if (!next.signal.aborted) {
      log({ event: 'client_error', message: String(err) })
      stop()
    }
  })
})
bot.on('death', () => {
  controller?.abort()
  game.stopMovement()
  log({ event: 'death', segment })
})
bot.on('error', error => log({ event: 'network_error', message: error.message }))
bot.on('end', reason => {
  controller?.abort()
  policy.close()
  log({ event: 'disconnected', reason })
  if (process.connected) process.disconnect?.()
  setTimeout(() => process.exit(shuttingDown ? 0 : 1), 500)
})
process.on('message', msg => { if (msg === 'stop') stop() })
process.once('disconnect', stop)
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
