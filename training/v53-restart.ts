// Offline check with real workers. A learning V5.3 session is saved the way
// the live client saves it, restarted from disk, and must then score and
// update exactly like the uninterrupted session.
//   node training/v53-restart.ts BASE V53_HEAD
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { pythonPolicy } from '../src/python-bridge.ts'
import type { DecisionContext } from '../src/training-data.ts'

const [base, head] = process.argv.slice(2)
if (!base || !head) throw Error('Expected BASE V53_HEAD')
const directions = ['explore_north', 'explore_east', 'explore_south', 'explore_west']
const item = 'oak_log'
const context = (rotation: number): DecisionContext => ({ segment: 1, phase: 'project', objective: { item, quantity: 1 },
  before: { inventory: {}, stocked: 0, hunger: 20, health: 20 }, tableVisible: false, chestVisible: false, nearbyHostiles: 0,
  candidates: directions.map((_, j) => ({ id: directions[(j + rotation) % 4], distance: 4, triedRecently: false, failedRecently: false })) })
type Worker = Awaited<ReturnType<typeof pythonPolicy>>

// Deterministic mix of found, empty and blocked outcomes at three sites.
async function play(worker: Worker, from: number, to: number) {
  const scores = []
  for (let step = from; step < to; step++) {
    const site = `restart/overworld/${step % 3}/10/0`
    const c = context(step)
    await worker.reset()
    const { selected, rows } = await worker.decide(c, site)
    assert.ok(selected)
    const heading = directions.indexOf(selected)
    const blocked = step % 7 === 3
    const found = !blocked && heading === (step % 3 + (step > 20 ? 1 : 0)) % 4
    const after: DecisionContext['before'] = { ...c.before, inventory: found ? { [item]: 1 } : {} }
    await worker.observe({ ...c, selected, outcome: found ? 'succeeded' : 'failed', after }, 'self', site,
      found || blocked ? undefined : 'empty')
    scores.push(rows.map(r => [r.id, r.score, r.route ?? null]))
  }
  return scores
}

const folder = mkdtempSync(join(tmpdir(), 'v53-restart-'))
const state = readOnlineCheckpoint(base)
const open = (file: string, model = state) => pythonPolicy(model, { head: file, learn: true })
try {
  const straight = await open(head)
  const expected = await play(straight, 0, 40)
  const final = await straight.snapshot() as { base: typeof state; head: { beliefs: Record<string, { open: number[] }>; filterUpdates: number } }
  straight.close()

  const first = await open(head)
  const before = await play(first, 0, 24)
  const saved = await first.snapshot()
  first.close()
  // The same serializer the live session uses. It writes 1.0 as 1.
  const file = join(folder, 'head.json')
  writeFileSync(file, JSON.stringify(saved.head) + '\n')
  const resumed = await open(file, saved.base)
  const after = await play(resumed, 24, 40)
  const end = await resumed.snapshot()
  resumed.close()

  assert.deepEqual([...before, ...after], expected)
  assert.deepEqual(end, final)
  assert.equal(final.head.filterUpdates, 40)
  assert.equal(Object.keys(final.head.beliefs).length, 3)
  assert.ok(expected.slice(3).every(rows => rows.every(r => r[2] !== null)))
  console.log('V5.3 restart reproduced 40 decisions and the final state, 3 sites,', final.head.filterUpdates, 'filter updates')
} finally { rmSync(folder, { recursive: true, force: true }) }
