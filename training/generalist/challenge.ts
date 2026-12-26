import { seededRandom } from '../../src/recovery-network.ts'
import { applicable, execute, type Rule, type Task } from './inventory.ts'

const key = (stock: Task['inventory']) => JSON.stringify(Object.entries(stock).sort(([a], [b]) => a.localeCompare(b)))
const signature = (t: Task) => t.goal + ':' + key(t.inventory)

// Independent finite-state verifier for negative fixtures. Only accept
// exhaustive exhaustion of the adapter's action space. Skip oversized graphs.
export function proveShortage(task: Task, book: Rule[], bound = 128) {
  const pending = [task.inventory]
  const visited = new Set([key(task.inventory)])
  for (const bag of pending) {
    if (bag[task.goal]) return false
    for (const rule of book) {
      const inputs = applicable(rule, bag)
      if (!inputs) continue
      if (rule.product === task.goal) return false
      const next = execute(bag, { rule, inputs })
      const hash = key(next)
      if (visited.has(hash)) continue
      if (visited.size >= bound) return false
      visited.add(hash)
      pending.push(next)
    }
  }
  return true
}

export function challenge(book: Rule[], imported: Task[], n = 120, seed = 78642): Task[] {
  const occupied = new Set(imported.map(signature))
  const random = seededRandom(seed)
  const pick = <T>(a: T[]) => a[Math.floor(random() * a.length)]
  const safe = book.filter(r => !/(shield|armor|helmet|pickaxe|_hoe|leggings|chestplate|boots)/.test(r.product))
  const mixed = safe.filter(r => r.inputs.filter(group => group.length > 1 && group.includes('oak_planks')).length >= 3)
  const rows: Task[] = []
  for (const suite of ['mixed', 'chain', 'short']) {
    let count = 0
    for (let attempt = 0; count < n && attempt < 5000; attempt++) {
      const recipe = pick(suite === 'chain' ? safe : mixed)
      const goal = recipe.product
      const inventory: Record<string, number> = {}
      const add = (name: string, amount = 1) => { inventory[name] = (inventory[name] ?? 0) + amount }
      const path: Rule[] = []
      if (suite === 'chain') {
        // Backward sample a 3-5 action recipe chain, then independently
        // execute the resulting path below to prove the witness is valid.
        let remaining = 2 + Math.floor(3 * random())
        const expand = (r: Rule, avoid: string[]) => {
          for (const group of r.inputs) {
            const name = pick(group)
            const parents = remaining && !avoid.includes(name) ? safe.filter(p => p.product === name) : []
            if (parents.length) {
              remaining--
              expand(pick(parents), [...avoid, name])
            } else add(name)
          }
          path.push(r)
        }
        expand(recipe, [goal])
        if (path.length < 3) continue
      } else {
        const slots = recipe.inputs.filter(group => group.includes('oak_planks') && group.length > 1)
        const tag = slots[0]
        const missing = suite === 'short' ? 1 : 1 + Math.floor(random() * Math.min(4, slots.length - 1))
        for (let k = 0; k < slots.length - missing; k++) add(pick(tag))
        for (const group of recipe.inputs) if (!slots.includes(group)) add(pick(group))
        if (suite === 'mixed') {
          const planks = pick(safe.filter(r => tag.includes(r.product) && !inventory[r.product] && r.count >= missing))
          if (!planks) continue
          for (const group of planks.inputs) add(pick(group))
          path.push(planks)
        }
        path.push(recipe)
      }
      for (let i = 0; i < 3; i++) add(pick(['poppy', 'sand', 'dandelion', 'brick', 'clay_ball', 'sugar_cane', 'leather']),
        1 + Math.floor(5 * random()))
      if (inventory[goal] || Object.values(inventory).some(n => n > 64)) continue
      const task = { id: suite + '-' + count, goal, inventory, impossible: suite === 'short' }
      if (occupied.has(signature(task))) continue
      if (task.impossible) {
        if (!proveShortage(task, book)) continue
      } else {
        let bag = inventory
        for (const rule of path) {
          const inputs = applicable(rule, bag)
          if (!inputs) break
          bag = execute(bag, { rule, inputs })
        }
        if (!bag[goal]) continue
      }
      occupied.add(signature(task))
      rows.push(task)
      count++
    }
    if (count < n) throw new Error('Insufficient fixtures in ' + suite + ': ' + count)
  }
  return rows
}
