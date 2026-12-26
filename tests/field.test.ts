import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import type { Bot } from 'mineflayer'
import { Vec3 } from 'vec3'
import { craftOnGrid, gridGroups } from '../src/crafting-grid.ts'
import { aimHandoff, createHandoffGuard, settleHandoff, type HandoffEvent } from '../src/handoff.ts'
import { PickupGoal } from '../src/navigation.ts'
import { createOnlineLearner, newOnlineCheckpoint } from '../src/online-learner.ts'
import { findDrop, trackedPickup, type PickupEvent } from '../src/pickup.ts'
import { protectMaterials } from '../src/recipes.ts'
import { createTableMemory, type TableEvent } from '../src/table-memory.ts'
import type { DecisionContext } from '../src/training-data.ts'
import { buildingTeacher, negativeControls } from '../training/building.ts'
import { reservationCases } from '../training/reservation.ts'
import { runWorkshop } from '../training/workshop.ts'

const table = new Vec3(14, 80, -1)
const feet = new Vec3(0, 80, 0)

test('table memory copies the location, refreshes on sight, expires and rejects another dimension', () => {
  let time = 0
  const events: TableEvent[] = []
  const memory = createTableMemory(e => events.push(e), () => time)
  const seen = table.clone()
  memory.record(seen, 'world')
  seen.x = 9
  assert.deepEqual(memory.target(feet, 'world'), table)
  memory.target(feet, 'world')!.x = 18
  assert.deepEqual(memory.target(feet, 'world'), table)
  assert.equal(memory.target(feet.offset(-14, 0, 0), 'world'), undefined)
  time = 110000
  memory.result(table, 'world', 'confirmed')
  time = 150000
  assert.deepEqual(memory.target(feet, 'world'), table)
  time = 230001
  assert.equal(memory.target(feet, 'world'), undefined)
  assert.equal(events.at(-1)?.result, 'expired')
  memory.record(table, 'world')
  assert.equal(memory.target(feet, 'nether'), undefined)
  assert.equal(memory.target(feet, 'world'), undefined)
})

test('missing and blocked sites fall back after one attempt without erasing a newer location', () => {
  for (const outcome of ['missing', 'blocked'] as const) {
    const memory = createTableMemory()
    memory.record(table, 'world')
    memory.result(table, 'world', outcome)
    assert.equal(memory.target(feet, 'world'), undefined)
    const replacement = table.offset(1, 0, 2)
    memory.record(replacement, 'world')
    memory.result(table, 'world', outcome)
    assert.deepEqual(memory.target(feet, 'world'), replacement)
  }
})

function menu(...ids: string[]): DecisionContext {
  return { segment: 1, phase: 'project', objective: { item: 'barrel', quantity: 2 },
    before: { inventory: { oak_slab: 8, oak_planks: 8 }, stocked: 0, health: 20, hunger: 18 },
    tableVisible: false, chestVisible: true, nearbyHostiles: 0,
    candidates: ids.map(id => ({ id, produces: id.startsWith('craft_') ? id.slice(6) : undefined,
      triedRecently: false, failedRecently: false })) }
}

test('the return controller respects the work order, delivery priority and missing ingredients', () => {
  const model = createOnlineLearner(newOnlineCheckpoint(), { learn: false, rules: 'full' })
  const c = menu('craft_crafting_table', 'return_to_table', 'gather_log_1')
  assert.equal(model.choose(c), 'return_to_table')
  c.before.inventory = { oak_log: 1 }
  assert.equal(model.choose(c), 'gather_log_1')
  c.before.inventory = { barrel: 2 }
  c.candidates.push(...menu('store_barrel').candidates)
  assert.equal(model.choose(c), 'store_barrel')
  c.before.stocked = null
  c.candidates.push(...menu('inspect_supply_chest').candidates)
  assert.equal(model.choose(c), 'inspect_supply_chest')
  const fallback = menu('craft_crafting_table')
  assert.equal(model.choose(fallback), 'craft_crafting_table')
})

test('a protected barrel order cannot consume required slabs but may spend surplus', () => {
  const c = menu('craft_composter', 'craft_barrel', 'gather_log_1')
  c.tableVisible = true
  const ids = () => protectMaterials(c, c.candidates).map(x => x.id)
  assert.deepEqual(ids(), ['craft_barrel', 'gather_log_1'])
  c.before.inventory.oak_slab = 11
  assert.deepEqual(ids(), c.candidates.map(x => x.id))
  c.before.inventory.oak_slab = 9
  c.before.stocked = 1
  assert.deepEqual(ids(), c.candidates.map(x => x.id))
})

