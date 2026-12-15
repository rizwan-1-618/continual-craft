import { spawn } from 'node:child_process'
import { constants, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

export async function waitUntil<T>(read: () => T | undefined, signal: AbortSignal): Promise<T> {
  for (;;) {
    signal.throwIfAborted()
    const value = read()
    if (value !== undefined) return value
    await delay(100, undefined, { signal })
  }
}

export function launchPaper(source: string, scratch: string, port: number, seed: number, allowNewerClient = false, onLine?: (line: string) => void) {
  if (!/^eula=true$/m.test(readFileSync(join(source, 'eula.txt'), 'utf8'))) {
    throw new Error('The local test server EULA must be accepted before a benchmark can start')
  }
  for (const name of ['paper.jar', 'eula.txt', 'cache', 'libraries', 'versions']) {
    cpSync(join(source, name), join(scratch, name), { recursive: true, mode: constants.COPYFILE_FICLONE })
  }
  const plugins = join(source, 'plugins')
  if (allowNewerClient && existsSync(plugins)) {
    const viaVersion = readdirSync(plugins).find(name => /^ViaVersion-.*\.jar$/i.test(name))
    if (viaVersion) {
      mkdirSync(join(scratch, 'plugins'))
      cpSync(join(plugins, viaVersion), join(scratch, 'plugins', viaVersion))
    }
  }
  writeFileSync(join(scratch, 'server.properties'), [
    'server-ip=127.0.0.1', `server-port=${port}`, 'level-name=benchmark-world',
    `level-seed=${seed}`, 'level-type=minecraft:flat', 'generate-structures=false',
    'online-mode=false', 'enforce-secure-profile=false', 'gamemode=survival', 'difficulty=normal',
    'allow-flight=false', 'spawn-protection=0', 'enable-rcon=false', 'enable-query=false',
    'view-distance=5', 'simulation-distance=4', '',
  ].join('\n'))

  const env = { ...process.env }
  delete env.OPENAI_API_KEY
  const child = spawn('java', ['-Xms512M', '-Xmx1536M', '-jar', 'paper.jar', '--nogui'], { cwd: scratch, env })
  const lines: string[] = []
  let processError: Error | undefined
  let closed = false
  let marker = 0
  child.on('error', error => { processError = error })
  child.on('close', () => { closed = true })
  child.stdin.on('error', error => { processError = error })
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', raw => {
      const line = raw.replace(/\x1b\[[0-9;]*m/g, '')
      lines.push(line)
      onLine?.(line)
    })
  }

  async function waitForLine(pattern: RegExp, from: number, signal: AbortSignal) {
    return waitUntil(() => {
      if (processError) throw processError
      const line = lines.slice(from).find(line => pattern.test(line))
      if (line) return line
      if (closed) throw new Error('Benchmark Paper stopped unexpectedly')
    }, signal)
  }

  function write(commands: string[]) {
    child.stdin.write(commands.join('\n') + '\n')
  }

  async function batch(commands: string[], signal: AbortSignal) {
    if (!commands.length) return
    const from = lines.length
    const counter = ++marker
    write([...commands, `scoreboard players set trialCommand phase4 ${counter}`])
    await waitForLine(new RegExp(`\\btrialCommand\\b.*\\b${counter}\\s*$`), from, signal)
    const failed = lines.slice(from).find(line => /Unknown or incomplete command|Incorrect argument|Command exception|not loaded|Could not set the block/i.test(line))
    if (failed) throw new Error(`Paper rejected a fixture command: ${failed}`)
  }

  async function countItems(source: string, slots: string, item: string, signal: AbortSignal) {
    const from = lines.length
    write([`execute if items ${source} ${slots} minecraft:${item}`])
    const result = await waitForLine(/Test passed|Test failed/i, from, signal)
    if (/Test failed/i.test(result)) return 0
    const match = result.match(/count:\s*(\d+)/i)
    if (!match) throw new Error(`Could not read the server item count: ${result}`)
    return Number(match[1])
  }

  async function waitForChunk(x: number, z: number, signal: AbortSignal) {
    for (;;) {
      const from = lines.length
      write([`execute if loaded ${x} 79 ${z}`])
      const result = await waitForLine(/Test passed|Test failed/i, from, signal)
      if (/Test passed/i.test(result)) return
      await delay(250, undefined, { signal })
    }
  }

  return {
    ready: (signal: AbortSignal) => waitForLine(/Done \([\d.]+s\)!/, 0, signal),
    waitForPlayer: (username: string, signal: AbortSignal) => waitForLine(new RegExp(`\\b${username} joined the game\\s*$`), 0, signal),
    write,
    batch,
    countItems,
    waitForChunk,
    async playerInBox(player: string, x: number, dx: number, signal: AbortSignal) {
      const from = lines.length
      write([`execute if entity @a[name=${player},x=${x},y=79,z=-2,dx=${dx},dy=4,dz=4]`])
      return /Test passed/i.test(await waitForLine(/Test passed|Test failed/i, from, signal))
    },
    async stop() {
      if (closed) return
      if (!processError) write(['stop'])
      try {
        await waitUntil(() => closed ? true : undefined, AbortSignal.timeout(12_000))
      } catch {
        child.kill('SIGTERM')
        try {
          await waitUntil(() => closed ? true : undefined, AbortSignal.timeout(8_000))
        } catch {
          child.kill('SIGKILL')
          await waitUntil(() => closed ? true : undefined, AbortSignal.timeout(3_000))
        }
      }
    },
    log: () => lines.join('\n') + '\n',
  }
}
