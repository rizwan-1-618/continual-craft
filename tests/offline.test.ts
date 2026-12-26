import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadTrainingData } from '../training/dataset.ts'
import { fileURLToPath } from 'node:url'
import { loadRecoveryPlanner, readRecoveryCheckpoint } from '../src/recovery-model.ts'
import { initializeNetwork, scoreRecoveryAction, seededRandom, trainPreference } from '../src/recovery-network.ts'
import {
  trainingDataVersion, type DecisionContext, type TrainingCandidate, type TrainingEpisode, type TrainingTransition,
} from '../src/training-data.ts'

function candidate(id: string, distance: number, produces?: string): TrainingCandidate {
  return { id, distance, produces, withinReach: distance <= 3, triedRecently: false, failedRecently: false }
}

const explore = candidate('explore_east', 14)
const store = candidate('store_sweet_berries', 2)
const gather = candidate('gather_log_1', 4, 'oak_log')

function project(segment: number, candidates: TrainingCandidate[], berries = 0): DecisionContext {
  return {
    segment, phase: 'project', objective: { item: 'sweet_berries', quantity: 6 },
    before: { inventory: { sweet_berries: berries }, stocked: 1, health: 20, hunger: 19 },
    tableVisible: false, chestVisible: true, nearbyHostiles: 0, candidates,
  }
}

function help(segment: number): DecisionContext {
  return {
    ...project(segment, [explore, gather]), phase: 'help', objective: { item: 'oak_log', quantity: 1 },
    before: { inventory: {}, stocked: null, health: 20, hunger: 19 },
  }
}

function transition(
  decision: DecisionContext, selected: TrainingCandidate, outcome: TrainingTransition['outcome'], after = decision.before,
): TrainingTransition {
  return { ...decision, selected: selected.id, outcome, after }
}

function writeEpisode(directory: string, id: string, split: TrainingEpisode['split'], rows: TrainingTransition[], policy = 'synthetic') {
  mkdirSync(directory, { recursive: true })
  const header: TrainingEpisode = {
    type: 'episode', version: trainingDataVersion, id, split, seed: 101, task: 'berry_harvest',
    scenario: 'berry_patch_moved', policy, model: null, status: 'joint_success',
  }
  writeFileSync(join(directory, 'training.jsonl'), [header, ...rows.map(row => ({ type: 'transition', ...row }))]
    .map(row => JSON.stringify(row)).join('\n') + '\n')
}

function train(input: string, output: string, epochs: number, resume?: string) {
  const trainer = fileURLToPath(new URL('../training/train.ts', import.meta.url))
  const args = [trainer, '--input', input, '--output', output, '--epochs', String(epochs), '--seed', '42']
  if (resume) args.push('--resume', resume)
  return JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8' }))
}

