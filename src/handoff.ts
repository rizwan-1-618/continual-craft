import { setTimeout as delay } from 'node:timers/promises'
import type { Bot } from 'mineflayer'

type Entity = Bot['entity']
export type HandoffEvent = {
  skill: 'handoff'; item: string; id: number; result: 'reserved' | 'recipient' | 'self' | 'other' | 'gone'
}

// A forced look updates Mineflayer locally. The movement packet is sent
// synchronously after physicsTick, before the awaiting code resumes.
export async function aimHandoff(bot: Bot, recipient: Entity, signal: AbortSignal) {
  const target = recipient.position.clone()
  signal.throwIfAborted()
  // Within two blocks a steep throw can stop inside the sender's
  // pickup range. Raise the aim gradually, keeping it below knee height.
  const distance = bot.entity.position.distanceTo(target)
  const lift = Math.min(0.35, Math.max(0, 2 - distance) * 0.65)
  await bot.lookAt(target.offset(0, 0.15 + lift, 0), true)
  await bot.waitForTicks(1)
  signal.throwIfAborted()
  return recipient.isValid && recipient.position.distanceTo(target) <= 0.5
}

// Let the stack land before telling a player where to collect it. A
// missing pickup event is ambiguous and must never trigger a second toss.
export async function settleHandoff(collected: () => boolean, signal: AbortSignal) {
  for (let tick = 0; tick < 13 && !collected(); tick++) {
    await delay(50, undefined, { signal })
  }
}

// Only identify a new matching stack near this particular toss. An old
// stack, unrelated resource or a reused entity ID must remain collectible.
// The recipient's inventory remains private to the benchmark scorer.
export function createHandoffGuard(bot: Bot, report?: (event: HandoffEvent) => void, now = () => performance.now()) {
  type Toss = {
    item: string; recipient: number; from: Entity['position']; to: Entity['position']
    dimension: string; prior: Set<number>; until: number; onReceipt?: () => void
  }
  const pending = new Set<Toss>()
  const protectedItems = new Map<Entity, Toss>()

  function prune() {
    for (const toss of pending) {
      if (now() > toss.until || bot.game.dimension !== toss.dimension) pending.delete(toss)
    }
    for (const [entity, toss] of protectedItems) {
      if (!entity.isValid || bot.game.dimension !== toss.dimension) protectedItems.delete(entity)
    }
  }

  function begin(item: string, recipient: Entity, onReceipt?: () => void) {
    prune()
    const toss: Toss = { item, onReceipt, recipient: recipient.id, from: bot.entity.position.clone(), to: recipient.position.clone(),
      dimension: bot.game.dimension, prior: new Set(Object.values(bot.entities).map(e => e.id)), until: now() + 2_000 }
    pending.add(toss)
    return () => pending.delete(toss)
  }

  function match(entity: Entity) {
    prune()
    if (!entity.isValid || protectedItems.has(entity)) return
    for (const toss of pending) {
      if (toss.prior.has(entity.id) || entity.getDroppedItem?.()?.name !== toss.item ||
          entity.position.distanceTo(toss.from) > 4 || entity.position.distanceTo(toss.to) > 5) continue
      pending.delete(toss)
      protectedItems.set(entity, toss)
      report?.({ skill: 'handoff', item: toss.item, id: entity.id, result: 'reserved' })
      break
    }
  }

  function collect(who: Entity, entity: Entity) {
    const toss = protectedItems.get(entity)
    if (!toss) return
    protectedItems.delete(entity)
    if (who.id === toss.recipient) toss.onReceipt?.()
    report?.({ skill: 'handoff', item: toss.item, id: entity.id,
      result: who.id === toss.recipient ? 'recipient' : who.id === bot.entity.id ? 'self' : 'other' })
  }

  function gone(entity: Entity) {
    const toss = protectedItems.get(entity)
    if (!toss) return
    protectedItems.delete(entity)
    report?.({ skill: 'handoff', item: toss.item, id: entity.id, result: 'gone' })
  }

  bot.on('itemDrop', match)
  bot.on('playerCollect', collect)
  bot.on('entityGone', gone)
  bot.once('end', () => {
    bot.removeListener('itemDrop', match)
    bot.removeListener('playerCollect', collect)
    bot.removeListener('entityGone', gone)
    pending.clear()
    protectedItems.clear()
  })
  return { begin, reserved(entity: Entity) { match(entity); return protectedItems.has(entity) } }
}
