"""Fit only the exit scorer. All simulator labels are discarded at deployment."""
import _runtime  # noqa: F401
import json
import random
import sys
from pathlib import Path

import torch
from torch.nn import functional as F
from network import encode
from route_sequence import FORMAT, STEPS, WIDTH, RouteSequence, encode_events
from temporal import FORMAT as PARENT
from train_temporal import digest


def example(rng):
    n = rng.choice([2, 3, 4, 4])
    moves = list(range(n))
    noise = rng.choice([0., 0., .05, .1, .15, .2, .25])
    hazard = rng.choice([0., .025, .06, .1, .15, .25])
    # Sometimes a resource can be found along more than one route.
    count = 2 if n > 2 and rng.random() < .18 else 1
    good = set(rng.sample(moves, count))
    memory = []
    latest = {}
    # Mix policies, but none may see the hidden target when selecting.
    random_rate = rng.choice([.03, .12, .4, 1.])
    for _ in range(rng.randint(1, STEPS)):
        if rng.random() < random_rate:
            action = rng.choice(moves)
        else:
            rng.shuffle(moves)
            action = max(moves, key=lambda a: latest.get(a, 0))
        reward = 1 if (action in good) != (rng.random() < noise) else -1
        memory.append((action, reward))
        latest[action] = reward
        if rng.random() < hazard:
            choices = [i for i in moves if i not in good]
            good.remove(rng.choice(sorted(good)))
            good.add(rng.choice(choices))
    ids = list(range(n))
    return encode_events(memory, ids), [int(a in good) for a in ids]


def dataset(seed, size):
    rng = random.Random(seed)
    x = torch.zeros(size, 4, STEPS, WIDTH)
    y = torch.full((size, 4), -1.)
    for i in range(size):
        context, labels = example(rng)
        x[i, :len(labels)] = torch.tensor(context)
        y[i, :len(labels)] = torch.tensor(labels)
    return x, y


def loss(pred, y):
    valid = y >= 0
    return F.binary_cross_entropy_with_logits(pred[valid], y[valid])


def main(parent, out):
    doc = json.loads(parent.read_text())
    if doc['format'] != PARENT or doc.get('routeResetFailures') or doc['visits']:
        raise ValueError('Use a fresh V5.1 baseline without a route cutoff')
    out.mkdir(parents=True, exist_ok=True)
    file = out/'candidate.json'
    if file.exists():
        raise FileExistsError(file)
    torch.set_num_threads(2)
    torch.manual_seed(103)
    model = RouteSequence()
    opt = torch.optim.AdamW(model.parameters(), lr=.003)
    x, y = dataset(917, 48000)
    vx, vy = dataset(918, 4800)
    history = []
    best = float('inf')
    for epoch in range(1, 13):
        for idx in torch.randperm(len(x)).split(256):
            opt.zero_grad(set_to_none=True)
            objective = loss(model(x[idx]), y[idx])
            objective.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1., error_if_nonfinite=True)
            opt.step()
        with torch.no_grad():
            logits = torch.cat([model(batch) for batch in vx.split(256)])
            val_loss = loss(logits, vy).item()
            chosen = logits.masked_fill(vy < 0, -torch.inf).argmax(-1)
            wins = int(vy[torch.arange(len(vy)), chosen].sum())
        history.append(dict(epoch=epoch, loss=val_loss, hits=wins))
        print(history[-1], flush=True)
        if val_loss < best:
            best, selected, weights = val_loss, epoch, encode(model)
    # Keep the parent intact for score ablation and exact compatibility.
    candidate = dict(doc, format=FORMAT, routeSteps=STEPS, sequence=weights, sequenceUpdates=0)
    file.write_text(json.dumps(candidate, allow_nan=False, separators=(',', ':')) + '\n')
    report = dict(parent=digest(parent), candidate=digest(file), torch=torch.__version__, seed=103,
                  training=dict(seed=917, count=len(x)), validation=dict(seed=918, count=len(vx)),
                  added=sum(p.numel() for p in model.parameters()), epochs=history, selected=selected)
    (out/'fit.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    main(*map(Path, sys.argv[1:]))
