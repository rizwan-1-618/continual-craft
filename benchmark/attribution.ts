import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { saveOnlineCheckpoint } from '../src/online-learner.ts'
import { budgetSeconds, models, plan, ports } from './attribution-plan.ts'
import { hash } from './evidence.ts'
import { onlineBatch } from './online.ts'
import { runTrial } from './run.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = join(root, '.benchmark')
mkdirSync(output, { recursive: true })
const folder = mkdtempSync(join(output, 'attribution-'))
const { base, weights, generalHash, revisionHash } = models(root)
const sources = { base: join(folder, 'general.json'), weights: join(folder, 'weights.json') }
saveOnlineCheckpoint(sources.base, base)
saveOnlineCheckpoint(sources.weights, weights)
const manifest = { budgetSeconds, ports, generalHash, revisionHash, weightsHash: hash(sources.weights), plan }
writeFileSync(join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log('Study:', folder)
const abort = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => abort.abort())
// Limit JVM startup contention when running independent worlds concurrently.
process.env.JDK_JAVA_OPTIONS = ((process.env.JDK_JAVA_OPTIONS ?? '') + ' -XX:ActiveProcessorCount=3').trim()
let next = 0
async function worker(port: number, index: number) {
  await delay(index * 2500)
  while (!abort.signal.aborted && next < plan.length) {
    const entry = plan[next++]
    const { id, arm, controls, course, trial } = entry
    for (let attempt = 1; attempt <= 2 && !abort.signal.aborted; attempt++) {
      const name = id + '-' + attempt
      const batch = join(folder, name)
      const directory = join(batch, [trial.task, trial.seed, trial.scenario, trial.policy].join('-'))
      mkdirSync(directory, { recursive: true })
      const memoryFile = join(batch, 'repair-snapshot.json')
      writeFileSync(memoryFile, '[]\n')
      const online = onlineBatch(root, batch, 'evaluation', arm === 'weights' ? sources.weights : sources.base)
      console.log('Starting', name, port)
      const result = await runTrial(trial, {
        directory, port, studyCourse: course, paperSource: join(root, 'test-server'), cancelled: abort.signal,
        budgetSeconds, memoryFile, learnRepairs: false, recordTraining: true, split: 'evaluation', online, controls,
      })
      writeFileSync(join(directory, 'result.json'), JSON.stringify(result, null, 2) + '\n')
      const record = { id, name, port, attempt, result }
      appendFileSync(join(folder, 'attempts.jsonl'), JSON.stringify(record) + '\n')
      console.log('Finished', name, result.status, result.lastInBudgetSample, result.completedAtMs, result.error)
      if (result.status === 'cancelled') return
      if (result.status !== 'error') {
        appendFileSync(join(folder, 'results.jsonl'), JSON.stringify(record) + '\n')
        break
      }
      if (attempt === 2) {
        console.error('Repeated infrastructure error', name)
        process.exitCode = 1
        abort.abort()
      }
    }
  }
}
try {
  await Promise.all(ports.map(worker))
} catch (error) {
  abort.abort()
  throw error
}
if (abort.signal.aborted) process.exitCode = 1
console.log('Study closed:', folder)
