# CLA-Craft reliability study

18 December 2026 IST · experiments branch · offline checks only

The [Survival delivery repair](V51-SURVIVAL.md) changed a physical skill. This study examines how V5 and V5.1 restore learned state, learn preferences and use old route feedback. It leaves the fitted checkpoints and the default model unchanged.

## What failed and what changed

### A restored worker forgot its visits

The live worker received the latest base from `open-model.json` and the starting network from `initial-head.json`. In a real subprocess test the worker saved one learned visit and the next worker saw zero. The existing session audit started at the beginning and replayed the events, so it missed the restart defect.

[PyTorch's checkpoint guidance](https://docs.pytorch.org/tutorials/beginner/saving_loading_models) recommends saving the components needed to continue training together. Our TypeScript and Python implementations share JSON files. The [session loader](../../src/session-policy.ts) now takes one explicit starting point for both components. Live sessions load both open files. Replay reads both initial files and cannot save over the active pair. A saved adaptive pair has an `open-pair.json` manifest with both SHA-256 digests. A mismatch stops the load. The original unmodified pair can start without a manifest.

The [integration test](../../training/v5-check.ts) now closes and reopens a real worker, compares the entire head, checks a remembered site, and swaps the original head back in to verify rejection. Frozen and adaptive V5 and V5.1 passed. A manifest detects a torn save. It cannot recover a previous generation. Pre-manifest adaptive folders can still be replayed with their recorded settings. An old modified pair without a manifest cannot be loaded directly as a verified live pair. The launcher still creates a new world each time.

### Blocked choices entered preference learning

TypeScript already selected legal actions. Python had been comparing the chosen action to every offered alternative during learning, including actions the controller blocked. V5.1 could even use blocked exits when adjusting the score of the sole legal exit. The real-worker test reproduced that adjustment.

[Huang and Ontañón](https://arxiv.org/abs/2006.14171) study invalid action masking in policy gradients. [TorchRL's masked distribution](https://docs.pytorch.org/rl/stable/reference/generated/torchrl.modules.MaskedCategorical.html) illustrates excluding invalid alternatives. CLA-Craft uses supervised and feedback losses. The transferable principle here is to compare choices within the same legal set that was available during action selection.

The [bridge](../../src/python-bridge.ts) computes eligibility before updating failure counters. The [V5 scorer](../../agent/adaptive.py) restricts preference examples and replay to legal choices, remapping the selected index. The [V5.1 extension](../../agent/continual.py) uses that same subset for the residual preference loss. The legacy pairwise comparator respects the supplied mask. A forced action can still teach an outcome and update site memory. A malformed failed replay entry with no alternative formerly produced infinite loss. Such entries now fail validation. New sessions record `maskChoices` so archived traces retain their historical scoring behavior.

### What changed on the recorded stream

The [retention check](../../benchmark/results/v51/mask-retention.json) replays the same 460 simulated training outcomes against two fresh copies of the V5.1 candidate. All selected actions were legal. The controller filtered at least one choice on 287 menus, with 108 forced actions. The 3,951 validation menus have separate group IDs. This test measures exact menu choices and cross-entropy for the dense and temporal networks.

| Measure | Original | Masked |
| --- | ---: | ---: |
| Preference updates on forced actions | 67 | 0 |
| Total preference updates | 399 | 332 |
| Temporal updates including outcome prediction | 460 | 460 |
| Validation matches before | 3,917 | 3,917 |
| Validation matches after | 3,915 | 3,915 |
| Cross-entropy after, lower is better | 0.048972 | 0.048980 |

The label correction eliminated 67 unsupported comparisons. Both arms lost two net matches and the masked loss was slightly higher. There is no evidence here of better task completion. Previously saved replay rows lack historical eligibility, so this change can filter newly created examples only.

## When should an old route stop counting?

[Garivier and Moulines](https://arxiv.org/abs/0805.3415) analyze discounting and sliding windows in changing bandit problems. We tested a simpler local cutoff in the visit reader. When a previously successful exit fails once or twice consecutively, retain those failures and newer observations for that site and goal. Keep the underlying 64 visits intact. The lookup bonus, route scorer and route training inputs use the same cutoff. This heuristic does not implement UCB.

The [route check](../../benchmark/results/v51/route-recheck.json) uses six permutations excluded from the earlier four-exit study, seed 18291, the same three sites and three goals, and a hidden shift of two exits. Each arm gets the chosen action's feedback, with zero or 15% independent flip probability. There are 864 correlated attempts per condition. Delayed recall requires the same correct direction under all menu rotations at the phase boundaries.

| Memory policy | Clean | Noisy | Noisy delayed / 108 |
| --- | ---: | ---: | ---: |
| Current V5.1 | 624 | 520 | 96 |
| Cut after one failure | 678 | 504 | 66 |
| Cut after two failures | 624 | 517 | 96 |
| Last observed outcome | 676 | 520 | 62 |

The single-failure cutoff helped after clean reversals but lost 30 delayed checks under noise. Keep `routeResetFailures` at zero by default. Values 1 and 2 are experimental and set only on in-memory copies by the [study runner](../../agent/studies/route_recheck.py). These repeated synthetic menus do not measure open-world navigation.

## Workflow

The combined offline run passed 10 Python unit tests, both workers in frozen and adaptive modes, and 1,992 V3/V4 parity decisions with no selection differences. Both reports matched the standalone runs byte for byte. The 96 TypeScript tests and strict type check passed. The earlier eight-trial delivery report was unchanged on replay. No Paper server was started for this study.

Run the [offline checks](../RUNNING.md#continual-learning-regression-checks) before comparing new heads. Preserve the old control, run the restart check and inspect the retention and route reports separately. The next experiment should record explicit evidence of a blocked path separately from a walk that produced no item. Test these signals on fresh layouts with intermittent obstruction and with a permanent route change. Require both recovery speed and delayed recall before changing the default.
