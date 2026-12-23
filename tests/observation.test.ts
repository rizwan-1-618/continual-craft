import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Bot } from 'mineflayer'
import { Vec3 } from 'vec3'
import { inspectTrajectory } from '../benchmark/diagnostics.ts'
import { routeContext } from '../benchmark/routes.ts'
import { auditObservation, parameterLedger } from '../benchmark/session-evidence.ts'
import { InteractionGoal, canInteract } from '../src/block-access.ts'
import { newOnlineCheckpoint, saveOnlineCheckpoint } from '../src/online-learner.ts'
import { configurePlayerCollision, shoreRoute } from '../src/shore.ts'

test('bank clearance only enlarges the horizontal box and repeated spawns do not compound it', () => {
  const bot = { physics: { playerHalfWidth: 0.3, gravity: 0.08, jumpSpeed: 0.42 } } as Pick<Bot, 'physics'>
  configurePlayerCollision(bot)
  const revised = Math.fround(0.6) / 2 + 1e-6
  assert.deepEqual(bot.physics, { playerHalfWidth: revised, gravity: 0.08, jumpSpeed: 0.42 })
  configurePlayerCollision(bot)
  assert.equal(bot.physics.playerHalfWidth, revised)
  bot.physics.playerHalfWidth = 0.31
  configurePlayerCollision(bot)
  assert.equal(bot.physics.playerHalfWidth, 0.31)
  bot.physics.playerHalfWidth = NaN
  assert.throws(() => configurePlayerCollision(bot), /collision box/)
})

test('shore search routes around obstructions, prefers a dry bank, and skips failed waypoints', () => {
  const start = { x: 0, z: 0 }
  const water = new Set(['1,0', '2,0', '0,1', '0,2', '0,3'])
  const surface = ({ x, z }: { x: number; z: number }) => {
    if (x === 3 && z === 0 || x === 0 && z === 4) return 'bank'
    if (x === -1 && z === 0) return 'ledge'
    return water.has([x, z].join(',')) ? 'swim' : 'blocked'
  }
  assert.deepEqual(shoreRoute(start, surface, []).path, [1, 2, 3].map(x => ({ x, z: 0 })))
  const alternate = shoreRoute(start, surface, [{ x: 1, z: 0 }])
  assert.equal(alternate.dig, false)
  assert.deepEqual(alternate.path, [1, 2, 3, 4].map(z => ({ x: 0, z })))
  assert.deepEqual(shoreRoute(start, () => 'blocked', []), { land: false, dig: false, path: [] })
  assert.equal(shoreRoute(start, () => 'swim', [], 3).land, false)
  assert.equal(shoreRoute(start, surface, [], 1).dig, true)
})

test('center goal validates actual eyes at arrival, future cells at their centers, and rejects occlusion', () => {
  const target = new Vec3(4, 81, 0)
  let hit = target
  const bot = { entity: { position: new Vec3(0, 80, 0.5), eyeHeight: 1.62 },
    world: { raycast: () => ({ position: hit }) } } as unknown as Bot
  const goal = new InteractionGoal(bot, target)
  const current = { x: 0, y: 80, z: 0 }
  assert.ok(canInteract(bot, target, new Vec3(0.5, 80, 0.5)))
  assert.equal(goal.isEnd(current), false)
  assert.equal(goal.isEnd({ ...current, x: 1 }), true)
  hit = new Vec3(3, 81, 0)
  assert.equal(goal.isEnd({ ...current, x: 1 }), false)
  hit = target
  bot.entity.position = new Vec3(0.4, 80, 0.5)
  assert.equal(goal.isEnd(current), true)
})

test('parameter ledger maps v2 coordinates and keeps indirect effects out of direct scores', () => {
  const start = newOnlineCheckpoint()
  const end = structuredClone(start)
  end.heads[0].w[125] -= 0.2
  end.heads[1].w[134] += 1
  end.policy.w[45] -= 0.25
  end.recurrent[35].w[4] += 0.5
  end.value.w[0] += 0.8
  const rows = parameterLedger(start, end)
  assert.equal(rows.length, 1704)
  const map = new Map(rows.filter(r => r.changed).map(r => [r.parameter, r]))
  assert.equal(map.size, 5)
  assert.equal(map.get('heads[0].w[125]')!.input, 'holding_target x action_gather_log')
  assert.equal(map.get('heads[0].w[125]')!.directDeltaPerUnit, 0.2)
  assert.equal(map.get('heads[1].w[134]')!.directDeltaPerUnit, 0.7)
  assert.equal(map.get('policy.w[45]')!.input, 'explore_east')
  assert.equal(map.get('recurrent[35].w[4]')!.group, 'recurrent_layer_9_unit_4')
  assert.equal(map.get('value.w[0]')!.directDeltaPerUnit, undefined)
})

test('observation audit counts failures, excludes swim events and refuses a discontinuous update stream', () => {
  const root = mkdtempSync(join(tmpdir(), 'cla-observation-'))
  try {
    const initial = newOnlineCheckpoint()
    saveOnlineCheckpoint(join(root, 'open-model.json'), { ...initial, updates: 2 })
    const skill = { event: 'skill', position: { x: 1, y: 63, z: 0 }, result: 'Simulated',
      selected: 'explore_east', after: { inventory: {}, hunger: 18, health: 20 } }
    const events = [
      { ...skill, time: '01', outcome: 'failed', updates: 1 },
      { event: 'swim', time: '02' },
      { event: 'on_land', time: '03', grounded: true, support: 'grass_block' },
      { ...skill, time: '04', outcome: 'succeeded', updates: 2 },
      { event: 'disconnected', time: '05' },
    ]
    const write = () => writeFileSync(join(root, 'activity.jsonl'), events.map(e => JSON.stringify(e)).join('\n'))
    write()
    const { actions, summary } = auditObservation(root, initial)
    assert.equal(summary.succeeded, 1)
    assert.deepEqual(actions.map(a => a.phase), ['before_exit', 'after_exit'])
    assert.ok('updates' in events[3])
    events[3].updates = 3
    write()
    assert.throws(() => auditObservation(root, initial))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a tie stays a tie and a combined score margin equals its six signed contributions', () => {
  const state = newOnlineCheckpoint()
  const context = routeContext('sweet_berries', 20, 20, false)
  const trial = { ...context, selected: context.candidates[0].id, type: 'transition' as const, ms: 100,
    outcome: 'succeeded' as const, after: context.before }
  const tied = inspectTrajectory(state, [trial], true)
  assert.equal(tied.scores.tiedTop, 1)
  assert.equal(tied.margins[0].topTies, 2)
  assert.equal(tied.margins[0].margin, 0)
  assert.equal(tied.margins[0].runnerUp, context.candidates[1].id)
  // Only east has feature 45. Its failure estimate is a penalty.
  state.heads[0].w[45] = 0.25
  state.heads[1].w[45] = 1
  state.policy.w[45] = 0.3
  const change = inspectTrajectory(state, [trial], true)
  assert.equal(change.scores.tiedTop, 0)
  assert.equal(change.margins[0].failure, -0.25)
  assert.equal(change.margins[0].acquisition, 0.7)
  assert.equal(change.margins[0].margin, 0.75)
})
