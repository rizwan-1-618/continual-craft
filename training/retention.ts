import { parseArgs } from 'node:util'
import { createOnlineLearner, newOnlineCheckpoint, type OnlineCheckpoint } from '../src/online-learner.ts'
import { loadDevelopmentEpisodes } from './dataset.ts'

const { values } = parseArgs({ options: {
  input: { type: 'string', multiple: true },
  demonstrations: { type: 'boolean', default: false },
} })
const { episodes } = loadDevelopmentEpisodes(values.input ?? ['.benchmark'])
const tasks = ['berry_harvest', 'wooden_tools']
const seeds = [101, 102]
const select = (seed: number, task: string) => episodes.filter(({ header }) =>
  header.seed === seed && header.task === task && header.policy === 'rule_based')

// Probe each decision in isolation. No updates, retrieval, running state,
// or automatic exclusion of a failed action can influence the result.
function measure(state: OnlineCheckpoint, seed: number, task: string) {
  const frozen = createOnlineLearner({ ...state, memory: [] }, { learn: false, guard: false })
  const matches: boolean[] = []
  for (const { rows } of select(seed, task)) {
    for (const row of rows) {
      if (row.routeProbe || row.outcome !== 'succeeded' || row.candidates.length < 2) continue
      matches.push(frozen.choose(row) === row.selected)
    }
  }
  if (!matches.length) throw new Error(`No successful rule decisions for ${task} on development seed ${seed}`)
  return matches
}

const count = (matches: boolean[]) => matches.filter(Boolean).length
const summary = (matches: boolean[]) => ({ matched: count(matches), decisions: matches.length })

const results = []
for (const test of seeds) {
  const train = seeds.find(seed => seed !== test)!
  for (const [first, second] of [tasks, [...tasks].reverse()]) {
    for (const replay of [false, true]) {
      const learner = createOnlineLearner(newOnlineCheckpoint(), { replay })
      const probe = () => tasks.map(task => measure(learner.snapshot(), test, task))
      const before = probe()
      function learn(task: string) {
        for (const { rows } of select(train, task)) {
          learner.resetContext()
          for (const row of rows) learner.observe(row, values.demonstrations ? 'demonstration' : 'recording')
        }
        return probe()
      }
      const afterFirst = learn(first)
      const afterSecond = learn(second)
      const old = tasks.indexOf(first)
      const next = tasks.indexOf(second)
      results.push({ train, test, first, second, replay, before: before.map(summary),
        afterFirst: afterFirst.map(summary), afterSecond: afterSecond.map(summary),
        oldTaskLost: afterFirst[old].filter((matched, i) => matched && !afterSecond[old][i]).length,
        oldTaskGained: afterSecond[old].filter((matched, i) => matched && !afterFirst[old][i]).length,
        oldTaskChange: count(afterSecond[old]) - count(afterFirst[old]),
        newTaskChange: count(afterSecond[next]) - count(afterFirst[next]) })
    }
  }
}
console.log(JSON.stringify({ metric: 'successful rule action agreement', tasks,
  demonstrations: values.demonstrations, results }, null, 2))
