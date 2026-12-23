import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import minecraftData from 'minecraft-data'
import type { Bot } from 'mineflayer'
import { Vec3 } from 'vec3'
import { createGameplay, type FieldEvent } from '../src/gameplay.ts'
import { parameterLedger } from '../benchmark/session-evidence.ts'
import { generalFeatures, rank, validRanker, type Ranker } from '../src/generalist.ts'
import { createOnlineLearner, generalistCheckpoint, newOnlineCheckpoint, workshopCheckpoint } from '../src/online-learner.ts'
import { createRouteMemory, routeFeatures } from '../src/route-memory.ts'
import { scenario, traceOrder } from '../training/generalist/demo.ts'
import { createSearchControl } from '../src/search-control.ts'
import { searchCases, searchTeacher } from '../training/generalist/search.ts'
import { session, scenes } from '../training/generalist/autonomy.ts'
import { proveShortage } from '../training/generalist/challenge.ts'
import { reserveRecipe } from '../training/generalist/reservations.ts'
import { createProjects } from '../src/projects.ts'
import { harvestable, productionRecipes } from '../src/production.ts'
import type { DecisionContext } from '../src/training-data.ts'
import { buildingTeacher } from '../training/building.ts'
import { inventoryMenu, labels, solve, type Rule } from '../training/generalist/inventory.ts'
import { productionCases, repairedCases, shortSupply } from '../training/generalist/tasks.ts'
import { runWorkshop } from '../training/workshop.ts'

test('production recipes match registry input counts, grid size and output', () => {
  const data = minecraftData('1.21.11')
  for (const wood of ['oak', 'acacia', 'spruce', 'birch', 'cherry', 'jungle']) {
    for (const r of productionRecipes(wood)) {
      const expected = Object.entries(r.inputs).flatMap(([k, n]) => Array(n).fill(data.itemsByName[k].id)).sort()
      assert.ok(data.recipes[data.itemsByName[r.product].id].some(recipe => {
        const item = recipe.result
        if (!item || typeof item !== 'object' || !('id' in item) || (item.count ?? 1) !== r.count) return false
        const actual = 'inShape' in recipe ? recipe.inShape.flat().filter(x => x != null)
          : 'ingredients' in recipe ? recipe.ingredients.slice() : []
        const table = 'inShape' in recipe ? recipe.inShape.length > 2 ||
          recipe.inShape.some(row => row.length > 2) : actual.length > 4
        return table === r.table && JSON.stringify(actual.sort()) === JSON.stringify(expected)
      }), wood + '/' + r.product)
    }
  }
})

test('new order splits have distinct seeds, withheld goals and only the two known shortages', () => {
  const seen = new Set<number>()
  assert.throws(() => productionCases('train', true))
  const train = productionCases('train')
  const goals = new Set(train.map(r => r.task))
  const held = productionCases('test', true)
  assert.ok(held.every(r => !goals.has(r.task)))
  for (const { spec } of [...train, ...productionCases('validation'), ...productionCases('test'), ...held]) {
    assert.ok(!seen.has(spec.seed))
    seen.add(spec.seed)
    assert.equal(runWorkshop(spec, buildingTeacher).success, !shortSupply.has(spec.seed), String(spec.seed))
  }
  assert.equal(repairedCases().length, 2)
  for (const { spec } of repairedCases()) {
    assert.equal(runWorkshop(spec, buildingTeacher).success, true)
  }
})

const net = (): Ranker => ({
  features: [...generalFeatures], scale: 2,
  layers: [{ weights: [generalFeatures.map(k => Number(k === 'target'))], bias: [0] },
    { weights: [[2]], bias: [-1] }, { weights: [[3]], bias: [1] }],
})
const base = () => workshopCheckpoint(newOnlineCheckpoint(17))
const context = (): DecisionContext => ({
  objective: { item: 'wheat', quantity: 3 }, segment: 2, phase: 'project',
  before: { inventory: {}, stocked: 0, health: 20, hunger: 18 },
  chestVisible: true, tableVisible: true, nearbyHostiles: 0,
  candidates: ['wheat', 'carrot'].map(produces => ({
    id: 'harvest_' + produces, produces, triedRecently: false, failedRecently: false,
  })),
})

