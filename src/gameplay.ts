import { setTimeout as delay } from 'node:timers/promises'
import type { Bot } from 'mineflayer'
import pathfinding from 'mineflayer-pathfinder'
import { createVerifiedAccess, InteractionGoal } from './block-access.ts'
import { craftOnGrid, confirmLateCraft } from './crafting-grid.ts'
import { aimHandoff, createHandoffGuard, settleHandoff, type HandoffEvent } from './handoff.ts'
import { createNavigation } from './navigation.ts'
import { trackedPickup, type PickupEvent } from './pickup.ts'
import { createTableMemory, type TableEvent } from './table-memory.ts'
import { fields, harvestable, productionGoals, productionRecipes } from './production.ts'
import { buildingRecipes, woodOf } from './recipes.ts'
import type { Coordinates } from './benchmark-protocol.ts'
import type { TrainingObservation } from './training-data.ts'

export type FieldEvent = TableEvent | PickupEvent | HandoffEvent | {
  skill: 'craft'; item: string; inputs: Record<string, number>; before: Record<string, number>
  after: Record<string, number>; position: Position; window: string[]; elapsedMs: number; lateCells?: number[]
}
export type FieldOptions = {
  production?: boolean; building?: boolean; trackDrops?: boolean; rememberTables?: boolean
  confirmLateCraft?: boolean; protectHandoff?: boolean; preciseHandoff?: boolean; verifyGrid?: boolean; gridWaitMs?: number; confirmCells?: boolean
  // Stop re-offering a log column or dropped item for three minutes after the bot failed to get to it.
  rememberUnreachable?: boolean
  // Offer a walk back to the supply chest when the bot holds the ordered item out of storing range.
  returnToChest?: boolean
}

type Block = NonNullable<ReturnType<Bot['blockAt']>>
type Position = Block['position']
type Action = {
  id: string
  description: string
  produces?: string
  withinReach?: boolean
  usesCraftingTable?: boolean
  distance?: number
  run: (signal: AbortSignal) => Promise<string>
}

export type Worksite = {
  position: Position
  dimension: string
  inventory: Record<string, number>
  craftingTable?: Position
  berrySource?: Position
  supplyChest?: Position
  storedSupplies?: Record<string, number>
}

const { GoalLookAtBlock, GoalNear, GoalNearXZ } = pathfinding.goals
const directions = [
  { name: 'north', x: 0, z: -1 },
  { name: 'east', x: 1, z: 0 },
  { name: 'south', x: 0, z: 1 },
  { name: 'west', x: -1, z: 0 },
]
const basicRecipes = ['stick', 'crafting_table', 'wooden_pickaxe', 'wooden_axe', 'chest', 'bread']
const unsuitableFood = new Set([
  'chicken', 'chorus_fruit', 'poisonous_potato', 'pufferfish', 'rotten_flesh', 'spider_eye', 'suspicious_stew',
])
const huntableAnimals = new Map([
  ['cow', 'beef'], ['pig', 'porkchop'], ['sheep', 'mutton'],
])
const isLog = (name: string) => name.endsWith('_log')
const isSupply = (name: string) => isLog(name) || name.endsWith('_planks') || name === 'stick'

