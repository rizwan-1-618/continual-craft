# Python policy

The TypeScript client observes Minecraft and executes skills. This folder scores the offered actions and learns from their outcomes. One private worker process runs per agent and speaks JSON lines over a pipe. It has no network access.

## Runtime

These modules are loaded by [the worker](worker.py). The checkpoint's `format` field selects the policy class.

| Checkpoint format | Class | Adds |
| --- | --- | --- |
| `minecraft-online-v3` base only | [`Legacy`](legacy.py) | The 1,704-parameter reference learner with 64 stored examples. |
| `craft-v5` | [`Adaptive`](adaptive.py) | A dense menu scorer, anchors, replay and a 64-visit site memory. |
| `craft-v5.1` | [`Continual`](continual.py) | Two GRUs over recent actions and a learned route re-ranker ([`temporal.py`](temporal.py)). |
| `craft-v5.2` | [`SequencePolicy`](sequence_policy.py) | A recurrent exit scorer ([`route_sequence.py`](route_sequence.py)) and an optional pooled belief ([`belief.py`](belief.py)). |
| `craft-v5.3` | [`FilterPolicy`](filter_policy.py) | A per-site Bayesian route filter with no trained route weights ([`route_filter.py`](route_filter.py)). |

Each class extends the one above it. [`network.py`](network.py) holds the dense scorer and [`rehearsal.py`](rehearsal.py) the optional temporal replay bank.

## Studies

[`studies/`](studies) holds every script that fits, builds, evaluates or audits a checkpoint. Run them from the repository root, for example `.venv/bin/python -B agent/studies/filter_eval.py ...`. The [run guide](../docs/RUNNING.md) lists the full command sequence for each version.

| Version | Fit or build | Evaluate and audit |
| --- | --- | --- |
| V5 | `scale.py` | `study.py`, `report.py` |
| V5.1 | `train_temporal.py` | `check_temporal.py`, `check_masks.py`, `four.py`, `route_recheck.py`, `report_temporal.py` |
| V5.2 | `train_sequence.py` | `sequence_eval.py`, `check_rehearsal.py`, `interference.py`, `check_live_routes.py` |
| V5.3 | `make_filter.py` | `filter_eval.py`, `check_live_routes.py` |

## Tests

```sh
.venv/bin/python -B -m unittest discover -s agent/tests
```

The environment is pinned in [`requirements.txt`](requirements.txt).
