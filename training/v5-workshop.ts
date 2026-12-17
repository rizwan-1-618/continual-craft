import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { pythonPolicy } from '../src/python-bridge.ts'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { workshopSteps, type WorkshopCase } from './workshop.ts'
import { productionCases } from './generalist/tasks.ts'
import { searchCases } from './generalist/search.ts'
import { buildingCases } from './building.ts'
import { curriculum, type Lesson } from './curriculum.ts'

export async function play(spec: WorkshopCase, worker: Awaited<ReturnType<typeof pythonPolicy>>) {
  await worker.reset()
  let feedback: Promise<number> | undefined
  const world = workshopSteps(spec, row => { feedback = worker.observe(row) })
  let turn = world.next()
  while (!turn.done) {
    const choice = await worker.decide(turn.value)
    turn = world.next(choice.selected ?? undefined)
    await feedback
  }
  return turn.value
}

if (import.meta.main) {
  const [base, dir, ...args] = process.argv.slice(2)
  const full = args.includes('--full')
  const models = args.filter(name => name !== '--full')
  const suites: Record<string, Lesson[]> = {
    production: [...productionCases('test'), ...productionCases('test', true)].filter(r => full || r.spec.seed % 100 === 70),
    search: [...searchCases('test'), ...searchCases('test', true)].filter(r => full || r.spec.seed % 100 === 3),
    old: curriculum('test').filter((_, i) => full || i % 16 === 0),
    building: buildingCases('test', 'transfer').filter((_, i) => full || i % 8 === 0),
  }
  for (const name of models) {
    const adapted = ['protected', 'unprotected'].includes(name)
    const source = readOnlineCheckpoint(adapted ? join(dir, name + '-base.json')
      : join(base, name === 'v4' ? 'search-candidate.json' : 'v3-search.json'))
    const head = ['v3', 'v4'].includes(name) ? undefined : join(dir, name + (adapted ? '-head.json' : '.json'))
    const worker = await pythonPolicy(source, { head })
    const results = []
    try {
      for (const [suite, lessons] of Object.entries(suites)) {
        let attempts = 0, wins = 0
        for (const { spec, task } of lessons) {
          const r = await play(spec, worker)
          wins += Number(r.success)
          attempts += r.steps
          results.push({ suite, seed: spec.seed, task, success: r.success, steps: r.steps })
        }
        console.log(name, suite, wins, lessons.length, attempts)
      }
      assert.deepEqual((await worker.snapshot()).base, source)
      writeFileSync(join(dir, (full ? 'full-' : 'rollouts-') + name + '.json'), JSON.stringify(results))
    } finally { worker.close() }
  }
}
