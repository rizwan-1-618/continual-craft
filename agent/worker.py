"""Private JSONL process, one learner per Minecraft agent. No network access."""
import json
import sys
from pathlib import Path
from legacy import Legacy


def load(req):
    state = req['base']
    flags = dict(learn=req['learn'], recent_memory=req.get('recentMemory', False),
                 replay=req.get('replay', True), recall=req.get('recall', True))
    if req.get('earnedMemory'):
        flags.update(bounded=True, earned=True, fade=True, supersede=True)
    if req.get('head'):
        import torch
        from adaptive import Adaptive
        torch.set_num_threads(1)
        doc = json.loads(Path(req['head']).read_text())
        if doc['features'] != req['features']:
            raise ValueError('Feature mismatch')
        from temporal import FORMAT
        from route_sequence import FORMAT as SEQUENCE
        from route_filter import FORMAT as FILTER
        if doc['format'] == FILTER:
            from filter_policy import FilterPolicy
            return FilterPolicy(state, doc, protection=req.get('protection', True), **flags)
        if doc['format'] == SEQUENCE:
            from sequence_policy import SequencePolicy
            return SequencePolicy(state, doc, protection=req.get('protection', True), **flags)
        if doc['format'] == FORMAT:
            from continual import Continual
            return Continual(state, doc, protection=req.get('protection', True), **flags)
        return Adaptive(state, doc, protection=req.get('protection', True), **flags)
    return Legacy(state, **flags)


def handle(model, req):
    op = req['op']
    if op == 'reset':
        model.reset()
    elif op == 'choose':
        c = req['context']
        rows = model.score(c)
        available = set(req['eligible'])
        for row in rows:
            row['eligible'] = row['id'] in available
        best = max((r for r in rows if r['eligible']), key=lambda r: r['score'], default={})
        return dict(selected=best.get('id'), rows=rows)
    elif op == 'inventory':
        # Plancraft uses its own closed-inventory recipe graph. Compare the
        # available menu networks without Minecraft movement or the V3 base.
        import torch
        from temporal import window
        if model.learn or not hasattr(model, 'net'):
            raise ValueError('Inventory evaluation requires a frozen V5 model')
        with torch.no_grad():
            x = torch.tensor(req['menu'], dtype=torch.float32)
            score = model.net(x).flatten()
            if hasattr(model, 'core'):
                history = torch.tensor([window(req['history'])], dtype=torch.float32)
                scale = req.get('scale', model.doc.get('inventoryScale', 1))
                if not 0 <= scale <= 1:
                    raise ValueError('Invalid inventory scale')
                score = score + scale * model.core(x[None], history)[0][0]
            if not torch.isfinite(score).all():
                raise ValueError('Non-finite inventory score')
            score[req.get('blocked', [])] = -torch.inf
            if not torch.isfinite(score).any():
                raise ValueError('No legal inventory choices')
            return int(score.argmax())
    elif op == 'observe':
        model.observe(req['context'], req.get('source', 'self'))
        return model.state['updates']
    elif op == 'snapshot':
        return dict(base=model.state, **(dict(head=model.snapshot()) if hasattr(model, 'snapshot') else {}))
    else:
        raise ValueError('Unknown operation')


def main():
    model = None
    for line in sys.stdin:
        try:
            req = json.loads(line)
            if req['op'] == 'init':
                model = load(req)
                data = True
            else:
                data = handle(model, req)
            print(json.dumps(dict(ok=True, data=data), allow_nan=False, default=lambda x: x.tolist(),
                             separators=(',', ':')), flush=True)
        except Exception as error:
            print(json.dumps(dict(ok=False, error=str(error))), flush=True)
            return


if __name__ == '__main__':
    main()
