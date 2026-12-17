// Same one-correct-heading fixtures as generalist/search-control.ts.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { pythonPolicy } from '../src/python-bridge.ts'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { play } from './v5-workshop.ts'
import { searchCases } from './generalist/search.ts'

const [base, dir, ...arms] = process.argv.slice(2)
const cases = [...searchCases('test'), ...searchCases('test', true)].filter(r => r.spec.seed % 100 === 0)
assert.equal(cases.length, 16)
const variants = ['explore_north', 'explore_east', 'explore_south', 'explore_west', 'distant']
for (const arm of arms) {
  const state = readOnlineCheckpoint(join(base, arm === 'v4' ? 'search-candidate.json' : 'v3-search.json'))
  const head = arm === 'v5' ? join(dir, 'selected.json') : undefined
  const results = []
  for (const boundedSearch of [false, true]) {
    const worker = await pythonPolicy(state, { head, boundedSearch })
    try {
      for (const variant of variants) {
        let wins = 0, steps = 0, cap = 0
        for (const { spec } of cases) {
          const distant = variant === 'distant'
          const reveal = { ...spec.reveal!, afterMoves: distant ? 7 : 1, direction: distant ? undefined : variant }
          const r = await play({ ...spec, reveal }, worker)
          wins += Number(r.success)
          steps += r.steps
          cap += Number(!r.success && r.steps === spec.limit)
        }
        results.push({ arm, boundedSearch, variant, wins, cases: cases.length, steps, cap })
        console.log(arm, boundedSearch, variant, wins, steps)
      }
      assert.deepEqual((await worker.snapshot()).base, state)
    } finally { worker.close() }
  }
  writeFileSync(join(dir, 'challenge-' + arm + '.json'), JSON.stringify(results, null, 2) + '\n')
}
