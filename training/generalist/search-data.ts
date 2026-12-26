import assert from 'node:assert/strict'
import { closeSync, openSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { featureMenu } from '../../src/generalist.ts'
import { createOnlineLearner, readOnlineCheckpoint } from '../../src/online-learner.ts'
import { runWorkshop } from '../workshop.ts'
import { searchCases, searchTeacher } from './search.ts'

const dir = process.argv[2]
const fd = openSync(join(dir, 'search.jsonl'), 'wx')
const initial = readOnlineCheckpoint(join(dir, 'candidate.json'))
const model = createOnlineLearner(initial, { learn: false, rules: 'full' })
let teacherRows = 0, corrections = 0, searches = 0
for (const { spec } of searchCases('train')) {
  const group = String(spec.seed)
  const result = runWorkshop(spec, searchTeacher, row => {
    const y = row.candidates.findIndex(c => c.id === row.selected)
    writeSync(fd, JSON.stringify({ x: featureMenu(row), y, group, source: 'search' }) + '\n')
    teacherRows++
    if (row.selected.startsWith('explore_')) searches++
  })
  assert.ok(result.success)
  model.resetContext()
  let deviations = 0
  runWorkshop(spec, c => {
    if (deviations === 8) return
    const chosen = model.choose(c)
    const expected = searchTeacher(c)
    const y = c.candidates.findIndex(x => x.id === expected)
    const x = featureMenu(c)
    if (chosen && y >= 0 && model.eligible(c).some(a => a.id === expected)) {
      const actual = x[c.candidates.findIndex(a => a.id === chosen)]
      // No artificial penalty for choosing an equivalent direction.
      if (x[y].some((v, i) => v !== actual[i])) {
        writeSync(fd, JSON.stringify({ x, y, group, source: 'correction' }) + '\n')
        deviations++
        corrections++
      }
    }
    return chosen
  }, row => model.observe(row))
}
closeSync(fd)
assert.deepEqual(model.snapshot(), initial)
console.log({ teacherRows, searches, corrections })
