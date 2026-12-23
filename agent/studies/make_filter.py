"""Build a V5.3 candidate from a fresh V5.1 checkpoint. Nothing is fitted.

  python agent/studies/make_filter.py V51_CANDIDATE OUT_FILE [choice=thompson] [outcomes=binary] [hazard=.1] ...
"""
import _runtime  # noqa: F401
import hashlib
import json
import sys
from pathlib import Path

from route_filter import DEFAULTS, FORMAT, validate
from temporal import FORMAT as PARENT


def build(doc, options=None):
    if doc['format'] != PARENT or doc.get('routeResetFailures') or doc['visits']:
        raise ValueError('Use a fresh V5.1 baseline without a route cutoff')
    config = validate(options or {})
    return dict(doc, format=FORMAT, filter=config, beliefs={}, filterUpdates=0)


def main(parent, out, *pairs):
    options = {}
    for pair in pairs:
        name, value = pair.split('=', 1)
        if name not in DEFAULTS:
            raise ValueError('Unknown option ' + name)
        options[name] = value if isinstance(DEFAULTS[name], str) else type(DEFAULTS[name])(value)
    out = Path(out)
    if out.exists():
        raise FileExistsError(out)
    raw = json.dumps(build(json.loads(Path(parent).read_text()), options), allow_nan=False, separators=(',', ':')) + '\n'
    out.write_text(raw)
    print(out, hashlib.sha256(raw.encode()).hexdigest())


if __name__ == '__main__':
    main(*sys.argv[1:])
