import { featureMenu, rank, validRanker, type Ranker } from './generalist.ts'
import { createSearchControl } from './search-control.ts'
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { trainingFeatureNames, trainingFeatures } from './training-features.ts'
import { failedOrderRetry, orderCandidates, orderProfile } from './order-policy.ts'
import { protectMaterials, recipeFeatureNames, recipeFeatures, recipePlan } from './recipes.ts'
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
// The last six condition groups have four unused compass-direction
// coordinates each. Keep the v2 ordering, gates and recurrent cells intact.
export const recipeSlots = recipeFeatureNames.map((_, i) =>
  1 + baseSize + (4 + Math.floor(i / directions.length)) * kindsCount + actionCount + i % directions.length)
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
  version: 'minecraft-online-v2' | 'minecraft-online-v3' | 'minecraft-online-v4'
  ranker?: Ranker
  recipeInputs?: string[]
  replayRng?: number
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

// Explicit migration only. Never reinterpret an already trained coordinate
// or change the random stream of an archived v2 model.
export function workshopCheckpoint(base: OnlineCheckpoint, useRecipes = true): OnlineCheckpoint {
  validate(base)
  if (base.version !== 'minecraft-online-v2') throw new Error('Expected a v2 starting checkpoint')
  const vectors = [...base.heads, base.policy].flatMap(p => [p.w, p.mean, p.power])
  for (const e of base.memory) vectors.push(e.x, ...(e.preference ? [e.preference] : []))
  if (useRecipes && vectors.some(v => recipeSlots.some(i => v[i] !== 0))) {
    throw new Error('Cannot replace an occupied recipe input')
  }
  return { ...structuredClone(base), version: 'minecraft-online-v3',
    recipeInputs: useRecipes ? [...recipeFeatureNames] : [], replayRng: (base.rng ^ 0x9e3779b9) >>> 0 }
}

// The new branch is trained offline. The original heads, memory, random
// streams and optimizer retain their previous online adaptation semantics.
export function generalistCheckpoint(base: OnlineCheckpoint, ranker: Ranker): OnlineCheckpoint {
  validate(base)
  if (base.version !== 'minecraft-online-v3' || !base.recipeInputs?.length || !validRanker(ranker))
    throw new Error('Expected a v3 recipe checkpoint and a valid ranker')
  return structuredClone({ ...base, version: 'minecraft-online-v4' as const, ranker })
}

