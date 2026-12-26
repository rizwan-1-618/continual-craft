import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { csv, hash } from '../benchmark/evidence.ts'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { productItem, products } from '../src/recipes.ts'
import { seededRandom } from '../src/recovery-network.ts'
import { buildingCases, negativeControls } from './building.ts'
import { measure, summarize } from './building-experiment.ts'
import type { Lesson } from './curriculum.ts'
import { digest } from './general.ts'
import type { Point, WorkshopCase } from './workshop.ts'

export function reservationCases(): Lesson[] {
  const rows: Lesson[] = []
  for (const task of products) for (const wood of ['mangrove', 'dark_oak', 'spruce']) {
    for (const quantity of [4, 7]) for (const condition of ['suppliedSlabs', 'setup', 'removed', 'moved']) {
      const seed = 45000 + rows.length
      const random = seededRandom(Math.imul(seed, 2654435761))
      const point = (): Point => [Math.floor(random() * 23) - 11, Math.floor(random() * 23) - 11]
      const spec: WorkshopCase = {
        seed, wood, building: true, order: { item: productItem(task, wood), quantity },
        table: point(), chest: point(), logs: Array.from({ length: 40 }, point),
        bushes: Array.from({ length: 3 }, point), limit: 80,
      }
      if (condition === 'suppliedSlabs') spec.inventory = { [wood + '_slab']: 8, [wood + '_planks']: 5 }
      if (condition === 'setup') spec.chest = spec.table = null
      if (condition === 'removed' || condition === 'moved') {
        spec.help = { item: wood + '_log', quantity: 1 }
        if (condition === 'removed') spec.shift = -1
        else {
          spec.movedTable = point()
          spec.craftFailures = 2
        }
      }
      rows.push({ task, condition, spec })
    }
  }
  return rows
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { from: { type: 'string' }, control: { type: 'string' } } })
  if (!values.from) throw new Error('Use --from PATH to evaluate a checkpoint')
  const paths = values.control ? [values.from, values.control] : [values.from]
  const suites = { fresh: reservationCases(), priorTransfer: buildingCases('test', 'transfer'), negative: negativeControls() }
  const all = Object.values(suites).flat()
  assert.equal(new Set(all.map(l => l.spec.seed)).size, all.length)
  mkdirSync('.benchmark', { recursive: true })
  const folder = mkdtempSync('.benchmark/reservation-')
  const totals = [], details = [], probes = []
  for (const [i, path] of paths.entries()) {
    const model = i ? 'control' : 'candidate'
    const state = readOnlineCheckpoint(path)
    const sha = hash(path)
    for (const [suite, lessons] of Object.entries(suites)) {
      // Inference-only diagnostic. Never look up v3 memories against
      // masked inputs, update weights or serialize the masked copy.
      if (state.recipeInputs?.length) {
        for (const protectedMaterials of [false, true]) {
          const full = measure(lessons, state, false, protectedMaterials)
          const masked = measure(lessons, { ...state, recipeInputs: [] }, false, protectedMaterials)
          for (const [inputsOn, rows] of [[true, full], [false, masked]] as const) {
            if (suite === 'negative') assert.ok(rows.every(r => !r.success))
            probes.push({ model, suite, protectedMaterials, inputsOn, ...summarize(rows),
              gains: rows.filter((r, j) => r.success && !full[j].success).length,
              losses: rows.filter((r, j) => !r.success && full[j].success).length, sha })
          }
        }
      }
      const plain = measure(lessons, state)
      const protectedRows = measure(lessons, state, true, true)
      for (const [enabled, rows] of [[false, plain], [true, protectedRows]] as const) {
        const key = { model, suite, enabled }
        if (suite === 'negative') assert.ok(rows.every(r => !r.success))
        totals.push({ ...key, ...summarize(rows),
          gains: rows.filter((r, j) => r.success && !plain[j].success).length,
          losses: rows.filter((r, j) => !r.success && plain[j].success).length,
          sha, inputs: digest(lessons) })
        details.push(...rows.map(r => ({ ...key, ...r })))
      }
    }
    assert.equal(hash(path), sha)
  }
  writeFileSync(join(folder, 'plan.json'), JSON.stringify(suites) + '\n')
  csv(join(folder, 'summary.csv'), totals)
  if (probes.length) csv(join(folder, 'inputs.csv'), probes)
  csv(join(folder, 'cases.csv'), details)
  console.table(totals.map(({ model, suite, enabled, wins, cases, cost, unrelated, gains, losses }) =>
    ({ model, suite, enabled, wins, cases, cost, unrelated, gains, losses })))
  console.log('Results:', folder)
}
