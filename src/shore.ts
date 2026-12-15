import { setTimeout as delay } from 'node:timers/promises'
import type { Bot } from 'mineflayer'
import { Vec3 } from 'vec3'

// The Java player is 0.6f wide. At a wall, a JS half-width of 0.3
// overlaps that collision box by ~1.2e-8 blocks. Use a slightly more
// conservative box on this client. No position, speed or jump changes.
export function configurePlayerCollision(bot: Pick<Bot, 'physics'>) {
  const width = bot.physics.playerHalfWidth
  if (!Number.isFinite(width)) throw new Error('Unsupported player collision box')
  bot.physics.playerHalfWidth = Math.max(width, Math.fround(0.6) / 2 + 1e-6)
}

const wet = new Set(['water', 'seagrass', 'tall_seagrass', 'kelp', 'kelp_plant', 'bubble_column'])
const hazard = new Set(['lava', 'fire', 'cactus', 'sweet_berry_bush', 'powder_snow', 'magma_block'])
type Point = { x: number; z: number }
type Surface = 'swim' | 'bank' | 'step' | 'ledge' | 'blocked'
const around = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const key = (p: Point) => p.x + ',' + p.z
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

// Search connected water rather than steering at the closest solid block,
// which might be a vertical cliff or a tree with no room to stand.
export function shoreRoute(origin: Point, surface: (p: Point) => Surface, avoid: Point[], radius = 64) {
  const queue: Point[] = [origin]
  const parent = new Map<string, Point | null>([[key(origin), null]])
  let target: Point | undefined
  let backup: Point | undefined
  let ledge: Point | undefined
  let frontier = origin
  for (let i = 0; i < queue.length && !target; i++) {
    const from = queue[i]
    if (distance(from, origin) > distance(frontier, origin)) frontier = from
    for (const [dx, dz] of around) {
      const point = { x: from.x + dx, z: from.z + dz }
      if (parent.has(key(point)) || distance(point, origin) > radius) continue
      const kind = surface(point)
      parent.set(key(point), from)
      if (kind === 'swim' && !avoid.some(p => distance(p, point) === 0)) queue.push(point)
      if (avoid.some(p => distance(p, point) < 3)) continue
      if (kind === 'bank') {
        target = point
        break
      }
      if (kind === 'step' && !backup) backup = point
      if (kind === 'ledge' && !ledge) ledge = point
    }
    if (backup && distance(from, origin) > distance(backup, origin) + 7) break
  }
  let p: Point | null = target ?? backup ?? ledge ?? frontier
  const path: Point[] = []
  while (p && p !== origin) {
    path.push(p)
    p = parent.get(key(p)) ?? null
  }
  return { path: path.reverse(), land: Boolean(target || backup || ledge), dig: Boolean(!target && !backup && ledge) }
}

