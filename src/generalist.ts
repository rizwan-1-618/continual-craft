import { recipePlan } from './recipes.ts'
import type { DecisionContext, TrainingCandidate } from './training-data.ts'

// Item names are deliberately absent. Both closed inventories and embodied
// skill menus use the same representation of a goal, resources and an action.
export const generalFeatures = [
  'craft', 'smelt', 'source', 'pickup', 'explore', 'place_table', 'place_chest', 'inspect', 'deposit', 'stop',
  'target', 'ingredient', 'direct_input', 'depth', 'needed', 'deficit', 'batch_enough', 'batch_size',
  'off_path', 'spends_required', 'stocked_product', 'output_available', 'other_input_available',
  'needs_table', 'setup', 'at_table', 'has_storage', 'unknown_stock', 'held_target', 'enough',
  'remaining', 'requested', 'help', 'table_recipe', 'reach', 'distance', 'recent', 'failed',
  'closed_inventory', 'reachable_types', 'applicable', 'path_actions', 'menu_size', 'inventory_size',
] as const

type Layer = { weights: number[][]; bias: number[] }
export type Ranker = { features: string[]; layers: Layer[]; scale: number }

export function validRanker(net?: Ranker, features: readonly string[] = generalFeatures): net is Ranker {
  if (!net || JSON.stringify(net.features) !== JSON.stringify(features) ||
      !Array.isArray(net.layers) || net.layers.length !== 3 || !Number.isFinite(net.scale) ||
      net.scale <= 0 || net.scale > 10) return false
  const finite = (x: number) => Number.isFinite(x) && Math.abs(x) <= 1e4
  let width: number = features.length
  for (const layer of net.layers) {
    if (!layer || !Array.isArray(layer.bias) || !layer.bias.length || layer.bias.length > 512 ||
        !layer.bias.every(finite) || !Array.isArray(layer.weights) || layer.weights.length !== layer.bias.length ||
        !layer.weights.every(row => Array.isArray(row) && row.length === width && row.every(finite))) return false
    width = layer.bias.length
  }
  return width === 1
}

export function rank(net: Ranker, inputs: number[]) {
  let values = inputs
  for (let i = 0; i < net.layers.length; i++) {
    const { weights, bias } = net.layers[i]
    const next = new Array<number>(bias.length)
    for (let j = 0; j < weights.length; j++) {
      const row = weights[j]
      let sum = bias[j]
      for (let k = 0; k < row.length; k++) sum += row[k] * values[k]
      next[j] = i === net.layers.length - 1 ? sum : Math.max(0, sum)
    }
    values = next
  }
  return net.scale * values[0]
}

export type Relations = {
  goal: string
  needed: Map<string, { missing: number; depth: number; batch: number }>
  setup: boolean
  needsTable: boolean
  consumes: (choice: TrainingCandidate) => boolean
  closed?: boolean
  reachable?: boolean
}

function worldRelations(c: DecisionContext): Relations {
  const plan = recipePlan(c)
  return { ...plan, consumes(choice) {
    const r = plan.book.find(r => r.product === choice.produces)
    return !!r && Object.keys(r.inputs).some(k => (plan.demand.get(k) ?? 0) >
      (c.before.inventory[k] ?? 0) - r.inputs[k])
  } }
}

const unit = (x: number) => Math.min(1, Math.max(0, x))
export function featureMenu(c: DecisionContext, plan: Relations = worldRelations(c)) {
  const { inventory, stocked } = c.before
  const { item, quantity } = c.objective
  const held = inventory[item] ?? 0
  const remaining = Math.max(0, quantity - (c.phase === 'help' ? 0 : stocked ?? 0))
  const available = c.candidates.filter(x => x.produces && plan.needed.has(x.produces))
  const output = available.some(a => a.produces === plan.goal)
  return c.candidates.map(choice => {
    const { id, produces } = choice
    const need = plan.needed.get(produces ?? '')
    const depth = need?.depth ?? 0
    const current = inventory[produces ?? ''] ?? 0
    const x = [
      id.startsWith('craft_'), id.startsWith('smelt_'), /^(gather_|forage_|harvest_)/.test(id),
      id.startsWith('pickup_'), id.startsWith('explore_'), id === 'place_crafting_table' || id === 'return_to_table',
      id === 'place_chest', id === 'inspect_supply_chest', id === 'store_' + item, id === 'stop',
      produces === plan.goal, depth > 0, depth === 1, unit(depth / 5), !!need,
      need ? unit(need.missing / (3 * need.batch)) : 0, !!need && need.missing <= need.batch,
      unit((need?.batch ?? 0) / 9), !!produces && !need, plan.consumes(choice),
      unit(current / 12), output, available.some(a => a.id !== id && a.produces !== plan.goal),
      plan.needsTable, plan.setup, c.tableVisible, c.chestVisible, stocked === null,
      held > 0, held >= remaining, unit((remaining - held) / 12), unit(quantity / 12), c.phase === 'help',
      !!choice.usesCraftingTable, !!choice.withinReach, unit((choice.distance ?? 0) / 24),
      choice.triedRecently, choice.failedRecently, !!plan.closed, plan.reachable ?? true,
      available.length > 0, unit(available.length / 6), unit(c.candidates.length / 24),
      unit(Object.keys(inventory).length / 24),
    ].map(Number)
    if (x.length !== generalFeatures.length || !x.every(Number.isFinite)) throw new Error('Invalid general features')
    return x
  })
}
