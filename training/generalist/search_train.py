"""Matched extra training on the same candidate. Reset Adam in every arm."""
from pathlib import Path
from hashlib import sha256
import json
import sys
import numpy as np
from train import train


directory = Path(sys.argv[1])
checkpoint = directory / 'candidate.json'
initial = json.loads(checkpoint.read_text())['ranker']
rows = []
paths = [directory / 'train.jsonl', directory / 'search.jsonl']
for source in paths:
    with source.open() as stream:
        for line in stream:
            r = json.loads(line)
            rows.append((np.array(r['x'], 'f'), r['y'], r['source']))
conditions = {
    'extra': {'production': 44, 'building': 20, 'plancraft': 32},
    'search': {'production': 32, 'building': 16, 'plancraft': 24, 'search': 24},
    'corrected': {'production': 32, 'building': 16, 'plancraft': 24, 'search': 12, 'correction': 12},
}
results = []
for seed in [17, 43, 91]:
    for condition, sources in conditions.items():
        results.append(train(directory, rows, initial['features'], seed, 'large', True, 4,
                             name=f'{condition}-{seed}', sources=sources, initial=initial, learning_rate=.001))
# Size control. Repeat the corrected batches from a fixed 16/8 model.
small = json.loads((directory / 'small-mixed-17.net.json').read_text())
compact = [train(directory, rows, small['features'], seed, 'small', True, 4,
                 name=f'compact-{seed}', sources=conditions['corrected'], initial=small, learning_rate=.001)
           for seed in (17, 43, 91)]
(directory / 'compact-training.json').write_text(json.dumps(compact, indent=2) + '\n')
(directory / 'search-training.json').write_text(json.dumps(dict(
    inputs={p.name: sha256(p.read_bytes()).hexdigest() for p in [checkpoint, *paths]}, runs=results), indent=2) + '\n')
