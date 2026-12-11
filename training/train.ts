import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { trainingDataVersion } from '../src/training-data.ts'
import { trainingFeatureNames } from '../src/training-features.ts'
import { loadTrainingData, progressHorizon } from './dataset.ts'
import { initializeNetwork, matchesNetworkShape, seededRandom, trainExample, trainingLoss, type RecoveryNetwork } from './network.ts'

const checkpointVersion = 1
const hiddenUnits = 16
const learningRate = 0.03

type Checkpoint = {
  version: number
  dataVersion: number
  features: string[]
  horizon: number
  updates: number
  network: RecoveryNetwork
}

function readCheckpoint(path: string): Checkpoint {
  let record: Partial<Checkpoint> | null
  try {
    record = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error(`Could not read checkpoint ${path}`)
  }
  if (record?.version !== checkpointVersion || record.dataVersion !== trainingDataVersion || record.horizon !== progressHorizon ||
    !Array.isArray(record.features) || record.features.length !== trainingFeatureNames.length ||
    !trainingFeatureNames.every((feature, index) => record.features?.[index] === feature) ||
    typeof record.updates !== 'number' || !Number.isSafeInteger(record.updates) || record.updates < 0 ||
    !matchesNetworkShape(record.network, trainingFeatureNames.length, hiddenUnits)) {
    throw new Error(`Incompatible recovery model checkpoint ${path}`)
  }
  return { version: record.version, dataVersion: record.dataVersion, features: record.features,
    horizon: record.horizon, updates: record.updates, network: record.network }
}

function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string', multiple: true, default: ['.benchmark'] },
    output: { type: 'string', default: '.learning/recovery-model.json' },
    resume: { type: 'string' },
    epochs: { type: 'string', default: '25' },
    seed: { type: 'string', default: '42' },
  } })
  const epochs = Number(values.epochs)
  const seed = Number(values.seed)
  if (!Number.isSafeInteger(epochs) || epochs < 1 || epochs > 1_000) throw new Error('Use 1 to 1000 epochs')
  if (!Number.isSafeInteger(seed) || seed < 0 || seed >= 2 ** 32) throw new Error('Use a nonnegative 32-bit seed')

  const input = values.input ?? ['.benchmark']
  const { examples, episodeIds, skippedFiles, censoredDecisions } = loadTrainingData(input)
  if (!examples.length) throw new Error('No labelled development decisions found. Record benchmark data with --record-training first.')
  const source = values.resume ? readCheckpoint(resolve(values.resume)) : undefined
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
      const { features, target } = examples[index]
      trainExample(network, features, target, learningRate)
    }
  }
  const after = meanLoss()
  const updates = (source?.updates ?? 0) + epochs * examples.length
  if (!Number.isFinite(before) || !Number.isFinite(after) || !Number.isSafeInteger(updates) ||
    !matchesNetworkShape(network, trainingFeatureNames.length, hiddenUnits)) throw new Error('Training produced invalid weights or loss')

  const positive = examples.filter(example => example.target === 1).length
  const metrics = { episodes: episodeIds.length, skippedFiles, censoredDecisions, examples: examples.length,
    positives: positive, negatives: examples.length - positive, epochs, seed, learningRate,
    trainingLossBefore: before, trainingLossAfter: after }
  const checkpoint: Checkpoint = { version: checkpointVersion, dataVersion: trainingDataVersion,
    features: trainingFeatureNames, horizon: progressHorizon, updates, network }
  const output = resolve(values.output ?? '.learning/recovery-model.json')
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
