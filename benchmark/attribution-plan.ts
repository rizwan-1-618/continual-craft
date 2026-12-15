import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { Coordinates, EvaluationControls } from '../src/benchmark-protocol.ts'
import { readOnlineCheckpoint, type OnlineCheckpoint } from '../src/online-learner.ts'
import { courseFor, interventionCommands, setupCommands } from './scenarios.ts'
import { hash, json } from './evidence.ts'

// The first six arms cross two movement goals and three selectors. The last
// replaces only the weight vectors, keeping General's retrieval examples.
export const arms = {
  base: { rules: 'legacy', verifiedAccess: false },
  navigation: { rules: 'legacy', verifiedAccess: true },
  retry: { rules: 'retry', verifiedAccess: false },
  navRetry: { rules: 'retry', verifiedAccess: true },
  rules: { rules: 'full', verifiedAccess: false },
  combined: { rules: 'full', verifiedAccess: true },
  weights: { rules: 'full', verifiedAccess: true },
} as const satisfies Record<string, EvaluationControls>
export type Arm = keyof typeof arms
export const armNames = Object.keys(arms) as Arm[]
export const ports = [25571, 25572, 25573]
export const budgetSeconds = 150

export function swapWeights(base: OnlineCheckpoint, source: OnlineCheckpoint) {
  const out = structuredClone(base)
  const vectors = (x: OnlineCheckpoint) => [...x.recurrent, ...x.heads, x.value, x.policy]
  assert.deepEqual(base.features, source.features)
  const next = vectors(source)
  for (const [i, vector] of vectors(out).entries()) {
    assert.equal(vector.w.length, next[i].w.length)
    vector.w = next[i].w.slice()
  }
  return out
}

export function models(root: string) {
  const general = join(root, '.learning/general-model.json')
  const revised = join(root, '.learning/general-revised.json')
  const report = json<{ candidate: string; revision: string }>(join(root, 'benchmark/results/revision/training.json'))
  assert.equal(hash(general), report.candidate)
  assert.equal(hash(revised), report.revision)
  const base = readOnlineCheckpoint(general)
  assert.equal(base.orderProfile, undefined)
  return { base, weights: swapWeights(base, readOnlineCheckpoint(revised)),
    generalHash: report.candidate, revisionHash: report.revision }
}

const scenarios = ['berry_patch_moved', 'table_moved', 'stock_advanced'] as const
const seeds = [601, 602, 603, 604, 606, 605]
export function fixture(seed: number) {
  const index = seeds.indexOf(seed)
  assert.ok(index >= 0)
  const second = index >= 3
  const direction = second ? -1 : 1
  const scenario = scenarios[index % 3]
  const task = scenario === 'berry_patch_moved' ? 'berry_harvest' : 'wooden_tools'
  const xyz = (x: number, z: number): Coordinates => [direction * x, 80, z]
  const patch = (sign: number) => task === 'berry_harvest'
    ? [3, 6, 9].flatMap(x => (second ? [-8, -11] : [8, 11]).map(z => xyz(sign * x, z))) : []
  const course = { ...courseFor(seed, task), direction, chest: second ? xyz(3, -2) : xyz(2, 3),
    table: second ? xyz(2, 2) : xyz(2, -2), alternate: second ? xyz(6, -4) : xyz(5, 4),
    requester: second ? xyz(12, 2) : xyz(11, -2), berryPatch: patch(-1), alternateBerryPatch: patch(1) }
  const commands = [setupCommands(course), interventionCommands(scenario, course)]
  const fixtureHash = createHash('sha256').update(JSON.stringify(commands)).digest('hex')
  return { trial: { seed, task: course.task, scenario, policy: 'online' as const }, course, fixtureHash }
}

// Reverse order within each task pair and rotate the starting arm across tasks.
export const plan = armNames.flatMap((_, round) => seeds.map((seed, i) => {
  const slot = i < 3 ? round : armNames.length - 1 - round
  const arm = armNames[(slot + 2 * (i % 3)) % armNames.length]
  const id = String(1 + round * seeds.length + i).padStart(2, '0') + '-' + seed + '-' + arm
  return { id, arm, controls: arms[arm], ...fixture(seed) }
}))
