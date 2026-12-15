export const trainingDataVersion = 1
export const progressHorizon = 3

export type TrainingPhase = 'project' | 'help'
export type TrainingObjective = { item: string; quantity: number }
export type TrainingObservation = {
  inventory: Record<string, number>
  health: number
  hunger: number
  stocked: number | null
}
export type TrainingCandidate = {
  id: string
  produces?: string
  withinReach?: boolean
  usesCraftingTable?: boolean
  distance?: number
  triedRecently: boolean
  failedRecently: boolean
}
type BlockStatus = 'present' | 'missing' | 'untracked' | 'unobserved'

export type DecisionContext = {
  segment: number
  phase: TrainingPhase
  objective: TrainingObjective
  before: TrainingObservation
  tableVisible: boolean
  chestVisible: boolean
  nearbyHostiles: number
  recovery?: { craftingTable: BlockStatus; supplyChest: BlockStatus; berrySource?: BlockStatus; returned: boolean }
  candidates: TrainingCandidate[]
}

export type TrainingDecision = DecisionContext & { selected: string; routeProbe?: boolean }

export type TrainingTransition = TrainingDecision & {
  outcome: 'succeeded' | 'failed' | 'cancelled'
  after: TrainingObservation
}

export type TrainingEpisode = {
  type: 'episode'
  version: typeof trainingDataVersion
  id: string
  split: 'development' | 'evaluation'
  seed: number
  task: string
  scenario: string
  policy: string
  model: string | null
  recoveryCheckpoint?: { sha256: string; updates: number }
  onlineCheckpoint?: { sha256: string; updates: number }
  status: 'joint_success' | 'deadline' | 'agent_stopped' | 'error' | 'cancelled'
}
