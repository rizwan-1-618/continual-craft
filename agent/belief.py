"""Bounded Bayesian inference over which routes work and how noisy visits are."""
from itertools import combinations, product

import numpy as np

from legacy import DIRECTIONS

# Ten latent states on four compass directions. Separate places may
# independently have one or two productive exits. The shared variable is
# evidence reliability and turnover, never the identity of a useful exit.
_STATES = [frozenset(x) for k in (1, 2) for x in combinations(DIRECTIONS, k)]
_PRIOR = np.array([.8 / 4] * 4 + [.2 / 6] * 6)
_GOOD = np.array([[float(a in s) for a in DIRECTIONS] for s in _STATES])
_ALT = np.array([[float(len(s) == len(t) and len(s ^ t) == 2) for t in _STATES] for s in _STATES])
_ALT /= _ALT.sum(axis=1, keepdims=True)
_RATES = np.array(list(product([.01, .12], [.003, .12, .24])))
_HAZARD, _ERROR = _RATES[:, 0:1], _RATES[:, 1:2]
_LIKELIHOOD = {(a, r): np.where(_GOOD[:, i] == (r > 0), 1 - _ERROR, _ERROR)
               for i, a in enumerate(DIRECTIONS) for r in (-1, 1)}


def scope(site):
    # siteKey(world, dimension, position) ends in three integer grid cells.
    # No pooling for an opaque identifier or across dimensions or worlds.
    parts = site.rsplit('/', 3)
    if len(parts) != 4 or '/' not in parts[0]:
        return None
    try:
        for s in parts[1:]:
            int(s)
    except ValueError:
        return None
    return parts[0]


def posterior(visits, site, item, exits, pooled):
    key = (site, item)
    namespace = scope(site) if pooled else None
    local = {}
    log_weights = np.zeros(len(_RATES))
    # Replay at most the last 64 visits, oldest first. Each key has its
    # own conditional distribution under each of the six rate settings.
    for v in reversed(visits[:64]):
        cue = v['site'], v['item']
        if cue == key:
            if v['action'] not in exits:
                continue
        elif namespace is None or scope(v['site']) != namespace:
            continue
        weighted = local.get(cue, _PRIOR) * _LIKELIHOOD[v['action'], v['reward']]
        prob = weighted.sum(axis=1)
        log_weights += np.log(prob)
        state = weighted / prob[:, None]
        local[cue] = (1 - _HAZARD) * state + _HAZARD * (state @ _ALT)
    if key not in local:
        return None
    weights = np.exp(log_weights - log_weights.max())
    predictive = (weights / weights.sum()) @ local[key] @ _GOOD
    return [float(predictive[DIRECTIONS.index(a)]) for a in exits]
