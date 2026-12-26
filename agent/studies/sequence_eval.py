"""Offline paired trajectories. Never reveal a correct exit to a policy."""
import _runtime  # noqa: F401
from collections import deque
import json
import random
import statistics
import sys
from pathlib import Path

import torch

from belief import posterior
from check_temporal import choose, load, trial
from continual import Continual
from legacy import DIRECTIONS
from sequence_policy import SequencePolicy
from train_temporal import digest

ARMS = ('v51', 'fixed', 'v52', 'last', 'bayes')
SCENES = ('clean', 'noisy', 'stationary', 'multiple')
SEEDS = range(41001, 41009)


def schedules(seed, scene):
    rng = random.Random(seed)
    schedules = []
    for index in range(6):
        noise = (0. if index % 2 == 0 else .28) if scene == 'mixed' else (0. if scene == 'clean' else .15)
        switches = {rng.randrange(7, 12), rng.randrange(15, 20)} if scene != 'stationary' else set()
        productive = set(rng.sample(DIRECTIONS, 2 if scene == 'multiple' else 1))
        steps = []
        for k in range(24):
            if k in switches:
                new = rng.choice(sorted(set(DIRECTIONS) - productive))
                productive.remove(rng.choice(sorted(productive)))
                productive.add(new)
            steps.append((frozenset(productive), rng.randrange(4), rng.random() < noise,
                          any(0 <= k - s < 3 for s in switches)))
        schedules.append(steps)
    return schedules


def rule(memory, key, ids, arm):
    past = [(a, won) for pair, a, won in memory if pair == key]
    if arm == 'last':
        latest = {a: 1 if won else -1 for a, won in past}
        return max(ids, key=lambda a: latest.get(a, 0))
    belief = {a: 1 / len(ids) for a in ids}
    for a, won in past:
        likelihood = {b: p * (.9 if (a == b) == won else .1) for b, p in belief.items()}
        total = sum(likelihood.values())
        for b in ids:
            p = likelihood[b] / total
            belief[b] = .9 * p + .1 * (1 - p) / (len(ids) - 1)
    return max(ids, key=belief.get)


def run_world(state, parent, head, menus, arm, scene, seed):
    if arm == 'v51':
        policy = Continual(state, parent, learn=True)
    elif arm in ('local', 'pooled'):
        policy = SequencePolicy(state, dict(head, belief=arm), learn=True)
    elif arm in ('fixed', 'v52'):
        policy = SequencePolicy(state, head, learn=True, adapt_sequence=arm == 'v52')
    else:
        policy = None
    memory = deque(maxlen=64)
    visits = deque(maxlen=64)
    schedules_by_key = schedules(seed, scene)
    hits = [0] * 24
    early = opportunities = 0

    def select(key, rotation):
        rows = menus[4 * key + rotation]['rows']
        c = rows[0]
        if policy:
            # Independent visits. Transient action state must not cross keys.
            selected = choose(policy, c, arm)
        elif arm == 'posterior':
            ids = [a['id'] for a in c['candidates']]
            estimates = posterior(list(visits), c['site'], c['objective']['item'], ids, True)
            selected = ids[estimates.index(max(estimates))] if estimates else ids[0]
        else:
            selected = rule(memory, key, [a['id'] for a in c['candidates']], arm)
        return next(r for r in rows if r['selected'] == selected)

    for i in range(24):
        for key, steps in enumerate(schedules_by_key):
            good, rotation, flip, recent = steps[i]
            row = select(key, rotation)
            hit = row['selected'] in good
            hits[i] += hit
            early += hit and recent
            opportunities += recent
            if policy:
                policy.observe(trial(row, hit != flip))
            else:
                memory.append((key, row['selected'], hit != flip))
                visits.appendleft(dict(site=row['site'], item=row['objective']['item'],
                                       action=row['selected'], reward=1 if hit != flip else -1))
    recall = sum(all(select(k, r)['selected'] in steps[-1][0] for r in range(4))
                 for k, steps in enumerate(schedules_by_key))
    updates = policy.doc.get('sequenceUpdates', 0) if policy else 0
    assert (updates > 0) == (arm in ('v52', 'local', 'pooled'))
    return dict(seed=seed, hits=sum(hits), attempts=144, early=early, earlyAttempts=opportunities,
                delayed=recall, keys=6, sequenceUpdates=updates, byRound=hits)


def summarize(rows):
    return {k: sum(r[k] for r in rows) for k in ('hits', 'attempts', 'early', 'earlyAttempts',
                                                 'delayed', 'keys', 'sequenceUpdates')}


def main(base, parent, probes, folder, *, compare=False):
    torch.set_num_threads(1)
    fit = load(folder/'fit.json')
    assert digest(parent) == fit['parent'] and digest(folder/'candidate.json') == fit['candidate']
    state, v51, head, menus = map(load, (base, parent, folder/'candidate.json', probes))
    assert len({(menus[i]['rows'][0]['site'], menus[i]['rows'][0]['objective']['item'])
                for i in range(0, 24, 4)}) == 6
    seeds, arms, scenes = SEEDS, ARMS, SCENES
    target = 'v52'
    if compare:
        seeds, scenes = range(52001, 52009), (*SCENES, 'mixed')
        arms = ('v51', 'v52', 'local', 'pooled', 'posterior', 'bayes', 'last')
        target = 'pooled'
        for menu in menus:
            for row in menu['rows']:
                cell = int(row['site'].split('-')[-1])
                row['site'] = f'simulation/overworld/{cell}/10/0'
    results = {}
    for scene in scenes:
        results[scene] = {}
        for arm in arms:
            rows = [run_world(state, v51, head, menus, arm, scene, seed) for seed in seeds]
            total = summarize(rows)
            results[scene][arm] = dict(total=total, worlds=rows)
            print(scene, arm, total, flush=True)
        diffs = [a['hits'] - b['hits'] for a, b in zip(results[scene][target]['worlds'],
                                                      results[scene]['v51']['worlds'], strict=True)]
        results[scene]['paired'] = dict(differences=diffs, mean=statistics.mean(diffs),
                                        worldSD=statistics.stdev(diffs))
    inputs = {p.name: digest(p) for p in (base, parent, probes, folder/'candidate.json')}
    (folder/('belief.json' if compare else 'routes.json')).write_text(json.dumps(dict(inputs=inputs, results=results),
                                                separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:5]), compare='--belief' in sys.argv[5:])
