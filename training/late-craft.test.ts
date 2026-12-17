import assert from 'node:assert/strict'
import test from 'node:test'
import { confirmLateCraft } from '../src/crafting-grid.ts'

const before = { stick: 4, oak_planks: 6 }
const used = { stick: 2, oak_planks: 4 }
const delivered = { stick: 2, oak_planks: 2, oak_fence: 3 }

test('late receipt requires the full batch and ingredient deltas', async () => {
  const signal = new AbortController().signal
  let polls = 0
  assert.equal(await confirmLateCraft(before, () => polls++ ? delivered : before,
    'oak_fence', 3, used, signal, 1), true)
  for (const after of [before, { ...delivered, oak_fence: 1 }, { ...before, oak_fence: 3 }, { ...delivered, stick: 0 }]) {
    assert.equal(await confirmLateCraft(before, () => after, 'oak_fence', 3, used, signal, 0), false)
  }
  await assert.rejects(confirmLateCraft(before, () => delivered, 'oak_fence', 3, used, AbortSignal.abort()), { name: 'AbortError' })
})
