"""V5.3 route filter. One small belief state per (site, goal), no weights.

Two independent questions are tracked for the four compass exits of a site.
`good` is a distribution over which single exit currently leads to the goal.
`open` is the probability that each exit can be walked at all. A blocked
walk updates only `open`. A completed walk updates `good` and confirms the
exit was open. The state replaces replaying a shared visit queue, so a busy
site cannot evict the history of a quiet one.
"""
import hashlib
import math
import random

from legacy import DIRECTIONS

FORMAT = 'craft-v5.3'
KINDS = ('found', 'empty', 'blocked')
DEFAULTS = dict(hazard=.1, error=.1, blockHazard=.03, blockError=.15, openPrior=.9,
                sharpness=1., choice='greedy', outcomes='split', capacity=256)


def validate(config):
    unknown = set(config) - set(DEFAULTS)
    if unknown:
        raise ValueError('Unknown route filter option ' + sorted(unknown)[0])
    c = {**DEFAULTS, **config}
    rates = [c[k] for k in ('hazard', 'error', 'blockHazard', 'blockError')]
    numbers = rates + [c['openPrior'], c['sharpness']]
    if (not all(type(r) in (int, float) for r in numbers) or not all(0 < r < .5 for r in rates)
            or not .5 <= c['openPrior'] < 1
            or not 1 <= c['sharpness'] <= 16
            or c['choice'] not in ('greedy', 'thompson') or c['outcomes'] not in ('split', 'binary')
            or type(c['capacity']) is not int or not 1 <= c['capacity'] <= 4096):
        raise ValueError('Invalid route filter configuration')
    return c


def validate_beliefs(beliefs, capacity):
    if not isinstance(beliefs, dict) or len(beliefs) > capacity:
        raise ValueError('Invalid route belief table')
    for name, b in beliefs.items():
        good, passable = b['good'], b['open']
        # A JSON writer may store 1.0 as the integer 1.
        if (name.count('|') < 1 or len(good) != 4 or len(passable) != 4
                or not all(type(p) in (int, float) and 0 <= p <= 1 for p in good + passable)
                or abs(sum(good) - 1) > 1e-6 or type(b['n']) is not int or type(b['t']) is not int
                or b['n'] < 1 or b['t'] < 0):
            raise ValueError('Invalid route belief')
        b['good'], b['open'] = [float(p) for p in good], [float(p) for p in passable]


class RouteFilter:
    def __init__(self, config, beliefs):
        self.config = validate(config)
        validate_beliefs(beliefs, self.config['capacity'])
        self.beliefs = beliefs

    @staticmethod
    def name(site, item):
        return site + '|' + item

    def values(self, site, item, exits):
        """P(open and productive) for each legal exit, or None before any visit."""
        b = self.beliefs.get(self.name(site, item))
        if b is None:
            return None
        return [b['good'][DIRECTIONS.index(a)] * b['open'][DIRECTIONS.index(a)] for a in exits]

    def scores(self, site, item, exits):
        values = self.values(site, item, exits)
        if values is None:
            return None
        scores = [math.log(max(v, 1e-5) / max(1 - v, 1e-5)) for v in values]
        if self.config['choice'] == 'thompson' and sum(values) > 0:
            # Probability matching. The draw depends only on the stored state,
            # so scoring the same context twice returns the same exit and a
            # replay from the same checkpoint reproduces every choice.
            b = self.beliefs[self.name(site, item)]
            seed = hashlib.sha256(f'{site}|{item}|{b["n"]}'.encode()).digest()
            weights = [v ** self.config['sharpness'] for v in values]
            picked = random.Random(seed).choices(range(len(exits)), weights=weights)[0]
            scores[picked] = max(scores) + 10
        return scores

    def update(self, site, item, action, kind, clock):
        if kind not in KINDS or action not in DIRECTIONS:
            raise ValueError('Invalid route observation')
        c = self.config
        if c['outcomes'] == 'binary' and kind == 'blocked':
            kind = 'empty'
        name = self.name(site, item)
        b = self.beliefs.get(name)
        if b is None:
            if len(self.beliefs) >= c['capacity']:
                del self.beliefs[min(self.beliefs, key=lambda k: self.beliefs[k]['t'])]
            b = self.beliefs[name] = dict(good=[.25] * 4, open=[c['openPrior']] * 4, n=0, t=0)
        i = DIRECTIONS.index(action)
        good, passable = b['good'], b['open']
        if kind == 'blocked':
            e = c['blockError']
            p = passable[i]
            passable[i] = p * e / (p * e + (1 - p) * (1 - e))
        else:
            won = kind == 'found'
            e = c['error']
            weighted = [p * (1 - e if (j == i) == won else e) for j, p in enumerate(good)]
            total = sum(weighted)
            h = c['hazard']
            good[:] = [(1 - h) * p / total + h * (1 - p / total) / 3 for p in weighted]
            if c['outcomes'] == 'split':
                passable[i] = 1.
        # Passability drifts back toward its prior between observations.
        h, prior = c['blockHazard'], c['openPrior']
        passable[:] = [float((1 - h) * p + h * prior) for p in passable]
        b['n'] += 1
        b['t'] = clock
