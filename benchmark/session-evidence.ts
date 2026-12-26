// Read-only reporting for the two private observation artifacts. Never
// import a launcher here. The report must also work with all servers off.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readOnlineCheckpoint, recipeSlots, type OnlineCheckpoint } from '../src/online-learner.ts'
import type { TrainingObservation } from '../src/training-data.ts'
import { commonExperiences } from './diagnostics.ts'
import { hash, json, lines } from './evidence.ts'

type Point = { x: number; y: number; z: number }
type Block = OnlineCheckpoint['policy']

// Readouts retain the v2 ordering. A v3 checkpoint can name the new
// recipe features in previously unused interaction slots.
export function parameterLedger(start: OnlineCheckpoint, end: OnlineCheckpoint) {
  assert.equal(end.version, start.version)
  assert.deepEqual(start.recipeInputs, end.recipeInputs)
  assert.deepEqual(start.features, end.features)
  const directions = ['north', 'east', 'south', 'west'].map(d => 'explore_' + d)
  const kinds = [...start.features.slice(0, 14), ...directions, 'produces_objective_item']
  const conditions = ['help', 'berry_goal', 'wooden_tool_goal', 'log_goal', 'holding_target',
    'enough_held_and_stored', 'stock_unknown', 'table_visible', 'two_or_more_sticks', 'within_reach']
  const cells = Array.from({ length: 36 }, (_, i) => 'layer_' + (1 + Math.floor(i / 4)) + '_unit_' + (1 + i % 4))
  const x = ['bias', ...start.features, ...directions, ...conditions.flatMap(c => kinds.map(k => c + ' x ' + k)),
    ...cells.map(v => 'gated_' + v)]
  start.recipeInputs?.forEach((name, i) => { x[recipeSlots[i]] = name })
  assert.equal(x.length, 274)
  function block(group: string, path: string, a: Block, b: Block, inputs: string[], rankingMultiplier?: number) {
    assert.equal(a.w.length, inputs.length)
    assert.equal(b.w.length, inputs.length)
    return inputs.map((input, i) => {
      const initial = a.w[i], final = b.w[i], delta = final - initial
      return { group, parameter: path + '.w[' + i + ']', input, initial, final, delta, changed: delta !== 0,
        rankingMultiplier, directDeltaPerUnit: rankingMultiplier === undefined ? undefined : rankingMultiplier * delta,
        initialMean: a.mean[i], finalMean: b.mean[i], initialMeanSquare: a.power[i], finalMeanSquare: b.power[i] }
    })
  }
  const records = [
    ...['failure', 'acquisition', 'deposit', 'credit'].flatMap((name, i) =>
      block(name, 'heads[' + i + ']', start.heads[i], end.heads[i], x, [-1, 0.7, 1, 1][i])),
    ...block('preference', 'policy', start.policy, end.policy, x, 1),
    ...block('goal_value', 'value', start.value, end.value, ['bias', 'help', 'berry_goal', 'held_fraction',
      'stocked_fraction', 'stock_known', 'has_log', 'has_planks', 'has_stick', 'has_table']),
    ...cells.flatMap((name, i) => block('recurrent_' + name, 'recurrent[' + i + ']',
      start.recurrent[i], end.recurrent[i], ['bias', 'signal_1', 'signal_2', 'signal_3', 'signal_4',
        'prior_state_1', 'prior_state_2', 'prior_state_3', 'prior_state_4'])),
  ]
  assert.equal(records.length, 1704)
  // v4 keeps its offline head frozen. There are no online optimizer
  // accumulators for these weights, so leave those ledger fields empty.
  assert.deepEqual(start.ranker, end.ranker)
  if (start.ranker) {
    let names = start.ranker.features
    for (const [i, layer] of start.ranker.layers.entries()) {
      for (const [j, weights] of layer.weights.entries()) {
        const row = { w: [...weights, layer.bias[j]], mean: [], power: [] }
        const path = 'ranker.layers[' + i + ']'
        const entries = block('general_' + i, path, row, row, [...names, 'bias'])
        entries.forEach((entry, k) => {
          entry.parameter = path + (k === weights.length ? '.bias[' + j + ']' : '.weights[' + j + '][' + k + ']')
          records.push(entry)
        })
      }
      names = layer.bias.map((_, j) => 'unit_' + j)
    }
  }
  assert.equal(new Set(records.map(row => row.parameter)).size, records.length)
  return records
}

