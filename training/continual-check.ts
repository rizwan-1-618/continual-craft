// Offline checks only. Keep fitted files and previous reports immutable.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
if (args.length !== 3) throw Error('Usage: npm run test:continual -- BASE_DIR V5_DIR V51_DIR')
const [base, v5, v51] = args.map(p => resolve(p))
const python = process.env.CRAFT_PYTHON ?? resolve('.venv/bin/python')
mkdirSync('.benchmark', { recursive: true })
const out = mkdtempSync('.benchmark/continual-')
console.log('Writing fresh reports to', out)
function run(program: string, ...args: string[]) {
  execFileSync(program, args, { stdio: 'inherit' })
}
run(python, '-B', '-m', 'unittest', 'discover', '-s', 'agent/tests', '-p', 'test_*.py')
run(process.execPath, 'training/v5-check.ts', v5)
run(process.execPath, 'training/v5-check.ts', v51, '--candidate')
run(process.execPath, 'training/v5-parity.ts', base, out)
const initial = join(base, 'v3-search.json')
run(python, '-B', 'agent/studies/check_masks.py', initial, v5, v51, join(out, 'mask-retention.json'))
run(python, '-B', 'agent/studies/route_recheck.py', initial, join(v5, 'selected.json'),
  join(v51, 'candidate.json'), join(v51, 'four.json'), join(out, 'route-recheck.json'))
console.log('Completed offline checks in', out)
