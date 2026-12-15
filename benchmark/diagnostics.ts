import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  createOnlineLearner, observedTargets, readOnlineCheckpoint, type OnlineCheckpoint,
} from '../src/online-learner.ts'
import type { EvaluationControls } from '../src/benchmark-protocol.ts'
import type { TrainingTransition } from '../src/training-data.ts'
import { hash, json, lines, type Row } from './evidence.ts'
import { restoredChecks, routeAssignments, routeContext, routeSchedule } from './routes.ts'
import { changeInWeights } from './transfer.ts'

// Rank exactly the same offered alternatives before advancing the recorded
// history. Changes in a winner do not tell us an unplayed action's outcome.
export function inspectTrajectory(state: OnlineCheckpoint, rows: Row[], verifyLive: boolean, rules?: EvaluationControls['rules']) {
  const model = createOnlineLearner(state, { learn: false, rules })
  const noRecall = createOnlineLearner(state, { learn: false, recall: false, rules })
  const noHistory = createOnlineLearner(state, { learn: false, rules })
  const scores = { decisions: 0, matches: 0, failures: 0, candidates: 0, withRecallBonus: 0,
    decisionsWithBonus: 0, tiedTop: 0, recallSwaps: 0, historySwaps: 0, guardSwaps: 0, preferenceSwaps: 0,
    failureSSE: 0, acquisitionSSE: 0, depositSSE: 0, outsideUnitRange: 0, predictedFailureSum: 0 }
  const examples = []
  const margins = [], tools = []
  for (const row of rows) {
    if (row.phase === 'project' && row.outcome !== 'cancelled') {
      const choices = row.candidates.map(c => ({ ...c, ...model.explain(row, c) }))
      const eligible = new Set(model.eligible(row).map(x => x.id))
      const available = choices.filter(c => eligible.has(c.id))
      assert.ok(available.length, 'Executed decision has no eligible action at ' + row.ms)
      const best = available.reduce((a, b) => b.total > a.total ? b : a)
      const unguarded = choices.reduce((a, b) => b.total > a.total ? b : a)
      // Recompute in the ranker's own order. Subtracting the preference
      // after rounding can break a true tie even when all heads agree.
      const utility = (c: typeof best) => c.heads[3] + 0.7 * c.heads[1] + c.heads[2] - c.heads[0] + c.recallBonus
      const withoutPolicy = available.reduce((a, b) => utility(b) > utility(a) ? b : a)
      const withoutRecall = noRecall.choose(row)
      const withoutHistory = noHistory.choose(row)
      assert.equal(best.id, model.choose(row))
      if (verifyLive) assert.equal(best.id, row.selected, 'Frozen replay diverged at ' + row.ms + ' ms')
      const selected = choices.find(c => c.id === row.selected)!
      const targets = observedTargets(row)
      scores.decisions++
      scores.tiedTop += Number(available.some(c => c.id !== best.id && c.total === best.total))
      scores.matches += Number(best.id === row.selected)
      scores.failures += targets[0]
      scores.candidates += choices.length
      scores.withRecallBonus += choices.filter(c => c.recallBonus !== 0).length
      scores.decisionsWithBonus += Number(choices.some(c => c.recallBonus !== 0))
      scores.recallSwaps += Number(best.id !== withoutRecall)
      scores.historySwaps += Number(best.id !== withoutHistory)
      scores.guardSwaps += Number(best.id !== unguarded.id)
      scores.preferenceSwaps += Number(best.id !== withoutPolicy.id)
      scores.failureSSE += (selected.heads[0] - targets[0]) ** 2
      scores.acquisitionSSE += (selected.heads[1] - targets[1]) ** 2
      scores.depositSSE += (selected.heads[2] - targets[2]) ** 2
      scores.predictedFailureSum += selected.heads[0]
      scores.outsideUnitRange += selected.heads.slice(0, 3).filter(v => v < 0 || v > 1).length
      if (verifyLive) {
        if (row.objective.item === 'wooden_axe' || row.objective.item === 'wooden_pickaxe') {
          const { item, quantity } = row.objective
          const { stocked, inventory } = row.before
          const held = inventory[item] ?? 0
          const store = choices.find(c => c.id === 'store_' + item)
          const recipe = choices.find(c => c.id === 'craft_' + item)
          // Preserve offer order when scores tie. The retry guard falls
          // back to the full menu if all choices have failed recently.
          const ranked = [...available].sort((a, b) => b.total - a.total)
          const rank = (c: typeof store) => c && ranked.includes(c) ? ranked.indexOf(c) + 1 : undefined
          tools.push({ ms: row.ms, item, quantity, stocked, held,
            covered: stocked !== null && stocked < quantity && stocked + held >= quantity,
            selected: best.id, outcome: row.outcome, selectedScore: best.total, withoutGuard: unguarded.id,
            offered: choices.length, eligible: available.length, storeOffered: !!store,
            storeExcluded: !!store && !available.includes(store), storeRank: rank(store), storeScore: store?.total,
            recipeOffered: !!recipe, recipeExcluded: !!recipe && !available.includes(recipe),
            recipeRank: rank(recipe), recipeScore: recipe?.total,
            wrongRecipe: best.id.startsWith('craft_wooden_') && best.id !== 'craft_' + item })
        }
        // Compare two *eligible* choices in the recorded state. The guard
        // can suppress a higher score. Keep that separate from the margin.
        const rival = available.filter(c => c.id !== best.id).sort((a, b) => b.total - a.total)[0]
        if (rival) {
          const effect = {
            failure: rival.heads[0] - best.heads[0],
            acquisition: 0.7 * (best.heads[1] - rival.heads[1]),
            deposit: best.heads[2] - rival.heads[2],
            credit: best.heads[3] - rival.heads[3],
            preference: best.preference - rival.preference,
            recall: best.recallBonus - rival.recallBonus,
          }
          const margin = best.total - rival.total
          assert.ok(Math.abs(Object.values(effect).reduce((sum, n) => sum + n, 0) - margin) < 1e-9)
          margins.push({ ms: row.ms, selected: best.id, runnerUp: rival.id, outcome: row.outcome,
            eligible: available.length, offered: choices.length, selectedScore: best.total, nextScore: rival.total,
            topTies: available.filter(c => c.total === best.total).length,
            ...effect, margin, withoutRecall, withoutHistory, withoutPreference: withoutPolicy.id, withoutGuard: unguarded.id })
        }
      }
      if (best.id !== withoutRecall || best.id !== withoutHistory || best.id !== unguarded.id || best.id !== withoutPolicy.id) {
        examples.push({ ms: row.ms, executed: row.selected, outcome: row.outcome, winner: best.id,
          withoutRecall, withoutHistory, withoutGuard: unguarded.id, withoutPreference: withoutPolicy.id,
          bonus: best.recallBonus, preference: best.preference, failurePrediction: best.heads[0],
          score: best.total, alternativeBonus: choices.find(c => c.id === withoutRecall)?.recallBonus })
      }
    }
    // Preserve help and cancellation boundaries. Direct help pickups can
    // bypass the ranker, so no help decision is counted in the denominator.
    model.observe(row)
    noRecall.observe(row)
  }
  return { scores, examples, margins, tools }
}

