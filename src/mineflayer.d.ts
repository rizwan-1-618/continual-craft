// Runtime fields used by the Survival executor that are missing from the
// installed Mineflayer, Prismarine and pathfinder declarations.
import type { Item } from 'prismarine-item'
import type { Vec3 } from 'vec3'
import type { Block } from 'prismarine-block'

declare module 'prismarine-entity' {
  interface Entity {
    eyeHeight: number
    isInWater: boolean
    isCollidedHorizontally: boolean
  }
}

declare module 'mineflayer' {
  interface Bot { isAlive: boolean }
  interface PhysicsOptions { playerHalfWidth: number }
  interface Chest {
    deposit(type: number, metadata: number, count: number, nbt: Item['nbt']): Promise<void>
  }
  interface Dispenser {
    deposit(type: number, metadata: number, count: number, nbt: Item['nbt']): Promise<void>
  }
}

declare module 'mineflayer-pathfinder' {
  interface Movements { liquidCost: number }
}

// The synchronous raycast returns the intersected block itself.
declare module 'prismarine-world/types/world.js' {
  interface WorldSync {
    raycast(from: Vec3, direction: Vec3, range: number): Block | null
  }
}