function drop(id: number, name: string, position: Vec3) {
  return { id, isValid: true, position, getDroppedItem: () => ({ name }) } as unknown as Bot['entity']
}
function client() {
  return Object.assign(new EventEmitter(), { entity: { id: 100, position: feet }, game: { dimension: 'world' },
    entities: {} }) as unknown as Bot
}

test('3D pickup distinguishes floors and binds a new stack without stealing a different target', () => {
  const bot = client()
  const target = feet.offset(0.5, 0, 0.5)
  bot.entities[1] = drop(1, 'oak_log', target)
  bot.entities[2] = drop(2, 'stick', target)
  bot.entities[3] = drop(3, 'oak_log', target.offset(0, 6, 0))
  bot.entities[4] = drop(4, 'oak_log', target.offset(1, 1, 0))
  assert.equal(findDrop(bot.entities, 'oak_log', feet, new Set([1]))?.id, 4)
  assert.equal(findDrop(bot.entities, 'oak_log', feet, new Set(), 2), undefined)
  assert.equal(findDrop(bot.entities, 'oak_log', feet, new Set(), 1)?.id, 1)
  assert.equal(new PickupGoal(target).isEnd(feet), true)
  assert.equal(new PickupGoal(target.offset(0, 3, 0)).isEnd(feet), false)
  assert.equal(new PickupGoal(target.offset(0, -2, 0)).isEnd(feet), false)
  assert.equal(new PickupGoal(target.offset(1, 0, 0), true).isEnd(feet), false)
})

test('pickup follows a moving entity, verifies the inventory delta and cleans up listeners', async () => {
  const bot = client()
  const events: PickupEvent[] = []
  let held = 2
  const result = await trackedPickup(bot, async (target, gained) => {
    const item = bot.entities[1]
    assert.deepEqual(target(), feet.offset(2, 1, 0))
    item.position = feet.offset(4, 0, 1)
    assert.deepEqual(target(), item.position)
    bot.emit('playerCollect', bot.entity, item)
    assert.equal(gained(), false)
    held++
  }, 'oak_log', () => held, feet, new AbortController().signal, {
    release: async () => { bot.entities[1] = drop(1, 'oak_log', feet.offset(2, 1, 0)) },
    report: e => events.push(e),
  })
  assert.equal(result, 'Collected oak_log')
  assert.equal(events[0].collector, 'self')
  assert.equal(events[0].result, 'gained')
  assert.equal(events[0].after, 3)
  assert.equal(bot.listenerCount('playerCollect'), 0)
})

test('another collector, a vanished entity and a cancelled action cannot supply credit', async () => {
  const bot = client()
  const item = drop(11, 'sweet_berries', feet)
  const observations: PickupEvent[] = []
  const controller = new AbortController()
  const attempt = (release: () => Promise<void>) =>
    trackedPickup(bot, async () => { throw new Error('no movement expected') }, 'sweet_berries',
      () => 0, feet, controller.signal, { id: 11, release, report: event => observations.push(event) })
  await assert.rejects(attempt(async () => { bot.emit('playerCollect', drop(102, 'other', feet), item) }),
    /Did not pick up/)
  assert.equal(observations[0].collector, 'other')
  assert.equal(observations[0].result, 'lost')
  await assert.rejects(attempt(async () => { controller.abort() }), { name: 'AbortError' })
  assert.equal(observations[1].result, 'cancelled')
  assert.equal(bot.listenerCount('playerCollect'), 0)
})

test('new reservation cases are feasible, unique and independent of the negative controls', () => {
  const cases = reservationCases()
  assert.equal(cases.length, 216)
  assert.equal(new Set(cases.map(x => x.spec.seed)).size, 216)
  const earlier = new Set(negativeControls().map(x => x.spec.seed))
  assert.ok(cases.every(x => !earlier.has(x.spec.seed) && runWorkshop(x.spec, buildingTeacher).success))
})

