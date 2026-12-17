"""Causal action history and site-conditioned recall for the V5.1 extension."""
import torch
from torch import nn

WINDOW = 8
FORMAT = 'craft-v5.1'


def window(events):
    # A presence bit distinguishes an empty slot from an uneventful action.
    return [[0.] * 48] * max(0, WINDOW - len(events)) + events[-WINDOW:]


class Temporal(nn.Module):
    def __init__(self):
        super().__init__()
        self.fast = nn.GRU(48, 64, batch_first=True)
        self.slow = nn.GRU(64, 64, batch_first=True)
        self.choice = nn.Linear(44, 96)
        self.context = nn.Linear(128, 96, bias=False)
        self.output = nn.Linear(96, 4)
        # Share an encoder across exits. No site, heading or item ID as input.
        self.visits = nn.GRU(1, 24, batch_first=True)
        self.exit = nn.Sequential(nn.Linear(25, 24), nn.Tanh(), nn.Linear(24, 1, bias=False))

    def forward(self, x, history):
        fast, _ = self.fast(history)
        # Mix recent evidence in pairs for the slower timescale.
        slow, _ = self.slow(fast.reshape(len(x), WINDOW // 2, 2, 64).mean(2))
        state = torch.cat((fast[:, -1], slow[:, -1]), dim=-1)
        hidden = torch.tanh(self.choice(x) + self.context(state).unsqueeze(1))
        out = self.output(hidden)
        return 3 * torch.tanh(out[..., 0] / 3), out[..., 1:]

    def route(self, x):
        # Oldest to newest, followed by age of the most recent observation.
        _, state = self.visits(x[..., :4].reshape(-1, 4, 1))
        evidence = torch.cat((state[0], x[..., 4:].reshape(-1, 1)), dim=1)
        return self.exit(evidence).reshape(x.shape[:-1])


def restore_core(doc):
    if doc['format'] != FORMAT or doc['window'] != WINDOW:
        raise ValueError('Incompatible temporal checkpoint')
    net = Temporal()
    net.load_state_dict({k: torch.tensor(v, dtype=torch.float32) for k, v in doc['core'].items()})
    if not all(torch.isfinite(p).all() for p in net.parameters()):
        raise ValueError('Non-finite temporal parameters')
    return net
