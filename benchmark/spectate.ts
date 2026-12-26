import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { readOnlineCheckpoint, saveOnlineCheckpoint } from '../src/online-learner.ts'
import { orderProfile } from '../src/order-policy.ts'
import { onlineBatch } from './online.ts'
import { launchPaper } from './paper.ts'
import { runTrial } from './run.ts'
import { courseFor, type Scenario, type BenchmarkTask } from './scenarios.ts'
import { hash } from './evidence.ts'
import { productItem, type Product } from '../src/recipes.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const [option, base, old, next] = process.argv.slice(2)
const followup = option === '--v51-handoff'
const fix = option === '--v51-fix'
const axeRepeat = option === '--v52-axe'
const sequence = option === '--v52' || axeRepeat
const prior = sequence ? 'V51' : 'V5'
const candidate = sequence ? 'V52' : 'V51'
const temporal = sequence || option === '--v51' || followup || fix
if (option && (!temporal || !base || !old || !next)) throw Error('Expected --v51 BASE V5_HEAD V51_HEAD or --v52 BASE V51_HEAD V52_HEAD')
const heads = temporal ? { [prior]: resolve(old), [candidate]: resolve(next) } : undefined
const headHashes = heads && { [prior]: hash(heads[prior]), [candidate]: hash(heads[candidate]) }
const port = 25570
const source = join(root, 'test-server')
const output = join(root, '.benchmark')
mkdirSync(output, { recursive: true })
const folder = mkdtempSync(join(output, 'spectator-'))
const models: Record<string, string> = temporal ? { [prior]: resolve(base), [candidate]: resolve(base) } : {
  T0: join(root, '.learning/online-model.json'),
  General: join(root, '.learning/general-model.json'),
  Controller: join(folder, 'controller.json'),
  Revised: join(root, '.learning/general-revised.json'),
}
if (!temporal) saveOnlineCheckpoint(models.Controller, { ...readOnlineCheckpoint(models.General), orderProfile })
const cases = [
  { seed: 201, task: 'berry_harvest', scenario: 'berry_patch_moved', arms: ['Revised', 'T0', 'General', 'Controller'] },
  { seed: 202, task: 'wooden_tools', scenario: 'table_moved', arms: ['General', 'Controller', 'Revised', 'T0'] },
  { seed: 203, task: 'wooden_tools', scenario: 'stock_advanced', arms: ['T0', 'Revised', 'Controller', 'General'] },
] as const
type Case = { seed: number; task: BenchmarkTask; scenario: Scenario; arm: string; product?: Product; preciseHandoff?: boolean }
const pairs: Omit<Case, 'arm'>[] = [
  { seed: 305, task: 'wooden_tools', scenario: 'table_moved' },
  { seed: 306, task: 'wooden_tools', scenario: 'path_blocked', product: 'ladder' },
  { seed: 307, task: 'wooden_tools', scenario: 'stock_advanced', product: 'fence_gate' },
  { seed: 308, task: 'wooden_tools', scenario: 'table_moved' },
]
const schedule: Case[] = fix ? pairs.flatMap((trial, i) =>
  [i % 2 === 0, i % 2 !== 0].map(preciseHandoff => ({ ...trial, arm: 'V51', preciseHandoff })))
  : temporal ? (followup ? pairs.slice(-1) : pairs).flatMap((trial, i) =>
  (i % 2 ? [prior, candidate] : [candidate, prior]).map(arm => sequence
    ? { ...trial, seed: trial.seed + 6, arm, preciseHandoff: true }
    : { ...trial, arm }))
  : cases.flatMap(({ arms, ...trial }) => arms.map(arm => ({ ...trial, arm })))
