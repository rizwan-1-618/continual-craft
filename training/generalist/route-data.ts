import { closeSync, openSync, writeFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { seededRandom } from '../../src/recovery-network.ts'
import { createRouteMemory, routeFeatures } from '../../src/route-memory.ts'
import { routes } from '../junctions.ts'

// One site and item per stream, with the correct direction hidden.
// Menu labels use the simulated world. Inputs contain only past visits.
// The visiting behavior uses a mix of random play and latest outcomes.
const dir = process.argv[2]
const fd = openSync(join(dir, 'junction.jsonl'), 'wx')
const random = seededRandom(176641)
const pick = (n: number) => Math.floor(random() * n)
let n = 0
for (let session = 0; session < 600; session++) {
  const memory = createRouteMemory()
  const cue = { site: 'train-' + session, item: ['oak_log', 'wheat', 'red_dye', 'carrot'][session % 4] }
  const options = session % 3 === 0 ? [...routes, 'explore_west'] : routes
  let correct = pick(options.length)
  const noise = random() * .18
  const shift = random() * .12
  for (let t = 0; t < 36; t++) {
    if (random() < shift) correct = (correct + 1 + pick(options.length - 1)) % options.length
    const k = pick(options.length)
    const ids = [...options.slice(k), ...options.slice(0, k)]
    const choice = random() < .5 ? ids[pick(ids.length)] : memory.choose(cue, ids)!
    if (t) {
      writeSync(fd, JSON.stringify({ x: memory.rows(cue, ids), y: ids.indexOf(options[correct]) }) + '\n')
      n++
    }
    const found = (choice === options[correct]) !== (random() < noise)
    memory.observe({ ...cue, choice, found })
  }
}
closeSync(fd)
writeFileSync(join(dir, 'junction-features.json'), JSON.stringify(routeFeatures))
console.log('Junction decisions:', n)
