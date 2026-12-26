"""Invariants for the V5.2 belief, the V5.2 sequence encoder and the V5.3 route filter."""
import _runtime  # noqa: F401
import unittest

import torch

from belief import posterior, scope
from filter_policy import FilterPolicy
from legacy import DIRECTIONS
from make_filter import build
from route_filter import DEFAULTS, RouteFilter, validate
from route_sequence import STEPS, WIDTH, RouteSequence, encode_events, sequence_input

N, E, S, W = DIRECTIONS


def visit(action, reward, site='w/overworld/1/8/0', item='oak_log'):
    return dict(site=site, item=item, action=action, reward=reward)


class BeliefTests(unittest.TestCase):
    def test_scope_requires_grid_site_key(self):
        self.assertEqual(scope('w/overworld/1/8/-2'), 'w/overworld')
        self.assertIsNone(scope('new-0'))
        self.assertIsNone(scope('overworld/1/8/0'))
        self.assertIsNone(scope('w/overworld/1/8/x'))

    def test_posterior_follows_evidence_and_ignores_other_keys(self):
        visits = [visit(N, 1), visit(N, 1), visit(E, -1)]
        p = posterior(visits, visits[0]['site'], 'oak_log', DIRECTIONS, False)
        self.assertEqual(max(range(4), key=p.__getitem__), 0)
        self.assertTrue(all(0 <= x <= 1 for x in p))
        self.assertIsNone(posterior(visits, 'w/overworld/9/9/9', 'oak_log', DIRECTIONS, True))
        other = [visit(S, -1, site='w/nether/1/8/0')] * 5
        self.assertEqual(posterior(other + visits, visits[0]['site'], 'oak_log', DIRECTIONS, True), p)

    def test_sequence_input_is_chronological_bounded_and_candidate_relative(self):
        visits = [visit(E, -1), visit(N, 1)] + [visit(S, -1)] * 20
        x = sequence_input(visits, visits[0]['site'], 'oak_log', [N, E])
        self.assertEqual(tuple(x.shape), (2, STEPS, WIDTH))
        # Newest stored first. The last row is the most recent matching visit.
        self.assertEqual(x[1, -1, :2].tolist(), [1., -1.])
        self.assertEqual(x[0, -2, :2].tolist(), [1., 1.])
        self.assertEqual(x[:, :-2].count_nonzero(), 0)
        self.assertIsNone(sequence_input(visits, 'elsewhere', 'oak_log', [N, E]))
        self.assertEqual(len(encode_events([(N, 1)] * 30, [N])[0]), STEPS)
        self.assertEqual(tuple(RouteSequence()(x).shape), (2,))


class FilterTests(unittest.TestCase):
    def filter(self, **options):
        return RouteFilter(options, {})

    def test_configuration_and_checkpoint_shape(self):
        self.assertEqual(validate({}), DEFAULTS)
        for bad in (dict(hazard=0), dict(error=.5), dict(choice='ucb'), dict(capacity=0), dict(other=1)):
            with self.assertRaises(ValueError):
                validate(bad)
        parent = dict(format='craft-v5.1', visits=[])
        doc = build(parent, dict(choice='thompson'))
        self.assertEqual((doc['format'], doc['beliefs'], doc['filterUpdates']), ('craft-v5.3', {}, 0))
        with self.assertRaises(ValueError):
            build(dict(parent, visits=[visit(N, 1)]))

    def test_no_state_before_first_visit_and_keys_are_separate(self):
        f = self.filter()
        self.assertIsNone(f.scores('a', 'log', DIRECTIONS))
        f.update('a', 'log', N, 'found', 1)
        self.assertIsNone(f.scores('b', 'log', DIRECTIONS))
        self.assertIsNone(f.scores('a', 'berries', DIRECTIONS))
        scores = f.scores('a', 'log', [E, N])
        self.assertGreater(scores[1], scores[0])

    def test_found_then_repeated_empty_reverses_preference(self):
        f = self.filter()
        for t in range(3):
            f.update('a', 'log', N, 'found', t)
        self.assertEqual(max(DIRECTIONS, key=lambda a: f.values('a', 'log', [a])[0]), N)
        for t in range(3):
            f.update('a', 'log', N, 'empty', t)
        v = f.values('a', 'log', DIRECTIONS)
        self.assertLess(v[0], min(v[1:]))
        self.assertAlmostEqual(sum(f.beliefs['a|log']['good']), 1)

    def test_blocked_changes_passability_only_when_split(self):
        split, binary = self.filter(), self.filter(outcomes='binary')
        for f in (split, binary):
            f.update('a', 'log', N, 'found', 1)
        good = list(split.beliefs['a|log']['good'])
        passable = split.beliefs['a|log']['open'][0]
        split.update('a', 'log', N, 'blocked', 2)
        binary.update('a', 'log', N, 'blocked', 2)
        self.assertEqual(split.beliefs['a|log']['good'], good)
        self.assertLess(split.beliefs['a|log']['open'][0], passable)
        self.assertEqual(binary.beliefs['a|log']['open'], [DEFAULTS['openPrior']] * 4)
        self.assertLess(binary.beliefs['a|log']['good'][0], good[0])
        # One transient block must not abandon a known good exit.
        self.assertEqual(max(DIRECTIONS, key=lambda a: split.values('a', 'log', [a])[0]), N)
        for t in range(6):
            split.update('a', 'log', N, 'blocked', 3 + t)
        self.assertNotEqual(max(DIRECTIONS, key=lambda a: split.values('a', 'log', [a])[0]), N)

    def test_capacity_evicts_least_recently_updated_key(self):
        f = self.filter(capacity=2)
        f.update('a', 'log', N, 'found', 1)
        f.update('b', 'log', N, 'found', 2)
        f.update('a', 'log', N, 'found', 3)
        f.update('c', 'log', N, 'found', 4)
        self.assertEqual(sorted(f.beliefs), ['a|log', 'c|log'])

    def test_thompson_is_repeatable_and_explores(self):
        f = self.filter(choice='thompson')
        picks = set()
        for t in range(40):
            f.update('a', 'log', N if t % 2 else E, 'found' if t % 2 else 'empty', t)
            first = f.scores('a', 'log', DIRECTIONS)
            self.assertEqual(first, f.scores('a', 'log', DIRECTIONS))
            picks.add(first.index(max(first)))
        self.assertGreater(len(picks), 1)

    def test_invalid_state_and_observation_are_rejected(self):
        with self.assertRaises(ValueError):
            RouteFilter({}, {'a|log': dict(good=[.5, .5, .5, .5], open=[.9] * 4, n=1, t=1)})
        with self.assertRaises(ValueError):
            self.filter().update('a', 'log', N, 'lost', 1)
        self.assertTrue(torch.isfinite(torch.tensor(self.filter().values('a', 'log', DIRECTIONS) or [0.])).all())


