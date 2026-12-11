import { fork, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import mineflayer, { type Bot } from 'mineflayer'
import pathfinding from 'mineflayer-pathfinder'
import { benchmarkHelp, benchmarkPolicies, type BenchmarkBotConfig, type BenchmarkEvent, type BenchmarkPolicy } from '../src/benchmark-protocol.ts'
import { createNavigation } from '../src/navigation.ts'
import { trainingDataVersion, type TrainingEpisode, type TrainingTransition } from '../src/training-data.ts'
import { launchPaper, waitUntil } from './paper.ts'
import {
  benchmarkTasks, courseFor, developmentSeeds, evaluationSeeds, interventionCommands, scenarios, scenariosFor, setupCommands,
  type BenchmarkTask, type Scenario,
} from './scenarios.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const botName = 'AgentTestBot'
const requesterName = 'BenchmarkPlayer'
const { item: helpItem, quantity: helpQuantity } = benchmarkHelp
const model = process.env.OPENAI_MODEL?.trim() || 'gpt-6-luna'

const { values } = parseArgs({ options: {
  split: { type: 'string', default: 'development' },
  task: { type: 'string' },
  policy: { type: 'string' },
  observer: { type: 'string' },
  'record-training': { type: 'boolean' },
  scenario: { type: 'string' },
  seed: { type: 'string' },
  budget: { type: 'string', default: '150' },
  port: { type: 'string', default: '25567' },
} })

function integer(value: string | undefined, low: number, high: number, name: string) {
  const result = Number(value)
  if (!Number.isSafeInteger(result) || result < low || result > high) {
    throw new Error(`${name} must be an integer from ${low} to ${high}`)
  }
  return result
}

type TimedEvent = { ms: number; event: BenchmarkEvent }
type Snapshot = { stock: number; received: number }
type Trial = { seed: number; task: BenchmarkTask; scenario: Scenario; policy: BenchmarkPolicy }
type TrialStatus = 'joint_success' | 'deadline' | 'agent_stopped' | 'error' | 'cancelled'

async function stopAgent(agent: ChildProcess) {
  if (agent.exitCode !== null || agent.signalCode !== null) return
  const exited = once(agent, 'exit', { signal: AbortSignal.timeout(5_000) }).catch(() => undefined)
  agent.kill('SIGTERM')
  await exited
  if (agent.exitCode === null && agent.signalCode === null) {
    const killed = once(agent, 'exit', { signal: AbortSignal.timeout(3_000) }).catch(() => undefined)
    agent.kill('SIGKILL')
    await killed
  }
}

async function runTrial(trial: Trial, config: {
  directory: string; paperSource: string; port: number; budgetSeconds: number;
  memoryFile: string; learnRepairs: boolean; cancelled: AbortSignal; observer?: string;
  recordTraining: boolean; split: TrainingEpisode['split'];
}) {
  const course = courseFor(trial.seed, trial.task)
  const trialModel = trial.policy === 'rule_based' ? null : model
  const scratch = mkdtempSync(join(tmpdir(), 'minecraft-benchmark-'))
  const traceFile = join(config.directory, 'events.jsonl')
  const events: TimedEvent[] = []
  const training: { ms: number; transition: TrainingTransition }[] = []
  const preflight = AbortSignal.any([config.cancelled, AbortSignal.timeout(90_000)])
  let paper: ReturnType<typeof launchPaper> | undefined
  let requester: Bot | undefined
  let agent: ChildProcess | undefined
  let agentError: Error | undefined
  let startedAt: number | undefined
  let requestedAt: number | undefined
  let receivedAt: number | undefined
  let completedAt: number | undefined
  let stopRequestedAt = 0
  let checkpointStock: number | undefined
  let checkpointHeld: number | undefined
  let applied = false
  let snapshot: Snapshot | undefined
  let status: TrialStatus = 'error'
  let error: string | undefined
  let finalSnapshot: Snapshot | undefined
  let deadline: AbortSignal | undefined
  let ownerError: Error | undefined

  const elapsed = () => startedAt === undefined ? 0 : Math.round(performance.now() - startedAt)
  function trace(event: object) {
    appendFileSync(traceFile, JSON.stringify({ ms: elapsed(), ...event }) + '\n')
  }

  async function playerCount(player: string, item: string, signal: AbortSignal) {
    const inventory = await paper!.countItems(`entity ${player}`, 'inventory.*', item, signal)
    const hotbar = await paper!.countItems(`entity ${player}`, 'hotbar.*', item, signal)
    return inventory + hotbar
  }

  async function measure(signal: AbortSignal): Promise<Snapshot> {
    return {
      stock: await paper!.countItems(`block ${course.chest.join(' ')}`, 'container.*', course.item, signal),
      received: await playerCount(requesterName, helpItem, signal),
    }
  }

  try {
    trace({ type: 'trial_setup', ...trial, course, model: trialModel, budgetSeconds: config.budgetSeconds })
    paper = launchPaper(config.paperSource, scratch, config.port, trial.seed, Boolean(config.observer))
    await paper.ready(preflight)
    paper.write(['scoreboard objectives add phase4 dummy', 'forceload add -32 -32 31 31'])
    for (const x of [-19, 19]) {
      for (const z of [-19, 19]) await paper.waitForChunk(x, z, preflight)
    }
    await paper.batch(setupCommands(course), preflight)

    const player = mineflayer.createBot({
      host: '127.0.0.1', port: config.port, username: requesterName, auth: 'offline', version: '1.21.11',
    })
    requester = player
    player.on('error', err => { ownerError = err })
    player.on('end', reason => { ownerError ??= new Error(`Benchmark requester disconnected: ${reason}`) })
    player.loadPlugin(pathfinding.pathfinder)
    await once(player, 'spawn', { signal: preflight })
    if (player.game.gameMode !== 'survival') throw new Error('The benchmark requester must be in Survival')
    await player.waitForChunksToLoad()
    const ownerNavigation = createNavigation(player)
    ownerNavigation.configure()
    await ownerNavigation.move(new pathfinding.goals.GoalBlock(...course.requester), preflight)

    const botConfig: BenchmarkBotConfig = {
      port: config.port,
      policy: trial.policy,
      goal: course.goal,
      stock: { chest: course.chest, item: course.item, quantity: course.quantity },
      memoryFile: config.memoryFile,
      learnRepairs: config.learnRepairs,
      recordTraining: config.recordTraining,
    }
    const env: NodeJS.ProcessEnv = { ...process.env, BOT_OWNER: requesterName, PHASE4_CONFIG: JSON.stringify(botConfig) }
    if (trialModel) env.OPENAI_MODEL = trialModel
    else delete env.OPENAI_API_KEY
    agent = fork(join(root, 'src/bot.ts'), [], {
      cwd: root,
      execArgv: [],
      env,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    })
    for (const stream of [agent.stdout, agent.stderr]) {
      stream?.on('data', chunk => appendFileSync(join(config.directory, 'bot.log'), chunk))
    }
    agent.on('error', err => { agentError = err })
    agent.on('message', message => {
      const event = message as BenchmarkEvent
      if (event.type === 'training_transition') {
        if (config.recordTraining) training.push({ ms: elapsed(), transition: event.transition })
        return
      }
      events.push({ ms: elapsed(), event })
      trace(event)
    })
    await waitUntil(() => {
      if (agentError) throw agentError
      if (agent!.exitCode !== null || agent!.signalCode !== null) throw new Error('The benchmark bot exited before it was ready')
      return events.some(({ event }) => event.type === 'ready') ? true : undefined
    }, preflight)

    const initial = await measure(preflight)
    if (initial.stock !== 0 || initial.received !== 0) throw new Error('The new trial has unexpected starting supplies')

    if (config.observer) {
      console.log(`Waiting for ${config.observer} to join 127.0.0.1:${config.port} before starting the timer.`)
      const join = AbortSignal.any([config.cancelled, AbortSignal.timeout(300_000)])
      try {
        await paper.waitForPlayer(config.observer, join)
      } catch (error) {
        if (join.aborted && !config.cancelled.aborted) throw new Error(`Timed out waiting for ${config.observer} to join`)
        throw error
      }
      await paper.batch([`gamemode spectator ${config.observer}`], AbortSignal.any([config.cancelled, AbortSignal.timeout(10_000)]))
      trace({ type: 'observer_joined', username: config.observer })
      console.log(`${config.observer} joined as a spectator. Starting the trial.`)
    }

    config.cancelled.throwIfAborted()
    startedAt = performance.now()
    deadline = AbortSignal.timeout(config.budgetSeconds * 1_000)
    const play = AbortSignal.any([config.cancelled, deadline])
    agent.send('start')
    trace({ type: 'trial_started' })
    let lastPickup = -Infinity

    for (;;) {
      play.throwIfAborted()
      if (agentError) throw agentError
      if (ownerError) throw ownerError
      if (agent.exitCode !== null || agent.signalCode !== null) throw new Error('Benchmark bot disconnected')

      if (requestedAt !== undefined && !applied && events.some(({ event }) => event.type === 'help_accepted')) {
        const commands = interventionCommands(trial.scenario, course)
        await paper.batch(commands, play)
        applied = true
        trace({ type: 'intervention_applied', scenario: trial.scenario, commands })
        agent.send('world_ready')
      }

      if (applied && events.some(({ event }) => event.type === 'help_handoff') && elapsed() - lastPickup > 1_000) {
        const drop = player.nearestEntity(entity => entity.getDroppedItem?.()?.name === helpItem &&
          entity.position.distanceTo(player.entity.position) <= 4)
        if (drop?.isValid) {
          lastPickup = elapsed()
          const { x, y, z } = drop.position.floored()
          try {
            await ownerNavigation.move(new pathfinding.goals.GoalBlock(x, y, z),
              AbortSignal.any([play, AbortSignal.timeout(2_500)]))
          } catch {
            play.throwIfAborted()
          }
        }
      }

      const firstDeposit = requestedAt === undefined && events.some(({ event }) => event.type === 'first_deposit')
      const measured = await measure(play)
      play.throwIfAborted()
      snapshot = measured
      trace({ type: 'server_sample', ...snapshot })
      if (firstDeposit) {
        if (snapshot.stock !== 1) throw new Error('Expected exactly one item in the chest at the interruption checkpoint')
        checkpointStock = snapshot.stock
        checkpointHeld = await playerCount(botName, course.item, play)
        requestedAt = elapsed()
        trace({ type: 'interruption_requested', checkpointStock, checkpointHeld })
        player.chat(`bot ${benchmarkHelp.message}`)
      }

      if (applied && receivedAt === undefined && snapshot.received >= helpQuantity) receivedAt = elapsed()
      if (applied && snapshot.stock >= course.quantity && snapshot.received >= helpQuantity &&
          events.some(({ event }) => event.type === 'resumed')) {
        completedAt = elapsed()
        status = 'joint_success'
        break
      }
      const providerFailure = events.find(({ event }) =>
        (event.type === 'stopped' || event.type === 'help_failed') && /OpenAI/.test(event.reason))?.event
      if (providerFailure?.type === 'stopped' || providerFailure?.type === 'help_failed') {
        status = 'error'
        error = providerFailure.reason
        break
      }
      const stopped = events.findLast(({ event }) => event.type === 'stopped')?.event
      if (stopped?.type === 'stopped') {
        status = 'agent_stopped'
        error = stopped.reason
        break
      }
      await delay(600, undefined, { signal: play })
    }
  } catch (cause) {
    status = config.cancelled.aborted ? 'cancelled' : deadline?.aborted ? 'deadline' : 'error'
    error = cause instanceof Error ? cause.message : String(cause)
    trace({ type: 'trial_error', status, error })
  } finally {
    stopRequestedAt = elapsed()
    try {
      if (agent?.connected && startedAt !== undefined) {
        agent.send('stop')
        const cleanup = AbortSignal.timeout(7_000)
        await waitUntil(() => events.some(({ event }) => event.type === 'quiescent') ? true : undefined, cleanup)
        finalSnapshot = await measure(cleanup)
        trace({ type: 'shutdown_sample', ...finalSnapshot })
      }
    } catch (cause) {
      trace({ type: 'shutdown_sample_error', error: cause instanceof Error ? cause.message : String(cause) })
    }
    requester?.quit('Benchmark finished')
    if (agent) await stopAgent(agent)
    try {
      await paper?.stop()
    } finally {
      if (paper) writeFileSync(join(config.directory, 'paper.log'), paper.log())
    }
    rmSync(scratch, { recursive: true, force: true })
  }

  const cutoff = Math.min(stopRequestedAt, config.budgetSeconds * 1_000)
  if (config.recordTraining) {
    const episode: TrainingEpisode = {
      type: 'episode', version: trainingDataVersion, id: randomUUID(), split: config.split,
      ...trial, model: trialModel, status,
    }
    const rows = training.filter(({ ms }) => ms <= cutoff)
      .map(({ ms, transition }) => ({ type: 'transition', ms, ...transition }))
    const pending = join(config.directory, 'training.jsonl.tmp')
    writeFileSync(pending,
      [episode, ...rows].map(row => JSON.stringify(row)).join('\n') + '\n')
    renameSync(pending, join(config.directory, 'training.jsonl'))
  }
  const timedEvents = events.filter(({ ms }) => ms <= cutoff)
  const helpFinished = timedEvents.find(({ event }) => event.type === 'help_finished')?.ms
  const resumed = timedEvents.find(({ event }) => event.type === 'resumed')?.ms
  const afterInterruption = timedEvents.filter(({ ms }) => requestedAt !== undefined && ms >= requestedAt)
  const producedAfterInterruption = afterInterruption.reduce((count, { event }) => count + (
    event.type === 'action' && event.success && event.phase === 'project' ? event.produced ?? 0 : 0
  ), 0)
  const projectDecisionTimes = timedEvents.flatMap(({ event }) =>
    event.type === 'decision' && event.phase === 'project' ? [event.durationMs] : [],
  )
  const meanProjectDecisionMs = projectDecisionTimes.length
    ? Math.round(projectDecisionTimes.reduce((total, duration) => total + duration, 0) / projectDecisionTimes.length * 1_000) / 1_000
    : null
  const participantStock = applied && trial.scenario === 'stock_advanced' ? 1 : 0
  const minimumAfterInterruption = checkpointStock === undefined || checkpointHeld === undefined ? undefined
    : Math.max(0, course.quantity - checkpointStock - checkpointHeld - participantStock)

  return {
    ...trial, model: trialModel, status, error, requestedAtMs: requestedAt, applied,
    jointSuccess: status === 'joint_success', completedAtMs: completedAt, observedUntilMs: cutoff,
    stockTarget: course.quantity, receiptTarget: helpQuantity, lastInBudgetSample: snapshot,
    shutdownSample: finalSnapshot,
    helpReceiptMs: receivedAt === undefined || requestedAt === undefined ? null : receivedAt - requestedAt,
    resumeMs: helpFinished === undefined || resumed === undefined ? null : Math.max(0, resumed - helpFinished),
    projectDecisions: projectDecisionTimes.length, meanProjectDecisionMs,
    modelCalls: timedEvents.filter(({ event }) => event.type === 'model_call').length,
    failedActions: timedEvents.filter(({ event }) => event.type === 'action' && !event.success).length,
    deaths: timedEvents.filter(({ event }) => event.type === 'death').length,
    producedAfterInterruption,
    craftedAfterInterruption: trial.task === 'wooden_tools' ? producedAfterInterruption : undefined,
    extraProductionVsCheckpoint: minimumAfterInterruption === undefined ? null
      : Math.max(0, producedAfterInterruption - minimumAfterInterruption),
  }
}

async function main() {
  if (values.split !== 'development' && values.split !== 'evaluation') throw new Error('Use development or evaluation for --split')
  const split = values.split
  const development = split === 'development'
  const recordTraining = values['record-training'] ?? false
  const permittedSeeds = development ? developmentSeeds : evaluationSeeds
  const seeds = values.seed ? [integer(values.seed, 1, 1_000, '--seed')] : permittedSeeds
  if (seeds.some(seed => !permittedSeeds.includes(seed))) throw new Error(`Seeds for this split: ${permittedSeeds.join(', ')}`)
  const tasks = benchmarkTasks.filter(task => !values.task || task === values.task)
  if (!tasks.length) throw new Error(`Tasks: ${benchmarkTasks.join(', ')}`)
  if (values.scenario && !scenarios.some(scenario => scenario === values.scenario)) {
    throw new Error(`Scenarios: ${scenarios.join(', ')}`)
  }
  const cases = tasks.flatMap(task => seeds.flatMap(seed => scenariosFor(task)
    .filter(scenario => !values.scenario || scenario === values.scenario)
    .map(scenario => ({ seed, task, scenario }))))
  if (!cases.length) throw new Error('The selected scenario does not apply to this task')
  const selectedPolicies = benchmarkPolicies.filter(policy => values.policy ? policy === values.policy
    : !development || policy === 'checkpoint_memory')
  if (!selectedPolicies.length) throw new Error(`Policies: ${benchmarkPolicies.join(', ')}`)
  const observer = values.observer
  if (observer && (!/^[A-Za-z0-9_]{3,16}$/.test(observer) ||
    [botName, requesterName].some(name => name.toLowerCase() === observer.toLowerCase()))) {
    throw new Error('The observer must use a distinct Minecraft Java username')
  }
  const usesModel = selectedPolicies.some(policy => policy !== 'rule_based')
  const usesMemory = selectedPolicies.includes('checkpoint_memory')
  const port = integer(values.port, 1024, 65535, '--port')
  if (port === 25566) throw new Error('Use a dedicated benchmark port other than the co-play server port 25566')
  const budgetSeconds = integer(values.budget, 15, 900, '--budget')
  if (usesModel && !process.env.OPENAI_API_KEY?.trim()) {
    throw new Error('Set OPENAI_API_KEY in the local .env to run model-driven benchmark trials')
  }

  const output = join(root, '.benchmark')
  const developmentMemory = join(output, 'development-repairs.json')
  mkdirSync(output, { recursive: true })
  if (usesMemory && development && !existsSync(developmentMemory)) writeFileSync(developmentMemory, '[]\n')
  if (usesMemory && !existsSync(developmentMemory)) {
    throw new Error('Run a development batch to create the repair library before evaluating checkpoint memory')
  }
  const frozenRepairs: unknown = usesMemory ? JSON.parse(readFileSync(developmentMemory, 'utf8')) : []
  if (!Array.isArray(frozenRepairs) || frozenRepairs.some(repair => typeof repair !== 'string')) {
    throw new Error('The development repair library is invalid')
  }
  const batch = mkdtempSync(join(output, values.split + '-'))
  const memorySnapshot = join(batch, 'repair-snapshot.json')
  writeFileSync(memorySnapshot, JSON.stringify(frozenRepairs, null, 2) + '\n')
  const controller = new AbortController()
  process.once('SIGINT', () => controller.abort())
  process.once('SIGTERM', () => controller.abort())

  const trials: Trial[] = cases.flatMap(course => {
    const order = (course.seed + scenarios.indexOf(course.scenario) + benchmarkTasks.indexOf(course.task)) % selectedPolicies.length
    return [...selectedPolicies.slice(order), ...selectedPolicies.slice(0, order)].map(policy => ({ ...course, policy }))
  })
  writeFileSync(join(batch, 'config.json'), JSON.stringify({
    split, port, budgetSeconds, observer, recordTraining, model: usesModel ? model : null, initialRepairCount: frozenRepairs.length, trials,
  }, null, 2) + '\n')

  const results: Awaited<ReturnType<typeof runTrial>>[] = []
  for (const trial of trials) {
    if (controller.signal.aborted) break
    const directory = join(batch, `${trial.task}-${trial.seed}-${trial.scenario}-${trial.policy}`)
    mkdirSync(directory)
    console.log(`Running ${trial.task} ${trial.seed} ${trial.scenario} ${trial.policy}`)
    const learnRepairs = development && trial.policy === 'checkpoint_memory'
    const result = await runTrial(trial, {
      directory, port, budgetSeconds, paperSource: join(root, 'test-server'), cancelled: controller.signal,
      memoryFile: learnRepairs ? developmentMemory : memorySnapshot,
      learnRepairs, observer, recordTraining, split,
    })
    results.push(result)
    appendFileSync(join(batch, 'results.jsonl'), JSON.stringify(result) + '\n')
    writeFileSync(join(directory, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  }

  const scored = results.filter(row => row.status !== 'error' && row.status !== 'cancelled')
  function summarize(rows: typeof scored) {
    return Object.fromEntries(selectedPolicies.map(policy => {
      const trials = rows.filter(row => row.policy === policy)
      return [policy, { scored: trials.length, jointSuccess: trials.filter(row => row.jointSuccess).length }]
    }))
  }
  const byTask = Object.fromEntries([...new Set(cases.map(course => course.task))].map(task =>
    [task, summarize(scored.filter(row => row.task === task))],
  ))
  const matchedCases = selectedPolicies.length < 2 ? [] : cases.flatMap(course => {
    const rows = scored.filter(row => row.task === course.task && row.seed === course.seed && row.scenario === course.scenario)
    if (rows.length !== selectedPolicies.length) return []
    const outcomes = Object.fromEntries(rows.map(row => [row.policy, {
      jointSuccess: row.jointSuccess, resumeMs: row.resumeMs, meanProjectDecisionMs: row.meanProjectDecisionMs,
      modelCalls: row.modelCalls,
      extraProductionVsCheckpoint: row.extraProductionVsCheckpoint,
    }]))
    return [{ ...course, outcomes }]
  })
  writeFileSync(join(batch, 'summary.json'), JSON.stringify({
    planned: trials.length, recorded: results.length, byPolicy: summarize(scored), byTask, matchedCases,
  }, null, 2) + '\n')
  if (results.some(row => row.status === 'error') || controller.signal.aborted) process.exitCode = 1
  console.log(`Benchmark results written to ${batch}`)
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
