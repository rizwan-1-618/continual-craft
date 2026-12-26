import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import mineflayer, { type Bot } from 'mineflayer'
import pathfinding from 'mineflayer-pathfinder'
import { createGameplay, type Worksite } from './gameplay.ts'
import { chooseAction, interpretHelp } from './planner.ts'
import { openRepairMemory, type Repair } from './repairs.ts'
import { benchmarkHelp, sendBenchmarkEvent, usesOpenAIPlanner, type BenchmarkBotConfig } from './benchmark-protocol.ts'
import { chooseRuleAction } from './rule-planner.ts'
import { defaultRecoveryCheckpoint, loadRecoveryPlanner } from './recovery-model.ts'
import { pythonEvaluation } from './python-bridge.ts'
import { openOnlinePolicy } from './online-learner.ts'
import type { DecisionContext, TrainingDecision, TrainingObjective, TrainingPhase, TrainingTransition } from './training-data.ts'

const owner = process.env.BOT_OWNER
const benchmark = process.send && process.env.PHASE4_CONFIG
  ? JSON.parse(process.env.PHASE4_CONFIG) as BenchmarkBotConfig
  : undefined
const botName = benchmark?.agentName ?? 'AgentTestBot'
const port = benchmark?.port ?? 25566
if (!owner || !/^[A-Za-z0-9_]{3,16}$/.test(owner) || owner.toLowerCase() === botName.toLowerCase()) {
  console.error('Set BOT_OWNER to your Minecraft Java username in .env.')
  process.exit(1)
}

const python = benchmark?.policy === 'online' && benchmark.online?.pythonHead
  ? await pythonEvaluation(benchmark.online, benchmark.experiment?.reserveMaterials) : undefined
const online = python ?? (benchmark?.policy === 'online'
  ? openOnlinePolicy(benchmark.online, benchmark.experiment?.reserveMaterials) : undefined)
const learnedPlanner = benchmark?.policy === 'learned'
  ? loadRecoveryPlanner(benchmark.checkpointPath ?? defaultRecoveryCheckpoint) : online?.choose
const bot = mineflayer.createBot({
  host: '127.0.0.1',
  port,
  username: botName,
  version: '1.21.11',
  auth: 'offline',
  respawn: true,
})

bot.loadPlugin(pathfinding.pathfinder)

const apiKey = process.env.OPENAI_API_KEY?.trim()
const model = process.env.OPENAI_MODEL?.trim() || 'gpt-6-luna'
const ruleBased = benchmark?.policy === 'rule_based'
const usesLocalPlanner = ruleBased || Boolean(learnedPlanner)
const modelPlanner = apiKey && (!benchmark || usesOpenAIPlanner(benchmark.policy)) ? {
  choose: chooseAction.bind(undefined, apiKey, model),
  help: interpretHelp.bind(undefined, apiKey, model),
} : undefined
const gameplay = createGameplay(bot, {
  preciseHandoff: !benchmark,
  verifiedAccess: online?.verifiedAccess, recheckStock: online?.recheckStock, ...benchmark?.experiment,
  report: benchmark?.experiment ? detail => sendBenchmarkEvent({ type: 'field_observation', detail }) : undefined,
})
if (online && benchmark?.online?.controls) {
  sendBenchmarkEvent({ type: 'evaluation_controls', rules: online.rules,
    verifiedAccess: online.verifiedAccess, recheckStock: online.recheckStock })
}
const repairs = openRepairMemory(benchmark?.memoryFile ?? 'test-server/agent-repairs.json', !benchmark || benchmark.learnRepairs)
type Outcome = { action: string; result: string }
const recent: Outcome[] = []
type Mode = 'idle' | 'auto' | 'follow' | 'help'
let mode: Mode = 'idle'
let modeRevision = 0
let followTarget: Bot['entity'] | undefined
let currentGoal = benchmark?.goal ?? ''
let controller: AbortController | undefined
let activeRun: Promise<void> | undefined
let resumeAfterDeath = false
let helpResumesProject = false
let helpDescription = ''
let freshReplanPending = false
let firstDepositReported = false
let trainingSegment = 0
let remainingRouteProbes = benchmark?.probeRoute ? 2 : 0
let checkpoint: { goal: string; site: Worksite; progress: Outcome[] } | undefined
let recovery: {
  goal: string
  verifiedProgress: Outcome[]
  changes: Awaited<ReturnType<typeof gameplay.recheck>>
  turnsLeft: number
} | undefined

