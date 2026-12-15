import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { json, lines } from './evidence.ts'

type Course = { side: 'east' | 'north' | 'west' | 'south'; distance: number; adjusted: boolean }
type Position = { x: number; y: number; z: number }
type Result = Course & {
  halfWidth: number; index: number; elapsedMs: number; landed: boolean; corrections: number
  start: Position; finish: Position; events: { event: string; grounded?: boolean; support?: string }[]
}

export function auditShore(base: string) {
  const plan = json<{ schedule: Course[]; budgetMs: number }>(join(base, 'plan.json'))
  const rows = lines<Result>(join(base, 'results.jsonl'))
  const server = readFileSync(join(base, 'server.log'), 'utf8')
  assert.equal(plan.budgetMs, 6000)
  assert.equal(rows.length, 16)
  assert.deepEqual(rows.map(({ side, distance, adjusted }) => ({ side, distance, adjusted })), plan.schedule)
  const pairs = new Set<string>()
  const arms = new Set<string>()
  const results = rows.map((r, i) => {
    assert.equal(r.index, i)
    const { side, distance, adjusted, halfWidth, corrections, elapsedMs } = r
    assert.ok(['east', 'west', 'north', 'south'].includes(side) && [1, 3].includes(distance))
    assert.equal(halfWidth, adjusted ? Math.fround(0.6) / 2 + 1e-6 : 0.3)
    assert.ok(Number.isSafeInteger(corrections) && corrections >= 0)
    assert.ok(Number.isSafeInteger(elapsedMs) && elapsedMs > 0)
    const key = side + '-' + distance
    pairs.add(key)
    arms.add(key + '-' + adjusted)
    const confirmed = (tag: string) => server.includes('[ShoreTest' + (i + 1) + '] shore_' + i + '_' + tag)
    assert.ok(confirmed('start'))
    assert.equal(r.start.x, 0.5)
    assert.equal(r.start.z, 0.5)
    assert.ok(r.start.y >= 78 && r.start.y < 80)
    const dry = confirmed('dry')
    const stable = confirmed('stable')
    assert.equal(r.landed, dry && stable && elapsedMs <= plan.budgetMs)
    assert.ok(!stable || dry)
    if (r.landed) {
      assert.equal(r.finish.y, 80)
      const axis = side === 'east' || side === 'west' ? 'x' : 'z'
      const sign = side === 'east' || side === 'south' ? 1 : -1
      assert.ok(sign * Math.floor(r.finish[axis]) >= distance)
    }
    return { trial: i + 1, side, distance, variant: adjusted ? 'aligned' : 'stock', halfWidth,
      corrections, elapsedMs, wetStart: true, dry, stable, landed: r.landed,
      endX: r.finish.x, endY: r.finish.y, endZ: r.finish.z }
  })
  assert.equal(pairs.size, 8)
  assert.equal(arms.size, 16)
  return results
}
