import type { TrainingTransition } from './training-data.ts'

export const benchmarkPolicies = ['replan', 'checkpoint', 'checkpoint_memory', 'rule_based'] as const
export type BenchmarkPolicy = typeof benchmarkPolicies[number]
export type Coordinates = [number, number, number]
export const benchmarkHelp = { message: 'bring me one oak log', kind: 'deliver', item: 'oak_log', quantity: 1 } as const

export type BenchmarkBotConfig = {
  port: number
  policy: BenchmarkPolicy
  goal: string
  stock: { chest: Coordinates; item: string; quantity: number }
  memoryFile: string
  learnRepairs: boolean
  recordTraining?: boolean
}

export type BenchmarkEvent =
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
