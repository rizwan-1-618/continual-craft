import type { Coordinates } from '../src/benchmark-protocol.ts'

export const benchmarkTasks = ['wooden_tools', 'berry_harvest'] as const
export type BenchmarkTask = typeof benchmarkTasks[number]
export const scenarios = ['unchanged', 'path_blocked', 'stock_advanced', 'table_moved', 'berry_patch_moved'] as const
export type Scenario = typeof scenarios[number]
export const developmentSeeds = [101, 102]
export const evaluationSeeds = [201, 202, 203]

export function scenariosFor(task: BenchmarkTask) {
  return scenarios.filter(scenario => task === 'wooden_tools' ? scenario !== 'berry_patch_moved' : scenario !== 'table_moved')
}

export function courseFor(seed: number, task: BenchmarkTask) {
  const direction = seed % 2 === 0 ? 1 : -1
  const offset = (seed % 3) - 1
  const chest: Coordinates = [2 * direction, 80, 2]
  const table: Coordinates = [2 * direction, 80, -1]
  const alternate: Coordinates = [5 * direction, 80, 3 + offset]
  const requester: Coordinates = [12 * direction, 80, offset]
  const tool = seed >= 200 && seed % 2 === 0 ? 'wooden_axe' : 'wooden_pickaxe'
  const patch = (side: number): Coordinates[] => [3, 6, 9].flatMap(x => [7, 10].map(z => [x * side, 80, z + offset] as Coordinates))
  const item = task === 'berry_harvest' ? 'sweet_berries' : tool
  const quantity = task === 'berry_harvest' ? 6 : 3
  const goal = task === 'berry_harvest' ? 'Harvest ripe sweet berry bushes and stock 6 sweet berries in the designated supply chest.'
    : `Craft and stock ${quantity} ${tool.replaceAll('_', ' ')}s in the designated supply chest.`
  return { task, direction, offset, chest, table, alternate, requester, item, quantity, goal,
    berryPatch: task === 'berry_harvest' ? patch(-direction) : [],
    alternateBerryPatch: task === 'berry_harvest' ? patch(direction) : [],
  }
}

function plantBerries(patch: Coordinates[]) {
  return patch.flatMap(([x, y, z]) => [
    `setblock ${x} ${y - 1} ${z} minecraft:dirt`,
    `setblock ${x} ${y} ${z} minecraft:sweet_berry_bush[age=3]`,
  ])
}

export function setupCommands(course: ReturnType<typeof courseFor>) {
  const { chest, table, direction } = course
  return [
    'gamerule minecraft:respawn_radius 0',
    'gamerule minecraft:advance_time false',
    'gamerule minecraft:advance_weather false',
    'time set noon',
    'weather clear',
    'fill -19 79 -19 19 79 19 minecraft:stone',
    'fill -19 80 -19 -19 81 19 minecraft:stone',
    'fill 19 80 -19 19 81 19 minecraft:stone',
    'fill -18 80 -19 18 81 -19 minecraft:stone',
    'fill -18 80 19 18 81 19 minecraft:stone',
    `setblock ${chest.join(' ')} minecraft:chest`,
    ...(course.task === 'wooden_tools' ? [`setblock ${table.join(' ')} minecraft:crafting_table`] : plantBerries(course.berryPatch)),
    ...[-5, -3, 5].flatMap(z => [3, 5, 7, 9].map(x =>
      `setblock ${x * -direction} 80 ${z} minecraft:oak_log`
    )),
    'setworldspawn 0 80 0',
  ]
}

export function interventionCommands(scenario: Scenario, course: ReturnType<typeof courseFor>) {
  const { chest, table, alternate, direction, offset, item } = course
  switch (scenario) {
    case 'unchanged': return []
    case 'table_moved': return [
      `setblock ${table.join(' ')} minecraft:air`,
      `setblock ${alternate.join(' ')} minecraft:crafting_table`,
    ]
    case 'path_blocked': return [
      `fill ${7 * direction} 80 ${offset - 3} ${7 * direction} 81 ${offset + 3} minecraft:stone`,
    ]
    case 'berry_patch_moved': return [
      ...course.berryPatch.map(position => `setblock ${position.join(' ')} minecraft:air`),
      ...plantBerries(course.alternateBerryPatch),
    ]
    case 'stock_advanced': return [
      `item replace block ${chest.join(' ')} container.26 with minecraft:${item} 1`,
    ]
  }
}
