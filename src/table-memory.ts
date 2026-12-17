import type { Vec3 } from 'vec3'

export type TableEvent = {
  skill: 'table'
  result: 'observed' | 'confirmed' | 'missing' | 'blocked' | 'expired'
  position: Vec3
  ageMs: number
}

// One location per client. Store an observation, never a reference to a
// mutable world block. A negative scan outside the radius is inconclusive.
export function createTableMemory(report?: (event: TableEvent) => void, now = () => performance.now()) {
  let last: { position: Vec3; dimension: string; time: number } | undefined

  function clear() { last = undefined }

  function record(position: Vec3, dimension: string) {
    const changed = last?.dimension !== dimension || !last.position.equals(position)
    last = { position: position.clone(), dimension, time: now() }
    if (changed) report?.({ skill: 'table', result: 'observed', position: position.clone(), ageMs: 0 })
  }

  function target(feet: Vec3, dimension: string) {
    if (!last || last.dimension !== dimension) {
      clear()
      return
    }
    const ageMs = now() - last.time
    if (ageMs > 120_000) {
      report?.({ skill: 'table', result: 'expired', position: last.position.clone(), ageMs })
      clear()
      return
    }
    const distance = feet.distanceTo(last.position)
    if (distance > 26) return
    return last.position.clone()
  }

  function result(position: Vec3, dimension: string, outcome: 'confirmed' | 'missing' | 'blocked') {
    if (last?.dimension !== dimension || !last.position.equals(position)) return
    report?.({ skill: 'table', result: outcome, position: position.clone(), ageMs: now() - last.time })
    if (outcome === 'confirmed') last.time = now()
    else clear() // A new sighting is required before trying this address again.
  }

  return { record, target, result, clear }
}
