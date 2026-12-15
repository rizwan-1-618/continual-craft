import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defaultOnlineCheckpoint, newOnlineCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint } from '../src/online-learner.ts'
import type { TrainingEpisode } from '../src/training-data.ts'

function fingerprint(path: string) {
  const { updates } = readOnlineCheckpoint(path)
  return { updates, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') }
}

// The bot may write only its trial's private copy. Never advance a batch
// from a cancelled or broken run, and never write into a source checkpoint.
export function onlineBatch(root: string, batch: string, split: TrainingEpisode['split'], source?: string) {
  const path = resolve(root, source ?? defaultOnlineCheckpoint)
  const fresh = source === undefined && split === 'development' && !existsSync(path)
  let current = join(batch, 'online-initial.json')
  saveOnlineCheckpoint(current, fresh ? newOnlineCheckpoint() : readOnlineCheckpoint(path))
  const initial = fingerprint(current)
  return {
    initial,
    start(directory: string) {
      const path = join(directory, 'online-model.json')
      copyFileSync(current, path)
      const before = fingerprint(path)
      return {
        config: { split, path }, before,
        finish(status: TrainingEpisode['status']) {
          const after = fingerprint(path)
          if (split === 'evaluation' && after.sha256 !== initial.sha256) throw new Error('Online evaluation modified its checkpoint')
          if (split === 'development' && status !== 'error' && status !== 'cancelled') current = path
          return after
        },
      }
    },
  }
}
