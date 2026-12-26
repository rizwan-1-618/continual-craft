// Hold the same states and first search transition across policies.
// Separate the original online score from the frozen head on each exit.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { csv } from '../../benchmark/evidence.ts'
import { createOnlineLearner, generalistCheckpoint, readOnlineCheckpoint } from '../../src/online-learner.ts'
import type { TrainingTransition } from '../../src/training-data.ts'
import { searchCases } from './search.ts'
import { runWorkshop } from '../workshop.ts'

const [dir, dest] = process.argv.slice(2)
const read = (id: string) => readOnlineCheckpoint(join(dir, id + '.json'))
const large = read('search-candidate')
const compact = read('v3-search')
const cross = generalistCheckpoint(compact, large.ranker!)
const models = { original: read('candidate'), corrected: large, adapted: compact, combined: cross }
const rows: { seed: number; goal: string; model: string; selected?: string; alternative: string
  onlineGap: number; headGap: number; totalGap: number; recallGap: number }[] = []
for (const { spec } of [...searchCases('test'), ...searchCases('test', true)].filter(x => x.spec.seed % 100 === 0)) {
  const history: TrainingTransition[] = []
  runWorkshop({ ...spec, reveal: undefined }, c => {
    if (history.length === 0) return 'inspect_supply_chest'
    if (history.length === 1) return 'explore_south'
    const south = c.candidates.find(a => a.id === 'explore_south')!
    assert.ok(south.triedRecently)
    for (const [model, state] of Object.entries(models)) {
      const learner = createOnlineLearner(state, { learn: false, rules: 'full' })
      for (const r of history) learner.observe(r)
      const choices = learner.eligible(c).filter(a => a.id.startsWith('explore_'))
      if (!choices.includes(south)) continue
      const bestOther = choices.filter(x => x !== south)
        .sort((a, b) => learner.score(c, b) - learner.score(c, a))[0]
      const a = learner.explain(c, south), b = learner.explain(c, bestOther)
      const head = (a.general ?? 0) - (b.general ?? 0)
      rows.push({ seed: spec.seed, goal: spec.order.item, model, selected: learner.choose(c), alternative: bestOther.id,
        onlineGap: a.total - b.total - head, headGap: head, totalGap: a.total - b.total,
        recallGap: a.recallBonus - b.recallBonus })
    }
    return undefined
  }, row => history.push(row))
}
csv(join(dest, 'direction-scores.csv'), rows)
for (const model of Object.keys(models)) {
  const group = rows.filter(r => r.model === model)
  const avg = (k: 'onlineGap' | 'headGap' | 'totalGap') => group.reduce((s, x) => s + x[k], 0) / group.length
  console.log(model, group.filter(r => r.selected === 'explore_south').length, group.length,
    avg('onlineGap'), avg('headGap'), avg('totalGap'))
}