function recordOutcome(history: Outcome[], action: string, result: string) {
  history.push({ action, result })
  if (history.length > 6) history.shift()
}

function recordRepair(repair: Repair) {
  repairs.remember(repair)
  sendBenchmarkEvent({ type: 'repair_verified', repair })
}

function hintsFor(changes: NonNullable<typeof recovery>['changes']) {
  return repairs.hints(changes.craftingTable === 'missing', changes.supplyChest === 'missing', changes.berrySource === 'missing')
}

type GameplayObservation = ReturnType<typeof gameplay.observe>

function describeDecision(
  segment: number, phase: TrainingPhase, objective: TrainingObjective,
  state: GameplayObservation['state'], actions: GameplayObservation['actions'], history: Outcome[],
): DecisionContext {
  const changes = phase === 'project' ? recovery?.changes : undefined
  return {
    segment, phase, objective: { item: objective.item, quantity: objective.quantity },
    before: { inventory: state.inventory, health: state.health, hunger: state.hunger, stocked: state.stocked ?? null },
    tableVisible: Boolean(state.craftingTable), chestVisible: Boolean(state.supplyChest), nearbyHostiles: state.nearbyHostiles.length,
    recovery: changes ? {
      returned: changes.returned, craftingTable: changes.craftingTable, supplyChest: changes.supplyChest,
      berrySource: changes.berrySource,
    } : undefined,
    candidates: actions.map(({ id, description, produces, withinReach, usesCraftingTable, distance }) => ({
      id, produces, withinReach, usesCraftingTable, distance,
      triedRecently: history.some(outcome => outcome.action === description),
      failedRecently: history.findLast(outcome => outcome.action === description)?.result.startsWith('Failed:') ?? false,
    })),
  }
}

async function recordTrainingOutcome(decision: TrainingDecision | undefined, outcome: TrainingTransition['outcome']) {
  if (!decision) return
  const after = gameplay.trainingObservation(decision.phase === 'project' ? decision.objective.item : undefined)
  const transition = { ...decision, after, outcome }
  await online?.observe(transition)
  if (benchmark?.recordTraining) sendBenchmarkEvent({ type: 'training_transition', transition })
}

