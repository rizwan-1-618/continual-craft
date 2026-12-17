import { seededRandom } from '../../src/recovery-network.ts'
import type { DecisionContext } from '../../src/training-data.ts'
import { buildingTeacher } from '../building.ts'
import type { Lesson, Split } from '../curriculum.ts'
import { shuffle, type Point } from '../workshop.ts'

const materials = { bread: 'wheat', hay_block: 'wheat', sugar: 'sugar_cane', book: 'sugar_cane',
  red_dye: 'poppy', orange_dye: 'dandelion', pink_dye: 'lily_of_the_valley', sandstone: 'sand',
  carrot: 'carrot', potato: 'potato', paper: 'sugar_cane', purple_dye: 'cornflower',
  magenta_dye: 'poppy', bookshelf: 'sugar_cane', chiseled_sandstone: 'sand', cut_sandstone: 'sand' }

export function searchCases(split: Split, transfer = false): Lesson[] {
  if (transfer && split !== 'test') throw new Error('Search goals reserved for testing')
  const { start, n, species } = {
    train: { start: 91000, n: 15, species: ['oak', 'spruce'] },
    validation: { start: 93000, n: 6, species: ['acacia'] },
    test: { start: 95000, n: 12, species: ['cherry', 'birch', 'jungle'] },
  }[split]
  const rows: Lesson[] = []
  for (const [i, [item, missing]] of Object.entries(materials).entries()) {
    if (transfer !== (i >= 10)) continue
    for (let k = 0; k < n; k++) {
      const seed = start + i * 100 + k
      const random = seededRandom(seed)
      const point = (): Point => [Math.floor(random() * 25) - 12, Math.floor(random() * 25) - 12]
      const wood = species[k % species.length]
      const quantity = (split === 'test' ? 4 : 3) + k % 2
      const resources = Object.fromEntries(Object.values(materials).map(raw => [raw, 64]))
      resources[missing] = k % 2
      const wait = 1 + (k % (split === 'test' ? 4 : 2))
      rows.push({ task: item, condition: 'search-' + wait, spec: {
        order: { item, quantity }, seed, wood, building: true, resources, limit: 150,
        inventory: { leather: 18, clay_ball: 14, brick: 16, cobblestone: 28, [wood + '_planks']: k % 4 + 1 },
        reveal: { item: missing, afterMoves: wait, count: 64 },
        logs: Array.from({ length: 22 }, point), bushes: Array.from({ length: 3 }, point),
        table: k % 3 ? point() : null, chest: point(), depositFailures: k % 3 === 1 ? 1 : 0,
        help: k % 4 === 2 ? { item: wood + '_log', quantity: 1 } : undefined,
      } })
    }
  }
  return shuffle(rows, start + 67)
}

// The teacher knows the recipe graph and visible menu. If no useful
// prerequisite can be produced, any search action is equally valid.
export function searchTeacher(c: DecisionContext) {
  return buildingTeacher(c) ?? c.candidates.find(a => a.id.startsWith('explore_'))?.id
}
