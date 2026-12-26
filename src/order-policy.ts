import { recipePlan } from './recipes.ts'
import type { DecisionContext, TrainingCandidate } from './training-data.ts'

export const orderProfile = 'verified-delivery-v2'
export const maxAttempts = 3

// Frozen ablation. Intervene only on a failed, still-relevant interaction.
// Returning undefined leaves the entire legacy selector in control.
// An empty menu means the retry budget is exhausted.
export function failedOrderRetry(c: DecisionContext, failures: ReadonlyMap<string, number>) {
  const { item, quantity } = c.objective
  const { stocked, inventory } = c.before
  const held = inventory[item] ?? 0
  const project = c.phase === 'project'
  const failed = (id: string) => c.candidates.find(x => x.id === id && x.failedRecently)
  const retry = (x: TrainingCandidate) => (failures.get(x.id) ?? 0) < maxAttempts ? [x] : []
  if (project && c.chestVisible) {
    const inspect = failed('inspect_supply_chest')
    if (stocked === null && inspect) return retry(inspect)
    const store = failed('store_' + item)
    if (stocked !== null && stocked < quantity && held && store) return retry(store)
  }
  const recipe = failed('craft_' + item)
  if (recipe && held + (stocked ?? 0) < quantity && (!project || c.chestVisible)) return retry(recipe)
  return undefined
}

// The controller can veto a recipe or require delivery. It never creates a
// skill, assumes a successful interaction or reads the server's private score.
// A temporary failure of a specific skill does not invalidate its recipe.
export function orderCandidates(c: DecisionContext, failures: ReadonlyMap<string, number>) {
  const { item, quantity } = c.objective
  const { inventory, stocked } = c.before
  const held = inventory[item] ?? 0
  const project = c.phase === 'project'
  const enough = held + (stocked ?? 0) >= quantity
  const allowed = (choice: TrainingCandidate) => (failures.get(choice.id) ?? 0) < maxAttempts
  const find = (id: string) => c.candidates.find(x => x.id === id)
  const retry = (x: TrainingCandidate) => allowed(x) ? [x] : []

  if (project && c.chestVisible) {
    const inspect = find('inspect_supply_chest')
    if (stocked === null && inspect) return retry(inspect)
    if (stocked !== null && stocked >= quantity) return []
    const store = find('store_' + item)
    if (stocked !== null && held && (enough || store?.failedRecently)) {
      // If delivery is impossible, stop instead of wandering or producing
      // surplus indefinitely. The executor verifies the actual chest count.
      if (store) return retry(store)
      // Out of storing range with the goods in hand. Walk back before giving up.
      const back = find('return_to_chest')
      return back && !back.failedRecently ? retry(back) : []
    }
  }

  const recipe = find('craft_' + item)
  if (recipe?.failedRecently && !enough && (!project || c.chestVisible)) return retry(recipe)

  // Travelling to a remembered workstation is an explicit controller
  // decision. Wait until a pending recipe has its inputs to avoid shuttling
  // back and forth after collecting every individual log.
  const remembered = find('return_to_table')
  if (remembered && !c.tableVisible && !remembered.failedRecently) {
    const plan = recipePlan(c)
    if (plan.needsTable && plan.book.some(r => r.table && plan.needed.has(r.product) &&
        Object.entries(r.inputs).every(([name, units]) => (inventory[name] ?? 0) >= units))) return [remembered]
  }
  const needsStorage = project && !c.chestVisible && stocked === null
  const choices = c.candidates.filter(x => {
    if (x.failedRecently || !allowed(x) || x.id === 'return_to_table' || x.id === 'return_to_chest') return false
    if (remembered && x.id === 'craft_crafting_table' && item !== 'crafting_table') return false
    if (x.id.startsWith('craft_wooden_') && x.id !== 'craft_' + item) return false
    if (x.id === 'craft_chest' && item !== 'chest' && (!project || c.chestVisible || inventory.chest)) return false
    if (x.id === 'craft_crafting_table' && item !== 'crafting_table' && (c.tableVisible || inventory.crafting_table)) return false
    if (x.id === 'store_' + item && (!project || !held || stocked === null)) return false
    if (project && enough && c.chestVisible && x.produces === item) return false
    return true
  })
  // On a typed stock order, a local source or usable station is evidence
  // against walking away. Keep the learned ordering inside the useful menu.
  // Only reserve ingredients for storage when there is no destination yet.
  const supplies = (x: TrainingCandidate) => x.id.startsWith('gather_log_') ||
    x.produces?.endsWith('_planks') || x.produces?.endsWith('_log') ||
    x.id === 'craft_crafting_table' || x.id === 'place_crafting_table'
  if (needsStorage) {
    const setup = choices.filter(x => supplies(x) || x.id === 'craft_chest' || x.id === 'place_chest')
    if (setup.length) return setup
  }
  const needsWood = item.startsWith('wooden_') || item === 'stick' || item === 'chest' ||
    item === 'crafting_table' || item.endsWith('_planks') || item.endsWith('_log') ||
    (item === 'bread' && !c.tableVisible)
  const local = choices.some(x => x.produces === item || x.id === 'store_' + item || (needsWood && supplies(x)))
  return local ? choices.filter(x => !x.id.startsWith('explore_')) : choices
}