export function createGameplay(bot: Bot, options: FieldOptions & {
  verifiedAccess?: boolean; recheckStock?: boolean; report?: (event: FieldEvent) => void
} = {}) {
  const handoff = options.protectHandoff || options.preciseHandoff ? createHandoffGuard(bot, options.report) : undefined
  const tables = options.rememberTables ? createTableMemory(options.report) : undefined
  const navigation = createNavigation(bot)
  const { move, stop: stopMovement, approachPlayer } = navigation
  const verify = options.verifiedAccess ? createVerifiedAccess(bot, move) : undefined
  function interact<T>(position: Position | undefined, signal: AbortSignal, action: () => Promise<T>) {
    return verify && position ? verify(position, signal, action) : action()
  }
  // Targets are anonymous to the learner: one unreachable trunk looks like
  // any other log, so a new project segment would pick it again.
  const unreachable = new Map<string, number>()
  const blocked = (key: string) => {
    const until = unreachable.get(key)
    if (until !== undefined && until <= performance.now()) unreachable.delete(key)
    return unreachable.has(key)
  }
  async function reaching<T>(key: string, action: () => Promise<T>) {
    try {
      return await action()
    } catch (error) {
      if (options.rememberUnreachable && /No walkable route found|Navigation timed out|no longer reachable|Did not pick up/.test(String(error))) {
        unreachable.set(key, performance.now() + 180_000)
      }
      throw error
    }
  }
  let supplyChest: Position | undefined
  let chestDimension: string | undefined
  let storedSupplies: Record<string, number> | undefined
  let lastBerryHarvest: { position: Position; dimension: string } | undefined

  function countItems(items: ReturnType<Bot['inventory']['items']>) {
    const counts: Record<string, number> = {}
    for (const item of items) {
      counts[item.name] = (counts[item.name] ?? 0) + item.count
    }
    return counts
  }

  const inventory = () => countItems(bot.inventory.items())

  function trainingObservation(item?: string): TrainingObservation {
    return {
      inventory: inventory(), health: bot.health, hunger: bot.food,
      stocked: item && chestDimension === bot.game.dimension && storedSupplies ? storedSupplies[item] ?? 0 : null,
    }
  }

  function matchesItem(item: string, requested: string) {
    if (requested === 'logs') return isLog(item)
    if (requested === 'planks') return item.endsWith('_planks')
    if (requested === 'food') return isFood(item)
    return item === requested
  }

  function isFood(name: string) {
    return !unsuitableFood.has(name) && !name.endsWith('_bucket') && Boolean(bot.registry.foodsByName[name])
  }

  function availableItemCount(requested: string) {
    return bot.inventory.items().filter(item => matchesItem(item.name, requested))
      .reduce((count, item) => count + item.count, 0)
  }

  function canReach(block: Block) {
    const eyes = bot.entity.position.offset(0, bot.entity.eyeHeight, 0)
    const target = block.position.offset(0.5, 0.5, 0.5)
    const ray = target.minus(eyes)
    const reach = eyes.distanceTo(target)
    if (reach > 4.5) return false
    return bot.world.raycast(eyes, ray.normalize(), reach)?.position.equals(block.position) ?? false
  }

  async function approach(position: Position, signal: AbortSignal) {
    signal.throwIfAborted()
    const nearby = bot.blockAt(position)
    if (nearby && canReach(nearby)) return nearby
    await move(verify ? new InteractionGoal(bot, position) : new GoalLookAtBlock(position, bot.world), signal)
    const block = bot.blockAt(position)
    if (!block || !canReach(block)) {
      throw new Error('Could not reach the block')
    }
    return block
  }

  async function gatherLog(position: Position, signal: AbortSignal) {
    const block = await approach(position, signal)
    if (!isLog(block.name) || !bot.canDigBlock(block)) throw new Error('Log is no longer reachable')

    const before = inventory()[block.name] ?? 0
    if (options.trackDrops) return trackedPickup(bot, navigation.approachDrop, block.name,
      () => inventory()[block.name] ?? 0, position, signal, { release: () => bot.dig(block), report: options.report })
    await bot.dig(block)
    return collectDrop(block.name, before, position, signal)
  }

  async function collectDrop(name: string, before: number, position: Position, signal: AbortSignal) {
    signal.throwIfAborted()
    const pickupGoal = new GoalNearXZ(position.x, position.z, 1)
    for (let attempt = 0; attempt < 8; attempt++) {
      if ((inventory()[name] ?? 0) > before) return `Collected ${name}`
      if (attempt === 2) await move(pickupGoal, signal)
      await delay(250, undefined, { signal })
    }
    throw new Error(`Did not pick up ${name}`)
  }

  function ripeBerryBush(block: Block | null) {
    return block?.name === 'sweet_berry_bush' && Number(block.getProperties().age) === 3
  }

  function plantInReach(position: Position, feet = bot.entity.position) {
    const eyes = feet.offset(0, bot.entity.eyeHeight, 0)
    const ray = position.offset(0.5, 0.5, 0.5).minus(eyes)
    const distance = ray.norm()
    // These plants have an empty collision shape. Check the unobstructed ray.
    return distance <= 4.5 && !bot.world.raycast(eyes, ray.normalize(), distance)
  }

  async function approachPlant(position: Position, signal: AbortSignal) {
    signal.throwIfAborted()
    if (!plantInReach(position)) {
      const goal = new GoalNear(position.x, position.y, position.z, 3)
      const inRange = goal.isEnd.bind(goal)
      goal.isEnd = node => inRange(node) && plantInReach(position, position.offset(
        node.x - position.x + 0.5, node.y - position.y, node.z - position.z + 0.5,
      ))
      await move(goal, signal)
    }
    signal.throwIfAborted()
    if (!plantInReach(position)) throw new Error('Could not reach the plant')
  }

  function harvestItem(block: Block | null) {
    if (!block) return
    const { name, position } = block
    const cane = name === 'sugar_cane'
    if (harvestable(name, Number(block.getProperties().age),
      cane ? bot.blockAt(position.offset(0, -1, 0))?.name : undefined,
      cane ? bot.blockAt(position.offset(0, 1, 0))?.name : undefined)) return fields.get(name)
  }

  async function harvest(position: Position, item: string, signal: AbortSignal) {
    const dimension = bot.game.dimension
    if (item === 'pumpkin') await approach(position, signal)
    else await approachPlant(position, signal)
    signal.throwIfAborted()
    const block = bot.blockAt(position)
    if (!block || dimension !== bot.game.dimension || harvestItem(block) !== item || !bot.canDigBlock(block))
      throw new Error('Harvest source changed or out of reach')
    return trackedPickup(bot, navigation.approachDrop, item, () => inventory()[item] ?? 0,
      position, signal, { release: () => bot.dig(block), report: options.report })
  }

  async function forageBerries(position: Position, signal: AbortSignal) {
    await approachPlant(position, signal)
    const block = bot.blockAt(position)
    if (!block || !ripeBerryBush(block)) throw new Error('The berry bush is no longer ripe')

    const before = inventory().sweet_berries ?? 0
    const result = options.trackDrops
      ? await trackedPickup(bot, navigation.approachDrop, 'sweet_berries', () => inventory().sweet_berries ?? 0,
        position, signal, { release: () => bot.activateBlock(block), report: options.report })
      : await bot.activateBlock(block).then(() => collectDrop('sweet_berries', before, position, signal))
    lastBerryHarvest = { position: position.clone(), dimension: bot.game.dimension }
    return result
  }

  async function huntAnimal(id: number, name: string, meat: string, signal: AbortSignal) {
    const huntSignal = AbortSignal.any([signal, AbortSignal.timeout(18_000)])
    const axe = bot.inventory.items().find(item => item.name === 'wooden_axe')
    if (axe) await bot.equip(axe, 'hand')
    const before = inventory()[meat] ?? 0
    let dropPosition: Position | undefined

    for (let hit = 0; hit < 8; hit++) {
      huntSignal.throwIfAborted()
      const target = bot.entities[id]
      if (!target?.isValid || target.name !== name) break
      if (bot.entity.position.distanceTo(target.position) > 2.8) {
        const { x, y, z } = target.position.floored()
        await move(new GoalNear(x, y, z, 1), huntSignal)
      }
      if (!target.isValid || bot.entity.position.distanceTo(target.position) > 2.8) continue
      await bot.lookAt(target.position.offset(0, target.height / 2, 0), true)
      huntSignal.throwIfAborted()
      if (!target.isValid || bot.entity.position.distanceTo(target.position) > 2.8) continue
      dropPosition = target.position.clone()
      bot.attack(target)
      await delay(1_250, undefined, { signal: huntSignal })
    }

    if (!dropPosition || bot.entities[id]?.isValid) throw new Error(`Could not catch the ${name}`)
    return collectDrop(meat, before, dropPosition, huntSignal)
  }

  function meal(): Action | undefined {
    if (bot.food > 16 && (bot.health > 10 || bot.food >= 19)) return
    const item = bot.inventory.items()
      .filter(({ name }) => isFood(name))
      .sort((a, b) => bot.registry.foodsByName[b.name].foodPoints - bot.registry.foodsByName[a.name].foodPoints)[0]
    if (!item) return

    return {
      id: 'eat',
      description: `Eat ${item.name} from inventory`,
      async run(signal) {
        signal.throwIfAborted()
        const before = bot.food
        await bot.equip(item, 'hand')
        signal.throwIfAborted()
        const cancel = () => {
          if (bot.isAlive && bot.usingHeldItem) bot.deactivateItem()
        }
        signal.addEventListener('abort', cancel, { once: true })
        try {
          await bot.consume()
          for (let attempt = 0; attempt < 8; attempt++) {
            signal.throwIfAborted()
            if (bot.food > before) return `Ate ${item.name} and restored hunger to ${bot.food}/20`
            await delay(100, undefined, { signal })
          }
        } finally {
          signal.removeEventListener('abort', cancel)
        }
        throw new Error('Eating did not restore hunger')
      },
    }
  }

  async function craft(name: string, table: Block | null, signal: AbortSignal) {
    if (table) {
      table = await approach(table.position, signal)
      if (table.name !== 'crafting_table') throw new Error('The crafting table moved')
    }

    const item = bot.registry.itemsByName[name]
    const [recipe] = bot.recipesFor(item.id, null, 1, table)
    if (!recipe) throw new Error('Recipe ingredients are unavailable')
    const before = inventory()
    signal.throwIfAborted()
    const start = performance.now()
    const window: string[] = []
    const lateCells: number[] = []
    const inputs: Record<string, number> = {}
    for (const r of recipe.delta) if (r.count < 0) {
      const input = bot.registry.items[r.id].name
      inputs[input] = (inputs[input] ?? 0) - r.count
    }
    const opened = () => { window.push('open') }
    const closed = () => { window.push('close') }
    if (options.report) {
      bot.on('windowOpen', opened)
      bot.on('windowClose', closed)
    }
    try {
      if (table && options.verifyGrid && recipe.inShape?.length && !recipe.ingredients?.length && !recipe.outShape?.length) {
        await craftOnGrid(bot, table, recipe, signal, {
          gridWaitMs: options.gridWaitMs, confirmCells: options.confirmCells, confirmedLate: slot => lateCells.push(slot),
        })
      } else {
        await bot.craft(recipe, 1, table ?? undefined)
      }
      // Table crafting closes a separate inventory window. Give the server time
      // to send the updated player inventory before verifying the result.
      for (let attempt = 0; attempt < 12; attempt++) {
        signal.throwIfAborted()
        const produced = (inventory()[name] ?? 0) - (before[name] ?? 0)
        if (produced > 0) return `Crafted ${produced} ${name}`
        await delay(100, undefined, { signal })
      }
      throw new Error('Crafting did not produce the item')
    } catch (error) {
      if (options.confirmLateCraft && !signal.aborted && !bot.currentWindow &&
          await confirmLateCraft(before, inventory, name, recipe.result.count, inputs, signal)) {
        return `Crafted ${recipe.result.count} ${name} (confirmed after a delayed inventory update)`
      }
      throw error
    } finally {
      if (options.report) {
        bot.removeListener('windowOpen', opened)
        bot.removeListener('windowClose', closed)
        options.report({ skill: 'craft', item: name, inputs, before, after: inventory(), lateCells,
          position: bot.entity.position.clone(), window, elapsedMs: Math.round(performance.now() - start) })
      }
    }
  }

  function placement() {
    const feet = bot.entity.position.floored()
    for (const { x, z } of directions) {
      const target = feet.offset(x * 2, 0, z * 2)
      const base = bot.blockAt(target.offset(0, -1, 0))
      if (base?.boundingBox !== 'block' || !canReach(base)) continue
      if (base.name.includes('chest') || base.name === 'crafting_table') continue
      if (bot.blockAt(target)?.name !== 'air') continue
      if (Object.values(bot.entities).some(entity => entity.position.floored().equals(target))) continue
      return { target, base }
    }
  }

  async function place(name: string, signal: AbortSignal) {
    const item = bot.inventory.items().find(stack => stack.name === name)
    const site = placement()
    if (!item || !site) throw new Error(`No clear spot to place ${name}`)

    await bot.equip(item, 'hand')
    signal.throwIfAborted()
    await bot.placeBlock(site.base, site.target.minus(site.base.position))
    if (bot.blockAt(site.target)?.name !== name) throw new Error(`${name} was not placed`)
    if (name === 'crafting_table') tables?.record(site.target, bot.game.dimension)
    if (name === 'chest') {
      supplyChest = site.target
      chestDimension = bot.game.dimension
      storedSupplies = {}
    }
    return `Placed ${name} at ${site.target}`
  }

  async function deposit(name: string, chest: Block, signal: AbortSignal, limit = Infinity, target?: number) {
    const block = await approach(chest.position, signal)
    const item = bot.inventory.items().find(stack => stack.name === name)
    if (block.name !== 'chest' || !item) throw new Error('Chest or items are unavailable')

    const window = await bot.openContainer(block)
    try {
      const stored = () => window.containerItems()
        .filter(stack => stack.name === name)
        .reduce((total, stack) => total + stack.count, 0)
      const before = stored()
      if ((options.recheckStock ?? options.verifiedAccess) && target !== undefined) {
        // A previous transfer may have committed before its response failed.
        storedSupplies = countItems(window.containerItems())
        if (before >= target) throw new Error('Supply target already met on reinspection')
        limit = Math.min(limit, target - before)
      }
      signal.throwIfAborted()
      await window.deposit(item.type, item.metadata, Math.min(limit, item.count), item.nbt)
      const count = stored() - before
      if (count <= 0) throw new Error('Chest contents did not increase')
      storedSupplies = countItems(window.containerItems())
      return `Stored ${count} ${name} in my supply chest`
    } finally {
      window.close()
    }
  }

  function trackStockChest([x, y, z]: Coordinates) {
    const origin = bot.entity.position.floored()
    const position = origin.offset(x - origin.x, y - origin.y, z - origin.z)
    if (bot.blockAt(position)?.name !== 'chest') throw new Error('The benchmark supply chest is unavailable')
    supplyChest = position
    chestDimension = bot.game.dimension
    storedSupplies = undefined
  }

  function readStock(position: Position, signal: AbortSignal) {
    return interact(position, signal, () => readContainer(position, signal))
  }

  async function readContainer(position: Position, signal: AbortSignal) {
    const block = await approach(position, signal)
    if (block.name !== 'chest') throw new Error('The supply chest moved')
    const window = await bot.openContainer(block)
    try {
      signal.throwIfAborted()
      storedSupplies = countItems(window.containerItems())
      return storedSupplies
    } finally {
      window.close()
    }
  }

  function getCraftingTable() {
    const table = bot.findBlock({ matching: bot.registry.blocksByName.crafting_table.id, maxDistance: 10 })
    if (table) tables?.record(table.position, bot.game.dimension)
    return table
  }

  function checkpoint(trackBerries = false): Worksite {
    const inChestDimension = chestDimension === bot.game.dimension
    return {
      position: bot.entity.position.floored(),
      dimension: bot.game.dimension,
      inventory: inventory(),
      craftingTable: getCraftingTable()?.position.clone(),
      berrySource: trackBerries && lastBerryHarvest?.dimension === bot.game.dimension
        ? lastBerryHarvest.position.clone() : undefined,
      supplyChest: inChestDimension ? supplyChest?.clone() : undefined,
      storedSupplies: inChestDimension && storedSupplies ? { ...storedSupplies } : undefined,
    }
  }

  async function recheck(site: Worksite, signal: AbortSignal) {
    const position = site.position
    let returned = bot.game.dimension === site.dimension
    if (returned && bot.entity.position.distanceTo(position) > 4) {
      try {
        await move(new GoalNear(position.x, position.y, position.z, 3), signal)
      } catch {
        signal.throwIfAborted()
      }
      returned = bot.entity.position.distanceTo(position) <= 4
    }

    function verifyBlock(position: Position | undefined, name: string) {
      if (!position) return 'untracked' as const
      if (bot.game.dimension !== site.dimension) return 'unobserved' as const
      const block = bot.blockAt(position)
      if (!block) return 'unobserved' as const
      return block.name === name ? 'present' as const : 'missing' as const
    }

    const craftingTable = verifyBlock(site.craftingTable, 'crafting_table')
    if (site.craftingTable && craftingTable === 'missing') tables?.result(site.craftingTable, site.dimension, 'missing')
    if (site.craftingTable && craftingTable === 'present') tables?.record(site.craftingTable, site.dimension)
    const berrySource = site.berrySource ? verifyBlock(site.berrySource, 'sweet_berry_bush') : undefined
    const chest = verifyBlock(site.supplyChest, 'chest')
    let contents: Record<string, number> | undefined
    if (chest === 'present' && site.supplyChest) {
      try {
        contents = await readStock(site.supplyChest, signal)
      } catch {
        signal.throwIfAborted()
      }
    }
    if (chest === 'missing') {
      supplyChest = undefined
      storedSupplies = undefined
    }

    return {
      returned,
      craftingTable,
      replacementCraftingTable: craftingTable === 'missing' ? getCraftingTable()?.position.toString() : undefined,
      berrySource,
      supplyChest: chest,
      inventoryChanges: countChanges(site.inventory, inventory()),
      supplyChanges: contents && site.storedSupplies ? countChanges(site.storedSupplies, contents) : undefined,
    }
  }

  async function deliver(username: string, requested: string, quantity: number, signal: AbortSignal) {
    const playerPosition = () => {
      const player = bot.players[username]?.entity
      return player?.isValid ? player.position : undefined
    }
    let reachedPlayer = false
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!playerPosition()) throw new Error('Come closer so I can find you')
      try {
        await approachPlayer(playerPosition, 2.7, signal)
      } catch {
        signal.throwIfAborted()
      }
      if (navigation.canMeetPlayer(playerPosition(), 3)) {
        reachedPlayer = true
        break
      }
      if (attempt === 0) {
        const { x, y, z } = bot.entity.position.floored()
        bot.chat(`I have the items, but the route is blocked. Can you meet me near ${x}, ${y}, ${z}?`)
      }
      if (attempt < 2) await delay(4_000, undefined, { signal })
    }
    if (!reachedPlayer) throw new Error('I have the items, but could not walk close enough to hand them over')

    let delivered = 0
    while (delivered < quantity) {
      signal.throwIfAborted()
      const player = bot.players[username]?.entity
      if (!player?.isValid || !navigation.canMeetPlayer(player.position, 3)) break

      const item = bot.inventory.items().find(item => matchesItem(item.name, requested))
      if (!item) break
      const count = Math.min(item.count, quantity - delivered)
      if (options.preciseHandoff) {
        if (!await aimHandoff(bot, player, signal)) break
      } else {
        await bot.lookAt(player.position.offset(0, 0.35, 0), true)
      }
      signal.throwIfAborted()
      if (!player.isValid || !navigation.canMeetPlayer(player.position, 3)) break

      const before = availableItemCount(requested)
      let collected = false
      const cancel = handoff?.begin(item.name, player, () => { collected = true })
      try {
        await bot.toss(item.type, item.metadata, count)
      } catch (error) {
        cancel?.()
        throw error
      }
      for (let attempt = 0; attempt < 8 && availableItemCount(requested) === before; attempt++) {
        await delay(100, undefined, { signal })
      }
      const dropped = before - availableItemCount(requested)
      if (dropped <= 0) break
      delivered += dropped
      if (options.preciseHandoff) await settleHandoff(() => collected, signal)
    }
    return delivered
  }

  function observe(stock?: { item: string; quantity: number }) {
    const feet = bot.entity.position.floored()
    const counts = inventory()
    const table = getCraftingTable()
    const localChest = chestDimension === bot.game.dimension ? supplyChest : undefined
    const chest = localChest ? bot.blockAt(localChest) : null
    if (chest && chest.name !== 'chest') {
      supplyChest = undefined
      storedSupplies = undefined
    }

    const actions: Action[] = directions.map(({ name, x, z }) => ({
      id: `explore_${name}`,
      description: `Explore about 14 blocks ${name} from here`,
      distance: 14,
      async run(signal) {
        await move(new GoalNearXZ(feet.x + x * 14, feet.z + z * 14, 2), signal)
        if (bot.entity.position.distanceTo(feet) < 2) throw new Error(`Could not explore ${name}`)
        return `Explored ${name} to ${bot.entity.position.floored()}`
      },
    }))

    const nearbyLogs = bot.findBlocks({
      matching: (block: Block | null) => block !== null && isLog(block.name),
      maxDistance: 20,
      count: 24,
    })
    const offeredColumns = new Set<string>()
    const logs = nearbyLogs.map(position => bot.blockAt(position))
      .filter((block): block is Block => block !== null)
      .map(block => ({ block, reachable: canReach(block) }))
      .sort((first, second) => Number(second.reachable) - Number(first.reachable))
      .filter(({ block }) => {
        const column = `${block.position.x},${block.position.z}`
        if (blocked('log:' + bot.game.dimension + ':' + column)) return false
        if (offeredColumns.has(column)) return false
        offeredColumns.add(column)
        return true
      }).slice(0, 6)
    for (const [index, { block, reachable }] of logs.entries()) {
      actions.push({
        id: `gather_log_${index + 1}`,
        description: `Collect one ${block.name} at ${block.position}${reachable ? ' within reach' : ''}`,
        produces: block.name,
        withinReach: reachable,
        distance: feet.distanceTo(block.position),
        run: signal => reaching(`log:${bot.game.dimension}:${block.position.x},${block.position.z}`,
          () => gatherLog(block.position, signal)),
      })
    }

    const fieldSupply: Record<string, number> = {}
    const production = options.production && stock && productionGoals.has(stock.item)
    if (options.production && (!stock || production)) {
      const matching = [...fields.keys()].filter(name => name !== 'sand').map(name => bot.registry.blocksByName[name].id)
      const positions = bot.findBlocks({ matching, maxDistance: 16, count: 96,
        useExtraInfo: (block: Block | null) => !!harvestItem(block) })
      for (const position of positions) {
        const block = bot.blockAt(position)
        const item = harvestItem(block)
        if (!item || !block) continue
        fieldSupply[item] = (fieldSupply[item] ?? 0) + 1
        if (!production || fieldSupply[item] !== 1) continue
        actions.push({ id: 'harvest_' + item, produces: item, description: 'Harvest ' + item + ' at ' + position,
          withinReach: item === 'pumpkin' ? canReach(block) : plantInReach(position),
          distance: feet.distanceTo(position), run: signal => harvest(position, item, signal) })
      }
    }
    const planks = Object.keys(counts).filter(isLog)
      .map(name => name.replace(/^stripped_/, '').replace(/_log$/, '_planks'))
    const building = options.building ? Array.from(new Set(Object.keys(counts).map(woodOf).filter(
      (wood): wood is string => !!wood,
    ))).flatMap(wood => buildingRecipes(wood).map(r => r.product)) : []
    // A ladder can be crafted from sticks alone.
    if (options.building && counts.stick) building.push('ladder')
    if (production) building.push(...productionRecipes('oak').map(r => r.product))
    for (const name of new Set([...planks, ...basicRecipes, ...building])) {
      const item = bot.registry.itemsByName[name]
      if (!item) continue
      const workstation = bot.recipesFor(item.id, null, 1, null).length ? null : table
      if (!bot.recipesFor(item.id, null, 1, workstation).length) continue
      actions.push({
        id: `craft_${name}`,
        description: `Craft one recipe of ${name}`,
        produces: name,
        withinReach: !workstation || canReach(workstation),
        usesCraftingTable: Boolean(workstation),
        distance: workstation ? feet.distanceTo(workstation.position) : 0,
        run: signal => interact(workstation?.position, signal, () => craft(name, workstation, signal)),
      })
    }

    const dimension = bot.game.dimension
    const destination = !table && tables?.target(feet, dimension)
    if (destination && tables && stock && !counts.crafting_table) {
      const distance = feet.distanceTo(destination)
      if (distance <= 10) {
        const seen = bot.blockAt(destination)
        if (seen && seen.name !== 'crafting_table') tables.result(destination, dimension, 'missing')
      } else {
        actions.push({
          id: 'return_to_table', description: `Recheck the crafting table last seen at ${destination}`, distance,
          async run(signal) {
            signal.throwIfAborted()
            if (!tables.target(bot.entity.position, bot.game.dimension)?.equals(destination)) {
              throw new Error('Table observation is stale')
            }
            try {
              await move(new GoalNear(destination.x, destination.y, destination.z, 3),
                AbortSignal.any([signal, AbortSignal.timeout(8_000)]))
            } catch {
              signal.throwIfAborted()
              tables.result(destination, dimension, 'blocked')
              throw new Error('Could not return to the remembered table')
            }
            signal.throwIfAborted()
            if (dimension !== bot.game.dimension || bot.blockAt(destination)?.name !== 'crafting_table') {
              tables.result(destination, dimension, 'missing')
              throw new Error('Remembered table is no longer there')
            }
            tables.result(destination, dimension, 'confirmed')
            return `Confirmed crafting table at ${destination}`
          },
        })
      }
    }

    if (placement()) {
      for (const name of ['crafting_table', 'chest']) {
        if (!counts[name] || (name === 'crafting_table' ? table : chestDimension === bot.game.dimension && supplyChest)) continue
        actions.push({
          id: `place_${name}`,
          description: `Set up a ${name} nearby`,
          run: signal => place(name, signal),
        })
      }
    }

    if (chest?.name === 'chest' && feet.distanceTo(chest.position) < 24) {
      if (stock && !storedSupplies) {
        actions.push({
          id: 'inspect_supply_chest',
          description: `Inspect the supply chest at ${chest.position} and count the ${stock.item} already stored`,
          distance: feet.distanceTo(chest.position),
          async run(signal) {
            const contents = await readStock(chest.position, signal)
            return `Verified ${contents[stock.item] ?? 0} ${stock.item} in the supply chest`
          },
        })
      }
      for (const name of Object.keys(counts).filter(name => stock ? name === stock.item : isSupply(name))) {
        if (stock && (!storedSupplies || (storedSupplies[name] ?? 0) >= stock.quantity)) continue
        actions.push({
          id: `store_${name}`,
          description: `Store ${stock ? 'one ' : ''}${name} in my own supply chest at ${chest.position}`,
          distance: feet.distanceTo(chest.position),
          run: signal => interact(chest.position, signal,
            () => deposit(name, chest, signal, stock ? 1 : Infinity, stock?.quantity)),
        })
      }
    }

    if (options.returnToChest && stock && localChest && counts[stock.item] && feet.distanceTo(localChest) >= 24) {
      const destination = localChest
      actions.push({
        id: 'return_to_chest', description: `Carry ${stock.item} back to my supply chest at ${destination}`,
        distance: feet.distanceTo(destination),
        async run(signal) {
          try {
            await move(new GoalNear(destination.x, destination.y, destination.z, 3),
              AbortSignal.any([signal, AbortSignal.timeout(30_000)]))
          } catch {
            signal.throwIfAborted()
            throw new Error('Could not return to the supply chest')
          }
          return `Returned to the supply chest at ${destination}`
        },
      })
    }

    const berryPositions = bot.findBlocks({
      matching: bot.registry.blocksByName.sweet_berry_bush.id,
      useExtraInfo: ripeBerryBush,
      maxDistance: 16,
      count: stock?.item === 'sweet_berries' ? 6 : 1,
    })
    for (const [index, position] of berryPositions.entries()) {
      const berries = bot.blockAt(position)
      if (!berries || !ripeBerryBush(berries)) continue
      actions.push({
        id: index === 0 ? 'forage_berries' : `forage_berries_${index + 1}`,
        description: `Harvest ripe sweet berries at ${berries.position}`,
        produces: 'sweet_berries',
        withinReach: plantInReach(berries.position),
        distance: feet.distanceTo(berries.position),
        run: signal => forageBerries(berries.position, signal),
      })
    }

    const nearby = Object.values(bot.entities)
      .filter(entity => entity.isValid && feet.distanceTo(entity.position) <= 16)
      .sort((a, b) => feet.distanceTo(a.position) - feet.distanceTo(b.position))
    const drops = nearby.flatMap(entity => {
      const item = entity.getDroppedItem?.()
      return item && !handoff?.reserved(entity) && (isSupply(item.name) || isFood(item.name) ||
        (production && productionGoals.has(item.name))) && !blocked('drop:' + entity.id) ? [{ entity, name: item.name }] : []
    }).slice(0, 5)
    for (const { entity, name } of drops) {
      actions.push({
        id: `pickup_${entity.id}`,
        description: `Pick up dropped ${name} near ${entity.position.floored()}`,
        produces: name,
        withinReach: bot.entity.position.distanceTo(entity.position) <= 3,
        distance: feet.distanceTo(entity.position),
        run: signal => reaching('drop:' + entity.id, () => options.trackDrops
          ? trackedPickup(bot, navigation.approachDrop, name, () => inventory()[name] ?? 0, entity.position.clone(),
            signal, { id: entity.id, report: options.report })
          : collectDrop(name, inventory()[name] ?? 0, entity.position.clone(), signal)),
      })
    }
    const animal = nearby.find(entity => entity.name && huntableAnimals.has(entity.name))
    const name = animal?.name
    const meat = name && huntableAnimals.get(name)
    if (animal && name && meat) {
      actions.push({
        id: 'hunt_for_food',
        description: `Hunt a ${name} for food near ${animal.position.floored()}`,
        produces: meat,
        withinReach: bot.entity.position.distanceTo(animal.position) <= 3,
        distance: feet.distanceTo(animal.position),
        run: signal => huntAnimal(animal.id, name, meat, signal),
      })
    }

    return {
      state: {
        position: { x: feet.x, y: feet.y, z: feet.z },
        health: bot.health,
        hunger: bot.food,
        difficulty: bot.game.difficulty,
        nearbyHostiles: nearby.filter(entity => entity.name && bot.registry.entitiesByName[entity.name]?.type === 'hostile')
          .slice(0, 6).map(entity => ({ name: entity.name, position: entity.position.floored().toString() })),
        inventory: counts,
        craftingTable: table?.position.toString(),
        supplyChest: localChest && chest?.name === 'chest' ? localChest.toString() : undefined,
        ...(stock ? { stocked: storedSupplies ? storedSupplies[stock.item] ?? 0 : null } : {}),
      },
      actions, fieldSupply,
    }
  }

  return {
    observe, meal, stopMovement, checkpoint, recheck, matchesItem, availableItemCount, deliver, trainingObservation,
    configureMovement: navigation.configure, approachPlayer, trackStockChest,
    forgetStock() { storedSupplies = undefined },
    forgetTable() { tables?.clear() },
  }
}

export function countChanges(before: Record<string, number>, after: Record<string, number>) {
  const changes: Record<string, number> = {}
  for (const item of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const change = (after[item] ?? 0) - (before[item] ?? 0)
    if (change !== 0) changes[item] = change
  }
  return changes
}
