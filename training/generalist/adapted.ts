import assert from 'node:assert/strict'
import { join } from 'node:path'
import { csv } from '../../benchmark/evidence.ts'
import { readOnlineCheckpoint } from '../../src/online-learner.ts'
import { buildingCases, negativeControls } from '../building.ts'
import { measure } from '../building-experiment.ts'
import { curriculum } from '../curriculum.ts'
import { productionCases, repairedCases } from './tasks.ts'

const [dir, dest] = process.argv.slice(2)
const suites = {
  familiar: productionCases('test'), transfer: productionCases('test', true), repaired: repairedCases(),
  old: curriculum('test'), building: buildingCases('test', 'transfer'), negative: negativeControls(),
}
const rows = []
for (const model of ['v3', 'v4']) {
  for (const reverse of [false, true]) for (const replay of [false, true]) {
    const file = [model, reverse ? 'reverse' : 'forward', replay ? 'replay' : 'none'].join('-')
    const state = readOnlineCheckpoint(join(dir, file + '.json'))
    assert.equal(state.version, 'minecraft-online-' + model)
    for (const [suite, lessons] of Object.entries(suites)) {
      const trials = measure(lessons, state)
      const misses = trials.filter(x => !x.success)
      rows.push({ model, reverse, replay, suite, updates: state.updates, wins: trials.length - misses.length,
        cases: trials.length, cost: trials.reduce((sum, x) => sum + x.cost, 0),
        misses: suite === 'negative' ? undefined : misses.map(x => x.seed).join(' ') })
    }
    console.log(file, rows.slice(-6).map(x => [x.wins, x.cases]))
  }
}
csv(join(dest, 'adapted.csv'), rows)
