import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { readOnlineCheckpoint, saveOnlineCheckpoint } from '../src/online-learner.ts'
import { orderProfile } from '../src/order-policy.ts'
import { onlineBatch } from './online.ts'
import { launchPaper } from './paper.ts'
import { runTrial } from './run.ts'
import { courseFor } from './scenarios.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const port = 25570
const source = join(root, 'test-server')
const output = join(root, '.benchmark')
mkdirSync(output, { recursive: true })
const folder = mkdtempSync(join(output, 'spectator-'))
const models = {
  T0: join(root, '.learning/online-model.json'),
  General: join(root, '.learning/general-model.json'),
  Controller: join(folder, 'controller.json'),
  Revised: join(root, '.learning/general-revised.json'),
}
saveOnlineCheckpoint(models.Controller, { ...readOnlineCheckpoint(models.General), orderProfile })
const cases = [
  { seed: 201, task: 'berry_harvest', scenario: 'berry_patch_moved', arms: ['Revised', 'T0', 'General', 'Controller'] },
  { seed: 202, task: 'wooden_tools', scenario: 'table_moved', arms: ['General', 'Controller', 'Revised', 'T0'] },
  { seed: 203, task: 'wooden_tools', scenario: 'stock_advanced', arms: ['T0', 'Revised', 'Controller', 'General'] },
] as const
const plan = cases.flatMap(({ arms, ...trial }) => arms.map(arm => ({ ...trial, arm })))
const budgetSeconds = 150
const worldSeed = 201
writeFileSync(join(folder, 'plan.json'), JSON.stringify({ port, worldSeed, budgetSeconds, plan }, null, 2) + '\n')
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
  for (const [i, { arm, ...trial }] of plan.entries()) {
    if (signal.aborted) break
    const index = String(i + 1).padStart(2, '0')
    const label = `${index}/${plan.length} ${arm} | ${trial.scenario.replaceAll('_', ' ')}`
    const batch = join(folder, index + '-' + arm)
    const directory = join(batch, [trial.task, trial.seed, trial.scenario, 'online'].join('-'))
    mkdirSync(directory, { recursive: true })
    const online = onlineBatch(root, batch, 'evaluation', models[arm])
    const memoryFile = join(batch, 'repair-snapshot.json')
    writeFileSync(memoryFile, '[]\n')
    const course = courseFor(trial.seed, trial.task)
    active = 'CLA_Test_' + index
    requester = 'Request_' + index
    console.log(label, course.item, online.initial.sha256.slice(0, 12))
    const result = await runTrial({ ...trial, policy: 'online' }, {
      directory, port, budgetSeconds, paperSource: source, cancelled: signal,
      memoryFile, learnRepairs: false, recordTraining: true, split: 'evaluation', online,
      session: {
        paper, botName: active, requesterName: requester,
        async ready() {
          watching = true
          for (const viewer of viewers) attach(viewer)
          console.log(active, 'ready')
          for (let t = 0; !i && !viewers.size && t < 45; t++) await delay(1000, undefined, { signal })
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