type RouteRow = ReturnType<typeof routeSchedule>[number] & {
  round: number; transition: TrainingTransition; selected: string; ms: number; outcome: string
  predictions: { frozen: string; weights: string; withRecall: string; noReplayWeights: string
    reversedOffer: string; scores: number[] }
  result: string; updates: number; correct: boolean; reached: boolean
}

// Attribute a restored route's score to the exact records used by the
// ranker. With a single example of unit utility the recall term equals
// similarity times 0.3. This finds even zero-utility examples, which
// still affect the denominator. All probes operate on read-only copies.
export function inspectRouteRecall(saved: OnlineCheckpoint, ctx: ReturnType<typeof routeContext>) {
  const options = { learn: false, guard: false }
  const full = createOnlineLearner(saved, options)
  const empty = createOnlineLearner(saved, { ...options, recall: false })
  const probes = saved.memory.map((example, slot) => ({
    slot, target: example.target,
    lookup: createOnlineLearner({ ...saved, memory: [{ ...example, target: [0, 0, 1, 0] }] }, options),
  }))
  return ctx.candidates.flatMap(candidate => {
    const matches = probes.map(({ slot, target, lookup }) => ({
      slot, target, scale: lookup.explain(ctx, candidate).recallBonus,
    })).filter(x => x.scale > 0).sort((a, b) => b.scale - a.scale)
    const nearest = matches.slice(0, 3)
    const { recallBonus, total } = full.explain(ctx, candidate)
    const weightScore = empty.score(ctx, candidate)
    const common = { candidate: candidate.id, matches: matches.length, used: nearest.length, weightScore, recallBonus, total }
    // Keep both choices visible. An absent slot differs from a zero target.
    const records = nearest.length ? nearest : [null]
    const rows = records.map((match, index) => {
      if (!match) return { ...common, rank: null, slot: null, squaredDistance: null,
        failure: null, acquisition: null, deposit: null, credit: null, utility: null, contribution: 0 }
      const { slot, target, scale } = match
      const [failure, acquisition, deposit, credit] = target
      const utility = credit + 0.7 * acquisition + deposit - failure
      return { ...common, rank: index + 1, slot, squaredDistance: 1 - scale / 0.3,
        failure, acquisition, deposit, credit, utility, contribution: scale * utility / nearest.length }
    })
    assert.ok(Math.abs(rows.reduce((sum, e) => sum + e.contribution, 0) - recallBonus) < 1e-9)
    assert.ok(Math.abs(weightScore + recallBonus - total) < 1e-9)
    return rows
  })
}

