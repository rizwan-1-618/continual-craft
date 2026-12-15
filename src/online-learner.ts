import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { trainingFeatureNames, trainingFeatures } from './training-features.ts'
import { failedOrderRetry, orderCandidates, orderProfile } from './order-policy.ts'
import { seededRandom } from './recovery-network.ts'
import type { DecisionContext, TrainingCandidate, TrainingObservation, TrainingTransition } from './training-data.ts'
import type { BenchmarkBotConfig, EvaluationControls } from './benchmark-protocol.ts'

export const defaultOnlineCheckpoint = '.learning/online-model.json'
const layers = 9
const width = 4
const memorySize = 64
const directions = ['explore_north', 'explore_east', 'explore_south', 'explore_west']
const actionCount = trainingFeatureNames.filter(name => name.startsWith('action_')).length
const baseSize = trainingFeatureNames.length + directions.length
const kindsCount = actionCount + directions.length + 1
const inputSize = 1 + baseSize + 10 * kindsCount + layers * width
const valueSize = 10
const zeros = (size: number) => Array<number>(size).fill(0)
const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i], 0)
const bound = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
const random = seededRandom(731)
const projection = Array.from({ length: width }, () => Array.from({ length: baseSize }, () => (random() - 0.5) / 2))
const gates = Array.from({ length: layers * width }, () => Array.from({ length: kindsCount }, () => random() * 2 - 1))

// Running gradient moments damp updates whose signs keep alternating.
function parameters(size: number) {
  return { w: zeros(size), mean: zeros(size), power: zeros(size) }
}
type Parameters = ReturnType<typeof parameters>
type Experience = { x: number[]; target: number[]; preference?: number[] }
export type OnlineCheckpoint = {
  version: 'minecraft-online-v2'
  orderProfile?: typeof orderProfile
  features: string[]
  updates: number
  heads: Parameters[]
  recurrent: Parameters[]
  value: Parameters
  policy: Parameters
  memory: Experience[]
  rng: number
}

export function newOnlineCheckpoint(seed = 42): OnlineCheckpoint {
  const recurrent = Array.from({ length: layers * width }, (_, index) => {
    const cell = parameters(1 + 2 * width)
    cell.w[1 + index % width] = 1
    cell.w[1 + width + index % width] = 0.25
    return cell
  })
  return { version: 'minecraft-online-v2', updates: 0, features: [...trainingFeatureNames],
    heads: Array.from({ length: 4 }, () => parameters(inputSize)), recurrent, value: parameters(valueSize),
    policy: parameters(inputSize), memory: [], rng: seed >>> 0 }
}

function validate(value: OnlineCheckpoint) {
  const vector = (v: unknown, n: number) => Array.isArray(v) && v.length === n &&
    v.every(number => Number.isFinite(number) && Math.abs(number) <= 1e6)
  const valid = (p: Parameters, n: number) => p && vector(p.w, n) && vector(p.mean, n) &&
    vector(p.power, n) && p.power.every(v => v >= 0)
  if (!value || (value.orderProfile !== undefined && value.orderProfile !== orderProfile) ||
      value.version !== 'minecraft-online-v2' || !Number.isSafeInteger(value.updates) || value.updates < 0 ||
      JSON.stringify(value.features) !== JSON.stringify(trainingFeatureNames) ||
      !Number.isInteger(value.rng) || value.rng < 0 || value.rng > 0xffffffff ||
      !Array.isArray(value.heads) || value.heads.length !== 4 || !value.heads.every(p => valid(p, inputSize)) ||
      !Array.isArray(value.recurrent) || value.recurrent.length !== layers * width ||
      !value.recurrent.every(p => valid(p, 1 + 2 * width)) || !valid(value.value, valueSize) || !valid(value.policy, inputSize) ||
      !Array.isArray(value.memory) || value.memory.length > Math.min(memorySize, value.updates) ||
      !value.memory.every(e => e && vector(e.x, inputSize) && vector(e.target, 4) &&
        (e.preference === undefined || vector(e.preference, inputSize)))) {
    throw new Error('Invalid online learner checkpoint')
  }
}

