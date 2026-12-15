# CLA-Craft evidence index

The directory date is the day the study started in India. The first two sessions were on 13 December. The continuation began at 00:30 IST on 14 December. Times inside the free-play CSV use UTC. Other trial durations are in milliseconds relative to each trial.

[Benchmark review](../../../CLA_CRAFT_BENCHMARK.md) · [Architecture](../../../cla-craft-model.md) · [Open-world record](../../../OPEN_WORLD_SESSION.md) · [Protocol](../../PROTOCOL.md) · [Current model state](../../../CLA_CRAFT_CURRENT_STATE.md) · [Next steps](../../../CLA_CRAFT_NEXT_STEPS.md)

## Pause after trial 111

**14 December 2026, 03:19:40 IST.** These cumulative extracts describe study `transfer-cbaPyT` through the cancellation of trial 112. The earlier 30-trial record is a subset. Do not add the two snapshots. The final paired review requires 25 more evaluations.

| File | Rows | Interpretation |
| --- | ---: | --- |
| [Transfer attempts](transfer-111.csv) | 113 | Eight completed development runs, 103 completed frozen evaluations and two cancellations. Filter on `scored=true` and `split=evaluation` for the frozen comparison, then `policy=online` for CLA-Craft alone. |
| [Frozen choices](choices-111.csv) | 90 | Each row summarizes one CLA-Craft evaluation. Sum `decisions` and `matches` to verify 2,424 choices. Restrict to `arm=full` for the 1,063 choices with an intact example buffer. |
| [Axe decisions](tools-111.csv) | 1,746 | All completed CLA-Craft project decisions across 48 frozen axe runs. Use `covered=true` for 210 cases with enough tools. A blank rank indicates an absent or excluded skill. Rank 1 is the chosen action. |
| [Development decisions](development-111.csv) | 262 | Reconstruct each selection before applying the feedback. Help actions are excluded from this choice count. The learning counter also includes completed help actions. |
| [Pause checksums](pause-111.sha256) | 814 | Checkpoints, archived ledgers, raw trial records, route tables, observation files and these four extracts. The local archive is `.learning/experiments/transfer-cbaPyT/pause-111/`. |

