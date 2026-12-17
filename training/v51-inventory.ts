import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { hash } from '../benchmark/evidence.ts'
import { pythonPolicy } from '../src/python-bridge.ts'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { execute, inventoryMenu, readData, type Rule, type Task } from './generalist/inventory.ts'

const [base, old, dir, mode = 'raw'] = process.argv.slice(2)
assert.ok(['raw', 'calibrate', 'guarded'].includes(mode))
const validation = mode === 'calibrate'
const guarded = mode !== 'raw'
const signature = (inv: Record<string, number>) => JSON.stringify(Object.entries(inv).sort(([a], [b]) => a.localeCompare(b)))
const state = readOnlineCheckpoint(join(base, 'v3-search.json'))
const book = readData<Rule[]>('book')
const tasks = readData<Task[]>(validation ? 'val-tasks' : 'test-tasks')
const results: { name: string; impossible: boolean; cases: number; wins: number; steps: number
  gained: number; lost: number; caps: number; sha256: string }[] = []
const prior = new Map<string, boolean>()
const scales = [0, .25, .5, .75, 1]
for (const name of validation ? scales.map(String) : ['v5', 'v51']) {
  const head = join(name === 'v5' ? old : dir, name === 'v51' && guarded ? 'calibrated.json' : 'selected.json')
  const worker = await pythonPolicy(state, { head })
  try {
    for (const impossible of [false, true]) {
      let cases = 0, wins = 0, steps = 0, gained = 0, lost = 0, caps = 0
      for (const task of tasks.filter(t => t.impossible === impossible)) {
        assert.match(task.id, validation ? /^VAL/ : /^TEST/)
        cases++
        const recent: string[] = [], history: number[][] = []
        const visited = new Set<string>()
        let inv = task.inventory
        while (recent.length < 20 && !inv[task.goal]) {
          const { c, x, actions } = inventoryMenu(task.goal, inv, book, recent.slice(-4))
          visited.add(signature(inv))
          const blocked = guarded ? c.candidates.flatMap((a, i) => {
            const rule = actions.get(a.id)
            return rule && visited.has(signature(execute(inv, rule))) ? [i] : []
          }) : []
          const idx = await worker.inventory(x, history.slice(-8), validation ? Number(name) : undefined, blocked)
          const choice = c.candidates[idx].id
          recent.push(choice)
          if (choice === 'stop') break
          inv = execute(inv, actions.get(choice)!)
          history.push([...x[idx], 0, 1, 0, 1])
        }
        const made = !!inv[task.goal]
        const stopped = recent.at(-1) === 'stop'
        const correct = impossible ? stopped && !made : made
        caps += Number(!made && !stopped)
        steps += recent.length
        wins += Number(correct)
        if (name === 'v5' || name === '0') prior.set(task.id, correct)
        else {
          gained += Number(correct && !prior.get(task.id))
          lost += Number(!correct && prior.get(task.id))
        }
      }
      results.push({ name, impossible, cases, wins, steps, gained, lost, caps, sha256: hash(head) })
      console.log(name, impossible, cases, wins, gained, lost)
    }
  } finally { worker.close() }
}
if (validation) {
  const totals = scales.map(scale => {
    const pair = results.filter(r => r.name === String(scale))
    return { scale, wins: pair[0].wins + pair[1].wins, stops: pair[1].wins, steps: pair[0].steps + pair[1].steps }
  })
  const minStops = totals[0].stops
  const best = totals.filter(r => r.stops >= minStops).sort((a, b) => b.wins - a.wins || a.steps - b.steps || a.scale - b.scale)[0]
  const model = JSON.parse(readFileSync(join(dir, 'selected.json'), 'utf8'))
  writeFileSync(join(dir, 'calibrated.json'), JSON.stringify({ ...model, inventoryScale: best.scale }) + '\n')
  console.log('Validation selection', best)
}
writeFileSync(join(dir, mode === 'raw' ? 'inventory.json' : mode + '.json'), JSON.stringify(results, null, 2) + '\n')
