// Read-only audit of recorded, frozen field evaluations. Server samples
// are diagnostic evidence only and never become training features.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BenchmarkEvent, EvaluationControls, FieldExperiment } from '../src/benchmark-protocol.ts'
import { createOnlineLearner, readOnlineCheckpoint } from '../src/online-learner.ts'
import { productItem } from '../src/recipes.ts'
import { csv, directory, hash, json, lines, summarizeRun, type Result } from './evidence.ts'

type Event = { ms: number } & (BenchmarkEvent |
  { type: 'field_sample'; observationMs: number; skill: string; inventory: Record<string, number> } |
  { type: 'trial_setup'; experiment: FieldExperiment; controls?: EvaluationControls })

export function auditFieldBatch(name: string) {
  assert.match(name, /^evaluation-[a-zA-Z0-9]{6}$/)
  const batch = join('.benchmark', name)
  const config = json<{ split: string; recordTraining: boolean; budgetSeconds: number; trials: unknown[];
    experiment?: FieldExperiment; controls?: EvaluationControls }>(join(batch, 'config.json'))
  assert.equal(config.split, 'evaluation')
  assert.ok(config.recordTraining && config.experiment, 'Use --record-training with a field experiment')
  assert.equal(config.budgetSeconds, 150, 'The field comparison uses 150 second trials')
  const results = lines<Result>(join(batch, 'results.jsonl'))
  assert.equal(results.length, config.trials.length, 'Incomplete batch')
  return results.map((result, index) => {
    const { seed, task, policy, scenario, experiment } = result
    assert.deepEqual({ seed, task, policy, scenario }, config.trials[index])
    assert.equal(policy, 'online')
    assert.deepEqual(experiment, config.experiment)
    const { info, rows } = summarizeRun(batch, result, 'legacy')
    const dir = join(batch, directory(result))
    const file = join(dir, 'events.jsonl')
    const events = lines<Event>(file).filter(e => e.ms <= result.observedUntilMs)
    const setup = events.find(e => e.type === 'trial_setup')
    assert.deepEqual(setup?.experiment, experiment)
    assert.deepEqual(setup?.controls, config.controls)
    if (experiment?.product) assert.equal(info.item, productItem(experiment.product, 'oak'))
    const applied = events.find(e => e.type === 'evaluation_controls')
    if (config.controls) {
      assert.equal(applied?.rules, config.controls.rules)
      assert.equal(applied?.verifiedAccess, config.controls.verifiedAccess)
      assert.equal(applied?.recheckStock, true)
    }
    const model = readOnlineCheckpoint(join(dir, 'online-model.json'))
    const options = { learn: false, rules: config.controls?.rules, reserveMaterials: experiment?.reserveMaterials }
    const learner = createOnlineLearner(model, options)
    // Same observations, actions and recurrent history. Counterfactual
    // winners do not execute and therefore cannot predict alternate wins.
    const noRecall = createOnlineLearner(model, { ...options, recall: false })
    const noRecipes = model.recipeInputs?.length
      ? createOnlineLearner({ ...model, recipeInputs: [] }, { ...options, recall: false }) : undefined
    const noReserve = options.reserveMaterials
      ? createOnlineLearner(model, { ...options, reserveMaterials: false }) : undefined
    const decisions = events.filter(e => e.type === 'field_choice')
    let replayed = 0, forced = 0
    let recallFlips = 0, recipeFlips = 0, reservationFlips = 0, recallSignals = 0
    for (const row of rows) {
      if (row.phase === 'project' && row.outcome !== 'cancelled') {
        const record = decisions[replayed++]
        assert.equal(record.selected, row.selected)
        assert.equal(learner.choose(row), row.selected)
        const withoutRecall = noRecall.choose(row)
        if (withoutRecall !== row.selected) recallFlips++
        if (noRecipes && noRecipes.choose(row) !== withoutRecall) recipeFlips++
        if (noReserve && noReserve.choose(row) !== row.selected) reservationFlips++
        const eligible = new Set(learner.eligible(row).map(c => c.id))
        assert.deepEqual(record.choices, row.candidates.map(c => {
          const { total, recallBonus } = learner.explain(row, c)
          return { id: c.id, eligible: eligible.has(c.id), score: total, recall: recallBonus }
        }))
        if (record.choices.some(x => x.eligible && x.recall !== 0)) recallSignals++
        if (eligible.size === 1) forced++
      }
      learner.observe(row)
      noRecall.observe(row)
      noRecipes?.observe(row)
      noReserve?.observe(row)
    }
    assert.deepEqual(learner.snapshot(), model)
    const samples = events.filter(e => e.type === 'field_sample')
    const observations = events.filter(e => e.type === 'field_observation')
    const checks = observations.flatMap((e, index) => {
      const d = e.detail
      if (d.skill === 'table' || d.skill === 'handoff') return []
      const nameOfItem = d.skill === 'craft' ? d.item : d.name
      const sample = samples.find(s => s.observationMs === e.ms && s.skill === d.skill)
      const intervening = sample && observations.slice(index + 1).filter(later => later.ms <= sample.ms &&
        (later.detail.skill === 'craft' || later.detail.skill === 'pickup')).length
      const before = d.skill === 'craft' ? d.before[nameOfItem] ?? 0 : d.before
      const after = d.skill === 'craft' ? d.after[nameOfItem] ?? 0 : d.after
      const server = sample?.inventory[nameOfItem]
      const inputsAgree = d.skill !== 'craft' || !sample ? undefined :
        Object.keys(d.inputs).every(item => sample.inventory[item] === (d.after[item] ?? 0))
      // A late gain is diagnostic only. The server sample is asynchronous
      // and cannot retroactively supply the bot with a training label.
      const lateGain = d.skill === 'craft' && sample && !intervening && after <= before &&
        server !== undefined && server > before && Object.entries(d.inputs).every(([item, count]) =>
          (d.before[item] ?? 0) - sample.inventory[item] === count)
      return [{ batch: name, seed, ms: e.ms, skill: d.skill, item: nameOfItem, before, after, server,
        lagMs: sample && sample.ms - e.ms, intervening, inputsAgree, lateGain,
        lateCells: d.skill === 'craft' ? d.lateCells?.join('/') : undefined,
        inputs: d.skill === 'craft' && sample ? Object.keys(d.inputs).map(item =>
          item + '=' + (d.after[item] ?? 0) + '/' + sample.inventory[item]).join(' ') : undefined,
        collector: d.skill === 'pickup' ? d.collector : undefined,
        approaches: d.skill === 'pickup' ? d.approaches : undefined,
        window: d.skill === 'craft' ? d.window.join('/') : undefined }]
    })
    const pickups = checks.filter(x => x.skill === 'pickup')
    const crafts = checks.filter(x => x.skill === 'craft')
    const serverLog = readFileSync(join(dir, 'paper.log'), 'utf8')
    assert.match(serverLog, /Stopping server/)
    const transfers = observations.flatMap(e => e.detail.skill === 'handoff' ? [e.detail.result] : [])
    const summary = {
      batch: name, seed, item: info.item, updates: model.updates, sha256: info.beforeSha256, status: info.status,
      completedMs: info.completeMs, costMs: info.costMs, stored: info.stock, received: info.received,
      resumedMs: info.resumedMs, failed: info.failedActions, replayed, forced,
      recallSignals, recallFlips, recipeFlips: noRecipes ? recipeFlips : undefined,
      reservationFlips: noReserve ? reservationFlips : undefined,
      pickups: pickups.length, gains: pickups.filter(x => x.after > x.before).length,
      crafts: crafts.length, noOutput: crafts.filter(x => x.after <= x.before).length,
      lateGains: crafts.filter(x => x.lateGain).length,
      returns: observations.filter(x => x.detail.skill === 'table' && x.detail.result === 'confirmed').length,
      protected: !!experiment?.protectHandoff, verifiedGrid: !!experiment?.verifyGrid,
      gridWaitMs: experiment?.gridWaitMs ?? 0,
      confirmCells: !!experiment?.confirmCells,
      delayedConfirmations: observations.reduce((n, e) => n +
        (e.detail.skill === 'craft' ? e.detail.lateCells?.length ?? 0 : 0), 0),
      cellOneFailures: events.filter(e => e.type === 'action' && !e.success &&
        e.result.includes('Ingredient was not placed in cell 1')).length,
      reservedDrops: transfers.filter(result => result === 'reserved').length,
      recipientCollections: transfers.filter(result => result === 'recipient').length,
      selfCollections: transfers.filter(result => result === 'self').length,
      otherCollections: transfers.filter(result => result === 'other').length,
      vanished: transfers.filter(result => result === 'gone').length,
      sampled: checks.filter(x => x.server !== undefined).length,
      disagreements: checks.filter(x => x.server !== undefined && (x.server !== x.after || x.inputsAgree === false)).length,
      trace: hash(file), feedback: hash(join(dir, 'training.jsonl')),
    }
    return { summary, checks }
  })
}

if (import.meta.main) {
  const batches = process.argv.slice(2)
  assert.ok(batches.length && new Set(batches).size === batches.length, 'Supply distinct evaluation batch names')
  const reports = batches.flatMap(auditFieldBatch)
  const output = mkdtempSync('.benchmark/field-audit-')
  csv(join(output, 'trials.csv'), reports.map(r => r.summary))
  const samples = reports.flatMap(r => r.checks)
  if (samples.length) csv(join(output, 'samples.csv'), samples)
  console.table(reports.map(({ summary: { batch, item, status, completedMs, failed, replayed, forced, returns,
    sampled, disagreements } }) => ({ batch, item, status, completedMs, failed, replayed, forced, returns,
    sampled, disagreements })))
  console.log('Verified', reports.length, 'field trials in', output)
}
