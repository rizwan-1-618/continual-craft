// Integration test with a real worker, using a copy of the selected head.
import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { auditPlay } from '../benchmark/free-audit.ts'
import { json } from '../benchmark/evidence.ts'
import { newOnlineCheckpoint, saveOnlineCheckpoint, workshopCheckpoint } from '../src/online-learner.ts'
import { orderProfile } from '../src/order-policy.ts'
import { sessionPolicy, siteKey } from '../src/session-policy.ts'
import { createProjects } from '../src/projects.ts'
import { context, attempt } from './junctions.ts'

const head = join(process.argv[2], process.argv.includes('--candidate') ? 'candidate.json' : 'selected.json')
const initial = workshopCheckpoint(newOnlineCheckpoint())
initial.orderProfile = orderProfile
const site = siteKey('example', 'overworld', { x: -1, y: 80, z: 7 })
assert.equal(site, 'example/overworld/-1/10/0')
for (const frozen of [true, false]) {
  const folder = mkdtempSync(join(tmpdir(), 'v5-replay-'))
  try {
    const settings = { python: true, pythonHead: true, maskChoices: true, frozen, projects: true }
    writeFileSync(join(folder, 'settings.json'), JSON.stringify(settings))
    for (const file of ['initial', 'open']) {
      saveOnlineCheckpoint(join(folder, file + '-model.json'), initial)
      copyFileSync(head, join(folder, file + '-head.json'))
    }
    const events: object[] = [{ event: 'spawn' }]
    const project = createProjects(e => events.push(e))
    const objective = project.select({ sources: ['birch_log'], tableVisible: true, chestVisible: true,
      inventory: {}, stocked: () => 0 })!
    const c = { ...context(), objective }
    const policy = await sessionPolicy(folder, settings, 'open')
    try {
      await policy.reset()
      const choice = await policy.decide(c, site)
      assert.ok(choice.selected)
      const cancelled = { ...attempt(c, choice.selected, false), outcome: 'cancelled' as const }
      assert.equal(await policy.observe(cancelled, site), 0)
      assert.deepEqual((await policy.snapshot()).head, json(head))
      const row = attempt(c, choice.selected, false)
      events.push({ event: 'decision', context: c, ...choice, site, offered: c.candidates.map(x => x.id) })
      const updates = await policy.observe(row, site)
      project.observe(row)
      await policy.save()
      events.push({ event: 'skill', segment: c.segment, updates, selected: row.selected, outcome: row.outcome,
        after: row.after, result: 'blocked', position: { x: -1, y: 80, z: 7 } }, { event: 'disconnected' })
      const doc = json<{ updates: number; visits: unknown[] }>(join(folder, 'open-head.json'))
      assert.equal(doc.updates, frozen ? 0 : 1)
      assert.equal(doc.visits.length, frozen ? 0 : 1)
      await policy.reset()
      const recalled = await policy.decide(c, site)
      const other = await policy.decide(c, site + '/other')
      const delta = (answer: typeof recalled) => {
        const score = answer.scores.find(s => s.id === row.selected)!
        return 'spatial' in score ? score.spatial : undefined
      }
      assert.equal(delta(recalled), frozen ? 0 : -.5)
      assert.equal(delta(other), 0)
      const neutral = await policy.decide({ ...c, objective: { item: 'free_play', quantity: 1 } }, site)
      assert.ok(neutral.scores.every(x => x.general === 0))
    } finally { policy.close() }
    const restored = await sessionPolicy(folder, settings, 'open')
    try {
      const snapshot = await restored.snapshot()
      const doc = snapshot.head as { updates: number; visits: unknown[]; replay: { x: number[][] }[] }
      assert.equal(doc.visits.length, frozen ? 0 : 1, 'runtime restart must restore learned visits')
      assert.deepEqual(doc, json(join(folder, 'open-head.json')))
      if (!frozen) {
        const masked = { ...c, candidates: c.candidates.map((x, i) => ({ ...x, failedRecently: i !== 0 })) }
        const forced = await restored.decide(masked, site)
        assert.ok(forced.forced && forced.selected)
        assert.ok(forced.scores.every(x => !('route' in x)), 'one legal exit cannot be reranked')
        await restored.observe(attempt(masked, forced.selected, false), site)
        const after = (await restored.snapshot()).head as typeof doc
        assert.equal(after.updates, doc.updates, 'forced actions must not train a preference')
        assert.equal(after.visits.length, doc.visits.length + 1)
        const pair = { ...c, candidates: c.candidates.map((x, i) => ({ ...x, failedRecently: i === 1 })) }
        const choice = await restored.decide(pair, site)
        assert.ok(choice.selected)
        assert.ok(!('route' in choice.scores[1]))
        await restored.observe(attempt(pair, choice.selected, false), site)
        const updated = (await restored.snapshot()).head as typeof doc
        assert.equal(updated.replay[0].x.length, 2, 'masked choices must not enter replay')
      }
    } finally { restored.close() }
    writeFileSync(join(folder, 'activity.jsonl'), events.map(x =>
      JSON.stringify({ time: '2026-12-17T00:00:00Z', ...x })).join('\n'))
    const check = await auditPlay(folder)
    assert.equal(check.replayed, 1)
    assert.equal(check.updates, frozen ? 0 : 1)
    if (!frozen) {
      copyFileSync(head, join(folder, 'open-head.json'))
      await assert.rejects(sessionPolicy(folder, settings, 'open'), /pair mismatch/)
      await assert.rejects(auditPlay(folder), /pair mismatch/)
    }
    console.log('V5 session replay succeeded, frozen =', frozen)
  } finally { rmSync(folder, { recursive: true, force: true }) }
}
