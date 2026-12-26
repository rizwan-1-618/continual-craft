import { fields } from '../../src/production.ts'
import { seededRandom } from '../../src/recovery-network.ts'
import type { Lesson, Split } from '../curriculum.ts'
import { shuffle, type Point, type WorkshopCase } from '../workshop.ts'

export const familiar = [
  'bread', 'hay_block', 'carrot', 'potato', 'paper', 'book', 'sugar', 'pumpkin_seeds',
  'red_dye', 'orange_dye', 'pink_dye', 'sandstone', 'sandstone_slab', 'furnace', 'lever', 'bricks',
]
export const transfer = [
  'bookshelf', 'magenta_dye', 'purple_dye', 'chiseled_sandstone', 'cut_sandstone',
  'cobblestone_wall', 'cobblestone_stairs', 'brick_slab', 'clay',
]

// Two frozen transfer fixtures lose a shelf and would need a 21st
// leather. Preserve them in the original denominator and audit separately.
export const shortSupply = new Set([72650, 72671])
export function repairedCases(): Lesson[] {
  return productionCases('test', true).filter(r => shortSupply.has(r.spec.seed)).map(r => ({
    ...r, spec: { ...r.spec, limit: 180, inventory: { ...r.spec.inventory, leather: 21 } },
  }))
}

export function productionCases(split: Split, heldOut = false): Lesson[] {
  if (heldOut && split !== 'test') throw new Error('Reserved production goals')
  const { start, woods, n } = {
    train: { start: 51000, woods: ['oak', 'spruce'], n: 3 },
    validation: { start: 61000, woods: ['acacia'], n: 1 },
    test: { start: 71000, woods: ['jungle', 'cherry', 'birch'], n: 3 },
  }[split]
  const rows: Lesson[] = []
  for (const item of heldOut ? transfer : familiar) {
    const idx = [...familiar, ...transfer].indexOf(item)
    for (const [j, condition] of ['fresh', 'setup', 'partial', 'supplied', 'added', 'removed', 'retry', 'combined'].entries()) {
      for (let k = 0; k < n; k++) {
        const seed = start + idx * 100 + j * 10 + k
        const random = seededRandom(seed)
        const point = (): Point => [Math.floor(random() * 32) - 16, Math.floor(random() * 32) - 16]
        const wood = woods[(j + k) % woods.length]
        const quantity = (split === 'test' ? 4 : 2) + (j + k) % 3
        const spec: WorkshopCase = {
          seed, building: true, wood, order: { item, quantity }, chest: point(), table: point(),
          logs: Array.from({ length: 24 }, point), bushes: Array.from({ length: 4 }, point),
          resources: Object.fromEntries([...fields.values()].map(k => [k, 72])),
          inventory: { leather: 20, brick: 32, clay_ball: 32, cobblestone: 56 }, limit: 150,
        }
        if (condition === 'setup') spec.table = spec.chest = null
        if (condition === 'partial') spec.initialStock = quantity - 1
        if (condition === 'supplied') {
          spec.inventory = { ...spec.inventory, [wood + '_planks']: 10, wheat: 5, sugar_cane: 4, sand: 7, [item]: 1 }
          spec.drop = item
        }
        if (['added', 'removed', 'combined'].includes(condition)) {
          spec.help = { item: wood + '_log', quantity: 1 }
          spec.shift = condition === 'added' ? 1 : -1
          if (condition === 'combined') {
            spec.removeTable = true
            spec.failAfterDeposits = 1
          }
        }
        if (condition === 'retry' || condition === 'combined') {
          spec.craftFailures = 1 + k % 2
          spec.depositFailures = 1 + (j + k) % 2
        }
        rows.push({ task: item, condition, spec })
      }
    }
  }
  return shuffle(rows, start + 317)
}
