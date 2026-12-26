import { setTimeout as delay } from 'node:timers/promises'
import type { Bot } from 'mineflayer'

type Recipe = ReturnType<Bot['recipesFor']>[number]
type Block = Parameters<Bot['openBlock']>[0]

// One ordinary, shaped recipe. Group slots by ingredient so alternating
// materials never have to be swapped on the cursor. Grid indices are 1..9.
export function gridGroups(recipe: Recipe) {
  if (!recipe.inShape?.length || recipe.inShape.length > 3 || recipe.ingredients?.length || recipe.outShape?.length) {
    throw new Error('Expected a shaped recipe without byproducts')
  }
  const groups = new Map<string, { id: number; metadata: number | null; slots: number[] }>()
  for (const [y, row] of recipe.inShape.entries()) {
    if (row.length > 3) throw new Error('Recipe exceeds table width')
    for (const [x, item] of row.entries()) {
      if (item.id === -1) continue
      if (item.count !== 1) throw new Error('Expected one item per cell')
      const key = item.id + '/' + item.metadata
      const group = groups.get(key) ?? { id: item.id, metadata: item.metadata, slots: [] }
      group.slots.push(1 + 3 * y + x)
      groups.set(key, group)
    }
  }
  if (!groups.size) throw new Error('Empty recipe')
  return [...groups.values()]
}

// Only use normal Survival inventory interactions. Do not predict or write
// the output slot. The caller also checks the inventory after closing.
export async function craftOnGrid(bot: Bot, table: Block, recipe: Recipe, signal: AbortSignal,
  options: { gridWaitMs?: number; confirmCells?: boolean; confirmedLate?: (slot: number) => void } = {}) {
  const groups = gridGroups(recipe)
  signal.throwIfAborted()
  const window = await bot.openBlock(table)
  const cursor = () => window.selectedItem
  const check = () => {
    signal.throwIfAborted()
    if (window !== bot.currentWindow) throw new Error('Crafting table closed unexpectedly')
  }
  const click = async (slot: number, button = 0) => {
    check()
    await bot.clickWindow(slot, button, 0)
    check()
  }
  try {
    // Let late initial slot updates arrive before the first pickup click.
    if (options.gridWaitMs) await delay(options.gridWaitMs, undefined, { signal })
    check()
    if (window.type !== 'minecraft:crafting' || window.inventoryStart !== 10 ||
        cursor() || window.slots.slice(0, 10).some(Boolean)) throw new Error('Expected an empty crafting table')
    for (const { id, metadata, slots } of groups) {
      let origin = -1
      for (const slot of slots) {
        if (!cursor()) {
          const source = window.findInventoryItem(id, metadata, false)
          if (!source) throw new Error('Missing ingredient for cell ' + slot)
          origin = source.slot
          await click(origin)
        }
        if (cursor()?.type !== id) throw new Error('Unexpected cursor item before cell ' + slot)
        await click(slot, 1)
        // A result-slot event may precede the corresponding input update.
        // Wait only for an absent cell. Never add a second ingredient.
        const late = options.confirmCells && !window.slots[slot]
        if (late) {
          for (let i = 0; i < 14 && !window.slots[slot]; i++) {
            await delay(25, undefined, { signal })
            check()
          }
        }
        if (window.slots[slot]?.type !== id || window.slots[slot]?.count !== 1) {
          throw new Error('Ingredient was not placed in cell ' + slot)
        }
        if (late) options.confirmedLate?.(slot)
      }
      if (cursor()) {
        if (window.slots[origin]) throw new Error('Ingredient source slot changed')
        await click(origin)
        if (cursor()) throw new Error('Could not return unused ingredients')
      }
    }
    for (let i = 0; !window.slots[0] && i < 12; i++) await delay(50, undefined, { signal })
    check()
    const result = window.slots[0]
    if (result?.type !== recipe.result.id || result.count !== recipe.result.count) {
      throw new Error('Table did not show the expected recipe output')
    }
    const destination = window.firstEmptySlotRange(window.inventoryStart, window.inventoryEnd)
    if (destination === null) throw new Error('No empty inventory slot for one batch')
    await click(0)
    if (cursor()?.type !== result.type || cursor()?.count !== result.count) {
      throw new Error('Recipe output changed during collection')
    }
    await click(destination)
    if (cursor()) throw new Error('Crafted batch still on cursor')
    await delay(100, undefined, { signal })
  } finally {
    if (window === bot.currentWindow) await bot.closeWindow(window)
  }
}

// An output click may succeed before the updated inventory arrives. Never
// click twice. Require both sides of the observed single-batch transaction.
export async function confirmLateCraft(before: Record<string, number>, inventory: () => Record<string, number>,
  product: string, quantity: number, inputs: Record<string, number>, signal: AbortSignal, polls = 12) {
  const required = Object.entries(inputs)
  if (!required.length || quantity <= 0 || required.some(([, n]) => n <= 0)) return false
  for (let attempt = 0; attempt <= polls; attempt++) {
    signal.throwIfAborted()
    const after = inventory()
    if ((after[product] ?? 0) - (before[product] ?? 0) === quantity &&
        required.every(([name, n]) => (before[name] ?? 0) - (after[name] ?? 0) === n)) return true
    if (attempt < polls) await delay(100, undefined, { signal })
  }
  return false
}
