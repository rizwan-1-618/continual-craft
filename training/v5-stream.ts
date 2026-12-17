// Replay identical, model-generated training trajectories in both adaptation arms.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { pythonPolicy, wire } from '../src/python-bridge.ts'
import { workshopSteps } from './workshop.ts'
import { productionCases } from './generalist/tasks.ts'
import { searchCases } from './generalist/search.ts'
import { context, attempt, routes } from './junctions.ts'

const [base, dir] = process.argv.slice(2)
const source = readOnlineCheckpoint(join(base, 'v3-search.json'))
const worker = await pythonPolicy(source, { head: join(dir, 'selected.json') })
const feedback: string[] = []
try {
  const tasks = [...productionCases('train').filter(x => x.condition === 'combined').slice(0, 12),
    ...searchCases('train').slice(0, 12)]
  for (const { spec } of tasks) {
    await worker.reset()
    let update: Promise<number> | undefined
    const world = workshopSteps(spec, row => {
      feedback.push(JSON.stringify({ group: spec.seed, ...wire(row) }))
      update = worker.observe(row)
    })
    let t = world.next()
    while (!t.done) {
      const choice = await worker.decide(t.value)
      t = world.next(choice.selected ?? undefined)
      await update
    }
    assert.ok(t.value.success)
  }
  assert.deepEqual((await worker.snapshot()).base, source)
} finally { worker.close() }
writeFileSync(join(dir, 'stream.jsonl'), feedback.join('\n') + '\n')
const probes = []
for (let site = 0; site < 3; site++) for (const [i, item] of ['paper', 'bread', 'book'].entries()) {
  for (let rotation = 0; rotation < 3; rotation++) {
    const c = { ...context(0, rotation), objective: { item, quantity: 1 } }
    const correct = routes[(site + i) % 3]
    probes.push({ site, rotation, correct, rows: routes.map(a =>
      wire(attempt(c, a, a === correct), 'junction-' + site)) })
  }
}
writeFileSync(join(dir, 'probes.json'), JSON.stringify(probes))
console.log('Recorded', feedback.length, 'transitions and', probes.length, 'junction probes')