class PolicyTests(unittest.TestCase):
    """Which game events reach the filter, without loading a network."""
    def policy(self, **options):
        p = FilterPolicy.__new__(FilterPolicy)
        p.doc = dict(visits=[], filterUpdates=0)
        p.filter = RouteFilter(options, {})
        p.pending, p.reset_after = None, 0
        return p

    @staticmethod
    def step(action, outcome, site='w/overworld/0/10/0', **extra):
        return dict(segment=1, phase='project', objective=dict(item='oak_log', quantity=1), site=site,
                    selected=action, outcome=outcome, **extra)

    def kinds(self, p):
        return p.doc['filterUpdates'], {k: b['n'] for k, b in p.filter.beliefs.items()}

    def test_failed_walk_is_blocked_unless_the_caller_says_empty(self):
        p = self.policy()
        p.remember(self.step(N, 'failed'), False)
        b = p.filter.beliefs['w/overworld/0/10/0|oak_log']
        self.assertEqual(b['good'], [.25] * 4)
        self.assertLess(b['open'][0], DEFAULTS['openPrior'])
        p.remember(self.step(E, 'failed', search='empty'), False)
        self.assertLess(b['good'][1], .25)
        self.assertEqual(p.doc['filterUpdates'], 2)
        self.assertEqual([v['reward'] for v in p.doc['visits']], [-1, -1])
        with self.assertRaises(ValueError):
            p.remember(self.step(E, 'failed', search='lost'), False)

    def test_walk_then_pickup_credits_the_original_site(self):
        p = self.policy()
        p.remember(self.step(N, 'succeeded'), False)
        self.assertEqual(p.doc['filterUpdates'], 0)
        p.remember(self.step('gather_log_1', 'succeeded', site='w/overworld/0/10/-2'), True)
        self.assertEqual(self.kinds(p), (1, {'w/overworld/0/10/0|oak_log': 1}))
        self.assertGreater(p.filter.beliefs['w/overworld/0/10/0|oak_log']['good'][0], .25)

    def test_only_a_second_search_marks_the_first_walk_empty(self):
        for follow, expected in (('craft_stick', 0), ('gather_log_1', 0), (E, 1)):
            p = self.policy()
            p.remember(self.step(N, 'succeeded'), False)
            p.remember(self.step(follow, 'succeeded' if follow == E else 'failed'), False)
            self.assertEqual(p.doc['filterUpdates'], expected, follow)
        self.assertLess(p.filter.beliefs['w/overworld/0/10/0|oak_log']['good'][0], .25)
        binary = self.policy(outcomes='binary')
        binary.remember(self.step(N, 'succeeded'), False)
        binary.remember(self.step(E, 'succeeded'), False)
        self.assertEqual(binary.doc['filterUpdates'], 0)

    def test_state_survives_a_json_writer_that_drops_decimal_points(self):
        import json
        f = RouteFilter({}, {})
        f.update('a', 'log', N, 'found', 1)
        f.beliefs['a|log']['open'][0] = 1.
        stored = json.loads(json.dumps(f.beliefs).replace('1.0', '1'))
        self.assertIs(type(stored['a|log']['open'][0]), int)
        again = RouteFilter(json.loads('{"sharpness": 1, "openPrior": 0.9}'), stored)
        self.assertEqual(again.values('a', 'log', DIRECTIONS), f.values('a', 'log', DIRECTIONS))
        self.assertIs(type(again.beliefs['a|log']['open'][0]), float)


if __name__ == '__main__':
    unittest.main()
