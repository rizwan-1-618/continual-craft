import assert from 'node:assert/strict'
import { join } from 'node:path'
import { csv, hash, json } from '../../benchmark/evidence.ts'
import { type Ranker } from '../../src/generalist.ts'
import { createOnlineLearner, readOnlineCheckpoint } from '../../src/online-learner.ts'
import { seededRandom } from '../../src/recovery-network.ts'
import { createRouteMemory, type Mode } from '../../src/route-memory.ts'
import { attempt, context, orders, routes } from '../junctions.ts'

type Arm = { name: string; net?: Ranker; mode?: Mode; capacity?: number; online?: boolean; recent?: boolean }
const [dir, dest] = process.argv.slice(2)
const state = readOnlineCheckpoint(join(dir, 'candidate.json'))
const load = (seed: number) => json<Ranker>(join(dir, 'junction-' + seed + '.net.json'))
const goals = ['paper', 'hay_block', 'sandstone_slab']
const arms: Arm[] = [
  { name: 'v4', online: true }, { name: 'v4-recent', online: true, recent: true }, { name: 'last-outcome' },
  ...[17, 43, 91].map(seed => ({ name: 'learned-' + seed, net: load(seed) })),
  { name: 'learned-8', net: load(17), capacity: 8 },
  ...(['site-blind', 'goal-blind', 'feedback-blind'] as const).map(mode => ({ name: mode, net: load(17), mode })),
]

function run(arm: Arm, noise: number, interleaved: boolean) {
  let first = 0, acquired = 0, delayed = 0, correct = 0, trials = 0, changed = 0, after = 0
  let correctNorth = 0, correctEast = 0, correctSouth = 0
  let episodes = 0
  for (const mapping of orders) for (const order of orders) {
    // Match all environment random draws across policies.
    const random = seededRandom(67651 + episodes++)
    const memory = createRouteMemory(arm.net, arm.mode, arm.capacity)
    const model = arm.online && createOnlineLearner(state, { guard: false, recentMemory: arm.recent })
    for (const phase of [0, 1]) {
      // Two sites, distinct mappings for identical resource goals.
      // At phase 1 every solution shifts by one exit.
      const cues = [0, 1].flatMap(site => order.map(g => ({
        cue: { site: 'island-' + site, item: goals[g] }, target: routes[(mapping[g] + site + phase) % 3],
      })))
      const query = ({ cue }: typeof cues[number], rotate: number) => {
        const c = context(0, rotate)
        c.objective.item = cue.item
        if (model) model.resetContext()
        const choice = model ? model.choose(c) : memory.choose(cue, c.candidates.map(x => x.id))
        if (!choice) throw new Error('Missing route selection')
        return { c, choice }
      }
      for (let t = 0; t < 48; t++) {
        const index = interleaved ? t % 6 : Math.floor(t / 8)
        const repeat = interleaved ? Math.floor(t / 6) : t % 8
        const current = cues[index]
        const { c, choice } = query(current, Math.floor(random() * 3))
        const won = choice === current.target
        const found = won !== (random() < noise)
        if (model) model.observe(attempt(c, choice, found))
        else memory.observe({ ...current.cue, choice, found })
        if (!phase && !repeat) first += Number(won)
        if (phase && !repeat) changed += Number(won)
        if (phase && repeat >= 4) after += Number(won)
        if (repeat === 7) {
          acquired += Number(won)
          if (won && current.target === routes[0]) correctNorth++
          if (won && current.target === routes[1]) correctEast++
          if (won && current.target === routes[2]) correctSouth++
        }
        correct += Number(won)
        trials++
      }
      const before = memory.snapshot()
      for (const current of cues) {
        const ok = routes.every((_, k) => query(current, k).choice === current.target)
        delayed += Number(ok)
      }
      assert.deepEqual(memory.snapshot(), before)
    }
  }
  return { arm: arm.name, noise, interleaved, episodes, trials, correct, first, changed, initialN: episodes * 6,
    acquired, delayed, checks: episodes * 12, after, afterN: episodes * 24,
    correctNorth, correctEast, correctSouth,
    sha256: arm.net ? hash(join(dir, arm.name === 'learned-43' ? 'junction-43.net.json'
      : arm.name === 'learned-91' ? 'junction-91.net.json' : 'junction-17.net.json')) : undefined }
}

const scores = []
for (const arm of arms) {
  for (const noise of [0, .15]) for (const interleaved of [false, true]) scores.push(run(arm, noise, interleaved))
  console.log(arm.name, scores.slice(-4).map(r => [r.correct, r.delayed]))
}
csv(join(dest, 'routes.csv'), scores)