const plan = axeRepeat ? schedule.slice(-2) : schedule
const budgetSeconds = 150
const worldSeed = 201
writeFileSync(join(folder, 'plan.json'), JSON.stringify({ port, worldSeed, budgetSeconds, plan, headHashes, baseHash: temporal ? hash(models[prior]) : undefined }, null, 2) + '\n')
const control = new AbortController()
const { signal } = control
for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => control.abort())
const viewers = new Set<string>()
let active = ''
let requester = ''
let watching = false
function attach(name: string) {
  if (watching && viewers.has(name)) paper.write([`tp ${name} ${active}`, `spectate ${active} ${name}`])
}
function onLine(line: string) {
  const found = line.match(/INFO\]: ([A-Za-z0-9_]{3,16}) (joined|left) the game\s*$/)
  if (!found) return
  const [, name, action] = found
  if (name === active || name === requester) return
  if (action === 'left') {
    viewers.delete(name)
    return
  }
  viewers.add(name)
  paper.write([`gamemode spectator ${name}`])
  setTimeout(() => attach(name), 700).unref()
}
function title(text: string) {
  if (viewers.size) paper.write(['title @a[gamemode=spectator] actionbar ' + JSON.stringify({ text })])
}
const scratch = mkdtempSync(join(tmpdir(), 'minecraft-spectator-'))
console.log('Session:', folder)
const paper = launchPaper(source, scratch, port, worldSeed, true, onLine)
try {
  const startup = AbortSignal.any([signal, AbortSignal.timeout(120_000)])
  await paper.ready(startup)
  await paper.batch(['scoreboard objectives add phase4 dummy', 'forceload add -32 -32 31 31'], startup)
  console.log(`Paper ready at 127.0.0.1:${port}`)
  for (const [i, { arm, product, preciseHandoff, ...trial }] of plan.entries()) {
    if (signal.aborted) break
    const index = String(i + 1).padStart(2, '0')
    const course = courseFor(trial.seed, trial.task)
    const item = product ? productItem(product, 'oak') : course.item
    const label = [index + '/' + plan.length, fix ? (preciseHandoff ? 'V5.1 revised' : 'V5.1 original') : arm === 'V51' ? 'V5.1' : arm === 'V52' ? 'V5.2' : arm, item, trial.scenario].join(' | ').replaceAll('_', ' ')
    const pythonHead = heads?.[arm as keyof typeof heads]
    const expected = headHashes?.[arm as keyof typeof headHashes]
    if (temporal && (!pythonHead || hash(pythonHead) !== expected)) throw Error('Unexpected policy fingerprint')
    const batch = join(folder, index + '-' + arm)
    const directory = join(batch, [trial.task, trial.seed, trial.scenario, 'online'].join('-'))
    mkdirSync(directory, { recursive: true })
    const online = onlineBatch(root, batch, 'evaluation', models[arm])
    const memoryFile = join(batch, 'repair-snapshot.json')
    writeFileSync(memoryFile, '[]\n')
    active = 'CLA_Test_' + index
    requester = 'Request_' + index
    console.log(label, item, online.initial.sha256.slice(0, 12))
    const result = await runTrial({ ...trial, policy: 'online' }, {
      directory, port, budgetSeconds, paperSource: source, cancelled: signal,
      memoryFile, learnRepairs: false, recordTraining: true, split: 'evaluation', online,
      pythonHead, traceHandoff: sequence || followup || fix,
      controls: temporal ? { rules: 'full', verifiedAccess: true } : undefined,
      experiment: temporal ? { product, building: true, trackDrops: true, rememberTables: true,
        protectHandoff: true, preciseHandoff, verifyGrid: true, gridWaitMs: 150, confirmCells: true, confirmLateCraft: true } : undefined,
      session: {
        paper, botName: active, requesterName: requester,
        async ready() {
          watching = true
          for (const viewer of viewers) attach(viewer)
          console.log(active, 'ready')
          for (let t = 0; !temporal && !i && !viewers.size && t < 45; t++) await delay(1000, undefined, { signal })
          for (let t = 5; t > 0; t--) {
            title(`${label} | starting in ${t}`)
            await delay(1000, undefined, { signal })
          }
          console.log(active, 'started')
        },
        sample({ stock, received }, ms) {
          title(`${label} | ${stock}/${course.quantity} stocked | log ${received}/1 | ${budgetSeconds - Math.floor(ms / 1000)}s`)
        },
      },
    })
    watching = false
    if (pythonHead && hash(pythonHead) !== expected) throw Error('Head changed during trial')
    const row = JSON.stringify(result)
    writeFileSync(join(directory, 'result.json'), JSON.stringify(result, null, 2) + '\n')
    writeFileSync(join(batch, 'results.jsonl'), row + '\n')
    appendFileSync(join(folder, 'results.jsonl'), JSON.stringify({ index, arm, ...result }) + '\n')
    console.log(label, result.status, result.lastInBudgetSample, result.completedAtMs, result.error)
    title(`${label} | ${result.status.replaceAll('_', ' ')}`)
    if (result.status === 'error') throw new Error(result.error)
    if (signal.aborted) break
    await delay(3000, undefined, { signal })
  }
} finally {
  watching = false
  await paper.stop()
  writeFileSync(join(folder, 'paper.log'), paper.log())
  rmSync(scratch, { recursive: true, force: true })
  console.log('Spectator server stopped.', folder)
}
