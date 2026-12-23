"""Small deterministic memory tests. No trained weights or Minecraft client required."""
import _runtime  # noqa: F401
import unittest
from adaptive import Adaptive


class MemoryTest(unittest.TestCase):
    def setUp(self):
        self.m = Adaptive.__new__(Adaptive)
        self.m.doc = {'visits': []}
        self.m.recall = True
        self.m.reset()
        self.c = dict(site='overworld/0/0/0', selected='explore_east', outcome='succeeded',
                      segment=1, phase='project', objective=dict(item='paper', quantity=1))

    def test_requires_gain(self):
        self.m.remember(self.c, False)
        self.assertEqual(self.m.doc['visits'], [])
        self.m.remember(dict(self.c, selected='harvest_sugar_cane', site='new'), True)
        self.assertEqual(self.m.lookup(self.c, 'explore_east'), .5)
        self.assertEqual(self.m.lookup(dict(self.c, site='new'), 'explore_east'), 0)
        self.assertEqual(self.m.lookup(dict(self.c, objective=dict(item='book')), 'explore_east'), 0)
        self.m.recall = False
        self.assertEqual(self.m.lookup(self.c, 'explore_east'), 0)

    def test_pending_credit_resets(self):
        self.m.remember(self.c, False)
        self.m.reset()
        self.m.remember(dict(self.c, selected='pickup_3'), True)
        self.m.remember(self.c, False)
        self.m.remember(dict(self.c, segment=2, selected='pickup_3'), True)
        self.assertEqual(self.m.doc['visits'], [])

    def test_recent_failures_and_capacity(self):
        for i in range(65):
            self.m.remember(dict(self.c, site=str(i)), True)
        self.assertEqual(len(self.m.doc['visits']), 64)
        self.assertEqual(self.m.lookup(dict(self.c, site='0'), 'explore_east'), 0)
        for _ in range(3):
            self.m.remember(dict(self.c, outcome='failed'), False)
        self.m.remember(self.c, True)
        self.assertEqual(self.m.lookup(self.c, 'explore_east'), .5 - .25 - .125)


if __name__ == '__main__':
    unittest.main()
