"""Candidate-relative evidence for a shared V5.2 route scorer."""
import torch
from torch import nn

FORMAT = 'craft-v5.2'
STEPS = 12
WIDTH = 7


def encode_events(events, exits):
    """Chronological (attempt, signed outcome) tuples, never the current target."""
    events = events[-STEPS:]
    previous = {}
    rows = []
    for i, (action, reward) in enumerate(events):
        last, value = previous.get(action, (-STEPS, 0))
        rows.append((action, [reward, float(last == i - 1), value, min(1., (i - last) / STEPS),
                              len(exits) / 4, 1.]))
        previous[action] = (i, reward)
    pad = [[0.] * WIDTH] * (STEPS - len(events))
    return [pad + [[float(a == option), *features] for a, features in rows] for option in exits]


def sequence_input(visits, site, item, exits):
    events = [(v['action'], v['reward']) for v in visits
              if v['site'] == site and v['item'] == item and v['action'] in exits]
    if not events:
        return None
    return torch.tensor(encode_events(events[:STEPS][::-1], exits), dtype=torch.float32)


class RouteSequence(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = nn.GRU(WIDTH, 32, batch_first=True)
        self.readout = nn.Sequential(nn.Linear(32, 16), nn.Tanh(), nn.Linear(16, 1))

    def forward(self, x):
        _, state = self.encoder(x.reshape(-1, STEPS, WIDTH))
        return self.readout(state[-1]).reshape(x.shape[:-2])


def restore_sequence(doc):
    if doc['format'] != FORMAT or doc['routeSteps'] != STEPS:
        raise ValueError('Incompatible route sequence')
    net = RouteSequence()
    net.load_state_dict({k: torch.tensor(v, dtype=torch.float32) for k, v in doc['sequence'].items()})
    if not all(torch.isfinite(p).all() for p in net.parameters()):
        raise ValueError('Non-finite route sequence parameters')
    return net
