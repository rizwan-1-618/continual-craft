import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { completeMemory, createOnlineLearner, readOnlineCheckpoint, saveOnlineCheckpoint, type OnlineCheckpoint } from './online-learner.ts'
import { pythonPolicy } from './python-bridge.ts'
import type { DecisionContext, TrainingTransition } from './training-data.ts'

export type Settings = {
  projects: boolean; frozen: boolean; recentMemory?: boolean; production?: boolean; boundedSearch?: boolean
  python?: boolean; pythonHead?: boolean; maskChoices?: boolean; duration?: number; seed?: string; fieldFixes?: boolean
  earnedMemory?: boolean
}

export function siteKey(world: string, dimension: string, position: { x: number; y: number; z: number }) {
  return [world, dimension, ...[position.x, position.y, position.z].map(v => Math.floor(v / 8))].join('/')
}

// A rename covers one file. Check both fingerprints before using a live
// pair so an interrupted save cannot silently mix generations.
function pairHashes(folder: string, prefix: 'open' | 'initial') {
  const hash = (part: string) => createHash('sha256')
    .update(readFileSync(join(folder, prefix + '-' + part + '.json'))).digest('hex')
  return { base: hash('model'), head: hash('head') }
}

export function verifySessionPair(folder: string) {
  const file = join(folder, 'open-pair.json')
  const expected = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : pairHashes(folder, 'initial')
  const actual = pairHashes(folder, 'open')
  if (actual.base !== expected.base || actual.head !== expected.head)
    throw Error('Checkpoint pair mismatch or missing manifest. Verify both files against the session replay.')
}

export async function sessionPolicy(folder: string, settings: Settings, start: 'open' | 'initial') {
  if (start === 'open' && settings.pythonHead) verifySessionPair(folder)
  const initial = readOnlineCheckpoint(join(folder, start + '-model.json'))
  const options = { boundedSearch: settings.boundedSearch, learn: !settings.frozen,
    reserveMaterials: settings.projects, recentMemory: settings.recentMemory }
  const memory = settings.earnedMemory ? completeMemory : {}
  const py = settings.python ? await pythonPolicy(initial, { ...options, earnedMemory: settings.earnedMemory,
    maskChoices: settings.maskChoices ?? (start === 'open'),
    head: settings.pythonHead ? join(folder, start + '-head.json') : undefined }) : undefined
  const ts = py ? undefined : createOnlineLearner(initial, { ...options, ...memory })
  async function snapshot(): Promise<{ base: OnlineCheckpoint; head?: unknown }> {
    return py ? py.snapshot() : { base: ts!.snapshot() }
  }
  return {
    snapshot,
    close() { py?.close() },
    reset() { return py ? py.reset() : ts!.resetContext() },
    async decide(c: DecisionContext, site?: string) {
      if (py) {
        const { selected, rows } = await py.decide(c, site)
        return { selected: selected ?? undefined, scores: rows, forced: rows.filter(x => x.eligible).length === 1 }
      }
      const selected = ts!.choose(c)
      const eligible = new Set(ts!.eligible(c).map(x => x.id))
      const scores = c.candidates.map(x => ({ id: x.id, eligible: eligible.has(x.id), ...ts!.explain(c, x) }))
      return { selected, scores, forced: eligible.size === 1 }
    },
    async observe(row: TrainingTransition, site?: string) {
      if (py) return py.observe(row, 'self', site)
      ts!.observe(row)
      return ts!.snapshot().updates
    },
    async save() {
      if (settings.frozen || start === 'initial') return
      const { base, head } = await snapshot()
      if (head) {
        const file = join(folder, 'open-head.json')
        writeFileSync(file + '.tmp', JSON.stringify(head) + '\n', { mode: 0o600 })
        renameSync(file + '.tmp', file)
      }
      saveOnlineCheckpoint(join(folder, 'open-model.json'), base)
      if (head) {
        const file = join(folder, 'open-pair.json')
        writeFileSync(file + '.tmp', JSON.stringify(pairHashes(folder, 'open')) + '\n', { mode: 0o600 })
        renameSync(file + '.tmp', file)
      }
    },
  }
}