async function runAutoplay(signal: AbortSignal) {
  const segment = ++trainingSegment
  await bot.waitForChunksToLoad()
  signal.throwIfAborted()
  if (freshReplanPending) {
    freshReplanPending = false
    recent.length = 0
    recovery = undefined
    gameplay.forgetStock()
    sendBenchmarkEvent({ type: 'resumed' })
  } else if (checkpoint) {
    const saved = checkpoint
    if (benchmark) gameplay.forgetStock()
    const changes = await gameplay.recheck(saved.site, signal)
    signal.throwIfAborted()
    currentGoal = saved.goal
    recovery = { goal: saved.goal, verifiedProgress: saved.progress, changes, turnsLeft: 8 }
    checkpoint = undefined
    console.log(`Resuming project ${saved.goal || '(choosing a goal)'}: ${JSON.stringify(changes)}`)

    const missing = [
      changes.craftingTable === 'missing' ? 'crafting table' : undefined,
      changes.supplyChest === 'missing' ? 'supply chest' : undefined,
      changes.berrySource === 'missing' ? 'berry bush' : undefined,
    ].filter(Boolean).join(' and ')
    const update = missing ? `The ${missing} is missing. I'll adapt.` : (
      changes.returned ? 'I checked where I left off.' : "I couldn't walk back, so I'll adapt from here."
    )
    bot.chat(`Back to ${(saved.goal || 'my project').replace(/[.!?]+$/, '')}. ${update}`)
    sendBenchmarkEvent({ type: 'resumed', changes,
      rememberedRepairs: benchmark?.policy === 'checkpoint_memory' ? hintsFor(changes) : undefined,
    })
  }
  let failures = 0
  while (!signal.aborted) {
    let training: TrainingDecision | undefined
    let action = gameplay.meal()
    if (!action) {
      const { state, actions } = gameplay.observe(benchmark?.stock)
      if (benchmark && state.stocked != null && state.stocked >= benchmark.stock.quantity) {
        await once(signal, 'abort')
        return
      }
      const decidingAt = performance.now()
      let decision: DecisionContext | undefined
      let goal = currentGoal
      let selectedId: string | undefined
      const probe = remainingRouteProbes > 0 && benchmark?.probeRoute
        ? actions.find(action => action.id === `explore_${benchmark.probeRoute}`) : undefined
      if (probe) {
        selectedId = probe.id
      } else if (learnedPlanner && benchmark) {
        decision = describeDecision(segment, 'project', benchmark.stock, state, actions, recent)
        selectedId = await learnedPlanner(decision)
        if (benchmark.experiment && online) {
          sendBenchmarkEvent({ type: 'field_choice', selected: selectedId, choices: online.choices(decision) })
        }
        if (!selectedId && online && online.rules !== 'legacy') {
          throw new Error('Order blocked. No eligible skill or interaction retry remains for ' + decision.objective.item)
        }
      } else if (ruleBased && benchmark) {
        selectedId = chooseRuleAction(actions, recent, {
          item: benchmark.stock.item, project: true, inventory: state.inventory, craftingTable: state.craftingTable,
        })?.id
      } else {
        const canUseMemory = !benchmark || benchmark.policy === 'checkpoint_memory'
        const plan = await modelPlanner!.choose({
          state, currentGoal, recent, recovery, objective: benchmark?.stock,
          repairHints: canUseMemory && recovery ? hintsFor(recovery.changes) : undefined,
        }, actions.map(({ id, description }) => ({ id, description })), signal)
        selectedId = plan.action
        goal = plan.goal
      }
      signal.throwIfAborted()
      sendBenchmarkEvent({ type: 'decision', phase: 'project', durationMs: performance.now() - decidingAt })

      const selected = actions.find(({ id }) => id === selectedId)
      action = gameplay.meal() ?? selected
      if (!action) throw new Error('That action is no longer available')
      if (benchmark && (benchmark.recordTraining || online) && action === selected) {
        decision ??= describeDecision(segment, 'project', benchmark.stock, state, actions, recent)
        training = { ...decision, selected: action.id }
        if (action === probe) {
          training.routeProbe = true
          remainingRouteProbes--
        }
      }
      if (!benchmark && currentGoal !== goal && (!recovery || recovery.turnsLeft < 8 || !currentGoal)) {
        currentGoal = goal
        console.log(`Goal: ${currentGoal}`)
      }
    }

    const target = benchmark?.stock.item
    const before = target && action.produces === target ? gameplay.availableItemCount(target) : undefined
    let produced: number | undefined
    let result
    try {
      result = await action.run(signal)
      signal.throwIfAborted()
      if (target && before !== undefined) produced = Math.max(0, gameplay.availableItemCount(target) - before)
      if (recovery) {
        if (recovery.changes.craftingTable === 'missing' && action.id === 'place_crafting_table') {
          recordRepair('replace_table')
          recovery.changes.craftingTable = 'present'
        } else if (recovery.changes.craftingTable === 'missing' && action.usesCraftingTable) {
          recordRepair('use_alternate_table')
          recovery.changes.craftingTable = 'present'
        }
        if (recovery.changes.supplyChest === 'missing' && action.id === 'place_chest') {
          recordRepair('replace_chest')
          recovery.changes.supplyChest = 'present'
        }
        if (recovery.changes.berrySource === 'missing' && action.id.startsWith('forage_berries')) {
          recordRepair('use_alternate_berry_patch')
          recovery.changes.berrySource = 'present'
        }
      }
      failures = 0
    } catch (error) {
      if (signal.aborted) await recordTrainingOutcome(training, 'cancelled')
      signal.throwIfAborted()
      result = `Failed: ${error instanceof Error ? error.message : 'game action failed'}`
      failures++
      if (training?.routeProbe) remainingRouteProbes = 0
    }
    signal.throwIfAborted()
    console.log(`${action.id}: ${result}`)
    const success = !result.startsWith('Failed:')
    await recordTrainingOutcome(training, success ? 'succeeded' : 'failed')
    sendBenchmarkEvent({ type: 'action', phase: 'project', id: action.id, result, success, produced })
    recordOutcome(recent, action.description, result)
    if (benchmark && !firstDepositReported && success && action.id === `store_${benchmark.stock.item}`) {
      firstDepositReported = true
      sendBenchmarkEvent({ type: 'first_deposit' })
      await once(signal, 'abort')
      return
    }
    if (recovery && --recovery.turnsLeft === 0) recovery = undefined
    if (failures >= 6) throw new Error('Six consecutive game actions failed')
    await delay(2_000, undefined, { signal })
  }
}

