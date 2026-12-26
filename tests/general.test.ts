import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newOnlineCheckpoint } from '../src/online-learner.ts'
import type { TrainingTransition } from '../src/training-data.ts'
import { curriculum, demonstrate, stressCases, type Lesson } from '../training/curriculum.ts'
import { digest, evaluate, fit } from '../training/general.ts'
import { runWorkshop, type WorkshopCase } from '../training/workshop.ts'

function trace(spec: WorkshopCase) {
  const rows: TrainingTransition[] = []
  const result = runWorkshop(spec, demonstrate, row => rows.push(row))
  return { result, rows }
}

function lesson(task: string, condition: string) {
  return curriculum('test').find(l => l.task === task && l.condition === condition)!.spec
}

test('training, validation, primary and combined cases have disjoint seeds and woods', () => {
  const splits = [curriculum('train'), curriculum('validation'), curriculum('test'), stressCases()]
  assert.deepEqual(splits.map(s => s.length), [384, 128, 648, 72])
  assert.equal(new Set(splits.flat().map(l => l.spec.seed)).size, splits.flat().length)
  const woods = splits.flatMap(rows => [...new Set(rows.map(l => l.spec.wood))])
  assert.equal(new Set(woods).size, woods.length)
  assert.ok(splits.slice(0, 2).flat().every(l => !l.spec.next && l.task !== 'bread' && !l.spec.inventory?.wheat))
  assert.equal(splits[2].filter(l => l.task === 'bread').length, 72)
  assert.equal(splits[2].filter(l => l.spec.next).length, 72)
  for (const set of splits) {
    const pairs = new Set(set.map(l => l.task + '/' + l.condition))
    for (const key of pairs) {
      const rows = set.filter(l => l.task + '/' + l.condition === key)
      assert.equal(rows.length, set.length / pairs.size)
    }
  }
})

test('the demonstrator can finish every case, including replacement stock and combined faults', () => {
  const combined = stressCases()
  const forced = combined.map(l => ({ ...l, spec: { ...l.spec, failDeposit: true } }))
  const lessons = [...curriculum('train'), ...curriculum('validation'), ...curriculum('test'), ...combined, ...forced]
  for (const score of evaluate(lessons)) {
    assert.ok(score.success, 'seed ' + score.seed)
    assert.equal(score.stocked, score.quantity)
    assert.equal(score.received, score.receiptTarget)
    if (score.second) assert.equal(score.secondStock, 2)
  }
})

test('unknown stock stays hidden until inspected, including after an add or removal', () => {
  for (const condition of ['add', 'remove']) {
    const spec = lesson('wooden_axe', condition)
    const { result, rows } = trace(spec)
    assert.ok(result.success)
    const inspections = rows.filter(r => r.selected === 'inspect_supply_chest')
    assert.deepEqual(inspections.map(r => r.segment), [1, 3])
    assert.deepEqual(inspections.map(r => r.after.stocked), [0, 1 + spec.shift!])
    assert.equal(result.deposits, spec.order.quantity - spec.shift!)
    for (const row of rows.filter(r => r.before.stocked === null)) {
      assert.ok(row.candidates.every(c => !c.id.startsWith('store_')))
    }
  }
})

test('the same actions and full chest fail the joint test if the recipient misses the item', () => {
  const spec = lesson('sweet_berries', 'worksite')
  const success = trace(spec), lost = trace({ ...spec, loseHandoff: true })
  assert.deepEqual(success.rows, lost.rows)
  assert.ok(success.result.success && lost.result.complete)
  assert.equal(lost.result.tossed, spec.help!.quantity)
  assert.equal(lost.result.received, 0)
  assert.equal(lost.result.success, false)
})

test('a failed deposit preserves inventory and clears the failure flag after six other skills', () => {
  const { rows, result } = trace(lesson('stick', 'retry'))
  const failed = rows.findIndex(r => r.outcome === 'failed')
  assert.equal(result.failed, 1)
  assert.deepEqual(rows[failed].before, rows[failed].after)
  const flags = rows.slice(failed + 1, failed + 8).map(r =>
    r.candidates.find(c => c.id === 'store_stick')?.failedRecently)
  assert.deepEqual(flags, [true, true, true, true, true, true, false])
  assert.equal(rows[failed + 7].selected, 'store_stick')
})

test('building an empty worksite consumes materials and leaves a distinct chest for delivery', () => {
  const spec = lesson('chest', 'setup')
  const { result, rows } = trace(spec)
  assert.ok(result.success)
  assert.equal(result.placedTables, 1)
  assert.equal(result.placedChests, 1)
  assert.equal(rows.filter(r => r.selected === 'craft_chest').length, spec.order.quantity + 1)
  assert.equal(rows.filter(r => r.selected.startsWith('gather_log_')).length, 1 + 2 * (1 + spec.order.quantity))
  assert.deepEqual(result.inventory, {})
})

test('a second order carries inventory forward and cannot be skipped for a win', () => {
  const spec = lesson('stick', 'sequence')
  const { rows, result } = trace(spec)
  const i = rows.findIndex(r => r.objective.item === spec.next!.item)
  assert.ok(i > 0 && result.success)
  assert.deepEqual(rows[i].before.inventory, rows[i - 1].after.inventory)
  assert.equal(rows[i].before.stocked, null)
  assert.equal(rows[i].segment, rows[i - 1].segment + 1)
  const partial = runWorkshop({ ...spec, limit: i }, demonstrate)
  assert.equal(partial.stock.stick, spec.order.quantity)
  assert.equal(partial.success, false)
})

test('a missing ingredient, unavailable action or exhausted budget cannot manufacture success', () => {
  const spec = lesson('bread', 'fresh')
  assert.throws(() => runWorkshop(spec, () => 'store_bread'), /Unavailable/)
  assert.throws(() => runWorkshop({ ...spec, inventory: {} }, () => 'craft_bread'), /Unavailable/)
  const stalled = runWorkshop(spec, () => 'explore_west')
  assert.equal(stalled.steps, spec.limit)
  assert.equal(stalled.success, false)
})

test('small fits reproduce, reject overlapping seeds and leave the starting model intact', () => {
  const examples = (rows: Lesson[]) => rows.filter(l => l.task === 'log' && l.condition === 'fresh')
  const train = examples(curriculum('train')), validation = examples(curriculum('validation'))
  const initial = newOnlineCheckpoint(), before = digest(initial)
  assert.throws(() => fit(initial, train, train, 1), /leakage/)
  const first = fit(initial, train, validation, 2)
  assert.equal(digest(first), digest(fit(initial, train, validation, 2)))
  assert.equal(digest(initial), before)
  assert.equal(first.selected.updates, first.history[first.best].updates)
  assert.ok(first.history[1].updates > 0)
})
