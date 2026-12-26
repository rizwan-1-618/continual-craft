// Local, persistent, normally generated world for watching the real skill
// selector without an arena or chat orders. The optional project controller
// chooses a batch using visible resources.
import { spawn, fork, type ChildProcess } from 'node:child_process'
import { constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { orderProfile } from '../src/order-policy.ts'
import { readOnlineCheckpoint, saveOnlineCheckpoint, defaultOnlineCheckpoint } from '../src/online-learner.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const { values } = parseArgs({ options: {
  'online-checkpoint': { type: 'string', default: defaultOnlineCheckpoint },
  production: { type: 'boolean', default: false },
  python: { type: 'boolean', default: false }, 'python-head': { type: 'string' },
  'bounded-search': { type: 'boolean', default: false },
  projects: { type: 'boolean', default: false }, frozen: { type: 'boolean', default: false },
  'recent-memory': { type: 'boolean', default: false },
  // Bounded forecasts, surprise admission, fading recall and superseded failures in the base learner.
  'earned-memory': { type: 'boolean', default: false },
  seed: { type: 'string' }, duration: { type: 'string' },
  // Reproduce sessions from before the crafting-grid and unreachable-target fixes.
  'legacy-executor': { type: 'boolean', default: false },
} })
if (values.seed !== undefined && (!/^-?[0-9]{1,19}$/.test(values.seed) ||
    BigInt.asIntN(64, BigInt(values.seed)) !== BigInt(values.seed))) throw new Error('Use a signed integer for --seed')
const duration = values.duration === undefined ? undefined : Number(values.duration)
if (duration !== undefined && (!Number.isInteger(duration) || duration < 1 || duration > 86400)) {
  throw new Error('--duration must be 1–86400 seconds')
}
if (values.frozen && (values['recent-memory'] || values['earned-memory'])) throw new Error('--recent-memory and --earned-memory require adaptive observation')
if (values['recent-memory'] && values['earned-memory']) throw new Error('Choose one of --recent-memory and --earned-memory')
const initial = readOnlineCheckpoint(resolve(root, values['online-checkpoint']))
if (values.production && (!values.projects || !initial.recipeInputs?.length))
  throw new Error('--production requires --projects and a recipe-aware v3 or v4 checkpoint')
if (values['bounded-search'] && !values.production) throw new Error('--bounded-search requires --production')
const head = values['python-head']
const python = values.python || head !== undefined
if (python && initial.version === 'minecraft-online-v2') throw Error('--python requires a v3 or v4 checkpoint')
if (head !== undefined && (!values.projects || !head || initial.version !== 'minecraft-online-v3' || !initial.recipeInputs?.length))
  throw Error('--python-head requires --projects and a recipe-aware v3 checkpoint')
if (values.projects) initial.orderProfile = orderProfile
const settings = { python, pythonHead: !!head, maskChoices: !!head, projects: values.projects, production: values.production, frozen: values.frozen, seed: values.seed, duration,
  boundedSearch: values['bounded-search'], recentMemory: values['recent-memory'], earnedMemory: values['earned-memory'],
  fieldFixes: values.projects && !values['legacy-executor'] }
