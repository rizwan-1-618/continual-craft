"""V5 extends the reference learner with goal/site recall and a plastic torch policy."""
from copy import deepcopy
import numpy as np
import torch
from torch.nn import functional as F
from legacy import Legacy, key, DIRECTIONS
from network import encode, restore


class Adaptive(Legacy):
    def __init__(self, state, head, *, protection=True, **options):
        if state['version'] != 'minecraft-online-v3' or not state['recipeInputs']:
            raise ValueError('V5 requires a recipe-enabled V3 base')
        super().__init__(state, **options)
        if (type(head['updates']) is not int or head['updates'] < 0 or len(head['anchors']) != 96
                or len(head['visits']) > 64 or len(head['replay']) > 64):
            raise ValueError('Invalid memory lengths or update counter')
        for entry in head['visits']:
            if (entry['reward'] not in (-1, 1) or entry['action'] not in DIRECTIONS
                    or not all(isinstance(entry[k], str) and entry[k] for k in ['site', 'item'])):
                raise ValueError('Invalid site memory')
        for row in head['anchors'] + head['replay']:
            x = np.asarray(row['x'], dtype=np.float32)
            if (x.ndim != 2 or x.shape[1] != 44 or not np.isfinite(x).all()
                    or type(row['y']) is not int or not 0 <= row['y'] < len(x)
                    or type(row.get('failed', False)) is not bool or (row.get('failed') and len(x) < 2)):
                raise ValueError('Invalid replay menu')
        self.doc = deepcopy(head)
        self.net = restore(head)
        self.protection = protection
        # No momentum. The serialized replay, anchors and counters fully
        # determine subsequent SGD updates at an episode boundary.
        self.opt = torch.optim.SGD(self.net.parameters(), lr=.0004)

    def reset(self):
        super().reset()
        self.pending = None

    def snapshot(self):
        return {**self.doc, 'parameters': encode(self.net)}

    def route_visits(self, visits, site, item):
        return visits

    def lookup(self, ctx, action):
        if not self.recall or not ctx.get('site') or action not in DIRECTIONS:
            return 0.
        visits = self.route_visits(self.doc['visits'], ctx['site'], ctx['objective']['item'])
        evidence = [v['reward'] for v in visits if v['item'] == ctx['objective']['item']
                    and v['site'] == ctx['site'] and v['action'] == action][:3]
        return sum(v * .5**i for i, v in enumerate(evidence)) / 2

    @torch.no_grad()
    def score(self, c):
        rows = super().score(c)
        if not rows or c['objective']['item'] == 'free_play':
            return rows
        values = self.net(torch.tensor(c['menu'], dtype=torch.float32)).flatten().tolist()
        for r, v in zip(rows, values, strict=True):
            extra = self.lookup(c, r['id'])
            r.update(score=r['score'] + v + extra, general=v, spatial=extra)
        return rows

    def remember(self, c, acquired):
        # Credit an exit only for a real gain at the next interaction.
        # A successful walk with no pickup does not imply resource discovery.
        visit = self.pending if self.pending and self.pending['key'] == key(c) else None
        self.pending = None
        action = c['selected']
        reward = None
        if action in DIRECTIONS and c.get('site'):
            visit = dict(key=key(c), site=c['site'], item=c['objective']['item'], action=action)
            if c['outcome'] == 'failed':
                reward = -1
            elif acquired:
                reward = 1
            else:
                self.pending = visit
        elif visit and acquired and action.startswith(('pickup_', 'gather_', 'harvest_', 'forage_')):
            reward = 1
        if visit and reward is not None:
            self.doc['visits'].insert(0, {k: visit[k] for k in ('site', 'item', 'action')} | dict(reward=reward))
            del self.doc['visits'][64:]

    @staticmethod
    def legal_indices(c):
        allowed = c.get('eligible')
        return [i for i, a in enumerate(c['candidates']) if allowed is None or a['id'] in allowed]

    def observe(self, c, source='self'):
        if (c['outcome'] != 'cancelled' and 'eligible' in c and c['selected'] not in c['eligible']):
            raise ValueError('Selected action is masked')
        target = super().observe(c, source)
        if target is None or not self.learn or c['objective']['item'] == 'free_play':
            return target
        idx = next(i for i, a in enumerate(c['candidates']) if a['id'] == c['selected'])
        product = c['candidates'][idx].get('produces')
        useful = c['menu'][idx][14] and product and (
            c['after']['inventory'].get(product, 0) > c['before']['inventory'].get(product, 0))
        gained = c['outcome'] == 'succeeded' and bool(target[1] or useful)
        self.remember(c, gained)
        failed = c['outcome'] == 'failed'
        legal = self.legal_indices(c)
        if len(legal) < 2 or not (failed or gained or target[2] or source == 'demonstration'):
            return target
        row = dict(x=[c['menu'][i] for i in legal], y=legal.index(idx), failed=failed)
        self.fit(row)
        self.doc['replay'].insert(0, row)
        del self.doc['replay'][64:]
        self.doc['updates'] += 1
        return target

    @staticmethod
    def preference_loss(scores, row):
        label = row['y']
        if row.get('failed'):
            if len(scores) < 2:
                raise ValueError('A failed preference needs a legal alternative')
            # Decrease failed action probability without inventing a winner.
            alternatives = torch.cat((scores[:label], scores[label+1:]))
            return F.softplus(scores[label] - alternatives.logsumexp(0))
        return -F.log_softmax(scores, dim=0)[label]

    def fit(self, row):
        def objective(r):
            scores = self.net(torch.tensor(r['x'], dtype=torch.float32)).flatten()
            return self.preference_loss(scores, r)
        self.opt.zero_grad(set_to_none=True)
        loss = objective(row)
        if self.protection:
            t = self.doc['updates']
            anchors = self.doc['anchors']
            loss = loss + .25 * sum(objective(anchors[(4*t+i) % len(anchors)]) for i in range(4))
            replay = self.doc['replay']
            if self.replay and replay:
                loss = loss + .25 * objective(replay[(t * 17) % len(replay)])
        loss.backward()
        torch.nn.utils.clip_grad_norm_(self.net.parameters(), 1., error_if_nonfinite=True)
        self.opt.step()