function stopActivity() {
  const revision = ++modeRevision
  controller?.abort()
  gameplay.stopMovement()
  bot.stopDigging()
  followTarget = undefined
  helpResumesProject = false
  helpDescription = ''
  mode = 'idle'
  return revision
}

async function fulfillHelp(username: string, message: string, signal: AbortSignal) {
  const segment = ++trainingSegment
  const request = benchmark && message.toLowerCase() === benchmarkHelp.message
    ? benchmarkHelp : await modelPlanner?.help(message, signal)
  signal.throwIfAborted()
  if (!request) {
    bot.chat('I can collect, craft, and bring you items. Try bot help bring me two logs.')
    return
  }
  const { item, quantity } = request
  if (!['logs', 'planks', 'food'].includes(item) && !bot.registry.itemsByName[item]) {
    bot.chat(`I don't recognize ${item} as a Minecraft item.`)
    return
  }

  helpDescription = `${quantity} ${item.replaceAll('_', ' ')}`
  if (benchmark) {
    const worldChanged = once(process, 'message', { signal })
    sendBenchmarkEvent({ type: 'help_accepted' })
    const [message] = await worldChanged
    if (message !== 'world_ready') throw new Error('Benchmark did not acknowledge the intervention')
  }
  bot.chat(`I'll bring you ${helpDescription}.`)
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(105_000)])
  const helpHistory: Outcome[] = []
  for (let turn = 0; gameplay.availableItemCount(item) < quantity && turn < 18; turn++) {
    deadline.throwIfAborted()
    let training: TrainingDecision | undefined
    let action = gameplay.meal()
    if (!action) {
      const { state, actions } = gameplay.observe()
      const available = actions.filter(action => !action.id.startsWith('store_'))
      const failures = new Set(helpHistory.filter(({ result }) => result.startsWith('Failed')).map(({ action }) => action))
      const untried = available.filter(action => !failures.has(action.description))
      const preferred = untried.length ? untried : available
      let decision: DecisionContext | undefined
      const direct = preferred.find(action => action.withinReach && action.produces && gameplay.matchesItem(action.produces, item))
      if (direct) action = direct
      else {
        const decidingAt = performance.now()
        if (learnedPlanner) {
          decision = describeDecision(segment, 'help', request, state, preferred, helpHistory)
          const selectedId = await learnedPlanner(decision)
          deadline.throwIfAborted()
          action = preferred.find(({ id }) => id === selectedId)
        } else if (ruleBased) {
          action = chooseRuleAction(preferred, helpHistory, { item, project: false, inventory: state.inventory })
        } else {
          const plan = await modelPlanner!.choose({
            state, currentGoal: `Bring the player ${helpDescription}`, recent: helpHistory,
            playerRequest: { kind: request.kind, item, quantity, currentlyHeld: gameplay.availableItemCount(item) },
          }, preferred.map(({ id, description }) => ({ id, description })), deadline)
          action = preferred.find(({ id }) => id === plan.action)
        }
        deadline.throwIfAborted()
        sendBenchmarkEvent({ type: 'decision', phase: 'help', durationMs: performance.now() - decidingAt })
      }
      if ((benchmark?.recordTraining || online) && action) {
        decision ??= describeDecision(segment, 'help', request, state, preferred, helpHistory)
        training = { ...decision, selected: action.id }
      }
    }

    deadline.throwIfAborted()
    if (!action) throw new Error('No action is available to help')
    let result: string
    try {
      result = await action.run(deadline)
      deadline.throwIfAborted()
    } catch (error) {
      if (deadline.aborted) await recordTrainingOutcome(training, 'cancelled')
      deadline.throwIfAborted()
      result = `Failed: ${error instanceof Error ? error.message : 'action failed'}`
    }
    const success = !result.startsWith('Failed:')
    await recordTrainingOutcome(training, success ? 'succeeded' : 'failed')
    recordOutcome(helpHistory, action.description, result)
    console.log(`Help ${action.id}: ${result}`)
    sendBenchmarkEvent({ type: 'action', phase: 'help', id: action.id, result, success })
  }

  const ready = Math.min(quantity, gameplay.availableItemCount(item))
  if (ready === 0) throw new Error(`I couldn't get ${item.replaceAll('_', ' ')}`)
  const delivered = await gameplay.deliver(username, item, ready, deadline)
  signal.throwIfAborted()
  if (!delivered) throw new Error('I did not get close enough to drop the items by you')
  console.log(`Help: dropped ${delivered}/${quantity} ${item} by ${username}.`)
  sendBenchmarkEvent({ type: 'help_handoff', item, quantity: delivered })
  bot.chat(`Dropped ${delivered}/${quantity} ${item.replaceAll('_', ' ')} by you.`)
}

