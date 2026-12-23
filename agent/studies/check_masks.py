"""Measure retention after matched self-feedback. No learned state is saved."""
import _runtime  # noqa: F401
import json
import subprocess
import sys
from pathlib import Path

import torch

from check_temporal import load
from continual import Continual
from scale import read
from train_temporal import data, digest, measure


def main(base, v5, v51, report):
    torch.set_num_threads(1)
    stream = v5/'stream.jsonl'
    masked = subprocess.check_output(['node', 'training/v51-mask.ts', stream], text=True)
    rows = [json.loads(line) for line in masked.splitlines()]
    assert read(stream) == [{k: v for k, v in row.items() if k != 'eligible'} for row in rows]
    val, events = read(v5/'validation.jsonl'), read(v51/'validation-events.jsonl')
    assert not {int(r['group']) for r in val} & {int(r['group']) for r in rows}
    sources = [base, v51/'candidate.json', stream, v5/'validation.jsonl', v51/'validation-events.jsonl']
    results = dict(inputs={p.name: digest(p) for p in sources}, transitions=len(rows),
                   forced=sum(len(r['eligible']) == 1 for r in rows),
                   filtered=sum(len(r['eligible']) < len(r['menu']) for r in rows))
    for name, trace in [('original', read(stream)), ('masked', rows)]:
        model = Continual(load(base), load(v51/'candidate.json'), learn=True)
        before = measure(data(val, events, model.net), model.core)
        group = None
        forced_updates = 0
        for row, annotated in zip(trace, rows, strict=True):
            if group != row['group']:
                model.reset()
                group = row['group']
            count = model.doc['updates']
            model.observe(row)
            if len(annotated['eligible']) == 1:
                forced_updates += model.doc['updates'] - count
        after = measure(data(val, events, model.net), model.core)
        results[name] = dict(before=before, after=after, forcedUpdates=forced_updates,
                             preferenceUpdates=model.doc['updates'], coreUpdates=model.doc['coreUpdates'])
        print(name, results[name], flush=True)
    assert results['masked']['forcedUpdates'] == 0
    assert results['masked']['before'] == results['original']['before']
    report.write_text(json.dumps(results, indent=2) + '\n')


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:]))
