// Post-hoc attribution. Replace only the adaptive base. Keep the search
// ranker fixed and test without the heading controller.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { csv, hash } from '../../benchmark/evidence.ts'
import { generalistCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint } from '../../src/online-learner.ts'
import { buildingCases, negativeControls } from '../building.ts'
import { measure, summarize } from '../building-experiment.ts'
import { curriculum } from '../curriculum.ts'
import { searchCases } from './search.ts'
import { productionCases } from './tasks.ts'

const [dir, dest] = process.argv.slice(2)
const path = (id: string) => join(dir, id + '.json')
const base = readOnlineCheckpoint(path('v3-search'))
const head = readOnlineCheckpoint(path('search-candidate')).ranker!
saveOnlineCheckpoint(path('combined'), generalistCheckpoint(base, head))
const model = readOnlineCheckpoint(path('combined'))
assert.deepEqual(model.ranker, head)
assert.deepEqual(model.memory, base.memory)
const search = [...searchCases('test'), ...searchCases('test', true)]
const directional = ['north', 'east', 'south', 'west'].map(direction => ({
  suite: direction, trials: search.filter(r => r.spec.seed % 100 === 0).map(({ spec, ...row }) =>
    ({ ...row, spec: { ...spec, reveal: { ...spec.reveal!, afterMoves: 1, direction: 'explore_' + direction } } })),
}))
const controls = [
  { suite: 'search', trials: search },
  { suite: 'production', trials: [...productionCases('test'), ...productionCases('test', true)] },
  { suite: 'old', trials: curriculum('test') }, { suite: 'building', trials: buildingCases('test', 'transfer') },
  { suite: 'negative', trials: negativeControls() },
]
const rows = [...directional, ...controls].map(({ suite, trials }) => {
  const { wins, cases, cost, steps, digest } = summarize(measure(trials, model))
  console.log(suite, wins, cases, cost)
  return { suite, wins, cases, cost, steps, digest, checkpoint: hash(path('combined')) }
})
csv(join(dest, 'combined.csv'), rows)
