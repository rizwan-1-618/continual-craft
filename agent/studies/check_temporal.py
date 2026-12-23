"""Paired offline tests. No state or trajectory from here enters the fit."""
import _runtime  # noqa: F401
import itertools
import json
import random
import sys
from pathlib import Path

import torch

from adaptive import Adaptive
from continual import Continual
from network import encode
from scale import read
from temporal import FORMAT
from train_temporal import data, digest, measure


def load(path):
    return json.loads(path.read_text())


def dump(obj):
    return json.dumps(obj, default=lambda a: a.tolist(), allow_nan=False)


class OfflineRoute(Continual):
    # Keep recording visits and adapting the rest of the model.
    def remember(self, c, acquired):
        Adaptive.remember(self, c, acquired)


def choose(model, row, arm):
    model.reset()
    if arm == 'last':
        # A hand-written control with the same 64-visit capacity. Prefer
        # last known success over unseen exits and then over failures.
        def recent(a):
            return next((v['reward'] for v in model.doc['visits'] if v['site'] == row['site']
                         and v['item'] == row['objective']['item'] and v['action'] == a['id']), 0)
        return max(row['candidates'], key=recent)['id']
    scores = model.score(row)
    if arm == 'noRoute':
        for s in scores:
            s['score'] -= s.get('route', 0)
    return max(scores, key=lambda s: s['score'])['id']


def trial(row, won):
    return {**row, 'outcome': 'succeeded' if won else 'failed',
            'after': {**row['before'], 'inventory': {row['objective']['item']: 1} if won else {}}}


def reversals(state, old, new, probes, arm, noise, *, seed=7231, held_out=False):
    # Six permutations, three sites, three goals, eight interleaved attempts.
    # Never supply the correct exit to the agent, even during adaptation.
    rng = random.Random(seed)
    hits = [0] * 16
    delayed = [0, 0]
    n = len(probes[0]['rows'])
    layouts = list(itertools.permutations(range(n)))
    if n == 4:
        original = random.Random(9041).sample(layouts, 6)
        layouts = (random.Random(seed).sample([m for m in layouts if m not in original], 6)
                   if held_out else original)
    for mapping in layouts:
        if arm in ('v5', 'last'):
            model = Adaptive(state, old, learn=True)
        elif arm == 'offlineRoute':
            model = OfflineRoute(state, new, learn=True)
        else:
            model = Continual(state, new, learn=True)
        for phase in range(2):
            def target(i):
                return (mapping[i % 3] + i // 3 + phase * (2 if held_out else 1)) % n

            for repeat in range(8):
                for i in range(9):
                    rows = probes[n*i + rng.randrange(n)]['rows']
                    action = choose(model, rows[0], arm)
                    won = rows[target(i)]['selected'] == action
                    hits[phase*8+repeat] += int(won)
                    executed = next(row for row in rows if row['selected'] == action)
                    model.observe(trial(executed, won != (rng.random() < noise)))
            for i in range(9):
                rows = probes[n*i]['rows']
                delayed[phase] += int(all(choose(model, probes[n*i+r]['rows'][0], arm)
                                          == rows[target(i)]['selected'] for r in range(n)))
        if arm == 'offlineRoute':
            assert model.doc['siteUpdates'] == 0
            assert encode(model.core)['visits.weight_hh_l0'] == new['core']['visits.weight_hh_l0']
        if arm in ('v51', 'noRoute'):
            assert model.doc['siteUpdates'] > 0
            assert encode(model.core)['visits.weight_hh_l0'] != new['core']['visits.weight_hh_l0']
    result = dict(arm=arm, noise=noise, correctByAttempt=hits, attemptsPerRound=54,
                  delayed=delayed, correct=sum(hits), total=16*54)
    print(result, flush=True)
    return result


def main(base, old_dir, out):
    torch.set_num_threads(1)
    fit = load(out/'fit.json')
    assert digest(base/'v3-search.json') == fit['inputs']['v3-search.json']
    assert digest(old_dir/'selected.json') == fit['parent']
    assert digest(out/'selected.json') == fit['sha256']
    state, old, new = load(base/'v3-search.json'), load(old_dir/'selected.json'), load(out/'calibrated.json')
    assert new['format'] == FORMAT
    rows = read(old_dir/'stream.jsonl')
    probes = load(old_dir/'probes.json')
    witness = Continual(state, new)
    reference = Adaptive(state, old)
    before = dump(witness.snapshot())
    previous = None
    for row in rows:
        if row['group'] != previous:
            witness.reset()
            reference.reset()
            previous = row['group']
        scored = witness.score(row)
        for a, b in zip(scored, reference.score(row), strict=True):
            assert abs(a['score'] - a.get('temporal', 0) - b['score']) < 1e-10
        witness.observe(row)
        reference.observe(row)
    assert before == dump(witness.snapshot()) and dump(witness.state) == dump(reference.state)
    val = read(old_dir/'validation.jsonl')
    assert not {int(r['group']) for r in val} & {int(r['group']) for r in rows}
    events = read(out/'validation-events.jsonl')
    result = dict(frozen=len(rows), scale=new['inventoryScale'], calibrated=digest(out/'calibrated.json'))
    for name, model in [('v5', Adaptive(state, old, learn=True)), ('v51', Continual(state, new, learn=True))]:
        core = getattr(model, 'core', None)
        initial = measure(data(val, events, model.net), core)
        previous = None
        for row in rows:
            if previous != row['group']:
                model.reset()
                previous = row['group']
            model.observe(row)
        final = measure(data(val, events, model.net), core)
        report = dict(before=initial, after=final, headUpdates=model.doc['updates'],
                      legacyUpdates=model.state['updates'] - state['updates'])
        if core:
            changed = {k: int(torch.count_nonzero(p - torch.tensor(new['core'][k])))
                       for k, p in core.state_dict().items()}
            for layer in ['fast', 'slow']:
                assert changed[layer + '.weight_hh_l0'] > 0
            report.update(coreUpdates=model.doc['coreUpdates'], changed=changed)
            (out/'adapted-base.json').write_text(dump(model.state) + '\n')
            (out/'adapted-head.json').write_text(dump(model.snapshot()) + '\n')
            clone = Continual(load(out/'adapted-base.json'), load(out/'adapted-head.json'), learn=True)
            model.reset()
            for row in rows[:4]:
                clone.observe(row)
                model.observe(row)
            assert dump(clone.snapshot()) == dump(model.snapshot()) and dump(clone.state) == dump(model.state)
        result[name] = report
        print(name, initial, final, flush=True)
    result['reversals'] = [reversals(state, old, new, probes, arm, noise)
                           for noise in [0., .15] for arm in ['v5', 'noRoute', 'offlineRoute', 'v51', 'last']]
    (out/'learning.json').write_text(json.dumps(result, indent=2) + '\n')


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:4]))
