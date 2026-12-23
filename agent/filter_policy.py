"""Opt-in V5.3. V5.1 crafting and inventory behavior with a Bayesian route filter.

The V5.1 route layer stays in the checkpoint untouched and is bypassed. No
route weights are trained here. All route adaptation is the stored belief.
"""
from continual import Continual
from legacy import DIRECTIONS, key
from route_filter import FORMAT, RouteFilter
from temporal import FORMAT as PARENT


class FilterPolicy(Continual):
    def __init__(self, state, head, **options):
        if type(head['filterUpdates']) is not int or head['filterUpdates'] < 0:
            raise ValueError('Invalid filter update count')
        if not isinstance(head.get('filter'), dict) or not isinstance(head.get('beliefs'), dict):
            raise ValueError('Missing route filter state')
        if head.get('routeResetFailures'):
            raise ValueError('Filter and hard reset cannot be combined')
        super().__init__(state, dict(head, format=PARENT), **options)
        self.doc['format'] = FORMAT
        self.filter = RouteFilter(self.doc['filter'], self.doc['beliefs'])

    def route_evidence(self, visits, site, item, ids):
        return self.filter.scores(site, item, ids)

    def learn_visit(self, prior, visit, c, origin):
        pass

    def note(self, site, item, action, kind):
        self.doc['filterUpdates'] += 1
        self.filter.update(site, item, action, kind, self.doc['filterUpdates'])

    def remember(self, c, acquired):
        waiting = self.pending if self.pending and self.pending['key'] == key(c) else None
        visits = self.doc['visits']
        latest = visits[0] if visits else None
        super().remember(c, acquired)
        visit = visits[0] if visits and visits[0] is not latest else None
        own = c['selected'] in DIRECTIONS
        split = self.filter.config['outcomes'] == 'split'
        if waiting and split and own:
            # The walk completed and the agent chose to search again without
            # collecting anything. Any other follow-up, such as crafting or a
            # failed attempt to gather, says nothing reliable about the exit.
            self.note(waiting['site'], waiting['item'], waiting['action'], 'empty')
        if visit:
            # The caller may say why a search failed. Without that, a failed
            # exploration skill means the walk itself did not complete.
            kind = 'found' if visit['reward'] > 0 else c.get('search') or 'blocked'
            if kind not in ('found', 'empty', 'blocked'):
                raise ValueError('Invalid search outcome')
            self.note(visit['site'], visit['item'], visit['action'], kind)
