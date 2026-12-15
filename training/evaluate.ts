import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { csv, hash, json, lines, training, type Result } from '../benchmark/evidence.ts'
import { createOnlineLearner, defaultOnlineCheckpoint, readOnlineCheckpoint } from '../src/online-learner.ts'
import { curriculum, stressCases } from './curriculum.ts'
import { candidatePath, digest, evaluate, output, totals, type Score } from './general.ts'

const train = json<{ base: string; candidate: string; trainSha256: string; validationSha256: string }>(
  join(output, 'training.json'))
const baseline = readOnlineCheckpoint(defaultOnlineCheckpoint)
const general = readOnlineCheckpoint(candidatePath)
const test = curriculum('test')
const seen = new Set<number>()
for (const split of ['train', 'validation', 'test'] as const) {
  const cases = split === 'test' ? test : curriculum(split)
  if (split !== 'test') assert.equal(digest(cases), train[`${split}Sha256`])
  for (const { spec } of cases) {
    assert.ok(!seen.has(spec.seed), 'Duplicate seed ' + spec.seed)
    seen.add(spec.seed)
  }
}
function checkFiles() {
  assert.equal(hash(defaultOnlineCheckpoint), train.base)
  assert.equal(hash(candidatePath), train.candidate)
}

// Hold every recorded menu and outcome fixed. Only the proposed action
// changes. The logged choice advances history even when a policy disagrees.
function compareRecordedChoices() {
  const study = '.learning/experiments/transfer-cbaPyT'
  const results = lines<Result>(join(study, 'pause-111/results.jsonl'))
    .filter(r => r.policy === 'online' && r.arm !== 'adapt')
  const t0 = createOnlineLearner(baseline, { learn: false })
  const candidate = createOnlineLearner(general, { learn: false })
  const counts = { episodes: results.length, decisions: 0, covered: 0, excluded: 0, eligible: 0 }
  const metrics = () => ({
    storesWhenEligible: 0, craftsWhenCovered: 0, wrongTools: 0, wrongToolsWhileRecipeExcluded: 0, matchesRecording: 0,
  })
  const decisions = { recorded: metrics(), baseline: metrics(), general: metrics() }
  for (const r of results) {
    const folder = join(study, r.dir!)
    assert.equal(hash(join(folder, 'online-model.json')), r.onlineCheckpoint?.sha256)
    const original = createOnlineLearner(readOnlineCheckpoint(join(folder, 'online-model.json')), { learn: false })
    t0.resetContext()
    candidate.resetContext()
    for (const row of training(folder).rows) {
      if (row.phase === 'project' && row.outcome !== 'cancelled') {
        assert.equal(original.choose(row), row.selected)
        counts.decisions++
        const { item, quantity } = row.objective
        const { stocked, inventory } = row.before
        const covered = item === 'wooden_axe' && stocked !== null && stocked < quantity &&
          stocked + (inventory[item] ?? 0) >= quantity
        const store = row.candidates.find(c => c.id === 'store_' + item)
        if (covered) {
          assert.ok(store)
          counts.covered++
          if (store.failedRecently && row.candidates.some(c => !c.failedRecently)) counts.excluded++
          else counts.eligible++
        }
        function count(m: ReturnType<typeof metrics>, proposed: string) {
          if (proposed === row.selected) m.matchesRecording++
          if (covered && proposed === store!.id) m.storesWhenEligible++
          if (covered && proposed === 'craft_' + item) m.craftsWhenCovered++
          if (proposed.startsWith('craft_wooden_') && proposed !== 'craft_' + item) {
            m.wrongTools++
            const recipe = row.candidates.find(c => c.id === 'craft_' + item)
            if (recipe?.failedRecently && row.candidates.some(c => !c.failedRecently)) m.wrongToolsWhileRecipeExcluded++
          }
        }
        count(decisions.recorded, row.selected)
        count(decisions.baseline, t0.choose(row)!)
        count(decisions.general, candidate.choose(row)!)
      }
      for (const policy of [original, t0, candidate]) policy.observe(row)
    }
  }
  assert.deepEqual(counts, { episodes: 90, decisions: 2424, covered: 210, excluded: 87, eligible: 123 })
  assert.deepEqual(t0.snapshot(), baseline)
  assert.deepEqual(candidate.snapshot(), general)
  return { ...counts, ...decisions }
}

function grouped(rows: Score[], field: 'task' | 'condition') {
  return Object.fromEntries([...new Set(rows.map(r => r[field]))].sort()
    .map(key => [key, totals(rows.filter(r => r[field] === key))]))
}

// A paired perturbation is reported separately from the primary test set.
function stress() {
  const clean = stressCases()
  for (const { spec } of clean) {
    assert.ok(!seen.has(spec.seed))
    seen.add(spec.seed)
  }
  const fault = clean.map(row => ({ ...row, condition: 'combinedRetry', spec: { ...row.spec, failDeposit: true } }))
  const cases = [...clean, ...fault]
  const rows = []
  const scores = []
  for (const [policy, state] of [['baseline', baseline], ['general', general], ['teacher', undefined]] as const) {
    const trials = evaluate(cases, state)
    const normal = trials.slice(0, clean.length), retry = trials.slice(clean.length)
    if (policy === 'teacher') assert.ok(trials.every(r => r.success))
    rows.push(...trials.map(r => ({ policy, ...r })))
    scores.push({ policy, normal: totals(normal), retry: totals(retry),
      lostWithFault: normal.filter((r, i) => r.success && !retry[i].success).length,
      gainedWithFault: normal.filter((r, i) => !r.success && retry[i].success).length,
      faultTriggered: retry.filter(r => r.failed).length })
  }
  return { rows, scores, sha256: digest(cases) }
}

checkFiles()
const runs = {
  baseline: evaluate(test, baseline), general: evaluate(test, general),
  noRecall: evaluate(test, general, { recall: false }),
  noHistory: evaluate(test, general, { history: false }), teacher: evaluate(test),
}
assert.ok(runs.teacher.every(r => r.success), 'Infeasible test case')
const summaries = Object.entries(runs).map(([policy, rows]) => ({
  policy, ...totals(rows), byTask: grouped(rows, 'task'), byCondition: grouped(rows, 'condition'),
}))
const paired = { both: 0, gained: 0, lost: 0, neither: 0 }
for (const [i, row] of runs.general.entries()) {
  const old = runs.baseline[i]
  assert.equal(old.seed, row.seed)
  if (old.success) paired[row.success ? 'both' : 'lost']++
  else paired[row.success ? 'gained' : 'neither']++
}
const recorded = compareRecordedChoices()
const extra = stress()
checkFiles()
csv(join(output, 'episodes.csv'), [
  ...Object.entries(runs).flatMap(([policy, rows]) => rows.map(r => ({ suite: 'primary', policy, ...r }))),
  ...extra.rows.map(r => ({ suite: 'stress', ...r })),
])
writeFileSync(join(output, 'evaluation.json'), JSON.stringify({
  base: train.base, candidate: train.candidate, testSha256: digest(test), summaries, paired, recorded,
  stress: { sha256: extra.sha256, scores: extra.scores },
}, null, 2) + '\n')
console.table(summaries.map(({ byTask, byCondition, ...row }) => row))
console.log('Paired simulation outcomes', paired)
console.log('Decisions on recorded states only', recorded)
