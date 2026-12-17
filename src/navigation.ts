import { setTimeout as delay } from 'node:timers/promises'
import type { Bot } from 'mineflayer'
import pathfinding, { type Move, type PartiallyComputedPath } from 'mineflayer-pathfinder'

type Position = Bot['entity']['position']
type Goal = Parameters<Bot['pathfinder']['goto']>[0]
type Destination = { goal: Goal; target?: Position }
type Cell = { x: number; y: number; z: number }
type Waypoint = { node: Cell; position: Position }
type Block = NonNullable<ReturnType<Bot['blockAt']>>

const escapeOffsets = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

class PlayerGoal extends pathfinding.goals.Goal {
  constructor(target: Position, range: number, visibleFrom: (position: Position) => boolean) {
    super()
    this.target = target
    this.range = range
    this.visibleFrom = visibleFrom
  }

  readonly target: Position
  readonly range: number
  readonly visibleFrom: (position: Position) => boolean

  heuristic(node: Move) {
    return Math.max(0, this.distance(node) - this.range)
  }

  isEnd(node: Move) {
    if (this.distance(node) > this.range) return false
    return this.visibleFrom(this.target.offset(node.x + 0.5 - this.target.x, node.y - this.target.y, node.z + 0.5 - this.target.z))
  }

  private distance(node: Move) {
    return Math.hypot(node.x + 0.5 - this.target.x, node.y - this.target.y, node.z + 0.5 - this.target.z)
  }
}

// The dropped entity can be above the ground (and may still be falling).
// Reach its pickup volume without treating a different floor as arrival.
export class PickupGoal extends pathfinding.goals.Goal {
  readonly target: Position
  readonly radius: number

  constructor(target: Position, precise = false) {
    super()
    this.target = target.clone()
    this.radius = precise ? 0.8 : 1.15
  }

  heuristic(node: Move) {
    return Math.max(0, Math.hypot(node.x + 0.5 - this.target.x, node.z + 0.5 - this.target.z) - this.radius)
  }

  isEnd(node: Cell) {
    const dy = this.target.y - node.y
    return dy >= -0.45 && dy <= 1.95 &&
      Math.hypot(node.x + 0.5 - this.target.x, node.z + 0.5 - this.target.z) <= this.radius
  }
}

const cell = ({ x, y, z }: Cell) => `${x},${y},${z}`
const isSolid = (block: Block | null) => Boolean(block?.shapes.length && block.boundingBox === 'block')

