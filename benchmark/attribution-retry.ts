// Replay only worlds with a documented whole-budget observation gap.
// The original attempts and results files are read-only.
import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { budgetSeconds, models, plan, ports } from './attribution-plan.ts'
import { ledger } from './attribution-ledger.ts'
import { hash, json } from './evidence.ts'
import { onlineBatch } from './online.ts'
import { runTrial } from './run.ts'

const [, , flag, study] = process.argv
assert.ok(process.argv.length === 4 && flag === '--resume-study' && /^attribution-[0-9a-zA-Z]{6}$/.test(study),
  'Supply --resume-study attribution-XXXXXX')
const root = fileURLToPath(new URL('../', import.meta.url))
const folder = join(root, '.benchmark', study)
const { base, weights, generalHash, revisionHash } = models(root)
const general = join(folder, 'general.json'), swapped = join(folder, 'weights.json')
assert.deepEqual(json(general), base)
assert.deepEqual(json(swapped), weights)
assert.deepEqual(json(join(folder, 'manifest.json')),
  { budgetSeconds, ports, generalHash, revisionHash, weightsHash: hash(swapped), plan })
const { results, raw } = ledger(folder)
assert.equal(raw.length, plan.length, 'Finish the main schedule first')
assert.equal(new Set(raw.map(x => x.id)).size, plan.length)
const pending = plan.filter(p => !results.some(r => r.id === p.id))
const controller = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => controller.abort())
process.env.JDK_JAVA_OPTIONS = ((process.env.JDK_JAVA_OPTIONS ?? '') + ' -XX:ActiveProcessorCount=3').trim()

async function replay(entry: typeof plan[number]) {
  const { id, arm, course, controls, trial } = entry
  const prior = ledger(folder).audit.filter(x => x.id === id)
  assert.ok(prior.some(x => x.excluded === 'observation_gap') && prior.every(x => x.excluded))
  const port = prior[0].port, attempt = prior.length + 1
  const name = id + '-' + attempt
  const batch = join(folder, name)
  mkdirSync(batch)
  const directory = join(batch, [trial.task, trial.seed, trial.scenario, trial.policy].join('-'))
  mkdirSync(directory)
  const memoryFile = join(batch, 'repair-snapshot.json')
  writeFileSync(memoryFile, '[]\n')
  const online = onlineBatch(root, batch, 'evaluation', arm === 'weights' ? swapped : general)
  console.log('Repeating interrupted trial', name, port)
  const result = await runTrial(trial, {
    directory, port, studyCourse: course, paperSource: join(root, 'test-server'), cancelled: controller.signal,
    budgetSeconds, memoryFile, learnRepairs: false, recordTraining: true, split: 'evaluation', online, controls,
  })
  writeFileSync(join(directory, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  appendFileSync(join(folder, 'recovery.jsonl'), JSON.stringify({ id, name, port, attempt, result }) + '\n')
  console.log(name, result.status, result.lastInBudgetSample, result.completedAtMs)
}
await Promise.all(ports.map(async port => {
  for (const entry of pending) {
    if (controller.signal.aborted) return
    if (raw.find(x => x.id === entry.id)?.port !== port) continue
    for (let i = 0; i < 3 && !controller.signal.aborted; i++) {
      await replay(entry)
      if (ledger(folder).results.some(x => x.id === entry.id)) break
    }
  }
}))
assert.equal(ledger(folder).results.length, plan.length, 'Recovery incomplete')
console.log('All matched cases recorded.')
