import { productionGoals, productionRecipes } from './production.ts'
import { basicRecipes, buildingRecipes, recipePlan, woodOf } from './recipes.ts'
import type { DecisionContext, TrainingObjective, TrainingTransition } from './training-data.ts'

type View = {
  inventory: Record<string, number>
  sources: string[]
  fieldSupply?: Record<string, number>
  tableVisible: boolean
  chestVisible: boolean
  stocked: (item: string) => number | null
}
type Project = TrainingObjective & { wood: string; budget: number; failures: number; steps: number }
export type ProjectEvent = { event: 'project'; reason: 'started' | 'completed' | 'blocked' | 'budget' |
  'respawn' | 'already_stocked'; project: Project }

// A bounded curriculum for optional free play. The goal is hand selected
// from observations. No seed, fixed coordinates or benchmark stock enter it.
export function createProjects(report: (event: ProjectEvent) => void) {
  const finished = new Set<string>()
  const retryAfter = new Map<string, number>()
  let turn = 0
  let active: Project | undefined

  function end(reason: Exclude<ProjectEvent['reason'], 'started'>) {
    if (!active) return
    if (reason === 'completed' || reason === 'already_stocked') finished.add(active.item)
    else retryAfter.set(active.item, turn + 13)
    report({ event: 'project', reason, project: { ...active } })
    active = undefined
  }

  function select(view: View): TrainingObjective | undefined {
    turn++
    if (active && (view.stocked(active.item) ?? 0) >= active.quantity) end('already_stocked')
    if (!active) {
      const woods = new Set([...view.sources, ...Object.keys(view.inventory)].map(woodOf).filter(
        (wood): wood is string => !!wood,
      ))
      // A field scan opts into production. A stocked worksite can make
      // paper or dyes even without nearby trees.
      const expanded = view.fieldSupply !== undefined
      const proposals = []
      if (expanded && !woods.size) woods.add('oak')
      for (const wood of woods) {
        const log = wood + '_log', planks = wood + '_planks'
        const available = view.sources.filter(s => s === log).length
        const inventory = Object.fromEntries(Object.entries(view.inventory)
          .filter(([name]) => !woodOf(name) || woodOf(name) === wood))
        const recipes = [...buildingRecipes(wood)]
        if (expanded) recipes.push(...basicRecipes(wood).filter(r => r.product === 'bread'),
          ...productionRecipes(wood), ...['carrot', 'potato'].map(product => ({
            product, count: 1, table: false, inputs: {},
          })))
        for (const recipe of recipes) {
          const item = recipe.product
          if (finished.has(item) || (retryAfter.get(item) ?? 0) > turn) continue
          // Estimate one batch, including new storage if needed. Use only
          // observed materials of this species when comparing alternatives.
          const c: DecisionContext = {
            phase: 'project', segment: 1, objective: { item, quantity: recipe.count },
            before: { inventory, stocked: 0, health: 20, hunger: 20 }, tableVisible: view.tableVisible,
            chestVisible: true, nearbyHostiles: 0,
            candidates: [{ id: 'source', produces: log, triedRecently: false, failedRecently: false }],
          }
          const plan = recipePlan(c)
          // Check every raw ingredient, including shared ones. Only
          // the visible stacks of mature plants can cover a field deficit.
          const production = productionGoals.has(item)
          if (production && [...plan.needed].some(([name, need]) => name !== log &&
              !plan.book.some(r => r.product === name) && need.missing > (view.fieldSupply?.[name] ?? 0))) continue
          const chest = !view.chestVisible && !inventory.chest
          const setup = chest ? 8 + (!plan.needsTable && !inventory.crafting_table && !view.tableVisible ? 4 : 0) : 0
          const missing = (plan.demand.get(planks) ?? 0) + setup - (inventory[planks] ?? 0)
          const logs = Math.max(0, Math.ceil(missing / 4) - (inventory[log] ?? 0))
          if (logs > 0 && (!available || (production && logs > available))) continue
          proposals.push({ item, wood, quantity: recipe.count + (view.stocked(item) ?? 0),
            logs, available, production, steps: plan.needed.size + recipe.count })
        }
      }
      const best = proposals.sort((a, b) => a.logs - b.logs || Number(b.production) - Number(a.production) ||
        a.steps - b.steps ||
        b.available - a.available || a.item.localeCompare(b.item))[0]
      if (!best) return
      active = { item: best.item, wood: best.wood, quantity: best.quantity, budget: best.production ? 64 : 36, steps: 0, failures: 0 }
      report({ event: 'project', reason: 'started', project: { ...active } })
    }
    return { item: active.item, quantity: active.quantity }
  }

  function observe(row: TrainingTransition) {
    if (!active || row.phase !== 'project' || row.objective.item !== active.item ||
        row.objective.quantity !== active.quantity || row.outcome === 'cancelled') return
    const { item, quantity } = active
    active.steps++
    if (row.outcome === 'failed') active.failures++
    if (row.outcome === 'succeeded' && row.selected === 'store_' + item &&
        row.before.stocked !== null && row.before.stocked < quantity &&
        row.after.stocked === quantity && (row.before.inventory[item] ?? 0) > (row.after.inventory[item] ?? 0)) {
      end('completed')
    } else if (active.failures >= 6) end('blocked')
    else if (active.steps >= active.budget) end('budget')
  }

  return { select, observe, end }
}
