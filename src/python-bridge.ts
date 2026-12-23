import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { generalFeatures, featureMenu } from './generalist.ts'
import { createActionFilter, type OnlineCheckpoint } from './online-learner.ts'
import { recipeFeatures, recipePlan } from './recipes.ts'
import type { DecisionContext, TrainingTransition } from './training-data.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
type Options = {
  head?: string; learn?: boolean; reserveMaterials?: boolean; boundedSearch?: boolean;
  replay?: boolean; recall?: boolean; recentMemory?: boolean; protection?: boolean; maskChoices?: boolean
  // Bounded forecasts, surprise admission, fading recall and superseded failures together.
  earnedMemory?: boolean
}
export type PythonScores = { id: string; eligible: boolean; score: number; recall: number; general: number; spatial?: number; temporal?: number; route?: number }
export type Decision = { selected: string | null; rows: PythonScores[] }

export function wire(c: DecisionContext, site?: string) {
  if (c.objective.item === 'free_play') return { ...c, site }
  const plan = recipePlan(c)
  return { ...c, site, recipe: c.candidates.map(a => recipeFeatures(c, a, plan)), menu: featureMenu(c) }
}

// Serialize messages on a single private pipe. A dead or stalled worker
// invalidates the session. Never silently substitute a different model.
export async function pythonPolicy(base: OnlineCheckpoint, options: Options = {}) {
  const child = spawn(process.env.CRAFT_PYTHON ?? join(root, '.venv/bin/python'),
    ['-B', '-u', join(root, 'agent/worker.py')], { cwd: root, stdio: ['pipe', 'pipe', 'inherit'],
      env: { PATH: process.env.PATH, HOME: process.env.HOME, VECLIB_MAXIMUM_THREADS: '1', OMP_NUM_THREADS: '1' } })
  const maskChoices = !!options.head && options.maskChoices !== false
  const replies = createInterface({ input: child.stdout })
  const filter = createActionFilter(base.orderProfile || options.head ? 'full' : 'legacy', options)
  let pending: { resolve: (value: unknown) => void; reject: (err: Error) => void } | undefined
  let closed = false
  function close(reason = new Error('Python worker closed')) {
    if (closed) return
    closed = true
    pending?.reject(reason)
    pending = undefined
    replies.close()
    child.stdin.end()
    child.kill()
  }
  child.on('error', close)
  child.stdin.on('error', close)
  child.once('exit', code => close(new Error('Python worker exited ' + code)))
  replies.on('line', line => {
    try {
      const { ok, data, error } = JSON.parse(line)
      if (!ok || !pending) throw Error(error || 'Unexpected Python reply')
      pending.resolve(data)
      pending = undefined
    } catch (err) { close(err as Error) }
  })
  let chain = Promise.resolve()
  function send<T>(msg: object): Promise<T> {
    const result = chain.then(async () => {
      if (closed) throw Error('Python worker unavailable')
      const timer = setTimeout(() => close(new Error('Python inference timeout')), 30_000)
      try {
        const data = JSON.stringify(msg)
        return await new Promise<unknown>((resolve, reject) => {
          pending = { resolve, reject }
          child.stdin.write(data + '\n')
        }) as T
      } finally { clearTimeout(timer) }
    })
    chain = result.then(() => {}, () => {})
    return result
  }
  try {
    await send({ op: 'init', base, ...options, learn: !!options.learn, features: generalFeatures })
  } catch (err) { close(); throw err }
  return {
    close,
    reset() { filter.reset(); return send({ op: 'reset' }) },
    snapshot: () => send<{ base: OnlineCheckpoint; head?: unknown }>({ op: 'snapshot' }),
    inventory(menu: number[][], history: number[][], scale?: number, blocked: number[] = []) {
      return send<number>({ op: 'inventory', menu, history, scale, blocked })
    },
    async decide(c: DecisionContext, site?: string) {
      const eligible = filter.eligible(c).map(x => x.id)
      const reply = await send<Decision>({ op: 'choose', context: { ...wire(c, site), eligible: maskChoices ? eligible : undefined }, eligible })
      if (reply.rows.length !== c.candidates.length ||
          reply.rows.some((r, i) => r.id !== c.candidates[i].id || !Number.isFinite(r.score)) ||
          (reply.selected === null ? eligible.length > 0 : !eligible.includes(reply.selected))) {
        close()
        throw Error('Invalid Python choice')
      }
      return reply
    },
    // `search` tells a V5.3 head why a failed exploration found nothing.
    // Omit it when the walk itself failed. Earlier heads ignore the field.
    async observe(row: TrainingTransition, source = 'self', site?: string, search?: 'empty' | 'blocked') {
      // Reconstruct the pre-action mask before the failure counters advance.
      const eligible = maskChoices && options.learn && source === 'self' && row.outcome !== 'cancelled'
        ? filter.eligible(row).map(a => a.id) : undefined
      filter.observe(row)
      return send<number>({ op: 'observe', context: { ...wire(row, site), eligible, search }, source })
    },
  }
}

export async function pythonEvaluation(config: NonNullable<import('./benchmark-protocol.ts').BenchmarkBotConfig['online']>,
  reserveMaterials = false) {
  if (config.split !== 'evaluation' || config.controls?.rules !== 'full' || !config.pythonHead)
    throw Error('The Python benchmark requires frozen full-rule evaluation')
  const { readOnlineCheckpoint } = await import('./online-learner.ts')
  const worker = await pythonPolicy(readOnlineCheckpoint(config.path), { head: config.pythonHead, reserveMaterials })
  const decisions = new WeakMap<DecisionContext, Decision>()
  return {
    rules: config.controls.rules, verifiedAccess: config.controls.verifiedAccess, recheckStock: true,
    async choose(c: DecisionContext) {
      const reply = await worker.decide(c)
      decisions.set(c, reply)
      return reply.selected ?? undefined
    },
    choices(c: DecisionContext) {
      const result = decisions.get(c)
      if (!result) throw Error('Missing Python decision')
      return result.rows
    },
    observe: (row: TrainingTransition) => worker.observe(row),
    close: worker.close,
  }
}
