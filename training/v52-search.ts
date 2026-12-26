// Transfer check on test-only teacher trajectories. In this simulator the
// reveal counter advances on every heading. Keep exact and set-valued labels.
import assert from 'node:assert/strict'
import { featureMenu } from '../src/generalist.ts'
import { searchCases, searchTeacher } from './generalist/search.ts'
import { runWorkshop } from './workshop.ts'

for (const { spec } of [...searchCases('test'), ...searchCases('test', true)]) {
  const result = runWorkshop(spec, searchTeacher, row => {
    const y = row.candidates.findIndex(a => a.id === row.selected)
    const { before, after, phase, segment, objective } = row
    const item = row.candidates[y].produces
    const gain = !!item && (after.inventory[item] ?? 0) > (before.inventory[item] ?? 0)
    const deposit = row.selected === 'store_' + objective.item && before.stocked !== null && after.stocked !== null &&
      after.stocked > before.stocked && (before.inventory[objective.item] ?? 0) > (after.inventory[objective.item] ?? 0)
    process.stdout.write(JSON.stringify({ group: String(spec.seed), segment: [segment, phase, objective.item, objective.quantity],
      x: featureMenu(row), y, feedback: [Number(row.outcome === 'failed'), Number(gain), Number(deposit)] }) + '\n')
  })
  assert.ok(result.success)
}
