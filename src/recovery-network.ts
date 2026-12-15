export type RecoveryNetwork = {
  inputWeights: number[][]
  hiddenBias: number[]
  outputWeights: number[]
  outputBias: number
}

export function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0
    return state / 2 ** 32
  }
}

export function initializeNetwork(inputs: number, units: number, random: () => number): RecoveryNetwork {
  const inputScale = Math.sqrt(6 / (inputs + units))
  const outputScale = Math.sqrt(6 / (units + 1))
  return {
    inputWeights: Array.from({ length: units }, () => Array.from({ length: inputs }, () => (2 * random() - 1) * inputScale)),
    hiddenBias: Array<number>(units).fill(0),
    outputWeights: Array.from({ length: units }, () => (2 * random() - 1) * outputScale),
    outputBias: 0,
  }
}

function dot(weights: number[], values: number[]) {
  return weights.reduce((sum, weight, index) => sum + weight * values[index], 0)
}

function forward(network: RecoveryNetwork, features: number[]) {
  const hidden = network.inputWeights.map((weights, unit) => Math.tanh(dot(weights, features) + network.hiddenBias[unit]))
  const score = dot(network.outputWeights, hidden) + network.outputBias
  return { hidden, score }
}

export function scoreRecoveryAction(network: RecoveryNetwork, features: number[]) {
  return forward(network, features).score
}

export function trainingLoss(network: RecoveryNetwork, features: number[], target: number) {
  const { score } = forward(network, features)
  return Math.max(score, 0) - score * target + Math.log1p(Math.exp(-Math.abs(score)))
}

export function trainExample(network: RecoveryNetwork, features: number[], target: number, rate: number) {
  const { hidden, score } = forward(network, features)
  const outputError = 1 / (1 + Math.exp(-score)) - target
  applyGradient(network, features, hidden, outputError, network.outputWeights, rate)
}

function applyGradient(network: RecoveryNetwork, features: number[], hidden: number[], outputError: number, outputWeights: number[], rate: number) {
  for (const [unit, activation] of hidden.entries()) {
    const hiddenError = outputError * outputWeights[unit] * (1 - activation ** 2)
    const weights = network.inputWeights[unit]
    for (const [input, value] of features.entries()) weights[input] -= rate * hiddenError * value
    network.hiddenBias[unit] -= rate * hiddenError
    network.outputWeights[unit] -= rate * outputError * activation
  }
  network.outputBias -= rate * outputError
}

// Rank a successful demonstration above the strongest competing action in the same state.
export function trainPreference(network: RecoveryNetwork, chosen: number[], alternatives: number[][], rate: number) {
  const preferred = forward(network, chosen)
  let rival: { features: number[]; hidden: number[]; score: number } | undefined
  for (const features of alternatives) {
    const prediction = forward(network, features)
    if (!rival || prediction.score > rival.score) rival = { features, ...prediction }
  }
  if (!rival) return
  const error = 1 / (1 + Math.exp(preferred.score - rival.score))
  const outputWeights = [...network.outputWeights]
  applyGradient(network, chosen, preferred.hidden, -error, outputWeights, rate)
  applyGradient(network, rival.features, rival.hidden, error, outputWeights, rate)
}

export function matchesNetworkShape(value: unknown, inputs: number, units: number): value is RecoveryNetwork {
  const model = value as RecoveryNetwork | null
  const vector = (values: unknown, size: number): values is number[] => Array.isArray(values) &&
    values.length === size && values.every(value => typeof value === 'number' && Number.isFinite(value))
  return Boolean(model && Array.isArray(model.inputWeights) && model.inputWeights.length === units &&
    model.inputWeights.every(weights => vector(weights, inputs)) && vector(model.hiddenBias, units) &&
    vector(model.outputWeights, units) && Number.isFinite(model.outputBias))
}
