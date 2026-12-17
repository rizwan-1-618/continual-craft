// Run entirely offline. The private output includes all cases and models.
// Re-run from a clean checkout with --fresh or specify an existing v2 file.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { csv, hash } from '../benchmark/evidence.ts'
import { createOnlineLearner, newOnlineCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint,
  workshopCheckpoint, type OnlineCheckpoint } from '../src/online-learner.ts'
import { buildingRecipes } from '../src/recipes.ts'
import { orderProfile } from '../src/order-policy.ts'
import { buildingCases, buildingTeacher, demonstrations, negativeControls } from './building.ts'
import { curriculum, stressCases, type Lesson } from './curriculum.ts'
import { digest } from './general.ts'
import { interruptions, reserveCases } from './revision.ts'
import { runWorkshop } from './workshop.ts'

export function measure(lessons: Lesson[], state?: OnlineCheckpoint, recall = true, reserveMaterials = false) {
  const policy = state && createOnlineLearner(state, { learn: false, rules: 'full', recall, reserveMaterials })
  const rows = lessons.map(({ task, condition, spec }) => {
    policy?.resetContext()
    let unrelated = 0
    const recipes = spec.building ? buildingRecipes(spec.wood) : []
    const result = runWorkshop(spec, policy?.choose ?? buildingTeacher, row => {
      policy?.observe(row)
      if (!spec.building || row.outcome !== 'succeeded' || !row.selected.startsWith('craft_')) return
      // Only count unrelated building products. A slab is also a legitimate
      // intermediate for both barrels and composters, even on a help turn.
      const product = row.selected.slice(6)
      const item = row.objective.item
      if (product !== item && recipes.some(r => r.product === product) &&
          !(product === spec.wood + '_slab' && ['composter', 'barrel'].includes(item))) unrelated++
    })
    return {
      seed: spec.seed, task, condition, wood: spec.wood, target: spec.order.quantity,
      success: result.success, cost: result.success ? result.steps : spec.limit, steps: result.steps,
      failed: result.failed, stocked: result.stock[spec.order.item] ?? 0, remaining: result.inventory[spec.order.item] ?? 0,
      unrelated, extraCrafts: result.extraCrafts, wrongTools: result.wrongTools, placedTables: result.placedTables,
      received: result.received, requested: result.requested, resumed: result.resumed, complete: result.complete,
    }
  })
  if (policy) assert.deepEqual(policy.snapshot(), state, 'Frozen test modified its input')
  return rows
}

type Case = ReturnType<typeof measure>[number]
export function summarize(rows: Case[]) {
  const sum = (select: (r: Case) => number) => rows.reduce((total, r) => total + select(r), 0)
  return { cases: rows.length, wins: sum(r => Number(r.success)), cost: sum(r => r.cost),
    steps: sum(r => r.steps), failures: sum(r => r.failed), extraCrafts: sum(r => r.extraCrafts),
    unrelated: sum(r => r.unrelated), wrongTools: sum(r => r.wrongTools), held: sum(r => r.remaining), digest: digest(rows) }
}

