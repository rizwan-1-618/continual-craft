"""Offline component swaps, stability and plasticity. No output weights."""
import _runtime  # noqa: F401
from copy import deepcopy
import json
import subprocess
import sys
from pathlib import Path

import torch
from torch.nn import functional as F

from check_temporal import load
from network import logits
from scale import pack, read
from sequence_policy import SequencePolicy
from temporal import window
from train_temporal import attach, digest


class DenseRehearsal(SequencePolicy):
    """Diagnostic extra step. Same training pairs as the temporal ranker."""
    def fit(self, row):
        super().fit(row)
        bank = self.doc['temporalPairs']
        t = self.doc['updates']
        batch = [bank[(t*2 + j) % len(bank)] for j in range(2)]
        x, h = (torch.tensor([p[k] for p in batch], dtype=torch.float32) for k in ('x', 'h'))
        with torch.no_grad():
            residual = self.core(x, h)[0]
        margins = self.net(x).squeeze(-1) + residual
        self.opt.zero_grad(set_to_none=True)
        (.25 * F.softplus(margins[:, 1] - margins[:, 0]).mean()).backward()
        torch.nn.utils.clip_grad_norm_(self.net.parameters(), 1., error_if_nonfinite=True)
        self.opt.step()


@torch.no_grad()
def assess(net, core, data):
    x, mask, y, h, search = data
    scores = []
    for i in range(0, len(y), 96):
        s = slice(i, i+96)
        scores.append(logits(net, x[s], mask[s]) + core(x[s], h[s])[0])
    scores = torch.cat(scores)
    picks = scores.argmax(1)
    same = picks == y
    indices = torch.arange(len(y))
    heading = search & (x[indices, y, 4] == 1) & (x[indices, picks, 4] == 1)
    return dict(exact=int(same.sum()), equivalent=int((same | heading).sum()),
                decisions=len(y), loss=F.cross_entropy(scores, y).item())


@torch.no_grad()
def feedback_loss(model, trace):
    # Replay the logged contexts without adapting. Only include examples
    # that triggered a preference update on the original training run.
    losses = []
    for x, h, y, failed in trace:
        scores = model.net(x).flatten() + model.core(x[None], h)[0][0]
        losses.append(model.preference_loss(scores, dict(y=y, failed=failed)))
    return float(torch.stack(losses).mean())


def main(base, v5, v51, out):
    torch.set_num_threads(1)
    state = load(base)
    val = read(v5/'validation.jsonl')
    events = read(v51/'validation-events.jsonl')
    search = read(out/'search-probes.jsonl')
    stream = subprocess.check_output(['node', 'training/v51-mask.ts', v5/'stream.jsonl'], text=True)
    training = [json.loads(line) for line in stream.splitlines()]
    assert len(set(r['group'] for r in search)) == 192
    assert not {int(r['group']) for r in search} & {int(r['group']) for r in
        val + training + read(v51/'train-events.jsonl')}
    sets = dict(validation=(*pack(val), attach(val, events)[0],
                            torch.tensor([93000 <= int(r['group']) < 94000 for r in val])),
                transfer=(*pack(search), attach(search, search)[0], torch.ones(len(search), dtype=torch.bool)))
    results = {}
    for mode in ('normal', 'slow', 'paired'):
        if mode == 'paired':
            model = DenseRehearsal(state, load(out/'boundary.json'), learn=True)
        else:
            model = SequencePolicy(state, load(out/'candidate.json'), learn=True)
        if mode == 'slow':
            model.opt.param_groups[0]['lr'] *= .1
        old_net, old_core = deepcopy(model.net), deepcopy(model.core)
        last = None
        trace = []
        for r in training:
            if r['group'] != last:
                model.reset()
                last = r['group']
            h = model.trace_input(r)
            count = model.doc['updates']
            model.observe(r)
            if model.doc['updates'] > count:
                row = model.doc['replay'][0]
                trace.append((torch.tensor(row['x'], dtype=torch.float32), h, row['y'], row['failed']))
        assert len(trace) == 332
        if mode == 'normal':
            for label, net, core in [('initial', old_net, old_core), ('denseOnly', model.net, old_core),
                                     ('temporalOnly', old_net, model.core)]:
                results[label] = {k: assess(net, core, data) for k, data in sets.items()}
            results['initial']['feedbackLoss'] = feedback_loss(SequencePolicy(state, load(out/'candidate.json')), trace)
        results[mode] = {k: assess(model.net, model.core, data) for k, data in sets.items()}
        results[mode]['feedbackLoss'] = feedback_loss(model, trace)
        print(mode, results[mode], flush=True)
    (out/'interference.json').write_text(json.dumps(dict(probes=digest(out/'search-probes.jsonl'),
        feedbackExamples=len(trace), results=results), indent=2) + '\n')


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:]))
