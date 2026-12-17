// Aggregate Plancraft inventories into recipe-level menus. This adapter
// never imports the planner, UI or code from the downloaded archive.
import { reserveRecipe } from './reservations.ts'
import { readFileSync } from 'node:fs'
import { featureMenu, rank, type Ranker, type Relations } from '../../src/generalist.ts'
import type { DecisionContext, TrainingCandidate } from '../../src/training-data.ts'

type Bag = Record<string, number>
export type Task = { id: string; inventory: Bag; goal: string; impossible: boolean; path?: string[] }
export type Rule = { id: string; product: string; count: number; inputs: string[][]; smelt: boolean }
type Action = { rule: Rule; inputs: Bag }
export type Example = { x: number[][]; y: number; source: string; group: string }
export function readData<T>(name: string): T {
  return JSON.parse(readFileSync('.learning/data/plancraft/' + name + '.json', 'utf8'))
}

export function applicable(rule: Rule, inventory: Bag): Bag | undefined {
  const inputs: Bag = {}
  for (const alternatives of rule.inputs) {
    const name = alternatives.find(k => (inventory[k] ?? 0) > (inputs[k] ?? 0))
    if (!name) return
    inputs[name] = (inputs[name] ?? 0) + 1
  }
  return inputs
}

export function execute(inventory: Bag, { rule, inputs }: Action) {
  const after = { ...inventory }
  for (const [key, count] of Object.entries(inputs)) {
    after[key] -= count
    if (after[key] < 0) throw new Error('Negative inventory')
    if (!after[key]) delete after[key]
  }
  after[rule.product] = (after[rule.product] ?? 0) + rule.count
  return after
}

// An optimistic type closure, not a feasibility oracle. It ignores sharing
// and quantity, and can be wrong when two recipes compete for one stack.
function relations(goal: string, inventory: Bag, rules: Rule[], actions: Map<string, Action>, reserve: boolean): Relations {
  const cost = new Map(Object.keys(inventory).map(k => [k, 0]))
  const parents = new Map<string, Rule>()
  for (let i = 0; i < 12; i++) {
    let changed = false
    for (const rule of rules) {
      const price = 1 + rule.inputs.reduce((s, group) => s + Math.min(...group.map(k => cost.get(k) ?? Infinity)), 0)
      if (price < (cost.get(rule.product) ?? Infinity)) {
        cost.set(rule.product, price)
        parents.set(rule.product, rule)
        changed = true
      }
    }
    if (!changed) break
  }
  const allocation = reserve ? reserveRecipe(goal, inventory, rules, cost) : undefined
  if (allocation) return { goal, needed: allocation.needed, needsTable: false, setup: false, closed: true, reachable: true,
    consumes: choice => Object.entries(actions.get(choice.id)?.inputs ?? {}).some(([name, count]) =>
      (inventory[name] ?? 0) - count < (allocation.demand.get(name) ?? 0)) }
  // A reservation miss proves nothing. Keep the original approximation.
  const needed: Relations['needed'] = new Map()
  const demand = new Map<string, number>()
  const pending = [{ name: goal, depth: 0, quantity: 1 }]
  for (let i = 0; i < pending.length && i < 128; i++) {
    const { name, depth, quantity } = pending[i]
    const total = (demand.get(name) ?? 0) + quantity
    demand.set(name, total)
    const missing = total - (inventory[name] ?? 0)
    if (missing <= 0) continue
    const producer = parents.get(name)
    const batch = producer?.count ?? 1
    const prior = needed.get(name)
    const times = Math.ceil(missing / batch) - Math.ceil((prior?.missing ?? 0) / batch)
    needed.set(name, { depth: prior?.depth ?? depth, missing, batch })
    if (!producer || !times) continue
    for (const group of producer.inputs) {
      const key = group.reduce((a, b) => (cost.get(a) ?? Infinity) <= (cost.get(b) ?? Infinity) ? a : b)
      pending.push({ name: key, quantity: times, depth: depth + 1 })
    }
  }
  return { goal, needed, needsTable: false, setup: false, closed: true, reachable: cost.has(goal),
    consumes: choice => Object.entries(actions.get(choice.id)?.inputs ?? {}).some(([name, count]) =>
      (inventory[name] ?? 0) - count < (demand.get(name) ?? 0)) }
}

export function inventoryMenu(goal: string, inventory: Bag, book: Rule[], recent: string[] = [], reserve = false) {
  const actions = new Map<string, Action>()
  const candidates: TrainingCandidate[] = []
  for (const rule of book) {
    const inputs = applicable(rule, inventory)
    if (!inputs) continue
    const id = (rule.smelt ? 'smelt_' : 'craft_') + rule.id
    actions.set(id, { rule, inputs })
    candidates.push({ id, produces: rule.product, triedRecently: recent.includes(id), failedRecently: false })
  }
  candidates.push({ id: 'stop', triedRecently: false, failedRecently: false })
  const c: DecisionContext = { phase: 'project', objective: { item: goal, quantity: 1 }, segment: 1,
    before: { inventory, health: 20, hunger: 20, stocked: 0 }, chestVisible: true, tableVisible: true,
    nearbyHostiles: 0, candidates }
  const plan = relations(goal, inventory, book, actions, reserve)
  return { c, actions, x: featureMenu(c, plan) }
}

// A reference names products, not which alternative recipe to use.
// Backtrack over executable variants, discarding paths we cannot reproduce.
export function labels(task: Task, book: Rule[], reserve = false) {
  if (!task.id.startsWith('TRAIN') || !task.path) throw new Error('Training paths only')
  let budget = 100
  function walk(inv: Bag, step: number, recent: string[]): Example[] | undefined {
    if (--budget < 0) return
    if (inv[task.goal]) return []
    const { c, actions, x } = inventoryMenu(task.goal, inv, book, recent, reserve)
    const examples = (y: number): Example[] => x.length <= 1 ? [] :
      [{ x, y, source: 'plancraft', group: task.id }]
    if (task.impossible) return examples(x.length - 1)
    const product = task.path![step]
    if (!product) return
    for (const [i, a] of c.candidates.entries()) {
      if (a.produces !== product) continue
      const next = walk(execute(inv, actions.get(a.id)!), step + 1, [...recent.slice(-3), a.id])
      if (next) return examples(i).concat(next)
    }
  }
  return walk(task.inventory, 0, [])
}

export function solve(task: Task, book: Rule[], net?: Ranker, reserve = false) {
  let inventory = task.inventory
  const path: string[] = []
  while (path.length < 20 && !inventory[task.goal]) {
    const { c, x, actions } = inventoryMenu(task.goal, inventory, book, path.slice(-4), reserve)
    // Explicit baseline: immediate goal, then nearest missing ingredient, else stop.
    const scores = x.map(row => net ? rank(net, row) : row[10] ? 10 : row[11] ? 5 - row[13] : row[9] ? 1 : 0)
    const choice = c.candidates[scores.indexOf(Math.max(...scores))].id
    path.push(choice)
    if (choice === 'stop') break
    inventory = execute(inventory, actions.get(choice)!)
  }
  const made = !!inventory[task.goal]
  const stopped = path.at(-1) === 'stop'
  return { id: task.id, impossible: task.impossible, made, stopped, steps: path.length,
    correct: task.impossible ? stopped && !made : made, path }
}
