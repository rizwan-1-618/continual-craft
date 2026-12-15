// Local, persistent, normally generated world for watching the real skill
// selector without giving it a benchmark project. No arena or scripted orders.
import { spawn, fork, type ChildProcess } from 'node:child_process'
import { constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { readOnlineCheckpoint, saveOnlineCheckpoint, defaultOnlineCheckpoint } from '../src/online-learner.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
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
saveOnlineCheckpoint(checkpoint, readOnlineCheckpoint(join(root, defaultOnlineCheckpoint)))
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
  agent?.kill('SIGTERM')
  console.log('Open world closed', code)
  process.exitCode = code ?? 1
})
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
