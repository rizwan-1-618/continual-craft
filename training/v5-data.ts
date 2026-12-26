import { closeSync, openSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { featureMenu } from '../src/generalist.ts'
import { buildingCases, buildingTeacher } from './building.ts'
import { productionCases } from './generalist/tasks.ts'
import { searchCases, searchTeacher } from './generalist/search.ts'
import { runWorkshop } from './workshop.ts'

const file = openSync(join(process.argv[2], 'validation.jsonl'), 'wx')
for (const { spec } of [...productionCases('validation'), ...searchCases('validation'),
  ...buildingCases('validation', 'sticks'), ...buildingCases('validation', 'slabs')]) {
  const result = runWorkshop(spec, spec.reveal ? searchTeacher : buildingTeacher, row => {
    const y = row.candidates.findIndex(a => a.id === row.selected)
    writeSync(file, JSON.stringify({ group: spec.seed, x: featureMenu(row), y }) + '\n')
  })
  if (!result.success) throw new Error('Invalid teacher trajectory ' + spec.seed)
}
closeSync(file)