test('the bot planner loads and uses weights trained on synthetic decision records', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'minecraft-offline-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const input = join(directory, 'episodes')
  for (let index = 0; index < 8; index++) {
    const near = candidate(index % 2 ? 'forage_berries' : 'forage_berries_2', 2 + index / 10, 'sweet_berries')
    const far = candidate(index % 2 ? 'forage_berries_2' : 'forage_berries', 8 + index, 'sweet_berries')
    const harvest = project(1, index % 2 ? [near, far] : [far, near])
    const deposit = project(1, [far, store], 2)
    const request = help(2)
    const unfinished = project(3, [explore, far])
    writeEpisode(join(input, `development-${index}`), `synthetic-${index}`, 'development', [
      transition(harvest, far, 'failed'),
      transition(harvest, near, 'succeeded', { ...harvest.before, inventory: { sweet_berries: 2 } }),
      transition(deposit, store, 'succeeded', { ...deposit.before, inventory: { sweet_berries: 1 }, stocked: 2 }),
      transition(request, explore, 'failed'),
      transition(request, gather, 'succeeded', { ...request.before, inventory: { oak_log: 1 } }),
      transition(unfinished, explore, 'succeeded'),
      transition(unfinished, far, 'cancelled'),
    ])
  }
  const unobserved = project(1, [explore])
  writeEpisode(join(input, 'evaluation'), 'synthetic-holdout', 'evaluation', [
    transition(unobserved, explore, 'succeeded', { ...unobserved.before, stocked: 6 }),
  ])

  const weights = join(directory, 'first.json')
  const metrics = train(input, weights, 50)
  assert.equal(metrics.episodes, 8)
  assert.equal(metrics.skippedFiles, 1)
  assert.equal(metrics.censoredDecisions, 16)
  assert.equal(metrics.positives, 24)
  assert.equal(metrics.negatives, 16)
  assert.ok(metrics.trainingLossAfter < metrics.trainingLossBefore)
  t.diagnostic(`${metrics.examples} labelled decisions, loss ${metrics.trainingLossBefore.toFixed(4)} → ${metrics.trainingLossAfter.toFixed(4)}`)

  await t.test('ranks offered project and help actions', () => {
    const planner = loadRecoveryPlanner(weights)
    const distant = candidate('forage_berries_4', 12.25, 'sweet_berries')
    const reachable = candidate('forage_berries_5', 2.65, 'sweet_berries')
    assert.equal(planner(project(1, [distant, reachable])), reachable.id)
    assert.equal(planner(project(1, [{ ...reachable, id: distant.id }, { ...distant, id: reachable.id }])), distant.id)
    assert.equal(planner(project(1, [distant, store], 2)), store.id)
    assert.equal(planner(help(2)), gather.id)
    assert.equal(planner(project(1, [])), undefined)
    const failed = { ...reachable, failedRecently: true, triedRecently: true }
    assert.equal(planner(project(1, [failed, distant])), distant.id)
    assert.equal(planner(project(1, [failed])), failed.id)
  })

  await t.test('resumes from saved weights and rejects an incompatible checkpoint', () => {
    const initial = readRecoveryCheckpoint(weights)
    const resumed = join(directory, 'resumed.json')
    train(input, resumed, 1, weights)
    assert.equal(readRecoveryCheckpoint(resumed).updates, initial.updates + metrics.examples)
    const invalid = join(directory, 'invalid.json')
    writeFileSync(invalid, JSON.stringify({ ...initial, features: initial.features.slice(1) }))
    assert.throws(() => loadRecoveryPlanner(invalid), /Incompatible recovery model checkpoint/)
  })
})

test('a demonstrated switch raises the alternative above a previously preferred route', () => {
  const network = initializeNetwork(2, 4, seededRandom(42))
  const actions = [[1, 0], [0, 1]].sort((a, b) => scoreRecoveryAction(network, b) - scoreRecoveryAction(network, a))
  const [route, alternative] = actions
  assert.ok(scoreRecoveryAction(network, route) >= scoreRecoveryAction(network, alternative))
  for (let i = 0; i < 50; i++) trainPreference(network, alternative, [route], 0.03)
  assert.ok(scoreRecoveryAction(network, alternative) > scoreRecoveryAction(network, route))
})

test('route probes supply outcome labels while successful recovery choices supply preferences', t => {
  const directory = mkdtempSync(join(tmpdir(), 'minecraft-route-data-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const request = help(1)
  const switched = { ...request, candidates: [{ ...explore, failedRecently: true }, gather] }
  writeEpisode(directory, 'probe-recovery', 'development', [
    { ...transition(request, explore, 'succeeded'), routeProbe: true },
    { ...transition(request, explore, 'failed'), routeProbe: true },
    transition(switched, gather, 'succeeded', { ...switched.before, inventory: { oak_log: 1 } }),
  ], 'rule_based')
  const { examples } = loadTrainingData([directory], true)
  assert.deepEqual(examples.map(row => row.target), [1, 0, 1])
  assert.deepEqual(examples.map(row => row.alternatives?.length ?? 0), [0, 0, 1])
})
