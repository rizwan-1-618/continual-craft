"""V3/V4 reference-compatible state and update equations. All math is float64."""
import math
from copy import deepcopy
import numpy as np

DIRECTIONS = ['explore_' + s for s in ('north', 'east', 'south', 'west')]


def lcg(x):
    return (1664525 * x + 1013904223) % 2**32


def constants():
    seed = 731
    def draw():
        nonlocal seed
        seed = lcg(seed)
        return seed / 2**32
    return (np.array([[(draw() - .5) / 2 for _ in range(47)] for _ in range(4)]),
            np.array([[2 * draw() - 1 for _ in range(19)] for _ in range(36)]))


PROJECTION, GATES = constants()


def kind(a):
    for i, prefix in enumerate(('explore_', 'gather_log_')):
        if a.startswith(prefix):
            return i
    if a in ('craft_wooden_axe', 'craft_wooden_pickaxe'):
        return 2
    if a.startswith('craft_') and a.endswith('_planks'):
        return 3
    if a == 'craft_stick':
        return 4
    if a == 'craft_crafting_table':
        return 5
    for i, prefix in enumerate(('craft_', 'place_', 'inspect_', 'store_', 'forage_berries', 'pickup_'), 6):
        if a.startswith(prefix):
            return i
    return 12 if a == 'hunt_for_food' else 13


def clip(x, low=0, high=1):
    return max(low, min(high, x))


def key(c):
    return c['segment'], c['phase'], c['objective']['item'], c['objective']['quantity']


def features(c, a, recent, recipe):
    _, phase, item, qty = key(c)
    obs, rec = c['before'], c.get('recovery') or {}
    inv, stock = obs['inventory'], obs['stocked']
    held = inv.get(item, 0)
    logs, planks = [sum(n for k, n in inv.items() if k.endswith(s)) for s in ('_log', '_planks')]
    action = a['id']
    cat = kind(action)
    kinds = [int(i == cat) for i in range(14)]
    flags = [phase == 'help', item == 'sweet_berries', item in ('wooden_pickaxe', 'wooden_axe'), item.endswith('_log')]
    base = kinds + flags + [
        clip(held / qty), stock is not None, clip((stock or 0) / qty),
        clip(obs['health'] / 20), clip(obs['hunger'] / 20), clip(logs / 8), clip(planks / 16),
        clip(inv.get('stick', 0) / 8), bool(inv.get('crafting_table')), c['tableVisible'], c['chestVisible'],
        clip(c['nearbyHostiles'] / 6), c.get('recovery') is not None, bool(rec.get('returned')),
        rec.get('craftingTable') == 'missing', rec.get('supplyChest') == 'missing', rec.get('berrySource') == 'missing',
        a.get('produces') == item, 'withinReach' in a, bool(a.get('withinReach')), bool(a.get('usesCraftingTable')),
        'distance' in a, clip(a.get('distance', 0) / 24), a['triedRecently'], a['failedRecently']]
    compass = [action == d for d in DIRECTIONS]
    base = np.asarray(base + compass, dtype=float)
    kinds = np.asarray(kinds + compass + [a.get('produces') == item], dtype=float)
    gate = GATES @ kinds
    other = [held > 0, held + (stock or 0) >= qty, stock is None, c['tableVisible'],
             inv.get('stick', 0) >= 2, bool(a.get('withinReach'))]
    cross = np.outer([2 * f for f in flags] + [1 if f else -1 for f in other], kinds)
    cross[4:, 14:18] = 0
    if recipe:
        cross[4:6, 14:18] = np.reshape(recipe, (2, 4))
    x = np.concatenate(([1.], base, cross.ravel(), recent * gate))
    if x.size != 274 or not np.isfinite(x).all():
        raise ValueError('Invalid features')
    return base, x, gate


def goal(c, obs):
    _, phase, item, qty = key(c)
    inv = obs['inventory']
    held = min(1, inv.get(item, 0) / qty)
    stored = min(1, (obs['stocked'] or 0) / qty) if phase == 'project' else 0
    has = [any(k.endswith(s) and inv[k] > 0 for k in inv) for s in ('_log', '_planks', 'stick', 'crafting_table')]
    return np.array([1., phase == 'help', item == 'sweet_berries', held, stored, obs['stocked'] is not None, *has]), (
        stored if phase == 'project' else held) == 1


def targets(c, credit):
    _, phase, item, qty = key(c)
    old, new = c['before'], c['after']
    before, after = old['stocked'], new['stocked']
    held = old['inventory'].get(item, 0)
    now = new['inventory'].get(item, 0)
    needed = max(0, qty - ((before or 0) if phase == 'project' else 0))
    deposit = 0
    if phase == 'project' and c['selected'] == 'store_' + item and before is not None and after is not None:
        deposit = clip(min(needed, after - before, held - now))
    inspected = c['selected'] == 'inspect_supply_chest' and before is None and after is not None
    return np.array([float(c['outcome'] == 'failed'), clip(min(needed, now) - held), deposit,
                     credit + .25 * inspected])


