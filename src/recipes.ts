import { productionItems, productionRecipes } from './production.ts'
import type { DecisionContext, TrainingCandidate } from './training-data.ts'

export type Recipe = { product: string; count: number; table: boolean; inputs: Record<string, number> }

export function basicRecipes(wood: string): Recipe[] {
  const log = wood + '_log', planks = wood + '_planks'
  return [
    { product: planks, count: 4, table: false, inputs: { [log]: 1 } },
    { product: 'stick', count: 4, table: false, inputs: { [planks]: 2 } },
    { product: 'crafting_table', count: 1, table: false, inputs: { [planks]: 4 } },
    ...['wooden_axe', 'wooden_pickaxe'].map(product => ({
      product, count: 1, table: true, inputs: { [planks]: 3, stick: 2 },
    })),
    { product: 'chest', count: 1, table: true, inputs: { [planks]: 8 } },
    { product: 'bread', count: 1, table: true, inputs: { wheat: 3 } },
  ]
}

export const products = ['slab', 'fence', 'ladder', 'composter', 'fence_gate', 'barrel', 'door', 'trapdoor', 'boat'] as const
export type Product = typeof products[number]
export function isProduct(value: string): value is Product {
  return products.some(product => product === value)
}

export function productItem(product: Product, wood: string) {
  return ['ladder', 'composter', 'barrel'].includes(product) ? product : wood + '_' + product
}

const books = new Map<string, Recipe[]>()
// Counts are per recipe, checked against the installed 1.21.11 registry in
// tests. Live crafting always requires a recipe offered by Mineflayer.
export function buildingRecipes(wood: string): readonly Recipe[] {
  const existing = books.get(wood)
  if (existing) return existing
  const plank = wood + '_planks', slab = wood + '_slab'
  function recipe(kind: Product, count: number, inputs: Record<string, number>): Recipe {
    return { product: productItem(kind, wood), count, table: true, inputs }
  }
  const book = [
    recipe('slab', 6, { [plank]: 3 }),
    recipe('fence', 3, { [plank]: 4, stick: 2 }),
    recipe('ladder', 3, { stick: 7 }),
    recipe('composter', 1, { [slab]: 7 }),
    recipe('fence_gate', 1, { [plank]: 2, stick: 4 }),
    recipe('barrel', 1, { [plank]: 6, [slab]: 2 }),
    recipe('door', 3, { [plank]: 6 }),
    recipe('trapdoor', 2, { [plank]: 6 }),
    recipe('boat', 1, { [plank]: 5 }),
  ]
  books.set(wood, book)
  return book
}

export function woodOf(name: string) {
  return /^(oak|spruce|birch|jungle|acacia|dark_oak|pale_oak|cherry|mangrove)_(?:log|planks|slab|fence|fence_gate|door|trapdoor|boat)$/
    .exec(name)?.[1]
}

export const recipeFeatureNames = [
  'missing_ingredient', 'material_shortfall', 'prerequisite_depth', 'useful_batch_complete',
  'off_plan_craft', 'off_plan_source', 'needs_station_action', 'ready_to_store',
]

// Walk the bill of materials once per decision. Account for each carried
// unit and every recipe's batch size. Several branches can spend the same
// planks. Leftovers from the first branch remain available to the next.
export function recipePlan(c: DecisionContext) {
  const { inventory, stocked } = c.before
  const project = c.phase === 'project'
  const setup = project && !c.chestVisible && stocked === null
  const goal = setup ? 'chest' : c.objective.item
  const quantity = setup ? 1 : Math.max(0, c.objective.quantity - (project ? stocked ?? 0 : 0))
  const material = (wood: string) => (inventory[wood + '_planks'] ?? 0) + 4 * (inventory[wood + '_log'] ?? 0)
  const wood = woodOf(goal) ?? [...Object.keys(inventory), ...c.candidates.map(x => x.produces ?? '')]
    .map(woodOf).filter((x): x is string => !!x)
    .sort((a, b) => material(b) - material(a) || a.localeCompare(b))[0] ?? 'oak'
  const book = [...basicRecipes(wood), ...buildingRecipes(wood)]
  if (productionItems.has(goal)) book.push(...productionRecipes(wood))
  const demand = new Map<string, number>()
  const needed = new Map<string, { missing: number; depth: number; batch: number }>()
  let needsTable = false
  function requireItem(name: string, count: number, depth: number) {
    const total = (demand.get(name) ?? 0) + count
    demand.set(name, total)
    const missing = total - (inventory[name] ?? 0)
    if (missing <= 0) return
    const recipe = book.find(r => r.product === name)
    const batch = recipe?.count ?? 1
    const prior = needed.get(name)
    needed.set(name, { missing, depth: Math.min(depth, prior?.depth ?? depth), batch })
    if (!recipe) return
    const times = Math.ceil(missing / batch) - Math.ceil((prior?.missing ?? 0) / batch)
    if (!times) return
    if (recipe.table && !c.tableVisible && !needsTable) {
      needsTable = true
      requireItem('crafting_table', 1, depth + 1)
    }
    for (const [input, units] of Object.entries(recipe.inputs)) requireItem(input, units * times, depth + 1)
  }
  requireItem(goal, quantity, 0)
  return { goal, setup, needsTable, needed, demand, book }
}

export function recipeFeatures(c: DecisionContext, choice: TrainingCandidate, plan: ReturnType<typeof recipePlan>) {
  const { id, produces } = choice
  const need = produces ? plan.needed.get(produces) : undefined
  const station = (plan.setup && id === 'place_chest') ||
    (plan.needsTable && (id === 'place_crafting_table' || id === 'return_to_table'))
  return [
    Number(!!need?.depth),
    need ? Math.min(1, need.missing / (need.batch * 3)) : 0,
    need ? need.depth / 4 : 0,
    Number(!!need && need.batch >= need.missing),
    Number(!need && id.startsWith('craft_')),
    Number(!!produces && !need && !id.startsWith('craft_')),
    Number(station),
    Number(id === 'store_' + c.objective.item && c.phase === 'project' &&
      c.before.stocked !== null && c.before.stocked < c.objective.quantity && (c.before.inventory[c.objective.item] ?? 0) > 0),
  ]
}

// Optional controller ablation. Protect required units while allowing
// unrelated crafts that can be paid for entirely out of spare materials.
export function protectMaterials(c: DecisionContext, choices: TrainingCandidate[]) {
  if (c.objective.item === 'free_play') return choices
  const { book, needed, demand } = recipePlan(c)
  return choices.filter(x => {
    if (!x.produces || !x.id.startsWith('craft_') || needed.has(x.produces)) return true
    const recipe = book.find(r => r.product === x.produces)
    return !recipe || Object.entries(recipe.inputs).every(([item, units]) =>
      !demand.has(item) || (c.before.inventory[item] ?? 0) - units >= demand.get(item)!)
  })
}
