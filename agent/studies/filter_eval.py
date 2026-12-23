"""Many-seed paired route comparison for V5.3. Never reveal a correct exit to a policy.

  python agent/studies/filter_eval.py BASE V51_HEAD V52_HEAD PROBES OUT.json [--seeds 61001 200] [--workers 8] [--arms v51,filter]

Every arm faces the same hidden schedules, menu rotations, feedback noise and
blockages. Each policy sees only the outcomes of its own choices. Differences
are paired by world and summarized with a bootstrap over worlds.
"""
import _runtime  # noqa: F401
from collections import deque
import json
import multiprocessing
import random
import sys
from pathlib import Path

import torch

from check_temporal import choose, load, trial
from continual import Continual
from filter_policy import FilterPolicy
from make_filter import build
from sequence_eval import rule, schedules
from sequence_policy import SequencePolicy
from train_temporal import digest

ARMS = ('v51', 'v52', 'v52Frozen', 'pooled', 'bayes64', 'last', 'filter', 'filterBinary', 'thompson', 'tempered')
SCENES = ('clean', 'noisy', 'stationary', 'multiple', 'mixed', 'blocked', 'walled', 'crowded')
ATTEMPTS = 24


def plan(seed, scene):
    """Per key: a list of (productive exits, menu rotation, flipped feedback, early window, blocked exits)."""
    rng = random.Random(seed * 7919 + 13)
    if scene == 'crowded':
        # Eighteen interleaved keys. A shared 64-visit queue holds under four visits each.
        keys = [s for part in range(3) for s in schedules(seed + 100000 * (part + 1), 'noisy')]
    else:
        keys = schedules(seed, {'blocked': 'clean', 'walled': 'multiple'}.get(scene, scene))
    out = []
    for steps in keys:
        wall = rng.randrange(4)
        rows = []
        for good, rotation, flip, recent in steps:
            if scene == 'blocked':
                # A fifth of all walks fail for reasons unrelated to the resource.
                closed = frozenset(range(4)) if rng.random() < .2 else frozenset()
            elif scene == 'walled':
                closed = frozenset([wall])
            else:
                closed = frozenset()
            rows.append((good, rotation, flip, recent, closed))
        out.append(rows)
    return out


def make_policy(arm, state, v51, v52):
    if arm == 'v51':
        return Continual(state, v51, learn=True)
    if arm in ('v52', 'v52Frozen'):
        return SequencePolicy(state, v52, learn=True, adapt_sequence=arm == 'v52')
    if arm == 'pooled':
        return SequencePolicy(state, dict(v52, belief='pooled'), learn=True)
    if arm in ('filter', 'filterBinary', 'thompson', 'tempered'):
        options = dict(choice='greedy' if arm.startswith('filter') else 'thompson',
                       outcomes='binary' if arm == 'filterBinary' else 'split',
                       sharpness=4. if arm == 'tempered' else 1.)
        return FilterPolicy(state, build(v51, options), learn=True)
    return None


def run_world(state, v51, v52, menus, arm, scene, seed):
    from legacy import DIRECTIONS
    policy = make_policy(arm, state, v51, v52)
    memory = deque(maxlen=64)
    world = plan(seed, scene)
    hits = early = opportunities = possible = 0

    def select(k, rotation):
        rows = menus[k][rotation]
        c = rows[0]
        if policy:
            selected = choose(policy, c, arm)
        else:
            selected = rule(memory, k, [a['id'] for a in c['candidates']], 'last' if arm == 'last' else 'bayes')
        return next(r for r in rows if r['selected'] == selected)

    for i in range(ATTEMPTS):
        for k, steps in enumerate(world):
            good, rotation, flip, recent, closed = steps[i]
            row = select(k, rotation)
            heading = DIRECTIONS.index(row['selected'])
            blocked = heading in closed
            hit = row['selected'] in good and not blocked
            possible += any(DIRECTIONS.index(a) not in closed for a in good)
            hits += hit
            early += hit and recent
            opportunities += recent
            seen = hit != flip and not blocked
            if policy:
                observation = trial(row, seen)
                if not seen and not blocked:
                    observation['search'] = 'empty'
                policy.observe(observation)
            else:
                memory.append((k, row['selected'], seen))
    recall = sum(all(select(k, r)['selected'] in steps[-1][0] for r in range(4)) for k, steps in enumerate(world))
    return dict(seed=seed, hits=hits, attempts=ATTEMPTS * len(world), possible=possible, early=early,
                earlyAttempts=opportunities, delayed=recall, keys=len(world))