test('bad field requests fail before setup or server launch', () => {
  for (const [args, message] of [
    [['--product', 'invalid'], /Choose --product/],
    [['--product', 'ladder', '--policy', 'online'], /--task wooden_tools/],
    [['--verified-delivery'], /frozen evaluation/],
    [['--grid-wait-ms', '100'], /requires --verify-grid/],
    [['--confirm-cells'], /requires --verify-grid/],
    [['--verify-grid', '--grid-wait-ms', '5000', '--policy', 'online'], /integer from 0 to 2000/],
    [['--study', 'routes', '--track-drops'], /outside archived studies/],
    [['--study', 'routes', '--precise-handoff'], /outside archived studies/],
  ] as const) {
    assert.throws(() => execFileSync(process.execPath, ['benchmark/run.ts', ...args], { stdio: 'pipe' }), message)
  }
})

test('handoff waits for the look packet and rejects a player who left the aim point', async () => {
  const bot = client(), recipient = drop(20, 'other', feet.offset(2, 0, 0))
  const control = new AbortController()
  const calls: string[] = []
  bot.lookAt = async (point, force) => {
    assert.deepEqual(point, recipient.position.offset(0, 0.15, 0))
    assert.equal(force, true)
    calls.push('aim')
  }
  bot.waitForTicks = async ticks => { calls.push('tick ' + ticks) }
  assert.equal(await aimHandoff(bot, recipient, control.signal), true)
  assert.deepEqual(calls, ['aim', 'tick 1'])
  bot.waitForTicks = async () => { recipient.position.x++ }
  assert.equal(await aimHandoff(bot, recipient, control.signal), false)
  bot.waitForTicks = async () => { control.abort() }
  await assert.rejects(aimHandoff(bot, recipient, control.signal), { name: 'AbortError' })
})

test('short throws raise the aim without changing it at or beyond two blocks', async () => {
  const bot = client()
  const signal = new AbortController().signal
  const heights: number[] = []
  bot.waitForTicks = async () => {}
  bot.lookAt = async point => { heights.push(Math.round((point.y - feet.y) * 1000)) }
  for (const distance of [1, 1.5, 2, 2.5]) {
    const recipient = drop(20, 'other', feet.offset(distance, 0, 0))
    assert.equal(await aimHandoff(bot, recipient, signal), true)
  }
  assert.deepEqual(heights, [500, 475, 150, 150])
})

test('only the intended collector ends the landing wait early and cancellation interrupts it', async () => {
  const bot = client(), recipient = drop(20, 'other', feet.offset(2, 0, 0))
  const guard = createHandoffGuard(bot)
  let confirmations = 0
  for (const who of [bot.entity, drop(30, 'other', feet), recipient]) {
    guard.begin('oak_log', recipient, () => { confirmations++ })
    const stack = drop(11, 'oak_log', feet)
    bot.emit('itemDrop', stack)
    bot.emit('playerCollect', who, stack)
    bot.emit('playerCollect', recipient, stack)
    assert.equal(confirmations, who === recipient ? 1 : 0)
  }
  const control = new AbortController()
  const wait = settleHandoff(() => false, control.signal)
  control.abort()
  await assert.rejects(wait, { name: 'AbortError' })
  await settleHandoff(() => confirmations > 0, new AbortController().signal)
  bot.emit('end', 'test')
})

test('outgoing drops exclude only a new local match and release on actual collection', () => {
  const bot = client()
  const recipient = drop(20, 'other', feet.offset(2, 0, 0))
  const events: HandoffEvent[] = []
  const guard = createHandoffGuard(bot, event => events.push(event))
  const existing = bot.entities[10] = drop(10, 'oak_log', feet)
  for (const [who, expected] of [[bot.entity, 'self'], [recipient, 'recipient'],
    [drop(30, 'other', feet), 'other']] as const) {
    guard.begin('oak_log', recipient)
    assert.equal(guard.reserved(existing), false)
    assert.equal(guard.reserved(drop(12, 'oak_log', feet.offset(0, 10, 0))), false)
    assert.equal(guard.reserved(drop(13, 'stick', feet)), false)
    const stack = drop(11, 'oak_log', feet)
    bot.emit('itemDrop', stack)
    assert.equal(guard.reserved(stack), true)
    assert.equal(guard.reserved(drop(11, 'oak_log', feet)), false)
    bot.emit('playerCollect', who, stack)
    assert.equal(guard.reserved(stack), false)
    assert.deepEqual(events.slice(-2).map(e => e.result), ['reserved', expected])
  }
  bot.emit('end', 'test')
  for (const event of ['itemDrop', 'entityGone', 'playerCollect'] as const) assert.equal(bot.listenerCount(event), 0)
})