test('v4 adds a calibrated score on orders, preserves neutral choices and freezes the offline head', () => {
  const v3 = base()
  const v4 = generalistCheckpoint(v3, net())
  const learner = createOnlineLearner(v4)
  const old = createOnlineLearner(v3)
  const c = context()
  assert.equal(rank(net(), generalFeatures.map(() => 0)), 2)
  assert.equal(learner.choose(c), 'harvest_wheat')
  for (const [i, a] of c.candidates.entries()) {
    const e = learner.explain(c, a)
    assert.equal(e.general, i ? 2 : 8)
    assert.equal(learner.score(c, a), e.total)
    assert.equal(e.total, old.score(c, a) + e.general!)
    const free = { ...c, objective: { item: 'free_play', quantity: 1 } }
    assert.equal(learner.score(free, a), old.score(free, a))
  }
  learner.observe({ ...c, outcome: 'succeeded', selected: 'harvest_wheat',
    after: { ...c.before, inventory: { wheat: 1 } } })
  const after = learner.snapshot()
  assert.deepEqual(after.ranker, v4.ranker)
  assert.equal(after.updates, v3.updates + 1)
  assert.equal(parameterLedger(v4, after).length, 1704 + generalFeatures.length + 5)
  assert.equal(v3.ranker, undefined)
})

test('ranker shape, names, scale and version are validated before inference', () => {
  for (const mutate of [
    (r: Ranker) => { r.layers[0].weights[0][0] = Infinity },
    (r: Ranker) => { r.layers[0].weights[0].pop() },
    (r: Ranker) => { r.features.reverse() },
    (r: Ranker) => { r.scale = 0 },
    (r: Ranker) => { r.layers.pop() },
  ]) {
    const r = net()
    mutate(r)
    assert.equal(validRanker(r), false)
    assert.throws(() => generalistCheckpoint(base(), r))
  }
  assert.throws(() => createOnlineLearner({ ...base(), ranker: net() }))
  assert.throws(() => createOnlineLearner({ ...base(), version: 'minecraft-online-v4' }))
  assert.throws(() => generalistCheckpoint(newOnlineCheckpoint(), net()))
})

const book: Rule[] = [
  { id: 'paper', product: 'paper', count: 3, inputs: Array(3).fill(['sugar_cane']), smelt: false },
  { id: 'book', product: 'book', count: 1, inputs: [['paper'], ['paper'], ['paper'], ['leather']], smelt: false },
  { id: 'sugar', product: 'sugar', count: 1, inputs: [['sugar_cane']], smelt: false },
]
test('replay enforces quantities and training split, hides references and feasibility labels at inference', () => {
  const t = { id: 'TRAIN1', goal: 'book', inventory: { sugar_cane: 3, leather: 1 },
    impossible: false, path: ['paper', 'book'] }
  const original = structuredClone(t)
  assert.equal(labels(t, book)?.length, 2)
  assert.throws(() => labels({ ...t, id: 'VAL1' }, book))
  assert.equal(labels({ ...t, inventory: { sugar_cane: 2, leather: 1 } }, book), undefined)
  const result = solve(t, book)
  assert.ok(result.correct)
  assert.deepEqual(result.path, ['craft_paper', 'craft_book'])
  assert.deepEqual(solve({ ...t, path: [], impossible: true }, book).path, result.path)
  assert.deepEqual(original, t)
  assert.equal(inventoryMenu('paper', { sugar_cane: 2 }, book).actions.has('craft_paper'), false)
  assert.ok(solve({ ...t, inventory: {}, impossible: true }, book).correct)
})

test('production projects require observed resources and storage and preserve cane bases', () => {
  const view = { chestVisible: true, tableVisible: true, sources: [], inventory: {}, stocked: () => 0 }
  const select = (fields: Record<string, number>, overrides: Partial<Parameters<ReturnType<typeof createProjects>['select']>[0]> = {}) =>
    createProjects(() => {}).select({ ...view, fieldSupply: fields, ...overrides })
  assert.equal(select({ wheat: 2 }), undefined)
  assert.deepEqual(select({ wheat: 3 }), { item: 'bread', quantity: 1 })
  assert.equal(select({ wheat: 3 }, { tableVisible: false }), undefined)
  assert.equal(select({ wheat: 3 }, { chestVisible: false }), undefined)
  assert.equal(select({ wheat: 3 }, { chestVisible: false, sources: ['birch_log', 'birch_log'] })?.item, 'bread')
  assert.equal(select({ carrot: 1 })?.item, 'carrot')
  assert.equal(select({}, { inventory: { cobblestone: 6 } })?.item, 'cobblestone_stairs')
  assert.equal(harvestable('sugar_cane', 1, 'sand', 'air'), false)
  assert.equal(harvestable('sugar_cane', 0, 'sugar_cane', 'sugar_cane'), false)
  assert.equal(harvestable('sugar_cane', 0, 'sugar_cane', 'air'), true)
  assert.equal(harvestable('sand'), false)
  assert.equal(harvestable('chest'), false)
  assert.equal(harvestable('potatoes', 6), false)
  assert.equal(harvestable('potatoes', 7), true)
})