const source = join(root, 'test-server')
const name = 'CLA_Craft'
const port = 25568
const base = join(root, '.learning', 'open-world')
const env = { ...process.env }
delete env.OPENAI_API_KEY
delete env.PHASE4_CONFIG
if (!/^eula=true$/m.test(readFileSync(join(source, 'eula.txt'), 'utf8'))) throw new Error('Missing accepted local Paper EULA')
mkdirSync(base, { recursive: true })
const world = mkdtempSync(join(base, 'session-'))
const checkpoint = join(world, 'open-model.json')
if (head) {
  cpSync(resolve(root, head), join(world, 'initial-head.json'))
  cpSync(join(world, 'initial-head.json'), join(world, 'open-head.json'))
}
saveOnlineCheckpoint(checkpoint, initial)
saveOnlineCheckpoint(join(world, 'initial-model.json'), initial)
writeFileSync(join(world, 'settings.json'), JSON.stringify(settings) + '\n')
for (const part of ['eula.txt', 'paper.jar', 'libraries', 'versions', 'cache']) {
  cpSync(join(source, part), join(world, part), { recursive: true, mode: constants.COPYFILE_FICLONE })
}
const plugins = join(source, 'plugins')
if (existsSync(plugins)) {
  const via = readdirSync(plugins).find(f => /^ViaVersion-.*\.jar$/.test(f))
  if (via) {
    mkdirSync(join(world, 'plugins'))
    cpSync(join(plugins, via), join(world, 'plugins', via))
  }
}
writeFileSync(join(world, 'server.properties'), [
  'server-ip=127.0.0.1', 'server-port=' + port, 'level-name=free-play', 'level-type=minecraft:normal',
  ...(values.seed === undefined ? [] : ['level-seed=' + values.seed]),
  'generate-structures=true', 'online-mode=false', 'enforce-secure-profile=false', 'gamemode=survival',
  'difficulty=normal', 'spawn-protection=0', 'enable-rcon=false', 'enable-query=false', 'view-distance=7',
  'simulation-distance=4', 'motd=CLA-Craft | Local Survival observation', 'max-players=5', '',
].join('\n'))
console.log('Open world:', world)
const paper = spawn('java', ['-XX:ActiveProcessorCount=3', '-Xms512M', '-Xmx1536M', '-jar', 'paper.jar', '--nogui'],
  { cwd: world, env, stdio: ['pipe', 'pipe', 'pipe'] })
let agent: ChildProcess | undefined
let stopping = false
let joined = false
let ready = false
let retries = 0
let timer: NodeJS.Timeout | undefined
// A bounded observation must also stop if Paper starts but the bot never joins.
const startup = duration ? setTimeout(() => {
  console.error('No bot joined within the 3 minute startup budget')
  stop()
}, 180_000).unref() : undefined
const observers = new Set<string>()
function command(line: string) {
  if (paper.stdin.writable) paper.stdin.write(line + '\n')
}
function observe(player: string) {
  if (!observers.has(player) || stopping) return
  command('gamemode spectator ' + player)
  if (!joined) return
  command('tp ' + player + ' ' + name)
  command('spectate ' + name + ' ' + player)
}
function stop() {
  if (stopping) return
  stopping = true
  clearTimeout(startup)
  clearTimeout(timer)
  if (agent?.connected) agent.send('stop')
  setTimeout(() => command('stop'), 500).unref()
}
function startAgent() {
  if (stopping || agent || !ready) return
  const file = join(root, 'src/free-play.ts')
  if (!existsSync(file)) {
    setTimeout(startAgent, 1500)
    return
  }
  const child = fork(file, [world], { cwd: root, execArgv: [], env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
  agent = child
  child.on('exit', () => {
    agent = undefined
    if (python && !stopping) {
      console.error('Python session interrupted. Ending observation to preserve its checkpoint and trace.')
      process.exitCode = 1
      stop()
    }
    if (!stopping && ++retries <= 10) setTimeout(startAgent, 3000)
  })
}
for (const stream of [paper.stdout, paper.stderr]) {
  createInterface({ input: stream }).on('line', raw => {
    const line = raw.replace(/\x1b\[[0-9;]*m/g, '')
    if (/Done \([\d.]+s\)!/.test(line) && !ready) {
      ready = true
      console.log('Open server ready on 127.0.0.1:' + port)
      startAgent()
    }
    const match = line.match(/INFO\]: ([A-Za-z0-9_]{3,16}) (joined|left) the game\s*$/)
    if (match) {
      const player = match[1]
      if (player === name) {
        joined = match[2] === 'joined'
        if (joined) {
          console.log('CLA_Craft connected to open world')
          clearTimeout(startup)
          if (!timer && duration) timer = setTimeout(stop, duration * 1000).unref()
          for (const viewer of observers) setTimeout(() => observe(viewer), 700)
        }
      } else if (match[2] === 'joined') {
        observers.add(player)
        command('gamemode spectator ' + player)
        setTimeout(() => observe(player), 700)
      } else observers.delete(player)
    }
    if (line.includes('FAILED TO BIND') || /Failed to start the minecraft server/i.test(line)) console.error(line)
  })
}
paper.stdin.on('error', () => {})
paper.on('close', code => {
  stopping = true
  clearTimeout(startup)
  clearTimeout(timer)
  agent?.kill('SIGTERM')
  console.log('Open world closed', code)
  if (!process.exitCode) process.exitCode = duration && !timer ? 1 : code ?? 1
})
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
