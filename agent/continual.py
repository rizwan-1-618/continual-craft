"""Drop-in V5.1 policy. A legacy V5 file never enters this path."""
import torch
from torch.nn import functional as F
from adaptive import Adaptive
from legacy import DIRECTIONS, key
from network import encode
from temporal import FORMAT, WINDOW, restore_core, window


def route_input(visits, site, item, ids):
    past = [v for v in visits if v['site'] == site and v['item'] == item and v['action'] in ids]
    if not past:
        return None
    rows = []
    for action in ids:
        indices = [i for i, v in enumerate(past) if v['action'] == action]
        signed = [past[i]['reward'] for i in indices[:4]]
        age = min(1., indices[0] / 10) if indices else 1.
        rows.append([0.] * (4 - len(signed)) + signed[::-1] + [age])
    return torch.tensor(rows, dtype=torch.float32)


class Continual(Adaptive):
    def __init__(self, state, head, **options):
        if any(type(head[k]) is not int or head[k] < 0 for k in ['coreUpdates', 'siteUpdates']):
            raise ValueError('Invalid core update count')
        self.reset_after = head.get('routeResetFailures', 0)
        if type(self.reset_after) is not int or self.reset_after not in (0, 1, 2):
            raise ValueError('Invalid route reset threshold')
        self.prior_scale = head.get('routePrior', 1.)
        if not 0 <= self.prior_scale <= 1 or not 0 <= head.get('inventoryScale', 1.) <= 1:
            raise ValueError('Invalid inference scale')
        self.core = restore_core(head)
        super().__init__(state, dict(head, format='craft-v5'), **options)
        self.doc['format'] = FORMAT
        self.core_opt = torch.optim.SGD(self.core.parameters(), lr=.0003)

    def snapshot(self):
        return dict(super().snapshot(), core=encode(self.core))

    def reset(self):
        super().reset()
        self.history = []

    def route_visits(self, visits, site, item):
        # Optional read-time cutoff. A previously successful exit has just
        # failed repeatedly. Retain the misses and all newer evidence.
        n = self.reset_after
        if not n:
            return visits
        local = [v for v in visits if v['site'] == site and v['item'] == item]
        for i in range(n, len(local)):
            winner = local[i]
            if winner['reward'] > 0 and all(v['action'] == winner['action'] and v['reward'] < 0
                                            for v in local[i-n:i]):
                return local[:i]
        return local

    def trace_input(self, c):
        return torch.tensor([window(self.history if key(c) == self.segment else [])], dtype=torch.float32)

    @torch.no_grad()
    def score(self, c):
        rows = super().score(c)
        if not rows or c['objective']['item'] == 'free_play':
            return rows
        x = torch.tensor([c['menu']], dtype=torch.float32)
        extra, _ = self.core(x, self.trace_input(c))
        for row, delta in zip(rows, extra[0].tolist(), strict=True):
            row['temporal'] = delta
            row['score'] += delta
        allowed = c.get('eligible', DIRECTIONS)
        exits = [r for r in rows if r['id'] in DIRECTIONS and r['id'] in allowed]
        if not self.recall or not c.get('site') or len(exits) < 2:
            return rows
        item = c['objective']['item']
        visits = self.route_visits(self.doc['visits'], c['site'], item)
        evidence = self.route_evidence(visits, c['site'], item, [r['id'] for r in exits])
        if evidence is not None:
            # Re-rank exits without increasing the best exploration score
            # relative to available crafting or resource actions.
            scores = [self.prior_scale * r['score'] + 2 * v for r, v in zip(exits, evidence)]
            shift = max(r['score'] for r in exits) - max(scores)
            for r, s in zip(exits, scores):
                r['route'] = s + shift - r['score']
                r['score'] = s + shift
        return rows

    def route_evidence(self, visits, site, item, ids):
        inputs = route_input(visits, site, item, ids)
        return self.core.route(inputs).tolist() if inputs is not None else None

    def remember(self, c, acquired):
        previous = self.doc['visits']
        latest = previous[0] if previous else None
        prior = previous.copy()
        origin = self.pending
        super().remember(c, acquired)
        if not previous or previous[0] is latest:
            return
        visit = previous[0]
        prior = self.route_visits(prior, visit['site'], visit['item'])
        self.learn_visit(prior, visit, c, origin)

    def learn_visit(self, prior, visit, c, origin):
        x = route_input(prior, visit['site'], visit['item'], DIRECTIONS)
        if x is None:
            return
        # Only the attempted exit has feedback. Do not label untried alternatives.
        score = self.core.route(x)[DIRECTIONS.index(visit['action'])]
        self.update(F.softplus(-visit['reward'] * score))
        self.doc['siteUpdates'] += 1

    def update(self, loss):
        self.core_opt.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(self.core.parameters(), 1., error_if_nonfinite=True)
        self.core_opt.step()

    def temporal_loss(self, loss):
        return loss

    def observe(self, c, source='self'):
        prior = self.doc['updates']
        target = super().observe(c, source)
        if target is None or c['objective']['item'] == 'free_play':
            return target
        i = next(i for i, a in enumerate(c['candidates']) if a['id'] == c['selected'])
        item = c['candidates'][i].get('produces')
        gain = bool(item and c['after']['inventory'].get(item, 0) > c['before']['inventory'].get(item, 0))
        feedback = [int(c['outcome'] == 'failed'), int(gain), int(target[2] > 0)]
        if self.learn:
            x = torch.tensor(c['menu'], dtype=torch.float32)
            residual, prediction = self.core(x[None], self.trace_input(c))
            loss = .15 * F.binary_cross_entropy_with_logits(prediction[0, i], torch.tensor(feedback).float())
            if self.doc['updates'] > prior:
                # Match the dense head's legal alternatives and remapped label.
                row = self.doc['replay'][0]
                legal = self.legal_indices(c)
                with torch.no_grad():
                    base = self.net(x[legal]).flatten()
                scores = base + residual[0, legal]
                loss = loss + self.preference_loss(scores, row)
            self.update(self.temporal_loss(loss))
            self.doc['coreUpdates'] += 1
        self.history.append(c['menu'][i] + feedback + [1])
        del self.history[:-WINDOW]
        return target
