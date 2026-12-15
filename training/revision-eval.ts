// Server-free comparison. The workshop score, recorded proposals and physical
// interactions answer different questions. No recorded state enters fitting.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { csv, hash, json, lines, summarizeRun, type Result } from '../benchmark/evidence.ts'
import { createOnlineLearner, defaultOnlineCheckpoint, newOnlineCheckpoint, readOnlineCheckpoint, type OnlineCheckpoint } from '../src/online-learner.ts'
import { curriculum, stressCases, type Lesson } from './curriculum.ts'
import { candidatePath, digest, evaluate, totals, type Score } from './general.ts'
import { interruptions, reportDir, reserveCases, revisionCases, revisionPath, withProfile } from './revision.ts'

const input = json<Record<string, string>>(join(reportDir, 'training.json'))
function verify() {
  assert.equal(hash(defaultOnlineCheckpoint), input.base)
  assert.equal(hash(candidatePath), input.candidate)
  assert.equal(hash(revisionPath), input.revision)
  assert.equal(digest(revisionCases('train')), input.train)
  assert.equal(digest(revisionCases('validation')), input.validation)
}
verify()
const t0 = readOnlineCheckpoint(defaultOnlineCheckpoint)
const general = readOnlineCheckpoint(candidatePath)
const revision = readOnlineCheckpoint(revisionPath)
const { orderProfile, ...weights } = revision
assert.ok(orderProfile)
const policies = {
  t0, general, untrainedWithRules: withProfile(newOnlineCheckpoint()), t0WithRules: withProfile(t0),
  controllerOnly: withProfile(general), weightsOnly: weights, revision,
}
const primary = curriculum('test')
const combined = stressCases()
const fault = combined.map(l => ({ ...l, condition: 'combinedRetry', spec: { ...l.spec, failDeposit: true } }))
const fresh = interruptions('test')
const reserve = reserveCases()
const unique = [...revisionCases('train'), ...revisionCases('validation'), ...primary, ...combined, ...fresh, ...reserve]
assert.equal(new Set(unique.map(l => l.spec.seed)).size, unique.length)
const suites = { primary, combined, combinedRetry: fault, interruptions: fresh, reserve }
const rows: Record<string, unknown>[] = []
function compare(suite: string, lessons: Lesson[]) {
  let original: Score[] = []
  const results = []
  for (const [policy, state] of Object.entries(policies)) {
    const scores = evaluate(lessons, state)
    if (policy === 'general') original = scores
    rows.push(...scores.map(r => ({ suite, policy, ...r })))
    const paired = original.length ? {
      gained: scores.filter((r, i) => r.success && !original[i].success).length,
      lost: scores.filter((r, i) => !r.success && original[i].success).length,
    } : {}
    results.push({ policy, ...totals(scores), ...paired,
      injectedFailures: scores.reduce((n, r) => n + r.failed, 0),
      stoppedEarly: scores.filter((r, i) => !r.success && r.steps < lessons[i].spec.limit).length })
  }
  console.log(suite)
  console.table(results.map(({ policy, successes, steps, wrongTools, gained, lost, stoppedEarly }) =>
    ({ policy, successes, steps, wrongTools, gained, lost, stoppedEarly })))
  return { suite, sha256: digest(lessons), results }
}

function pilot() {
  const dirs = ['FgAKmd', '0DHv5R', 'iP2URm', 'U6yUHk', 'xleDW9', '64ow4z']
  return dirs.map(id => {
    const batch = '.benchmark/evaluation-' + id
    const [r] = lines<Result>(join(batch, 'results.jsonl'))
    const { rows, info } = summarizeRun(batch, r, 'legacy')
    assert.ok(info.scored)
    const actual = info.beforeSha256 === input.base ? 't0' : 'general'
    assert.equal(info.beforeSha256, actual === 't0' ? input.base : input.candidate)
    // Always advance using the recorded transition. After divergence, these
    // are conditional proposals, never predicted outcomes or extra trials.
    function replay(policy: string, state: OnlineCheckpoint) {
      const agent = createOnlineLearner(state, { learn: false })
      const scores = { policy, decisions: 0, changed: 0, wrongTool: 0, spareChest: 0, covered: 0,
        exploreWhenCovered: 0, craftWhenCovered: 0, storeWhenCovered: 0, blocked: 0 }
      for (const row of rows) {
        if (row.phase === 'project' && row.outcome !== 'cancelled') {
          const action = agent.choose(row)
          const { item, quantity } = row.objective
          const { stocked, inventory } = row.before
          scores.decisions++
          if (policy === actual) assert.equal(action, row.selected)
          if (action !== row.selected) scores.changed++
          if (!action) scores.blocked++
          if (action?.startsWith('craft_wooden_') && action !== 'craft_' + item) scores.wrongTool++
          if (action === 'craft_chest' && row.chestVisible && item !== 'chest') scores.spareChest++
          if (stocked !== null && stocked < quantity && stocked + (inventory[item] ?? 0) >= quantity) {
            scores.covered++
            if (action?.startsWith('explore_')) scores.exploreWhenCovered++
            if (action === 'craft_' + item) scores.craftWhenCovered++
            if (action === 'store_' + item) scores.storeWhenCovered++
          }
        }
        agent.observe(row)
      }
      assert.deepEqual(agent.snapshot(), state)
      return scores
    }
    return { batch, seed: info.seed, item: info.item, actual,
      proposals: Object.entries(policies).map(([name, state]) => replay(name, state)) }
  })
}

const simulations = Object.entries(suites).map(([name, lessons]) => compare(name, lessons))
const recordings = pilot()
// Persistent faults are negative controls. Never credit a simulated timeout
// or exhausted retry budget as a win, even if the agent holds enough stock.
const blocked = fresh.filter(l => l.condition === 'covered').map(l => ({
  ...l, condition: 'blocked', spec: { ...l.spec, depositFailures: 100, failAfterDeposits: 0 },
}))
const negative = evaluate(blocked, revision)
assert.ok(negative.every(r => !r.success && r.failed === 3 && r.deposits === 0 && r.steps < 48))
verify()
csv(join(reportDir, 'cases.csv'), rows)
writeFileSync(join(reportDir, 'evaluation.json'), JSON.stringify({
  base: input.base, candidate: input.candidate, revision: input.revision, simulations, recordings,
  negativeControl: { attempted: negative.length, stoppedAfterThree: negative.filter(r => r.failed === 3).length,
    falseWins: negative.filter(r => r.success).length },
}, null, 2) + '\n')
