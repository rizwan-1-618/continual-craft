import type { FieldEvent, FieldOptions } from './gameplay.ts'
import type { Product } from './recipes.ts'
import type { TrainingTransition } from './training-data.ts'

export const benchmarkPolicies = ['replan', 'checkpoint', 'checkpoint_memory', 'rule_based', 'learned', 'online'] as const
export type BenchmarkPolicy = typeof benchmarkPolicies[number]
export type Coordinates = [number, number, number]
export const benchmarkHelp = { message: 'bring me one oak log', kind: 'deliver', item: 'oak_log', quantity: 1 } as const

export type EvaluationControls = { rules: 'legacy' | 'retry' | 'full'; verifiedAccess: boolean }

export type FieldExperiment = FieldOptions & { product?: Product; reserveMaterials?: boolean }

export type BenchmarkBotConfig = {
  experiment?: FieldExperiment
  agentName?: string
  port: number
  policy: BenchmarkPolicy
  goal: string
  stock: { chest: Coordinates; item: string; quantity: number }
  memoryFile: string
  learnRepairs: boolean
  recordTraining?: boolean
  probeRoute?: 'north' | 'east' | 'south' | 'west'
  checkpointPath?: string
  online?: { split: 'development' | 'evaluation'; path: string; controls?: EvaluationControls; pythonHead?: string }
}

export function usesOpenAIPlanner(policy: BenchmarkPolicy) {
  return policy === 'replan' || policy === 'checkpoint' || policy === 'checkpoint_memory'
}

export type BenchmarkEvent =
  | { type: 'field_observation'; detail: FieldEvent }
  | { type: 'field_choice'; selected?: string; choices: { id: string; eligible: boolean; score: number; recall: number }[] }
  | { type: 'evaluation_controls'; rules: EvaluationControls['rules']; verifiedAccess: boolean; recheckStock: boolean }
  | { type: 'ready' | 'model_call' | 'first_deposit' | 'help_accepted' | 'help_finished' | 'death' | 'quiescent' }
  | { type: 'action'; phase: 'project' | 'help'; id: string; result: string; success: boolean; produced?: number }
  | { type: 'decision'; phase: 'project' | 'help'; durationMs: number }
  | { type: 'training_transition'; transition: TrainingTransition }
  | { type: 'help_handoff'; item: string; quantity: number }
  | { type: 'resumed'; changes?: object; rememberedRepairs?: string[] }
  | { type: 'repair_verified'; repair: string }
  | { type: 'stopped' | 'help_failed'; reason: string }

export function sendBenchmarkEvent(event: BenchmarkEvent) {
  if (process.env.PHASE4_CONFIG && process.connected && process.send) process.send(event)
}