export function auditRoutes(root: string, baseline?: string) {
  const recall: (ReturnType<typeof inspectRouteRecall>[number] & {
    seed: number; round: number; model: string; item: string; expected: string; selected: string; withoutRecall: string
  })[] = []
  const restored: { seed: number; round: number; model: string; item: string; cue: string; expected: string;
    selected: string; reached: boolean; outcome: string; withoutRecall: string; ms: number }[] = []
  const manifest = json<{ plan: { seed: number; originalSha256?: string; schedule: unknown[] }[] }>(join(root, 'plan.json'))
  if (baseline) assert.equal(hash(join(baseline, 'starting-model.json')), hash(join(root, 'starting-model.json')))
  const initial = readOnlineCheckpoint(join(root, 'starting-model.json'))
  const results = lines<{ seed: number; completed: number; error?: string }>(join(root, 'results.jsonl'))
  assert.equal(results.length, routeAssignments.length)
  const trips = routeAssignments.flatMap(assignment => {
    const { first, open, seed } = assignment
    const schedule = routeSchedule(first, open)
    const result = results.find(r => r.seed === seed)!
    const extra = baseline ? restoredChecks(assignment) : []
    assert.ok(!result.error && result.completed === schedule.length + extra.length)
    const planned = manifest.plan.find(r => r.seed === seed)!
    assert.deepEqual(planned.schedule, [...schedule, ...extra])
    const folder = join(root, String(seed))
    const rows = lines<RouteRow>(join(folder, 'routes.jsonl'))
    assert.equal(rows.length, schedule.length)
    const finalChecks = baseline ? lines<RouteRow>(join(folder, 'restored.jsonl')) : []
    assert.equal(finalChecks.length, extra.length)
    if (baseline) {
      const originalPath = join(baseline, String(seed), 'online-model.json')
      assert.equal(hash(originalPath), planned.originalSha256)
      for (const [j, r] of finalChecks.entries()) {
        const t = r.transition
        assert.equal(r.round, schedule.length + j + 1)
        for (const [key, value] of Object.entries(extra[j])) assert.equal(r[key as keyof RouteRow], value)
        const saved = readOnlineCheckpoint(r.restore === 'original' ? originalPath : join(folder, 'online-model.json'))
        const context = routeContext(r.item, t.before.health, t.before.hunger, false)
        const model = createOnlineLearner(saved, { learn: false, guard: false })
        const empty = createOnlineLearner(saved, { learn: false, guard: false, recall: false })
        assert.deepEqual(t, { ...context, selected: r.selected, outcome: r.outcome, after: t.after })
        assert.equal(model.choose(context), r.selected)
        assert.equal(empty.choose(context), r.predictions.weights)
        assert.equal(saved.updates, r.updates)
        for (const entry of inspectRouteRecall(saved, context)) {
          recall.push({ seed, round: r.round, model: r.restore!, item: r.item, expected: 'explore_' + r.open,
            selected: r.selected, withoutRecall: r.predictions.weights, ...entry })
        }
        restored.push({ seed, round: r.round, model: r.restore!, item: r.item, cue: r.item === first ? 'A' : 'B',
          expected: 'explore_' + r.open, selected: r.selected, reached: r.reached, outcome: r.outcome,
          withoutRecall: r.predictions.weights, ms: r.ms })
      }
    }
    // The only /execute tests after spawn are the origin and endpoint
    // checks. Cross-check the actual server console, separately from the bot.
    const paper = readFileSync(join(folder, 'paper.log'), 'utf8').split('RouteProbe joined the game')
    assert.equal(paper.length, 2)
    const checks = paper[1].match(/Test (passed|failed)/g) ?? []
    const executed = [...rows, ...finalChecks]
    assert.equal(checks.length, executed.length * 2)
    for (const [i, trip] of executed.entries()) {
      assert.equal(checks[2 * i], 'Test passed')
      assert.equal(checks[2 * i + 1] === 'Test passed', trip.reached)
    }
    const learner = createOnlineLearner(initial, { guard: false, replay: !baseline })
    const noReplay = createOnlineLearner(initial, { replay: false, guard: false })
    const frozen = createOnlineLearner(initial, { learn: false, guard: false, recall: false })
    const recs = rows.map((r, i) => {
      const t = r.transition
      const p = r.predictions
      const desired = 'explore_' + r.open
      const ctx = routeContext(r.item, t.before.health, t.before.hunger, r.index % 2 === 0)
      assert.equal(r.round, i + 1)
      for (const [key, value] of Object.entries(schedule[i])) assert.equal(r[key as keyof RouteRow], value)
      assert.deepEqual(t, { ...ctx, selected: r.selected, outcome: r.outcome, after: t.after })
      learner.resetContext()
      noReplay.resetContext()
      const snapshot = learner.snapshot()
      const weights = createOnlineLearner({ ...snapshot, memory: [] }, { learn: false, guard: false })
      const shadow = createOnlineLearner({ ...noReplay.snapshot(), memory: [] }, { learn: false, guard: false })
      const memoryOnly = createOnlineLearner({ ...initial, memory: snapshot.memory, updates: snapshot.updates },
        { learn: false, guard: false })
      assert.equal(p.frozen, frozen.choose(ctx))
      assert.equal(p.withRecall, learner.choose(ctx))
      assert.equal(p.weights, weights.choose(ctx))
      assert.equal(p.reversedOffer, weights.choose({ ...ctx, candidates: [...ctx.candidates].reverse() }))
      assert.equal(p.noReplayWeights, shadow.choose(ctx))
      assert.deepEqual(p.scores, ctx.candidates.map(c => weights.score(ctx, c)))
      assert.equal(r.selected, r.update ? p.withRecall : p.weights)
      assert.equal(r.correct, r.selected === desired)
      const panels = ctx.candidates.map(c => learner.explain(ctx, c))
      if (r.update) {
        learner.observe(t)
        noReplay.observe(t)
      }
      assert.equal(learner.snapshot().updates, r.updates)
      const sign = ctx.candidates[0].id === desired ? 1 : -1
      return { seed, first, initialOpen: open, round: r.round, stage: r.stage, trial: r.index,
        cue: r.item === first ? 'A' : 'B', item: r.item, updating: r.update, expected: desired,
        selected: r.selected, correct: r.correct, reached: r.reached, outcome: r.outcome, result: r.result,
        ms: r.ms, health: ctx.before.health, hunger: ctx.before.hunger, updates: r.updates,
        margin: sign * (p.scores[0] - p.scores[1]),
        recallShift: sign * (panels[0].recallBonus - panels[1].recallBonus),
        withRecallMargin: sign * (panels[0].total - panels[1].total),
        weights: p.weights, reversedOffer: p.reversedOffer,
        withRecall: p.withRecall, frozen: p.frozen, noReplayWeights: p.noReplayWeights,
        updatedMemoryOnly: memoryOnly.choose(ctx) }
    })
    assert.deepEqual(JSON.parse(JSON.stringify(learner.snapshot())), json(join(folder, 'online-model.json')))
    return recs
  })
  const changes = routeAssignments.map(({ seed }) => ({ seed, changes: changeInWeights(initial,
    readOnlineCheckpoint(join(root, String(seed), 'online-model.json'))) }))
  return { trips, changes, restored, recall }
}