export function readOnlineCheckpoint(path: string): OnlineCheckpoint {
  const value = JSON.parse(readFileSync(path, 'utf8')) as OnlineCheckpoint
  validate(value)
  return value
}

export function saveOnlineCheckpoint(path: string, state: OnlineCheckpoint) {
  validate(state)
  const pending = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(pending, JSON.stringify(state) + '\n', { flag: 'wx', mode: 0o600 })
    renameSync(pending, path)
  } finally {
    rmSync(pending, { force: true })
  }
}

function adjust(p: Parameters, x: number[], error: number, rate: number) {
  const step = rate / (1 + dot(x, x))
  for (let i = 0; i < x.length; i++) {
    const g = x[i] * bound(error, -2, 2)
    if (!g) continue
    p.mean[i] = 0.9 * p.mean[i] + 0.1 * g
    p.power[i] = 0.9 * p.power[i] + 0.1 * g * g
    const consistency = Math.min(1, 2 * Math.abs(p.mean[i]) / Math.sqrt(p.power[i] + 1e-12))
    p.w[i] += step * g * consistency
  }
}

function encode(c: DecisionContext, choice: TrainingCandidate, recent: number[]) {
  const base = [...trainingFeatures(c, choice), ...directions.map(id => Number(id === choice.id))]
  const kinds = [...base.slice(0, actionCount), ...base.slice(trainingFeatureNames.length),
    Number(choice.produces === c.objective.item)]
  const { item, quantity } = c.objective
  const { inventory, stocked } = c.before
  const held = inventory[item] ?? 0
  const conditions = [c.phase === 'help', item === 'sweet_berries', item === 'wooden_pickaxe' || item === 'wooden_axe',
    item.endsWith('_log'), held > 0, held + (stocked ?? 0) >= quantity, stocked === null, c.tableVisible,
    (inventory.stick ?? 0) >= 2, choice.withinReach === true]
  // A common additive history would cancel from every pairwise ranking.
  const gate = gates.map(w => dot(w, kinds))
  // Emphasize the objective. For availability, encode both presence and
  // absence so crafting a missing table doesn't also teach making spares.
  const context = conditions.flatMap((flag, i) => {
    const scale = i < 4 ? 2 * Number(flag) : flag ? 1 : -1
    // A compass direction is useful for route identity. Keep inventory
    // interactions shared across directions through the explore action.
    return kinds.map((k, j) => k === 0 || (i >= 4 && j >= actionCount && j < kindsCount - 1) ? 0 : k * scale)
  })
  const x = [1, ...base, ...context,
    ...recent.map((v, i) => v === 0 ? 0 : v * gate[i])]
  if (x.length !== inputSize || !x.every(Number.isFinite)) throw new Error('Invalid online learner features')
  return { base, x, gate }
}

// Estimate discounted completion using only counts available to the player.
// The help subgoal ends at acquisition. Receipt is private to the scorer.
function goalFeatures(c: DecisionContext, obs: TrainingObservation) {
  const { item, quantity } = c.objective
  const held = Math.min(1, (obs.inventory[item] ?? 0) / quantity)
  const stock = c.phase === 'project' ? Math.min(1, (obs.stocked ?? 0) / quantity) : 0
  const has = (suffix: string) => Number(Object.keys(obs.inventory).some(k => k.endsWith(suffix) && obs.inventory[k] > 0))
  return { complete: (c.phase === 'project' ? stock : held) === 1,
    x: [1, Number(c.phase === 'help'), Number(item === 'sweet_berries'), held, stock, Number(obs.stocked !== null),
      has('_log'), has('_planks'), has('stick'), has('crafting_table')] }
}

