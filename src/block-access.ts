import type { Bot } from 'mineflayer'
import pathfinding, { type Move } from 'mineflayer-pathfinder'
import type { Vec3 } from 'vec3'

// Use the same eye point, distance and ray as the Survival skill. Seeing
// part of a block from the middle of the destination cell is insufficient
// if the player's actual eyes cannot see its center from where they stop.
export function canInteract(bot: Bot, target: Vec3, feet = bot.entity.position) {
  const eyes = feet.offset(0, bot.entity.eyeHeight, 0)
  const ray = target.offset(0.5, 0.5, 0.5).minus(eyes)
  const reach = ray.norm()
  return reach > 0 && reach <= 4.5 &&
    (bot.world.raycast(eyes, ray.normalize(), reach)?.position.equals(target) ?? false)
}

export class InteractionGoal extends pathfinding.goals.Goal {
  readonly bot: Bot
  readonly target: Vec3

  readonly excluded: readonly Vec3[]

  constructor(bot: Bot, target: Vec3, excluded: readonly Vec3[] = []) {
    super()
    this.bot = bot
    this.target = target.clone()
    this.excluded = excluded
  }

  heuristic(node: Move) {
    const eyeY = node.y + this.bot.entity.eyeHeight
    return Math.max(0, Math.hypot(node.x - this.target.x, eyeY - this.target.y - 0.5, node.z - this.target.z) - 4.5)
  }

  isEnd(node: Pick<Move, 'x' | 'y' | 'z'>) {
    if (this.excluded.some(p => p.x === node.x && p.y === node.y && p.z === node.z)) return false
    const feet = this.bot.entity.position
    const here = node.x === Math.floor(feet.x) && node.y === Math.floor(feet.y) && node.z === Math.floor(feet.z)
    const from = here ? feet : feet.offset(node.x + 0.5 - feet.x, node.y - feet.y, node.z + 0.5 - feet.z)
    return canInteract(this.bot, this.target, from)
  }
}

// A failed interaction may come from a valid-looking approach. Re-plan
// from another cell, and verify the ray again using the actual arrival pose.
export function createVerifiedAccess(bot: Bot, move: (goal: InteractionGoal, signal: AbortSignal) => Promise<void>) {
  let lastTarget = ''
  let excluded: Vec3[] = []
  return async function interact<T>(position: Vec3, signal: AbortSignal, action: () => Promise<T>) {
    signal.throwIfAborted()
    const target = bot.game.dimension + ':' + position.toString()
    if (target !== lastTarget) excluded = []
    lastTarget = target
    const goal = new InteractionGoal(bot, position, excluded)
    const arrived = () => goal.isEnd(bot.entity.position.floored())
    try {
      if (!arrived()) await move(goal, signal)
      signal.throwIfAborted()
      if (!arrived()) throw new Error('Could not reach the block from a verified position')
      const result = await action()
      excluded = []
      return result
    } catch (error) {
      if (!signal.aborted) excluded = [...excluded.slice(-1), bot.entity.position.floored()]
      throw error
    }
  }
}
