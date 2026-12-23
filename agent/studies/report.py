"""Write compact evidence without raw worlds, training rows or model parameters."""
import _runtime  # noqa: F401
import csv
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def export(base, root, output):
    def read(name):
        return json.loads((root/f'{name}.json').read_text())

    output.mkdir(parents=True, exist_ok=True)

    def write_csv(name, rows):
        with (output/f'{name}.csv').open('w', newline='') as file:
            writer = csv.DictWriter(file, list(rows[0]), lineterminator='\n')
            writer.writeheader()
            writer.writerows(rows)

    report = {k: read(k) for k in ['scaling', 'devices', 'continual', 'parity']}
    selected = str(report['scaling']['selected'])
    assert report['scaling']['sha256'] == digest(root/'selected.json') == digest(root/f'{selected}.json')
    report['inputs'] = {p: digest(base/p) for p in ['train.jsonl', 'search.jsonl', 'v3-search.json',
                                                     'search-candidate.json']}
    report['generated'] = {p: digest(root/p) for p in ['validation.jsonl', 'stream.jsonl', 'probes.json']}
    report['sources'] = Counter(json.loads(line)['source'] for p in ['train.jsonl', 'search.jsonl']
                                for line in (base/p).open())
    assert sum(report['sources'].values()) == report['scaling']['training']
    for record in report['parity']:
        assert record['mismatches'] == 0 and max(record['stateError'], record['maxError']) < 1e-8
    for name in ['survival', 'confirmation']:
        if (root/f'{name}.json').exists():
            trials = read(name)
            for trial in trials:
                model = 'search-candidate' if trial['arm'] == 'v4' else 'v3-search'
                assert trial['baseSha256'] == report['inputs'][model + '.json']
                if trial['arm'] == 'v5':
                    assert trial['headSha256'] == report['scaling']['sha256']
            (output/f'{name}.json').write_text(json.dumps(trials, indent=2) + '\n')
    (output/'study.json').write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
    summary = []
    for run, models in [('rollouts', ['v3', 'v4', '90', '268', '400', '660', 'protected', 'unprotected']),
                        ('full', ['v3', 'v4', selected])]:
        fixtures = None
        for model in models:
            cases = read(f'{run}-{model}')
            keys = [(r['suite'], r['seed'], r['task']) for r in cases]
            assert fixtures is None or fixtures == keys
            fixtures = keys
            for suite in ['production', 'search', 'old', 'building']:
                trials = [r for r in cases if r['suite'] == suite]
                assert trials
                summary.append(dict(run=run, model=model, suite=suite, cases=len(trials),
                                    wins=sum(r['success'] for r in trials), steps=sum(r['steps'] for r in trials),
                                    misses=' '.join(str(r['seed']) for r in trials if not r['success'])))
    write_csv('workshop', summary)
    write_csv('search', [r for arm in ['v3', 'v4', 'v5'] for r in read('challenge-' + arm)])
    print('Reports saved to', output)


if __name__ == '__main__':
    export(*map(Path, sys.argv[1:4]))