function targets(row: TrainingTransition, credit: number) {
  const { before, after, objective } = row
  const needed = Math.max(0, objective.quantity - (row.phase === 'project' ? before.stocked ?? 0 : 0))
  const held = (obs: TrainingObservation) => obs.inventory[objective.item] ?? 0
  const acquired = bound(Math.min(needed, held(after)) - held(before), 0, 1)
  const deposited = row.phase === 'project' && row.selected === 'store_' + objective.item &&
    before.stocked !== null && after.stocked !== null
    ? bound(Math.min(needed, after.stocked - before.stocked, held(before) - held(after)), 0, 1) : 0
  const inspected = row.selected === 'inspect_supply_chest' && before.stocked === null && after.stocked !== null
  return [Number(row.outcome === 'failed'), acquired, deposited, credit + (inspected ? 0.25 : 0)]
}

function utility([failure, acquisition, deposit, credit]: number[]) {
  return credit + 0.7 * acquisition + deposit - failure
}

// Ignore transient hidden state in the distance.
function distanceSquared(a: number[], x: number[]) {
  const last = x.length - layers * width
  let distance = 0
  for (let i = 1; i < last && distance < 1; i++) distance += (a[i] - x[i]) ** 2
  return distance
}

function recall(memory: Experience[], x: number[]) {
  const matches = []
  for (const example of memory) {
    const distance = distanceSquared(example.x, x)
    if (distance < 1) matches.push({ distance, example })
  }
  const nearest = matches.sort((a, b) => a.distance - b.distance).slice(0, 3)
  return nearest.reduce((sum, { distance, example }) => sum + (1 - distance) * utility(example.target), 0) /
    Math.max(1, nearest.length)
}

