// Replay the same deterministic workloads under each selector, weight and
// memory combination. This simulator has no world physics or navigation.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { models } from '../benchmark/attribution-plan.ts'
import { csv, json } from '../benchmark/evidence.ts'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { curriculum, stressCases } from './curriculum.ts'
import { digest, evaluate, totals, type Score } from './general.ts'
import { interruptions, reserveCases, revisionPath } from './revision.ts'

const { base, weights } = models('.')
const revision = readOnlineCheckpoint(revisionPath)
const reference = json<{ simulations: { suite: string; sha256: string;
  results: { policy: string; successes: number; steps: number }[] }[] }>('benchmark/results/revision/evaluation.json')
const faults = interruptions('test')
const blocked = faults.filter(x => x.condition === 'covered').map(x => ({ ...x, condition: 'blocked',
  spec: { ...x.spec, failAfterDeposits: 0, depositFailures: 100 } }))
const suites = { primary: curriculum('test'), combined: stressCases(), interruptions: faults, reserve: reserveCases(), blocked }
const summary = [], cases: Record<string, unknown>[] = []
for (const [suite, lessons] of Object.entries(suites)) {
  const saved = reference.simulations.find(s => s.suite === suite)
  const inputs = digest(lessons)
  if (suite !== 'blocked') assert.equal(inputs, saved?.sha256)
  for (const rules of ['legacy', 'retry', 'full'] as const) {
    let baseline: Score[] = []
    for (const fit of ['general', 'revised']) {
      for (const recall of ['general', 'revised']) {
        const state = { ...(fit === 'general' ? base : weights), memory: recall === 'general' ? base.memory : revision.memory }
        const rows = evaluate(lessons, state, { rules })
        if (!baseline.length) baseline = rows
        if (suite === 'blocked') {
          assert.ok(rows.every(r => !r.success && r.deposits === 0))
          if (rules !== 'legacy') assert.ok(rows.every(r => r.failed === 3))
        }
        const stats = totals(rows)
        const archived = fit === 'general' && recall === 'general'
          ? (rules === 'full' ? 'controllerOnly' : rules === 'legacy' ? 'general' : null)
          : fit === 'revised' && recall === 'revised' && rules === 'full' ? 'revision' : null
        if (saved && archived) {
          const check = saved.results.find(r => r.policy === archived)
          assert.equal(check?.successes, stats.successes)
          assert.equal(check?.steps, stats.steps)
        }
        const key = { suite, rules, weights: fit, memory: recall }
        cases.push(...rows.map(r => ({ ...key, ...r })))
        summary.push({ ...key, ...stats,
          gained: rows.filter((r, i) => r.success && !baseline[i].success).length,
          lost: rows.filter((r, i) => !r.success && baseline[i].success).length,
          inputs, scores: digest(rows) })
      }
    }
  }
  console.log(suite, lessons.length, 'cases x 12 frozen combinations')
}
mkdirSync('.benchmark', { recursive: true })
const out = mkdtempSync('.benchmark/selector-')
csv(join(out, 'simulations.csv'), summary)
csv(join(out, 'cases.csv'), cases)
console.log('Verified', cases.length, 'offline episodes in', out)
