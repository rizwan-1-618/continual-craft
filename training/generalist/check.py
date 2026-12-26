"""Run numerical gradient checks and, optionally, independent inference checks."""
import json
from pathlib import Path
import sys
import numpy as np
from train import gradients


def gradient_check():
    rng = np.random.default_rng(2026)
    lengths = np.array([4, 2, 3])
    labels = np.array([3, 0, 1])
    x = rng.normal(size=(9, 4))
    params = [(rng.normal(size=(i, j)), rng.normal(size=j)) for i, j in [(4, 5), (5, 3), (3, 1)]]
    def objective():
        # Deliberately separate slow path, using per-menu log-sum-exp.
        a = x
        for w, b in params[:-1]:
            a = np.maximum(0, np.einsum('ij,jk->ik', a, w) + b)
        logits = np.einsum('ij,jk->ik', a, params[-1][0]).ravel() + params[-1][1]
        return np.mean([np.logaddexp.reduce(row) - row[y] for row, y in
                        zip(np.split(logits, np.cumsum(lengths)[:-1]), labels)])
    loss, _, grads = gradients(params, x, lengths, labels)
    np.testing.assert_allclose(loss, objective(), atol=1e-10)
    eps = 1e-6
    errors = []
    for layer, grad in zip(params, grads):
        for p, g in zip(layer, grad):
            for idx in np.ndindex(p.shape):
                orig = p[idx]
                p[idx] = orig + eps
                plus = objective()
                p[idx] = orig - eps
                minus = objective()
                p[idx] = orig
                errors.append(abs(g[idx] - (plus - minus) / (2 * eps)))
    assert max(errors) < 1e-7, max(errors)
    print('Gradient coordinates', len(errors), 'max error', max(errors))


def parity_check(d):
    data = json.loads((d / 'inference.json').read_text())
    x = np.array(data['x'])
    expected = np.array(data['scores'])
    net = json.loads((d / 'candidate.json').read_text())['ranker']
    for i, layer in enumerate(net['layers']):
        x = np.einsum('ij,kj->ik', x, layer['weights']) + layer['bias']
        if i < 2:
            x = np.maximum(0, x)
    actual = net['scale'] * x.ravel()
    np.testing.assert_allclose(actual, expected, atol=1e-10, rtol=0)
    print('JS vs NumPy scores', len(expected), 'max error', max(abs(expected - actual)))


if __name__ == '__main__':
    gradient_check()
    if len(sys.argv) > 1:
        parity_check(Path(sys.argv[1]))
