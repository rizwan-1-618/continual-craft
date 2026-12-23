"""Fresh mapping permutations and a two-exit shift. Never write a fitted model."""
import _runtime  # noqa: F401
import json
import sys
from pathlib import Path

import torch

from check_temporal import load, reversals
from train_temporal import digest


def main(base, old, candidate, probes, report):
    torch.set_num_threads(1)
    state, v5, v51, menus = map(load, (base, old, candidate, probes))
    assert len(menus) == 36 and all(len(p['rows']) == 4 for p in menus)
    seed = 18291
    results = []
    for noise in (0., .15):
        for arm, cutoff in [('v51', 0), ('one', 1), ('two', 2), ('last', 0)]:
            model = dict(v51, routeResetFailures=cutoff)
            results.append(reversals(state, v5, model, menus, arm, noise, seed=seed, held_out=True))
    inputs = {p.name: digest(p) for p in (base, old, candidate, probes)}
    report.write_text(json.dumps(dict(seed=seed, shift=2, inputs=inputs, results=results), indent=2) + '\n')


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:]))