test('a failed, expired or vanished toss cannot claim receipt or block future pickup', () => {
  const bot = client(), recipient = drop(21, 'other', feet)
  const events: HandoffEvent[] = []
  let time = 0
  const guard = createHandoffGuard(bot, e => events.push(e), () => time)
  const stack = drop(11, 'oak_log', feet)
  guard.begin('oak_log', recipient)()
  assert.equal(guard.reserved(stack), false)
  guard.begin('oak_log', recipient)
  time = 2001
  assert.equal(guard.reserved(stack), false)
  guard.begin('oak_log', recipient)
  assert.equal(guard.reserved(stack), true)
  bot.emit('entityGone', stack)
  bot.emit('playerCollect', recipient, stack)
  assert.equal(guard.reserved(stack), false)
  assert.deepEqual(events.map(e => e.result), ['reserved', 'gone'])
})

test('a grouped barrel recipe preserves the empty center and collects only a matching output', async () => {
  const recipe = { inShape: [[1, 2, 1], [1, -1, 1], [1, 2, 1]].map(row =>
    row.map(id => ({ id, count: 1, metadata: null }))), result: { id: 3, count: 1 } } as ReturnType<Bot['recipesFor']>[number]
  assert.deepEqual(gridGroups(recipe).map(g => g.slots), [[1, 3, 4, 6, 7, 9], [2, 8]])
  for (const [output, delayed] of [[3, false], [4, false], [3, true]] as const) {
    const late: number[] = []
    let firstCellClicks = 0
    const item = (type: number, count: number, slot: number) => ({ type, count, slot })
    const slots = Array<ReturnType<typeof item> | null>(16).fill(null)
    slots[10] = item(1, 3, 10)
    slots[11] = item(1, 5, 11)
    slots[12] = item(2, 6, 12)
    let closed = false, collected = false
    const window = { type: 'minecraft:crafting', inventoryStart: 10, inventoryEnd: 16,
      slots, selectedItem: null as typeof slots[number],
      findInventoryItem: (id: number) => slots.slice(10).find(x => x?.type === id),
      firstEmptySlotRange: () => 13 }
    const bot = { currentWindow: window, openBlock: async () => window, closeWindow: async () => { closed = true },
      async clickWindow(slot: number, button: number) {
        if (slot === 0) collected = true
        if (button === 0) {
          const old = slots[slot]
          slots[slot] = window.selectedItem
          window.selectedItem = old
        } else {
          const held = window.selectedItem!
          if (slot === 1) firstCellClicks++
          if (delayed && slot === 1) setTimeout(() => { slots[slot] = item(held.type, 1, slot) }, 10)
          else slots[slot] = item(held.type, 1, slot)
          if (!--held.count) window.selectedItem = null
          if (slots.slice(1, 10).filter(Boolean).length === 8) slots[0] = item(output, 1, 0)
        }
      } } as unknown as Bot
    const attempt = craftOnGrid(bot, {} as Parameters<Bot['openBlock']>[0], recipe, new AbortController().signal,
      { confirmCells: delayed, confirmedLate: slot => late.push(slot) })
    if (output === 3) await attempt
    else await assert.rejects(attempt, /expected recipe output/)
    assert.equal(closed, true)
    assert.equal(firstCellClicks, 1)
    assert.deepEqual(late, delayed ? [1] : [])
    assert.equal(collected, output === 3)
    assert.equal(slots[11]?.count, 2)
    assert.equal(slots[12]?.count, 4)
    assert.equal(slots[5], null)
    assert.equal(slots[13]?.type, output === 3 ? 3 : undefined)
  }
})

test('goods held out of storing range are carried back to the chest before the project gives up', () => {
  const model = createOnlineLearner(newOnlineCheckpoint(), { learn: false, rules: 'full' })
  const c = menu('explore_north', 'gather_log_1')
  c.before.inventory = { barrel: 2 }
  assert.equal(model.choose(c), undefined)
  c.candidates.push(...menu('return_to_chest').candidates)
  assert.equal(model.choose(c), 'return_to_chest')
  c.candidates.at(-1)!.failedRecently = true
  assert.equal(model.choose(c), undefined)
  c.candidates.at(-1)!.failedRecently = false
  c.candidates.push(...menu('store_barrel').candidates)
  assert.equal(model.choose(c), 'store_barrel')
  c.before.inventory = {}
  assert.notEqual(model.choose(c), 'return_to_chest')
})