def utility(y):
    return y[3] + .7 * y[1] + y[2] - y[0]


def adjust(p, x, error, rate):
    g = x * clip(error, -2, 2)
    idx = g != 0
    g = g[idx]
    m = .9 * p['mean'][idx] + .1 * g
    v = .9 * p['power'][idx] + .1 * g * g
    p['mean'][idx], p['power'][idx] = m, v
    p['w'][idx] += rate / (1 + x @ x) * g * np.minimum(1., 2 * np.abs(m) / np.sqrt(v + 1e-12))


def distance(a, b):
    d = a[1:-36] - b[1:-36]
    return d @ d


class Legacy:
    def __init__(self, state, learn=False, replay=True, recall=True, recent_memory=False, bounded=False,
                 earned=False, fade=False, supersede=False):
        self.state = deepcopy(state)
        self.learn, self.replay, self.recall, self.fifo = learn, replay, recall, recent_memory
        # Opt-in memory settings. They mirror boundedOutcomes, earnedMemory,
        # recencyRecall and supersede in src/online-learner.ts.
        self.bounded, self.earned, self.fade, self.supersede = bounded, earned, fade, supersede
        self.memory = self.state['memory']
        if self.state['version'] not in ('minecraft-online-v3', 'minecraft-online-v4'):
            raise ValueError('Expected V3 or V4')
        for p in [*self.state['heads'], self.state['value'], self.state['policy'], *self.state['recurrent'], *self.memory]:
            for k, v in p.items():
                p[k] = np.array(v, dtype=float)
        self.layers = [(np.array(l['weights']), np.array(l['bias'])) for l in state.get('ranker', {}).get('layers', [])]
        self.reset()

    def reset(self):
        self.segment = None
        self.recent = np.zeros(36)
        self.previous, self.trace = [], []

    def draw(self, limit, replay=False):
        name = 'replayRng' if replay else 'rng'
        self.state[name] = lcg(self.state[name])
        return self.state[name] * limit // 2**32

    def encode(self, c, i):
        recipe = c['recipe'][i] if self.state.get('recipeInputs') and c.get('recipe') else None
        return features(c, c['candidates'][i], self.recent if key(c) == self.segment else np.zeros(36), recipe)

    def weight(self, x):
        return utility([p['w'] @ x for p in self.state['heads']]) + self.state['policy']['w'] @ x

    def decision(self, x):
        heads = [p['w'] @ x for p in self.state['heads']]
        if self.bounded:
            heads[:3] = [clip(h) for h in heads[:3]]
        return utility(heads) + self.state['policy']['w'] @ x

    def score(self, c):
        n = len(c['candidates'])
        logits = np.zeros(n)
        if self.layers and n and c['objective']['item'] != 'free_play':
            h = np.array(c['menu'])
            for i, (w, b) in enumerate(self.layers):
                h = h @ w.T + b
                if i < len(self.layers) - 1:
                    h = np.maximum(0, h)
            logits = h[:, 0] * self.state['ranker']['scale']
        result = []
        history = np.stack([e['x'][1:-36] for e in self.memory]) if self.recall and self.memory else None
        for i, a in enumerate(c['candidates']):
            x = self.encode(c, i)[1]
            matches = []
            if history is not None:
                delta = history - x[1:-36]
                distances = np.einsum('ij,ij->i', delta, delta)
                # Vectorize rejection only. JS accumulates left to right, which
                # matters for ties at the boundary of the three nearest rows.
                for j in np.flatnonzero(distances < 1 + 1e-12):
                    d = np.cumsum(delta[j] * delta[j])[-1]
                    if d < 1:
                        matches.append((d, (1 - d) * utility(self.memory[j]['target']), j))
            nearest = sorted(matches, key=lambda pair: pair[0])[:3]
            mean = sum(v for d, v, j in nearest) / max(1, len(nearest))
            if self.fade and nearest:
                mean *= .97 ** min(int(j) for d, v, j in nearest)
            bonus = .3 * mean
            result.append(dict(id=a['id'], score=self.decision(x) + bonus + logits[i], recall=bonus,
                               general=logits[i]))
        return result

    def advance(self, base, target, surprise):
        signal = np.tanh(PROJECTION @ base + target)
        self.previous = []
        for i in range(9):
            s = i * 4
            z = np.concatenate(([1.], signal, self.recent[s:s+4]))
            rate = 1 if not i else (.1 + surprise) / (1 + i)
            act = np.tanh([p['w'] @ z for p in self.state['recurrent'][s:s+4]])
            self.previous.append((z, rate, act))
            self.recent[s:s+4] += rate * (act - self.recent[s:s+4])
            signal = self.recent[s:s+4]

    def recurrent(self, errors, gate):
        downstream = np.zeros(4)
        for i in reversed(range(len(self.previous))):
            z, rate, act = self.previous[i]
            upstream = np.zeros(4)
            for j in range(4):
                idx = i * 4 + j
                cell = self.state['recurrent'][idx]
                readout = np.array([p['w'][-36 + idx] for p in self.state['heads']])
                error = (downstream[j] + readout @ errors * gate[idx]) * rate * (1 - act[j] ** 2)
                upstream += error * cell['w'][1:5]
                adjust(cell, z, error, .1)
            downstream = upstream

    def imitate(self, x, rate):
        adjust(self.state['policy'], x, max(0, 1 - self.weight(x)), rate)

    def ranking(self, c, example):
        best = -math.inf
        diff = None
        for i, a in enumerate(c['candidates']):
            if (a['id'] == c['selected'] or a['failedRecently'] or
                    ('eligible' in c and a['id'] not in c['eligible'])):
                continue
            other = self.encode(c, i)[1]
            score = self.weight(other)
            if score > best and np.any(other != example['x']):
                best, diff = score, example['x'] - other
        if diff is None:
            return
        if c['outcome'] == 'failed':
            prior = self.state['policy']['w'] @ diff
            if prior > 0:
                adjust(self.state['policy'], diff, clip(-.25 - self.weight(diff), -prior, 0), 1)
        else:
            example['preference'] = diff
            self.imitate(diff, .8)

    def observe(self, c, source='self'):
        if c['outcome'] == 'cancelled':
            self.reset()
            return
        idx = next(i for i, a in enumerate(c['candidates']) if a['id'] == c['selected'])
        if key(c) != self.segment:
            self.reset()
            self.segment = key(c)
        base, x, gate = self.encode(c, idx)
        before, _ = goal(c, c['before'])
        after, done = goal(c, c['after'])
        value = self.state['value']
        credit = (1 if done else .95 * clip(value['w'] @ after)) - value['w'] @ before
        target = targets(c, credit)
        errors = target - np.array([p['w'] @ x for p in self.state['heads']])
        if not np.isfinite(errors).all():
            raise ValueError('Nonfinite feedback')
        if self.learn:
            self.recurrent(errors, gate)
            adjust(value, before, credit, .4)
            for p, e in zip(self.state['heads'], errors):
                adjust(p, x, e, .7)
            example = dict(x=x, target=target)
            if c['outcome'] == 'succeeded':
                for i, z in enumerate(self.trace):
                    adjust(self.state['heads'][3], z, credit, .18 * .5**i)
                if source == 'demonstration' and not c.get('routeProbe'):
                    self.ranking(c, example)
            elif source == 'self':
                if any(e['target'][0] and distance(e['x'], x) < .1 for e in self.memory):
                    self.memory[:] = [e for e in self.memory if e['target'][0] or distance(e['x'], x) >= .1]
                self.ranking(c, example)
            if self.supersede and source == 'self' and c['outcome'] == 'succeeded':
                self.memory[:] = [e for e in self.memory if not e['target'][0] or distance(e['x'], x) >= .1]
            if self.replay and self.memory:
                for _ in range(3):
                    e = self.memory[self.draw(len(self.memory), True)]
                    for p, t in zip(self.state['heads'], e['target']):
                        adjust(p, e['x'], t - p['w'] @ e['x'], .22)
                    if 'preference' in e:
                        self.imitate(e['preference'], .22)
            self.state['updates'] += 1
            if self.earned and source == 'self':
                def unexplained(e):
                    miss = e['target'] - np.array([p['w'] @ e['x'] for p in self.state['heads']])
                    return math.sqrt(miss @ miss / 4) + (
                        max(0, 1 - self.weight(e['preference'])) if 'preference' in e else 0)
                if len(self.memory) < 64:
                    self.memory.insert(0, example)
                else:
                    values = [unexplained(e) for e in self.memory]
                    least = min(values)
                    if math.sqrt(errors @ errors / 4) > least:
                        del self.memory[max(i for i, v in enumerate(values) if v == least)]
                        self.memory.insert(0, example)
            elif self.fifo and source == 'self':
                self.memory.insert(0, example)
                if len(self.memory) > 64:
                    self.memory.pop(8)
            elif len(self.memory) < 64:
                self.memory.append(example)
            else:
                slot = self.draw(self.state['updates'])
                if slot < 64:
                    self.memory[slot] = example
        self.trace = [] if c['outcome'] == 'failed' else [x, *self.trace[:1]]
        self.advance(base, target, clip(np.sqrt(errors @ errors / 4)))
        return target
