import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { hash } from './evidence.ts'
import { onlineBatch } from './online.ts'
import { runTrial } from './run.ts'

const [base, output, ...args] = process.argv.slice(2)
const confirm = args.includes('--confirm')
const arms = args.filter(a => a !== '--confirm')
if (!base || !output || !arms.length || arms.some(x => !['v3','v4','v5'].includes(x)))
  throw Error('Use node benchmark/v5.ts BASE OUTPUT v3 v4 v5')
const stop = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop.abort())
for (const arm of arms) {
  const source = join(base, arm === 'v4' ? 'search-candidate.json' : 'v3-search.json')
  const pythonHead = arm === 'v5' ? resolve(output, 'selected.json') : undefined
  const headHash = pythonHead && hash(pythonHead)
  const root = mkdtempSync(join(output, (confirm ? 'confirmation-' : 'paper-') + arm + '-'))
  console.log('Session', root)
  const online = onlineBatch(process.cwd(), root, 'evaluation', source)
  for (const seed of [201, 202]) {
    stop.signal.throwIfAborted()
    const directory = join(root, String(seed))
    mkdirSync(directory)
    const trial = await runTrial({ seed, task: 'wooden_tools', policy: 'online',
      scenario: seed === 201 ? 'table_moved' : 'stock_advanced' }, {
      directory, port: 25579, paperSource: resolve('test-server'), budgetSeconds: 150,
      cancelled: stop.signal, memoryFile: join(directory, 'memory.json'), learnRepairs: false,
      recordTraining: true, split: 'evaluation', online, pythonHead,
      controls: { rules: 'full', verifiedAccess: true },
      experiment: { product: seed === 202 ? 'fence' : undefined, building: true, trackDrops: true,
        rememberTables: true, protectHandoff: true, verifyGrid: true, gridWaitMs: 150, confirmCells: true,
        ...(confirm ? { confirmLateCraft: true } : {}) },
    })
    const result = { arm, headHash, ...trial }
    writeFileSync(join(directory, 'result.json'), JSON.stringify(result, null, 2) + '\n')
    console.log(arm, seed, trial.status, trial.lastInBudgetSample, trial.completedAtMs, trial.error)
    if (pythonHead) assert.equal(hash(pythonHead), headHash)
    if (trial.status === 'error') throw Error(trial.error ?? 'Infrastructure error')
  }
}
