# CLA-Craft | Current model state

**23 December 2026 · [V5.3 route filter](studies/V53.md).** V5.3 replaces learned route scorers with a per-site Bayesian belief that separates blocked walks from empty exits. Over 200 simulated worlds it chose 184,425 productive exits of 288,000 against 183,262 for V5.1, gaining in three conditions and losing slightly in three. On Paper both collected 48/64 logs on the original course. On a single run of a new course with walled exits V5.3 collected 41/64 against 31 for V5.1. Freezing the V5.2 sequence scorer changed nothing, and sampling-based exploration lost heavily. Keep the default unchanged. Documents now live under [`docs/`](README.md).

**22 December 2026 · [V5.2 live study](studies/V52-LIVE.md).** V5.1, V5.2 and pooled V5.2 each collected 48/64 logs on one controlled route schedule. Disabling recall yielded 21/64. Both checkpoints completed three uninterrupted orders and the paired repeat of the axe course. The original V5.1 axe trial disconnected. All 147 replayed order decisions agreed. Keep the default unchanged.

**22 December 2026 · [V5.2 offline study](studies/V52.md#verified-results).** The 320,782-parameter experimental checkpoint matched the V5.1 workshop result of 1,598/1,600. Its sequence scorer alone trailed V5.1 in both synthetic route comparisons. Pooling estimates of feedback reliability reached 4,077/5,760 with or without the neural scorer, against 3,987 for V5.1. Three conditions regressed. Pooling is off in the saved candidate. The default is unchanged.

**18 December 2026 · [Model reliability checks](studies/V51-RELIABILITY.md).** Fresh V5 and V5.1 sessions pair the live base and head, check both fingerprints after saves, and exclude unavailable alternatives from new preference examples. Retention accuracy tied the original. The experimental visit cutoff remains disabled. No model was promoted.

**18 December 2026 · Delivery repaired.** The shared TypeScript sender now waits for aim to update before throwing and gives the item time to land. With V5.1 held fixed, original and revised senders each finished 4/4 orders. Pickup timeouts fell from two to zero. Direct throws to a stationary recipient improved from 3/12 to 10/12 in the first test and from 2/12 to 12/12 after a close-range adjustment in the reversed repeat. This measures pickup on level ground. The final short-range adjustment has only been tested in isolation. [Evidence and limitations](studies/V51-SURVIVAL.md#paired-delivery-results)

**18 December 2026 · V5.1 tested in Survival.** Frozen V5 completed four of four paired orders and V5.1 completed three. Both met every stock target. The V5.1 axe run missed the independent log receipt. Replaying both models on all 117 recorded decisions found no choice differences. This comparison did not test online learning or site recall. [Primary and follow-up results](studies/V51-SURVIVAL.md)

**17 December 2026 · V5.1 trained offline.** The new 316,301-parameter candidate has 68,140 continual parameters including the legacy core. It scored 522/864 on noisy four-exit decisions versus V5's 416 and a hand rule's 500. The hand rule won with clean feedback. Workshop outcomes tied and the raw inventory model regressed on stopping. Calibration restored a tie in the follow-up. The [subsequent Survival comparison](studies/V51-SURVIVAL.md) used frozen policies. The default remains unchanged. [Study and checkpoint paths](studies/V51.md)

**17 December 2026 · Python V5 tested in Survival.** V3, V4 and V5 each completed 1,598/1,600 offline orders and two of two frozen Survival trials. The 249,865-parameter V5 matched V3 at 64/64 directional searches. Its online learning path changed all three weight matrices, but protected replay lost two net validation matches. Site memory improved synthetic probes from 9 to 18 of 27. Live adaptation and navigation recall remain unmeasured. Two additional V5 trials confirmed delayed crafting receipts correctly. Keep T0 as the default and V3 as the compact experiment control. [Results and limitations](studies/V5.md) · [Run V5](RUNNING.md#python-v5-experiments)

**17 December 2026 · Offline generalist experiment.** The 10,729-parameter v4 and a locally retrained 1,704-parameter v3 both passed 598/600 simulator orders. Two orders lacked ingredients. Their search-trained versions both reached 192/192 when any direction could reveal a resource. When direction mattered, v3 reached 64/64 and v4 18/64. The post-hoc combination reached 60/64. [Read the generalist study](studies/GENERALIST.md) for evidence, control runs and model locations.

For the separate recipe model, handoff trials and autonomous projects, see the [experiment log](studies/EXPERIMENTS.md). The default and paused study below are unchanged.

**15 December 2026 · Delivery revision tested in Survival · Transfer study paused at 111/136**

**Keep T0 as the default.** The [42-trial comparison](BENCHMARK.md#navigation-retries-and-learned-weights) isolates movement, action selection and weight changes on six new layouts. Under full rules and verified navigation, General’s weights and the retrained weights both completed 6/6 with General’s memory. The retrained weights took 2.06 seconds longer on average. This experiment did not compare T0 on those layouts. Retest on repeated layouts with the original baseline before changing the default.

The [revised checkpoint](../.learning/general-revised.json) combines retrained weights with explicit order rules and a change to the interaction position. It completed three of three tasks in the [spectator comparison](BENCHMARK.md#live-delivery-comparison), including the axe order that both original models missed. General with the same controller also finished three of three, with six action failures compared with eight for the retrained model. Both had zero failed deposits. The three layouts were known before the revision. One trial per layout does not establish reliability or a benefit from retraining. [See the controls and limits](#delivery-revision)

In the [separate live pilot](BENCHMARK.md#live-comparison-of-t0-and-general), T0 finished two of three orders and General finished one. General was 39.7 seconds faster on the shared pickaxe win. Both had trouble reaching the chest on the axe course. T0 remains the default pending repeated trials.

The [general task checkpoint](../.learning/general-model.json) completed **636 of 648 simulated cases (98.1%)**, up from **493 (76.1%)** for T0. It can combine familiar skills on new orders and quantities. It still struggles when it needs to set up storage, replace a workstation and switch objectives in one run. The default model and all prior study files are unchanged. Training and the simulations below ran offline. The subsequent pilot used separate temporary worlds.

CLA-Craft can learn from the outcome of a Minecraft skill, save that change and use past failures to choose a better route after a restart. **The unresolved question is whether learning a second task improves or preserves the first one in Survival.** In the frozen transfer tests so far, CLA-Craft variants finished **42/42 berry orders and 16/48 axe orders**. On axe orders, the agent can hold enough tools and still fail to deliver them.

[Next steps](NEXT_STEPS.md) · [Architecture and training](MODEL.md) · [Benchmark review](BENCHMARK.md) · [Open-world session](studies/OPEN_WORLD_SESSION.md) · [Evidence index](../benchmark/results/2026-12-13/README.md)

## Delivery revision

The previous 98.1% measured a simulator where offered interactions usually succeeded. It did not measure physical access to containers. The [live pilot](BENCHMARK.md#live-comparison-of-t0-and-general) exposed three separate problems.

| What we traced | What changed |
| --- | --- |
| Every one of 48 injected storage failures taught six exploration actions with enough goods already held. That was 288 demonstrations of unnecessary movement per pass. | Rebuilt from T0 with a teacher that retries the required interaction. The 480 revised training cases produced zero exploration labels. |
| A failure could exclude the intended skill for six decisions. On the recorded berry miss General explored on all 16 blocked decisions with enough stock. On the axe course it made two spare chests and attempted the wrong tool. | The [order controller](../src/order-policy.ts) checks known stock, reserves materials for a missing destination and excludes unrelated tool recipes. It allows two retries after the first failed target interaction. When it runs out it stops the order. |
| The pathfinder could accept a visible face while the final skill required a clear ray to the block center from the player’s actual eyes. | The [revised executor](../src/block-access.ts) uses the center ray in both checks, rejects earlier failed positions on consecutive retries and checks the container count again before depositing. Physical results remain unverified. |

### What changed the score

The reserve set has **108 simulated orders**. It was set aside after the first controller revision missed eight old setup cases. Seven of those were bread orders. We added a rule to keep working locally when storage must be built or useful materials are available. The reserve set uses seeds 21000–21107 and nine types of order. All variants share a 64-action limit per case.

| Weights and controller | Reserve completions | Total actions including misses | Wrong wooden tool crafts |
| --- | ---: | ---: | ---: |
| Original T0 | 48/108 | 5,210 | 1 |
| Original General | 89/108 | 4,017 | 21 |
| Untrained ranker with revised rules | 57/108 | 5,246 | 0 |
| T0 with revised rules | 90/108 | 3,494 | 0 |
| General with revised rules | 108/108 | 2,679 | 0 |
| Retrained weights with original rules | 98/108 | 3,731 | 22 |
| Retrained weights with revised rules | 108/108 | 2,657 | 0 |

**The new weights added no further completions over General with the revised rules.** They saved 22 simulated actions across 108 cases. With the old rules the new weights gained 14 wins and lost five against General on the reserve set. On the old 648-case regression suite, those weights alone slipped from 636 to 634 completions and increased wrong tools from 13 to 35. All three of the final model’s flagged extra target crafts were plank batches while setting up storage. The counter cannot distinguish materials needed for the destination from waste.

In 36 additional cases with persistent deposit failure, the revision stopped after three failed attempts each time. None counted as a completed delivery. The [recorded-state replay](../benchmark/results/revision/evaluation.json) reproduced 163/163 original decisions. On the 19 berry observations where General already had enough stock, the revision proposed storage on 12 and stopped on seven. These are answers on recorded histories. A real run would branch after the first different choice.

The simulation has no pathfinding, line of sight, real slot synchronization or measured elapsed time. A successful simulation cannot establish that the agent can reach the chest in Paper. The [separate live runs](BENCHMARK.md#live-delivery-comparison) measure physical delivery under time limits. [Training and selection](MODEL.md#delivery-revision) · [Reproduction](PROTOCOL.md#delivery-revision-offline)

### Separating the selector, weights and example memory

The [component comparison](PROTOCOL.md#isolating-navigation-retries-and-weights) ran 12,096 deterministic simulations. Each of 1,008 workloads ran under three selectors, two weight sources and two sets of 64 examples. These are regression workloads, including 36 persistent faults derived from interrupted cases. The simulator has no physical navigation. The table holds General’s examples fixed and reports completed orders. The revised weight columns swap only the 1,704 model parameters.

| Workload | Legacy, General | Legacy, revised | Retry only, General | Retry only, revised | Full, General | Full, revised |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Primary · 648 | 636 | 634 | 639 | 640 | 648 | 648 |
| Combined stress · 72 | 49 | 58 | 49 | 58 | 72 | 72 |
| Interruptions · 144 | 106 | 143 | 131 | 144 | 144 | 144 |
| Reserve · 108 | 89 | 98 | 91 | 97 | 108 | 108 |
| Persistent deposit faults · 36 | 0 | 0 | 0 | 0 | 0 | 0 |

The weight swap helped on interruptions with legacy rules, gaining 37 orders with zero losses. On the primary suite it gained nine and lost eleven, and wrong tools rose from 13 to 35. The full selector reached the completion ceiling with both weight sets. Efficiency still differed. Revised weights reduced extra target crafts from eight to three on the reserve cases and used 2,658 actions versus 2,679.

Changing only the stored examples changed completion in five of 6,048 paired simulations. All five occurred on interrupted orders with General weights. Each pair had retrieval enabled. This comparison measures the choice of example set. Testing retrieval itself requires disabling it, and testing rehearsal requires a separate training run. [All 60 treatment summaries](../benchmark/results/2026-12-15/attribution/simulations.csv)

## General tasks offline

The [new model](MODEL.md#training-on-general-tasks) trained on 384 rule demonstrations using oak and spruce. We picked the third pass on 128 acacia cases. Each row below contains 72 different held-out birch or jungle cases, eight per condition. All policies get the same starting states and skill budgets. A pass requires exact final stock, the requested receipt when applicable, and both orders in a sequence.

| First order | T0 wins | New wins | What the agent needs to do |
| --- | ---: | ---: | --- |
| Logs | 63 | 72 | Collect and store the requested wood type. |
| Planks | 64 | 72 | Split a log into four, then deliver one unit at a time. |
| Sticks | 64 | 69 | Convert planks in batches and stop at the requested stock. |
| Crafting tables | 56 | 71 | Distinguish a table for use from one for delivery. |
| Chests | 27 | 69 | Supply planks and a table, sometimes build the destination first. |
| Berries | 64 | 71 | Harvest variable yields and recheck stock. |
| Wooden axes | 64 | 71 | Combine sticks and planks at a table. |
| Wooden pickaxes | 59 | 71 | Choose the correct tool when both recipes are available. |
| Bread, unseen in training | 32 | 70 | Use supplied wheat and an offered recipe at a table. |

Of the 648 paired cases, both models solved 488. The new model gained 148, lost five and still missed seven that T0 also missed. Total actions fell from 21,650 to 14,963 including timeouts. The scripted teacher solved all 648 in 14,163 actions. These are deterministic tests of skill selection with typed goals. The simulator assumes successful movement and interaction except for specific injected failures. The test leaves recipe discovery, unscripted goal selection and physical movement unmeasured.

### What improved and where it failed

- **Building a worksite** rose from 0/72 to 66/72. Five of the six misses never placed a chest. In seed 5126 the model held all six axes plus 11 spare crafting tables with nowhere to deliver. The remaining miss, 5553, ended with six of seven chests stored and one held.
- **Changed orders** reached 72/72 each for adding two units, removing one and losing the table while the berry source moved. The model completed 70/72 two-order sequences and all 288 simulated handoffs. A separate negative control drops the item without crediting the recipient and correctly fails the case.
- **Recovery after a failed deposit** slipped from 72/72 to 69/72. In seeds 5401, 5405 and 5407 the model held enough sticks, kept exploring and never stored any. Storage became eligible on step 9. It ranked fifth that step and lost all 56 remaining choices in each case. Two other regressions occurred in the sequence cases 5499 and 5574. The only remaining failure was a fresh seven-chest order on 5508.
- **Production errors** changed in opposite directions. Extra target crafts fell from 72 to 22, all 22 on bread retry cases. Wrong wooden tool crafts rose from zero to 13. Finishing a case can still involve wasted materials. The model finished all 72 dropped-item cases but picked up the offered item in 68. Four used another source.

### How much memory helped

Clearing recurrent activity at every choice reduced completions to **554/648**. The guard and recent-attempt flags stayed in place. Relative to the full model, 86 wins disappeared and four new wins appeared. The largest effect was on retries, down from 69/72 to 4/72. Removing only the direct lookup of stored examples left the same 636 cases solved. One case took an extra action. The results show a dependence on within-episode history in this simulator. Both copies used the same weights learned with rehearsal, so the test cannot isolate the training benefit of replay.

### Harder combinations

A separate stress test pairs 72 new cherry and mangrove layouts. Each requires two orders, a handoff, a stock change and a table removal. Half start without a chest. Every layout repeats with an attempted first-deposit failure. The new model finished **49/72** without the fault and **56/72** with it. T0 managed **36/72** in each setting. The teacher passed all pairs.

The fault only triggered when a model tried to store something, in 62 new-model runs and 40 T0 runs. For the new model, nine previously missed cases passed and two previous wins failed. The fault can change all later decisions, including the order of offered choices. There is no general reason to expect failures to help. Performance under these combined demands is the clearest reason to keep this model experimental.

### Replaying recorded Survival decisions

Across 90 earlier frozen episodes we reproduced all 2,424 completed project decisions with their original checkpoints. We also asked T0 and the new model to rank each saved menu, advancing history with the recorded action and its observed outcome. Of 210 states with enough axes, 87 excluded storage after a recent failure. Among the other 123, the original mix of policies selected storage **34 times**, T0 proposed it **72 times**, and the new model proposed it **123 times**. In the 87 excluded states the new model still proposed making another axe 30 times.

Across all 2,424 decisions, the new model proposed 33 wrong-tool crafts against three for T0. In every one of these proposals the goal was an axe, the retry guard excluded that recipe and the policy proposed a pickaxe. These are alternative choices on existing states. Their physical outcomes remain unknown. [Evaluation and replay totals](../benchmark/results/offline/evaluation.json) · [Test procedure](PROTOCOL.md#offline-training-and-evaluation) · [Earlier study simulation](BENCHMARK.md#offline-check-of-the-paused-study)

## What is saved

| Question | State at this pause |
| --- | --- |
| Which model is the starting point? | The local `online` policy uses `.learning/online-model.json`, with 228 updates and 64 examples. Its hash is unchanged. No experimental branch has replaced it. |
| What finished? | The original 18 course runs, 344 controlled route trips, 16 bank tests, 24 chest inspections, the open-world session, and both development sequences for the transfer study. |
| Where did evaluation stop? | The [transfer ledger](../benchmark/results/2026-12-13/transfer-111.csv) contains eight development runs, 103 scored frozen evaluations and two cancelled attempts. The next case is trial 112. All 25 remaining cases are on seed 408. |
| Is anything running? | Paper confirmed the final save. No listener remained on ports 25565–25569. The spectator world is saved separately. The benchmark uses disposable worlds. |
| What can be reproduced offline? | All eight development checkpoints from their feedback, 262 development project choices and 2,424 frozen CLA-Craft project choices from this study. The open-world log lacks the rejected choices needed for equivalent replay. |

CLA-Craft is this repository’s **1,704-parameter** implementation. We used ideas from CLA-1 to study memory and learning during use. The agent reads structured Mineflayer observations, selects from programmed skills and has no screen encoder or general language planner in this mode. [Scope of the CLA-1 comparison](MODEL.md#what-we-borrowed-from-cla-1)

## Which checkpoint did what?

T0 came from one pass over eight recorded Survival sessions from a rule-based demonstrator. The 228 actions included 183 successes and 45 failures. Four sessions also tested deliberately chosen routes. The learner used their outcomes but excluded those probes from imitation. The initial tool demonstrations used pickaxes. The transfer study changed the requested tool to an axe.

Each training order began with a **separate copy of T0**. One update counts one completed transition. Rehearsing an older example does not increment that counter. T1 follows two development worlds on the first task. T2 follows two more on the other task. The agent learned from its own actions. Free play also started from T0. The counts in the table include the original 228 updates.

| Full checkpoint | Updates | Weights changed from T0, out of 1,704 | Original examples still present, out of 64 | SHA-256 prefix |
| --- | ---: | ---: | ---: | --- |
| T0, original | 228 | 0 | 64 | `4a0aeefae84eb51b` |
| Berries first, T1 | 297 | 1,195 | 47 | `7db3a8993cfa1b1e` |
| Berries → axes, T2 | 377 | 1,201 | 34 | `ba5dfad3d0db5dca` |
| Axes first, T1 | 294 | 1,165 | 47 | `34673ba2d2e0e1de` |
| Axes → berries, T2 | 348 | 1,201 | 37 | `4b97d3e0f380920d` |
| Open world, private copy | 484 | 1,206 | 34 | `6fdd1c9533fb3d55` |
| General, tested in the pilot | 15,123 | 1,342 | 2 | `84057c93a4a6f951` |
| Delivery revision, frozen evaluation | 12,562 | 1,318 | 2 | `610acf171df6faca` |

Each full checkpoint holds 64 examples. The overlap count compares complete encoded records, including targets and any stored preference, matching duplicates once per copy. The weight column counts scalar values that differ from T0, regardless of magnitude. The two T2 models changed the same number of values, yet learned from different actions and ended with different weights. **A higher update count does not establish which model performs best.**

The transfer files are under `.learning/experiments/transfer-cbaPyT/`. For example, `axes-first-T2-full.json` includes examples, `axes-first-T2-weights.json` removes them, and `axes-first-T2-no-replay.json` also omits rehearsal during the new training sequence. The latter used the main learner's recorded feedback. It never collected its own development trajectory. [Full file hashes](../benchmark/results/2026-12-13/pause-111.sha256) · [Training stream](MODEL.md#how-we-trained-the-checkpoint)

The two development sequences together accepted 269 updates, including 64 failures. They completed two of eight orders. One cancelled skill supplied no update. Reconstructing the [development decisions](../benchmark/results/2026-12-13/development-111.csv) before applying each outcome showed that 39 of 262 selections differed from a copy frozen at the start of that episode. The changing model affected behavior. The unplayed alternatives have no observed outcomes.

## How the agent makes a decision

1. **Observe.** The controller supplies an objective, inventory, last observed chest count, visible workstations, recent attempts and possible skills. The list can contain several targets for one skill. Unknown stock has its own flag.
2. **Encode each choice.** The [encoder](../src/online-learner.ts#L131) produces 274 numbers. These comprise a bias, 43 base features, four direction indicators, 190 action and context combinations, and 36 gated history values. This lets the same inventory affect making and storing an axe differently.
3. **Check eligibility.** The retry guard temporarily excludes a recently failed action while another option remains. If all failed recently, the whole menu is eligible. The highest score wins. Offer order settles exact ties.
4. **Act and verify.** Mineflayer walks, digs, crafts or interacts with a container. Only the executed action supplies feedback. The controller can save a worksite, accept a request, inspect the site again and resume. Those same steps are available to the comparison policies.
5. **Update according to mode.** Development and free play can change the private checkpoint. Frozen evaluation still carries information forward inside a segment. Its weights, examples, optimizer statistics and sampling state stay fixed.

The selector uses four outcome predictions, a learned preference and a memory lookup. The outputs are unbounded scores. For instance, a failure score of 0.7 cannot be read as a 70% probability.

```text
score = goal credit + 0.7 × acquisition + deposit − failure
        + learned preference + 0.3 × retrieved utility
```

| Component | Trainable values | What it changes |
| --- | ---: | --- |
| Four outcome readouts | 1,096 | Predict failure, useful acquisition, verified deposit and goal credit for each candidate. |
| Preference readout | 274 | Learns a relative ranking from demonstrations. A self-generated failure can weaken an earlier preference. |
| Nine recurrent layers of four units | 324 | Carry recent consequences at different rates. Prediction error speeds up slower layers. Each candidate reads the state through its own gates. |
| Goal-value estimate | 10 | Supplies a training target from the change in forecast progress. It has no separate vote at selection time. |

At a completed action, the learner compares its predictions with the outcome. The goal forecast uses 1 at completion or 0.95 times the bounded next-state estimate otherwise. Credit can reach two preceding successes. Prediction errors also train the previous recurrent transition. Running gradient statistics reduce the step for inconsistent evidence. [Exact targets and learning rates](MODEL.md#how-an-outcome-updates-the-model)

## What memory contributes

| Mechanism | What survives and how to test it |
| --- | --- |
| Worksite and retry history | Controller data remembers the suspended project and up to six recent attempts. Test the retry exclusion by keeping the observation fixed and allowing recently failed choices. |
| Recurrent activity | The 36 values summarize recent outcomes. A new segment, changed objective, cancellation or restart clears the context. Clear it before each choice to measure its direct influence. |
| Episodic retrieval | Up to 64 individual transitions persist. At selection time the learner uses up to three close matches, ignoring the bias and transient history. Remove stored examples while keeping weights fixed to measure this contribution. |
| Rehearsal | During learning, draw three stored examples with replacement when available. Refit outcomes and any saved preference. Compare training with and without these draws on the same feedback, then test both with examples removed. |
| Durable weights | Can retain a choice without stored examples. The cleanest test reloads the checkpoint, clears context and examples, disables the retry rule and verifies physical arrival. |

A memory slot holds the chosen feature vector, four targets and sometimes a demonstration preference. It stores no map or route coordinates. The lookup keeps records with squared feature distance below one. It weights each remembered utility by one minus that distance and divides the sum by the number of matches. No match adds zero. Reservoir sampling bounds storage. After repeated similar failures the learner can remove conflicting successes. This makes the retained set sensitive to the order of experience. [Memory algorithm](MODEL.md#episodic-memory)

**A concrete recovery.** On route 701 the pickaxe cue originally meant west, then the open route moved east. With examples removed, west led by 0.071832 and the player failed. Restoring the same weights with memory gave east a penalty of 0.005142 and west a penalty of 0.305188 from two remembered failures. East now led by 0.228214 and the player reached the open endpoint. [Per-slot evidence](../benchmark/results/2026-12-13/route-memory.csv) · [Worked calculation](MODEL.md#how-two-failures-changed-a-live-route)

Across 344 controlled trips, the learner with rehearsal initially retained both routes in 8/8 checks with examples removed. After both directions reversed it passed 4/8. The independent control trained without rehearsal passed 7/8 at that point. Restoring examples brought **both to 8/8**. Four related worlds and a shared random generator for rehearsal and replacement limit the conclusion. Direct retrieval recovered five missed choices here. A general advantage for rehearsal remains unproven. [Controlled route study](BENCHMARK.md#controlled-route-learning)

## Survival results at the pause

On the original six courses, CLA-Craft, the earlier neural network and the rules each finished **4/6**. All 18 delivered the log and resumed. One layout overlapped development, so those courses are useful regressions. The transfer study introduced different layouts and held the tool recipe constant.

A new trial allows 150 seconds. After the first deposit a second player asks for one log. When the agent accepts, the fixture moves the berry patch or crafting table. To win, the bot must resume and Paper must see both the log in the requester's inventory and at least six berries or three axes in the chest within budget. A craft, toss or resume message alone earns no win.

| Frozen evaluations through trial 111 | Berry wins | Axe wins | All wins |
| --- | ---: | ---: | ---: |
| CLA-Craft across checkpoints, repeats and memory settings | 42/42 | 16/48 | 58/90 |
| Earlier neural network | 3/3 | 1/3 | 4/6 |
| Rule baseline | 3/3 | 2/4 | 5/7 |
| All conditions | **48/48** | **19/55** | **67/103** |

These are **progress counts**. The rows have different numbers of repetitions and incomplete coverage. No individual checkpoint played 90 trials. All 16 conditions have finished both tasks on 402, 404 and 406. On 408, seven axe runs and no berry runs count so far. The four seeds are two mirrored layout families. Some early trials shared the machine with observation or movement checks, so timing can also vary with load. [All attempts and measured outcomes](../benchmark/results/2026-12-13/transfer-111.csv)

### A possible loss after switching tasks

For a matched comparison, use only the three fully evaluated seeds. Every condition passed all three berry cases. The following table shows which **axe** cases passed.

| Model stage | With stored examples | Empty buffer |
| --- | --- | --- |
| T0, first run | None | 402, 406 |
| T0, repeat | 406 | 402 |
| Berries first, T1 | 402 | 402 |
| Berries → axes, T2 | None | None |
| Axes first, T1 | 404, 406 | 402, 404, 406 |
| Axes → berries, T2 | 402 | None |

After learning berries second, the axes-first model fell from 3/3 to 0/3 on axes with an empty buffer. With examples available it lost 404 and 406 and gained 402. This is a reason to investigate forgetting. On 406 the **unchanged** full T0 timed out once and won once in 75.368 seconds. The empty-buffer T0 flipped the opposite way. A single change in outcome cannot establish a learning effect. The no-rehearsal controls, tested with empty buffers, passed 406 only for berries first and none for axes first.

### Which parts affected the decision?

The [frozen replay audit](../benchmark/results/2026-12-13/choices-111.csv) reproduced all 2,424 completed project choices in the 90 CLA-Craft evaluations. It changed one factor at a time on the same observations. Direct help actions are outside these counts.

| Change in replay | Winners changed | Relevant decisions |
| --- | ---: | ---: |
| Remove learned preference | 1,621 | 2,424 |
| Allow recently failed choices | 550 | 2,424 |
| Clear recurrent history | 70 | 2,424 |
| Remove direct retrieval where stored examples were enabled | 42 | 1,063 |

Retrieval affected at least one score in 642 of those 1,063 decisions. Across all conditions, 132 top rankings tied, leaving offer order to decide. The rows overlap. Changing a winner demonstrates influence on selection. Only the actual action has an observed result.

## Why axe orders fail

Of the **36 missed axe orders across all policies**, eight never reached the first deposit. Five reached the interruption without a verified log receipt. Of the remaining 23, thirteen never increased stock after resuming and ten reached just two axes. In 21 misses the agent recorded enough tools across inventory and known stock at least once. An agent observation can be stale, so the scorer always used the independently measured chest count.

There were 397 failed actions across all 55 axe runs, including some in winning runs. They comprised 205 reach failures, 114 pickup failures and 78 crafts with no verified output. Storage accounted for 48 of the reach failures. This explains part of the problem. It does not explain why the agent sometimes never attempted another deposit.

### When the tools were already available

We checked [1,746 frozen CLA-Craft axe decisions](../benchmark/results/2026-12-13/tools-111.csv). At 210 of them across 34 trials, the known chest count was under three and the inventory covered the shortfall. Storage was offered in all 210.

| What happened to storage | Decisions | What to investigate |
| --- | ---: | --- |
| Excluded by recent failure | 87 | Removing the guard would have made storage win on 31. Does a different approach make retry useful? |
| Eligible but another skill ranked higher | 89 | The features already describe sufficient inventory. Does the policy value delivery enough? |
| Attempted and failed | 11 | Inspect the stopping position, line of sight and actual chest access. |
| Attempted and succeeded | 23 | Verify the new count and reassess what remains. One action stores one tool. |

Of the 32 missed CLA-Craft axe orders, 18 included at least one such decision. In 11 of those 18 the agent never chose storage while these conditions held. The same trial can contribute many decisions. Three traces show why the next fixes need separate tests.

- **Trial 029.** The bot held three axes by 98.626 s. Storage remained eligible for the next 13 completed choices but never won. At 136.571 s the fourth axe scored +0.588793 and storage ranked fourth at −0.594989. The chest stayed empty.
- **Trial 055.** After an axe craft failed, the guard excluded the axe despite its +0.910575 score. A pickaxe won at −0.862269. The agent made the wrong tool. [Both rankings](MODEL.md#when-the-guard-and-the-model-disagree)
- **Trial 097.** The bot reported dropping the log at 36.959 s and resumed at 38.728 s. Paper measured all three axes at 138.989 s but no log received. The learning objective rewards acquiring the log. The controller checks that it left the bot's inventory. Receipt needs its own evidence. [Handoff checks](MODEL.md#what-happens-during-an-interruption)

## What the open world demonstrated

The unscripted [Survival session](studies/OPEN_WORLD_SESSION.md) supplied no task, resource order or destination. The controller supplied available skills, filtered repetitions, handled hunger and took control in water. The neutral `free_play` objective has no matching item. Acquisition and deposit targets stayed zero, while failures, value errors and rehearsal could still update the model. The agent has no learned mechanism for inventing a long-term project.

- **Observed progress.** The bot completed 256 skills, with 134 successes, 122 failures and no deaths. It made a wooden axe and pickaxe. The [saved world](../benchmark/results/2026-12-13/save-verification.json) confirms 48 planks, 56 sticks and two spruce logs in its chest.
- **Bank recovery.** The model stayed at update 288 during the dedicated recovery. A client collision-width correction took matched exits from 0/8 to 8/8 and position corrections from 562 to zero. The controller change explains the improved jump in this test. [Settings and limits](studies/OPEN_WORLD_SESSION.md#why-the-bank-jump-failed)
- **Remaining movement risk.** Only 17 of 86 log-gathering attempts succeeded. A separate chest inspection test improved accessible reads from 4/11 to 11/11 by matching navigation to the final center ray. Both versions refused a sealed chest. The revised checkpoint opts in to this approach. The original scored executor stays unchanged for T0 and General. [Inspection results](../benchmark/results/2026-12-13/reach.csv)
- **Private learning.** The copy reached 484 updates. Of its 64 memory records, 20 describe failures and 26 carry a preference. The [weight analysis](MODEL.md#open-world-weight-changes) explains the local parameter ledger. Controller revisions during play and missing alternative scores prevent a claim that learning caused the later progress.

The [observer launcher](../benchmark/open-world.ts) creates a fresh world and a new T0 copy. It does not reopen `.learning/open-world/session-Wpkvpw/`. Ordinary `npm run bot` uses the co-play configuration. Neither path resumes the benchmark.

## Where to pick up

Trial 031 was cancelled once and then completed in a fresh world. Only the retry counts. Trial 112 stopped after **71.056 s**, before any deposit. Its frozen checkpoint still had 294 updates. Its cancellation contributes neither a win nor a failure. The next launch should start attempt 2 of that case, followed by eight more axe cases and 16 berry cases. [Resume procedure and experiment plan](NEXT_STEPS.md#1-finish-the-paused-study)
