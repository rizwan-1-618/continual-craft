"""Replay the Paper site study and check sensitivity to compass assignments offline.

  python agent/studies/check_live_routes.py SESSION BASE V51_HEAD V52_HEAD [V53_HEAD [V53_BINARY_HEAD]] [--simulate]
"""
import _runtime  # noqa: F401
from collections import deque
from itertools import permutations
import json
from pathlib import Path
import re
import subprocess
import sys

import torch

from belief import posterior
from continual import Continual
from filter_policy import FilterPolicy
from legacy import DIRECTIONS
from sequence_policy import SequencePolicy
from train_temporal import digest

# Use the actual bridge for the model inputs. No outcome or position of the
# dropped items enters the menu. Every heading was legal on this course.
ENCODE = """
import {wire} from './src/python-bridge.ts'
import {readFileSync} from 'node:fs'
const rows = JSON.parse(readFileSync(0, 'utf8'))
console.log(JSON.stringify(rows.map(({context, site}) => ({
  ...wire(context, site), eligible: context.candidates.map(c => c.id)
}))))
"""


def run(arm, order, state, parent, candidate, contexts, schedule, filter_head=None, binary_head=None):
    if arm == 'V51':
        policy = Continual(state, parent, learn=True)
    elif arm == 'V53':
        policy = FilterPolicy(state, filter_head, learn=True)
    elif arm == 'V53binary':
        policy = FilterPolicy(state, binary_head, learn=True)
    elif arm == 'posterior':
        policy = None
    else:
        policy = SequencePolicy(state, dict(candidate, belief='pooled' if arm == 'pooled' else 'off'),
                                learn=True, recall=arm != 'noRecall')
    memory = deque(maxlen=64)
    results = []
    for c, step in zip(contexts, schedule, strict=True):
        ids = c['eligible']
        if policy:
            policy.reset()
            scores = policy.score(c)
            action = max(scores, key=lambda r: r['score'])['id']
        else:
            probs = posterior(list(memory), c['site'], c['objective']['item'], ids, True)
            action = ids[probs.index(max(probs))] if probs else ids[0]
        direction = DIRECTIONS.index(action)
        # Walls are physical and keep their recorded headings.
        walled = direction in step.get('closed', [])
        hit = direction in [order[i] for i in step['stocked']] and not walled
        item = c['objective']['item']
        if policy:
            after = dict(c['before'], inventory={item: 1} if hit else {})
            policy.observe(dict(c, selected=action, after=after, outcome='succeeded' if hit else 'failed',
                                **({} if hit or walled else dict(search='empty'))))
        else:
            memory.appendleft(dict(site=c['site'], item=item, action=action, reward=1 if hit else -1))
        results.append((direction, int(hit)))
    return results


