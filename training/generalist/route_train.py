"""A separate 16/8 network for ranking previously visited directions."""
from pathlib import Path
from hashlib import sha256
import json
import sys
import numpy as np
from train import train


directory = Path(sys.argv[1])
features = json.loads((directory / 'junction-features.json').read_text())
data = directory / 'junction.jsonl'
rows = []
with data.open() as stream:
    for line in stream:
        r = json.loads(line)
        rows.append((np.array(r['x'], 'f'), r['y'], 'junction'))
results = [train(directory, rows, features, seed, 'small', False, 8,
                 name=f'junction-{seed}', sources={'junction': 96})
           for seed in (17, 43, 91)]
(directory / 'junction-training.json').write_text(json.dumps(dict(
    data=sha256(data.read_bytes()).hexdigest(), runs=results), indent=2) + '\n')
