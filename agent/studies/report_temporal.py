"""Aggregate paired runs. Check hashes and fixture identity before reporting."""
import _runtime  # noqa: F401
from pathlib import Path
import json
import sys
from train_temporal import digest


def report(old, out, target):
    def load(name, root=out):
        return json.loads((root/f'{name}.json').read_text())

    result = {name: load(name) for name in ['fit', 'learning', 'four-results', 'inventory', 'calibrate', 'guarded',
                                            'challenge-v5', 'parity']}
    for label, checksum in [('selected', result['fit']['sha256']), ('calibrated', result['learning']['calibrated']),
                            ('candidate', result['four-results']['sha256'])]:
        assert digest(out/f'{label}.json') == checksum
    assert digest(old/'selected.json') == result['fit']['parent']
    assert load('candidate') == dict(load('selected'), routePrior=.1, inventoryScale=result['learning']['scale'])
    before = load('full-660', old)
    after = load('full-selected')
    assert len(before) == len(after) == 1600
    for a, b in zip(before, after):
        assert all(a[k] == b[k] for k in ['suite', 'seed', 'task'])
    result['workshop'] = {}
    for group in ['production', 'search', 'old', 'building']:
        rows = [(a, b) for a, b in zip(before, after) if a['suite'] == group]
        result['workshop'][group] = dict(cases=len(rows), won=sum(b['success'] for _, b in rows),
            lost=sum(a['success'] and not b['success'] for a, b in rows),
            gained=sum(b['success'] and not a['success'] for a, b in rows),
            steps=sum(b['steps'] for _, b in rows), previousSteps=sum(a['steps'] for a, _ in rows))
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')


if __name__ == '__main__':
    report(*map(Path, sys.argv[1:4]))
