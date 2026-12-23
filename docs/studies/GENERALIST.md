# Continual Craft generalist study

The starting point is local commit `97a684c` on `experiments`. The commit records the earlier work, including its negative results. This new study stays local and separate. No push. Times below are UTC. The requested stopping point is 10% remaining on the five-hour Codex meter. Checkpoints and third-party raw data stay in ignored directories.

## Follow-up field comparison

Start with **`v3-search.json`** as the smaller control. Compare it with **`search-candidate.json`** on identical production projects. Both checkpoints subsequently completed the pickaxe and fence Survival trials in the [V5 comparison](V5.md#survival-comparison). The older timestamped notes below describe the offline stage. Leave the default model unchanged. Use the [offline replay](../RUNNING.md#compare-a-missing-source-order-offline) to inspect their decisions.

| Test | Search-trained v3 | Corrected v4 |
| --- | ---: | ---: |
| Parameters | 1,704 | 10,729 |
| Prior production simulator | 598/600 | 598/600 |
| Older orders | 648/648 | 648/648 |
| When any exploration reveals more material | 192/192 | 192/192 |
| When only one heading works | 64/64 | 18/64 |
| One working heading with optional controller | 64/64 | 64/64 |
| Seven moves required with optional controller | 3/16 | 0/16 |

The two retrained models share a task curriculum. v3 adapts its original online weights from demonstrations. Corrected v4 starts with the old online weights and trains the extra head using both demonstrations and teacher corrections. The comparison tests the entire training approach. It cannot isolate parameter count. The optional controller is disabled by default and only applies to production orders. It rotates search headings and stops after six searches without material progress. The final row shows why an early stop can be costly.

[Search results](../../benchmark/results/generalist/search.csv) · [Capacity controls](../../benchmark/results/generalist/search-size.csv) · [Search retention](../../benchmark/results/generalist/search-retention.csv) · [Direction and absence tests](../../benchmark/results/generalist/search-control.csv) · [Per-choice diagnosis](../../benchmark/results/generalist/direction-scores.csv)

## What improved

The clearest result is that **local demonstrations closed the performance gap**. The larger network did well with the old checkpoint unchanged. Once both architectures had trained on the same new local orders, they completed the same number of orders. Keep the smaller model as a control.

| Frozen policy | Parameters | Familiar orders /384 | New local goals /216 | Combined capped steps | Earlier building orders /160 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous v3 | 1,704 | 346 | 201 | 26,224 | 156 |
| Small mixed, seed 17 | 2,569 | 384 | 213 | 14,856 | 160 |
| Large local, seed 17 | 10,729 | 384 | 214 | 14,392 | 160 |
| Selected large mixed, seed 17 | 10,729 | 384 | 214 | 14,480 | 160 |
| v3 after local demonstrations, forward with replay | 1,704 | 384 | 214 | 14,399 | 160 |
| v4 after local demonstrations, forward with replay | 10,729 | 384 | 214 | 14,413 | 160 |

The 600 orders vary quantities, supplied ingredients, wood species, interruptions, stock changes, station loss and transient interaction failures. A miss costs 150 steps. Two original orders lack enough leather. Both the smaller adapted model and v4 passed the repaired versions. All rows retained 648/648 earlier orders and rejected 40/40 negative controls. Each simulator step grants an entire skill attempt, without any terrain physics or item flight. These scores measure decisions and completion under this simulator. The original Survival study remains separate.

The 25 local goals include bread and farm produce, dyes, paper and books, stonework, storage-related crafting and construction. The project controller also completed 279/279 proposed orders in 378 possible slots using v4. Of these, 216 involved production outside woodworking. The controller chose the goals. The learned network ranked the offered actions. No proposed order was available in the empty scenes.

[Paired results](../../benchmark/results/generalist/orders.csv) · [Adaptation](../../benchmark/results/generalist/adapted.csv) · [Goals](../../benchmark/results/generalist/goals.csv) · [Conditions](../../benchmark/results/generalist/conditions.csv) · [Autonomy](../../benchmark/results/generalist/autonomy.csv) · [Hashes](../../benchmark/results/generalist/hashes.csv)

## What the internet data changed

The [Plancraft training split](https://github.com/gautierdag/plancraft/tree/7617e9ff0c68e3158e3ba8ea260e6d83c454ba6f) supplied 2,156 nontrivial recipe decisions. In the original aggregate inventory projection the large mixed head solved **432–436/470** feasible tasks across three seeds. The same size trained locally solved 370–418. The smaller mixed head solved 437 each time, and a greedy rule solved 433. All stopped on 97/97 impossible tasks, but only 77 immediately. Labels are attached to completed rollouts. An early stop on a feasible order is a failure.

The strongest new improvement in this domain came from accounting for ingredient quantities and interchangeable materials. The follow-up comparison uses a fresh synthetic set and separately records the original test split as diagnostic. Both planner versions and their controls are in the log below. These experiments test recipe selection with aggregate inventory counts. They do not establish published Plancraft performance, visual understanding or general Minecraft competence.

## Files to resume from

| Artifact | Local path |
| --- | --- |
| Previous v3 source | `.learning/experiments/building-LrWBlz/candidate.json` |
| Frozen v4 candidate | `.learning/experiments/generalist-ISiJ0r/candidate.json` |
| Search-trained v3 | `.learning/experiments/generalist-ISiJ0r/v3-search.json` |
| Corrected search v4 | `.learning/experiments/generalist-ISiJ0r/search-candidate.json` |
| Exploratory combination | `.learning/experiments/generalist-ISiJ0r/combined.json` |
| Adapted smaller control | `.learning/experiments/generalist-ISiJ0r/v3-forward-replay.json` |
| Adapted larger control | `.learning/experiments/generalist-ISiJ0r/v4-forward-replay.json` |
| Quantity follow-up | `.learning/experiments/quantities-rZwwOr/followup.json` |
| Isolated junction scorer | `.learning/experiments/generalist-ISiJ0r/junction-17.net.json` |

The raw files and checkpoints are intentionally local. For commands and prerequisites see [Running](../RUNNING.md#generalist-training). For the exact score and update rule see [the v4 architecture](../MODEL.md#generalist-v4).

## Reading the evidence

All [18 results tables](../../benchmark/results/generalist/) contain aggregates or short decision diagnostics. Raw inventories, full decisions, original databases and checkpoints remain private. A row marked `negative` counts false completions. Zero is the target. Capped cost charges the full budget for an unfinished order. On the directed search control, `attempts` counts actual interactions, including earlier stops. A stopped task is still a failure if its goal was feasible.

| Files | How to interpret them |
| --- | --- |
| `hashes`, `validation` | Private source fingerprints and mean validation results across training seeds. Use these to check the first selection. |
| `orders`, `goals`, `conditions` | Paired simulator scores. Gains and losses compare identical seeds to the initial recipe-aware v3. Feasible transfer is a subset of transfer. |
| `attribution`, `autonomy` | Controller, recall and standalone-head checks. Autonomous counts include six possible slots per scene, including empty scenes. |
| `planning`, `quantities` | Closed-inventory recipes. Only the first comparison was held out on the imported test split. The second adds fresh generated examples. |
| `continual`, `adapted` | Intermediate validation and final test results after four new local blocks. The replay comparison keeps admission randomness aligned. |
| `routes` | Separate learned retrieval study with controlled feedback. A win during training and a correct delayed probe count different events. |
| `search`, `search-size`, `search-retention` | New missing-source curriculum, matched size controls and older evaluations. The entry `v3-trained` predates the new search lessons. `v3-search` includes them. |
| `search-control`, `direction-scores`, `combined` | One-heading tests, fixed-prefix explanations and the post-hoc model. A score gap is south minus the highest-scoring other eligible heading. One of 16 contexts excluded exploration, leaving 15 diagnostic comparisons. |

### Limits and next measurements

Success and speed here depend on a known recipe book, disclosed ingredients, prevalidated actions and a scripted project manager. The workshop has no pathfinding, item flight, drowning, hunger changes or third-party interference beyond specified faults. Several seeds and conditions reuse task templates. Treat these as paired diagnostics. The study provides no estimate of a live completion probability.

For a future server session, lock the checkpoint hashes and use the same unseen world copies for each arm. Counterbalance resource direction and starting position. Use the same controller in each pair. Freeze adaptation first, then run a separate adaptation comparison on fresh copies. Log visible options, selected action, reach, material gain, verified stock and time to return. Separate an absent skill from an available skill that lost the ranking. Keep the seven-move cases and an empty source as explicit checks against premature abandonment and endless searching.

## Research and run log

### 2026-12-17T00:28:40Z · Scope and first source

I checked [MineStudio](https://craftjarvis.github.io/MineStudio/), [MCU](https://github.com/CraftJarvis/MCU) and [Plancraft](https://gautierdag.github.io/plancraft/). Our policy sees typed item counts and available skills. Plancraft provides inventory planning tasks and a planner, a closer match than pixel and keyboard sequences. MCU is useful for defining tasks across areas. I will keep assessment examples out of training. The original model remains available for identical observations. The meter showed 95% remaining shortly before this entry.

### 2026-12-17T00:30:35Z · Data verification and comparison plan

The pinned [Plancraft source](https://github.com/gautierdag/plancraft/tree/7617e9ff0c68e3158e3ba8ea260e6d83c454ba6f) carries an [MIT license](https://github.com/gautierdag/plancraft/blob/7617e9ff0c68e3158e3ba8ea260e6d83c454ba6f/LICENSE). I verified the license and all three split files against the Git tree’s blob hashes. Train has 1,145 tasks, including 945 solvable and 200 impossible. The local preparation script will use the data and recipe JSON only. It will never execute downloaded code. The [paper](https://arxiv.org/abs/2412.21033) describes a richer interface. This experiment uses aggregated inventories with one recipe per action, no screen images, UI control or time cost. Do not compare the numbers to published Plancraft scores.

I plan to use a larger nonlinear skill ranker alongside the existing 1,704-parameter online learner. Train on legal menus, label local demonstrations with a teacher, and use the external training paths for supervision. Compare the previous checkpoint, a smaller added head, local-only training and mixed data. Choose using validation only. Hold the final split and distinct local goals out. Count unsupported and impossible tasks explicitly. [Ross, Gordon and Bagnell](https://proceedings.mlr.press/v15/ross11a.html) motivate revisiting states induced by the model’s own errors. Any such corrections must use training cases only.

### 2026-12-17T00:31:17Z · Pinned preparation

[Preparation](../../training/generalist/plancraft.py) validates SHA-256 hashes before reading the archive. It extracts 668 shaped, shapeless and smelting recipe definitions with tags expanded. I restricted the importer to noncombat tasks and removed matching out-of-scope distractors. The retained data has 900 solvable and 195 impossible training tasks, 450 and 96 validation tasks, and 470 and 97 test tasks. Exclusions are 50, 24 and 13 respectively. Exact cross-split duplicates are checked after filtering. Only training records retain a reference path. The policy sees neither the reference nor the feasibility label.

### 2026-12-17T00:33:22Z · Inventory adapter

[Inventory menus](../../training/generalist/inventory.ts) offer all currently executable recipe variants and a stop action. Type closure treats available ingredient types optimistically and ignores competing quantities. The feature encoder relates choices to the goal and prerequisites without item-ID embeddings. The training path reader reproduced 1,091/1,095 in-scope records. Four paths could not be replayed. Of the rest, 1,074 supplied 2,156 decisions with at least two choices. Stop labels for impossible tasks are supervised only on the training split. Validation and test rollouts must start from inventory and goal alone. No raw third-party files are tracked.

### 2026-12-17T00:36:56Z · Local tasks and training started

The local menu adds 26 recipes and 10 resource types. The simulator grants one unit per harvest action from a finite source. Leather, clay balls, bricks and cobblestone are supplied as distractors or inputs. Training has 384 production orders across 16 goals, plus 192 old building orders. All teacher demonstrations succeeded. This yields 5,620 production, 3,106 building and 2,156 Plancraft decisions. Rejected training paths are TRAIN0530–0532 and TRAIN0650. The nine local transfer goals are withheld as local goals. They may occur in Plancraft and as distractors.

The new head scores each candidate using a shared 44-input MLP with two ReLU layers. With a fixed 1,344 Adam updates at 96 menus per update, mixed arms sample 44 production, 20 building and 32 Plancraft menus. Local-only samples 66 production and 30 building. Seeds are 17, 43 and 91. Hidden widths are 16/8 or 96/48. Use validation only to select a family and residual scale (0.5 or 1). Prioritize mean production completions, then balanced solvable/impossible accuracy in aggregate inventories, then lower local capped step cost, then smaller head, then lower scale. Use seed 17 for the runnable checkpoint and report spread. Test all three seeds of the selected family and matched ablations. Keep external recipe-only results distinct from the full hybrid.

### 2026-12-17T00:39:08Z · Frozen selection before test

All nine fits finished. NumPy raised arithmetic warnings on Accelerate matrix calls. I repeated all nine with a finite-output assertion after every matrix product. The training manifests (including hashes of all exported weights and full loss histories) are byte-identical. A separate derivative and inference check follows. The working directory is `.learning/experiments/generalist-ISiJ0r`. The validation rule selected 96/48 mixed with scale 1 and the preassigned seed 17, SHA-256 `66283dcb49a015a323140f5076d85a1ad3416eb8c023293e15059d2dc4db8348`. The source v3 is `99c7c300a0e662f254254905f88f04b42a799dccffbd3315b2dd617cf5eb52cd`.

The old model completed 122/128 validation orders. Both large arms completed 128/128 for each seed. Mixed averaged 95.63% balanced planning accuracy versus 91.29% for local-only, 95.35% for small mixed and 94.92% for the simple greedy inventory rule. External accuracy here compares the new MLP in isolation. The old model lacks an inventory-only stop predictor. Test outputs will be written once and may guide future research, never changes to this selection.

### 2026-12-17T00:40:56Z · Numerical audit and test fixture issue

The 47-coordinate central-difference check reached maximum absolute error 1.12e-10. Independent NumPy einsum and JS agreed within 2.14e-14 on 2,275 candidate scores. The registry check passed for all 26 recipes across six woods. During the test run the teacher feasibility check found exactly two impossible bookshelf orders. Seeds 72650/72671 request six shelves and remove one, requiring 21 leather with only 20 supplied. One also takes the teacher 151 steps rather than the 150-step cap. Preserve the original 216-case denominator. Also report the 214 feasible cases and the two counterfactuals (21 leather, 180 steps). Do not retrain or tune on the failures.

### 2026-12-17T00:42:55Z · First complete test and field integration

Original v3 achieved 346/384 familiar and 201/216 local transfer. The selected v4 reached 384 and 214. Both maintained 648/648 on the previous curriculum and 0/40 false completions. Building transfer rose from 156 to 160 of 160. All three large mixed and all three large local runs achieved 598/600. On the 470 feasible inventory tasks, small mixed reached 437 in each seed, large mixed 432/435/436, large local 370/407/418, the greedy rule 433. All stopped in 97/97 impossible inventories but only 77 immediately. This does not show that more parameters always help.

The free-play launcher now offers `--production` only together with `--projects` and a v4 checkpoint. The controller looks for enough observed materials to propose a batch. The new menu is restricted to active production tasks. It uses mature crops, upper cane, flowers and pumpkins, and carried sand or other supplied inputs. It rechecks the source and verifies pickup. It does not replant. I used registry and offline tests only. No claim of live harvesting, swimming or navigation improvement. The meter was at 69% remaining.

### 2026-12-17T00:52:20Z · Next checks after the frozen evaluation

I am testing the difference between offline imitation and continual learning. The v4 residual stays fixed while the original heads receive feedback. I will compare a shared stream of demonstrations from the 16 training goals with and without replay, and measure retention of old orders and of earlier new goals at every phase. Also check whether the direction bias previously measured at a three-way junction transfers to production. No test examples become training data. A separate inventory follow-up will study why the ranker often stops immediately when ingredients are interchangeable. Its evidence must be labeled exploratory because the first study has already used the original test set.

### 2026-12-17T00:53:20Z · Ablations and the attribution limit

[Paired orders](../../benchmark/results/generalist/orders.csv), [inventory tasks](../../benchmark/results/generalist/planning.csv), [goal breakdown](../../benchmark/results/generalist/goals.csv) and [controller controls](../../benchmark/results/generalist/attribution.csv) are reproducible exports. v3 needed 26,224 capped steps on 600 orders, v4 14,480, the head alone 14,391. v4 retained 598 successes with rules disabled or memory recall off, even though the full controller forced 2,202 choices. The teacher and v4 passed both repaired fixtures. v3 passed neither. Rule-free performance still depends on legal menus, recipes and atomic simulator interactions.

Early continual runs suggest v3 may catch up after seeing the same local demonstrations. This would change the interpretation of the initial 51-win gain. I will check every adapted snapshot on the same test suites after the schedule finishes. I am also isolating a representation gap. The online features distinguish a few original goal families but unify many new items when only travel actions are visible.

### 2026-12-17T00:54:55Z · Follow-up protocol

All four adapted v3 controls reached 384/384 familiar, 214/216 local transfer and both repaired cases. This removes a size-only explanation for the gain. I am retaining the selected v4 separately. I will compare the original type-only planner with a bounded quantity-aware recipe expansion, both with the same frozen head and with a greedy rule. It can reserve a mix of equivalent planks and account for batch leftovers. An additional fit uses the new encoding and exactly the same source menus and seed schedule. Treat original Plancraft splits as diagnostic for this follow-up. A separate challenge uses new inventories generated from the recipe book, with reference solutions verified by construction and disjoint from the imported tasks. Never use its answers for training.

### 2026-12-17T00:57:50Z · Quantity study outcome

[New challenge](../../benchmark/results/generalist/quantities.csv) has 360 distinct inventories for 119 goals. The mixed subset was deliberately constructed to require tag substitution. A log can supply the missing planks of a different species. The original type-only representation stopped immediately on all 120. Quantity reservation fixed all 120 with the original head, the new refit or greedy scoring. The other 120 feasible chains rose from 68 to 117 with the original seed-17 head, and to 115 when refit. Greedy reached 117, the small refit 118. All 120 shortage cases stopped. Each shortage was proven by finite state enumeration in the aggregate adapter. These comparisons attribute most of the gain to representing inventory, not size.

In the previously examined 470 feasible Plancraft tasks, count-aware greedy got 470, original v4 weights 466/468/469, refit 469/470/467. These are diagnostic reuses of the test split. Greedy and the small head are strong baselines. Do not replace the frozen candidate on this evidence. The live 1.21.11 registry lists no mixed-plank option for a table, chest, stick or bookshelf in this installation. The count-aware projection is confined to the aggregate inventory tool. It cannot make an unavailable game action executable. Follow-up directory `.learning/experiments/quantities-rZwwOr`.

[Continual adaptation](../../benchmark/results/generalist/continual.csv) added 5,620 updates in four blocks in both orders, with/without replay, to v3 and v4 copies. Each ended with 16 of 64 memory entries new by digest. [All eight adapted runs](../../benchmark/results/generalist/adapted.csv) finished 598/600, 2/2 repaired, 648/648 old, 160/160 building, 0/40 false completions. Replay did not improve these saturated endpoints. The smaller adapted v3 is sufficient on those local tasks.

### 2026-12-17T01:14:13Z · Self-directed control

A fresh end-to-end run of the offline pipeline is underway to check hashes and exports. For a separate autonomous simulator test I am using the production project proposer, with no user objectives. Carry inventory, remaining sources and placed stations through six proposal slots. Score absolute completions per slot, starts, variety and failures. Compare v3, adapted v3, selected v4 and adapted v4, plus a teacher policy. Include no-material scenes to detect fabricated starts. Proposals are controller decisions. These tests have no game physics.

### 2026-12-17T01:20:44Z · Autonomous sessions and teacher correction

[Autonomous trials](../../benchmark/results/generalist/autonomy.csv) comprise nine sessions per scene, seven scenes and six proposal slots per session. Locations are shuffled, resources are finite, and the controller sees only inventory, visible sources and available stations. Each arm has 378 possible slots. Full projects started and completed 279 for both v4 and the locally adapted v3. 216 completions were outside woodworking. The leftovers scene proposed one task per session, the empty scene none. Original v3 completed 278. Wood-only v4 managed 144. The comparison chiefly tests project generation. Each slot resets position, known stock is rechecked, and one transient third-project deposit failure is injected on even seeds. No movement physics.

The initial teacher comparison failed on workspaces without wood because it rejected the entire menu before looking up dyes and stone recipes. I added a fallback species for constructing the recipe list only. The corrected teacher achieved 279. No new item or skill is supplied. The primary training contexts all have wood. The frozen candidate is unchanged.

### 2026-12-17T01:24:44Z · Episodic navigation follow-up protocol

A production order can leave the ranker with only compass choices. At a three-way junction, equal-length directions get the same new head value. Most production goals also share the old encoding. I will train an isolated retrieval scorer on artificial, changing junctions. It will see only earlier outcomes under a site and a goal key. Compare it with the original v4, a simple latest-outcome heuristic and cue ablations. Test other item names, multiple locations, route changes and noisy feedback. The simulated site identifier and immediate observation of success are explicit simplifications. Keep the scorer out of live control.

### 2026-12-17T01:26:41Z · Junction retrieval results

I trained a separate 417-parameter retrieval MLP (16 inputs, hidden 16/8, linear score) for 896 steps on 21,000 historical menus from 600 generated streams. It uses at most 64 prior visits with site, goal, direction and observed discovery. Age, last outcomes and counts are computed per matching cue. The offline study labels a visit with the result of discovering the resource. No real-world identity or detection is assumed. This branch does not change v4 parameter totals.

[Results](../../benchmark/results/generalist/routes.csv) cover all six direction assignments and six goal presentation orders, two sites, three previously unused junction goals and a reversal. Each row has 3,456 online decisions and 432 delayed checks. A delayed check requires a correct choice under all three rotations. With exact feedback the latest-outcome heuristic and all three trained seeds reached 432/432. Default v4 reached 144, always favoring east. The heuristic made more correct choices during noiseless acquisition, 2,951 vs 2,737 for seed 17 on blocked presentation. At 15% feedback flips, blocked seed 17 retained 402/432 vs 329 for the heuristic, and interleaved 395 vs 321. The other seeds retained 404/401 and 405/396. Removing site identity, removing goal identity or reducing memory to eight slots can sharply reduce delayed accuracy. With no feedback all direction scores tie and the strict rotation probe awards no points. This is artificial navigation evidence only.

### 2026-12-17T01:29:42Z · Reproduction and integration checks

The independent run `.learning/experiments/generalist-zwqfMZ` reproduced the selected checkpoint byte-for-byte. The newer autonomy and junction stages were also executed on this copy. All twelve aggregate CSV exports matched exactly. A mocked Mineflayer test exercises the real gameplay menu, verifies maturity before digging, checks cancellation, pickup and listener cleanup, and confirms a successful craft from inventory changes. The field scan now filters out immature crops before the 96-block cap. No Minecraft server was started.

### 2026-12-17T01:30:55Z · Source exhaustion study design

Earlier orders leave enough sources nearby. For the next test I will deplete one raw material partway through an order. Exploration anywhere reveals another patch after a fixed number of moves. This measures choosing to search, not orientation. Use separate seeds across phases and withhold new local goals during fitting. Keep the selected model untouched. Compare it with more updates on the original data, new teacher trajectories, and one round of corrections on decisions induced by the original model. Match optimizer steps and initialization. Choose on validation by completions, then step cost. Evaluate unseen orders and check for regressions on previous suites. Count exploration attempts and unrelated crafts. No change to the live controller.

### 2026-12-17T01:32:52Z · Additional training and fixed evaluation design

The original v4 stalled without exploring on 37 of 60 validation orders with disappearing sources. It completed 21. From 150 independent training orders I collected 2,934 teacher decisions (220 searches), plus 1,162 teacher corrections on model-generated training states. The roll-in stops after eight deviations per episode, and feature-identical compass alternatives are treated as equivalent. This is one round of data aggregation, without iterative relabeling of evaluation trajectories.

Each new fit starts with the same selected v4 offline weights. It resets Adam, takes 448 steps with initial rate 0.001, shares the original 1,704 online weights and uses a fixed total of 96 menus per step. Extra-only has the original mix. Search uses 32 production, 16 building, 24 inventory and 24 new teacher menus. Corrected uses the same first three groups and splits the last 24 evenly between new demonstrations and corrections. Use seeds 17/43/91, select on mean wins then capped cost, export seed 17. This evaluates the decision to search when blocked. There is no learned map in this simulator.

### 2026-12-17T01:33:26Z · Frozen search candidate and size control

Validation across three seeds had 180/180 completions for both search and corrected training, with costs 3,577 vs 3,527. Extra-only completed 53/180 at cost 22,023. The rule selected corrected-17 at SHA-256 `1e273f57564efa1f9fd42ce631574a5d7d4712b640e2ec38ea9afc4bcdcd6a7d`. Its test is in progress. To audit any attribution to parameter count, I am also adapting a v3 control on the same search demonstrations, and training 16/8 heads with the same corrected menu stream. These follow-up controls will not change the selection.

### 2026-12-17T01:35:56Z · Directional and permanent scarcity controls

The inspection trace for case 95302 shows three identical southward choices from the corrected v4. Any direction works in that fixture. I will test stricter controls where only one of four headings reveals the resource, where nothing is available, and where seven searches are needed. Compare the learned score alone with an optional controller that rotates tried headings and stops after six searches without material progress. Preserve the unguarded result and explicitly report any loss from the cap. Keep a way to run the same production controller with adapted v3.

### 2026-12-17T01:38:10Z · Search test and directional failure

[Search](../../benchmark/results/generalist/search.csv) gives 87/192 for the original v4 and 192/192 for each search-trained and corrected large run. The controls trained longer on only old data scored 47, 82 and 50. All variants retain the same 10,729 parameters. [Size controls](../../benchmark/results/generalist/search-size.csv) give 184, 189 and 182 for the compact heads. A 1,704-parameter v3 trained on the new demonstrations also reached 192, and kept 598/600 previous production orders and 648/648 old orders. Case 95302 took 147 steps with the original v4 and 30 with either search-trained model. These results establish a benefit from missing-source examples. They do not show an advantage from model size.

[Harder controls](../../benchmark/results/generalist/search-control.csv) require one specific heading. With only its normal full order rules, corrected v4 reached north 0/16, east 2/16, south 16/16 and west 0/16. Adapted v3 reached 64/64. The optional heading rotation and six-move limit fixed v4 on all four headings. Missing-resource cost fell from 2,400 to 164 steps across 16 orders. That same limit cut success when seven moves were required from 16/16 to 0/16 (3/16 for v3, because a useful material gain resets the counter). Keep bounded search off by default. Prefer the smaller v3-search as the next unassisted field control. None of these are server results.

### 2026-12-17T01:40:11Z · Score diagnosis and exploratory combination

The [score comparison](../../benchmark/results/generalist/direction-scores.csv) fixes the menu, chest inspection and a southward move. Fifteen of sixteen contexts still allowed south. On six, the corrected head favored repeating it by roughly +0.33, overcoming an online penalty near −0.17. The search-trained v3 penalized repeats more. I combined its updated online weights and memory with the same corrected v4 head. With the optional bounded controller off, this [exploratory combination](../../benchmark/results/generalist/combined.csv) reached 60/64 on directed search (14 north, 16 east, 16 south and 14 west), 192/192 on nondirectional search, 598/600 production, 648/648 old orders, 160/160 building and 0/40 false completions. This reuses an examined suite. It is not a new held-out estimate.

The corrected seed-17 v4 alone retained 598/600 production, 648/648 prior and 160/160 building, with 0/40 false completions. Its original inventory projection reached 436/470 solvable and 97/97 impossible. A fresh initialization run also completed and passed numerical checks. The first twelve aggregate files reproduced identically. Subsequent search data and nine training reports matched on a second run, including the head digests. The later search evaluations have separate CSV exports.

### 2026-12-17T01:42:34Z · Handoff and integrity checks

The offline loader accepted all four checkpoints. Actual Survival performance is untested. The original and corrected v4 checkpoints each contain 18,229 inherited online updates, 1,704 adaptive coefficients, 9,025 frozen coefficients and 64 memory entries. The fully adapted v3 and its exploratory hybrid have 26,783 online updates, adding 5,620 production observations and 2,934 search observations. The extra corrections were used to train the offline branch. All offline coefficients were finite.

| File inside `.learning/experiments/generalist-ISiJ0r` | SHA-256 |
| --- | --- |
| `candidate.json` | `66283dcb49a015a323140f5076d85a1ad3416eb8c023293e15059d2dc4db8348` |
| `v3-search.json` | `3783772bdc7752de02a555a1f0bc774088df76b1e11ff2b6a8c07818429e0def` |
| `search-candidate.json` | `1e273f57564efa1f9fd42ce631574a5d7d4712b640e2ec38ea9afc4bcdcd6a7d` |
| `combined.json` | `7ea0fdbd39cdf4d4df2d5cdd92171f89dbe708fe182f584560b5a4f4981c90ed` |

`python3 training/generalist/audit.py .learning/experiments/generalist-ISiJ0r benchmark/results/generalist` checks lineage and aggregate counts. The final offline test run passed 92/92. Strict TypeScript validation included the nested training scripts. The initial local snapshot is `97a684c`. Current experiments are unstaged. No remote update was made.

### 2026-12-17T01:43:00Z · Verified replay examples

Both additional examples in the run guide were executed on v3-search, search-candidate and combined. Paper case 96003 used 20 actions including four searches on all three checkpoints. Orange dye case 71910 began without a worksite and took 31 actions on each. These are examples drawn from existing tests and are not counted as new successes. The four checkpoint hashes in the handoff table match the saved files, all local documentation links resolve, and Git ignores the checkpoint and Plancraft directories.

### 2026-12-17T01:43:09Z · Stop checkpoint · five-hour limit

The five-hour meter reached 90% used (10% remaining). Work stopped at this check. Local snapshot `97a684c` is the only new commit. No push. The generalist and search experiments, code, documentation and 18 result tables remain uncommitted on `experiments`. Model artifacts are in `.learning/experiments/generalist-ISiJ0r`. All training and evaluation processes finished. No Paper server was started. The last full verification passed 92 offline tests, strict TypeScript checks, model lineage and aggregate checks, and Git whitespace checks. Resume with the v3-search and search-candidate files and the controlled field protocol above. Directional failure and the bounded controller’s early stops remain unresolved for live play.