test('site and goal cue matching uses prior evidence only, enforces capacity, ignores non-travel skills', () => {
  const memory = createRouteMemory(undefined, 'full', 2)
  const cue = { item: 'paper', site: 'lake' }
  const ids = ['explore_east', 'explore_north']
  const visit = { ...cue, choice: ids[1], found: true }
  memory.observe(visit)
  visit.found = false
  assert.equal(memory.choose(cue, ids), ids[1])
  assert.equal(memory.choose({ ...cue, item: 'hay_block' }, ids), ids[0])
  assert.equal(memory.choose({ ...cue, site: 'other' }, ids), ids[0])
  assert.equal(memory.choose(cue, ['craft_book', ...ids]), undefined)
  assert.equal(memory.rows(cue, ids)[0].length, routeFeatures.length)
  const snap = memory.snapshot()
  snap.length = 0
  assert.equal(memory.snapshot().length, 1)
  memory.observe({ ...visit, site: 'other' })
  memory.observe({ ...visit, site: 'third' })
  assert.equal(memory.snapshot().length, 2)
  assert.equal(memory.choose(cue, ids), ids[0])
  assert.throws(() => createRouteMemory(net()))
  assert.throws(() => createRouteMemory(undefined, 'full', 65))
})

test('resource allocation reserves mixed alternatives and surplus, bounds cycles and never mutates stock', () => {
  const rules: Rule[] = [
    { id: 'planks', product: 'oak_planks', count: 4, inputs: [['oak_log']], smelt: false },
    { id: 'table', product: 'crafting_table', count: 1, inputs: Array(4).fill(['birch_planks', 'oak_planks']), smelt: false },
    { id: 'loop', product: 'seed', count: 1, inputs: [['seed']], smelt: false },
  ]
  const inventory = { birch_planks: 2, oak_log: 1 }
  const costs = new Map([['crafting_table', 1], ['oak_log', 0], ['oak_planks', 1], ['birch_planks', 0], ['seed', 1]])
  const plan = reserveRecipe('crafting_table', inventory, rules, costs)!
  assert.equal(plan.needed.get('oak_planks')?.missing, 2)
  assert.equal(plan.available.oak_planks, 2)
  assert.deepEqual(inventory, { birch_planks: 2, oak_log: 1 })
  assert.equal(reserveRecipe('seed', inventory, rules, costs), undefined)
  assert.equal(reserveRecipe('crafting_table', inventory, rules, costs, 1), undefined)
  const t = { id: 'check', goal: 'crafting_table', inventory, impossible: false }
  assert.equal(proveShortage(t, rules), false)
  assert.ok(proveShortage({ ...t, inventory: { birch_planks: 3 } }, rules))
  assert.ok(solve(t, rules, undefined, true).made)
})

test('controller self-selects tasks with finite resources, stops in an empty world and needs no wood for dyes', () => {
  const run = (kind: string) => session(scenes.find(s => s.kind === kind)!, 812)
  assert.equal(run('empty').tasks.length, 0)
  assert.equal(run('leftovers').tasks.length, 1)
  const dyes = run('meadow')
  assert.equal(dyes.tasks.length, 6)
  assert.ok(dyes.tasks.every(t => t.item.endsWith('_dye') && t.win))
  assert.equal(new Set(dyes.tasks.map(x => x.item)).size, 6)
})

