import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import {
  createOnlineLearner, defaultOnlineCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint,
} from '../src/online-learner.ts'
import { loadDevelopmentEpisodes } from './dataset.ts'

const { values } = parseArgs({ options: {
  input: { type: 'string', multiple: true },
  output: { type: 'string', default: defaultOnlineCheckpoint },
  resume: { type: 'string' },
  demonstrations: { type: 'boolean', default: false },
} })

const { episodes, skippedFiles } = loadDevelopmentEpisodes(values.input ?? ['.benchmark'])
const initial = values.resume ? readOnlineCheckpoint(values.resume) : undefined
const learner = createOnlineLearner(initial)
for (const { header, rows } of episodes) {
  learner.resetContext()
  const source = values.demonstrations && header.policy === 'rule_based' ? 'demonstration' : 'recording'
  for (const row of rows) learner.observe(row, source)
}
const checkpoint = learner.snapshot()
if (checkpoint.updates === (initial?.updates ?? 0)) throw new Error('No completed development actions found')
const output = resolve(values.output)
mkdirSync(dirname(output), { recursive: true })
saveOnlineCheckpoint(output, checkpoint)
console.log(JSON.stringify({ output, episodes: episodes.length, skippedFiles, demonstrations: values.demonstrations,
  previousUpdates: initial?.updates ?? 0, updates: checkpoint.updates, memory: checkpoint.memory.length }, null, 2))
