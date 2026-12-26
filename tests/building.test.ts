import assert from 'node:assert/strict'
import test from 'node:test'
import minecraftData from 'minecraft-data'
import { parameterLedger } from '../benchmark/session-evidence.ts'
import { createOnlineLearner, newOnlineCheckpoint, recipeSlots, workshopCheckpoint } from '../src/online-learner.ts'
import { buildingRecipes, recipeFeatureNames, recipeFeatures, recipePlan } from '../src/recipes.ts'
import type { DecisionContext } from '../src/training-data.ts'
import { buildingCases, buildingTeacher, demonstrations, negativeControls } from '../training/building.ts'
import { measure } from '../training/building-experiment.ts'
import { runWorkshop } from '../training/workshop.ts'

const context = (): DecisionContext => ({
  segment: 1, phase: 'project', objective: { item: 'barrel', quantity: 1 },
  before: { inventory: { oak_planks: 9 }, health: 20, hunger: 19, stocked: 0 },
  tableVisible: true, chestVisible: true, nearbyHostiles: 0,
  candidates: ['chest', 'oak_slab', 'oak_boat'].map(produces => ({
    id: 'craft_' + produces, produces, usesCraftingTable: true, distance: 3,
    withinReach: true, triedRecently: false, failedRecently: false,
  })),
})

test('building recipes match each 1.21.11 ingredient multiset and recipe yield', () => {
  const data = minecraftData('1.21.11')
  for (const wood of ['oak', 'spruce', 'birch', 'jungle', 'pale_oak', 'dark_oak', 'acacia', 'cherry', 'mangrove']) {
    for (const r of buildingRecipes(wood)) {
      const expected = Object.entries(r.inputs).flatMap(([k, n]) => Array(n).fill(data.itemsByName[k].id)).sort()
      const recipes = data.recipes[data.itemsByName[r.product].id]
      assert.ok(recipes.some(recipe => {
        const item = recipe.result
        if (!item || typeof item !== 'object' || !('id' in item) || (item.count ?? 1) !== r.count ||
            !('inShape' in recipe)) return false
        const table = recipe.inShape.length > 2 || recipe.inShape.some(row => row.length > 2)
        const actual = recipe.inShape.flat().filter(x => x != null).sort()
        return table === r.table && JSON.stringify(actual) === JSON.stringify(expected)
      }), r.product + ' using ' + wood)
    }
  }
})

test('materials include batch leftovers, shared planks, storage setup and observed stock only', () => {
  const c = context()
  let plan = recipePlan(c)
  assert.equal(plan.needed.get('oak_slab')?.missing, 2)
  assert.ok(!plan.needed.has('oak_planks'))
  assert.deepEqual(c.candidates.map(x => recipeFeatures(c, x, plan)[0]), [0, 1, 0])
  c.before.inventory = { oak_planks: 2, oak_slab: 1, barrel: 1 }
  c.objective.quantity = 5
  c.before.stocked = 2
  c.tableVisible = false
  plan = recipePlan(c)
  assert.equal(plan.needed.get('barrel')?.missing, 2)
  assert.equal(plan.needed.get('oak_slab')?.missing, 3)
  assert.equal(plan.needed.get('oak_planks')?.missing, 17) // 12 + 3 + 4 - 2
  assert.equal(plan.needed.get('oak_log')?.missing, 5)
  c.chestVisible = false
  c.before.stocked = null
  assert.equal(recipePlan(c).goal, 'chest')
  c.phase = 'help'
  assert.equal(recipePlan(c).goal, 'barrel')
  c.before.inventory.barrel = 5
  assert.equal(recipePlan(c).needed.size, 0)
})

test('only v3 uses the new inputs, keeps 1704 parameters and refuses invalid migrations', () => {
  const base = newOnlineCheckpoint()
  const v3 = workshopCheckpoint(base)
  const c = context()
  const legacy = createOnlineLearner(base)
  const current = createOnlineLearner(v3)
  const ledger = parameterLedger(v3, v3)
  assert.equal(ledger.length, 1704)
  assert.deepEqual(ledger.filter(x => x.group === 'preference' && recipeFeatureNames.includes(x.input))
    .map(x => x.input), recipeFeatureNames)
  const row = { ...c, selected: 'craft_oak_slab', outcome: 'succeeded' as const,
    after: { ...c.before, inventory: { oak_planks: 6, oak_slab: 6 } } }
  for (const policy of [legacy, current]) policy.observe(row, 'demonstration')
  const scores = (learner: typeof legacy) => c.candidates.map(x => learner.score(c, x))
  assert.equal(new Set(scores(legacy)).size, 1)
  for (const candidates of [c.candidates, c.candidates.toReversed()]) {
    assert.equal(current.choose({ ...c, segment: 2, candidates }), row.selected)
  }
  assert.equal(base.version, 'minecraft-online-v2')
  assert.equal(base.updates, 0)
  assert.throws(() => workshopCheckpoint(v3), /v2/)
  assert.throws(() => createOnlineLearner({ ...v3, replayRng: -1 }), /Invalid/)
  assert.throws(() => createOnlineLearner({ ...v3, recipeInputs: ['unknown'] }), /Invalid/)
  assert.throws(() => createOnlineLearner({ ...base, replayRng: 1 }), /Invalid/)
  base.policy.w[recipeSlots[0]] = 1
  assert.throws(() => workshopCheckpoint(base), /occupied/)
})

test('rehearsal leaves admission fixed, continuation survives a round-trip and evaluation is frozen', () => {
  const initial = workshopCheckpoint(newOnlineCheckpoint())
  const a = createOnlineLearner(initial)
  const b = createOnlineLearner(initial, { replay: false })
  let reload = createOnlineLearner(initial)
  const episodes = demonstrations(buildingCases('train', 'sticks').slice(0, 12))
  for (const rows of episodes) {
    reload = createOnlineLearner(JSON.parse(JSON.stringify(reload.snapshot())))
    for (const policy of [a, b, reload]) {
      policy.resetContext()
      for (const row of rows) policy.observe(row, 'demonstration')
    }
  }
  const trained = a.snapshot(), control = b.snapshot()
  assert.deepEqual(trained, reload.snapshot())
  assert.ok(trained.updates > 64)
  assert.equal(trained.memory.length, 64)
  assert.equal(trained.rng, control.rng)
  assert.notEqual(trained.replayRng, control.replayRng)
  assert.deepEqual(trained.memory.map(e => e.x.slice(0, -36)), control.memory.map(e => e.x.slice(0, -36)))
  assert.notDeepEqual(trained.heads, control.heads)
  const before = structuredClone(trained)
  measure(buildingCases('validation', 'slabs').slice(0, 2), trained)
  assert.deepEqual(trained, before)
})

test('held-out goals never teach and a missing receipt or permanent blockage always fails', () => {
  const train = [...buildingCases('train', 'sticks'), ...buildingCases('train', 'slabs')]
  assert.throws(() => buildingCases('train', 'transfer'), /reserved/)
  const goals = new Set(train.map(x => x.task))
  const transfer = buildingCases('test', 'transfer')
  assert.ok(transfer.every(x => !goals.has(x.task)))
  assert.ok(transfer.every(x => runWorkshop(x.spec, buildingTeacher).success))
  for (const { spec, condition } of negativeControls()) {
    const result = runWorkshop(spec, buildingTeacher)
    assert.equal(result.success, false)
    assert.equal(result.complete, condition === 'lostReceipt')
    assert.equal(result.received, 0)
  }
})
