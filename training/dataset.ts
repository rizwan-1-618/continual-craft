import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { trainingDataVersion, type TrainingEpisode, type TrainingObservation, type TrainingTransition } from '../src/training-data.ts'
import { trainingFeatures } from '../src/training-features.ts'

export const progressHorizon = 3
export type TrainingExample = { features: number[]; target: 0 | 1 }

function trainingFiles(path: string): string[] {
  if (statSync(path).isFile()) return [path]
  return readdirSync(path, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const child = join(path, entry.name)
    if (entry.isDirectory()) return trainingFiles(child)
    return entry.isFile() && entry.name === 'training.jsonl' ? [child] : []
  })
}

function parseRow(line: string, file: string, index: number): unknown {
  try {
    return JSON.parse(line)
  } catch {
    throw new Error(`Invalid training JSON in ${file} at line ${index + 1}`)
  }
}

const numericCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0

function isObservation(value: TrainingObservation | undefined) {
  return value && numericCount(value.health) && numericCount(value.hunger) &&
    (value.stocked === null || numericCount(value.stocked)) && value.inventory &&
    typeof value.inventory === 'object' && !Array.isArray(value.inventory) && Object.values(value.inventory).every(numericCount)
}

function madeProgress(row: TrainingTransition) {
  const { before, after, objective } = row
  if (row.outcome !== 'succeeded') return false
  if ((after.inventory[objective.item] ?? 0) > (before.inventory[objective.item] ?? 0)) return true
  if (after.stocked === null) return false
  return before.stocked === null ? row.selected === 'inspect_supply_chest' : after.stocked > before.stocked
}

function progressTarget(rows: TrainingTransition[], start: number): 0 | 1 | undefined {
  const first = rows[start]
  if (first.outcome === 'cancelled') return undefined
  if (first.outcome === 'failed') return 0
  for (let offset = 0; offset < progressHorizon; offset++) {
    const row = rows[start + offset]
    if (!row || row.segment !== first.segment || row.phase !== first.phase || row.objective.item !== first.objective.item ||
      row.objective.quantity !== first.objective.quantity || row.outcome === 'cancelled') return undefined
    if (madeProgress(row)) return 1
  }
  return 0
}

export function loadTrainingData(inputs: string[]) {
  const files = new Set(inputs.flatMap(input => trainingFiles(resolve(input))))
  const episodes = new Set<string>()
  let skippedFiles = 0
  let censoredDecisions = 0
  const examples: TrainingExample[] = []

  for (const file of files) {
    const lines = readFileSync(file, 'utf8').trimEnd().split('\n')
    const header = parseRow(lines[0], file, 0) as TrainingEpisode | null
    if (header?.type !== 'episode' || header.version !== trainingDataVersion || typeof header.id !== 'string' || !header.id ||
      (header.split !== 'development' && header.split !== 'evaluation')) {
      throw new Error(`Unsupported training episode in ${file}`)
    }
    if (header.split !== 'development' || !['joint_success', 'deadline', 'agent_stopped'].includes(header.status) || episodes.has(header.id)) {
      skippedFiles++
      continue
    }
    episodes.add(header.id)
    const rows = lines.slice(1).map((line, index) => {
      const row = parseRow(line, file, index + 1) as (TrainingTransition & { type: string }) | null
      if (row?.type !== 'transition' || !Number.isSafeInteger(row.segment) || row.segment < 1 ||
        !['project', 'help'].includes(row.phase) || !['succeeded', 'failed', 'cancelled'].includes(row.outcome) ||
        !row.objective || typeof row.objective.item !== 'string' || !Number.isSafeInteger(row.objective.quantity) || row.objective.quantity < 1 ||
        !isObservation(row.before) || !isObservation(row.after) || !numericCount(row.nearbyHostiles) ||
        !Array.isArray(row.candidates) || typeof row.selected !== 'string' ||
        !row.candidates.some(candidate => candidate?.id === row.selected)) {
        throw new Error(`Invalid decision in ${file} at line ${index + 2}`)
      }
      return row
    })
    for (const [index, row] of rows.entries()) {
      const target = progressTarget(rows, index)
      if (target === undefined) {
        censoredDecisions++
        continue
      }
      const selected = row.candidates.find(candidate => candidate?.id === row.selected)!
      const features = trainingFeatures(row, selected)
      if (features.some(value => !Number.isFinite(value))) throw new Error(`Invalid features in ${file} at line ${index + 2}`)
      examples.push({ features, target })
    }
  }
  return { examples, episodeIds: [...episodes], skippedFiles, censoredDecisions }
}
