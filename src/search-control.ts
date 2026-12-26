import { productionGoals } from './production.ts'
import { recipePlan } from './recipes.ts'
import type { DecisionContext, TrainingCandidate, TrainingTransition } from './training-data.ts'

// Optional short-range project control, separate from learned logits.
// Treat a movement success as a search attempt, never a material gain.
export function createSearchControl() {
  const tried = new Set<string>()
  let attempts = 0
  const applies = (c: DecisionContext) => c.phase === 'project' && productionGoals.has(c.objective.item)
  function reset() {
    tried.clear()
    attempts = 0
  }
  function filter(c: DecisionContext, choices: TrainingCandidate[]) {
    if (!attempts || !applies(c)) return choices
    if (attempts >= 6) {
      const plan = recipePlan(c)
      // An item can come into view on the last permitted search. Allow
      // collection, setup and delivery before deciding the job is blocked.
      return choices.filter(a => a.produces && plan.needed.has(a.produces) ||
        a.id === 'inspect_supply_chest' || a.id === 'store_' + c.objective.item ||
        a.id === 'return_to_table' || a.id.startsWith('place_'))
    }
    return choices.some(a => a.id.startsWith('explore_') && !tried.has(a.id))
      ? choices.filter(a => !tried.has(a.id)) : choices
  }
  function observe(row: TrainingTransition) {
    if (!applies(row) || row.outcome === 'cancelled') return
    if (row.selected.startsWith('explore_')) {
      attempts++
      tried.add(row.selected)
      if (tried.size === 4) tried.clear()
      return
    }
    if (!attempts || row.outcome !== 'succeeded') return
    const name = row.candidates.find(a => a.id === row.selected)?.produces
    if (name && recipePlan(row).needed.has(name) &&
        (row.after.inventory[name] ?? 0) > (row.before.inventory[name] ?? 0)) reset()
  }
  return { reset, filter, observe }
}