type Event = { time: string; event: string; grounded?: boolean; support?: string }
type Skill = Event & { event: 'skill'; updates: number; position: Point; after: TrainingObservation
  selected: string; result: string; outcome: 'succeeded' | 'failed' }

export function auditObservation(folder: string, initial: OnlineCheckpoint, frozen = false) {
  const checkpoint = join(folder, 'open-model.json')
  const end = readOnlineCheckpoint(checkpoint)
  const events = lines<Event>(join(folder, 'activity.jsonl'))
  const skills = events.filter((e): e is Skill => e.event === 'skill')
  assert.ok(skills.length && events.at(-1)?.event === 'disconnected', 'Use a completed observation session')
  if (frozen) assert.deepEqual(end, initial, 'A frozen observation changed its checkpoint')
  assert.equal(frozen ? 0 : skills.length, end.updates - initial.updates)
  const land = events.find(e => e.event === 'on_land' && e.grounded && e.support && e.support !== 'water')
  const actions = skills.map(({ time, updates, selected, result, outcome, position, after }, i) => {
    assert.equal(updates, initial.updates + (frozen ? 0 : i + 1))
    assert.ok(outcome === 'succeeded' || outcome === 'failed')
    const phase = !land ? 'unpaired' : time < land.time ? 'before_exit' : 'after_exit'
    return { timeUTC: time, phase, updates, action: selected, outcome, result, x: position.x, y: position.y,
      z: position.z, health: after.health, hunger: after.hunger, inventory: JSON.stringify(after.inventory) }
  })
  const parameters = parameterLedger(initial, end)
  const summary = { actions: actions.length, succeeded: actions.filter(a => a.outcome === 'succeeded').length,
    deaths: events.filter(e => e.event === 'death').length, firstLanding: land?.time, updates: end.updates,
    changed: parameters.filter(r => r.changed).length, l2: Math.hypot(...parameters.map(p => p.delta)),
    retained: commonExperiences(initial, end), sha256: hash(checkpoint) }
  return { actions, parameters, summary }
}

type ReachCase = { name: string; precise: boolean; target: number[]; sealed?: boolean; terrain: string[] }
type ReachResult = Pick<ReachCase, 'name' | 'precise' | 'target'> & { index: number; start: Point; finish: Point
  opened: boolean; result: string; elapsedMs: number; corrections: number; remaining: number }

export function auditReach(folder: string) {
  const { schedule, budgetMs } = json<{ schedule: ReachCase[]; budgetMs: number }>(join(folder, 'plan.json'))
  const results = lines<ReachResult>(join(folder, 'results.jsonl'))
  const server = readFileSync(join(folder, 'server.log'), 'utf8')
  assert.equal(schedule.length, 24)
  assert.equal(budgetMs, 10_000)
  assert.equal(results.length, schedule.length)
  assert.equal(server.match(/Test passed\. Count: 1\s*$/gm)?.length, 2 * schedule.length)
  assert.equal(new Set(schedule.map(c => c.name)).size, 12)
  assert.equal(schedule.filter(c => c.sealed).length, 2)
  return results.map((r, i) => {
    const { name, precise, target, sealed, terrain } = schedule[i]
    assert.deepEqual(schedule[i ^ 1], { ...schedule[i], precise: !precise })
    assert.equal(precise, Boolean((Math.floor(i / 2) + i) % 2))
    assert.ok(Array.isArray(terrain) && terrain.every(s => typeof s === 'string'))
    assert.deepEqual([r.index, r.name, r.precise, r.target, r.start, r.remaining],
      [i, name, precise, target, { x: 0.5, y: 80, z: 0.5 }, 1])
    assert.ok(server.includes('ReachTest' + (i + 1) + ' joined the game'))
    assert.ok(Number.isSafeInteger(r.elapsedMs) && r.elapsedMs > 0)
    assert.equal(r.opened, r.result === 'Verified 1 oak_log in the supply chest' && r.elapsedMs <= budgetMs)
    return { trial: i + 1, layout: name, variant: precise ? 'center' : 'face', expectedOpen: !sealed,
      targetX: target[0], targetY: target[1], targetZ: target[2], opened: r.opened,
      matchedExpectation: r.opened === !sealed, result: r.result, elapsedMs: r.elapsedMs, remaining: r.remaining,
      serverCorrections: r.corrections, endX: r.finish.x, endY: r.finish.y, endZ: r.finish.z }
  })
}