def job(args):
    paths, scene, seed, arms = args
    torch.set_num_threads(1)
    state, v51, v52, probes = map(load, paths)
    # Eighteen distinct keys in one world and dimension. The menu features
    # carry no site identity, so reused probe menus stay valid inputs.
    menus = []
    for k in range(18):
        rotations = []
        for r in range(4):
            rows = [dict(row, site=f'simulation/overworld/{k}/10/0') for row in probes[4 * (k % 9) + r]['rows']]
            rotations.append(rows)
        menus.append(rotations)
    return scene, seed, {arm: run_world(state, v51, v52, menus, arm, scene, seed) for arm in arms}


def interval(diffs, rng):
    n = len(diffs)
    means = sorted(sum(rng.choices(diffs, k=n)) / n for _ in range(10000))
    return [means[249], means[9749]]


def main(base, v51, v52, probes, out, *, first=61001, count=200, workers=8, arms=None):
    global ARMS
    ARMS = tuple(arms.split(',')) if arms else ARMS
    paths = [Path(p) for p in (base, v51, v52, probes)]
    seeds = range(first, first + count)
    jobs = [(paths, scene, seed, ARMS) for scene in SCENES for seed in seeds]
    worlds = {scene: {arm: [] for arm in ARMS} for scene in SCENES}
    with multiprocessing.get_context('spawn').Pool(workers) as pool:
        for n, (scene, seed, rows) in enumerate(pool.imap(job, jobs, chunksize=2), 1):
            for arm, row in rows.items():
                worlds[scene][arm].append(row)
            if n % count == 0:
                print(scene, {arm: sum(r['hits'] for r in worlds[scene][arm]) for arm in ARMS}, flush=True)
    rng = random.Random(5303)
    results = {}
    for scene in SCENES:
        results[scene] = {}
        reference = worlds[scene]['v51']
        for arm in ARMS:
            rows = worlds[scene][arm]
            total = {k: sum(r[k] for r in rows) for k in ('hits', 'attempts', 'possible', 'early', 'earlyAttempts',
                                                          'delayed', 'keys')}
            diffs = [a['hits'] - b['hits'] for a, b in zip(rows, reference, strict=True)]
            results[scene][arm] = dict(total=total, meanDifference=sum(diffs) / len(diffs),
                                       interval95=interval(diffs, rng) if arm != 'v51' else [0, 0],
                                       worldsBetter=sum(d > 0 for d in diffs), worldsWorse=sum(d < 0 for d in diffs),
                                       hitsByWorld=[r['hits'] for r in rows])
    Path(out).write_text(json.dumps(dict(inputs={p.name: digest(p) for p in paths}, seeds=[first, count],
                                         arms=ARMS, scenes=SCENES, results=results), separators=(',', ':')) + '\n')


if __name__ == '__main__':
    argv = sys.argv[1:]
    options = {}
    if '--seeds' in argv:
        i = argv.index('--seeds')
        options.update(first=int(argv[i + 1]), count=int(argv[i + 2]))
        del argv[i:i + 3]
    if '--workers' in argv:
        i = argv.index('--workers')
        options['workers'] = int(argv[i + 1])
        del argv[i:i + 2]
    if '--arms' in argv:
        i = argv.index('--arms')
        options['arms'] = argv[i + 1]
        del argv[i:i + 2]
    main(*argv[:5], **options)
