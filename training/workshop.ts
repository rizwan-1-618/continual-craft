// Server-free skill environment. No game client, server process or score
// feedback. Policies receive only a DecisionContext, never the case or ledger.
import { seededRandom } from '../src/recovery-network.ts'
import type { DecisionContext, TrainingCandidate, TrainingObjective, TrainingTransition } from '../src/training-data.ts'

export type Point = [number, number]
export type WorkshopCase = {
  seed: number
  wood: string
  order: TrainingObjective
  next?: TrainingObjective
  inventory?: Record<string, number>
  initialStock?: number
  table: Point | null
  chest: Point | null
  logs: Point[]
  bushes: Point[]
  drop?: string
  failDeposit?: boolean
  depositFailures?: number
  failAfterDeposits?: number
  craftFailures?: number
  help?: TrainingObjective
  shift?: number
  removeTable?: boolean
  movedTable?: Point
  movedBushes?: Point[]
  loseHandoff?: boolean
  limit: number
}
export type Policy = (context: DecisionContext) => string | undefined
type Candidate = Omit<TrainingCandidate, 'triedRecently' | 'failedRecently'>
type Recipe = { product: string; count: number; table: boolean; inputs: Record<string, number> }

function recipes(log: string, planks: string): Recipe[] {
  return [
    { product: planks, count: 4, table: false, inputs: { [log]: 1 } },
    { product: 'stick', count: 4, table: false, inputs: { [planks]: 2 } },
    { product: 'crafting_table', count: 1, table: false, inputs: { [planks]: 4 } },
    ...['wooden_axe', 'wooden_pickaxe'].map(product => ({
      product, count: 1, table: true, inputs: { [planks]: 3, stick: 2 },
    })),
    { product: 'chest', count: 1, table: true, inputs: { [planks]: 8 } },
    { product: 'bread', count: 1, table: true, inputs: { wheat: 3 } },
  ]
}

export function shuffle<T>(items: T[], seed: number) {
  const random = seededRandom(seed)
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor((i + 1) * random())
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}