function startHelp(username: string, message: string) {
  if (!modelPlanner && !usesLocalPlanner) {
    bot.chat('Help needs an OpenAI key in the local .env file and a bot restart.')
    return
  }
  if (mode === 'help') {
    bot.chat('I am already helping. Say bot stop to cancel this request.')
    return
  }

  const resume = mode === 'auto'
  const previous = activeRun
  const revision = stopActivity()
  mode = 'help'
  helpResumesProject = resume
  helpDescription = 'reading your request'
  controller = new AbortController()
  const { signal } = controller
  activeRun = (async () => {
    await previous
    signal.throwIfAborted()
    if (resume && benchmark?.policy === 'replan') {
      freshReplanPending = true
    } else if (resume && !checkpoint) {
      checkpoint = {
        goal: currentGoal,
        site: gameplay.checkpoint(benchmark?.stock.item === 'sweet_berries'),
        progress: recent.filter(({ result }) => !result.startsWith('Failed')),
      }
      console.log(`Paused project for help: ${checkpoint.goal || '(choosing a goal)'}`)
    }
    await fulfillHelp(username, message, signal)
  })().catch(error => {
    if (signal.aborted) return
    const message = error instanceof Error && error.name === 'TimeoutError'
      ? 'I ran out of time trying to get to you with the items'
      : error instanceof Error ? error.message : 'Help request failed'
    console.error(`Help ended: ${message}`)
    sendBenchmarkEvent({ type: 'help_failed', reason: message })
    bot.chat(`Help ended: ${message.slice(0, 140)}.`)
  }).finally(() => {
    sendBenchmarkEvent({ type: 'help_finished' })
    if (revision !== modeRevision) return
    stopActivity()
    if (resume) void startAutoplay()
  })
}

async function startAutoplay() {
  if (mode === 'auto') {
    bot.chat('I am already playing on my own.')
    return
  }
  if (!modelPlanner && !usesLocalPlanner) {
    bot.chat('Autoplay needs an OpenAI key in the local .env file and a bot restart.')
    return
  }

  const revision = stopActivity()
  await activeRun
  if (revision !== modeRevision) return

  mode = 'auto'
  controller = new AbortController()
  const { signal } = controller
  if (!checkpoint) bot.chat('I am starting a project. Say bot help with what you need, or bot stop to pause me.')
  activeRun = runAutoplay(signal).catch(error => {
    if (signal.aborted) return
    const message = error instanceof Error ? error.message : 'Gameplay failed'
    console.error(`Autoplay paused: ${message}`)
    sendBenchmarkEvent({ type: 'stopped', reason: message })
    bot.chat(`Autoplay paused: ${message.slice(0, 140)}. Say bot auto to retry.`)
  }).finally(() => {
    if (revision === modeRevision) stopActivity()
  })
}

async function followOwner(username: string) {
  const player = bot.players[username]?.entity
  if (!player) {
    bot.chat('Come closer so I can see you.')
    return
  }

  const revision = stopActivity()
  await activeRun
  if (revision !== modeRevision) return
  if (bot.players[username]?.entity !== player) {
    bot.chat('Come closer so I can see you.')
    return
  }

  mode = 'follow'
  followTarget = player
  controller = new AbortController()
  const { signal } = controller
  bot.chat('Following you.')
  const playerPosition = () => {
    const current = bot.players[username]?.entity
    return current?.isValid ? current.position : undefined
  }
  activeRun = (async () => {
    while (!signal.aborted && playerPosition()) {
      try {
        await gameplay.approachPlayer(playerPosition, 2.2, signal)
      } catch {
        signal.throwIfAborted()
      }
      await delay(250, undefined, { signal })
    }
  })().catch(error => {
    if (!signal.aborted) console.error('Following stopped:', error)
  }).finally(() => {
    if (revision === modeRevision) stopActivity()
  })
}

