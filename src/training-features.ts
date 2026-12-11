import type { TrainingCandidate, TrainingDecision } from './training-data.ts'

const actionKinds = [
  'explore', 'gather_log', 'craft_tool', 'craft_planks', 'craft_stick', 'craft_table', 'craft_other',
  'place', 'inspect', 'store', 'harvest', 'pickup', 'hunt', 'other',
] as const
type ActionKind = typeof actionKinds[number]

function actionKind(id: string): ActionKind {
  if (id.startsWith('explore_')) return 'explore'
  if (id.startsWith('gather_log_')) return 'gather_log'
  if (id === 'craft_wooden_axe' || id === 'craft_wooden_pickaxe') return 'craft_tool'
  if (id.startsWith('craft_') && id.endsWith('_planks')) return 'craft_planks'
  if (id === 'craft_stick') return 'craft_stick'
  if (id === 'craft_crafting_table') return 'craft_table'
  if (id.startsWith('craft_')) return 'craft_other'
  if (id.startsWith('place_')) return 'place'
  if (id === 'inspect_supply_chest') return 'inspect'
  if (id.startsWith('store_')) return 'store'
  if (id.startsWith('forage_berries')) return 'harvest'
  if (id.startsWith('pickup_')) return 'pickup'
  if (id === 'hunt_for_food') return 'hunt'
  return 'other'
}

export const trainingFeatureNames = [
  ...actionKinds.map(kind => `action_${kind}`),
  'help_phase', 'berry_objective', 'wooden_tool_objective', 'log_objective',
  'held_fraction', 'stock_known', 'stocked_fraction', 'health', 'hunger',
  'logs', 'planks', 'sticks', 'carried_table', 'table_visible', 'chest_visible', 'nearby_hostiles',
  'rechecking', 'returned_to_site', 'missing_table', 'missing_chest', 'missing_berry_source',
  'produces_objective_item', 'reach_known', 'within_reach', 'table_required',
  'distance_known', 'distance', 'tried_recently', 'failed_recently',
]

const scaled = (value: number, maximum: number) => Math.max(0, Math.min(1, value / maximum))

export function trainingFeatures(decision: TrainingDecision, candidate: TrainingCandidate): number[] {
  const { objective, before, recovery } = decision
  const held = before.inventory[objective.item] ?? 0
  let logs = 0
  let planks = 0
  for (const [item, quantity] of Object.entries(before.inventory)) {
    if (item.endsWith('_log')) logs += quantity
    if (item.endsWith('_planks')) planks += quantity
  }
  const kind = actionKind(candidate.id)
  return [
    ...actionKinds.map(category => Number(kind === category)),
    Number(decision.phase === 'help'), Number(objective.item === 'sweet_berries'),
    Number(objective.item === 'wooden_axe' || objective.item === 'wooden_pickaxe'), Number(objective.item.endsWith('_log')),
    scaled(held, objective.quantity), Number(before.stocked !== null), scaled(before.stocked ?? 0, objective.quantity),
    scaled(before.health, 20), scaled(before.hunger, 20),
    scaled(logs, 8), scaled(planks, 16), scaled(before.inventory.stick ?? 0, 8), Number(Boolean(before.inventory.crafting_table)),
    Number(decision.tableVisible), Number(decision.chestVisible), scaled(decision.nearbyHostiles, 6),
    Number(Boolean(recovery)), Number(recovery?.returned === true),
    Number(recovery?.craftingTable === 'missing'), Number(recovery?.supplyChest === 'missing'), Number(recovery?.berrySource === 'missing'),
    Number(candidate.produces === objective.item), Number(candidate.withinReach !== undefined), Number(candidate.withinReach === true),
    Number(candidate.usesCraftingTable === true), Number(candidate.distance !== undefined), scaled(candidate.distance ?? 0, 24),
    Number(candidate.triedRecently), Number(candidate.failedRecently),
  ]
}
