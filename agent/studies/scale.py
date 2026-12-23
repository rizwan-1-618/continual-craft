"""Run from project root. Test and live results are never inputs to selection."""
import _runtime  # noqa: F401
import hashlib
import json
import statistics
import sys
import time
from pathlib import Path
import numpy as np
import torch
from torch.nn import functional as F
from network import network, encode, logits


def read(path):
    with path.open() as f:
        return [json.loads(line) for line in f]


def pack(rows):
    n = max(len(r['x']) for r in rows)
    x = np.zeros((len(rows), n, 44), np.float32)
    for i, r in enumerate(rows):
        x[i, :len(r['x'])] = r['x']
    mask = np.arange(n) < np.array([len(r['x']) for r in rows])[:, None]
    y = np.array([r['y'] for r in rows], np.int64)
    if not mask[np.arange(len(rows)), y].all() or not np.isfinite(x).all():
        raise ValueError('Invalid training batch')
    return tuple(map(torch.from_numpy, (x, mask, y)))


def benchmark(width, batch, device):
    torch.manual_seed(17)
    model = network(width).to(device)
    x, mask, y = [t.to(device) for t in batch]
    optimizer = torch.optim.Adam(model.parameters(), lr=.001)
    def sync():
        if device == 'mps':
            torch.mps.synchronize()
    def step():
        optimizer.zero_grad(set_to_none=True)
        loss = F.cross_entropy(logits(model, x, mask), y)
        loss.backward()
        optimizer.step()
        return loss
    for _ in range(8):
        step()
    sync()
    times = []
    for _ in range(5):
        t = time.perf_counter()
        for _ in range(10):
            loss = step()
        sync()
        times.append((time.perf_counter() - t) * 100)
    if not torch.isfinite(loss).item():
        raise ValueError('Non-finite device loss')
    return dict(device=device, width=width, ms=statistics.median(times), samples=times, loss=loss.item())


def main():
    base, output = map(Path, sys.argv[1:3])
    torch.set_num_threads(3)
    rows = read(base/'train.jsonl') + read(base/'search.jsonl')
    val = read(output/'validation.jsonl')
    assert not {str(r['group']) for r in val} & {str(r['group']) for r in rows}
    features = json.loads((base/'data.json').read_text())['features']
    widths = [90, 268, 400, 660]
    if '--devices' in sys.argv:
        batch = pack(rows[4300:4396])
        devices = ['cpu'] + (['mps'] if torch.backends.mps.is_available() else [])
        scores = [benchmark(w, batch, d) for w in widths for d in devices]
        print([(r['width'], r['device'], round(r['ms'], 3)) for r in scores])
        (output/'devices.json').write_text(json.dumps(dict(torch=torch.__version__, batch=list(batch[0].shape),
                                                          threads=torch.get_num_threads(), results=scores), indent=2))
        return
    weights = dict(production=32, building=16, plancraft=24, search=12, correction=12)
    rng = np.random.default_rng(17)
    batches = np.hstack([rng.choice([i for i, r in enumerate(rows) if r['source'] == s], (672, n))
                         for s, n in weights.items()])
    vx, vm, vy = pack(val)
    x, mask, y = pack(rows)
    results = []
    for w in widths:
        torch.manual_seed(17)
        model = network(w)
        optimizer = torch.optim.Adam(model.parameters(), lr=.003)
        start = time.perf_counter()
        for i, ids in enumerate(batches):
            optimizer.param_groups[0]['lr'] = .003 * (1 - .85 * i / len(batches))
            optimizer.zero_grad(set_to_none=True)
            size = int(mask[ids].sum(1).max())
            scores = logits(model, x[ids, :size], mask[ids, :size])
            loss = F.cross_entropy(scores, y[ids])
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 3., error_if_nonfinite=True)
            optimizer.step()
        elapsed = time.perf_counter() - start
        with torch.no_grad():
            pred = torch.cat([logits(model, vx[i:i+128], vm[i:i+128]) for i in range(0, len(val), 128)])
            ce = F.cross_entropy(pred, vy).item()
            correct = int((pred.argmax(1) == vy).sum())
        record = dict(width=w, parameters=sum(p.numel() for p in model.parameters()) + 1704,
                      seconds=elapsed, val_loss=ce, correct=correct, decisions=len(val))
        print(record, flush=True)
        results.append(record)
        # Fixed teacher anchors, sampled from training only.
        anchors = [dict(x=rows[i]['x'], y=rows[i]['y']) for i in batches[0]]
        doc = dict(format='craft-v5', width=w, features=features, parameters=encode(model),
                   anchors=anchors, updates=0, replay=[], visits=[])
        (output/f'{w}.json').write_text(json.dumps(doc, allow_nan=False, separators=(',', ':')) + '\n')
    best = min(results, key=lambda r: (r['val_loss'], r['parameters']))
    raw = (output/f"{best['width']}.json").read_bytes()
    (output/'selected.json').write_bytes(raw)
    report = dict(training=len(rows), steps=len(batches), seed=17, sources=weights,
                  batches=hashlib.sha256(batches.tobytes()).hexdigest(), selected=best['width'],
                  sha256=hashlib.sha256(raw).hexdigest(), results=results)
    (output/'scaling.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    main()