function validate(value: OnlineCheckpoint) {
  const vector = (v: unknown, n: number) => Array.isArray(v) && v.length === n &&
    v.every(number => Number.isFinite(number) && Math.abs(number) <= 1e6)
  const valid = (p: Parameters, n: number) => p && vector(p.w, n) && vector(p.mean, n) &&
    vector(p.power, n) && p.power.every(v => v >= 0)
  const uint32 = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 0xffffffff
  const schema = value?.version === 'minecraft-online-v2'
    ? value.recipeInputs === undefined && value.replayRng === undefined
    : (value?.version === 'minecraft-online-v3' || value?.version === 'minecraft-online-v4') && uint32(value.replayRng) && Array.isArray(value.recipeInputs) &&
      (value.recipeInputs.length === 0 || JSON.stringify(value.recipeInputs) === JSON.stringify(recipeFeatureNames))
  const validHead = value?.version === 'minecraft-online-v4'
    ? value.recipeInputs?.length && validRanker(value.ranker) : value?.ranker === undefined
  if (!schema || !validHead || (value.orderProfile !== undefined && value.orderProfile !== orderProfile) ||
      !Number.isSafeInteger(value.updates) || value.updates < 0 ||
      JSON.stringify(value.features) !== JSON.stringify(trainingFeatureNames) ||
      !uint32(value.rng) ||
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

function encode(c: DecisionContext, choice: TrainingCandidate, recent: number[], plan?: ReturnType<typeof recipePlan>) {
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
  if (plan) {
    const inputs = recipeFeatures(c, choice, plan)
    recipeSlots.forEach((slot, i) => { x[slot] = inputs[i] })
  }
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

function recall(memory: Experience[], x: number[], fade = false) {
  const matches = []
  for (const [age, example] of memory.entries()) {
    const distance = distanceSquared(example.x, x)
    if (distance < 1) matches.push({ distance, example, age })
  }
  const nearest = matches.sort((a, b) => a.distance - b.distance).slice(0, 3)
  const mean = nearest.reduce((sum, { distance, example }) => sum + (1 - distance) * utility(example.target), 0) /
    Math.max(1, nearest.length)
  // Earned memory keeps the newest moment first, so a slot's index counts the
  // moments stored since. A recollection fades with the age of its newest
  // match, and a long-untested belief stops outvoting the weights.
  return fade && nearest.length ? mean * 0.97 ** Math.min(...nearest.map(m => m.age)) : mean
}

type Layer = { input: number[]; activation: number[]; rate: number }
type Options = {
  rules?: EvaluationControls['rules']; reserveMaterials?: boolean; learn?: boolean
  replay?: boolean; recall?: boolean; guard?: boolean; recentMemory?: boolean; boundedSearch?: boolean
  // Opt-in episodic memory that admits by surprise and evicts what the weights already predict.
  earnedMemory?: boolean; recencyRecall?: boolean
  // Read failure, acquisition and deposit forecasts as the 0 to 1 quantities they estimate.
  boundedOutcomes?: boolean
  // A fresh success retires the failures stored for the same situation.
  supersede?: boolean
}
// The four opt-in memory settings that were scored together.
export const completeMemory = { boundedOutcomes: true, earnedMemory: true, recencyRecall: true, supersede: true } as const
// Shared eligibility and retry state. This layer never runs a network.
export function createActionFilter(rules: EvaluationControls['rules'], options: Options = {}) {
  let segment = ''
  const key = (c: DecisionContext) => JSON.stringify([c.segment, c.phase, c.objective.item, c.objective.quantity])
  const failures = new Map<string, number>()
  const search = options.boundedSearch ? createSearchControl() : undefined

  function reset() {
    segment = ''
    failures.clear()
    search?.reset()
  }

  function allowed(c: DecisionContext) {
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

  function eligible(c: DecisionContext) {
    const offered = allowed(c)
    const choices = search && segment === key(c) ? search.filter(c, offered) : offered
    return options.reserveMaterials ? protectMaterials(c, choices) : choices
  }

  function observe(row: TrainingTransition) {
    if (row.outcome === 'cancelled') return reset()
    if (key(row) !== segment) {
      reset()
      segment = key(row)
    }
    search?.observe(row)
    // Numbered resource choices can refer to a different block on each
    // observation. Only count failures for the stable order interactions.
    if (rules !== 'legacy' && (row.selected === 'inspect_supply_chest' ||
        row.selected === 'store_' + row.objective.item || row.selected === 'craft_' + row.objective.item)) {
      if (row.outcome === 'failed') failures.set(row.selected, (failures.get(row.selected) ?? 0) + 1)
      else failures.delete(row.selected)
    }
  }
  return { eligible, observe, reset }
}

export function createOnlineLearner(initial = newOnlineCheckpoint(), options: Options = {}) {
  validate(initial)
  if (options.rules && options.learn !== false) throw new Error('Order rule overrides require frozen evaluation')
  const rules = options.rules ?? (initial.orderProfile ? 'full' : 'legacy')
  const filter = createActionFilter(rules, options)
  const { eligible } = filter
  const state = structuredClone(initial)
  const empty = zeros(layers * width)
  let recent = [...empty]
  let previous: Layer[] = []
  let segment = ''
  let trace: number[][] = []
  const key = (c: DecisionContext) => JSON.stringify([c.segment, c.phase, c.objective.item, c.objective.quantity])

  function resetContext() {
    filter.reset()
    recent = [...empty]
    previous = []
    segment = ''
    trace = []
  }

  function weightScore(x: number[]) {
    return utility(state.heads.map(p => dot(p.w, x))) + dot(state.policy.w, x)
  }

  // Shared features let repeated failure of one action push the failure
  // forecast of untried actions above 1 and their acquisition below 0.
  // Those values rank an untested option below a known failure forever.
  function decisionScore(x: number[]) {
    if (!options.boundedOutcomes) return weightScore(x)
    const heads = state.heads.map((p, i) => i < 3 ? bound(dot(p.w, x), 0, 1) : dot(p.w, x))
    return utility(heads) + dot(state.policy.w, x)
  }

  const planFor = (c: DecisionContext) => state.recipeInputs?.length && c.objective.item !== 'free_play'
    ? recipePlan(c) : undefined

  const menuFor = (c: DecisionContext) => state.ranker && c.objective.item !== 'free_play' ? featureMenu(c) : undefined
  function residual(c: DecisionContext, candidate: TrainingCandidate, menu = menuFor(c)) {
    if (!menu || !state.ranker) return 0
    const i = c.candidates.findIndex(x => x.id === candidate.id)
    const row = i < 0 ? featureMenu({ ...c, candidates: [...c.candidates, candidate] }).at(-1)! : menu[i]
    return rank(state.ranker, row)
  }

  function score(c: DecisionContext, candidate: TrainingCandidate, plan = planFor(c), menu = menuFor(c)) {
    const { x } = encode(c, candidate, segment === key(c) ? recent : empty, plan)
    const memory = options.recall === false ? 0 : recall(state.memory, x, options.recencyRecall)
    return decisionScore(x) + 0.3 * memory + residual(c, candidate, menu)
  }

  function choose(c: DecisionContext) {
    let best: { id: string; value: number } | undefined
    const plan = planFor(c)
    const menu = menuFor(c)
    for (const candidate of eligible(c)) {
      const value = score(c, candidate, plan, menu)
      if (!best || value > best.value) best = { id: candidate.id, value }
    }
    return best?.id
  }

  function draw(limit: number, replay = false) {
    // v2 shared these draws. In v3 rehearsal cannot shift admission draws.
    const stream = replay && state.version !== 'minecraft-online-v2' ? 'replayRng' : 'rng'
    const next = (Math.imul(state[stream]!, 1664525) + 1013904223) >>> 0
    state[stream] = next
    return Math.floor(next / 2 ** 32 * limit)
  }

  function trainRanking(row: TrainingTransition, example: Experience) {
    const plan = planFor(row)
    let top = -Infinity
    let difference: number[] | undefined
    for (const other of row.candidates) {
      if (other.id === row.selected || (other.failedRecently && options.guard !== false)) continue
      const alternative = encode(row, other, recent, plan).x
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
    filter.observe(row)
    const { base, x, gate } = encode(row, candidate, recent, planFor(row))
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
      if (options.supersede && source === 'self' && row.outcome === 'succeeded') {
        // The mirror of the rule above. A fresh success in the same situation
        // retires the failures stored for it, so one unlucky attempt cannot
        // stay in memory as the most surprising thing the model ever saw.
        const similar = (e: Experience) => distanceSquared(e.x, x) < 0.1
        state.memory = state.memory.filter(e => !e.target[0] || !similar(e))
      }
      if (options.replay !== false && state.memory.length) {
        for (let i = 0; i < 3; i++) {
          const old = state.memory[draw(state.memory.length, true)]
          state.heads.forEach((p, j) => adjust(p, old.x, old.target[j] - dot(p.w, old.x), 0.22))
          if (old.preference) imitate(old.preference, 0.22)
        }
      }
      state.updates++
      if (options.earnedMemory && source === 'self') {
        // A moment earns a slot by being harder to predict than the easiest
        // stored one. What the weights already reproduce has been absorbed
        // and is the first to go. Newest first, so order records recency.
        const unexplained = (e: Experience) => Math.sqrt(state.heads.reduce((sum, p, j) =>
          sum + (e.target[j] - dot(p.w, e.x)) ** 2, 0) / state.heads.length) +
          (e.preference ? Math.max(0, 1 - weightScore(e.preference)) : 0)
        if (state.memory.length < memorySize) state.memory.unshift(example)
        else {
          let weakest = 0, least = Infinity
          state.memory.forEach((e, i) => {
            const value = unexplained(e)
            if (value <= least) { least = value; weakest = i }
          })
          if (Math.sqrt(dot(errors, errors) / errors.length) > least) {
            state.memory.splice(weakest, 1)
            state.memory.unshift(example)
          }
        }
      } else if (options.recentMemory && source === 'self') {
        // Use the first eight slots as a FIFO once full. Newest first also
        // breaks equal-distance recall ties in favor of the latest feedback.
        state.memory.unshift(example)
        if (state.memory.length > memorySize) state.memory.splice(8, 1)
      } else {
        const slot = state.memory.length < memorySize ? state.memory.length : draw(state.updates)
        if (slot < memorySize) state.memory[slot] = example
      }
    }
    trace = row.outcome === 'failed' ? [] : [x, ...trace.slice(0, 1)]
    advance(base, target, surprise)
    return options.learn !== false
  }
  // Read-only decomposition for replaying benchmark traces. The live bot
  // continues to call choose/observe and never receives a scoring label.
  function explain(c: DecisionContext, candidate: TrainingCandidate) {
    const { x } = encode(c, candidate, segment === key(c) ? recent : empty, planFor(c))
    const heads = state.heads.map(p => dot(p.w, x))
    const preference = dot(state.policy.w, x)
    const recallBonus = options.recall === false ? 0 : 0.3 * recall(state.memory, x, options.recencyRecall)
    const general = residual(c, candidate)
    return { heads, preference, recallBonus, ...(state.ranker ? { general } : {}),
      total: decisionScore(x) + recallBonus + general }
  }

  return { choose, eligible, score, explain, observe, resetContext, snapshot: () => structuredClone(state) }
}

// The first three labels can be checked against recorded outcomes. The
// fourth depends on the learner's own changing value estimate.
export function observedTargets(row: TrainingTransition) {
  if (row.outcome === 'cancelled') throw new Error('A cancelled skill has no observed outcome')
  return targets(row, 0).slice(0, 3)
}

export function openOnlinePolicy(config: BenchmarkBotConfig['online'], reserveMaterials = false) {
  if (!config) throw new Error('Missing online policy configuration')
  const { path, split } = config
  const checkpoint = readOnlineCheckpoint(path)
  const profile = checkpoint.orderProfile === orderProfile
  const { controls } = config
  if (controls && (split !== 'evaluation' || typeof controls.verifiedAccess !== 'boolean' ||
    !['legacy', 'retry', 'full'].includes(controls.rules))) throw new Error('Invalid frozen evaluation controls')
  const rules = controls?.rules ?? (profile ? 'full' : 'legacy')
  const learner = createOnlineLearner(checkpoint, { learn: split === 'development', rules: controls?.rules, reserveMaterials })
  return {
    rules, verifiedAccess: controls?.verifiedAccess ?? profile,
    // Every experimental arm uses the same deposit recheck, independent of the movement goal.
    recheckStock: controls ? true : profile,
    choose: learner.choose,
    choices(context: DecisionContext) {
      const eligible = new Set(learner.eligible(context).map(x => x.id))
      return context.candidates.map(x => {
        const { total, recallBonus } = learner.explain(context, x)
        return { id: x.id, eligible: eligible.has(x.id), score: total, recall: recallBonus }
      })
    },
    observe(row: TrainingTransition) {
      if (learner.observe(row)) saveOnlineCheckpoint(path, learner.snapshot())
    },
  }
}

// Optional starting point for unrelated geography. Preserve each group's
// mean exploration score. Never touch the six direction-masked groups,
// some of which carry recipe values in v3. Episodes and history gates can
// still differentiate directions, as can subsequent feedback.
export function neutralCompass(initial: OnlineCheckpoint): OnlineCheckpoint {
  validate(initial)
  const copy = structuredClone(initial)
  const offsets = [1 + trainingFeatureNames.length,
    ...Array.from({ length: 4 }, (_, i) => 1 + baseSize + i * kindsCount + actionCount)]
  for (const block of [...copy.heads, copy.policy]) {
    for (const vector of [block.w, block.mean, block.power]) {
      for (const offset of offsets) {
        const end = offset + directions.length
        const mean = vector.slice(offset, end).reduce((sum, n) => sum + n, 0) / directions.length
        vector.fill(mean, offset, end)
      }
    }
  }
  validate(copy)
  return copy
}
