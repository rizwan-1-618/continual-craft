import assert from 'node:assert/strict'
import { join } from 'node:path'
import { csv } from '../../benchmark/evidence.ts'
import { createOnlineLearner, readOnlineCheckpoint } from '../../src/online-learner.ts'
import { runWorkshop } from '../workshop.ts'
import { searchCases } from './search.ts'

const [dir, dest] = process.argv.slice(2)
const headings = ['explore_north', 'explore_east', 'explore_south', 'explore_west']
const cases = [...searchCases('test'), ...searchCases('test', true)].filter(r => r.spec.seed % 100 === 0)
assert.equal(cases.length, 16)
const rows = []
for (const file of ['search-candidate', 'v3-search']) {
  const state = readOnlineCheckpoint(join(dir, file + '.json'))
  for (const boundedSearch of [false, true]) {
    const model = createOnlineLearner(state, { learn: false, rules: 'full', boundedSearch })
    for (const variant of [...headings, 'missing', 'distant']) {
      let wins = 0, attempts = 0, searches = 0, cap = 0, stopped = 0
      for (const { spec } of cases) {
        const reveal = variant === 'missing' ? undefined : {
          ...spec.reveal!, afterMoves: variant === 'distant' ? 7 : 1,
          direction: variant === 'distant' ? undefined : variant,
        }
        model.resetContext()
        const result = runWorkshop({ ...spec, reveal }, model.choose, row => {
          searches += Number(row.selected.startsWith('explore_'))
          model.observe(row)
        })
        wins += Number(result.success)
        attempts += result.steps
        cap += Number(!result.success && result.steps === spec.limit)
        stopped += Number(!result.success && result.steps < spec.limit)
      }
      rows.push({ file, boundedSearch, variant, wins, cases: cases.length, attempts, searches, cap, stopped })
      console.log(file, boundedSearch, variant, wins, attempts, stopped)
    }
    assert.deepEqual(model.snapshot(), state)
  }
}
csv(join(dest, 'search-control.csv'), rows)
