import { setTimeout as delay } from 'node:timers/promises'
import type { Bot } from 'mineflayer'
import type { Vec3 } from 'vec3'

type Entity = Bot['entity']
type Approach = (target: () => Vec3 | undefined, collected: () => boolean,
  precise: boolean, signal: AbortSignal) => Promise<void>

export type PickupEvent = {
  skill: 'pickup'
  name: string
  id?: number
  origin: Vec3
  lastSeen?: Vec3
  collector?: 'self' | 'other'
  before: number
  after: number
  approaches: number
  elapsedMs: number
  result: 'gained' | 'lost' | 'unseen' | 'unreachable' | 'cancelled'
}

// Only bind once. For a named pickup use that exact entity. For a new
// harvest, ignore the old stacks and look near the release point in 3D.
export function findDrop(entities: Bot['entities'], name: string, origin: Vec3,
  prior: Set<number>, id?: number) {
  const matches = (e: Entity | undefined) => e?.isValid && e.getDroppedItem?.()?.name === name
  if (id !== undefined) return matches(entities[id]) ? entities[id] : undefined
  return Object.values(entities)
    .filter(e => !prior.has(e.id) && matches(e) && e.position.distanceTo(origin) <= 5)
    .sort((a, b) => a.position.distanceTo(origin) - b.position.distanceTo(origin) || a.id - b.id)[0]
}

export async function trackedPickup(bot: Bot, approach: Approach, name: string, count: () => number,
  origin: Vec3, signal: AbortSignal, options: {
    id?: number; release?: () => Promise<unknown>; report?: (event: PickupEvent) => void
  } = {}) {
  signal.throwIfAborted()
  const before = count(), started = performance.now()
  const dimension = bot.game.dimension
  const prior = new Set(Object.values(bot.entities).map(e => e.id))
  let id = options.id, lastSeen: Vec3 | undefined
  let collector: PickupEvent['collector']
  let approaches = 0
  const gained = () => count() > before
  function target() {
    if (bot.game.dimension !== dimension || collector) return
    const drop = findDrop(bot.entities, name, origin, prior, id)
    if (!drop || drop.position.distanceTo(origin) > 8) return
    id = drop.id
    lastSeen = drop.position.clone()
    return lastSeen
  }
  function collect(who: Entity, item: Entity) {
    if (id === undefined && !prior.has(item.id) && item.position.distanceTo(origin) <= 5 &&
        item.getDroppedItem?.()?.name === name) id = item.id
    if (id !== item.id) return
    collector = who.id === bot.entity.id ? 'self' : 'other'
    lastSeen = item.position.clone()
  }
  bot.on('playerCollect', collect)
  try {
    await options.release?.()
    signal.throwIfAborted()
    const timeout = AbortSignal.timeout(7_000)
    const travel = AbortSignal.any([signal, timeout])
    let misses = 0
    for (let poll = 0; poll < 28; poll++) {
      signal.throwIfAborted()
      if (gained()) return 'Collected ' + name
      if (timeout.aborted || bot.game.dimension !== dimension) break
      const position = target()
      if (!position && id !== undefined && ++misses > 5) break
      if (position) misses = 0
      // Allow spawn motion and natural pickup before moving. If the first
      // arrival fails, get closer. Disappearance only starts a brief wait.
      if (position && approaches < 2 && poll >= (approaches ? 9 : 3)) {
        const precise = approaches++ > 0
        try {
          await approach(target, gained, precise, travel)
        } catch {
          signal.throwIfAborted()
          if (timeout.aborted) break
        }
      }
      await delay(100, undefined, { signal })
    }
    signal.throwIfAborted()
    if (gained()) return 'Collected ' + name
    throw new Error('Did not pick up ' + name)
  } finally {
    bot.removeListener('playerCollect', collect)
    const after = count()
    options.report?.({ skill: 'pickup', name, id, origin, lastSeen, collector, before, after, approaches,
      elapsedMs: Math.round(performance.now() - started),
      result: signal.aborted ? 'cancelled' : after > before ? 'gained' :
        id === undefined ? 'unseen' : collector || !bot.entities[id]?.isValid ? 'lost' : 'unreachable' })
  }
}
