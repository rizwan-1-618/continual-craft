import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exclusion, gapMs } from '../benchmark/attribution-ledger.ts'
import { armNames, arms, plan, swapWeights } from '../benchmark/attribution-plan.ts'
import { createOnlineLearner, newOnlineCheckpoint, openOnlinePolicy, saveOnlineCheckpoint } from '../src/online-learner.ts'
import { orderProfile } from '../src/order-policy.ts'
import type { DecisionContext } from '../src/training-data.ts'

function context(): DecisionContext {
  return { phase: 'project', segment: 1, objective: { item: 'wooden_axe', quantity: 3 },
    before: { inventory: { wooden_axe: 1 }, health: 20, hunger: 20, stocked: 2 },
    chestVisible: true, tableVisible: true, nearbyHostiles: 0,
    candidates: ['explore_east', 'craft_wooden_pickaxe', 'store_wooden_axe'].map(id => ({
      id, failedRecently: id.startsWith('store_'), triedRecently: id.startsWith('store_'),
    })) }
}

test('factorial schedule pairs each of seven controls on each independent fixture', () => {
  assert.equal(plan.length, 42)
  assert.equal(new Set(plan.map(x => x.fixtureHash)).size, 6)
  for (const seed of new Set(plan.map(x => x.trial.seed))) {
    const cases = plan.filter(x => x.trial.seed === seed)
    assert.deepEqual(cases.map(x => x.arm).sort(), [...armNames].sort())
    assert.equal(new Set(cases.map(x => x.fixtureHash)).size, 1)
    const c = cases[0].course
    const sites = [c.chest, c.requester, c.table, c.alternate, ...c.berryPatch, ...c.alternateBerryPatch]
    assert.equal(new Set(sites.map(s => s.join())).size, sites.length)
    for (const [x, , z] of sites) {
      assert.ok(Math.max(Math.abs(x), Math.abs(z)) < 19)
      assert.ok(!([-5, -3, 5].includes(z) && [3, 5, 7, 9].includes(-x * c.direction)))
    }
  }
})

test('weight swap preserves the original optimizer, update count, memory and configuration', () => {
  const a = newOnlineCheckpoint(5), b = newOnlineCheckpoint(6)
  a.updates = 1
  a.memory.push({ x: a.policy.w.slice(), target: [0, 1, 0, 1] })
  b.orderProfile = orderProfile
  b.recurrent[0].w[0] = 0.4
  b.policy.w[0] = 4
  b.policy.power[0] = 7
  b.heads[0].w[0] = 3
  b.value.w[0] = 2
  const swapped = swapWeights(a, b)
  assert.deepEqual(swapped.memory, a.memory)
  assert.equal(swapped.policy.power[0], 0)
  assert.equal(swapped.policy.w[0], 4)
  assert.equal(swapped.value.w[0], 2)
  assert.equal(swapped.heads[0].w[0], 3)
  assert.equal(swapped.recurrent[0].w[0], 0.4)
  assert.deepEqual(swapWeights(swapped, a), a)
  assert.equal(a.policy.w[0], 0)
})

test('retry alone retains legacy choices outside failures and stops on the third failed interaction', () => {
  const c = context()
  const retry = createOnlineLearner(undefined, { learn: false, rules: 'retry' })
  const full = createOnlineLearner(undefined, { learn: false, rules: 'full' })
  const legacy = createOnlineLearner(undefined, { learn: false, rules: 'legacy' })
  c.candidates[2].failedRecently = false
  assert.deepEqual(retry.eligible(c), legacy.eligible(c))
  assert.equal(full.choose(c), 'store_wooden_axe')
  c.candidates[2].failedRecently = true
  assert.equal(legacy.choose(c), 'explore_east')
  for (let i = 0; i < 3; i++) {
    assert.equal(retry.choose(c), 'store_wooden_axe')
    retry.observe({ ...c, selected: 'store_wooden_axe', outcome: 'failed', after: c.before })
  }
  assert.equal(retry.choose(c), undefined)
  assert.equal(retry.choose({ ...c, segment: 2 }), 'store_wooden_axe')
  c.before.inventory = {}
  c.candidates[2].id = 'craft_wooden_axe'
  assert.equal(retry.choose(c), 'craft_wooden_axe')
  c.before.stocked = null
  c.candidates[2].id = 'inspect_supply_chest'
  assert.equal(retry.choose(c), 'inspect_supply_chest')
})

test('only frozen runs can override navigation and rules independently', t => {
  const folder = mkdtempSync(join(tmpdir(), 'attribution-test-'))
  t.after(() => rmSync(folder, { force: true, recursive: true }))
  const path = join(folder, 'frozen.json')
  saveOnlineCheckpoint(path, newOnlineCheckpoint())
  const bytes = readFileSync(path)
  for (const controls of Object.values(arms)) {
    const policy = openOnlinePolicy({ split: 'evaluation', path, controls })
    assert.equal(policy.verifiedAccess, controls.verifiedAccess)
    assert.equal(policy.recheckStock, true)
    assert.equal(policy.choose(context()), controls.rules === 'legacy' ? 'explore_east' : 'store_wooden_axe')
    assert.throws(() => openOnlinePolicy({ split: 'development', path, controls }), /evaluation/)
  }
  assert.deepEqual(readFileSync(path), bytes)
  assert.equal(openOnlinePolicy({ split: 'evaluation', path }).recheckStock, false)
})

test('normal deadlines and early agent stops cannot be replaced as host stalls', () => {
  const prior = [{ type: 'trial_started', ms: 0 }, { type: 'server_sample', ms: 41_000 }]
  const gap = gapMs([...prior, { type: 'trial_error', ms: 354_000 }])
  assert.equal(gap, 313_000)
  assert.equal(exclusion('deadline', gap), 'observation_gap')
  assert.equal(exclusion('deadline', gapMs([...prior, { type: 'trial_error', ms: 150_000 }])), '')
  assert.equal(exclusion('deadline', 149_999), '')
  assert.equal(exclusion('agent_stopped', gap), '')
  assert.equal(exclusion('joint_success', gap), '')
  assert.equal(exclusion('error', 0), 'error')
})
