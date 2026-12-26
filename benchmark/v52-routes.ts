// Controlled live recall test. The worker only gets the junction, goal,
// four headings, and the outcome of the search it actually performed.
import assert from 'node:assert/strict'
import { once, type EventEmitter } from 'node:events'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import mineflayer, { type Bot } from 'mineflayer'
import pathfinding from 'mineflayer-pathfinder'
import { createNavigation } from '../src/navigation.ts'
import { readOnlineCheckpoint } from '../src/online-learner.ts'
import { pythonPolicy } from '../src/python-bridge.ts'
import { siteKey } from '../src/session-policy.ts'
import type { DecisionContext } from '../src/training-data.ts'
import { hash } from './evidence.ts'
import { launchPaper, waitUntil } from './paper.ts'

const [base, parent, candidate, control, filter, binary] = process.argv.slice(2)
const blocks = control === '--v53-blocks'
if (!base || !parent || !candidate || (control && !['--no-recall', '--v53', '--v53-blocks'].includes(control)) ||
    (control === '--v53' || blocks) !== !!filter || blocks !== !!binary)
  throw Error('Expected BASE V51_HEAD V52_HEAD [--no-recall | --v53 V53_HEAD | --v53-blocks V53_HEAD V53_BINARY_HEAD]')
const fingerprints = () => [base, parent, candidate, ...(filter ? [filter] : []), ...(binary ? [binary] : [])].map(hash)
const initial = fingerprints()
// The V5.3 sessions repeat V5.1 on the same server as the paired control.
const arms = blocks ? ['V51', 'V53', 'V53binary'] as const : filter ? ['V51', 'V53'] as const
  : control ? ['noRecall'] as const : ['V51', 'V52', 'pooled'] as const