Use `dir` to join a trial to its decisions. A decision time is when the action outcome was logged. Scores use the preceding observation. Only an executed action has a measured outcome. [How to interpret the results](../../../CLA_CRAFT_CURRENT_STATE.md#survival-results-at-the-pause) · [Checks before resuming](../../../CLA_CRAFT_NEXT_STEPS.md#check-the-saved-state)

## Route evidence

| Artifact | Rows | How to read it |
| --- | ---: | --- |
| [Route learning](route-trips.csv) | 164 | Four worlds. Each has 32 learning trips and nine checks with an empty buffer. A positive `margin` favors the open side with retrieval off. |
| [Control without rehearsal](route-control.csv) | 164 | The control chose its own actions. It could still consult examples on learning trips. |
| [Physical trips with examples restored](route-restored.csv) | 16 | Compare two final checkpoints on two cues in four worlds. `reached` is a server-verified arrival. `withoutRecall` is a prediction on the same observation. |
| [What each retrieved example contributed](route-memory.csv) | 62 | The two candidates per restored trip have 57 matching slot contributions and five no-match rows. Only the slot column is zero-based. Sum `contribution` within a candidate. [Calculation and field definitions](../../PROTOCOL.md#checking-individual-memories) |

The first three files comprise **344** physical trips. The fourth explains the last 16. For the [worked example](../../../cla-craft-model.md#how-two-failures-changed-a-live-route), use seed 701, round 41 in the first file, then seed 701, round 43 in the last two.

## Records preserved at the earlier pause

| Artifact | Unit of observation | How to read it |
| --- | --- | --- |
| [Free play](free-play.csv) | 256 completed skills | Every row advanced the private model once. Position, inventory, health and hunger follow the action. Meals and swim events are outside this table. |
| [Save verification](save-verification.json) | Saved agent and chest | The agent's player data and the chest block entity match the final completed action and the 29 successful deposit deltas. The raw files were read offline and hashed. |
| Parameter changes (`parameters.csv`, local only) | 1,704 trainable scalars | The initial and final columns are the original 228-update checkpoint and the private 484-update endpoint. The ledger includes unchanged weights. |
| [Riverbank](shore.csv) | 16 physical tests | Pair on side and distance. `landed` requires a dry, grounded result with a second stable reading. `corrections` counts forced position events during each attempt. |
| [Chest access](reach.csv) | 24 physical inspections | Pair on layout. `opened` is a verified read within budget. The sealed case passes when `opened=false`. Check `matchedExpectation` for both types. |
| [Transfer at the pause](transfer-at-pause.csv) | 30 completed episodes and one cancellation | Use the `scored` flag. The cancelled attempt does not count. This is a historical snapshot of the schedule, not an additional batch of trials. |
| [Saved file checks](pause.sha256) | 33 file hashes | Includes local checkpoints, measurements and the original copies of the three changing transfer ledgers under `pause-030/`. |
| [Transfer code checks](transfer-source.sha256) | Source files used at continuation | Checks the common controller, executor, model, course and runner code. Generated at the continuation before any resumed play. |

Each parameter path uses zero-based arrays. Layer and unit labels start at one for readability. `delta = final − initial`. The multiplier is the sign and scale in the ranking equation. `directDeltaPerUnit` excludes the input value, so multiply it by the actual feature before interpreting a score change. It is blank for the goal-value and recurrent weights, which act indirectly. `Mean` and `MeanSquare` are the optimizer's running statistics. [Worked examples](../../../cla-craft-model.md#open-world-weight-changes)

The original episode logs, server logs and weights stay local under `.benchmark/` and `.learning/`. Their folders are excluded from Git. These commands check the local snapshot from the project root without starting Minecraft.

```sh
shasum -a 256 --check --quiet benchmark/results/2026-12-13/pause-111.sha256
shasum -a 256 --check benchmark/results/2026-12-13/pause.sha256
(cd .benchmark/frozen-transfer-111 && shasum -a 256 --check ../../benchmark/results/2026-12-13/transfer-source.sha256)
```

## Study identifiers

| Evidence | Local location relative to project root |
| --- | --- |
| Original berries | `.benchmark/evaluation-gufKqY` |
| Original tools, including the cancellation | `.benchmark/evaluation-P0sjs8` |
| Fresh tool case on seed 203 | `.benchmark/evaluation-SNJOFW` |
| Two-route learning | `.learning/experiments/routes-6e6Bij` |
| No-rehearsal control and restored checks | `.learning/experiments/control-lEIlkT` |
| Development and transfer probes | `.learning/experiments/transfer-cbaPyT` |
| Saved observation world | `.learning/open-world/session-Wpkvpw` |
| Riverbank | `.learning/experiments/shore-XARJie` |
| Chest access | `.learning/experiments/reach-ThrUGq` |

## Rebuild the cross-study review

[The review script](../../review.ts) requires a complete transfer schedule. A missing trial causes the check to fail. It rebuilds the development checkpoints and validates the frozen selections, verification events and route endpoints. The following command uses private local files. It does not launch Paper. With the inputs below, the [observation checks](../../session-evidence.ts) also regenerate the free-play, parameter and reach tables. The historical pause snapshot remains separate.

```sh
node benchmark/review.ts \
  --berries .benchmark/evaluation-gufKqY \
  --tools .benchmark/evaluation-P0sjs8 \
  --tools .benchmark/evaluation-SNJOFW \
  --routes .learning/experiments/routes-6e6Bij \
  --control .learning/experiments/control-lEIlkT \
  --transfer .learning/experiments/transfer-cbaPyT \
  --shore .learning/experiments/shore-XARJie \
  --reach .learning/experiments/reach-ThrUGq \
  --open-world .learning/open-world/session-Wpkvpw \
  --out benchmark/results/2026-12-13
```
