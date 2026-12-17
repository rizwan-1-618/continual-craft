"""Listwise behavior cloning. Each menu contributes once, regardless of its width."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import numpy as np


def product(a, b):
    # Check the result of every BLAS call as well as the scalar loss.
    result = np.dot(a, b)
    if not np.isfinite(result).all():
        raise FloatingPointError('Invalid matrix product')
    return result


def forward(xs, params):
    h = [xs]
    for w, b in params[:-1]:
        h.append(np.maximum(0, product(h[-1], w) + b))
    return h, (product(h[-1], params[-1][0]) + params[-1][1]).ravel()


def gradients(params, inputs, lengths, labels):
    activations, logits = forward(inputs, params)
    offsets = lengths.cumsum() - lengths
    target = offsets + labels
    shifted = logits - np.repeat(np.maximum.reduceat(logits, offsets), lengths)
    weights = np.exp(shifted)
    denom = np.add.reduceat(weights, offsets)
    loss = (np.log(denom) - shifted[target]).mean()
    hits = (shifted[target] == 0).mean()
    diff = weights / np.repeat(denom, lengths)
    diff[target] -= 1
    delta = diff[:, None] / len(labels)
    grads = []
    for i in reversed(range(len(params))):
        grads.append((product(activations[i].T, delta), delta.sum(axis=0)))
        if i:
            delta = (product(delta, params[i][0].T)) * (activations[i] > 0)
    return loss, hits, grads[::-1]


def train(directory, rows, features, seed, size, mix, epochs, *, name=None, sources=None,
          initial=None, learning_rate=.003):
    rng = np.random.default_rng(seed)
    widths = [len(features), *({'small': [16, 8], 'large': [96, 48]}[size]), 1]
    params = [(rng.normal(0, np.sqrt(2 / d), (d, e)).astype('f'), np.zeros(e, 'f'))
              for d, e in zip(widths, widths[1:])]
    if initial:
        if initial['features'] != features:
            raise ValueError('Wrong feature schema')
        params = [(np.ascontiguousarray(np.array(layer['weights'], 'f').T), np.array(layer['bias'], 'f'))
                  for layer in initial['layers']]
        if [p[0].shape for p in params] != list(zip(widths, widths[1:])):
            raise ValueError('Wrong shape')
    variables = [v for layer in params for v in layer]
    m, v = [[np.zeros_like(p) for p in variables] for _ in range(2)]
    # Fixed number of updates, 96 decisions per batch. The two mixed
    # sizes use the exact same menu sequence at a given seed.
    sampler = np.random.default_rng(seed + 1)
    if sources is None:
        sources = {'production': 44, 'building': 20, 'plancraft': 32} if mix else {'production': 66, 'building': 30}
    if sum(sources.values()) != 96:
        raise ValueError('Expected 96 menus per batch')
    groups = {s: np.flatnonzero([r[2] == s for r in rows]) for s in sources}
    steps = 0
    history = []
    for epoch in range(epochs):
        results = []
        for _ in range(112):
            indices = np.concatenate([sampler.choice(groups[s], n) for s, n in sources.items()])
            batch = [rows[i] for i in indices]
            x = np.concatenate([r[0] for r in batch])
            lengths = np.array([len(r[0]) for r in batch])
            labels = np.array([r[1] for r in batch])
            loss, hits, deriv = gradients(params, x, lengths, labels)
            if not np.isfinite(loss):
                raise ValueError('Non-finite loss')
            results.append((loss, hits))
            steps += 1
            grads = [g for pair in deriv for g in pair]
            norm = np.sqrt(sum(np.square(g).sum() for g in grads))
            rate = learning_rate * (1 - .85 * epoch / epochs)
            for i, (p, g) in enumerate(zip(variables, grads)):
                g = g / max(1., norm / 3.)
                m[i] = .9 * m[i] + .1 * g
                v[i] = .999 * v[i] + .001 * g * g
                p -= rate * (m[i] / (1 - .9 ** steps)) / (np.sqrt(v[i] / (1 - .999 ** steps)) + 1e-8)
        history.append(dict(zip(['loss', 'top_including_ties'], map(float, np.mean(results, axis=0)))))
    layers = [{'weights': w.T.tolist(), 'bias': b.tolist()} for w, b in params]
    if name is None:
        name = f"{size}-{'mixed' if mix else 'local'}-{seed}"
    path = directory / (name + '.net.json')
    path.write_text(json.dumps(dict(features=features, layers=layers, scale=1), separators=(',', ':')) + '\n')
    report = dict(name=name, hidden=widths[1:-1], seed=seed, sources=sources, steps=steps,
                  parameters=sum(p.size for p in variables), history=history,
                  sha256=sha256(path.read_bytes()).hexdigest())
    print(name, steps, report['parameters'], history[0]['loss'], '->', history[-1], flush=True)
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=Path)
    parser.add_argument('--epochs', type=int, default=12)
    parser.add_argument('--seeds', nargs='+', type=int, default=[17])
    args = parser.parse_args()
    d = args.directory
    data = json.loads((d / 'data.json').read_text())
    path = d / 'train.jsonl'
    rows = []
    with path.open() as f:
        for line in f:
            r = json.loads(line)
            rows.append((np.array(r['x'], 'f'), r['y'], r['source']))
    report = dict(numpy=np.__version__, data=sha256(path.read_bytes()).hexdigest(), runs=[])
    if args.epochs <= 0 or (d / 'training.json').exists():
        raise ValueError('Check epochs and use a new run directory')
    for seed in args.seeds:
        for size, mix in [('small', True), ('large', False), ('large', True)]:
            report['runs'].append(train(d, rows, data['features'], seed, size, mix, args.epochs))
    (d / 'training.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    main()