type Layer = { input: number[]; activation: number[]; rate: number }
type Options = { rules?: EvaluationControls['rules']; learn?: boolean; replay?: boolean; recall?: boolean; guard?: boolean }
export function createOnlineLearner(initial = newOnlineCheckpoint(), options: Options = {}) {
  validate(initial)
  if (options.rules && options.learn !== false) throw new Error('Order rule overrides require frozen evaluation')
  const rules = options.rules ?? (initial.orderProfile ? 'full' : 'legacy')
  const state = structuredClone(initial)
  const empty = zeros(layers * width)
  let recent = [...empty]
  let previous: Layer[] = []
  const failures = new Map<string, number>()
  let segment = ''
  let trace: number[][] = []
  const key = (c: DecisionContext) => JSON.stringify([c.segment, c.phase, c.objective.item, c.objective.quantity])

  function resetContext() {
    failures.clear()
    recent = [...empty]
    previous = []
    segment = ''
    trace = []
  }

  function weightScore(x: number[]) {
    return utility(state.heads.map(p => dot(p.w, x))) + dot(state.policy.w, x)
  }

  function score(c: DecisionContext, candidate: TrainingCandidate) {
    const { x } = encode(c, candidate, segment === key(c) ? recent : empty)
    const memory = options.recall === false ? 0 : recall(state.memory, x)
    return weightScore(x) + 0.3 * memory
  }

  function eligible(c: DecisionContext) {
    if (options.guard === false) return c.candidates
    if (rules !== 'legacy' && c.objective.item !== 'free_play') {
      const counts = segment === key(c) ? failures : new Map<string, number>()
      if (rules === 'full') return orderCandidates(c, counts)
      const retry = failedOrderRetry(c, counts)
      if (retry) return retry
    }
    const choices = c.candidates.filter(candidate => !candidate.failedRecently)
    return choices.length ? choices : c.candidates
  }

  function choose(c: DecisionContext) {
    let best: { id: string; value: number } | undefined
    for (const candidate of eligible(c)) {
      const value = score(c, candidate)
      if (!best || value > best.value) best = { id: candidate.id, value }
    }
    return best?.id
  }

  function draw(limit: number) {
    state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0
    return Math.floor(state.rng / 2 ** 32 * limit)
  }

  function trainRanking(row: TrainingTransition, example: Experience) {
    let top = -Infinity
    let difference: number[] | undefined
    for (const other of row.candidates) {
      if (other.id === row.selected || (other.failedRecently && options.guard !== false)) continue
      const alternative = encode(row, other, recent).x
      const value = weightScore(alternative)
      if (value > top && alternative.some((v, i) => v !== example.x[i])) {
        top = value
        difference = example.x.map((v, i) => v - alternative[i])
      }
    }
    if (!difference) return
    if (row.outcome === 'failed') {
      // Similar actions share most features. Predicting failure alone can
      // lower them all equally. Reduce the failed choice's relative margin
      // without inventing an outcome for the untried alternative.
      const prior = dot(state.policy.w, difference)
      if (prior > 0) adjust(state.policy, difference, bound(-0.25 - weightScore(difference), -prior, 0), 1)
    } else {
      example.preference = difference
      imitate(difference, 0.8)
    }
  }

  function imitate(difference: number[], rate: number) {
    // Preserve the demonstrated ranking across changes to the outcome heads.
    const margin = weightScore(difference)
    adjust(state.policy, difference, Math.max(0, 1 - margin), rate)
  }

  function advance(base: number[], target: number[], surprise: number) {
    let signal = projection.map((w, i) => Math.tanh(dot(w, base) + target[i]))
    previous = []
    for (let layer = 0; layer < layers; layer++) {
      const start = layer * width
      const input = [1, ...signal, ...recent.slice(start, start + width)]
      const rate = layer === 0 ? 1 : (0.1 + surprise) / (1 + layer)
      const activation = state.recurrent.slice(start, start + width).map(cell => Math.tanh(dot(cell.w, input)))
      previous.push({ input, rate, activation })
      signal = activation.map((v, i) => {
        recent[start + i] += rate * (v - recent[start + i])
        return recent[start + i]
      })
    }
  }

  // Backpropagate through the previous transition only. Longer credit uses
  // the bounded eligibility trace below, never a growing graph of actions.
  function trainRecurrent(errors: number[], gate: number[]) {
    let downstream = zeros(width)
    for (let layer = previous.length - 1; layer >= 0; layer--) {
      const { input, rate, activation } = previous[layer]
      const upstream = zeros(width)
      for (let i = 0; i < width; i++) {
        const index = layer * width + i
        const cell = state.recurrent[index]
        const readout = state.heads.map(p => p.w[inputSize - recent.length + index])
        const error = (downstream[i] + dot(readout, errors) * gate[index]) * rate * (1 - activation[i] ** 2)
        for (let j = 0; j < width; j++) upstream[j] += error * cell.w[1 + j]
        adjust(cell, input, error, 0.1)
      }
      downstream = upstream
    }
  }

  function observe(row: TrainingTransition, source: 'self' | 'demonstration' | 'recording' = 'self') {
    if (row.outcome === 'cancelled') {
      resetContext()
      return false
    }
    const candidate = row.candidates.find(c => c.id === row.selected)
    if (!candidate) throw new Error('Online feedback must refer to an offered action')
    if (key(row) !== segment) {
      resetContext()
      segment = key(row)
    }
    // Numbered resource choices can refer to a different block on each
    // observation. Only count failures for the stable order interactions.
    if (rules !== 'legacy' && (row.selected === 'inspect_supply_chest' ||
        row.selected === 'store_' + row.objective.item || row.selected === 'craft_' + row.objective.item)) {
      if (row.outcome === 'failed') failures.set(row.selected, (failures.get(row.selected) ?? 0) + 1)
      else failures.delete(row.selected)
    }
    const { base, x, gate } = encode(row, candidate, recent)
    const before = goalFeatures(row, row.before)
    const after = goalFeatures(row, row.after)
    const forecast = after.complete ? 1 : 0.95 * bound(dot(state.value.w, after.x), 0, 1)
    const credit = forecast - dot(state.value.w, before.x)
    const target = targets(row, credit)
    const errors = state.heads.map((p, i) => target[i] - dot(p.w, x))
    if (!errors.every(Number.isFinite)) throw new Error('Invalid online learner feedback')
    const surprise = bound(Math.sqrt(dot(errors, errors) / errors.length), 0, 1)
    if (options.learn !== false) {
      trainRecurrent(errors, gate)
      adjust(state.value, before.x, credit, 0.4)
      state.heads.forEach((p, i) => adjust(p, x, errors[i], 0.7))
      const example: Experience = { x, target }
      if (row.outcome === 'succeeded') {
        trace.forEach((prior, i) => adjust(state.heads[3], prior, credit, 0.18 * 0.5 ** i))
      }
      if (source === 'demonstration' && row.outcome === 'succeeded' && !row.routeProbe) trainRanking(row, example)
      if (source === 'self' && row.outcome === 'failed') {
        // Repeated contradictory feedback supersedes stale successes in
        // this situation. Do not erase the same skill in other contexts.
        const similar = (e: Experience) => distanceSquared(e.x, x) < 0.1
        if (state.memory.some(e => e.target[0] && similar(e))) {
          state.memory = state.memory.filter(e => e.target[0] || !similar(e))
        }
        trainRanking(row, example)
      }
      if (options.replay !== false && state.memory.length) {
        for (let i = 0; i < 3; i++) {
          const old = state.memory[draw(state.memory.length)]
          state.heads.forEach((p, j) => adjust(p, old.x, old.target[j] - dot(p.w, old.x), 0.22))
          if (old.preference) imitate(old.preference, 0.22)
        }
      }
      state.updates++
      const slot = state.memory.length < memorySize ? state.memory.length : draw(state.updates)
      if (slot < memorySize) state.memory[slot] = example
    }
    trace = row.outcome === 'failed' ? [] : [x, ...trace.slice(0, 1)]
    advance(base, target, surprise)
    return options.learn !== false
  }
  // Read-only decomposition for replaying benchmark traces. The live bot
  // continues to call choose/observe and never receives a scoring label.
  function explain(c: DecisionContext, candidate: TrainingCandidate) {
    const { x } = encode(c, candidate, segment === key(c) ? recent : empty)
    const heads = state.heads.map(p => dot(p.w, x))
    const preference = dot(state.policy.w, x)
    const recallBonus = options.recall === false ? 0 : 0.3 * recall(state.memory, x)
    return { heads, preference, recallBonus, total: utility(heads) + preference + recallBonus }
  }

  return { choose, eligible, score, explain, observe, resetContext, snapshot: () => structuredClone(state) }
}

