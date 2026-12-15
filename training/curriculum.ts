import type { DecisionContext } from '../src/training-data.ts'
import { seededRandom } from '../src/recovery-network.ts'
import { shuffle, type Point, type WorkshopCase } from './workshop.ts'

const familiar = ['sweet_berries', 'wooden_axe', 'wooden_pickaxe']
const newOrders = ['log', 'planks', 'stick', 'crafting_table', 'chest']
const tasks = [...familiar, ...newOrders]
const conditions = ['fresh', 'supplied', 'add', 'remove', 'worksite', 'retry', 'setup', 'pickup']
export type Split = 'train' | 'validation' | 'test'
export type Lesson = { task: string; condition: string; spec: WorkshopCase }

export function curriculum(split: Split): Lesson[] {
  const settings = {
    train: { start: 1000, repeats: 6, wood: ['oak', 'spruce'], sizes: [2, 3, 4] },
    validation: { start: 3000, repeats: 2, wood: ['acacia'], sizes: [4, 5] },
    test: { start: 5000, repeats: 8, wood: ['birch', 'jungle'], sizes: [5, 6, 7] },
  }[split]
  const lessons: Lesson[] = []
  const final = split === 'test'
  for (const task of final ? [...tasks, 'bread'] : tasks) {
    for (const condition of final ? [...conditions, 'sequence'] : conditions) {
      for (let i = 0; i < settings.repeats; i++) {
        const seed = settings.start + lessons.length
        const rand = seededRandom(Math.imul(seed, 2654435761))
        const wood = settings.wood[i % settings.wood.length]
        const log = wood + '_log', planks = wood + '_planks'
        const item = task === 'log' ? log : task === 'planks' ? planks : task
        const quantity = settings.sizes[(i + conditions.indexOf(condition) + 1) % settings.sizes.length]
        const points = (size: number): Point[] => Array.from({ length: size },
          () => [Math.floor(21 * rand()) - 10, Math.floor(21 * rand()) - 10])
        const inventory: Record<string, number> = {}
        if (task === 'bread') inventory.wheat = 3 * quantity
        const spec: WorkshopCase = {
          seed, wood, order: { item, quantity }, inventory, table: i % 2 ? null : [2, 2], chest: [-3, 1],
          logs: points(32), bushes: points(10), limit: 48,
        }
        if (condition === 'supplied') {
          spec.initialStock = i % 2
          inventory[item] = quantity - spec.initialStock
          inventory[planks] = Math.max(inventory[planks] ?? 0, 8)
          inventory.stick = Math.max(inventory.stick ?? 0, 4)
        }
        if (condition === 'add' || condition === 'remove' || condition === 'worksite') {
          const request = [log, 'sweet_berries', planks, 'stick'].filter(id => id !== item)
          spec.help = { item: request[i % request.length], quantity: i % 2 + 1 }
          spec.shift = condition === 'add' ? (final ? 2 : 1) : condition === 'remove' ? -1 : 0
          if (condition === 'worksite') {
            spec.table = [3, -1]
            spec.removeTable = true
            spec.movedBushes = points(8)
          }
        }
        if (condition === 'retry') {
          inventory[item] = quantity
          spec.failDeposit = true
        }
        if (condition === 'setup') spec.table = spec.chest = null
        if (condition === 'pickup') spec.drop = ['stick', log, planks, 'sweet_berries'].includes(item) ? item : log
        if (condition === 'sequence') {
          spec.next = { item: item === 'wooden_pickaxe' ? 'chest' : 'wooden_pickaxe', quantity: 2 }
          spec.help = { item: item === log ? planks : log, quantity: 1 }
          spec.shift = i % 2 ? 1 : -1
          spec.removeTable = true
          spec.limit = 72
        }
        // Larger held-out chest orders can cost six actions per unit,
        // plus construction, interruption and replacement of missing stock.
        if (final) spec.limit = spec.next ? 80 : 64
        if (task === 'bread') inventory.wheat += 3 * Math.max(0, -(spec.shift ?? 0))
        lessons.push({ task, condition, spec })
      }
    }
  }
  return shuffle(lessons, settings.start + 811)
}

// This is a demonstration policy, separate from scoring and the neural
// policy. It only reads the visible menu, inventory, worksite and order.
export function demonstrate(c: DecisionContext) {
  const { inventory, stocked } = c.before
  const project = c.phase === 'project'
  const choices = c.candidates.filter(x => !x.failedRecently)
  const find = (name: string) => choices.find(x => x.id === name)?.id
  const best = (prefix: string) => choices.filter(x => x.id.startsWith(prefix))
    .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))[0]?.id
  const explore = () => choices.find(x => x.id.startsWith('explore_') && !x.triedRecently)?.id ?? best('explore_')
  const inspect = find('inspect_supply_chest')
  if (inspect) return inspect
  const { item, quantity } = c.objective
  if (project && c.chestVisible && inventory[item]) {
    const deliver = find('store_' + item)
    if (deliver) return deliver
    if ((stocked ?? 0) + inventory[item] >= quantity) return explore()
  }
  const target = project && !c.chestVisible ? 'chest' : item
  if (project && !c.chestVisible && find('place_chest')) return 'place_chest'
  const direct = choices.filter(x => x.produces === target)
    .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))[0]
  if (direct) return direct.id
  const tableNeeded = ['wooden_axe', 'wooden_pickaxe', 'bread', 'chest'].includes(target)
  if (tableNeeded && !c.tableVisible) {
    const table = find('place_crafting_table') ?? find('craft_crafting_table')
    if (table) return table
  }
  if (c.tableVisible && target.startsWith('wooden_') && (inventory.stick ?? 0) < 2 && find('craft_stick')) {
    return 'craft_stick'
  }
  return choices.find(x => x.id.startsWith('craft_') && x.produces?.endsWith('_planks'))?.id ??
    choices.find(x => x.id.startsWith('pickup_') && x.produces?.endsWith('_log'))?.id ??
    best('gather_log_') ?? explore()
}

// Additional stress test. Each pair starts in exactly the same world. Only
// the first attempted deposit changes. Both halves retain the same seed.
export function stressCases(): Lesson[] {
  const orders = [...tasks, 'bread']
  return orders.flatMap((task, t) => Array.from({ length: 8 }, (_, i): Lesson => {
    const seed = 7000 + 8 * t + i
    const rand = seededRandom(Math.imul(seed, 2654435761))
    const wood = (i + t) % 2 ? 'mangrove' : 'cherry'
    const resolve = (name: string) => ['log', 'planks'].includes(name) ? wood + '_' + name : name
    const order = { item: resolve(task), quantity: 3 + Math.floor(rand() * 6) }
    const next = { item: resolve(orders[(t + i + 1) % orders.length]), quantity: 2 }
    const shift = i % 4 < 2 ? 1 : -1
    const inventory: Record<string, number> = {}
    if (task === 'bread') inventory.wheat = 3 * (order.quantity - Math.min(0, shift))
    if (next.item === 'bread') inventory.wheat = 3 * next.quantity
    const points = (n: number): Point[] => Array.from({ length: n },
      () => [Math.floor(25 * rand()) - 12, Math.floor(25 * rand()) - 12])
    return { task, condition: 'combined', spec: {
      seed, wood, order, next, inventory, shift, help: { item: task === 'log' ? 'stick' : wood + '_log', quantity: 1 },
      table: i % 2 ? null : points(1)[0], chest: i < 4 ? null : points(1)[0], removeTable: true,
      logs: points(36), bushes: points(10), limit: 100,
    } }
  }))
}
