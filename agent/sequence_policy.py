"""Opt-in V5.2. Inherit ordinary crafting and inventory behavior from V5.1."""
import torch
from torch.nn import functional as F
from belief import posterior
from continual import Continual
from legacy import DIRECTIONS
from network import encode
from rehearsal import rehearsal_loss, validate_pairs
from route_sequence import FORMAT, restore_sequence, sequence_input
from temporal import FORMAT as PARENT


def legal_exits(c):
    allowed = c.get('eligible', DIRECTIONS)
    return [a['id'] for a in c['candidates'] if a['id'] in DIRECTIONS and a['id'] in allowed]


class SequencePolicy(Continual):
    def __init__(self, state, head, *, adapt_sequence=True, **options):
        if type(head['sequenceUpdates']) is not int or head['sequenceUpdates'] < 0:
            raise ValueError('Invalid sequence update count')
        if head.get('routeResetFailures'):
            raise ValueError('Sequence and hard reset cannot be combined')
        if 'temporalPairs' in head:
            validate_pairs(head['temporalPairs'])
        self.belief = head.get('belief', 'off')
        if self.belief not in ('off', 'local', 'pooled'):
            raise ValueError('Unknown route belief mode')
        self.sequence = restore_sequence(head)
        super().__init__(state, dict(head, format=PARENT), **options)
        self.doc['format'] = FORMAT
        self.adapt_sequence = adapt_sequence
        self.sequence_opt = torch.optim.SGD(self.sequence.parameters(), lr=.0003)

    def snapshot(self):
        return dict(super().snapshot(), sequence=encode(self.sequence))

    def temporal_loss(self, loss):
        pairs = self.doc.get('temporalPairs')
        if pairs and self.protection and self.replay:
            return loss + .25 * rehearsal_loss(self.core, pairs, self.doc['coreUpdates'])
        return loss

    def route_evidence(self, visits, site, item, ids):
        x = sequence_input(visits, site, item, ids)
        if x is None:
            return None
        learned = self.sequence(x)
        if self.belief == 'off':
            return learned.tolist()
        probs = posterior(visits, site, item, ids, self.belief == 'pooled')
        # The learned trajectory score breaks close calls. The distribution
        # over current exits dominates once enough evidence accumulates.
        return (torch.logit(torch.tensor(probs), eps=1e-5) + .05 * learned).tolist()

    def remember(self, c, acquired):
        super().remember(c, acquired)
        if self.pending:
            # A later pickup has a different menu. Keep the original legal
            # exits only until the immediately following interaction.
            self.pending['exits'] = legal_exits(c)

    def learn_visit(self, prior, visit, c, origin):
        if not self.adapt_sequence:
            return
        exits = legal_exits(c) if c['selected'] in DIRECTIONS else origin['exits']
        if len(exits) < 2 or visit['action'] not in exits:
            return
        x = sequence_input(prior, visit['site'], visit['item'], exits)
        if x is None:
            return
        # The chosen exit is the only one with feedback. No label for
        # alternatives and no input from the visit we are predicting.
        score = self.sequence(x)[exits.index(visit['action'])]
        self.sequence_opt.zero_grad(set_to_none=True)
        F.softplus(-visit['reward'] * score).backward()
        torch.nn.utils.clip_grad_norm_(self.sequence.parameters(), 1., error_if_nonfinite=True)
        self.sequence_opt.step()
        self.doc['sequenceUpdates'] += 1
