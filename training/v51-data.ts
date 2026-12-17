// Attach outcomes to the existing demonstration menus. Never infer trajectories
// from correction examples, which can skip an arbitrary number of actions.
import { closeSync, openSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { featureMenu } from '../src/generalist.ts'
import { buildingCases, buildingTeacher } from './building.ts'
import { productionCases } from './generalist/tasks.ts'
import { searchCases, searchTeacher } from './generalist/search.ts'
import { runWorkshop } from './workshop.ts'

for (const split of ['train', 'validation'] as const) {
  const file = openSync(join(process.argv[2], split + '-events.jsonl'), 'wx')
  for (const { spec } of [...productionCases(split), ...searchCases(split),
    ...buildingCases(split, 'sticks'), ...buildingCases(split, 'slabs')]) {
    const result = runWorkshop(spec, spec.reveal ? searchTeacher : buildingTeacher, row => {
      const y = row.candidates.findIndex(a => a.id === row.selected)
      const { produces } = row.candidates[y]
      const { before, after, outcome, segment, phase, objective } = row
      const gain = !!produces && (after.inventory[produces] ?? 0) > (before.inventory[produces] ?? 0)
      const deposit = row.selected === 'store_' + objective.item && before.stocked !== null && after.stocked !== null &&
        after.stocked > before.stocked && (before.inventory[objective.item] ?? 0) > (after.inventory[objective.item] ?? 0)
      writeSync(file, JSON.stringify({ group: String(spec.seed), segment: [segment, phase, objective.item, objective.quantity],
        x: featureMenu(row), y, feedback: [Number(outcome === 'failed'), Number(gain), Number(deposit)] }) + '\n')
    })
    if (!result.success) throw Error('Teacher failed on ' + spec.seed)
  }
  closeSync(file)
}