// Exploration changes distances only. Reach, physics, time and drop motion
// are not modeled. All offered interactions work except explicit faults.
export function runWorkshop(spec: WorkshopCase, choose: Policy,
  observe?: (row: TrainingTransition) => void) {
  const inventory = { ...spec.inventory }
  const stock: Record<string, number> = { [spec.order.item]: spec.initialStock ?? 0 }
  const held = (item: string) => inventory[item] ?? 0
  function add(item: string, count: number) {
    const n = held(item) + count
    if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid inventory change for ' + item)
    if (n) inventory[item] = n
    else delete inventory[item]
  }
  const log = spec.wood + '_log', planks = spec.wood + '_planks'
  const book = recipes(log, planks)
  let logs = [...spec.logs], bushes = [...spec.bushes]
  let table = spec.table, chest = spec.chest, drop = spec.drop
  let pos: Point = [0, 0]
  const distance = ([x, z]: Point) => Math.hypot(pos[0] - x, pos[1] - z)
  const moves = new Map<string, Point>([
    ['explore_north', [0, -14]], ['explore_east', [14, 0]],
    ['explore_south', [0, 14]], ['explore_west', [-14, 0]],
  ])
  const orders = spec.next ? [spec.order, spec.next] : [spec.order]
  if (spec.next?.item === spec.order.item || spec.help && spec.order.quantity < 2 ||
      orders.some(o => !Number.isSafeInteger(o.quantity) || o.quantity < 1) ||
      (spec.initialStock ?? 0) > spec.order.quantity || (!chest && spec.initialStock)) {
    throw new Error('Invalid order')
  }
  let index = 0, known: number | null = null, segment = 1
  let requested = false, resumed = false, received = 0, tossed = 0
  let failed = 0, deposits = 0, inspections = 0, extraCrafts = 0, wrongTools = 0
  let steps = 0, placedTables = 0, placedChests = 0, pickups = 0
  let recovery: DecisionContext['recovery'], recoveryLeft = 0
  let depositFailures = spec.depositFailures ?? Number(!!spec.failDeposit)
  let craftFailures = spec.craftFailures ?? 0
  const recent: { id: string; failed: boolean }[] = []
  const snapshot = (helping: boolean) => ({
    inventory: { ...inventory }, health: 20, hunger: 18 + spec.seed % 3, stocked: helping ? null : known,
  })
  function resetSegment() {
    segment++
    known = null
    recent.length = 0
    recovery = undefined
  }
  while (index < orders.length) {
    const project = orders[index]
    const helping = requested && !resumed
    // The controller, not the ranker, performs the handoff. The receiver's
    // count is independent of the sender's negative inventory delta.
    if (helping && spec.help && held(spec.help.item) >= spec.help.quantity) {
      add(spec.help.item, -spec.help.quantity)
      tossed = spec.help.quantity
      if (!spec.loseHandoff) received = tossed
      resumed = true
      resetSegment()
      recovery = { returned: true, craftingTable: spec.removeTable || spec.movedTable ? 'missing' : table ? 'present' : 'untracked',
        supplyChest: chest ? 'present' : 'missing', berrySource: spec.movedBushes ? 'missing' : 'untracked' }
      recoveryLeft = 8
      continue
    }
    if (!helping && known === project.quantity) {
      index++
      resetSegment()
      continue
    }
    if (steps >= spec.limit) break
    const objective = helping ? spec.help! : project
    const { item, quantity } = objective
    const menu: Candidate[] = Array.from(moves.keys(), id => ({ id, distance: 14 }))
    function offer(id: string, produces: string, point: Point) {
      const d = distance(point)
      menu.push({ id, produces, distance: d, withinReach: d <= 4.5 })
    }
    logs.slice(0, 5).forEach((p, i) => offer('gather_log_' + (i + 1), log, p))
    bushes.slice(0, 4).forEach((p, i) => offer(i ? 'forage_berries_' + (i + 1) : 'forage_berries', 'sweet_berries', p))
    if (drop) offer('pickup_17', drop, [1, 0])
    for (const r of book) {
      if (r.table && !table || Object.entries(r.inputs).some(([k, n]) => held(k) < n)) continue
      const d = r.table ? distance(table!) : 0
      menu.push({ id: 'craft_' + r.product, produces: r.product, distance: d, usesCraftingTable: r.table, withinReach: d <= 4.5 })
    }
    if (!table && held('crafting_table')) menu.push({ id: 'place_crafting_table' })
    if (!chest && held('chest')) menu.push({ id: 'place_chest' })
    if (!helping && chest) {
      if (known === null) menu.push({ id: 'inspect_supply_chest', distance: distance(chest) })
      else if (known < quantity && held(item)) menu.push({ id: 'store_' + item, distance: distance(chest) })
    }
    const candidates = shuffle(menu, (spec.seed * 65537 + steps * 9973) >>> 0).map(action => ({
      ...action, triedRecently: recent.some(r => r.id === action.id),
      failedRecently: recent.findLast(r => r.id === action.id)?.failed ?? false,
    }))
    const context: DecisionContext = {
      segment, phase: helping ? 'help' : 'project', objective: { ...objective }, before: snapshot(helping),
      candidates, tableVisible: !!table, chestVisible: !!chest, nearbyHostiles: 0, recovery,
    }
    const id = choose(context)
    if (id === undefined) break // Controller stopped. The unfinished order fails.
    if (!candidates.some(c => c.id === id)) throw new Error('Unavailable action ' + id)
    let ok = true
    steps++
    if (id === 'inspect_supply_chest') {
      inspections++
      known = stock[item] ?? 0
      pos = chest!
    } else if (id === 'store_' + item) {
      if (depositFailures > 0 && deposits >= (spec.failAfterDeposits ?? 0)) {
        ok = false
        depositFailures--
      } else {
        add(item, -1)
        known = stock[item] = (stock[item] ?? 0) + 1
        pos = chest!
        deposits++
      }
    } else if (id.startsWith('gather_log_')) {
      pos = logs.splice(Number(id.split('_').at(-1)) - 1, 1)[0]
      add(log, 1)
    } else if (id.startsWith('forage_berries')) {
      pos = bushes.splice(id === 'forage_berries' ? 0 : Number(id.split('_').at(-1)) - 1, 1)[0]
      add('sweet_berries', 2 + (spec.seed + steps) % 2)
    } else if (id === 'pickup_17') {
      pickups++
      add(drop!, 1)
      drop = undefined
    } else if (id === 'place_crafting_table') {
      add('crafting_table', -1)
      table = pos
      placedTables++
    } else if (id === 'place_chest') {
      add('chest', -1)
      chest = pos
      placedChests++
    } else if (id === 'craft_' + item && craftFailures > 0) {
      craftFailures--
      ok = false
    } else if (id.startsWith('craft_')) {
      const recipe = book.find(r => 'craft_' + r.product === id)!
      if (recipe.table) pos = table!
      if (recipe.product === item && held(item) + (known ?? 0) >= quantity) extraCrafts++
      if (id.startsWith('craft_wooden_') && recipe.product !== item) wrongTools++
      for (const [k, n] of Object.entries(recipe.inputs)) add(k, -n)
      add(recipe.product, recipe.count)
    } else {
      const [x, z] = moves.get(id)!
      pos = [pos[0] + x, pos[1] + z]
    }
    if (!ok) failed++
    recent.push({ id, failed: !ok })
    if (recent.length > 6) recent.shift()
    observe?.({ ...context, selected: id, outcome: ok ? 'succeeded' : 'failed', after: snapshot(helping) })
    if (--recoveryLeft <= 0) recovery = undefined
    if (spec.help && !requested && deposits === 1) {
      requested = true
      resetSegment()
      stock[item] = Math.max(0, Math.min(quantity, stock[item] + (spec.shift ?? 0)))
      if (spec.removeTable) table = null
      if (spec.movedTable) table = spec.movedTable
      if (spec.movedBushes) bushes = [...spec.movedBushes]
    }
  }
  const complete = index === orders.length && orders.every(o => stock[o.item] === o.quantity)
  const success = complete && (!spec.help || (requested && resumed && received === spec.help.quantity))
  return { success, complete, steps, failed, deposits, inspections, extraCrafts, wrongTools, requested, resumed,
    tossed, received, placedTables, placedChests, pickups, stock, inventory }
}
