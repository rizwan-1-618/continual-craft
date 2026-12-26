import assert from 'node:assert/strict'
import { join } from 'node:path'
import { csv, hash, json } from '../../benchmark/evidence.ts'
import { createOnlineLearner, readOnlineCheckpoint, saveOnlineCheckpoint } from '../../src/online-learner.ts'
import { demonstrations } from '../building.ts'
import { measure } from '../building-experiment.ts'
import { curriculum } from '../curriculum.ts'
import { digest } from '../general.ts'
import { familiar, productionCases } from './tasks.ts'

const [dir, baseline, dest] = process.argv.slice(2)
const chosen = join(dir, 'candidate.json')
const hashes = json<{ source: string; checkpoint: string }>(join(dir, 'selection.json'))
assert.equal(hash(baseline), hashes.source)
assert.equal(hash(chosen), hashes.checkpoint)
const stream = productionCases('train')
const lessons = productionCases('validation')
const prior = curriculum('validation')
const blocks = ['farm', 'paper_and_seeds', 'color_and_sand', 'building']
const bucket = (task: string) => Math.floor(familiar.indexOf(task) / 4)
const examples = blocks.map((_, i) => demonstrations(stream.filter(r => bucket(r.task) === i)))
const before = digest(examples)
const rows = []
for (const [model, path] of [['v3', baseline], ['v4', chosen]]) {
  const start = readOnlineCheckpoint(path)
  const originalSlots = new Set(start.memory.map(e => digest(e)))
  for (const reverse of [false, true]) for (const replay of [false, true]) {
    const order = reverse ? [3, 2, 1, 0] : [0, 1, 2, 3]
    const learner = createOnlineLearner(start, { replay })
    let steps = 0
    for (const [phase, i] of [-1, ...order].entries()) {
      if (i >= 0) {
        for (const episode of examples[i]) {
          learner.resetContext()
          for (const row of episode) {
            learner.observe(row, 'demonstration')
            steps++
          }
        }
      }
      const state = learner.snapshot()
      assert.equal(state.updates, start.updates + steps)
      assert.deepEqual(state.ranker, start.ranker)
      assert.equal(state.memory.length, 64)
      const tested = measure(lessons, state)
      const retained = measure(prior, state)
      const slots = state.memory.filter(e => !originalSlots.has(digest(e))).length
      const score = { model, reverse, replay, phase, after: blocks[i] ?? 'initial', steps, slots,
        old: retained.filter(r => r.success).length, oldN: retained.length,
        wins: tested.filter(r => r.success).length, cases: tested.length,
        cost: tested.reduce((s, r) => s + r.cost, 0),
        ...Object.fromEntries(blocks.map((block, j) =>
          [block, tested.filter(r => bucket(r.task) === j && r.success).length])),
        admissionRng: state.rng, replayRng: state.replayRng, checkpoint: digest(state) }
      rows.push(score)
      if (phase === 4) {
        const file = [model, reverse ? 'reverse' : 'forward', replay ? 'replay' : 'none'].join('-')
        saveOnlineCheckpoint(join(dir, file + '.json'), state)
        console.log(file, steps, slots, score.old, score.wins, score.cost)
      }
    }
  }
}
assert.equal(before, digest(examples))
for (const a of rows.filter(x => x.replay)) {
  const b: { admissionRng: number; slots: number } = rows.find(x => !x.replay && x.reverse === a.reverse && x.model === a.model && x.phase === a.phase)!
  assert.equal(a.admissionRng, b.admissionRng)
  assert.equal(a.slots, b.slots)
}
csv(join(dest, 'continual.csv'), rows)
console.log('Demonstration digest', before)