export function createNavigation(bot: Bot) {
  let active: AbortController | undefined
  let movements: InstanceType<typeof pathfinding.Movements>
  const avoided = new Map<string, { expires: number; attempts: number }>()

  function configure() {
    movements = new pathfinding.Movements(bot)
    movements.canDig = false
    movements.allow1by1towers = false
    movements.scafoldingBlocks = []
    movements.allowParkour = false
    // The route search measures down to the support block, one below the feet.
    movements.maxDropDown = 4
    movements.infiniteLiquidDropdownDistance = false
    movements.liquidCost = 4
    for (const name of ['cactus', 'sweet_berry_bush', 'powder_snow', 'magma_block']) {
      const block = bot.registry.blocksByName[name]
      if (block) movements.blocksToAvoid.add(block.id)
    }

    const neighbors = movements.getNeighbors.bind(movements)
    movements.getNeighbors = node => {
      const now = performance.now()
      return neighbors(node).filter(next => {
        const failure = avoided.get(cell(next))
        if (!failure || failure.expires <= now) return true
        if (failure.attempts > 1) return false
        next.cost += 35
        return true
      })
    }
    bot.pathfinder.setMovements(movements)
  }

  function stop() {
    active?.abort()
    bot.clearControlStates()
  }

  function waypoint(node: Move): Waypoint {
    const feet = bot.entity.position.floored()
    const center = feet.offset(node.x - feet.x + 0.5, node.y - feet.y, node.z - feet.z + 0.5)
    const currentBlock = bot.blockAt(center, false)
    if (movements.liquids.has(currentBlock?.type ?? -1)) return { node, position: center }

    const floor = currentBlock?.shapes.length ? currentBlock : bot.blockAt(center.offset(0, -1, 0), false)
    if (!floor?.shapes.length) return { node, position: center }
    const top = Math.max(...floor.shapes.map(shape => shape[4]))
    return { node, position: center.offset(0, floor.position.y + top - node.y, 0) }
  }

  async function plan(goal: Goal, signal: AbortSignal) {
    // Use pathfinder's search. Its stock movement controller recenters the
    // player by writing position and velocity, so we execute the route ourselves.
    const search: Iterable<{ result: PartiallyComputedPath }> = bot.pathfinder.getPathFromTo(movements, bot.entity.position.clone(), goal, {
      optimizePath: false,
      tickTimeout: 12,
      timeout: 900,
      searchRadius: 32,
    })
    for (const { result } of search) {
      signal.throwIfAborted()
      if (result.status !== 'partial') return result.path.map(waypoint)
      await delay(20, undefined, { signal })
    }
    return []
  }

  function hasRoomAhead(position: Position) {
    const feet = position.floored()
    return escapeOffsets.every(([x, z]) => !isSolid(bot.blockAt(feet.offset(x, 0, z), false)))
  }

  function walk(
    path: Waypoint[],
    arrived: () => boolean,
    targetMoved: () => boolean,
    signal: AbortSignal,
  ): Promise<Cell | undefined> {
    return new Promise((resolve, reject) => {
      let index = 0
      const startHeight = bot.entity.position.y
      let best = Infinity
      let lastProgress = performance.now()
      let corrections = 0

      function finish(blocked?: Cell) {
        cleanup()
        resolve(blocked)
      }

      function cleanup() {
        bot.removeListener('physicsTick', tick)
        bot.removeListener('blockUpdate', blockChanged)
        bot.removeListener('forcedMove', corrected)
        signal.removeEventListener('abort', cancel)
        bot.clearControlStates()
      }

      function cancel() {
        cleanup()
        reject(signal.reason)
      }

      function blockChanged(oldBlock: ReturnType<Bot['blockAt']>, newBlock: ReturnType<Bot['blockAt']>) {
        if (!oldBlock || !newBlock || oldBlock.type === newBlock.type) return
        if (!oldBlock.shapes.length && !newBlock.shapes.length) return
        const { x, y, z } = newBlock.position
        if (!path.slice(index, index + 5).some(({ node }) =>
          node.x === x && node.z === z && y >= node.y - 1 && y <= node.y + 1)) return
        console.log(`Terrain changed near ${cell(newBlock.position)}. Replanning the route.`)
        finish()
      }

      function corrected() {
        if (++corrections < 2) return
        finish(path[index]?.node)
      }

      function tick() {
        if (arrived() || targetMoved()) return finish()
        const p = bot.entity.position
        const swimming = bot.entity.isInWater
        const climbing = movements.climbables.has(bot.blockAt(p, false)?.type ?? -1)
        let step = path[index]
        while (step && Math.hypot(step.position.x - p.x, step.position.z - p.z) <= 0.38 &&
               Math.abs(step.position.y - p.y) <= 0.42 && (
                 step.position.y - (path[index - 1]?.position.y ?? startHeight) <= 0.55 ||
                 bot.entity.onGround || swimming || climbing
               )) {
          index++
          best = Infinity
          corrections = 0
          step = path[index]
        }
        if (!step) return finish()

        const { x, y, z } = step.position.minus(p)
        const horizontal = Math.hypot(x, z)
        const distance = Math.hypot(horizontal, y)
        const now = performance.now()
        if (best - distance > 0.1) {
          best = distance
          lastProgress = now
        }
        const stalledFor = now - lastProgress
        if (stalledFor > 1_200) return finish(step.node)

        const stepUp = step.position.y - (path[index - 1]?.position.y ?? startHeight) > 0.55
        const rise = y > 0.55
        const stuckOnEdge = stalledFor > 300 && bot.entity.isCollidedHorizontally &&
          !bot.blockAt(p.floored().offset(0, 2, 0), false)?.shapes.length
        const jump = swimming || (climbing && rise) || (bot.entity.onGround && horizontal < 1.6 && (rise || stuckOnEdge))
        const heading = Math.atan2(-x, -z)
        const turn = Math.abs(Math.atan2(Math.sin(heading - bot.entity.yaw), Math.cos(heading - bot.entity.yaw)))
        if (horizontal > 0.15) void bot.look(heading, 0, true)
        const waitingForClearance = stepUp && y > 0.04 && horizontal < 0.94 && !swimming && !climbing
        bot.setControlState('forward', !waitingForClearance && horizontal > (y < -0.55 ? 0.08 : 0.27))
        bot.setControlState('jump', jump)
        const open = bot.entity.onGround && !swimming && !climbing && !rise && !jump && horizontal > 0.35 && turn < 0.85
        bot.setControlState('sprint', open && bot.food > 6 && hasRoomAhead(p) && hasRoomAhead(step.position))
      }

      if (signal.aborted) cancel()
      else {
        signal.addEventListener('abort', cancel, { once: true })
        bot.on('physicsTick', tick)
        bot.on('blockUpdate', blockChanged)
        bot.on('forcedMove', corrected)
      }
    })
  }

  function nearbyExit(blocked: Cell) {
    const feet = bot.entity.position.floored()
    const candidates = escapeOffsets.flatMap(([x, z]) => [0, -1, 1].flatMap(y => {
      const node = feet.offset(x, y, z)
      const floor = bot.blockAt(node.offset(0, -1, 0), false)
      const body = bot.blockAt(node, false)
      const head = bot.blockAt(node.offset(0, 1, 0), false)
      if (cell(node) === cell(blocked) || !floor || !isSolid(floor) || !body || !head) return []
      if (movements.blocksToAvoid.has(floor.type) || !movements.emptyBlocks.has(body.type) ||
          !movements.emptyBlocks.has(head.type) || movements.liquids.has(body.type)) return []
      const top = Math.max(...floor.shapes.map(shape => shape[4]))
      if (top > 1 || top < 0.5) return []
      return [{ node, position: node.offset(0.5, top - 1, 0.5) }]
    }))
    return candidates.sort((a, b) => {
      const distanceFromBlock = (node: Cell) => Math.hypot(node.x - blocked.x, node.y - blocked.y, node.z - blocked.z)
      return distanceFromBlock(b.node) - distanceFromBlock(a.node)
    })[0]
  }

  async function clearSoftBlock(signal: AbortSignal) {
    const feet = bot.entity.position.floored()
    const obstruction = [bot.blockAt(feet, false), bot.blockAt(feet.offset(0, 1, 0), false)]
      .find(block => block && isSolid(block) && /^(?:dirt|grass_block|.+_leaves)$/.test(block.name) && bot.canDigBlock(block))
    if (!obstruction) return false
    signal.throwIfAborted()
    const cancelDig = () => bot.stopDigging()
    signal.addEventListener('abort', cancelDig, { once: true })
    try {
      await bot.dig(obstruction)
      return bot.blockAt(obstruction.position)?.type !== obstruction.type
    } finally {
      signal.removeEventListener('abort', cancelDig)
    }
  }

  async function travel(destination: () => Destination | undefined, arrived: () => boolean, signal: AbortSignal) {
    signal.throwIfAborted()
    stop()
    const controller = new AbortController()
    active = controller
    avoided.clear()
    movements.maxDropDown = 4
    const timeout = AbortSignal.timeout(16_000)
    const travelSignal = AbortSignal.any([signal, controller.signal, timeout])
    try {
      let emptyPlans = 0
      let backedAway = false
      let triedClearing = false
      let triedDescent = false
      while (!arrived()) {
        travelSignal.throwIfAborted()
        const next = destination()
        if (!next) throw new Error('I lost sight of the player')
        const targetMoved = () => Boolean(next.target && (
          (destination()?.target?.distanceTo(next.target) ?? Infinity) >= 1.25
        ))
        const route = await plan(next.goal, travelSignal)
        if (arrived()) break
        if (targetMoved()) continue
        if (!route.length) {
          if (++emptyPlans >= 3) {
            if (!triedDescent && bot.health >= 12) {
              triedDescent = true
              movements.maxDropDown = 6
              console.log('Looking for a short descent because the safer routes are blocked.')
            } else {
              if (triedClearing) throw new Error('No walkable route found')
              triedClearing = true
              if (!await clearSoftBlock(travelSignal)) throw new Error('No walkable route found')
            }
            emptyPlans = 0
          }
          await delay(200, undefined, { signal: travelSignal })
          continue
        }
        emptyPlans = 0
        const blocked = await walk(route, arrived, targetMoved, travelSignal)
        if (blocked) {
          const key = cell(blocked)
          const attempts = (avoided.get(key)?.attempts ?? 0) + 1
          avoided.set(key, { attempts, expires: performance.now() + 5_000 })
          if (attempts === 1) console.log(`Movement stalled near ${key}. Replanning around it.`)
          if (attempts >= 2 && !backedAway) {
            backedAway = true
            const exit = nearbyExit(blocked)
            if (exit) {
              console.log(`Backing out toward ${cell(exit.node)} before finding another route.`)
              await walk([exit], arrived, targetMoved, travelSignal)
            } else if (!triedClearing) {
              triedClearing = true
              await clearSoftBlock(travelSignal)
            }
          }
        }
      }
    } catch (error) {
      if (timeout.aborted && !signal.aborted && !controller.signal.aborted) throw new Error('Navigation timed out')
      throw error
    } finally {
      if (active === controller) {
        active = undefined
        movements.maxDropDown = 4
        bot.clearControlStates()
      }
    }
  }

  function move(goal: Goal, signal: AbortSignal) {
    // These position goals read only the coordinates of the arrival cell.
    const destination: { isEnd(node: Cell): boolean } = goal
    return travel(
      () => ({ goal }),
      () => destination.isEnd(bot.entity.position.floored()) && (
        bot.entity.onGround || bot.entity.isInWater || movements.climbables.has(bot.blockAt(bot.entity.position, false)?.type ?? -1)
      ),
      signal,
    )
  }

  function approachDrop(target: () => Position | undefined, collected: () => boolean, precise: boolean, signal: AbortSignal) {
    return travel(() => {
      const position = target()
      return position && { goal: new PickupGoal(position, precise), target: position }
    }, () => {
      if (collected()) return true
      const position = target()
      return !position || new PickupGoal(position, precise).isEnd(bot.entity.position.floored())
    }, signal)
  }

  function approachPlayer(target: () => Position | undefined, range: number, signal: AbortSignal) {
    return travel(() => {
      const position = target()?.clone()
      return position ? { goal: new PlayerGoal(position, range - 0.2, from => visible(from, position)), target: position } : undefined
    }, () => canMeetPlayer(target(), range), signal)
  }

  function visible(from: Position, target: Position) {
    const eyes = from.offset(0, 1.55, 0)
    const ray = target.offset(0, 1.1, 0).minus(eyes)
    const distance = ray.norm()
    return distance < 0.01 || !bot.world.raycast(eyes, ray.normalize(), distance)
  }

  function canMeetPlayer(target: Position | undefined, range: number) {
    const from = bot.entity.position
    return Boolean(target && from.distanceTo(target) <= range && visible(from, target))
  }

  return { configure, move, approachDrop, approachPlayer, canMeetPlayer, stop }
}