// Fixed, successful *rule* decisions make it possible to count opposite
// changes even when two checkpoints have exactly the same net agreement.
// An alternative choice is unlabelled, so this is not a gameplay score.
export function compareChoices(start: OnlineCheckpoint, first: OnlineCheckpoint,
  second: OnlineCheckpoint, shadow: OnlineCheckpoint, rows: Row[]) {
  const models = [start, first, second, shadow].map(s =>
    createOnlineLearner({ ...s, memory: [] }, { learn: false, guard: false }))
  const counts = { eligible: 0, atStart: 0, afterFirst: 0, afterBoth: 0, withoutReplay: 0,
    gainedFirst: 0, lostFirst: 0, gainedSecond: 0, lostSecond: 0,
    changedSecond: 0, sameActionAfterReplay: 0 }
  for (const row of rows) {
    if (row.phase !== 'project' || row.outcome !== 'succeeded' || row.routeProbe || row.candidates.length < 2) continue
    // Deliberately never observe. These isolated probes have no recurrent
    // carry, direct retrieval or automatic recent-failure exclusion.
    const choices = models.map(m => m.choose(row))
    const [a, b, c, d] = choices.map(id => id === row.selected)
    counts.eligible++
    counts.atStart += Number(a)
    counts.afterFirst += Number(b)
    counts.afterBoth += Number(c)
    counts.withoutReplay += Number(d)
    counts.gainedFirst += Number(!a && b)
    counts.lostFirst += Number(a && !b)
    counts.gainedSecond += Number(!b && c)
    counts.lostSecond += Number(b && !c)
    counts.changedSecond += Number(choices[1] !== choices[2])
    counts.sameActionAfterReplay += Number(choices[2] === choices[3])
  }
  assert.equal(counts.afterFirst - counts.atStart, counts.gainedFirst - counts.lostFirst)
  assert.equal(counts.afterBoth - counts.afterFirst, counts.gainedSecond - counts.lostSecond)
  return counts
}

