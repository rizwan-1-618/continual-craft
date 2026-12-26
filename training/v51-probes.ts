import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { wire } from '../src/python-bridge.ts'
import { context, attempt, routes } from './junctions.ts'

const probes = []
const ids = [...routes, 'explore_west']
for (let site = 0; site < 3; site++) for (const item of ['brick_slab', 'bookshelf', 'purple_dye']) {
  for (let rotation = 0; rotation < 4; rotation++) {
    const candidates = [...ids.slice(rotation), ...ids.slice(0, rotation)].map(id =>
      ({ id, distance: 14, triedRecently: false, failedRecently: false }))
    const c = { ...context(), candidates, objective: { item, quantity: 1 } }
    probes.push({ rows: ids.map(a => wire(attempt(c, a, false), 'new-' + site)) })
  }
}
writeFileSync(join(process.argv[2], 'four.json'), JSON.stringify(probes))
