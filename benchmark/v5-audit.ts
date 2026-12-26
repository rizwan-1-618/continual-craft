// Offline only. Preserve every attempt and compare the logged decisions with
// the final Python implementation, including the controls played by TypeScript.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { confirmLateCraft } from '../src/crafting-grid.ts'
import { pythonPolicy, type PythonScores } from '../src/python-bridge.ts'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { hash, json, lines, summarizeRun, type Result } from './evidence.ts'

const root = process.argv[2]
const confirm = process.argv.includes('--confirm')
const head = join(root, 'selected.json')
const trials = []
const settings = new Map<number, unknown>()
for (const arm of confirm ? ['v5'] : ['v3', 'v4', 'v5']) {
  const folders = readdirSync(root).filter(name => name.startsWith((confirm ? 'confirmation-' : 'paper-') + arm + '-'))
  assert.equal(folders.length, 1, 'Use a fresh folder for each comparison')
  const batch = join(root, folders[0])
  for (const seed of [201, 202]) {
    const dir = join(batch, String(seed))
    const result = json<Result & { headHash?: string }>(join(dir, 'result.json'))
    assert.equal(result.arm, arm)
    assert.equal(result.seed, seed)
    assert.equal(result.headHash, arm === 'v5' ? hash(head) : undefined)
    const paper = readFileSync(join(dir, 'paper.log'), 'utf8')
    assert.match(paper, /Default game type: SURVIVAL/)
    assert.match(paper, /Stopping server/)
    const { info, failures, rows } = summarizeRun(batch, result, 'legacy', String(seed))
    const trace = lines<{ type: string; selected?: string; choices: PythonScores[]; controls: unknown
      course: unknown; experiment: unknown }>(join(dir, 'events.jsonl'))
    const setup = trace.find(e => e.type === 'trial_setup')!
    const fixture = [setup.controls, setup.course, setup.experiment, result.scenario]
    if (!settings.has(seed)) settings.set(seed, fixture)
    assert.deepEqual(fixture, settings.get(seed))
    assert.equal(Boolean((setup.experiment as { confirmLateCraft?: boolean }).confirmLateCraft), confirm)
    const confirmed = trace.filter(e => e.type === 'action' && (e as { result?: string }).result?.includes('confirmed after a delayed inventory update')).length
    const recorded = trace.filter(e => e.type === 'field_choice')
    const initial = readOnlineCheckpoint(join(batch, 'online-initial.json'))
    const worker = await pythonPolicy(initial, { head: arm === 'v5' ? head : undefined })
    let project = 0, scores = 0, maxError = 0
    try {
      for (const row of rows) {
        const choice = await worker.decide(row)
        assert.equal(choice.selected, row.selected)
        if (row.phase === 'project') {
          const logged = recorded[project++]
          assert.equal(logged.selected, row.selected)
          assert.equal(logged.choices.length, choice.rows.length)
          for (const [i, x] of choice.rows.entries()) {
            const y = logged.choices[i]
            assert.equal(x.id, y.id)
            assert.equal(x.eligible, y.eligible)
            if (arm === 'v5') assert.equal(x.general, y.general)
            maxError = Math.max(maxError, Math.abs(y.score - x.score))
            scores++
          }
        }
        await worker.observe(row)
      }
      assert.deepEqual((await worker.snapshot()).base, initial)
    } finally { worker.close() }
    assert.equal(project, recorded.length)
    assert.ok(maxError < 1e-8, arm + ' score error ' + maxError)
    // A cursor verification error can precede the actual inventory delta.
    // Keep the original error count and report the later observation separately.
    const laterGains = []
    for (const [i, row] of rows.entries()) {
      if (row.outcome !== 'failed' || !row.selected.startsWith('craft_') || !rows[i+1]) continue
      const item = row.selected.slice(6)
      const immediate = row.after.inventory[item] ?? 0
      const next = rows[i+1].before.inventory[item] ?? 0
      const pick = item === 'wooden_pickaxe'
      const verified = (pick || item === 'oak_fence') && await confirmLateCraft(row.before.inventory,
        () => rows[i+1].before.inventory, item, pick ? 1 : 3, { stick: 2, oak_planks: pick ? 3 : 4 },
        new AbortController().signal, 0)
      if (next > immediate) laterGains.push({ action: row.selected, immediate, next, verified })
    }
    const trial = { arm, seed, item: info.item, scenario: info.scenario, status: info.status,
      stock: info.stock, received: info.received, completedMs: info.completeMs, receiptMs: info.requestToReceiptMs,
      project, replayed: rows.length, scores, maxError, meanDecisionMs: result.meanProjectDecisionMs,
      deaths: result.deaths, confirmed, laterGains, failures: failures.map(f => ({ action: f.selected, reason: f.message })),
      baseSha256: info.beforeSha256, headSha256: result.headHash, eventsSha256: hash(join(dir, 'events.jsonl')) }
    trials.push(trial)
    console.log(arm, seed, trial.status, trial.replayed, maxError)
  }
}
writeFileSync(join(root, confirm ? 'confirmation.json' : 'survival.json'), JSON.stringify(trials, null, 2) + '\n')
