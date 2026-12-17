import assert from 'node:assert/strict'
import { join } from 'node:path'
import { csv } from '../../benchmark/evidence.ts'
import { createOnlineLearner, readOnlineCheckpoint, type OnlineCheckpoint } from '../../src/online-learner.ts'
import { createProjects, type ProjectEvent } from '../../src/projects.ts'
import { productionGoals } from '../../src/production.ts'
import { seededRandom } from '../../src/recovery-network.ts'
import { buildingTeacher } from '../building.ts'
import { runWorkshop, type Point } from '../workshop.ts'

type Bag = Record<string, number>
type Scene = { kind: string; sources: Bag; bag: Bag; logs: number; ready: boolean }
export const scenes: Scene[] = [
  { kind: 'orchard', sources: { wheat: 14, carrot: 4, potato: 5, pumpkin: 2 }, bag: {}, logs: 12, ready: false },
  { kind: 'river', sources: { sugar_cane: 17, poppy: 3, dandelion: 3 }, bag: { leather: 5 }, logs: 7, ready: false },
  { kind: 'meadow', sources: { poppy: 7, cornflower: 5, dandelion: 5, lily_of_the_valley: 4 }, bag: {}, logs: 0, ready: true },
  { kind: 'masonry', sources: {}, bag: { cobblestone: 34, clay_ball: 9, sand: 26, brick: 21 }, logs: 0, ready: true },
  { kind: 'woodland', sources: {}, bag: {}, logs: 24, ready: false },
  { kind: 'leftovers', sources: { sugar_cane: 2, wheat: 2 }, bag: { paper: 2, leather: 1, brick: 3 }, logs: 0, ready: true },
  { kind: 'empty', sources: {}, bag: {}, logs: 0, ready: false },
]

export function session(scene: Scene, seed: number, state?: OnlineCheckpoint, expanded = true, learn = false) {
  const random = seededRandom(seed)
  const point = (): Point => [Math.floor(random() * 24) - 12, Math.floor(random() * 24) - 12]
  const wood = ['jungle', 'birch', 'cherry'][seed % 3]
  const logs = Array.from({ length: scene.logs }, point)
  const bushes = scene.kind === 'empty' ? [] : Array.from({ length: 3 }, point)
  const resources = { ...scene.sources }
  let inventory = { ...scene.bag }
  const stock: Bag = {}
  const events: ProjectEvent[] = []
  const projects = createProjects(e => events.push(e))
  const learner = state && createOnlineLearner(state, { learn, reserveMaterials: true })
  let table = scene.ready ? point() : null
  let chest = scene.ready ? point() : null
  let steps = 0
  const tasks: { item: string; win: boolean; steps: number; reason: string }[] = []
  for (let slot = 0; slot < 6; slot++) {
    const order = projects.select({ tableVisible: !!table, chestVisible: !!chest, inventory,
      sources: logs.slice(0, 6).map(() => wood + '_log'), fieldSupply: expanded ? resources : undefined,
      stocked: name => chest ? stock[name] ?? 0 : null })
    if (!order) break
    const start = events.at(-1)!
    assert.equal(start.reason, 'started')
    learner?.resetContext()
    const result = runWorkshop({ seed: seed * 10 + slot, order, logs, bushes, table, chest, inventory,
      initialStock: stock[order.item] ?? 0, wood, building: true, limit: start.project.budget,
      resources: productionGoals.has(order.item) ? resources : undefined,
      depositFailures: seed % 2 === 0 && slot === 2 ? 1 : 0,
    }, c => events.at(-1)?.reason === 'started' ? (learner ? learner.choose(c) : buildingTeacher(c)) : undefined, row => {
      projects.observe(row)
      learner?.observe(row)
      if (row.outcome !== 'succeeded') return
      const id = row.selected
      if (id.startsWith('gather_log_')) logs.splice(Number(id.slice(11)) - 1, 1)
      if (id.startsWith('forage_berries')) bushes.splice(id === 'forage_berries' ? 0 : Number(id.split('_').at(-1)) - 1, 1)
      if (id.startsWith('harvest_')) {
        const name = id.slice(8)
        assert.ok(resources[name] > 0)
        resources[name]--
      }
    })
    if (events.at(-1)?.reason === 'started') projects.end('blocked')
    const reason = events.at(-1)!.reason
    assert.equal(result.success, reason === 'completed')
    inventory = result.inventory
    stock[order.item] = result.stock[order.item]
    if (result.placedTables) table = [0, 0]
    if (result.placedChests) chest = [0, 0]
    steps += result.steps
    tasks.push({ item: order.item, win: result.success, steps: result.steps, reason })
  }
  if (state && learner) {
    const end = learner.snapshot()
    if (!learn) assert.deepEqual(end, state)
    else assert.equal(end.updates, state.updates + steps)
  }
  return { seed, kind: scene.kind, tasks, steps, stock }
}

if (import.meta.main) {
  const [dir, baseline, dest] = process.argv.slice(2)
  const models: [string, OnlineCheckpoint | undefined][] = [
    ['teacher', undefined], ['v3', readOnlineCheckpoint(baseline)],
    ['v3-trained', readOnlineCheckpoint(join(dir, 'v3-forward-replay.json'))],
    ['v4', readOnlineCheckpoint(join(dir, 'candidate.json'))],
    ['v4-trained', readOnlineCheckpoint(join(dir, 'v4-forward-replay.json'))],
  ]
  const records = []
  for (const [name, state] of models) {
    const arms = name === 'v4' ? ['production', 'adaptive', 'wood-only'] : ['production']
    for (const arm of arms) {
      for (const [i, scene] of scenes.entries()) {
        const runs = Array.from({ length: 9 }, (_, j) => session(scene, 85000 + 100 * i + j, state,
          arm !== 'wood-only', arm === 'adaptive'))
        const tasks = runs.flatMap(x => x.tasks)
        const finished = tasks.filter(x => x.win)
        records.push({ name, arm, scene: scene.kind, sessions: runs.length, slots: runs.length * 6,
          started: tasks.length, completed: finished.length, nonwood: finished.filter(x => productionGoals.has(x.item)).length,
          blocked: tasks.filter(x => x.reason === 'blocked').length, budget: tasks.filter(x => x.reason === 'budget').length,
          steps: runs.reduce((n, x) => n + x.steps, 0), items: [...new Set(finished.map(x => x.item))].sort().join(' ') })
      }
      console.log(name, arm, records.slice(-scenes.length).map(r => r.completed + '/' + r.started).join(' '))
    }
  }
  csv(join(dest, 'autonomy.csv'), records)
}
