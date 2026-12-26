"""Invariants for the trainable history and visit encoders."""
import _runtime  # noqa: F401
import unittest

import torch

from continual import Continual, route_input
from network import encode
from temporal import FORMAT, WINDOW, Temporal, restore_core, window
from train_temporal import attach


class TemporalTests(unittest.TestCase):
    def test_history_bound_and_label_isolation(self):
        events = [[i] * 48 for i in range(WINDOW + 2)]
        self.assertEqual(window(events), events[2:])
        self.assertEqual(window([]), [[0] * 48] * WINDOW)
        sample = dict(group='g', x=[[1] * 44, [0] * 44], y=0)
        marks = [dict(sample, segment=[1], feedback=[1, 0, 0]), dict(sample, segment=[1], feedback=[0, 1, 0]),
                 dict(sample, segment=[2], feedback=[0, 0, 0])]
        inputs, _ = attach([sample] * 3, marks)
        self.assertEqual(inputs[0].count_nonzero(), 0)
        self.assertEqual(inputs[1, -1, -4:].tolist(), [1, 0, 0, 1])
        self.assertEqual(inputs[2].count_nonzero(), 0)

    def test_route_only_sees_matching_experiences(self):
        visits = [dict(site='x', item='book', action='east', reward=r) for r in [1, -1, 1, 1, -1]]
        self.assertIsNone(route_input(visits, 'y', 'book', ['east']))
        self.assertIsNone(route_input(visits, 'x', 'bread', ['east']))
        self.assertIsNone(route_input(visits, 'x', 'book', ['west']))
        self.assertEqual(route_input(visits, 'x', 'book', ['west', 'east']).tolist(),
                         [[0, 0, 0, 0, 1], [1, 1, -1, 1, 0]])

    def test_route_cutoff_is_local_and_preserves_evidence(self):
        policy = Continual.__new__(Continual)
        hit = dict(site='home', item='paper', action='explore_east', reward=1)
        miss = dict(hit, reward=-1)
        other = dict(hit, item='book')
        visits = [miss, other, hit, dict(hit, site='river')]
        policy.reset_after = 0
        self.assertIs(policy.route_visits(visits, 'home', 'paper'), visits)
        policy.reset_after = 1
        self.assertEqual(policy.route_visits(visits, 'home', 'paper'), [miss])
        self.assertEqual(policy.route_visits(visits, 'home', 'book'), [other])
        policy.reset_after = 2
        self.assertEqual(policy.route_visits(visits, 'home', 'paper'), [miss, hit])
        self.assertEqual(policy.route_visits([miss] + visits, 'home', 'paper'), [miss, miss])
        self.assertEqual(len(visits), 4)

    def test_masked_failure_and_positive_use_remapped_label(self):
        c = dict(candidates=[dict(id=i) for i in ['a', 'b', 'c']], eligible=['a', 'c'])
        allowed = Continual.legal_indices(c)
        self.assertEqual(allowed, [0, 2])
        for failed in (True, False):
            scores = torch.tensor([0., 100., 1.], requires_grad=True)
            loss = Continual.preference_loss(scores[allowed], dict(y=1, failed=failed))
            loss.backward()
            self.assertEqual(scores.grad[1], 0.)
            self.assertEqual(scores.grad[2] > 0, failed)

    def test_failed_singleton_cannot_create_infinite_loss(self):
        with self.assertRaisesRegex(ValueError, 'legal alternative'):
            Continual.preference_loss(torch.tensor([1.]), dict(y=0, failed=True))

    def test_param_count_and_bad_checkpoint(self):
        model = Temporal()
        self.assertEqual(sum(p.numel() for p in model.parameters()), 66436)
        doc = dict(format=FORMAT, window=WINDOW, core=encode(model))
        self.assertEqual(encode(restore_core(doc)), doc['core'])
        with self.assertRaises(ValueError):
            restore_core(dict(doc, window=WINDOW + 1))
        doc['core']['context.weight'][0][0] = float('nan')
        with self.assertRaises(ValueError):
            restore_core(doc)

    def test_menu_order_and_gradient_flow(self):
        torch.manual_seed(17)
        model = Temporal()
        x, h = torch.rand(2, 3, 44), torch.rand(2, WINDOW, 48)
        scores, _ = model(x, h)
        torch.testing.assert_close(scores.flip(1), model(x.flip(1), h)[0])
        scores.sum().backward()
        for gru in [model.fast, model.slow]:
            self.assertGreater(gru.weight_hh_l0.grad.abs().sum().item(), 0)


if __name__ == '__main__':
    unittest.main()
