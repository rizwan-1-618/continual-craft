import { readFileSync, renameSync, writeFileSync } from 'node:fs'

const repairDescriptions = {
  use_alternate_table: 'If a crafting table is missing, use another reachable table and verify crafted output.',
  replace_table: 'If a crafting table is missing, place a replacement once you have one and verify the placed block.',
  replace_chest: 'If the supply chest is gone, place a new one and only count supplies verified in the new chest.',
  use_alternate_berry_patch: 'If the previous berry bush is missing, use another ripe bush and verify berries were collected.',
}

export type Repair = keyof typeof repairDescriptions

export function openRepairMemory(path: string, writable = true) {
  const verified = new Set<Repair>()
  try {
    const entries: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (typeof entry === 'string' && Object.hasOwn(repairDescriptions, entry)) verified.add(entry as Repair)
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Could not read previous repairs.')
  }

  return {
    hints: (tableMissing: boolean, chestMissing: boolean, berrySourceMissing = false) => [...verified]
      .filter(repair => {
        if (repair === 'replace_chest') return chestMissing
        if (repair === 'use_alternate_berry_patch') return berrySourceMissing
        return tableMissing
      })
      .map(repair => repairDescriptions[repair]),
    remember(repair: Repair) {
      if (!writable || verified.has(repair)) return
      verified.add(repair)
      try {
        const temporary = `${path}.${process.pid}.tmp`
        writeFileSync(temporary, JSON.stringify([...verified], null, 2) + '\n')
        renameSync(temporary, path)
        console.log(`Remembered verified repair: ${repair}.`)
      } catch {
        console.error('Could not save verified repair memory.')
      }
    },
  }
}