bot.once('spawn', () => {
  function checkGameMode() {
    if (bot.game.gameMode === 'survival') return true
    console.error(`Disconnecting: the server reported ${bot.game.gameMode}, but this bot requires Survival.`)
    stopActivity()
    bot.quit('Survival mode is required')
    return false
  }
  if (!checkGameMode()) return
  bot.on('game', () => { checkGameMode() })

  gameplay.configureMovement()
  console.log(`${bot.username} joined 127.0.0.1:${port}. Commands are enabled for ${owner}.`)

  bot.on('chat', (username, message) => {
    if (username !== owner) return

    const text = message.trim()
    switch (text.toLowerCase()) {
      case 'bot status':
        {
          const status = {
            auto: `Goal: ${currentGoal || 'choosing a project'}`,
            follow: `Following ${owner}`,
            help: `Help: ${helpDescription}`,
            idle: 'Online and waiting',
          }
          bot.chat(`${status[mode]}. Survival | Health ${Math.ceil(bot.health)}/20 | Hunger ${bot.food}/20`)
        }
        break
      case 'bot follow':
        void followOwner(username)
        break
      case 'bot stop':
      case 'bot pause':
        resumeAfterDeath = false
        stopActivity()
        bot.chat('Stopped.')
        break
      case 'bot auto':
      case 'bot resume':
        void startAutoplay()
        break
      case 'bot help':
        bot.chat('Tell me what to bring. For example: bot help bring me two logs.')
        break
      default: {
        const request = text.match(/^(?:bot|AgentTestBot)[,:]?\s+(?:help\s+)?(.+)$/i)?.[1] ?? (
          /^help me\b/i.test(text) ? text : undefined
        )
        if (request) startHelp(username, request)
      }
    }
  })

  let lastHealth = bot.health
  bot.on('health', () => {
    if (bot.health < lastHealth) console.log(`Took damage. Health: ${bot.health}/20.`)
    lastHealth = bot.health
  })
  bot.on('death', () => {
    if (benchmark?.experiment?.rememberTables) gameplay.forgetTable()
    sendBenchmarkEvent({ type: 'death' })
    resumeAfterDeath = mode === 'auto' || helpResumesProject
    stopActivity()
    console.log('Died in Survival. Waiting for the normal respawn.')
  })
  bot.on('spawn', () => {
    if (!resumeAfterDeath || !checkGameMode()) return
    resumeAfterDeath = false
    void startAutoplay()
  })
  bot.on('entityGone', (entity) => {
    if (entity === followTarget) stopActivity()
  })
  bot.once('end', () => {
    modeRevision++
    controller?.abort()
  })
  if (benchmark) {
    void (async () => {
      await bot.waitForChunksToLoad()
      gameplay.trackStockChest(benchmark.stock.chest)
      process.on('message', message => {
        if (message === 'start') void startAutoplay()
        if (message === 'stop') {
          resumeAfterDeath = false
          stopActivity()
          void Promise.resolve(activeRun).finally(() => sendBenchmarkEvent({ type: 'quiescent' }))
        }
      })
      sendBenchmarkEvent({ type: 'ready' })
    })().catch(error => {
      sendBenchmarkEvent({ type: 'stopped', reason: error instanceof Error ? error.message : 'Benchmark setup failed' })
      bot.quit('Benchmark setup failed')
    })
  } else if (modelPlanner) void startAutoplay()
  else console.log('Manual mode. Add OPENAI_API_KEY to .env to enable autoplay.')
})

bot.on('kicked', (reason) => {
  console.error('Kicked:', reason)
  process.exitCode = 1
})

bot.on('error', (error) => {
  console.error('Minecraft connection error:', error.message)
  process.exitCode = 1
})

bot.on('end', () => {
  python?.close()
  console.log('Disconnected from the test server.')
})
