import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { createOnlineLearner, readOnlineCheckpoint } from '../src/online-learner.ts'
import { pythonPolicy } from '../src/python-bridge.ts'
import { demonstrations, buildingCases } from './building.ts'
import { productionCases } from './generalist/tasks.ts'
import { searchCases, searchTeacher } from './generalist/search.ts'
import { runWorkshop } from './workshop.ts'
import type { TrainingTransition } from '../src/training-data.ts'

const [base, output] = process.argv.slice(2)
const fixed = demonstrations([...productionCases('validation').filter(r => ['combined','setup','retry'].includes(r.condition)).slice(0, 8),
  ...buildingCases('validation', 'sticks').slice(0, 4)])
for (const r of searchCases('validation').slice(0, 4)) {
  const rows: TrainingTransition[] = []
  runWorkshop(r.spec, searchTeacher, row => rows.push(row))
  fixed.push(rows)
}
function diff(a: any, b: any): number {
  if (typeof a === 'number') return Math.abs(a - b)
  if (!a || typeof a !== 'object') { assert.equal(a, b); return 0 }
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort())
  return Object.keys(a).reduce((m, k) => Math.max(m, diff(a[k], b[k])), 0)
}
const report = []
for (const file of ['v3-search', 'search-candidate']) for (const [learn, recentMemory] of [[false, false], [true, false], [true, true]]) {
  const state = readOnlineCheckpoint(join(base, file + '.json'))
  const ts = createOnlineLearner(state, { learn, recentMemory })
  const py = await pythonPolicy(state, { learn, recentMemory })
  let decisions = 0, scores = 0, maxError = 0, mismatches = 0
  try {
    for (const [i, episode] of fixed.entries()) {
      ts.resetContext()
      await py.reset()
      for (const row of episode) {
        const reply = await py.decide(row)
        const allowed = ts.eligible(row).map(a => a.id)
        assert.deepEqual(reply.rows.filter(x => x.eligible).map(x => x.id), allowed)
        if ((reply.selected ?? undefined) !== ts.choose(row)) mismatches++
        decisions++
        for (const [j, a] of row.candidates.entries()) {
          const old = ts.explain(row, a)
          maxError = Math.max(maxError, Math.abs(old.total - reply.rows[j].score),
            Math.abs(old.recallBonus - reply.rows[j].recall))
          scores++
        }
        const source = i % 2 ? 'self' : 'demonstration'
        ts.observe(row, source)
        await py.observe(row, source)
      }
    }
    const saved = (await py.snapshot()).base
    const expected = ts.snapshot()
    const stateError = diff(expected, saved)
    const memoryError = diff(expected.memory, saved.memory)
    const changedSlots = expected.memory.filter((v, i) => JSON.stringify(v) !== JSON.stringify(state.memory[i])).length
    if (recentMemory) assert.ok(changedSlots > 0)
    const summary = { file, learn, recentMemory, changedSlots, decisions, scores, mismatches, maxError, stateError, memoryError }
    console.log(summary)
    report.push(summary)
    assert.equal(mismatches, 0)
    assert.ok(maxError < 1e-8 && stateError < 1e-8)
  } finally { py.close() }
}
writeFileSync(join(output, 'parity.json'), JSON.stringify(report, null, 2) + '\n')
