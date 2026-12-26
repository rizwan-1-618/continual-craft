"""Isolate head retention on fixed menus and location recall on paired probes."""
import _runtime  # noqa: F401
import json
import sys
from pathlib import Path
import torch
from torch.nn import functional as F
from adaptive import Adaptive
from network import logits
from scale import pack, read


def save(path, data):
    path.write_text(json.dumps(data, allow_nan=False, default=lambda x: x.tolist()) + '\n')


@torch.no_grad()
def evaluate(net, data, reference=None):
    x, mask, y = data
    pred = torch.cat([logits(net, x[i:i+128], mask[i:i+128]) for i in range(0, len(y), 128)])
    match = pred.argmax(1) == y
    return dict(correct=int(match.sum()), cases=len(y), ce=F.cross_entropy(pred, y).item(),
                lost=int((reference & ~match).sum()) if reference is not None else 0,
                gained=int((~reference & match).sum()) if reference is not None else 0), match


def junctions(state, head, probes):
    model = Adaptive(state, head, learn=True)
    for probe in probes:
        if probe['rotation'] == 0:
            for row in probe['rows']:
                model.reset()
                model.observe(row)
    assert len(model.doc['visits']) == 27
    model.reset()
    visits = model.doc['visits']
    correct = {}
    for enabled in [False, True]:
        model.doc['visits'] = visits if enabled else []
        count = 0
        for p in probes:
            ctx = p['rows'][0]
            scores = model.score(ctx)
            assert all(model.lookup({**ctx, 'site': 'unseen'}, r['id']) == 0 for r in scores)
            assert all(model.lookup({**ctx, 'objective': {'item': 'unseen'}}, r['id']) == 0 for r in scores)
            count += max(scores, key=lambda r: r['score'])['id'] == p['correct']
        correct['withVisits' if enabled else 'withoutVisits'] = count
    return dict(**correct, cases=len(probes), sites=3, goals=3, rotations=3)


def main(base, out):
    torch.set_num_threads(1)
    head = json.loads((out/'selected.json').read_text())
    state = json.loads((base/'v3-search.json').read_text())
    rows, val = read(out/'stream.jsonl'), read(out/'validation.jsonl')
    groups = set(r['group'] for r in rows)
    assert len(groups) == 24 and not groups.intersection(r['group'] for r in val)
    data = pack(val)
    start = Adaptive(state, head)
    before, match = evaluate(start.net, data)
    report = dict(episodes=len(groups), transitions=len(rows), before=before,
                  junctions=junctions(state, head, json.loads((out/'probes.json').read_text())))
    for protection in [False, True]:
        arm = 'protected' if protection else 'unprotected'
        model = Adaptive(state, head, learn=True, protection=protection)
        group = None
        for row in rows:
            if group != row['group']:
                model.reset()
                group = row['group']
            model.observe(row)
        after, _ = evaluate(model.net, data, match)
        changes = {}
        for k, p in model.net.state_dict().items():
            delta = p - start.net.state_dict()[k]
            changes[k] = dict(changed=int(torch.count_nonzero(delta)), total=p.numel(),
                              l2=delta.norm().item())
            if k.endswith('.weight'):
                assert changes[k]['changed'] > 0
        assert model.state['updates'] - state['updates'] == len(rows)
        assert len(model.doc['replay']) == 64
        report[arm] = dict(validation=after, changes=changes, updates=model.doc['updates'],
                           legacyUpdates=len(rows), replay=len(model.doc['replay']))
        save(out/f'{arm}-base.json', model.state)
        save(out/f'{arm}-head.json', model.snapshot())
        # Resume at an episode boundary. The next update must match bit for bit.
        resumed = Adaptive(json.loads((out/f'{arm}-base.json').read_text()),
                           json.loads((out/f'{arm}-head.json').read_text()), learn=True, protection=protection)
        model.reset()
        for test in (model, resumed):
            test.observe(rows[0])
        assert model.snapshot() == resumed.snapshot()
        assert json.dumps(model.state, default=lambda x: x.tolist()) == json.dumps(
            resumed.state, default=lambda x: x.tolist())
    save(out/'continual.json', report)
    print(report)


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:3]))
