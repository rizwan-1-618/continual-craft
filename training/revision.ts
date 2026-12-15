// Rebuild from T0. Retain the original General fit for comparison. Neither
// the pilot traces nor the discarded simulations feed updates or selection.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { hash, json } from '../benchmark/evidence.ts'
import { changeInWeights } from '../benchmark/transfer.ts'
import { createOnlineLearner, defaultOnlineCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint,
  type OnlineCheckpoint } from '../src/online-learner.ts'
import { orderProfile } from '../src/order-policy.ts'
import { seededRandom } from '../src/recovery-network.ts'
import type { DecisionContext } from '../src/training-data.ts'
import { curriculum, demonstrate, type Lesson, type Split } from './curriculum.ts'
import { candidatePath, digest, evaluate, output, totals } from './general.ts'
import { runWorkshop, shuffle, type Point } from './workshop.ts'

export const revisionPath = '.learning/general-revised.json'
export const reportDir = 'benchmark/results/revision'

// Each family combines a help request with a deposit fault. Tools can also
// return no output from the requested recipe. The simulator only represents
// the consequence. Actual approach geometry is tested independently.
export function interruptions(split: Split): Lesson[] {
  const { offset, repeats, woods } = {
    train: { offset: 11000, repeats: 8, woods: ['oak', 'spruce'] },
    validation: { offset: 13000, repeats: 3, woods: ['acacia'] },
    test: { offset: 15000, repeats: 12, woods: ['dark_oak', 'pale_oak'] },
  }[split]
  const rows: Lesson[] = []
  for (const task of ['sweet_berries', 'wooden_axe', 'wooden_pickaxe']) {
    for (const condition of ['partial', 'covered', 'relocated', 'combined']) {
      for (let i = 0; i < repeats; i++) {
        const seed = offset + rows.length
        const random = seededRandom(Math.imul(seed, 2654435761))
        const point = (): Point => [Math.floor(random() * 27) - 13, Math.floor(random() * 27) - 13]
        const wood = woods[i % woods.length], log = wood + '_log'
        const quantity = 3 + Math.floor(4 * random())
        const tools = task !== 'sweet_berries'
        const combined = condition === 'combined'
        const moved = combined || condition === 'relocated'
        const supplied = condition === 'covered'
        const inventory: Record<string, number> = { [wood + '_planks']: 8, stick: 4 }
        if (supplied) inventory[task] = quantity
        rows.push({ task, condition, spec: {
          seed, wood, order: { item: task, quantity }, inventory, chest: point(), table: point(),
          logs: Array.from({ length: 24 }, point), bushes: Array.from({ length: 9 }, point),
          help: { item: log, quantity: 1 }, shift: combined ? (i % 3) - 1 : 0,
          movedTable: moved && tools ? point() : undefined,
          movedBushes: moved && !tools ? Array.from({ length: 9 }, point) : undefined,
          craftFailures: tools && !supplied ? (combined ? 2 : 1) : 0,
          depositFailures: combined || supplied ? 2 : 1,
          failAfterDeposits: condition === 'partial' ? 0 : 1,
          limit: 48,
        } })
      }
    }
  }
  return rows
}

// A demonstrated recovery is a real retry on the next menu. Preserve the
// failedRecently input. Never teach random walks as a substitute for waiting.
export function recoveryTeacher(c: DecisionContext) {
  const { item } = c.objective
  const retry = c.candidates.find(x => x.failedRecently && x.id === 'store_' + item)
    ?? c.candidates.find(x => x.failedRecently && x.id === 'craft_' + item)
  return retry?.id ?? demonstrate(c)
}

export function withProfile(state: OnlineCheckpoint): OnlineCheckpoint {
  return { ...state, orderProfile }
}

export function revisionCases(split: 'train' | 'validation') {
  return [...curriculum(split), ...interruptions(split)]
}

