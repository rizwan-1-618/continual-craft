type Choice = { id: string; description: string; produces?: string }
type Outcome = { action: string; result: string }

export function chooseRuleAction<T extends Choice>(
  choices: T[], recent: Outcome[], goal: {
    item: string; project: boolean; inventory: Record<string, number>; craftingTable?: string;
  },
): T | undefined {
  const failures = new Set(recent.filter(({ result }) => result.startsWith('Failed')).map(({ action }) => action))
  const id = (name: string) => choices.find(choice => choice.id === name && !failures.has(choice.description))
  const producing = (matches: (choice: T) => boolean) => choices.find(choice =>
    matches(choice) && choice.produces && !failures.has(choice.description),
  )

  if (goal.project) {
    const chest = id('inspect_supply_chest') ?? id(`store_${goal.item}`)
    if (chest) return chest
  }

  const direct = producing(choice => choice.produces === goal.item && choice.id.startsWith('pickup_')) ??
    producing(choice => choice.produces === goal.item)
  if (direct) return direct

  if (goal.item === 'wooden_pickaxe' || goal.item === 'wooden_axe') {
    const planks = producing(choice => choice.id.startsWith('craft_') && Boolean(choice.produces?.endsWith('_planks')))
    const sticks = (goal.inventory.stick ?? 0) < 2 ? id('craft_stick') : undefined
    const table = id('place_crafting_table') ?? (!goal.craftingTable && !goal.inventory.crafting_table
      ? id('craft_crafting_table') : undefined)
    const supplies = table ?? (goal.craftingTable ? sticks : undefined) ?? planks ??
      producing(choice => Boolean(choice.produces?.endsWith('_log')))
    if (supplies) return supplies
  }

  const directions = choices.filter(choice => choice.id.startsWith('explore_'))
  const visited = recent.map(({ action }) => action)
  return directions.find(choice => !visited.includes(choice.description)) ??
    directions.reduce<T | undefined>((oldest, choice) =>
      !oldest || visited.lastIndexOf(choice.description) < visited.lastIndexOf(oldest.description) ? choice : oldest,
    undefined)
}