export function createShoreRecovery(bot: Bot, log: (event: object) => void) {
  const block = (x: number, y: number, z: number) => bot.blockAt(new Vec3(x, y, z), false)
  const water = (x: number, y: number, z: number) => wet.has(block(x, y, z)?.name ?? '')
  const failed: Point[] = []
  let corrections = 0
  bot.on('forcedMove', () => { corrections++ })
  function inWater() {
    const { x, y, z } = bot.entity.position.floored()
    return bot.entity.isInWater || water(x, y, z) || (!bot.entity.onGround && water(x, y - 1, z))
  }
  const clear = (x: number, y: number, z: number) => {
    const b = block(x, y, z)
    return b && !b.shapes.length && !wet.has(b.name) && !hazard.has(b.name)
  }
  const solid = (x: number, y: number, z: number) => {
    const b = block(x, y, z)
    return b && b.boundingBox === 'block' && !hazard.has(b.name)
  }
  const natural = (name: string) => /^(?:grass_block|dirt|coarse_dirt|podzol|stone|andesite|granite|diorite|tuff|snow|snow_block|ice|packed_ice|gravel|sand|[a-z_]+_leaves)$/.test(name)
  function surface(y: number, { x, z }: Point): Surface {
    // The head can pass through the air immediately above water under a
    // low overhang. Exiting onto land needs much more headroom than swimming.
    if (water(x, y, z) && clear(x, y + 1, z)) return 'swim'
    for (const h of [y, y + 1]) {
      if (solid(x, h, z) && [1,2,3,4,5].every(d => clear(x, h + d, z))) {
        if (h === y) return 'bank'
        if (!natural(block(x, h, z)?.name ?? '')) return 'step'
      }
    }
    if (solid(x, y, z) && [1, 2, 3].every(h => clear(x, y + h, z) || natural(block(x, y + h, z)?.name ?? ''))) {
      return 'ledge'
    }
    return 'blocked'
  }
  async function clearHeadroom(x: number, y: number, z: number, signal: AbortSignal) {
    const b = block(x, y, z)
    if (!b || !natural(b.name) || !bot.canDigBlock(b)) return false
    bot.setControlState('forward', false)
    bot.setControlState('jump', true)
    log({ event: 'clear_bank', block: b.name, position: b.position })
    const stop = () => bot.stopDigging()
    signal.addEventListener('abort', stop, { once: true })
    try {
      await bot.dig(b)
      return block(x, y, z)?.type !== b.type
    } finally {
      signal.removeEventListener('abort', stop)
    }
  }
  async function swim(signal: AbortSignal) {
    signal.throwIfAborted()
    const startCorrections = corrections
    bot.clearControlStates()
    bot.setControlState('jump', true)
    try {
      const origin = bot.entity.position.floored()
      let y = origin.y
      if (!water(origin.x, y, origin.z) && water(origin.x, y - 1, origin.z)) y--
      while (y < origin.y + 24 && water(origin.x, y + 1, origin.z)) y++
      let route = shoreRoute(origin, p => surface(y, p), failed)
      if (!route.land && route.path.length < 5 && failed.length) {
        failed.length = 0
        route = shoreRoute(origin, p => surface(y, p), failed)
      }
      const { path, land, dig } = route
      const last = path.at(-1)
      if (!last) {
        failed.length = 0
        await delay(550, undefined, { signal })
        return
      }
      const cells = (x: number, z: number) => [0,1,2,3].map(h => block(x,y+h,z)?.name)
      log({ event: 'swim', surfaceY: y, origin, goal: last, land, dig, distance: path.length, blocks: cells(last.x,last.z),
        adjacent: around.map(([x,z])=>cells(origin.x+x,origin.z+z)) })
      let progress = performance.now()
      let best = Infinity
      let i = 0
      const began = performance.now()
      while (inWater() || !bot.entity.onGround) {
        signal.throwIfAborted()
        const pos = bot.entity.position
        if (performance.now() - began > 55_000) break
        while (i < path.length - 1 && Math.hypot(path[i].x + 0.5 - pos.x, path[i].z + 0.5 - pos.z) <= 0.27) {
          i++
          best = Infinity
        }
        const next = path[i]
        const dx = next.x + 0.5 - pos.x
        const dz = next.z + 0.5 - pos.z
        const remaining = Math.hypot(dx, dz)
        if (remaining < best - 0.08) { progress = performance.now(); best = remaining }
        const low = !clear(next.x, y + 2, next.z) && water(next.x, y, next.z)
        // Swimming into a low lip triggers a jump in the physics engine.
        // Remove only a reachable natural obstruction that blocks this step.
        if (low && remaining < 1.7 && performance.now() - progress > 450 &&
          await clearHeadroom(next.x, y + 2, next.z, signal)) {
          progress = performance.now()
          continue
        }
        if (land && i === path.length - 1 && remaining < 1.6 && performance.now() - progress > 1200) {
          const here = pos.floored()
          if (await clearHeadroom(here.x, y + 3, here.z, signal) ||
              await clearHeadroom(next.x, y + 3, next.z, signal) ||
              await clearHeadroom(next.x, y + 1, next.z, signal)) {
            progress = performance.now()
            continue
          }
        }
        if (performance.now() - progress > 3000) {
          log({ event: 'swim_stall', corrections: corrections - startCorrections, position: bot.entity.position.clone(), next,
            height: y, remaining, colliding: bot.entity.isCollidedHorizontally })
          failed.push(next)
          if (failed.length > 12) failed.shift()
          break
        }
        if (!land && (i >= 28 || (i === path.length - 1 && remaining < 0.55))) break
        if (dig && i === path.length - 1 && remaining < 1.9) {
          bot.setControlState('forward', false)
          if (await clearHeadroom(last.x, y + 1, last.z, signal) ||
              await clearHeadroom(last.x, y + 2, last.z, signal) ||
              await clearHeadroom(last.x, y + 3, last.z, signal)) {
            progress = performance.now()
            continue
          }
        }
        if (low && pos.y > y + 0.02) {
          bot.setControlState('forward', false)
          bot.setControlState('jump', false)
          await delay(120, undefined, { signal })
          continue
        }
        // Approach square to the bank. Sliding across a corner can
        // keep the collision box in the adjacent water cell.
        const approach = i > 0 ? path[i - 1] : origin
        const faceX = next.x !== approach.x
        const align = land && i === path.length - 1 && Math.abs(faceX ? dz : dx) > 0.18
        const yaw = align ? (faceX ? Math.atan2(0, -dz) : Math.atan2(-dx, 0)) : Math.atan2(-dx, -dz)
        void bot.look(yaw, 0, true)
        bot.setControlState('jump', inWater() && (!low || pos.y < y - 0.12))
        bot.setControlState('forward', remaining > 0.16)
        await delay(65, undefined, { signal })
      }
    } finally {
      bot.clearControlStates()
    }
    await delay(250, undefined, { signal })
    log({ event: inWater() || !bot.entity.onGround ? 'shore_retry' : 'on_land', position: bot.entity.position.floored(),
      grounded: bot.entity.onGround, support: bot.blockAt(bot.entity.position.offset(0, -0.1, 0), false)?.name, corrections: corrections - startCorrections })
  }
  return { inWater, swim }
}