function rebuild() {
  const previous = json<{ base: string; candidate: string }>(join(output, 'training.json'))
  const unchanged = () => {
    assert.equal(hash(defaultOnlineCheckpoint), previous.base)
    assert.equal(hash(candidatePath), previous.candidate)
  }
  unchanged()
  const baseline = readOnlineCheckpoint(defaultOnlineCheckpoint)
  const learner = createOnlineLearner(withProfile(baseline))
  const train = revisionCases('train'), validation = revisionCases('validation')
  assert.equal(new Set([...train, ...validation].map(l => l.spec.seed)).size, train.length + validation.length)
  const history = []
  let best = learner.snapshot(), bestEpoch = 0
  for (let epoch = 0; epoch <= 4; epoch++) {
    let failures = 0, walks = 0
    if (epoch) {
      for (const { spec } of shuffle([...train], 395 + epoch)) {
        learner.resetContext()
        const result = runWorkshop(spec, recoveryTeacher, row => {
          if (row.selected.startsWith('explore_')) walks++
          learner.observe(row, 'demonstration')
        })
        assert.ok(result.success, 'Infeasible training example ' + spec.seed)
        failures += result.failed
      }
    }
    const state = learner.snapshot()
    const scores = totals(evaluate(validation, state))
    history.push({ epoch, updates: state.updates, failures, walks, ...scores })
    const prior = history[bestEpoch]
    if (scores.successes > prior.successes || (scores.successes === prior.successes &&
        (scores.extraCrafts < prior.extraCrafts ||
          (scores.extraCrafts === prior.extraCrafts && scores.steps < prior.steps)))) {
      best = state
      bestEpoch = epoch
    }
  }
  unchanged()
  assert.ok(bestEpoch > 0)
  if (existsSync(revisionPath)) {
    assert.equal(digest(readOnlineCheckpoint(revisionPath)), digest(best), 'Preserve existing revision before retraining')
  } else saveOnlineCheckpoint(revisionPath, best)
  assert.equal(digest(readOnlineCheckpoint(revisionPath)), digest(best))
  const report = { base: previous.base, candidate: previous.candidate, revision: hash(revisionPath), profile: best.orderProfile,
    train: digest(train), validation: digest(validation), trainCases: train.length, validationCases: validation.length,
    bestEpoch, updates: best.updates, memory: best.memory.length, history, changesFromT0: changeInWeights(baseline, best) }
  mkdirSync(reportDir, { recursive: true })
  writeFileSync(join(reportDir, 'training.json'), JSON.stringify(report, null, 2) + '\n')
  console.table(history)
  console.log(revisionPath, report.revision, 'epoch', bestEpoch)
}

if (import.meta.main) rebuild()

// Locked after examining the old setup regressions. No model selection uses
// these cases. Vary storage, initial materials and failure timing separately.
export function reserveCases(): Lesson[] {
  const rows: Lesson[] = []
  for (const task of ['log', 'planks', 'stick', 'crafting_table', 'chest', 'sweet_berries',
    'wooden_axe', 'wooden_pickaxe', 'bread']) {
    for (let i = 0; i < 12; i++) {
      const seed = 21000 + rows.length
      const rand = seededRandom(Math.imul(seed, 2654435761))
      const spot = (): Point => [Math.floor(rand() * 25) - 12, Math.floor(rand() * 25) - 12]
      const wood = ['mangrove', 'dark_oak', 'cherry'][i % 3]
      const log = wood + '_log', planks = wood + '_planks'
      const item = task === 'log' ? log : task === 'planks' ? planks : task
      const quantity = 3 + Math.floor(rand() * 4)
      const inventory: Record<string, number> = {}
      if (i % 3 === 1) inventory[item] = 1
      if (i % 3 === 2) inventory[planks] = 5
      const shift = i % 3 - 1
      if (task === 'bread') inventory.wheat = 3 * (quantity + Math.max(0, -shift))
      rows.push({ task, condition: i < 6 ? 'startWithoutStorage' : 'existingStorage', spec: {
        seed, wood, inventory, order: { item, quantity }, chest: i < 6 ? null : spot(),
        table: i % 2 === 0 ? null : spot(), logs: Array.from({ length: 32 }, spot),
        bushes: Array.from({ length: 10 }, spot), help: { item: task === 'log' ? 'sweet_berries' : log, quantity: 1 },
        shift, removeTable: i % 4 < 2, failAfterDeposits: 1, depositFailures: (i + 1) % 3,
        craftFailures: i % 2, limit: 64,
      } })
    }
  }
  return rows
}
