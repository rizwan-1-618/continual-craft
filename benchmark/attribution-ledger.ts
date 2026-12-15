import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { budgetSeconds, plan, ports } from './attribution-plan.ts'
import { directory, json, lines, type Result } from './evidence.ts'

type RecordRow = { id: string; name: string; attempt: number; port: number; result: Result }

// A stalled host can report "deadline" long after the entire budget passed
// without even one observation. The raw ledger remains immutable. Ordinary
// timeouts and early stops must never qualify for a replacement.
export function gapMs(events: { type: string; ms: number }[]) {
  const samples = events.filter(e => ['trial_started', 'server_sample', 'trial_error'].includes(e.type))
  return samples.reduce((gap, e, i) => i ? Math.max(gap, e.ms - samples[i - 1].ms) : gap, 0)
}
export function exclusion(status: Result['status'], gap: number) {
  if (status === 'error' || status === 'cancelled') return status
  if (status === 'deadline' && gap >= budgetSeconds * 1000) return 'observation_gap'
  return ''
}

export function ledger(folder: string) {
  const attempts = lines<RecordRow>(join(folder, 'attempts.jsonl'))
  const raw = lines<RecordRow>(join(folder, 'results.jsonl'))
  assert.deepEqual(raw, attempts.filter(x => !['cancelled', 'error'].includes(x.result.status)))
  const file = join(folder, 'recovery.jsonl')
  const recovery = existsSync(file) ? lines<RecordRow>(file) : []
  const results: RecordRow[] = []
  const seen = new Map<string, number>()
  const audit = [...attempts, ...recovery].map(({ id, name, attempt, port, result }, index) => {
    const entry = plan.find(x => x.id === id)
    assert.ok(entry && ports.includes(port))
    const { seed, task, scenario, policy } = result
    assert.deepEqual({ seed, task, scenario, policy }, entry.trial)
    assert.equal(name, id + '-' + attempt)
    assert.equal(attempt, 1 + (seen.get(id) ?? 0))
    if (index >= attempts.length) assert.ok(seen.has(id), 'Only interrupted runs can be repeated')
    assert.ok(!results.some(x => x.id === id), 'Repeated valid run ' + id)
    seen.set(id, attempt)
    const path = join(folder, name, directory(result))
    assert.deepEqual(json(join(path, 'result.json')), result)
    const maxGapMs = gapMs(lines(join(path, 'events.jsonl')))
    const excluded = exclusion(result.status, maxGapMs)
    if (!excluded) results.push({ id, name, attempt, port, result })
    return { id, attempt, port, status: result.status, maxGapMs, excluded, stock: result.lastInBudgetSample?.stock,
      received: result.lastInBudgetSample?.received, completedMs: result.completedAtMs }
  })
  return { results, audit, raw, recovery }
}