function run() {
  const { values } = parseArgs({ options: { from: { type: 'string' }, fresh: { type: 'boolean' } } })
  if (!!values.fresh === !!values.from) throw new Error('Choose --fresh or --from PATH for a v2 starting point')
  const source = values.from ? readOnlineCheckpoint(values.from) : newOnlineCheckpoint()
  const sourceHash = values.from ? hash(values.from) : digest(source)
  const root = '.learning/experiments'
  mkdirSync(root, { recursive: true })
  const output = mkdtempSync(join(root, 'building-'))
  console.log('Private experiment:', output)
  const train = { sticks: buildingCases('train', 'sticks'), slabs: buildingCases('train', 'slabs') }
  const validation = [...buildingCases('validation', 'sticks'), ...buildingCases('validation', 'slabs')]
  const streams = { sticks: demonstrations(train.sticks), slabs: demonstrations(train.slabs) }
  const originalStream = digest(streams)
  const orders = [['sticks', 'slabs'], ['slabs', 'sticks']] as const
  const models = new Map<string, OnlineCheckpoint>([['base', source]])
  const history = []
  const firstBlock = new Map<string, OnlineCheckpoint>()
  const admissions = new Map<string, string>()
  for (const [first, second] of orders) {
    for (const features of [true, false]) {
      for (const replay of [true, false]) {
        const id = [first, features ? 'recipes' : 'original', replay ? 'replay' : 'noReplay'].join('-')
        const initial = workshopCheckpoint(source, features)
        initial.orderProfile = orderProfile
        const learner = createOnlineLearner(initial, { replay })
        for (const block of [first, second]) {
          for (const episode of streams[block]) {
            learner.resetContext()
            for (const row of episode) learner.observe(row, 'demonstration')
          }
          const path = join(output, id + '-' + block + '.json')
          saveOnlineCheckpoint(path, learner.snapshot())
          const saved = readOnlineCheckpoint(path)
          assert.deepEqual(saved, learner.snapshot())
          // Credit targets, rival choices and transient states can differ.
          // Match admitted records by the static part of x and outcomes.
          const signature = digest({ rng: saved.rng, records: saved.memory.map(e =>
            [e.x.slice(0, -36), e.target.slice(0, 3)]) })
          const key = [first, features, block].join('-')
          if (replay) admissions.set(key, signature)
          else assert.equal(signature, admissions.get(key), 'Rehearsal shifted memory admission')
          if (block === first) firstBlock.set(id, saved)
          else models.set(id, saved)
          history.push({ id, features, replay, first, block, final: block === second, updates: saved.updates,
            checkpoint: hash(path), admissions: signature, ...summarize(measure(validation, saved)) })
        }
      }
    }
  }
  assert.equal(digest(streams), originalStream)
  // No transfer or regression outcomes participate in this selection.
  const selected = history.filter(row => row.final && row.features)
    .sort((a, b) => b.wins - a.wins || a.cost - b.cost)[0]
  const chosen = models.get(selected.id)!
  saveOnlineCheckpoint(join(output, 'candidate.json'), chosen)
  csv(join(output, 'validation.csv'), history)
  console.log('Selected on validation:', selected.id, selected.wins, '/', selected.cases)
  const suites = {
    sticks: buildingCases('test', 'sticks'), slabs: buildingCases('test', 'slabs'),
    transfer: buildingCases('test', 'transfer'), negative: negativeControls(),
    primary: curriculum('test'), stress: stressCases(), interrupted: interruptions('test'), reserve: reserveCases(),
  }
  const all = [...train.sticks, ...train.slabs, ...validation, ...Object.values(suites).flat()]
  assert.equal(new Set(all.map(x => x.spec.seed)).size, all.length, 'Overlapping case IDs')
  const manifest = { source: sourceHash, stream: originalStream, training: digest(train), validation: digest(validation),
    test: Object.fromEntries(Object.entries(suites).map(([name, cases]) => [name, digest(cases)])),
    selected: selected.id, candidate: selected.checkpoint, transitions: chosen.updates - source.updates }
  writeFileSync(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  type Key = { id: string; suite: string; recall: boolean }
  const summaries: (Key & ReturnType<typeof summarize> & { gained: number; lost: number })[] = []
  const details: (Key & Case)[] = []
  const retention = []
  for (const [suite, lessons] of Object.entries(suites)) {
    const baseline = measure(lessons, source)
    function record(id: string, recall: boolean, rows: Case[]) {
      if (suite === 'negative') assert.ok(rows.every(r => !r.success))
      const key = { suite, id, recall }
      summaries.push({ ...key, ...summarize(rows),
        gained: rows.filter((r, i) => r.success && !baseline[i].success).length,
        lost: rows.filter((r, i) => !r.success && baseline[i].success).length })
      details.push(...rows.map(r => ({ ...key, ...r })))
    }
    for (const [id, state] of models) {
      for (const recall of [true, false]) {
        const rows = id === 'base' && recall ? baseline : measure(lessons, state, recall)
        record(id, recall, rows)
        if (id.startsWith(suite + '-') && firstBlock.has(id)) {
          const prior = measure(lessons, firstBlock.get(id), recall)
          retention.push({ id, recall, first: suite, cases: rows.length,
            before: summarize(prior).wins, after: summarize(rows).wins,
            gained: rows.filter((r, i) => r.success && !prior[i].success).length,
            lost: rows.filter((r, i) => !r.success && prior[i].success).length })
        }
      }
    }
    if (['sticks', 'slabs', 'transfer'].includes(suite)) record('teacher', false, measure(lessons))
    console.log(suite, lessons.length, 'cases')
  }
  assert.equal(values.from ? hash(values.from) : digest(source), sourceHash)
  csv(join(output, 'scores.csv'), summaries)
  csv(join(output, 'retention.csv'), retention)
  csv(join(output, 'cases.csv'), details)
  console.table(summaries.filter(r => r.recall && ['base', selected.id].includes(r.id))
    .map(({ suite, id, cases, wins, cost, gained, lost }) => ({ suite, id, cases, wins, cost, gained, lost })))
  console.log('Verified', details.length, 'frozen or teacher evaluations in', output)
}

if (import.meta.main) run()
