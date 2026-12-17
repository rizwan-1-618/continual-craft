import type { Bot } from 'mineflayer'

type Entity = Bot['entity']
export type HandoffEvent = {
  skill: 'handoff'; item: string; id: number; result: 'reserved' | 'recipient' | 'self' | 'other' | 'gone'
}

// Only identify a new matching stack near this particular toss. An old
// stack, unrelated resource or a reused entity ID must remain collectible.
// The recipient's inventory remains private to the benchmark scorer.
export function createHandoffGuard(bot: Bot, report?: (event: HandoffEvent) => void, now = () => performance.now()) {
  type Toss = {
    item: string; recipient: number; from: Entity['position']; to: Entity['position']
    dimension: string; prior: Set<number>; until: number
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

  function begin(item: string, recipient: Entity) {
    prune()
    const toss: Toss = { item, recipient: recipient.id, from: bot.entity.position.clone(), to: recipient.position.clone(),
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
