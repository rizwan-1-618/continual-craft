// Server-free experiment driver. Never write to the supplied model or a
// tracked evidence directory. Every run receives a fresh private directory.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { hash } from '../../benchmark/evidence.ts'
import { newOnlineCheckpoint, readOnlineCheckpoint, saveOnlineCheckpoint, workshopCheckpoint } from '../../src/online-learner.ts'

const { values } = parseArgs({ options: {
  from: { type: 'string' }, fresh: { type: 'boolean' }, full: { type: 'boolean' },
} })
if (!!values.from === !!values.fresh) throw new Error('Select --from PATH (v3 recipe model) or --fresh')
const root = '.learning/experiments'
mkdirSync(root, { recursive: true })
const dir = mkdtempSync(join(root, 'generalist-'))
const dest = join(dir, 'reports')
const base = values.from ?? join(dir, 'base.json')
if (values.fresh) saveOnlineCheckpoint(base, workshopCheckpoint(newOnlineCheckpoint()))
const source = readOnlineCheckpoint(base)
if (source.version !== 'minecraft-online-v3' || !source.recipeInputs?.length)
  throw new Error('The baseline must be v3 with recipe inputs')
const fingerprint = hash(base)
const env = { ...process.env, VECLIB_MAXIMUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1', PYTHONDONTWRITEBYTECODE: '1' }
function run(script: string, ...args: string[]) {
  const command = script.endsWith('.py') ? 'python3' : process.execPath
  const result = spawnSync(command, [join('training/generalist', script), ...args], { env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(script + ' failed, see ' + dir)
}
const fit = (folder: string) => run('train.py', folder, '--seeds', '17', '43', '91')
console.log('Private experiment:', dir)
writeFileSync(join(dir, 'environment.json'), JSON.stringify({
  node: process.version, platform: process.platform, arch: process.arch, fresh: !!values.fresh, fingerprint,
}, null, 2) + '\n')
run('plancraft.py')
run('prepare.ts', dir)
fit(dir)
run('evaluate.ts', dir, 'validation', base)
run('check.ts', dir)
run('check.py', dir)
console.log('Selected model:', join(dir, 'candidate.json'))
if (values.full) {
  run('evaluate.ts', dir, 'test', base)
  run('report.ts', dir, base, dest)
  run('continual.ts', dir, base, dest)
  run('adapted.ts', dir, dest)
  run('autonomy.ts', dir, base, dest)
  run('route-data.ts', dir)
  run('route_train.py', dir)
  run('routes.ts', dir, dest)
  run('search-data.ts', dir)
  run('search_train.py', dir)
  run('search-eval.ts', dir, dest)
  run('search-size.ts', dir, dest)
  run('search-control.ts', dir, dest)
  run('search-diagnosis.ts', dir, dest)
  run('combined.ts', dir, dest)
  const next = join(dir, 'quantities')
  mkdirSync(next)
  run('prepare.ts', next, '--quantities')
  fit(next)
  run('quantities.ts', dir, next, base, dest)
  run('audit.py', dir, dest)
  console.log('Reports:', dest)
}
if (hash(base) !== fingerprint) throw new Error('Source changed during experiment')
