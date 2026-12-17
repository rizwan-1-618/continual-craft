// Reconstruct the controller state that produced the original V5 stream.
// Keep every event and preserve indices for the recurrent outcome labels.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createActionFilter } from '../src/online-learner.ts'
import type { TrainingTransition } from '../src/training-data.ts'

const filter = createActionFilter('full')
let group: number | undefined
for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
  const row = JSON.parse(line) as TrainingTransition & { group: number }
  if (group !== row.group) filter.reset()
  group = row.group
  const eligible = filter.eligible(row).map(a => a.id)
  assert.ok(eligible.includes(row.selected))
  process.stdout.write(JSON.stringify({ ...row, eligible }) + '\n')
  filter.observe(row)
}
