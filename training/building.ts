import { productionGoals, productionItems, productionRecipes } from '../src/production.ts'
import { seededRandom } from '../src/recovery-network.ts'
import { basicRecipes, buildingRecipes, productItem, products, woodOf } from '../src/recipes.ts'
import type { DecisionContext, TrainingTransition } from '../src/training-data.ts'
import type { Lesson, Split } from './curriculum.ts'
import { runWorkshop, shuffle, type Point, type WorkshopCase } from './workshop.ts'

export const blocks = {
  sticks: ['ladder', 'fence'],
  slabs: ['slab', 'composter'],
  transfer: ['barrel', 'fence_gate', 'door', 'trapdoor', 'boat'],
} as const
export type Block = keyof typeof blocks

const conditions = ['fresh', 'setup', 'supplied', 'added', 'removed', 'moved', 'retry', 'combined']
export function buildingCases(split: Split, block: Block): Lesson[] {
  if (split !== 'test' && block === 'transfer') throw new Error('Transfer orders are reserved for testing')
  const { start, woods, repeats } = {
    train: { start: 31000, woods: ['oak', 'spruce'], repeats: 6 },
    validation: { start: 33000, woods: ['acacia'], repeats: 2 },
    test: { start: 35000, woods: ['birch', 'jungle', 'cherry', 'pale_oak'], repeats: 4 },
  }[split]
  const rows: Lesson[] = []
  for (const task of blocks[block]) {
    for (const [k, condition] of conditions.entries()) {
      for (let i = 0; i < repeats; i++) {
        const seed = start + products.indexOf(task) * 100 + k * 10 + i
        const random = seededRandom(seed ^ 0x1edaca)
        const point = (): Point => [Math.floor(random() * 27) - 13, Math.floor(random() * 27) - 13]
        const wood = woods[i % woods.length]
        const item = productItem(task, wood)
        const quantity = (split === 'test' ? 4 : 3) + (i + k) % 3
        const spec: WorkshopCase = {
          seed, building: true, wood, order: { item, quantity }, inventory: {}, chest: point(), table: point(),
          logs: Array.from({ length: 36 }, point), bushes: Array.from({ length: 3 }, point), limit: 80,
        }
        if (condition === 'setup') spec.table = spec.chest = null
        if (condition === 'supplied') spec.inventory = { [item]: quantity - 1, [wood + '_planks']: 9, stick: 4 }
        if (condition === 'added' || condition === 'removed' || condition === 'moved' || condition === 'combined') {
          spec.help = { item: wood + '_log', quantity: 1 }
          spec.shift = condition === 'added' ? 2 : condition === 'removed' ? -1 : 0
          if (condition === 'moved') spec.movedTable = point()
          if (condition === 'combined') {
            spec.removeTable = true
            spec.shift = i % 2 ? -1 : 1
            spec.failAfterDeposits = 1
          }
        }
        if (condition === 'retry' || condition === 'combined') {
          spec.depositFailures = 1 + i % 2
          spec.craftFailures = 1 + (i + 1) % 2
        }
        rows.push({ task, condition, spec })
      }
    }
  }
  return shuffle(rows, start + 137)
}

// Independent demonstrator. It works backward one recipe at a time and
// sees only the same action menu and inventory as the learned policy.
export function buildingTeacher(context: DecisionContext) {
  const { candidates, before, objective, phase } = context
  const inventory = before.inventory
  const has = (id: string) => candidates.some(c => c.id === id)
  const store = 'store_' + objective.item
  if (phase === 'project') {
    if (has('inspect_supply_chest')) return 'inspect_supply_chest'
    if (has(store)) return store
    if (!context.chestVisible && has('place_chest')) return 'place_chest'
  }
  const goal = phase === 'project' && !context.chestVisible ? 'chest' : objective.item
  const wood = woodOf(objective.item) ?? candidates.map(c => woodOf(c.produces ?? '')).find(Boolean)
    ?? Object.keys(inventory).map(woodOf).find(Boolean)
    // An established worksite may have crops but no trees. Using oak
    // constructs a recipe list, never an inventory entry or an action.
    ?? (productionGoals.has(goal) ? 'oak' : undefined)
  if (!wood) return undefined
  const book = [...basicRecipes(wood), ...buildingRecipes(wood)]
  if (productionItems.has(goal)) book.push(...productionRecipes(wood))
  function produce(name: string): string | undefined {
    const direct = candidates.filter(c => c.produces === name)
      .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))[0]
    if (direct) return direct.id
    const recipe = book.find(r => r.product === name)
    if (recipe?.table && !context.tableVisible) {
      return has('place_crafting_table') ? 'place_crafting_table' : produce('crafting_table')
    }
    if (recipe) {
      for (const [key, count] of Object.entries(recipe.inputs)) {
        if ((inventory[key] ?? 0) < count) return produce(key)
      }
    }
    return undefined
  }
  return produce(goal)
}

// Hold observations, selections and outcomes fixed during adaptation.
// The independent learner never changes the demonstration stream.
export function demonstrations(lessons: Lesson[]) {
  return lessons.map(({ spec }) => {
    const rows: TrainingTransition[] = []
    const result = runWorkshop(spec, buildingTeacher, row => rows.push(row))
    if (!result.success) throw new Error('Demonstrator failed on ' + spec.seed)
    return rows
  })
}

export function negativeControls(): Lesson[] {
  const examples = buildingCases('test', 'transfer').filter(x => x.condition === 'added')
  return examples.flatMap(({ task, spec }) => [
    { task, condition: 'blocked', spec: { ...spec, seed: spec.seed + 2000, depositFailures: 100 } },
    { task, condition: 'lostReceipt', spec: { ...spec, seed: spec.seed + 4000, loseHandoff: true } },
  ])
}
