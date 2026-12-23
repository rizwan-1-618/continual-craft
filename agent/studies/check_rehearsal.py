"""Three paired orders of the controller-filtered experience stream."""
import _runtime  # noqa: F401
from collections import defaultdict
import json
from pathlib import Path
import random
import subprocess
import sys

import torch
from torch.nn import functional as F

from check_temporal import load
from network import logits
from rehearsal import choose_pairs
from scale import pack, read
from sequence_policy import SequencePolicy
from train_temporal import attach, digest


@torch.no_grad()
def predict(model, validation):
    x, mask, y, history = validation
    parts = []
    for start in range(0, len(x), 96):
        s = slice(start, start + 96)
        parts.append(logits(model.net, x[s], mask[s]) + model.core(x[s], history[s])[0])
    scores = torch.cat(parts)
    return scores.argmax(1) == y, F.cross_entropy(scores, y).item()


def run(state, head, episodes, val):
    model = SequencePolicy(state, head, learn=True)
    original, start_loss = predict(model, val)
    trajectory = []
    for i, episode in enumerate(episodes, 1):
        model.reset()
        for event in episode:
            model.observe(event)
        if i % 6 == 0 or i == len(episodes):
            correct, loss = predict(model, val)
            trajectory.append(dict(episodes=i, hits=int(correct.sum()), loss=loss,
                                   lost=int((original & ~correct).sum()), gained=int((correct & ~original).sum())))
    return dict(initial=int(original.sum()), startLoss=start_loss, trajectory=trajectory,
                coreUpdates=model.doc['coreUpdates'], preferenceUpdates=model.doc['updates'])


def main(base, v5, v51, out):
    torch.set_num_threads(1)
    state, head = load(base), load(out/'candidate.json')
    ref = SequencePolicy(state, head)
    train = read(v51/'train-events.jsonl')
    val = read(v5/'validation.jsonl')
    stream = v5/'stream.jsonl'
    data = subprocess.check_output(['node', 'training/v51-mask.ts', stream], text=True)
    groups = defaultdict(list)
    for line in data.splitlines():
        r = json.loads(line)
        groups[r['group']].append(r)
    assert len(groups) == 24
    assert not ({int(r['group']) for r in train} | set(groups)) & {int(r['group']) for r in val}
    validation = (*pack(val), attach(val, read(v51/'validation-events.jsonl'))[0])
    results = {}
    episodes = list(groups.values())
    shuffled = random.Random(297).sample(episodes, len(episodes))
    for mode in ('none', 'uniform', 'boundary'):
        doc = dict(head)
        if mode != 'none':
            doc['temporalPairs'] = choose_pairs(train, ref.net, ref.core, mode)
            (out/(mode + '.json')).write_text(json.dumps(doc, allow_nan=False, separators=(',', ':')) + '\n')
        results[mode] = {}
        for order, rows in [('original', episodes), ('reverse', episodes[::-1]), ('shuffle', shuffled)]:
            report = run(state, doc, rows, validation)
            results[mode][order] = report
            print(mode, order, report['trajectory'][-1], flush=True)
    files = [base, stream, v5/'validation.jsonl', v51/'train-events.jsonl', v51/'validation-events.jsonl',
             out/'candidate.json', out/'boundary.json', out/'uniform.json']
    meta = dict(inputs={p.name: digest(p) for p in files}, decisions=len(val), results=results)
    (out/'rehearsal.json').write_text(json.dumps(meta, indent=2) + '\n')


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:]))
