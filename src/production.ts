import type { Recipe } from './recipes.ts'

// One deterministic route per product in the local simulator. The live
// executor will still demand an actual recipe from the installed registry.
export function productionRecipes(wood: string): Recipe[] {
  const r = (product: string, count: number, table: boolean, inputs: Record<string, number>) =>
    ({ product, count, table, inputs })
  return [
    r('paper', 3, true, { sugar_cane: 3 }),
    r('sugar', 1, false, { sugar_cane: 1 }),
    r('book', 1, false, { paper: 3, leather: 1 }),
    r('bookshelf', 1, true, { [wood + '_planks']: 6, book: 3 }),
    r('hay_block', 1, true, { wheat: 9 }),
    r('pumpkin_seeds', 4, false, { pumpkin: 1 }),
    r('red_dye', 1, false, { poppy: 1 }),
    r('yellow_dye', 1, false, { dandelion: 1 }),
    r('blue_dye', 1, false, { cornflower: 1 }),
    r('white_dye', 1, false, { lily_of_the_valley: 1 }),
    r('orange_dye', 2, false, { red_dye: 1, yellow_dye: 1 }),
    r('purple_dye', 2, false, { red_dye: 1, blue_dye: 1 }),
    r('pink_dye', 2, false, { red_dye: 1, white_dye: 1 }),
    r('magenta_dye', 2, false, { purple_dye: 1, pink_dye: 1 }),
    r('sandstone', 1, false, { sand: 4 }),
    r('sandstone_slab', 6, true, { sandstone: 3 }),
    r('cut_sandstone', 4, false, { sandstone: 4 }),
    r('chiseled_sandstone', 1, false, { sandstone_slab: 2 }),
    r('clay', 1, false, { clay_ball: 4 }),
    r('bricks', 1, false, { brick: 4 }),
    r('brick_slab', 6, true, { bricks: 3 }),
    r('furnace', 1, true, { cobblestone: 8 }),
    r('cobblestone_slab', 6, true, { cobblestone: 3 }),
    r('cobblestone_stairs', 4, true, { cobblestone: 6 }),
    r('cobblestone_wall', 6, true, { cobblestone: 6 }),
    r('lever', 1, false, { stick: 1, cobblestone: 1 }),
  ]
}

export const fields = new Map([
  ['sugar_cane', 'sugar_cane'], ['poppy', 'poppy'], ['dandelion', 'dandelion'], ['cornflower', 'cornflower'],
  ['lily_of_the_valley', 'lily_of_the_valley'], ['pumpkin', 'pumpkin'], ['sand', 'sand'],
  ['wheat', 'wheat'], ['carrots', 'carrot'], ['potatoes', 'potato'],
])
export const productionItems = new Set([...fields.values(), ...productionRecipes('oak').map(r => r.product)])

// Live projects can use carried sand but never excavate terrain for it.
// Leave base cane intact. Only take the top, so one action has one drop.
export function harvestable(name: string, age?: number, below?: string, above?: string) {
  if (!fields.has(name) || name === 'sand') return false
  if (name === 'sugar_cane') return below === name && !!above && above !== name
  return !['carrots', 'potatoes', 'wheat'].includes(name) || age === 7
}

export const productionGoals = new Set([...productionItems, 'bread'])
