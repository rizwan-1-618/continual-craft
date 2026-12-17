import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { rank } from '../../src/generalist.ts'
import { readOnlineCheckpoint } from '../../src/online-learner.ts'
import type { Example } from './inventory.ts'

const dir = process.argv[2]
const net = readOnlineCheckpoint(join(dir, 'candidate.json')).ranker!
const x = readFileSync(join(dir, 'train.jsonl'), 'utf8').trimEnd().split('\n').filter((_, i) => i % 101 === 0)
  .flatMap(line => (JSON.parse(line) as Example).x)
writeFileSync(join(dir, 'inference.json'), JSON.stringify({ x, scores: x.map(row => rank(net, row)) }))