// Follow the adaptive process action by action, always choosing before
// showing a learner the recorded outcome. Only the live choice was executed.
export function inspectAdaptation(folder: string, cutoff: number, original: OnlineCheckpoint) {
  const rows = json<{ ms: number; transition: TrainingTransition }[]>(join(folder, 'feedback.json'))
  const start = readOnlineCheckpoint(join(folder, 'online-initial.json'))
  const adaptive = createOnlineLearner(start)
  const noRecall = createOnlineLearner(start, { recall: false })
  const frozen = createOnlineLearner(start, { learn: false })
  const beforeAll = createOnlineLearner(original, { learn: false })
  const trace = []
  for (const { ms, transition: row } of rows) {
    if (ms <= cutoff && row.phase === 'project' && row.outcome !== 'cancelled') {
      const live = adaptive.choose(row)
      assert.equal(live, row.selected, 'Adaptive choice mismatch at ' + ms)
      const scores = row.candidates.map(candidate => ({ id: candidate.id, ...adaptive.explain(row, candidate) }))
      const unguarded = scores.reduce((best, a) => a.total > best.total ? a : best)
      const chosen = scores.find(c => c.id === live)!
      const current = adaptive.snapshot()
      const reset = createOnlineLearner(current, { learn: false })
      trace.push({ ms, updates: current.updates, live, outcome: row.outcome, score: chosen.total,
        recallBonus: chosen.recallBonus, predictedFailure: chosen.heads[0], preference: chosen.preference,
        frozenAtEntry: frozen.choose(row), frozenAtStart: beforeAll.choose(row), withoutRecall: noRecall.choose(row),
        withoutHistory: reset.choose(row), withoutGuard: unguarded.id })
    }
    for (const m of [adaptive, noRecall, frozen, beforeAll]) m.observe(row)
  }
  assert.deepEqual(JSON.parse(JSON.stringify(adaptive.snapshot())), json(join(folder, 'online-model.json')))
  assert.deepEqual(noRecall.snapshot(), adaptive.snapshot())
  return trace
}

// Match complete encoded experiences, including targets and preference, as
// a multiset. Duplicate examples cannot count as multiple retained originals.
export function commonExperiences(start: OnlineCheckpoint, end: OnlineCheckpoint) {
  const remaining = start.memory.map(e => JSON.stringify(e))
  let n = 0
  for (const item of end.memory) {
    const slot = remaining.indexOf(JSON.stringify(item))
    if (slot >= 0) {
      n++
      remaining.splice(slot, 1)
    }
  }
  return n
}
