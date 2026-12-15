import { randomUUID } from 'node:crypto'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { progressHorizon, trainingDataVersion } from '../src/training-data.ts'
import { trainingFeatureNames } from '../src/training-features.ts'
import { checkpointVersion, defaultRecoveryCheckpoint, hiddenUnits, readRecoveryCheckpoint, type RecoveryCheckpoint } from '../src/recovery-model.ts'
import { initializeNetwork, matchesNetworkShape, seededRandom, trainExample, trainingLoss, trainPreference } from '../src/recovery-network.ts'
import { loadTrainingData } from './dataset.ts'

const learningRate = 0.03

function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string', multiple: true, default: ['.benchmark'] },
    output: { type: 'string', default: defaultRecoveryCheckpoint },
    resume: { type: 'string' },
    demonstrations: { type: 'boolean', default: false },
    epochs: { type: 'string', default: '25' },
    seed: { type: 'string', default: '42' },
  } })
  const epochs = Number(values.epochs)
  const seed = Number(values.seed)
  if (!Number.isSafeInteger(epochs) || epochs < 1 || epochs > 1_000) throw new Error('Use 1 to 1000 epochs')
  if (!Number.isSafeInteger(seed) || seed < 0 || seed >= 2 ** 32) throw new Error('Use a nonnegative 32-bit seed')

  const input = values.input ?? ['.benchmark']
  const { examples, episodeIds, skippedFiles, censoredDecisions } = loadTrainingData(input, values.demonstrations)
  if (!examples.length) throw new Error('No labelled development decisions found. Record benchmark data with --record-training first.')
  const source = values.resume ? readRecoveryCheckpoint(resolve(values.resume)) : undefined
  const random = seededRandom(seed)
  const network = source?.network ?? initializeNetwork(trainingFeatureNames.length, hiddenUnits, random)
  const meanLoss = () => examples.reduce((total, example) =>
    total + trainingLoss(network, example.features, example.target), 0) / examples.length

  const before = meanLoss()
  const order = examples.map((_, index) => index)
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let index = order.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1))
      const previous = order[index]
      order[index] = order[other]
      order[other] = previous
    }
    for (const index of order) {
      const { features, target, alternatives } = examples[index]
      trainExample(network, features, target, learningRate)
      if (alternatives?.length) trainPreference(network, features, alternatives, learningRate)
    }
  }
  const after = meanLoss()
  const preferences = examples.filter(example => example.alternatives?.length).length
  const updates = (source?.updates ?? 0) + epochs * (examples.length + preferences)
  if (!Number.isFinite(before) || !Number.isFinite(after) || !Number.isSafeInteger(updates) ||
    !matchesNetworkShape(network, trainingFeatureNames.length, hiddenUnits)) throw new Error('Training produced invalid weights or loss')

  const positive = examples.filter(example => example.target === 1).length
  const metrics = { episodes: episodeIds.length, skippedFiles, censoredDecisions, examples: examples.length,
    positives: positive, negatives: examples.length - positive, preferences, epochs, seed, learningRate,
    trainingLossBefore: before, trainingLossAfter: after }
  const checkpoint: RecoveryCheckpoint = { version: checkpointVersion, dataVersion: trainingDataVersion,
    features: trainingFeatureNames, horizon: progressHorizon, updates, network }
  const output = resolve(values.output ?? defaultRecoveryCheckpoint)
  mkdirSync(dirname(output), { recursive: true })
  const temporary = `${output}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, JSON.stringify({ ...checkpoint, episodeIds, metrics }, null, 2) + '\n', { flag: 'wx' })
    renameSync(temporary, output)
  } finally {
    rmSync(temporary, { force: true })
  }
  if (positive === 0 || positive === examples.length) console.warn('Training data contains only one progress outcome.')
  console.log(JSON.stringify({ output, ...metrics }, null, 2))
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Local training failed')
  process.exitCode = 1
}
