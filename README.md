# Continual Craft

**CLA-Craft** is a Minecraft Survival agent built to study continual learning. If a wall blocks the path to a forest, can the agent find another way around and still remember where the wood is? We replay its decisions and repeat challenges in Minecraft Java to study how learned weights, memory and hand-written rules affect recovery.

The latest experiment on this branch pairs the **V3 search base with the V5.3 route filter**. The full model has **316,301 parameters**, including the original 1,704-parameter online learner. V5.3 adds a table of route probabilities to V5.1 without adding trainable parameters. V5.1 remains the baseline.

[Latest Survival results](docs/LATEST_TESTS.md) · [Build and test V5.3](docs/studies/V53.md#how-to-build-and-test-it) · [Run the agent](docs/RUNNING.md) · [All documentation](docs/README.md)

## V5.3 route filter

For each location and goal, the [Bayesian filter](agent/route_filter.py) tracks two probabilities for each compass direction. Can the agent walk that way? Will it find the resource? A wall lowers the first estimate. Walking through an open exit and finding nothing lowers the second. The agent can then reconsider a previously useful route when the obstruction clears.

In the [route study](docs/studies/V53.md), V5.3 chose a productive exit 1,163 more times than V5.1 in 288,000 attempts across 200 simulated worlds, a gain of 0.4 percentage points. Both collected 48 of 64 logs on the original Survival course. In one run with walled exits, V5.3 collected 41 logs and V5.1 collected 31.

## Open-world tests · 24 December 2026

- **Earned memory** is optional. With `--earned-memory`, the base learner gives hard-to-predict experiences priority in its 64 slots, discounts older matches, bounds outcome forecasts and clears stale failures after a similar success. The [memory settings](docs/MODEL.md#earned-memory-an-opt-in-alternative) apply to adaptive sessions.
- **Returning to the chest** is a change to the [delivery rules](src/order-policy.ts). When the agent has enough goods to finish an order but is too far away to deposit them, it can walk back to the known chest.

Across 16 matched 15-minute Survival runs, the updated controller finished **88 projects versus 77** for the previous controller. We tested each controller with V5.3 under both memory settings. The entire lead came from snowy seed `42896` (18–6). Across the other three seeds, the updated controller finished 70 projects and the previous one finished 71.

In a separate test of fresh starts with earned memory, the agent made a delivery within 90 seconds in **26 of 47 worlds**. The [full report](docs/LATEST_TESTS.md#fresh-seeds) lists the seeds, spawn biomes, failures and replay checks.

## Earlier experiments

[Architecture](#how-the-agent-works) · [Training](#training-the-three-checkpoints) · [Route experiment](#experiment-1-can-the-agent-remember-a-reversed-route) · [Delivery experiment](#experiment-2-what-helped-the-agent-finish-an-order) · [Reproduce the analysis](#reproduce-the-analysis) · [Building experiments](docs/studies/EXPERIMENTS.md) · [Generalist results](docs/studies/GENERALIST.md)

### V5.1 continual learning experiment

The [V5.1 study](docs/studies/V51.md) expands the continual components from 1,704 to 68,140 parameters. The new model remembered changing directions more accurately than V5 on synthetic four-exit tasks. A simple rule still adapted faster to clean feedback. Both models completed 1,598/1,600 workshop orders. A [paired Survival comparison](docs/studies/V51-SURVIVAL.md) also tested the frozen models on pickaxes, ladders, gates and axes. A [delivery follow-up](docs/studies/V51-SURVIVAL.md#paired-delivery-results) found fewer pickup timeouts after changing how the agent throws items. Both versions of the V5.1 controller finished all four orders in that follow-up. [Reproduction guide](docs/RUNNING.md#v51-training-and-compatibility)

### Python V5 experiment

We moved model scoring, memory and training into Python while TypeScript continues to observe Minecraft and execute skills. The **249,865-parameter V5** matched the smaller V3 on 1,598 of 1,600 simulated orders and on both Survival tasks. V4 also completed those orders, but struggled when just one direction led to a missing resource. V5 matched V3 on all 64 directional cases. The larger network improved validation loss without adding completed orders.

The [V5 study](docs/studies/V5.md) includes the CPU and Apple GPU comparison, a controlled test of spatial recall, the online learning regression and a fix for delayed crafting feedback. See the [Python architecture](docs/MODEL.md#python-v5) and [run guide](docs/RUNNING.md#python-v5-experiments). V5 remains opt-in.

### Generalist experiment

Can a larger model handle paper, books, dyes, crops and masonry? A new **10,729-parameter** candidate completed 598 of 600 offline orders, up from 547 for the previous recipe model. Two fixtures ran short of leather. **The 1,704-parameter model matched the larger one after training on the same new local demonstrations.** In a separate inventory task, [Plancraft](https://github.com/gautierdag/plancraft) training improved the large head over local training alone. A simple planner remained competitive.

When materials ran out, the first v4 completed 87/192 simulated orders. After training on interrupted supplies, both sizes completed 192/192 when any direction could reveal a new patch. **When only one direction worked, the smaller model passed 64/64 and the corrected larger model passed 18/64.** A later combination of the smaller model’s online state and the larger head reached 60/64 on the same cases. We used the smaller search-trained model as the control in the V5 field comparison.

The [experiment log](docs/studies/GENERALIST.md) includes the control runs, failure analysis and private checkpoint locations. The [training guide](docs/RUNNING.md#generalist-training) explains how to reproduce the study. The Survival results below come from earlier agents.

## Abstract

We tested two questions in Minecraft Java Survival. Can a saved experience change a physical decision after the world changes? And does retraining improve task completion once we hold the controller fixed?

- **Route reversal.** Restoring stored examples recovered all five failed route checks across two learners. One agent avoided a blocked route because it remembered two failed trips in that direction.
- **Interrupted deliveries.** In 42 scored trials across six layouts, the original controller with General weights completed 3/6 orders. Changing only the retry policy raised that to 6/6. With verified navigation and the full order rules, General and retrained weights both completed 6/6.
- **Transfer.** General improved from T0’s 493/648 to 636/648 on simulated orders. In the [first live pilot](docs/BENCHMARK.md#live-comparison-of-t0-and-general), T0 finished 2/3 and General finished 1/3. Simulation left out physical failures that mattered in the game.

The strongest evidence for direct recall comes from the controlled route test. The delivery study found **no additional completions from retraining under the full controller**. One run per configuration and layout leaves substantial uncertainty about speed and reliability.

## How the agent works

CLA-Craft is an independent TypeScript implementation inspired by [questions raised by CLA-1](docs/MODEL.md#what-we-borrowed-from-cla-1) about learning from ongoing experience. It uses structured Mineflayer observations and a hand-written library of Minecraft skills. The network chooses among offered actions such as harvesting, crafting, inspecting a chest or storing an item. The 42 delivery trials used no language-model calls.

```mermaid
flowchart TD
    World["Paper Survival world"] --> Obs["Mineflayer observations and available skills"]
    Obs --> Rules["Check the objective, stock and recent failures"]
    Rules --> Rank["Rank eligible skills"]
    Model["Learned weights and recent context"] --> Rank
    Memory["Up to 64 stored examples"] -->|Recall| Rank
    Rank --> Execute["Move, interact and observe the outcome"]
    Execute --> World
    Execute -->|Advance context| Model
    Execute -->|Development only| Learn["Fit predictions and rehearse past outcomes"]
    Learn --> Model
    Learn --> Memory
    World --> Audit["Independent checks of chest stock and item receipt"]
```

### From observation to action

1. **Observe.** The [client](src/bot.ts) tracks inventory, hunger, visible resources, known stock and the active objective. An interruption suspends the project. After helping the requester, the agent rechecks the worksite and what it carries.
2. **Filter.** The [order policy](src/order-policy.ts) decides which actions are eligible. It can exclude a recently failed action, insist on another attempt or stop the order. A forced retry can determine the next move before the network scores anything.
3. **Rank.** The [encoder](src/training-features.ts) and [learner](src/online-learner.ts) represent each candidate with 274 numbers, including the current action, its context and 36 values derived from recent experience. The highest eligible score wins. Menu order breaks ties.
4. **Execute.** The [skill implementation](src/gameplay.ts) moves and interacts with the world. The [verified approach](src/block-access.ts) checks the actual eye position, line of sight to the block center and a 4.5-block reach limit on arrival. After a failed chest or table interaction, it can exclude the last two unsuccessful standing positions.

```text
score = goal credit + 0.70 × acquisition + deposit − failure
        + learned preference + 0.30 × episodic recall
```

The four predicted outcomes are unbounded ranking signals. A separate value estimate helps assign credit when training. The server’s independent score stays outside the feature vector.

| Learned component | Parameters | Function |
| --- | ---: | --- |
| Four outcome heads | 1,096 | Predict failure, acquisition, deposit and goal credit |
| Preference readout | 274 | Rank successful demonstrations above competing choices |
| Nine recurrent layers of four units | 324 | Carry recent outcomes into the next decision |
| Goal-value estimator | 10 | Estimate progress toward the objective |
| **Total** | **1,704** | [Parameter shapes and update equations](docs/MODEL.md#inside-the-model) |

### Three ways experience affects a decision

**Recent context.** A completed skill advances the recurrent state. The first layer follows the new signal immediately. Deeper layers blend it with older activity. A larger prediction error speeds up that blend. Context resets at segment boundaries. During frozen evaluation the state can still change while weights and stored examples stay fixed.

**Direct recall.** Each memory slot holds the chosen features, observed learning targets and sometimes a preference comparison. The learner searches for up to three matches with squared distance below one, ignoring the bias and transient history. It multiplies each remembered utility by one minus its squared distance and averages over the matches. One exact match with utility −1 lowers the final score by 0.30. A slot has no coordinates or world seed.

**Learning and rehearsal.** Only the executed skill supplies an outcome. The learner fits its predictions, assigns short-term credit and can learn a preference from a successful demonstration. It draws three older examples with replacement when available. A 64-slot reservoir limits storage. In self-play, repeated similar failures can also remove stale successes. Checkpoints preserve weights, optimizer statistics, examples and random state. The [memory walkthrough](docs/MODEL.md#episodic-memory) traces a real decision down to individual slots.

## Training the three checkpoints

| Checkpoint | Starting point | Training stream | Selected model |
| --- | --- | --- | --- |
| T0 | Fresh learner | One pass through eight recorded rule-based Survival episodes, including failed actions | 228 updates |
| General | T0 | Four passes over 384 simulated demonstrations | Pass 3, 15,123 updates |
| Delivery revision | T0 | 384 corrected demonstrations plus 96 interrupted orders per pass | Pass 2, 12,562 updates |

General reached 128/128 validation completions on the third pass and lost three on the fourth. Inspection of the teacher revealed that a failed deposit could lead to several demonstrations of wandering. The revision restarted from T0 and taught a retry when the required action remained available. It retained the observed failure as a training signal. Neither the pilot actions nor the evaluation scores became training examples.

The revision also introduced a controller setting. Loading the whole revised checkpoint changes several things at once. The delivery experiment therefore swaps only the learned weight vectors while keeping the examples, navigation and rules fixed for the final comparison.

[Training procedure](docs/MODEL.md#how-we-trained-the-checkpoint) · [General validation history](benchmark/results/offline/training.json) · [Revised validation history](benchmark/results/revision/training.json)

## Experiment 1. Can the agent remember a reversed route?

The agent saw two equally distant routes, east and west. A berry or pickaxe order indicated which association it needed. Across four layouts we varied the first order and the side that initially worked. After the agent learned both associations, we reversed each in turn. Every trip began with cleared context and no recent-failure filter.

Each learner made 128 trips with feedback and 36 physical checks with the saved examples removed. A follow-up restored the examples for 16 additional trips, bringing the total to **344 trips**. The table shows only the checks after the final reversal.

| Training condition | Examples removed | Examples restored |
| --- | ---: | ---: |
| Rehearsal during adaptation | 4/8 | 8/8 |
| No rehearsal during adaptation | 7/8 | 8/8 |

**Why the decision changed on layout 701.** The pickaxe order required east. Weights alone preferred west by 0.0718 points. Retrieval found two failed west trips and one successful east trip. Both scores fell, but west fell farther. East won by 0.2282 points and the agent reached the open endpoint.

Restoring the examples tested recall with the same saved weights. The two training conditions experienced different trips as their choices diverged. A larger study would be needed to estimate the effect of rehearsal itself.

[Route protocol](docs/PROTOCOL.md#2-learn-and-reverse-two-associations-in-survival) · [Physical checks](benchmark/results/2026-12-13/route-restored.csv) · [Individual memories](benchmark/results/2026-12-13/route-memory.csv) · [Full results](docs/BENCHMARK.md#controlled-route-learning)

## Experiment 2. What helped the agent finish an order?

Each configuration played the same six layouts in fresh Paper 1.21.11 worlds. Two layouts moved the ripe berry patch, two moved the crafting table for an axe order and two had a helper contribute one pickaxe. After the first deposit, a second Survival client requested one oak log. The world changed when the agent accepted.

A pass required **verified receipt of the log, resumption of the project and the target chest stock within 150 seconds**. Targets were six berries, three wooden axes or three wooden pickaxes. Every configuration used General’s 64 stored examples, rechecked stock at deposit time and ran with learning frozen.

The original selector usually hides a recently failed action when alternatives exist. Retry-only allows up to three attempts at a still-needed inspection, target recipe or deposit. Full rules add stock, recipe, setup and exploration constraints.

| Configuration | Approach | Rules | Weights | Finished | Mean cost | Failed actions | Reach failures |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| `base` | Original | Legacy | General | 3/6 | 118.36 s | 45 | 23 |
| `navigation` | Verified | Legacy | General | 5/6 | 80.42 s | 16 | 0 |
| `retry` | Original | Retry only | General | 6/6 | 62.67 s | 19 | 11 |
| `navRetry` | Verified | Retry only | General | 5/6 | 68.69 s | 9 | 0 |
| `rules` | Original | Full | General | 3/6 | 99.46 s | 17 | 6 |
| `combined` | Verified | Full | General | 6/6 | 59.44 s | 7 | 0 |
| `weights` | Verified | Full | Retrained | 6/6 | 61.50 s | 10 | 0 |

Mean cost uses the first confirmed completion time for a pass and 150 seconds for any miss, including an early stop. The retrained weights ran faster on the two berry layouts and slower on all four tool layouts. Their mean cost was 2.06 seconds higher. Physical drops and server timing varied between runs.

### Where the agent failed

- **Getting within reach.** All 40 reach failures occurred with the original approach. Verified access still left pickup and crafting failures. On axe layout 602, the verified retry-only agent stopped after three crafts produced no observed item.
- **Recovering after failure.** On berry layout 601, the retry-only agent recovered from its two failed deposits in 2.078 and 2.042 seconds. Across the six original-approach retry runs, 10 of 12 immediate repeats succeeded. The same attempt limit can end a recoverable order early.
- **Separating decisions from outcomes.** We replayed 737 recorded project choices with the same menus and histories. Switching from legacy to retry-only changed 123 proposals. Under full rules, replacing only the weights changed nine and replacing only the examples changed zero. The game supplied an outcome only for the action actually executed.

**Exclusions matter.** The [attempt ledger](benchmark/results/2026-12-15/attribution/attempts.csv) contains 53 attempts. Three failed during setup. Eight timed trials had observation gaps of 159–428 seconds during host sleep. The first timer results gave 29/42. After the first pause we added an exclusion for a single gap spanning the full time budget. Rerunning those eight cases yielded five passes and three misses, giving **34/42** overall. Four ordinary deadlines and four agent stops remain scored misses.

[Protocol](docs/PROTOCOL.md#isolating-navigation-retries-and-weights) · [Scored trials](benchmark/results/2026-12-15/attribution/trials.csv) · [Paired comparisons](benchmark/results/2026-12-15/attribution/pairs.csv) · [Decision replay](benchmark/results/2026-12-15/attribution/choices.csv) · [Failure records](benchmark/results/2026-12-15/attribution/failures.csv)

## What transfers beyond these layouts?

The [offline comparison](benchmark/results/2026-12-15/attribution/simulations.csv) ran 1,008 workloads under three selectors, two weight sets and two example sets, for 12,096 simulations. Holding General’s examples fixed, retraining improved interrupted orders under legacy rules from 106/144 to 143/144. On the original suite it slipped from 636/648 to 634/648 and wrong-tool choices rose from 13 to 35. With full rules, both weight sets finished all 144 interruptions. A simulator that supplies available actions cannot measure whether the bot can reach a chest.

The [multi-task Survival study](docs/BENCHMARK.md#multi-task-study) is paused at 111/136 trials. Its remaining 25 evaluations matter for estimating what the agent forgets after switching tasks. The [next experiments](docs/NEXT_STEPS.md) also need repeated layouts and server-side inventory observations to distinguish a failed craft from a missing pickup.

## Watch CLA-Craft in a normal world

In a separate [open-world observation](docs/studies/OPEN_WORLD_SESSION.md), the agent completed 256 skills without an assigned project. It gathered spruce, made tools and stocked a chest. A collision-box correction helped it climb out of water during the session. The code changed while the agent learned, so this run cannot isolate the effect of weight updates. Free play still relies on hand-written priorities for hunger and swimming. See the [spectator instructions](docs/RUNNING.md#watch-cla-craft-in-a-normal-world) to run it with your own checkpoint.

## Reproduce the analysis

Use Node.js 22.18 or newer and npm. The offline tests require no Minecraft installation, saved checkpoints or API key.

```sh
git clone --branch experiments https://github.com/rizwan-1-618/continual-craft.git
cd continual-craft
npm ci --ignore-scripts
npm run test:offline
```

The Python policy has its own tests. Create the environment once, then `npm test` runs the strict type check, the Python tests and the offline tests together.

```sh
python3 -m venv .venv
.venv/bin/pip install -r agent/requirements.txt
npm test
```

## Repository layout

| Folder | Contents |
| --- | --- |
| [`src/`](src) | The TypeScript client: observation, skills, navigation, order rules and the bridge to Python. |
| [`agent/`](agent/README.md) | The Python policy (V5 to V5.3), its study scripts and tests. |
| [`training/`](training/README.md) | Simulators, TypeScript model fitting and offline evaluation. |
| [`benchmark/`](benchmark/README.md) | Live Paper benchmarks, audits and published results. |
| [`tests/`](tests) | Offline TypeScript tests. |
| [`docs/`](docs/README.md) | Current state, model specification, run guide and one page per study. |

To recompute the delivery table from the published rows, run this from the repository root with Python 3. It checks the six matched layouts for each configuration and recalculates the cost from the completion times.

```sh
python3 - <<'PY'
import csv
from statistics import mean

path = "benchmark/results/2026-12-15/attribution/trials.csv"
with open(path, newline="") as source:
    trials = list(csv.DictReader(source))

arms = "base navigation retry navRetry rules combined weights".split()
assert len(trials) == 42
for arm in arms:
    rows = [r for r in trials if r["arm"] == arm]
    assert sorted(int(r["seed"]) for r in rows) == list(range(601, 607))
    wins = sum(r["success"] == "true" for r in rows)
    costs = [int(r["completedMs"]) if r["success"] == "true" else 150000 for r in rows]
    assert costs == [int(r["costMs"]) for r in rows]
    failed = sum(int(r["failed"]) for r in rows)
    reach = sum(int(r["reach"]) for r in rows)
    print(f"{arm:12} {wins}/6  {mean(costs)/1000:6.2f} s  {failed:2} failed  {reach:2} reach")
PY
```

**What a clone contains.** The code, tests, protocols, training summaries and selected trial records are public. The original checkpoints, raw session directories, server binaries and worlds remain local. Links into `.learning/` and `.benchmark/` in the research notes refer to those archives. The tables support independent recalculation of the reported scores. Exact reruns of the original models require those saved inputs.

To collect a new development episode, train a checkpoint and evaluate it on another layout, follow the [first experiment guide](docs/RUNNING.md#train-your-first-cla-craft-checkpoint).

[Model specification](docs/MODEL.md) · [Current state](docs/CURRENT_STATE.md) · [Benchmark review](docs/BENCHMARK.md) · [Experimental protocol](docs/PROTOCOL.md) · [Research plan](docs/NEXT_STEPS.md)
