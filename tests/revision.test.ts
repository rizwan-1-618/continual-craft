import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Bot } from 'mineflayer'
import { Vec3 } from 'vec3'
import { createVerifiedAccess } from '../src/block-access.ts'
import { createGameplay } from '../src/gameplay.ts'
import { createOnlineLearner, newOnlineCheckpoint, openOnlinePolicy, saveOnlineCheckpoint } from '../src/online-learner.ts'
import { maxAttempts } from '../src/order-policy.ts'
import type { DecisionContext, TrainingTransition } from '../src/training-data.ts'
import { curriculum, demonstrate } from '../training/curriculum.ts'
import { interruptions, recoveryTeacher, reserveCases, revisionCases, withProfile } from '../training/revision.ts'
import { runWorkshop } from '../training/workshop.ts'

function decision(): DecisionContext {
  return {
    segment: 1, phase: 'project', objective: { item: 'wooden_axe', quantity: 3 },
    before: { inventory: { wooden_axe: 2 }, health: 20, hunger: 18, stocked: 1 },
    candidates: ['explore_north', 'craft_chest', 'craft_wooden_pickaxe', 'craft_wooden_axe', 'store_wooden_axe']
      .map(id => ({ id, produces: id.startsWith('craft_') ? id.slice(6) : undefined,
        triedRecently: id.startsWith('store_'), failedRecently: id.startsWith('store_') })),
    chestVisible: true, tableVisible: true, nearbyHostiles: 0,
  }
}
const fresh = () => createOnlineLearner(withProfile(newOnlineCheckpoint()), { learn: false })
const failure = (c: DecisionContext, selected: string): TrainingTransition =>
  ({ ...c, selected, outcome: 'failed', after: c.before })

test('recovery retries the offered destination, stops at the cap and resets across segments', () => {
  const c = decision()
  const model = fresh(), original = model.snapshot()
  assert.equal(createOnlineLearner().choose(c), 'explore_north')
  for (let i = 0; i < maxAttempts; i++) {
    assert.equal(model.choose(c), 'store_wooden_axe')
    model.observe(failure(c, 'store_wooden_axe'))
  }
  assert.equal(model.choose(c), undefined)
  assert.equal(model.choose({ ...c, segment: 2 }), 'store_wooden_axe')
  model.observe({ ...failure(c, 'store_wooden_axe'), outcome: 'cancelled' })
  assert.equal(model.choose(c), 'store_wooden_axe')
  assert.deepEqual(model.snapshot(), original)
})

test('a failed recipe keeps the correct product, excludes the spare chest and wrong tool', () => {
  const c = decision()
  c.before.inventory = { oak_planks: 10, stick: 4 }
  c.candidates = c.candidates.filter(x => !x.id.startsWith('store_'))
  const agent = fresh()
  assert.deepEqual(agent.eligible(c).map(x => x.id), ['craft_wooden_axe'])
  c.candidates.at(-1)!.failedRecently = true
  agent.observe(failure(c, 'craft_wooden_axe'))
  assert.equal(agent.choose(c), 'craft_wooden_axe')
  assert.equal(agent.choose({ ...c, objective: { item: 'wooden_pickaxe', quantity: 1 } }), undefined)
  assert.equal(agent.choose({ ...c, objective: { item: 'wooden_pickaxe', quantity: 2 } }), 'craft_wooden_pickaxe')
  assert.equal(agent.choose({ ...c, objective: { item: 'free_play', quantity: 1 } }), 'explore_north')
})

test('reinspect hidden stock and allow construction when there is no chest', () => {
  const c = decision(), model = fresh()
  c.before.stocked = null
  c.candidates.push({ id: 'inspect_supply_chest', triedRecently: false, failedRecently: false })
  assert.equal(model.choose(c), 'inspect_supply_chest')
  c.chestVisible = false
  c.candidates = c.candidates.filter(x => !x.id.startsWith('inspect_') && !x.id.startsWith('store_'))
  assert.equal(model.choose(c), 'craft_chest')
  c.before.stocked = 3
  c.chestVisible = true
  assert.equal(model.choose(c), undefined)
})

test('finite faults recover and permanent obstruction fails without excess production', () => {
  const spec = curriculum('train').find(l => l.task === 'stick' && l.condition === 'retry')!.spec
  for (const n of [1, 2, 20]) {
    const model = fresh()
    const result = runWorkshop({ ...spec, depositFailures: n }, model.choose, model.observe)
    assert.equal(result.success, n < maxAttempts)
    assert.equal(result.failed, Math.min(n, maxAttempts))
    assert.equal(result.steps, 1 + result.failed + result.deposits)
    assert.equal(result.extraCrafts, 0)
    if (n >= maxAttempts) {
      assert.equal(result.stock.stick, 0)
      assert.equal(result.inventory.stick, spec.order.quantity)
    }
  }
})

