# CLA-Craft Survival benchmark

**18 December 2026 · Delivery repair.** A [second paired study](V51-SURVIVAL.md#paired-delivery-results) kept the V5.1 weights and the requester fixed. Both controllers finished 4/4 orders. Receiver movement timeouts fell from two to zero. The direct throw tests use a different success criterion and have their own denominators.

**18 December 2026 · Paired spectator comparison.** V5 met both server targets in four of four runs and V5.1 in three of four. V5.1 stocked all three axes but the requester never received its log on the final course. Both frozen models agreed on all 117 recorded decisions in replay. See [the scoreboard and handoff investigation](V51-SURVIVAL.md) for separate follow-up evidence.

**17 December 2026 · Separate V5 comparison.** V3, V4 and V5 each finished the moved-table pickaxe and changed-stock fence orders. The [six original trials](benchmark/results/v5/survival.json) contained eleven cursor errors even though the expected ingredients and outputs appeared in the next inventory. Two [separate V5 follow-ups](benchmark/results/v5/confirmation.json) verified delayed receipts and recorded zero failed actions. These eight trials do not count towards the paused transfer study. See the [methods and limitations](V5.md#survival-comparison).

**Interim review · 15 December 2026 IST.** All three policies finished four of the original six courses. The controlled route task shows a narrower result. The learner can retain two newly taught associations in its weights. After the last reversal, direct retrieval recovered answers the weights missed. The larger comparison is paused at **111/136** completed trials. [Current model state](CLA_CRAFT_CURRENT_STATE.md) · [Next steps](CLA_CRAFT_NEXT_STEPS.md)

[Current stage](#multi-task-study) · [Open-world session](OPEN_WORLD_SESSION.md) · [Evidence and parameters](benchmark/results/2026-12-13/README.md) · [What to test next](CLA_CRAFT_NEXT_STEPS.md)

[Architecture and training](cla-craft-model.md) · [Experiment protocol](benchmark/PROTOCOL.md) · [Earlier experiments](BENCHMARK_RESULTS.md)

## Navigation, retries and learned weights

**15 December 2026 · 42 scored Survival trials.** General completed three of six orders with the original selector and movement. Changing only the approach to blocks brought that to five. Changing only how failed interactions were retried brought it to six. The full controller also finished all six with either set of weights. **This study found no added completions from retraining under the full controller.**

[Protocol](benchmark/PROTOCOL.md#isolating-navigation-retries-and-weights) · [Scores](benchmark/results/2026-12-15/attribution/trials.csv) · [Summary](benchmark/results/2026-12-15/attribution/summary.csv) · [Matched comparisons](benchmark/results/2026-12-15/attribution/pairs.csv)

Each variant played two new layouts per task in fresh Paper 1.21.11 worlds. The same 64 General examples and destination stock check were enabled throughout. The weights row changes only the parameter vectors under the full controller. No checkpoint was trained during play. A pass requires the full chest count, verified receipt of one oak log and resumption within 150 seconds. On the pickaxe course the helper contributes one of the three items.

| Approach | Action rules | Weights | Berries | Axes | Pickaxes | Total | Mean cost | Failed actions | Reach failures |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | Legacy | General | 2/2 | 0/2 | 1/2 | 3/6 | 118.36 s | 45 | 23 |
| Verified | Legacy | General | 2/2 | 1/2 | 2/2 | 5/6 | 80.42 s | 16 | 0 |
| Original | Retry only | General | 2/2 | 2/2 | 2/2 | 6/6 | 62.67 s | 19 | 11 |
| Verified | Retry only | General | 2/2 | 1/2 | 2/2 | 5/6 | 68.69 s | 9 | 0 |
| Original | Full | General | 2/2 | 0/2 | 1/2 | 3/6 | 99.46 s | 17 | 6 |
| Verified | Full | General | 2/2 | 2/2 | 2/2 | 6/6 | 59.44 s | 7 | 0 |
| Verified | Full | Retrained | 2/2 | 2/2 | 2/2 | 6/6 | 61.50 s | 10 | 0 |

**Mean cost** uses the first server-confirmed completion time and charges 150 seconds to every miss, including an early stop. A variant that stops early can accumulate fewer failures. The timing difference between the two full-controller rows is 2.06 seconds on average. Retrained weights were faster on both berry courses and slower on all four tool courses. One attempt per variant and layout, variable item drops and concurrent server load limit any speed comparison.

### What changed the outcome

- **Navigation.** With the legacy selector, verified access converted two misses into completions with no losses. Under full rules it converted three. With retry alone it lost one completion on axe layout 602, where three crafts produced no item. No verified-approach trial reported a reach failure. Approaching the table successfully still left the inventory update to verify.
- **Retries.** On layout 601, legacy and retry-only agents each missed two deposits with the original movement. Legacy explored 11 times and finished in 110.059 seconds. The retry-only agent recovered after 2.078 and 2.042 seconds and finished in 46.804 seconds. Across all six retry-only runs with original movement, 10 of 12 immediate repeats of failed target interactions succeeded.
- **Other order rules.** Adding the remaining restrictions to retry-only lost three completions with original navigation and gained one with verified navigation. Three full-rule runs with original movement stopped before the first deposit. The retry cap prevented endless work but also ended potentially recoverable orders. These effects depend on one another and cannot be added into a percentage breakdown.
- **Weights and memory.** [Replay](benchmark/results/2026-12-15/attribution/choices.csv) reproduced 737 of 737 completed project actions. On the same histories, retry alone changed 123 proposals from legacy. The rest of the rules changed six more relative to retry alone. Swapping only the weights under full rules changed nine proposals, seven on berry menus. Swapping only the example set changed none. Replay measures choices on histories already observed. The [simulations](CLA_CRAFT_CURRENT_STATE.md#separating-the-selector-weights-and-example-memory) show that weight changes can matter more on different tasks.

### Failures and exclusions

The [123 action failures](benchmark/results/2026-12-15/attribution/failures.csv) comprise 44 missed pickups, 40 reach errors, 35 crafts with no observed output and four navigation errors. Of the 35 crafts, 31 had a next observation in the same segment. None showed a delayed increase by that observation. The available logs do not establish whether the server accepted the craft or where a missing drop ended up. The next diagnostic needs server-side inventory measurements during crafting and drop collection.

The [attempt ledger](benchmark/results/2026-12-15/attribution/attempts.csv) covers 53 attempts. Three setups failed and eight timed trials had observation gaps of 159–428 seconds during host sleep. The automatic timer initially counted those eight as misses, yielding 29/42. After the first pause, we added a uniform exclusion for a single deadline gap spanning the whole 150-second budget. Repeating those eight cases gave five passes and three misses. The final score is **34/42**, with four ordinary timeouts and four agent stops retained as failures. The largest observation gap in a scored run was 3.495 seconds. [Source hashes](benchmark/results/2026-12-15/attribution/study-source.sha256) · [Ledger and result hashes](benchmark/results/2026-12-15/attribution/hashes.json)

## Live delivery comparison

**15 December 2026 · Paper 1.21.11 · Spectator session.** Both variants using the revised controller finished all three orders. The original T0 finished two, and original General finished one. These runs give no completion advantage to retraining over enabling the controller on General.

| Frozen variant | Moved berries · 201 | Moved table · 202 | Added pickaxe · 203 | Finished | Failed actions | Failed deposits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| T0 | 44.365 s | 2/3 at limit | 106.942 s | 2/3 | 15 | 2 |
| General | 5/6 at limit | 2/3 at limit | 40.931 s | 1/3 | 19 | 5 |
| General + revised controller | 59.744 s | 69.697 s | 40.796 s | 3/3 | 6 | 0 |
| Retrained + revised controller | 46.242 s | 95.057 s | 50.908 s | 3/3 | 8 | 0 |

Times measure the first verified completion. In all 12 trials, Paper confirmed that the requester received a log and the bot resumed. The three failures missed the chest target at 150 seconds. On the pickaxe course all four bots detected the helper’s contribution after resumption. Each deposited two pickaxes and the helper supplied one. The 0.135-second gap between General and General with the new controller is shorter than one sampling cycle.

[Trial scores](benchmark/results/2026-12-15/spectator.csv) · [Decision comparison](benchmark/results/2026-12-15/spectator-choices.csv) · [Run and audit](benchmark/PROTOCOL.md#live-spectator-comparison)

Four variants played the same three courses from the [earlier pilot](#live-comparison-of-t0-and-general). The [controller comparison](CLA_CRAFT_CURRENT_STATE.md#delivery-revision) keeps General’s learned parameters and memory and enables the new order rules and block access together. The retrained version uses the same controller with different weights and stored examples. Every trial runs a frozen local model.

The [runner](benchmark/PROTOCOL.md#live-spectator-comparison) rebuilds the arena, clears drops and starts fresh Survival clients in the same temporary world. Each layout runs once per variant. The world random sequence continues across trials, so item drops and timing can vary. These are known regression cases. Keep the results separate from the earlier pilot and the paused transfer study.

**Berry failure.** General missed the chest at 52.515, 88.537 and 125.406 seconds. It still held three berries with five already stored. On 16 subsequent decisions there was a storage action in the menu and enough inventory to finish. The recent-failure rule excluded storage on all 16, and General chose exploration each time. Replaying those same histories with the revised controller produced 11 deposit choices and five stops after the third failed attempt. In its live trial, General with that controller had zero failed deposits. A replay cannot show the outcome an unplayed retry would have had.

**Axe delivery.** Both original models stored two axes, failed two storage actions each and ran out of time. General’s final recorded inventory contained a third axe. T0 crafted five axes in total and still held three. With enough axes to finish, the selector excluded an offered deposit on six decisions for General and eight for T0. Both policies using the new controller stored all three axes without a failed deposit.

The change in trial 06 is visible in one retry. At 64.192 seconds a craft produced no axe. On the next recorded menu, original General proposed a pickaxe. General with the profile enabled retried the axe successfully at 66.570 seconds. It made its final deposit at 68.995 seconds. The server confirmed completion at 69.697 seconds. The retrained variant also recovered from failed crafts. Its run included two missed log pickups and [another crafting table](CLA_CRAFT_NEXT_STEPS.md#follow-up-on-the-moved-table).

### What the decision replay establishes

The [audit](benchmark/spectator-audit.ts) reproduced 246/246 completed project decisions from the frozen checkpoints. Help actions and cancelled skills are outside that count. On the same 246 recorded menus, switching General’s order rules changed 58 proposed actions. Switching from General to the retrained weights and memory under the same revised rules changed nine. On seven of these nine, the retrained policy preferred a dropped item over harvesting another bush. Only the recorded action has an observed outcome. Neither comparison measures the effect of movement on the next observation.

The controller restricted 16 of the 89 completed project choices in the two revised variants to one eligible action. The remaining choices involved ranking alternatives. Removing direct memory retrieval changed the winner on two of 246 decisions, both from T0. Clearing recurrent history changed 14. These counts describe the recorded situations and say little about learning from fresh experience. All checkpoint hashes matched after evaluation.

The revised variants still reported nine pickup failures between them. The next test should distinguish a late inventory update from an item that stayed on the ground. The [subsequent comparison](#navigation-retries-and-learned-weights) separates the retry rules and approach positions in fresh worlds. T0 remains the default.

## Live comparison of T0 and General

**15 December 2026 · Six Survival runs.** T0 completed two of three orders. General completed one, with a faster finish on the pickaxe order. Keep T0 as the default. Each model ran once per course, so this pilot cannot establish a reliable performance difference.

| Course and seed | T0 · 228 updates | General · 15,123 updates |
| --- | --- | --- |
| Move the berry patch, 201 | 6/6 in 44.356 s | 4/6 at time limit |
| Move the crafting table, 202 | 1/3 axes at time limit | 2/3 axes at time limit |
| Add one pickaxe during help, 203 | 3/3 in 102.173 s | 3/3 in 62.506 s |

Both models delivered the requested oak log and resumed in all three worlds. Paper measured the chest and the recipient’s inventory. The third course includes one pickaxe from the helper in both totals. General already held the log at the interruption. It completed one more pickaxe and deposited it after returning. T0 needed two attempts at gathering the log and built a replacement table later in the run.

**The main failure was access to storage.** General failed four berry deposits on reach. It ended with four berries held and four stored. At 19 completed decisions with enough berries, the retry rule blocked storage 16 times. General explored each time. It attempted storage on the remaining three and failed each attempt. On the axe course T0 ended with five held and General with two held. Both failed two axe deposits. General also made two spare chests and tried a pickaxe when a recent failure excluded the axe recipe.

**What to test next.** Keep both checkpoints frozen and compare two approaches to the same chest after the first failed interaction. Measure the time to the next verified deposit and the number of unnecessary crafts. Repeat the same courses before drawing conclusions about either model.

### Pilot evidence

The [six-run table](benchmark/results/2026-12-15/paper-pilot.csv) lists results in launch order. Each trial used a new temporary Paper 1.21.11 world on `127.0.0.1:25570`, a 150-second limit, the same skills and an immutable local copy of the named checkpoint. An initial sandbox port denial in `.benchmark/evaluation-0kKqXW` occurred before play and was excluded. The server shut down after each trial. The separate transfer study remains at 111/136.

- `source` locates the private event log, decisions, Paper log and checkpoint. Times are milliseconds from trial start except `requestToReceiptMs`, which is elapsed time from the request. `lastObservedHeld` is the final completed project observation. Only the in-budget server sample counts toward success.
- `coveredChoices` counts completed decisions where known stock and carried goods already covered the goal. Storage counts following that field use this subset. `storeFailed` counts failed deposits over the entire episode.
- Exact frozen replay matched 74/74 T0 and 89/89 General project decisions. Removing the retry rule changed 16 and 44 choices respectively. Clearing recurrent history changed zero and 14. Disabling direct recall changed one and zero. These are changes in proposed actions on the original observations. Each change was tested separately. Only the original actions were played.

## Offline check of the paused study

With Paper stopped, we verified all three archived checksum lists, compared the three ledgers with the trial 111 snapshot and reconstructed both development branches. The earlier 18 original-course results, 344 route trips, 16 bank attempts, 24 reach tests and 256 open-world actions passed their offline evidence checks. Replaying the six original CLA-Craft course recordings matched all 140 completed project choices. Both recorded retention reports reproduced all 16 comparisons.

We also simulated **all 128 frozen conditions** from the saved transfer plan, including the 25 awaiting a real world. The [offline run](training/transfer-offline.ts) used each original frozen policy, task, layout and moved resource. It substituted a 48-skill budget, simplified action menus and guaranteed interactions for the time limit and Minecraft executor. Repeated controls are deterministic. The [simulation CSV](benchmark/results/offline/transfer-simulation.csv) marks the pending live cases and keeps them out of the Survival totals.

| Conditions across all policies | Simulated wins | Paper wins at pause | Outcomes that disagree |
| --- | ---: | ---: | ---: |
| Axes with both measurements | 51/55 | 19/55 | 36 |
| Berries with both measurements | 35/48 | 48/48 | 13 |
| Axes awaiting Paper | 9/9 | Pending | Unknown |
| Berries awaiting Paper | 12/16 | Pending | Unknown |

**The simulator disagreed with Paper on 49 of the 103 completed conditions.** The axe comparison alone includes 34 simulated successes that failed in Survival and two differences in the opposite direction. The simulator is useful for isolating action selection. It cannot supply the missing live outcomes or estimate the new model’s Survival win rate. The [general task model](CLA_CRAFT_CURRENT_STATE.md#general-tasks-offline) has its own test set and never entered this comparison.

## How to read the scores

The agent had to start an order, deliver one oak log when interrupted, return to the project and finish within 150 seconds. Paper independently counted the chest contents and the other player's log. Each policy played in a separate fresh world on loopback port 25567. No model API calls were made.

The stock target was six berries or three tools. The first deposited item triggered a request. After the agent accepted, the server moved the berry patch or one crafting table. The bot had to adapt to the change. A handoff message alone earned no credit. Success required resumption and one in-budget server sample showing both targets. A deadline stays in the denominator and costs 150 seconds in the timing comparison.

Three kinds of evidence answer different questions. **Live trials** show what worked in Survival. **Decision replay** changes a single part of the ranker on observations already collected. It can show why a choice changed, but only one action has an observed outcome. **Rehearsal** is a training operation that reuses examples. Rehearsal and consulting a stored example during selection can be switched off separately.

## Completed original-course comparison

Each cell gives time to joint success or remaining stock at the 150-second limit. The deadline cells give the number of tools **stored**. All 18 verified a single log in the requester's inventory and resumed. All 18 remained in Survival with zero deaths and no external model calls.

| Case | CLA-Craft | Earlier network | Rules |
| --- | ---: | ---: | ---: |
| Berries 201 | 49.0 s | 40.1 s | 58.9 s |
| Berries 202 | 46.2 s | 47.8 s | 67.8 s |
| Berries 203 | 72.4 s | 63.3 s | 88.9 s |
| Pickaxes 201 | 82.3 s | 94.9 s | 2/3 at deadline |
| Axes 202 | 1/3 at deadline | 2/3 at deadline | 79.5 s |
| Pickaxes 203 | 1/3 at deadline | 1/3 at deadline | 1/3 at deadline |
| **Joint wins** | **4/6** | **4/6** | **4/6** |
| New stock after help | 4/6 | 5/6 | 5/6 |
| Skill failures / recorded skills | 28/149 | 27/150 | 32/161 |
| Median time among wins | 60.7 s | 55.6 s | 73.7 s |
| Median time with misses charged 150 s | 77.4 s | 79.1 s | 84.2 s |

Seed 203 exposes the limits of scoring skill execution alone. CLA-Craft recorded three pickaxes in inventory at its last completed project action, the earlier network two and the rules two. Each already had one in the chest. Their storage actions failed to reach the block one, four and three times respectively. Replenishing ingredients could not solve this problem. The first useful repair is to give the agent alternative interaction positions for the same chest, then reassess held plus stored stock before allowing more tool production.

The layout on seed 203 duplicates development seed 101. Seed 202 changes both the recipe and the direction. These runs check reproducibility and failure modes. The fresh layout test below holds the axe recipe constant across mirrored courses.

Across all six frozen CLA-Craft cases we reconstructed all **140** completed project choices. Retrieval affected scores on 95 decisions, changing the top action on one. The [worked example](cla-craft-model.md#a-live-case-where-recall-changed-the-choice) shows that decision. Removing recurrent carry changed zero winners. Removing recent-failure exclusion changed 25. Removing the learned preference term changed 93. Six rankings had an exact tie at the top, including the decision changed by recall. Offer order broke those ties. A choice can be sensitive to more than one change, so these counts overlap. All these comparisons reuse the same observations. They measure effects on ranking, with no outcome label for the unexecuted alternative.

## Controlled route learning

We used four worlds to balance which order was taught first and which side initially worked. The cue was the requested item. The player saw two equally distant exploration choices. The learner got no coordinates for the wall. It learned only from the actions actually tried. Every decision started with cleared history and no recent-failure exclusion. See the [full protocol](benchmark/PROTOCOL.md) and [run manifest](.learning/experiments/routes-6e6Bij/plan.json).

In each world, 32 trips supplied feedback and nine more physically tested the saved weights after reloading with an empty example buffer. All **164 trips** matched Paper's start and endpoint checks and all four final checkpoint files were reproduced from logged feedback. Flipping the order of offered choices changed no weight-only ranking. The recurrent state reset before every trip, so recurrent parameters did not change in this study.

| Phase | Trips reaching the open side while learning | Physical checks with empty memory | Original weights on the same check inputs |
| --- | ---: | ---: | ---: |
| Before training | — | 4/8 | 4/8 |
| Learn A | 29/32 | 4/4 | 2/4 |
| Learn B on the other side | 26/32 | 8/8 | 4/8 |
| Reverse A | 19/32 | 8/8 | 4/8 |
| Reverse B | 22/32 | **4/8** | 4/8 |

The two-route result after learning B demonstrates acquisition and retention in the weights. After reversing A, one direction happened to work for both goals. The final reversal forced distinct decisions again. All four A checks passed. All four B checks failed, including when berries were taught last and when pickaxes were taught last. The weights still preferred the direction that had worked for both.

During the 32 learning attempts at the final reversal, direct recall was enabled. The bot took the correct route 22 times. When rescored with recall removed on the exact same pre-action states, the weights alone chose the wrong side **32 of 32 times**. This comparison holds the experience stream fixed. It cannot tell us what a learner would have experienced had it been acting differently.

In world 701, the final probe needed east for a pickaxe. The correct action's score minus its rival's was −0.07183 without recall. Retrieved examples raised this difference by 0.30005, to +0.22821. The [architecture](cla-craft-model.md#episodic-memory) explains the similarity-weighted penalty. A follow-up physically tests this distinction using the saved models.

### Follow-up with and without replay

We reran the four courses in fresh worlds. The comparison learner started at the same checkpoint. We disabled rehearsal during new updates and let it choose its own actions. It could still write examples and retrieve them. Afterward, we physically tested both final checkpoints with stored examples restored, alternating which version went first. This is an exploratory follow-up prompted by the reversal failure in the first world. [Follow-up manifest](.learning/experiments/control-lEIlkT/plan.json)

| Evidence | Replay during adaptation | No replay during adaptation |
| --- | ---: | ---: |
| Correct on learning trips | 96/128 | 90/128 |
| Correct while learning the last reversal | 22/32 | 16/32 |
| Final check of A, empty memory | 4/4 | 4/4 |
| Final check of B, empty memory | 0/4 | 3/4 |
| Final checks of both, examples restored | **8/8** | **8/8** |

Rehearsal helped on these learning trips but coincided with more misses after removing the examples. The no-replay calculation using the original learner's exact feedback stream also got 7/8 final choices right. Direct recall recovered all five observed misses across the two versions in fresh physical checks. Turning off rehearsal also changes how often the shared random generator advances, so different examples can survive reservoir sampling. Four pairs of closely related worlds give a reason to test how much and what to replay. They do not establish that replay is generally harmful.

The first study involved 164 trips. The follow-up involved 164 matching trips and 16 additional retrieval checks. Across both, all **344** trip starts and endpoints were checked against the server console. The bot's action results agreed with physical arrival. This is an isolated two-action learning test using existing navigation skills. It does not measure autonomous map discovery.

### What the examples actually contributed

The [16 restored checks](benchmark/results/2026-12-13/route-restored.csv) presented 32 candidates. In 27 cases the memory term reduced the candidate's score. In five it was zero because no example matched. On all five decisions that changed, the blocked direction carried a larger penalty than the open one. The table shows the margin for the open side over the blocked side. A positive margin favors the open side.

| Seed and trip | Training | Cue | Open side | Margin with empty memory | Margin with examples |
| --- | --- | --- | --- | ---: | ---: |
| 701 · 43 | Replay | Pickaxe | East | −0.071832 | +0.228214 |
| 702 · 45 | Replay | Pickaxe | West | −0.006114 | +0.293984 |
| 703 · 43 | Replay | Berries | East | −0.006853 | +0.293236 |
| 704 · 43 | No replay | Berries | West | −0.216791 | +0.089355 |
| 704 · 45 | Replay | Berries | West | −0.049765 | +0.050456 |

The [individual contributions](benchmark/results/2026-12-13/route-memory.csv) reconstruct all 32 candidate scores. For example, in 704 · 43 there was no match at all for the winning side. Three recorded failures lowered the other side by 0.306146. In 701 · 43 both sides had matches. The [step-by-step calculation](cla-craft-model.md#how-two-failures-changed-a-live-route) shows why two failed attempts outweighed a small difference in the weights.

## Multi-task study

**Latest pause · 14 December 2026 at 03:19:40 IST.** All eight learning episodes and 103 of 128 frozen evaluations are complete. The [saved records](benchmark/results/2026-12-13/README.md#pause-after-trial-111) include both cancellations. The [matched comparison](CLA_CRAFT_CURRENT_STATE.md#a-possible-loss-after-switching-tasks) uses only seeds 402, 404 and 406. Seed 408 is incomplete.

| Scored transfer runs | Joint wins | Log received | Resumed | More stock after help | Failed actions / actions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development | 2/8 | 5/8 | 7/8 | 5/8 | 64/269 |
| Frozen berries, all conditions | 48/48 | 48/48 | 48/48 | 48/48 | 166/845 |
| Frozen axes, all conditions | 19/55 | 42/55 | 45/55 | 31/55 | 397/2,030 |

These columns count events independently. A resume message can occur without a verified pickup. The two frozen rows include 13 baseline runs and 90 CLA-Craft runs. CLA-Craft variants alone scored 42/42 on berries and 16/48 on axes. The unmodified ranker reproduced 2,424/2,424 frozen project decisions. See [what changed the winning action](CLA_CRAFT_CURRENT_STATE.md#which-parts-affected-the-decision).

The [transfer study](.learning/experiments/transfer-cbaPyT/plan.json) began with the same original checkpoint. It uses eight development episodes in two task orders followed by 128 frozen probes. The controls and [resume procedure](benchmark/PROTOCOL.md#3-measure-task-transfer-and-forgetting) are documented. The [trial ledger](.learning/experiments/transfer-cbaPyT/attempts.jsonl) contains each completed attempt.

The starting checkpoint is **T0**. Each order gets its own copy. **T1** saves the result of playing two episodes of the first task. **T2** saves two more episodes on the other task. Both branches see the same development layouts, 302 and 304. During evaluation, each saved policy plays four berry and four axe cases without writing to its checkpoint. Seeds 402 and 404 mirror a southern layout. Seeds 406 and 408 mirror a northern one. Each of the eight cases appears under 16 conditions. Four seeds here represent only **two layout families**.

In the tables, **full** means the agent can consult its saved examples. **Empty** means we removed the example buffer. Both settings retain the normal retry rule and within-episode recurrent activity. **No replay** uses the same development actions and outcomes with rehearsal disabled during adaptation, then tests with an empty buffer. It starts from the same pretrained T0, which already used rehearsal.

### Learning episodes completed

Both orders began with the same 228-update model. We checked all eight evolving checkpoints by reconstructing them from their private feedback, including one cancelled skill that produced no update.

| Order | Stage | Task just learned | Wins | Accepted updates | Total updates | Original memory records still present | Recurrent weights changed since previous stage |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Berries first | T1 | Berries | 0/2 | 69 | 297 | 47/64 | 319/324 |
| Berries first | T2 | Axes | 0/2 | 80 | 377 | 34/64 | 323/324 |
| Axes first | T1 | Axes | 1/2 | 66 | 294 | 47/64 | 317/324 |
| Axes first | T2 | Berries | 1/2 | 54 | 348 | 37/64 | 319/324 |

The 269 updates included 64 failures. We matched identical encoded memory records and targets, counting duplicates once per copy. The two orders had equal episode budgets but different amounts of feedback. Weight changes establish that the agent updated during actual Survival play. The frozen comparisons measure whether the updates helped.

We replayed all 262 completed development project decisions, applying each observed outcome only **after** scoring its candidates. All 262 selections matched. At the same moments a copy frozen at episode entry would have selected differently 39 times. A copy frozen before either task would have differed 47 times. Removing only direct recall changed 11 choices, clearing recurrent activity changed six, and allowing recent failures changed 90. The alternatives were not executed. Any effects on later states are unknown.

Two misses reached the full berry target but ended without verified log receipt despite a handoff event. In a third miss the player still held 14 berries while the destination lacked one. The code rewards gathering the log, and execution can report dropping it. Neither signal guarantees a successful pickup. [Run-by-run feedback counts](.learning/experiments/transfer-cbaPyT/updates.jsonl)

### Three failures with different remedies

| Trial | What the log shows | What to test |
| --- | --- | --- |
| [029, seed 402](.learning/experiments/transfer-cbaPyT/029-berries-first-T2-weights-402-axes/events.jsonl) | One storage attempt failed to reach the chest at 34.942 s. The player had three axes by 98.626 s. In all 13 subsequent completed project choices storage was eligible but lost the ranking. The player made a fourth axe. Paper saw zero deposited, so the interruption never triggered. | Check the approach to the chest, then test whether the selector stops production and retries delivery when the required tools are on hand. |
| [055, seed 404](.learning/experiments/transfer-cbaPyT/055-berries-first-T1-full-404-axes/events.jsonl) | A tool craft produced no verified output. The retry rule temporarily removed the axe recipe. The bot made a pickaxe despite giving the axe a much higher score. | Distinguish a failed interaction at one position from an invalid recipe. Keep the required tool and offer a different approach. |
| [097, seed 406](.learning/experiments/transfer-cbaPyT/097-berries-first-T2-weights-406-axes/events.jsonl) | The bot reported dropping the log at 36.959 s, resumed at 38.728 s and had all three axes in the chest at 138.989 s. The requester never had a verified log. | Check pickup independently of the drop. A named recipient could acknowledge receipt without giving the learner the scorer's private inventory view. |

The [architecture chapter](cla-craft-model.md#when-the-guard-and-the-model-disagree) compares the actual scores for trials 029 and 055. One better movement skill could help both, but it cannot compel an eligible storage action to win.

## Session history

The completed comparisons above include the earlier partial counts. The [berry](.benchmark/evaluation-gufKqY/results.jsonl) and [tool](.benchmark/evaluation-P0sjs8/results.jsonl) batches stopped after 15 scored attempts. A seed 203 pickaxe run ended at 49.059 seconds. The [fresh batch](.benchmark/evaluation-SNJOFW/results.jsonl) supplied the three scored seed 203 tool trials. The cancelled attempt, setup attempt and berry pilot are excluded.

Transfer trial 031 stopped at 143.757 seconds with one stored axe and a verified receipt. The [first pause ledger](benchmark/results/2026-12-13/transfer-at-pause.csv) preserves the attempt. A fresh world with the same frozen checkpoint passed in 142.991 seconds. Only that retry counts. The observation and skill checks shared the machine during the first batch. Timing near a deadline can depend on load. The resumed study ran alone.

### First complete evaluation layout

Seed 402 reached 16/16 joint successes for berries and 6/16 for axes. Four axe runs ended before the first deposit, four after resumption without a new deposit and two with partial stock after resumption. In trial 029 the last completed project observation recorded four axes in inventory while Paper measured zero in the chest. The learner had enough material to satisfy a three-axe order. The player still had to deliver it.

The 16 axe trials logged 115 failures in 608 actions. Reach checks failed 55 times, pickup failed 35 times and crafting returned no verified output 25 times. Across those categories, 19 failures occurred during storage. In 11 other instances the agent successfully made another axe after recorded stock plus inventory already covered the order.

The 28 frozen CLA-Craft trials on seed 402 reproduced 723/723 completed project choices. Removing direct recall changed 18 winners, clearing recurrent activity changed 25, removing the recent-failure guard changed 146 and removing the preference term changed 481. Offer order decided 39 ties. These are counts on the same recorded decision states. They do not establish an advantage across other layouts.

### Pause after trial 111

The continuation completed 81 additional cases. Trial 112, the axes-first T1 model with its buffer emptied on seed 408, stopped at 71.056 seconds before the first deposit. Its 294-update starting and ending checkpoints matched. All dimensions were saved at 03:19:40 IST. The launcher and clients exited, and ports 25565–25569 had no listeners. The [resume plan](CLA_CRAFT_NEXT_STEPS.md#1-finish-the-paused-study) starts with a fresh second attempt for 112. Nine axe and 16 berry cases remain. No final comparison has been generated for the partial schedule.
