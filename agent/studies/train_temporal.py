"""Fit only the extension, with a frozen copy of the trained V5 menu scorer."""
import _runtime  # noqa: F401
from collections import Counter, defaultdict, deque
from pathlib import Path
import hashlib
import json
import sys
import torch
from torch.nn import functional as F
from network import encode, restore, logits
from scale import pack, read
from temporal import FORMAT, WINDOW, Temporal, window


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def attach(rows, events):
    by_group = defaultdict(deque)
    for row in events:
        by_group[row['group']].append(row)
    history = []
    previous = None
    traces, labels = [], []
    for row in rows:
        group = str(row['group'])
        if row.get('source') == 'correction':
            # Off-trajectory corrective labels have no associated observation.
            traces.append(window([]))
            labels.append([-1.] * 3)
            continue
        if row.get('source') == 'plancraft':
            segment = (group,)
            feedback = [0, 1 - int(row['x'][row['y']][9]), 0]
        else:
            event = by_group[group].popleft()
            assert event['x'] == row['x'] and event['y'] == row['y']
            segment = (group, *event['segment'])
            feedback = event['feedback']
        if previous != segment:
            history = []
        previous = segment
        traces.append(window(history))
        labels.append(feedback)
        history.append(row['x'][row['y']] + feedback + [1])
    assert not any(by_group.values())
    return torch.tensor(traces, dtype=torch.float32), torch.tensor(labels, dtype=torch.float32)


def data(rows, events, head):
    h, feedback = attach(rows, events)
    x, mask, y = pack(rows)
    with torch.no_grad():
        base = torch.cat([logits(head, x[i:i+96], mask[i:i+96]) for i in range(0, len(y), 96)])
    return x, y, base, h, feedback


def junctions(path):
    rows = read(path)
    x = torch.zeros(len(rows), 4, 5)
    mask = torch.zeros(len(rows), 4, dtype=torch.bool)
    for i, row in enumerate(rows):
        for j, a in enumerate(row['x']):
            x[i, j] = torch.tensor([*reversed(a[1:5]), a[7]])
            mask[i, j] = True
    return x, mask, torch.tensor([r['y'] for r in rows])


@torch.no_grad()
def measure(data, net=None, blank=False):
    x, y, base, h, _ = data
    pred = base
    if net is not None:
        history = torch.zeros_like(h) if blank else h
        pred = base + torch.cat([net(x[i:i+96], history[i:i+96])[0] for i in range(0, len(y), 96)])
    return dict(correct=int((pred.argmax(1) == y).sum()), decisions=len(y),
                loss=F.cross_entropy(pred, y).item())


def main(base, v5, out):
    torch.set_num_threads(3)
    torch.manual_seed(17)
    path = out/'selected.json'
    if path.exists():
        raise FileExistsError('Supply a new run folder')
    doc = json.loads((v5/'selected.json').read_text())
    assert digest(v5/'selected.json') == json.loads((v5/'scaling.json').read_text())['sha256']
    assert doc['features'] == json.loads((base/'data.json').read_text())['features']
    head = restore(doc).eval()
    rows = read(base/'train.jsonl') + read(base/'search.jsonl')
    val = read(v5/'validation.jsonl')
    assert not {str(r['group']) for r in rows} & {str(r['group']) for r in val}
    x, y, scores, h, feedback = data(rows, read(out/'train-events.jsonl'), head)
    valid = data(val, read(out/'validation-events.jsonl'), head)
    rx, mask, ry = junctions(base/'junction.jsonl')
    model = Temporal()
    init = {k: p.detach().clone() for k, p in model.named_parameters()}
    optimizer = torch.optim.AdamW(model.parameters(), lr=.002)
    log = []
    generator = torch.Generator().manual_seed(17)
    best = float('inf')
    for epoch in range(1, 13):
        optimizer.param_groups[0]['lr'] = .002 * (.87 ** (epoch - 1))
        for ids in torch.randperm(len(rows), generator=generator).split(96):
            routes = torch.randint(len(ry), (128,), generator=generator)
            optimizer.zero_grad(set_to_none=True)
            residual, aux = model(x[ids], h[ids])
            selected = aux[torch.arange(len(ids)), y[ids]]
            observed = feedback[ids] >= 0
            forecast = F.binary_cross_entropy_with_logits(selected[observed], feedback[ids][observed])
            policy = F.cross_entropy(scores[ids] + residual, y[ids])
            route = model.route(rx[routes]).masked_fill(~mask[routes], -1e9)
            loss = policy + .15 * forecast + .3 * F.cross_entropy(route, ry[routes])
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 2., error_if_nonfinite=True)
            optimizer.step()
        check = dict(epoch=epoch, **measure(valid, model))
        print(check, flush=True)
        log.append(check)
        if check['loss'] < best:
            best = check['loss']
            selected_epoch = epoch
            weights = encode(model)
    model.load_state_dict({k: torch.tensor(v) for k, v in weights.items()})
    changed = {k: int(torch.count_nonzero(v - init[k])) for k, v in model.named_parameters()}
    assert all(changed.values())
    count = sum(p.numel() for p in model.parameters())
    new = dict(doc, format=FORMAT, core=weights, window=WINDOW, coreUpdates=0, siteUpdates=0)
    path.write_text(json.dumps(new, allow_nan=False, separators=(',', ':')) + '\n')
    files = [base/n for n in ['train.jsonl', 'search.jsonl', 'junction.jsonl', 'v3-search.json']]
    files += [v5/'validation.jsonl', out/'train-events.jsonl', out/'validation-events.jsonl']
    result = dict(seed=17, torch=torch.__version__, rows=Counter(r['source'] for r in rows), junctions=len(ry),
                  inputs={p.name: digest(p) for p in files}, parent=digest(v5/'selected.json'), sha256=digest(path),
                  extension=count, continual=count + 1704, total=count + 1704 + sum(p.numel() for p in head.parameters()),
                  changed=changed, baseline=measure(valid), blankHistory=measure(valid, model, True),
                  selected=selected_epoch, epochs=log)
    (out/'fit.json').write_text(json.dumps(result, indent=2) + '\n')
    print(result['continual'], result['total'], result['selected'], result['blankHistory'])


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:4]))