def main(folder, base, parent, candidate, filter_path=None, binary_path=None, *, simulate):
    torch.set_num_threads(1)
    plan = json.loads((folder/'plan.json').read_text())
    paths = [p for p in (base, parent, candidate, filter_path, binary_path) if p]
    assert plan['initial'] == [digest(p) for p in paths]
    assert plan['directions'] == DIRECTIONS
    models = [json.loads(p.read_text()) for p in paths[:3]]
    filter_head = json.loads(filter_path.read_text()) if filter_path else None
    binary_head = json.loads(binary_path.read_text()) if binary_path else None
    blocks = plan.get('blocks', False)
    assert blocks == (plan['arms'] == ['V51', 'V53', 'V53binary']) == bool(binary_path)
    log = folder/'attempts.jsonl'
    recorded = [json.loads(line) for line in log.read_text().splitlines()]
    schedule = plan['schedule']
    n = len(schedule)
    assert n == 64 and len(recorded) >= n
    inputs = [{k: r[k] for k in ('context', 'site')} for r in recorded[:n]]
    contexts = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', ENCODE],
                                                 input=json.dumps(inputs), text=True))
    if simulate:
        assert plan['arms'] in (['V51', 'V52', 'pooled'], ['V51', 'V53']) and not blocks
        # Change the useful directions only. The menu order and the three
        # empty visits stay fixed. These are correlated sensitivity checks.
        checks = []
        for order in permutations(range(4)):
            row = dict(order=order)
            for arm in (*plan['arms'], 'posterior', 'noRecall'):
                choices = run(arm, order, *models, contexts, schedule, filter_head)
                row[arm] = sum(hit for _, hit in choices)
            print(row, flush=True)
            checks.append(row)
        report = dict(plan=digest(folder/'plan.json'), attempts=n, permutations=checks)
        (folder/'permutations.json').write_text(json.dumps(report, indent=2) + '\n')
        return

    assert len(recorded) == len(plan['arms']) * n
    paper = (folder/'paper.log').read_text()
    assert 'Default game type: SURVIVAL' in paper and 'Stopping server' in paper
    # Each turn asks Paper for hotbar and other inventory counts twice.
    # Ignore the earlier chunk-load checks before the first teleport.
    turns = paper.split('Teleported CLA_Routes to ')[1:]
    for turn, row in zip(turns, recorded, strict=True):
        assert turn.count('Summoned new Oak Log') == len(set(row['stocked']) - set(row.get('closed', [])))
        counts = re.findall(r'INFO\]: Test (?:failed|passed\. Count: (\d+))', turn)
        before_hotbar, before_inventory, hotbar, inventory = [int(n or 0) for n in counts]
        assert before_hotbar + before_inventory == 0
        assert hotbar + inventory == row['gained']
    results = json.loads((folder/'results.json').read_text())
    assert len(results) == len(plan['arms'])
    report = dict(plan=digest(folder/'plan.json'), attempts=digest(log), paper=digest(folder/'paper.log'),
                  inputs=plan['initial'], directions=DIRECTIONS, arms={})
    for i, arm in enumerate(plan['arms']):
        actual = recorded[i*n:(i+1)*n]
        choices = run(arm, range(4), *models, contexts, schedule, filter_head, binary_head)
        changed = 0
        for j, (record, step, (heading, hit)) in enumerate(zip(actual, schedule, choices, strict=True)):
            assert record['arm'] == arm and all(record[k] == v for k, v in inputs[j].items())
            assert all(record[k] == step[k] for k in ['round', 'index', 'stocked'])
            assert record['selected'] == DIRECTIONS[heading] and record['gained'] == hit == record['onTarget']
            assert record.get('blocked', False) == (heading in step.get('closed', []))
            rows = record['rows']
            assert [r['id'] for r in rows] == contexts[j]['eligible'] and all(r['eligible'] for r in rows)
            assert all(r['recall'] == 0 for r in rows)
            assert all(('route' in r) == (j >= 4 and arm != 'noRecall') for r in rows)
            assert max(rows, key=lambda r: r['score'])['id'] == record['selected']
            raw = max(rows, key=lambda r: r['score'] - r.get('route', 0))
            changed += raw['id'] != record['selected']
        counts = results[i]
        # The filter also records the first visit to each site.
        assert counts['arm'] == arm and counts['updates'] == (n if arm.startswith('V53') else n - 4)
        assert counts['pickups'] == counts['targets'] == sum(hit for _, hit in choices)
        blocked = sum(r.get('blocked', False) for r in actual)
        sites = {}
        for index, course in enumerate(plan['courses']):
            visits = actual[index::4]
            sites[course['kind']] = dict(choices=[DIRECTIONS.index(r['selected']) for r in visits],
                                         pickups=[r['gained'] for r in visits])
        report['arms'][arm] = dict(**counts, changedByRouteTerm=changed, **(dict(blocked=blocked) if blocks else {}), sites=sites)
        print(arm, counts['pickups'], 'pickups,', changed, 'choices changed by route term')
    (folder/'audit.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--simulate']
    main(*map(Path, args[:6]), simulate='--simulate' in sys.argv[1:])
