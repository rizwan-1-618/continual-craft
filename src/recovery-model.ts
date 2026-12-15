import { readFileSync } from 'node:fs'
import { matchesNetworkShape, scoreRecoveryAction, type RecoveryNetwork } from './recovery-network.ts'
import { progressHorizon, trainingDataVersion, type DecisionContext } from './training-data.ts'
import { trainingFeatureNames, trainingFeatures } from './training-features.ts'

export const checkpointVersion = 1
export const hiddenUnits = 16
export const defaultRecoveryCheckpoint = '.learning/recovery-model.json'

export type RecoveryCheckpoint = {
  version: number
  dataVersion: number
  features: string[]
  horizon: number
  updates: number
  network: RecoveryNetwork
}

export function readRecoveryCheckpoint(path: string): RecoveryCheckpoint {
  let record: Partial<RecoveryCheckpoint> | null
  try {
    record = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error(`Could not read recovery checkpoint ${path}`)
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

function chooseRecoveryAction(network: RecoveryNetwork, decision: DecisionContext): string | undefined {
  let best: { id: string; score: number } | undefined
  const available = decision.candidates.filter(candidate => !candidate.failedRecently)
  for (const candidate of available.length ? available : decision.candidates) {
    const score = scoreRecoveryAction(network, trainingFeatures(decision, candidate))
    if (!Number.isFinite(score)) throw new Error('Recovery model returned an invalid action score')
    if (!best || score > best.score) best = { id: candidate.id, score }
  }
  return best?.id
}

export function loadRecoveryPlanner(path: string) {
  const { network } = readRecoveryCheckpoint(path)
  return (decision: DecisionContext) => chooseRecoveryAction(network, decision)
}