test('the corrected teacher removes the six exploration labels per forced failure', () => {
  const count = (policy: typeof demonstrate) => {
    let walks = 0
    for (const { spec } of curriculum('train')) {
      const result = runWorkshop(spec, policy, r => { if (r.selected.startsWith('explore_')) walks++ })
      assert.ok(result.success)
    }
    return walks
  }
  assert.equal(count(demonstrate), 288)
  assert.equal(count(recoveryTeacher), 0)
})

test('revised train, selection, fault probes and reserve never share seeds and remain feasible', () => {
  const lessons = [...revisionCases('train'), ...revisionCases('validation'), ...interruptions('test'), ...reserveCases()]
  assert.equal(new Set(lessons.map(l => l.spec.seed)).size, lessons.length)
  for (const { spec } of lessons) assert.ok(runWorkshop(spec, recoveryTeacher).success, String(spec.seed))
})

test('a rejected interaction requires a different real stance on each bounded retry', async () => {
  const target = new Vec3(3, 80, 0)
  const bot = { game: { dimension: 'overworld' }, entity: { position: new Vec3(0.5, 80, 0.5), eyeHeight: 1.62 },
    world: { raycast: () => ({ position: target }) } } as unknown as Bot
  const starts: Vec3[] = []
  const run = createVerifiedAccess(bot, async goal => {
    for (const cell of starts) assert.equal(goal.isEnd(cell), false)
    bot.entity.position = bot.entity.position.offset(1, 0, 0)
  })
  const signal = new AbortController().signal
  for (let i = 0; i < 2; i++) {
    await assert.rejects(run(target, signal, async () => {
      starts.push(bot.entity.position.floored())
      throw new Error('No verified output')
    }), /verified output/)
  }
  assert.equal(await run(target, signal, async () => bot.entity.position.x), 2.5)
  assert.equal(await run(target, signal, async () => bot.entity.position.x), 2.5)
})

test('an occluded arrival and cancelled route never open a container', async () => {
  const target = new Vec3(2, 80, 0)
  const bot = { game: { dimension: 'overworld' }, entity: { position: new Vec3(0, 80, 0), eyeHeight: 1.62 },
    world: { raycast: () => ({ position: new Vec3(1, 80, 0) }) } } as unknown as Bot
  let interactions = 0
  const run = createVerifiedAccess(bot, async () => {})
  const act = async () => ++interactions
  await assert.rejects(run(target, new AbortController().signal, act), /verified position/)
  await assert.rejects(run(target, AbortSignal.abort(), act), /aborted/i)
  assert.equal(interactions, 0)
})

test('the revised gameplay executor checks actual container contents before sending another item', async () => {
  const target = new Vec3(2, 80, 0)
  let stock = 0, deposits = 0, closes = 0
  const block = { name: 'chest', position: target }
  const bot = {
    game: { dimension: 'overworld' }, entity: { position: new Vec3(0.5, 80, 0.5), eyeHeight: 1.62 },
    world: { raycast: () => block }, blockAt: (p: Vec3) => p.equals(target) ? block : null,
    findBlock: () => null, findBlocks: () => [], entities: {},
    registry: { blocksByName: { crafting_table: { id: 1 }, sweet_berry_bush: { id: 2 } }, itemsByName: {} },
    inventory: { items: () => [{ name: 'wooden_axe', type: 5, count: 2 }] },
    openContainer: async () => ({
      containerItems: () => [{ name: 'wooden_axe', count: stock }],
      deposit: async () => { stock++; deposits++ }, close: () => closes++,
    }),
  } as unknown as Bot
  const game = createGameplay(bot, { verifiedAccess: true })
  game.trackStockChest([2, 80, 0])
  const order = { item: 'wooden_axe', quantity: 3 }
  const run = (id: string) => game.observe(order).actions.find(a => a.id === id)!.run(new AbortController().signal)
  await run('inspect_supply_chest')
  await run('store_wooden_axe')
  stock = 3 // helper completed the order while the cached count was still one
  await assert.rejects(run('store_wooden_axe'), /already met/)
  assert.equal(deposits, 1)
  assert.equal(closes, 3)
  assert.equal(game.observe(order).state.stocked, 3)
})

test('only the explicitly revised file enables verified access and evaluation remains frozen', t => {
  const dir = mkdtempSync(join(tmpdir(), 'order-revision-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const original = newOnlineCheckpoint()
  for (const state of [original, withProfile(original)]) {
    const path = join(dir, 'weights.json')
    saveOnlineCheckpoint(path, state)
    const before = readFileSync(path)
    const agent = openOnlinePolicy({ path, split: 'evaluation' })
    assert.equal(agent.verifiedAccess, !!state.orderProfile)
    const c = decision()
    const action = agent.choose(c)!
    assert.equal(action, state.orderProfile ? 'store_wooden_axe' : 'explore_north')
    agent.observe(failure(c, action))
    assert.deepEqual(readFileSync(path), before)
  }
})
