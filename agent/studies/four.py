"""Fresh four-exit reversal test after the three-exit diagnosis."""
import _runtime  # noqa: F401
import json
import sys
from pathlib import Path
import torch
from check_temporal import load, reversals
from train_temporal import digest

if __name__ == '__main__':
    torch.set_num_threads(1)
    base, old, out = map(Path, sys.argv[1:4])
    state = load(base/'v3-search.json')
    prior = load(old/'selected.json')
    raw = load(out/'calibrated.json')
    candidate = dict(raw, routePrior=.1)
    path = out/'candidate.json'
    path.write_text(json.dumps(candidate, allow_nan=False, separators=(',', ':')) + '\n')
    probes = load(out/'four.json')
    results = [reversals(state, prior, candidate if arm == 'reduced' else raw, probes, arm, noise)
               for noise in [0., .15] for arm in ['v5', 'v51', 'reduced', 'last']]
    (out/'four-results.json').write_text(json.dumps(dict(sha256=digest(path), results=results), indent=2) + '\n')