const directions = ['explore_north', 'explore_east', 'explore_south', 'explore_west']
const offsets = [[0, -4], [4, 0], [0, 4], [-4, 0]]
const port = 25571
const name = 'CLA_Routes'
const item = 'oak_log'
const seed = 52301
// In the blockage course each site has one exit behind a permanent stone
// wall, and on `jams` rounds every stocked exit is walled for one attempt.
const courses = [
  { x: -8, z: -8, kind: 'switchA', before: [0], after: [2], outages: [] as number[], wall: 1, jams: [3, 12] },
  { x: 8, z: -8, kind: 'switchB', before: [1], after: [3], outages: [] as number[], wall: 2, jams: [5, 10] },
  { x: -8, z: 8, kind: 'intermittent', before: [2], after: [2], outages: [4, 9, 13], wall: 0, jams: [6] },
  { x: 8, z: 8, kind: 'twoExits', before: [3, 1], after: [0, 2], outages: [] as number[], wall: 1, jams: [] as number[] },
]
const schedule = Array.from({length: 16}, (_, round) => courses.map((course, index) => {
  const stocked = course.outages.includes(round) ? [] : round < 8 ? course.before : course.after
  const closed = !blocks ? [] : [...new Set([course.wall, ...(course.jams.includes(round) ? stocked : [])])]
  return { round, index, rotation: (round * 3 + index) % 4, stocked, closed }
})).flat()
mkdirSync('.benchmark', {recursive: true})
const folder = mkdtempSync('.benchmark/routes52-')
console.log('Session', folder)
const hybrid = join(folder, 'hybrid.json')
const doc = JSON.parse(readFileSync(candidate, 'utf8'))
assert.equal(doc.belief ?? 'off', 'off')
writeFileSync(hybrid, JSON.stringify({...doc, belief: 'pooled'}))
const heads = { V51: parent, V52: candidate, pooled: hybrid, noRecall: candidate, V53: filter!, V53binary: binary! }
const save = (file: string, data: unknown) => writeFileSync(join(folder, file), JSON.stringify(data, null, 2) + '\n')
save('plan.json', { seed, port, item, arms, blocks, initial, hybrid: hash(hybrid), directions, offsets, courses, schedule })
const stop = new AbortController()
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => stop.abort())
const bound = (ms: number) => AbortSignal.any([stop.signal, AbortSignal.timeout(ms)])
const scratch = mkdtempSync(join(tmpdir(), 'minecraft-routes52-'))
const viewers = new Set<string>()
const paper = launchPaper('test-server', scratch, port, seed, true, line => {
  const match = line.match(/INFO\]: ([A-Za-z0-9_]{3,16}) (joined|left) the game\s*$/)
  if (!match || match[1] === name) return
  const viewer = match[1]
  if (match[2] === 'left') viewers.delete(viewer)
  else {
    viewers.add(viewer)
    paper.write(['gamemode spectator ' + viewer, 'spectate ' + name + ' ' + viewer])
  }
})
let bot: Bot | undefined
try {
  const start = bound(120000)
  await paper.ready(start)
  await paper.batch(['scoreboard objectives add phase4 dummy', 'forceload add -32 -32 31 31'], start)
  for (const c of courses) await paper.waitForChunk(c.x, c.z, start)
  await paper.batch(['time set noon', 'weather clear', 'gamerule minecraft:advance_time false',
    'gamerule minecraft:respawn_radius 0', 'fill -18 79 -18 18 79 18 minecraft:stone', 'setworldspawn 0 80 0'], start)
  const player = bot = mineflayer.createBot({host: '127.0.0.1', port, username: name, auth: 'offline', version: '1.21.11'})
  player.loadPlugin(pathfinding.pathfinder)
  player.on('error', e => stop.abort(e))
  player.on('end', () => stop.abort())
  player.on('death', () => stop.abort(new Error('Unexpected death')))
  await once(player as Bot & EventEmitter, 'spawn', {signal: start})
  await player.waitForChunksToLoad()
  assert.equal(player.game.gameMode, 'survival')
  const nav = createNavigation(player)
  nav.configure()
  console.log('Paper ready at 127.0.0.1:' + port)
  const results = []
  for (const arm of arms) {
    const worker = await pythonPolicy(readOnlineCheckpoint(base), { head: heads[arm], learn: true, recall: arm !== 'noRecall' })
    const attempts = []
    try {
      for (const {round, index, rotation, stocked, closed} of schedule) {
        const {x, z, kind} = courses[index]
        const signal = bound(blocks ? 60000 : 15000)
        const count = async () => await paper.countItems('entity ' + name, 'hotbar.*', item, signal)
          + await paper.countItems('entity ' + name, 'inventory.*', item, signal)
        const endpoint = (i: number) => [x + offsets[i][0], z + offsets[i][1]]
        const startLog = paper.log().length
        await paper.batch(['kill @e[type=minecraft:item]', 'clear ' + name,
          'effect give ' + name + ' minecraft:saturation 1 10 true',
          `tp ${name} ${x+.5} 80 ${z+.5}`,
          ...(blocks ? offsets.flatMap((_, i) => {
            const [u,v] = endpoint(i)
            return [`fill ${u-1} 80 ${v-1} ${u+1} 82 ${v+1} minecraft:${closed.includes(i) ? 'stone' : 'air'}`,
              `fill ${u} 80 ${v} ${u} 81 ${v} minecraft:air`]
          }) : []),
          ...stocked.filter(i => !closed.includes(i)).map(i => {
            const [u,v] = endpoint(i)
            return `summon minecraft:item ${u+.5} 80 ${v+.5} {Item:{id:"minecraft:${item}",count:1},PickupDelay:0s,Motion:[0.0d,0.0d,0.0d]}`
          })], signal)
        assert.equal(paper.log().slice(startLog).match(/Summoned new /gi)?.length ?? 0, stocked.filter(i => !closed.includes(i)).length)
        const near = (u: number, v: number, r: number) => {
          const p = player.entity.position
          return Math.hypot(p.x-u-.5, p.y-80, p.z-v-.5) < r ? true : undefined
        }
        await waitUntil(() => near(x, z, .35), signal)
        assert.equal(await count(), 0)
        const site = siteKey('routes52', player.game.dimension, player.entity.position)
        const before = {inventory: {}, stocked: 0, hunger: player.food, health: player.health}
        const context: DecisionContext = {segment: 1, phase: 'project', objective: {item, quantity: 1}, before,
          tableVisible: false, chestVisible: false, nearbyHostiles: 0,
          candidates: directions.map((_, j) => ({ id: directions[(j+rotation)%4], distance: 4,
            triedRecently: false, failedRecently: false })) }
        await worker.reset()
        const {selected, rows} = await worker.decide(context, site)
        assert.ok(selected && directions.includes(selected))
        assert.equal(rows.filter(r => r.eligible).length, 4)
        const heading = directions.indexOf(selected)
        const [u,v] = endpoint(heading)
        if (viewers.size) paper.write(['title @a[gamemode=spectator] actionbar ' +
          JSON.stringify({text: [arm, kind, round+1, selected].join(' | ')})])
        const walled = closed.includes(heading)
        if (blocks) await delay(300, undefined, {signal})
        try {
          await nav.move(new pathfinding.goals.GoalBlock(u, 80, v), signal)
        } catch (error) {
          if (!walled || signal.aborted) throw error
        }
        await delay(350, undefined, {signal})
        assert.equal(!!near(u,v,1), !walled, walled ? 'Reached a walled tile' : 'Failed to reach chosen tile')
        const gained = await count()
        assert.ok(gained === 0 || gained === 1)
        assert.equal(gained, player.inventory.items().filter(i => i.name === item).reduce((n,i) => n+i.count, 0))
        const after: DecisionContext['before'] = {...before, inventory: gained ? {[item]: gained} : {}}
        // The walk reached its tile, so a miss here is an empty exit. Only a
        // V5.3 head reads this. Earlier heads see the same failed search.
        // A walk into a wall is reported as a plain failed search, which a V5.3 head reads as blocked.
        await worker.observe({...context, selected, outcome: gained ? 'succeeded' : 'failed', after}, 'self', site,
          gained || walled ? undefined : 'empty')
        const record = {arm, round, index, kind, site, context, rows, selected, stocked, closed, blocked: walled,
          onTarget: stocked.includes(heading) && !walled,
          end: player.entity.position.toArray(), gained}
        appendFileSync(join(folder, 'attempts.jsonl'), JSON.stringify(record) + '\n')
        attempts.push(record)
        if (index === 3) console.log(arm, round+1, attempts.reduce((n,a) => n+a.gained, 0), '/', attempts.length)
      }
      const {head} = await worker.snapshot() as {head: {visits: unknown[], sequenceUpdates?: number, siteUpdates: number, filterUpdates?: number}}
      assert.equal(head.visits.length, schedule.length)
      const updates = arm === 'V51' ? head.siteUpdates : arm.startsWith('V53') ? head.filterUpdates : head.sequenceUpdates
      assert.ok(updates && updates > 0)
      results.push({arm, updates, pickups: attempts.filter(a => a.gained).length,
        targets: attempts.filter(a => a.onTarget).length, attempts: attempts.length})
      save('results.json', results)
    } finally { worker.close() }
  }
  assert.deepEqual(fingerprints(), initial)
  console.log(results)
} finally {
  bot?.quit()
  await paper.stop()
  writeFileSync(join(folder, 'paper.log'), paper.log())
  rmSync(scratch, {recursive: true, force: true})
  console.log('Stopped', folder)
}