// The first three labels can be checked against recorded outcomes. The
// fourth depends on the learner's own changing value estimate.
export function observedTargets(row: TrainingTransition) {
  if (row.outcome === 'cancelled') throw new Error('A cancelled skill has no observed outcome')
  return targets(row, 0).slice(0, 3)
}

export function openOnlinePolicy(config: BenchmarkBotConfig['online']) {
  if (!config) throw new Error('Missing online policy configuration')
  const { path, split } = config
  const checkpoint = readOnlineCheckpoint(path)
  const profile = checkpoint.orderProfile === orderProfile
  const { controls } = config
  if (controls && (split !== 'evaluation' || typeof controls.verifiedAccess !== 'boolean' ||
    !['legacy', 'retry', 'full'].includes(controls.rules))) throw new Error('Invalid frozen evaluation controls')
  const rules = controls?.rules ?? (profile ? 'full' : 'legacy')
  const learner = createOnlineLearner(checkpoint, { learn: split === 'development', rules: controls?.rules })
  return {
    rules, verifiedAccess: controls?.verifiedAccess ?? profile,
    // Every experimental arm uses the same deposit recheck, independent of the movement goal.
    recheckStock: controls ? true : profile,
    choose: learner.choose,
    observe(row: TrainingTransition) {
      if (learner.observe(row)) saveOnlineCheckpoint(path, learner.snapshot())
    },
  }
}
