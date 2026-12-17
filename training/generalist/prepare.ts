import { closeSync, openSync, writeFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { featureMenu, generalFeatures } from '../../src/generalist.ts'
import { buildingCases, buildingTeacher } from '../building.ts'
import { runWorkshop } from '../workshop.ts'
import { productionCases } from './tasks.ts'
import { labels, readData, type Example, type Rule, type Task } from './inventory.ts'

const dir = process.argv[2]
const reserve = process.argv[3] === '--quantities'
if (process.argv[3] && !reserve) throw new Error('Expected --quantities or no flag')
if (!dir) throw new Error('Pass an empty output directory')
const fd = openSync(join(dir, 'train.jsonl'), 'wx')
const counts: Record<string, number> = {}
function save(row: Example) {
  if (!row.x[row.y] || row.x.length < 2) throw new Error('Missing teacher choice')
  counts[row.source] = (counts[row.source] ?? 0) + 1
  writeSync(fd, JSON.stringify(row) + '\n')
}
const book = readData<Rule[]>('book')
const rejected: string[] = []
for (const task of readData<Task[]>('train-tasks')) {
  const demo = labels(task, book, reserve)
  if (!demo) rejected.push(task.id)
  else demo.forEach(save)
}
for (const { spec } of [...productionCases('train'), ...buildingCases('train', 'sticks'), ...buildingCases('train', 'slabs')]) {
  const result = runWorkshop(spec, buildingTeacher, row => {
    save({ source: spec.resources ? 'production' : 'building', group: String(spec.seed),
      x: featureMenu(row), y: row.candidates.findIndex(a => a.id === row.selected) })
  })
  if (!result.success) throw new Error('Failed demonstration ' + spec.seed)
}
closeSync(fd)
const report = { features: generalFeatures, counts, rejected, ...(reserve ? { reserve } : {}) }
writeFileSync(join(dir, 'data.json'), JSON.stringify(report, null, 2) + '\n')
console.log(counts, { rejected })