test('production gameplay checks growth again before digging and verifies actual drops and crafting', async () => {
  const registry = minecraftData('1.21.11')
  const position = new Vec3(1, 80, 1)
  const state = { age: 7, name: 'carrots', digs: 0, carrots: 0, poppy: 1, dye: 0 }
  const crop = () => ({ name: state.name, position, getProperties: () => ({ age: state.age }) })
  const item = registry.itemsByName.red_dye.id
  const blockId = registry.blocksByName.carrots.id
  const bot = Object.assign(new EventEmitter(), {
    registry, health: 20, food: 20, entities: {}, game: { dimension: 'overworld' },
    entity: { position: new Vec3(0.5, 80, 0.5), eyeHeight: 1.62 },
    world: { raycast: () => null }, blockAt: (p: Vec3) => p.equals(position) ? crop() : null,
    findBlock: () => null,
    findBlocks: ({ matching, useExtraInfo }: { matching: unknown; useExtraInfo: (block: unknown) => boolean }) =>
      Array.isArray(matching) && matching.includes(blockId) && useExtraInfo(crop()) ? [position] : [],
    inventory: { items: () => Object.entries({ carrot: state.carrots, poppy: state.poppy, red_dye: state.dye })
      .filter(([, n]) => n).map(([name, count]) => ({ name, count })) },
    recipesFor: (id: number) => id === item && state.poppy ? [{ delta: [{ id: registry.itemsByName.poppy.id, count: -1 }] }] : [],
    canDigBlock: () => true,
    async dig() { state.digs++; state.carrots++; state.age = 0 },
    async craft() { state.poppy--; state.dye++ },
  })
  const events: FieldEvent[] = []
  const game = createGameplay(bot as unknown as Bot, { production: true, report: e => events.push(e) })
  const observe = (item: string) => game.observe({ item, quantity: 1 })
  assert.equal(game.observe().fieldSupply.carrot, 1)
  assert.equal(game.observe().actions.some(a => a.id.startsWith('harvest_')), false)
  assert.equal(observe('stick').actions.some(a => a.id.startsWith('harvest_')), false)
  const action = observe('carrot').actions.find(a => a.id === 'harvest_carrot')!
  assert.ok(action.withinReach)
  state.age = 5
  assert.equal(game.observe().fieldSupply.carrot, undefined)
  await assert.rejects(action.run(new AbortController().signal), /changed/)
  assert.equal(state.digs, 0)
  state.age = 7
  await assert.rejects(action.run(AbortSignal.abort()), /abort/i)
  assert.equal(state.digs, 0)
  assert.equal(await action.run(new AbortController().signal), 'Collected carrot')
  assert.equal(state.digs, 1)
  assert.equal(events[0].skill, 'pickup')
  assert.equal(game.trainingObservation().inventory.carrot, 1)
  assert.equal(bot.listenerCount('playerCollect'), 0)
  const craft = observe('red_dye').actions.find(a => a.id === 'craft_red_dye')!
  assert.equal(await craft.run(new AbortController().signal), 'Crafted 1 red_dye')
  assert.equal(events[1].skill, 'craft')
  assert.equal(observe('red_dye').actions.some(a => a.id === 'craft_red_dye'), false)
  assert.deepEqual(game.trainingObservation().inventory, { carrot: 1, red_dye: 1 })
})

test('a search move reveals an exhausted source only after the specified delay', () => {
  const seeds = new Set<number>()
  assert.throws(() => searchCases('validation', true))
  const train = searchCases('train')
  const transfer = searchCases('test', true)
  assert.ok(transfer.every(r => !train.some(t => t.task === r.task)))
  for (const { spec } of [...train, ...searchCases('validation'), ...searchCases('test'), ...transfer]) {
    assert.equal(seeds.has(spec.seed), false)
    seeds.add(spec.seed)
    let moves = 0
    const r = runWorkshop(spec, searchTeacher, row => {
      if (row.selected.startsWith('explore_')) {
        moves++
        assert.ok(!row.candidates.some(x => x.produces === spec.reveal!.item))
      }
    })
    assert.equal(r.success, true, String(spec.seed))
    assert.equal(moves, spec.reveal!.afterMoves)
  }
  const spec = train[0].spec
  assert.throws(() => runWorkshop({ ...spec, reveal: { ...spec.reveal!, count: -1 } }, searchTeacher))
  assert.equal(runWorkshop(spec, buildingTeacher).success, false)
})

test('optional production search tries new headings and stops at six moves until a real gain', () => {
  const controller = createSearchControl()
  const moves = ['north', 'east', 'south', 'west'].map(side => ({
    id: 'explore_' + side, triedRecently: false, failedRecently: false,
  }))
  const c = context()
  c.candidates = moves
  for (let i = 0; i < 6; i++) {
    const available = controller.filter(c, moves)
    assert.equal(available.length, 4 - i % 4)
    controller.observe({ ...c, selected: available[0].id, outcome: 'succeeded', after: c.before })
  }
  assert.deepEqual(controller.filter(c, moves), [])
  const other = { ...c, objective: { item: 'sweet_berries', quantity: 1 } }
  assert.deepEqual(controller.filter(other, moves), moves)
  c.candidates = [...moves, ...context().candidates]
  const allowed = () => controller.filter(c, c.candidates).map(x => x.id)
  assert.deepEqual(allowed(), ['harvest_wheat'])
  controller.observe({ ...c, selected: 'harvest_wheat', outcome: 'failed', after: c.before })
  assert.deepEqual(allowed(), ['harvest_wheat'])
  controller.observe({ ...c, selected: 'harvest_wheat', outcome: 'succeeded',
    after: { ...c.before, inventory: { wheat: 1 } } })
  assert.equal(allowed().length, 6)
})

test('offline replay uses a fixed case and leaves its model untouched', () => {
  const spec = scenario('book', 'search-3', 0)
  assert.equal(spec.seed, 95302)
  assert.throws(() => scenario('invalid', 'setup', 0))
  assert.throws(() => scenario('book', 'setup', 100))
  const model = base()
  const before = structuredClone(model)
  const { steps, result } = traceOrder(model, { ...spec, limit: 4 })
  assert.equal(steps.length, result.steps)
  assert.equal(steps[0].action, 'inspect_supply_chest')
  assert.equal(steps[0].eligible, 1)
  assert.deepEqual(model, before)
})
