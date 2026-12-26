import type { Relations } from '../../src/generalist.ts'
import type { Rule } from './inventory.ts'

type Stock = Record<string, number>
type Allocation = { available: Stock; demand: Map<string, number>; needed: Relations['needed'] }

// Bounded AND/OR expansion. Reserve a unit per occupied slot, including
// repeated tags. Spend carried stacks first and retain every surplus batch.
// No action ranking, answer labels or path supervision enter this code.
export function reserveRecipe(goal: string, inventory: Stock, rules: Rule[], cost: Map<string, number>,
  budget = 512): Allocation | undefined {
  if (!cost.has(goal)) return
  const producers = new Map<string, { r: Rule; price: number }[]>()
  for (const r of rules) {
    if (!cost.has(r.product)) continue
    const price = 1 + r.inputs.reduce((sum, group) => sum + Math.min(...group.map(k => cost.get(k) ?? Infinity)), 0)
    if (!Number.isFinite(price)) continue
    const list = producers.get(r.product) ?? []
    list.push({ r, price })
    producers.set(r.product, list)
  }

  function allocate(group: string[], path: string[], state: Allocation): Allocation | undefined {
    if (--budget < 0 || path.length > 12) return
    const held = group.find(k => state.available[k] > 0)
    if (held) {
      state.available[held]--
      state.demand.set(held, (state.demand.get(held) ?? 0) + 1)
      return state
    }
    const alternatives = group.filter(k => !path.includes(k))
      .flatMap(k => producers.get(k) ?? []).sort((a, b) => a.price - b.price)
    for (const { r } of alternatives) {
      if (budget <= 0) break
      let next: Allocation | undefined = { available: { ...state.available }, demand: new Map(state.demand),
        needed: new Map(state.needed) }
      const name = r.product
      const prior = next.needed.get(name)
      const quantity = (next.demand.get(name) ?? 0) + 1
      next.demand.set(name, quantity)
      next.needed.set(name, { missing: quantity - (inventory[name] ?? 0), batch: r.count,
        depth: Math.min(path.length, prior?.depth ?? Infinity) })
      for (const input of r.inputs) {
        next = allocate(input, [...path, name], next)
        if (!next) break
      }
      if (!next) continue
      next.available[name] = (next.available[name] ?? 0) + r.count - 1
      return next
    }
  }
  const plan = allocate([goal], [], { available: { ...inventory }, demand: new Map(), needed: new Map() })
  if (plan) {
    for (const [name, entry] of plan.needed)
      entry.missing = plan.demand.get(name)! - (inventory[name] ?? 0)
  }
  return plan
}
