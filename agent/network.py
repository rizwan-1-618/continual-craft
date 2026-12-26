"""Torch menu scorer shared by fitting and live adaptation."""
import torch
from torch import nn


def network(width):
    return nn.Sequential(nn.Linear(44, width), nn.ReLU(),
                         nn.Linear(width, width // 2), nn.ReLU(),
                         nn.Linear(width // 2, 1))


def encode(model):
    return {k: v.detach().cpu().tolist() for k, v in model.state_dict().items()}


def restore(doc):
    if doc['format'] != 'craft-v5' or doc['width'] not in (90, 268, 400, 660):
        raise ValueError('Unknown V5 shape')
    model = network(doc['width'])
    model.load_state_dict({k: torch.tensor(v, dtype=torch.float32) for k, v in doc['parameters'].items()})
    if not all(torch.isfinite(p).all() for p in model.parameters()):
        raise ValueError('Invalid parameters')
    return model


def logits(model, x, mask):
    return model(x).squeeze(-1).masked_fill(~mask, -1e9)
