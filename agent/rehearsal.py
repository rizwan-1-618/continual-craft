"""Small supervised comparisons for the temporal ranker, with causal history."""
import math
import random

import torch
from torch.nn import functional as F

from temporal import WINDOW

CAPACITY = 48


def validate_pairs(pairs):
    if len(pairs) != CAPACITY:
        raise ValueError('Invalid temporal rehearsal capacity')
    for p in pairs:
        for name, shape in [('x', (2, 44)), ('h', (WINDOW, 48)), ('base', (2,))]:
            x = torch.tensor(p[name], dtype=torch.float32)
            if x.shape != shape or not torch.isfinite(x).all():
                raise ValueError('Invalid temporal rehearsal example')


@torch.no_grad()
def choose_pairs(events, head, core, mode):
    """Training trajectories only. Select once without consulting validation."""
    from temporal import window
    previous = None
    history = []
    examples = []
    for event in events:
        key = (event['group'], *event['segment'])
        if key != previous:
            history = []
            previous = key
        x, y = event['x'], event['y']
        if len(x) > 1:
            examples.append((x, y, window(history)))
        history.append(x[y] + event['feedback'] + [1])
    choices = []
    seen = set()
    for start in range(0, len(examples), 96):
        batch = examples[start:start + 96]
        menus = torch.nn.utils.rnn.pad_sequence([torch.tensor(x, dtype=torch.float32) for x, _, _ in batch],
                                               batch_first=True)
        contexts = torch.tensor([h for _, _, h in batch], dtype=torch.float32)
        base = head(menus).squeeze(-1)
        scores = base + core(menus, contexts)[0]
        for i, (x, y, h) in enumerate(batch):
            logits = scores[i, :len(x)]
            other = max((j for j in range(len(x)) if x[j] != x[y]), key=logits.tolist().__getitem__, default=None)
            if other is None:
                continue
            margin = float(logits[y] - logits[other])
            identity = (tuple(x[y]), tuple(x[other]))
            if not math.isfinite(margin) or margin <= 0 or identity in seen:
                continue
            seen.add(identity)
            choices.append((margin, dict(x=[x[y], x[other]], base=base[i, [y, other]].tolist(), h=h)))
    if mode == 'boundary':
        chosen = sorted(choices, key=lambda pair: pair[0])[:CAPACITY]
    elif mode == 'uniform':
        chosen = random.Random(712).sample(choices, CAPACITY)
    else:
        raise ValueError('Invalid rehearsal selection method')
    pairs = [p for _, p in chosen]
    validate_pairs(pairs)
    return pairs


def rehearsal_loss(core, pairs, step):
    # The frozen dense contribution comes from the time the pair was saved.
    # Only the temporal model receives this gradient.
    sample = [pairs[(step * 2 + j) % len(pairs)] for j in range(2)]
    x, h, base = [torch.tensor([p[name] for p in sample], dtype=torch.float32) for name in ('x', 'h', 'base')]
    scores = base + core(x, h)[0]
    return F.softplus(scores[:, 1] - scores[:, 0]).mean()
