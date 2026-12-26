# Continual Craft experiments

**22 December 2026 · [V5.2 route learning and retention](V52.md).** Trained a shared sequence scorer on 48,000 synthetic histories, tested two groups of eight world seeds, and compared replay strategies. Shared estimates of noise and route changes helped clean switches and stable sites. The two exact validation losses after adaptation involved alternative exploration headings. [Reports](../../benchmark/results/v52) · [Offline commands](../RUNNING.md#v52-offline-experiments)

**18 December 2026 · [Worker restart, action masking and route memory](V51-RELIABILITY.md).** Corrected the live head selection and eliminated 67 forced preference updates from the 460-transition replay. Both retention scores were 3,915/3,951. An experimental cutoff after one failure helped clean reversals but reduced delayed recall under noise. The default stays unchanged.

The [delivery investigation](V51-SURVIVAL.md#delivery-repair-protocol) traces the missed axe receipt to a physical handoff problem. It covers the one-tick wait before throwing, the landing delay, the stationary pickup check and the subsequent close-range adjustment. It keeps full-order and direct-delivery results separate.

The [V5.1 log](V51.md) covers recurrent training, compatibility, the Plancraft stopping regression, calibration and goal-specific route reversals. The experiment used local data and no server. The subsequent [paired spectator study](V51-SURVIVAL.md) compares frozen V5 and V5.1 in a separate local Paper world.

The [Python V5 log](V5.md) covers the six-step model migration, training, memory checks, four sizes and eight Survival runs. V5 and V3 tied on the full workshop and directional tests. The original default stays in place.

The follow-up to local snapshot `97a684c` is in [GENERALIST.md](GENERALIST.md). It records the Plancraft importer, larger policy, matched smaller control, controller ablations, self-directed projects and route-memory study.

This is the working record for the `experiments` branch. Times are UTC. Entries follow the investigation in order so that tentative explanations, failed attempts and changes of plan remain visible.


[Workshop](#frozen-workshop-comparisons) · [Learning after specialization](#learning-a-new-route-after-specialization) · [Direction bias](#when-the-learned-compass-gets-in-the-way) · [Autonomous play](#self-selected-projects-in-survival) · [Paper results](#paper-results) · [Commands](#running-the-experiments) · [Log](#experiment-log)

## Results

**Keep T0 as the default.** On simulated transfer orders, the recipe candidate finished 156/160 and General finished 88/160. On Paper both finished 2/6 interrupted orders. In Survival, a correct plan can still lose an order at the table or during a handoff. The original 111/136 transfer study remains paused. These are separate experiments on branch `experiments`, based on `428f96c`.

### What changed

- **Recipe reasoning.** The old encoder gave a boat, a slab and a chest the same representation in a barrel-order example. A larger ranker would still receive identical inputs. [V3](../../src/online-learner.ts) reuses eight empty coordinates in the 274-component vector. The model still has **1,704 parameters** and **64 memory slots**.
- **Skill menu.** [Nine products](../../src/recipes.ts) cover slabs, fences, ladders, composters, fence gates, barrels, doors, trapdoors and boats. The graph counts shared ingredients, batch sizes and missing stations. The simulator uses one wood species per case. Live crafting depends on recipes Mineflayer actually offers. Mixed inventories are approximated by a single species in planning.
- **Three kinds of memory.** The recurrent state carries recent action history. Checkpoints retain examples for retrieval and rehearsal, with separate random streams in v3 so replay does not shift memory admission. A [landmark cache](../../src/table-memory.ts) keeps one recent table location, rechecks it on arrival and forgets stale, missing or unreachable sites. The coordinate stays outside the learned examples.
- **Physical skills.** A [pickup](../../src/pickup.ts) can follow a moving item in 3D. A [handoff guard](../../src/handoff.ts) excludes a recently tossed stack from the sender’s next pickup choices. The [grid skill](../../src/crafting-grid.ts) groups ingredients and checks the displayed batch before taking it. A toss, window opening or disappearing item alone earns no success.
- **Autonomous projects.** An optional [controller](../../src/projects.ts) proposes a batch based on observed wood and supplies. The model ranks allowed skills. A single eligible action is logged as forced. Meals and shore recovery take priority. The controller supplies the goals and budgets.

### Frozen workshop comparisons

Each training arm saw 192 demonstration episodes (3,106 transitions) in two blocks. One taught fences and ladders, the other slabs and composters. Both orders were crossed with rehearsal and recipe inputs on or off. Validation on 64 acacia cases selected the recipe arm by wins, then capped actions, then stable order. Transfer held out five **order types**. Those recipes could appear as distractors in training. The evaluator used full delivery rules and the same available skills within each case. Misses cost the 80-action limit on transfer.

| General start, retrieval enabled | Familiar /128 | Transfer /160 | Transfer cost | Unrelated building crafts on transfer | Prior primary /648 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original General | 61 | 88 | 8,621 | 1,286 | 648 |
| Same training order, original inputs, rehearsal off | 67 | 110 | 7,668 | 2,144 | 546 |
| Selected recipe model, rehearsal off | **128** | **156** | **4,585** | **295** | **648** |
| Scripted demonstration policy, no learned retrieval | 128 | 160 | 3,759 | 0 | — |

The selected model gained 69 transfer cases and lost one versus General. All four misses were barrels. It kept 64/64 first-block wins after the second block. With the same order and original inputs, wins fell from 64 to 4. Turning direct retrieval off for the selected model left success counts and costs unchanged on these suites. This study gives no evidence that episodic retrieval improved the selected model’s building scores. All 972 prior feasible checks passed under full rules for both General and the selected model. They scored zero successes on 40 deliberately impossible cases.

With a fresh initialization, validation chose rehearsal **on**. That model reached 127/128 familiar and 158/160 transfer. These starts used the same test layouts. Rehearsal settings describe offline training. Adaptive free play resumes the learner’s normal rehearsal path.

**Separate controller test.** On 216 fresh cases, reserving materials raised the candidate from 212 to 216 successes. Unrelated crafts fell from 389 to 16 and capped actions from 6,801 to 5,733. General rose from 83 to 157 successes, gaining 76 and losing two. The original four barrel failures also recovered, but they motivated the change and are regression checks. This rule can prevent spending necessary ingredients without teaching the model a new preference.

[Validation and model hashes](../../benchmark/results/experiments/validation.csv) · [All arms](../../benchmark/results/experiments/scores.csv) · [Retention](../../benchmark/results/experiments/retention.csv) · [Controller comparison](../../benchmark/results/experiments/reservation.csv) · [Split hashes](../../benchmark/results/experiments/models.json)

**How much came from the new inputs?** With direct recall disabled and the trained weights unchanged, [zeroing the eight recipe inputs](../../benchmark/results/experiments/inputs.csv) cut the candidate’s follow-up wins from 212 to 89 without protection and from 216 to 195 with protection. This diagnostic changes the inputs after training. The model trained entirely without those features is a separate control in the table above.

### Learning a new route after specialization

[The junction experiment](../../training/junctions.ts) gives each goal one correct direction. Only the chosen action produces feedback. Each of six route assignments is paired with six goal orders. For each stage the model gets 32 attempts, followed by frozen probes in all three menu rotations. All rotations must pass. A correct answer immediately after a block counts toward acquisition. Correct earlier-goal checks can include recovery after an initial miss. They are not a conditional retention rate.

| Start, rehearsal and retrieval enabled | Memory admission | Acquired /108 | Earlier goals correct /108 | Older workshop /648 |
| --- | --- | ---: | ---: | ---: |
| Untrained | Reservoir | 108 | 108 | 329 |
| General | Reservoir | 72 | 61 | 648 |
| General | Recent eight | 72 | 59 | 648 |
| Recipe candidate | Reservoir | 71 | 66 | 648 |
| Recipe candidate | Recent eight | 72 | 67 | 648 |

**Specialization has a cost here.** Both trained starts struggled with new route associations. In the original reservoir, every copy of each trained start reused its saved random state. No new junction vector remained in those copies after 96 updates. With `--recent-memory`, all eight front slots held junction vectors in every trained copy. The queue changes admission, training feedback and which actions the learner tries. Toggling retrieval on the same final candidate snapshots did not change acquisition totals. The small difference between queue and reservoir does not establish a general improvement.

[All 24 comparisons](../../benchmark/results/experiments/junctions.csv) include rehearsal off, the training totals and separate lost and recovered counts. The `recall` column applies to junction probes. Training used recall. Each workshop case was checked once with full order rules and retrieval enabled, distributed evenly across 36 copies. Workshop scores repeated on the two readout rows represent the same runs. This is a synthetic choice task with no terrain or movement.

### When the learned compass gets in the way

The ordinary candidate acquired 24/36 berry, 23/36 pickaxe and 24/36 log associations with rehearsal and retrieval. Grouping the same tests by the correct direction exposed the issue. It learned **0/36 north**, 36/36 east and 35/36 south. On one north-correct berry task it chose east 11 times and south 21 times. There was no positive north experience to remember.

[Neutral compass initialization](../../src/online-learner.ts#L468) equalizes the four direct directional coefficients and their four active condition groups, separately for the preference vector and each outcome head. It does the same for optimizer statistics. The conversion preserves the mean initial exploration score, other action scores, examples, recurrent gates and recipe inputs. It creates a private copy. A matching episode or later feedback can still distinguish directions.

| Recipe candidate with rehearsal | Acquired /108 | Earlier correct /108 | Protected transfer /160 | Protected follow-up /216 |
| --- | ---: | ---: | ---: | ---: |
| Ordinary compass | 71 | 66 | 160 | 216 |
| Equal starting compass weights | 108 | 98 | 155 | 213 |

The route scores come from [self-directed choices](../../benchmark/results/experiments/neutral-junctions.csv). The [building comparison](../../benchmark/results/experiments/neutral-building.csv) uses the converted file before any junction learning. The ordinary reservoir was used for the route comparison. Adding the recent queue to the equalized candidate raised earlier correct answers to 100/108. **Keep the original candidate for building.** The compass experiment was designed after identifying the missed direction. It needs fresh route tasks, including a reversed association and unfamiliar terrain, before any general recommendation.

Append `--neutral-start` to `experiment:junctions` below to create the converted copies. To reproduce the building tradeoff, run `experiment:reservation` with the new `candidate.json` as `--from` and the unmodified recipe model as `--control`. The last two columns of this table use material protection. The ordinary and converted models both have 1,704 parameters.

### Self-selected projects in Survival

Two independent 130-second worlds used seed 42896 and the same v3 candidate. Neither client accepted tasks from chat. The [activity audit](../../benchmark/free-audit.ts) replays selection and updates, checks the proposed goal, and requires both an inventory decrease and a matching increase in the bot’s chest for a deposit. Unlike the field score, this uses the chest-window observation. The normal-world sessions kept the default Mineflayer crafting method and ordinary memory admission.

| Session | Completed / proposed | Deposits | Successful / completed skills | Forced choices | Weight updates |
| --- | ---: | ---: | ---: | ---: | ---: |
| Frozen | 5/6 | 12 | 50/52 | 18 | 0 |
| Adaptive | 3/6 | 10 | 41/50 | 17 | 50 |

Both sessions completed ladders, spruce slabs and a spruce boat. Frozen also completed a spruce fence gate and a composter. Adaptive exhausted its crafting retries on two separate gate attempts. Its two blocked decisions produced no skill outcome or update. The working copy changed 1,197 parameter values and kept all 64 original memory examples. The two clients started nine blocks apart on the X axis. [Session evidence](../../benchmark/results/experiments/projects.json) covers one run per setting and cannot establish whether online updates help or hurt.

### Paper results

Each cell below is **one frozen trial** with a 150-second budget, verified navigation, full order rules, table memory, tracked pickups and reserved materials. The table moves after the first deposit. Success requires three stored items, one oak log in the requester’s inventory and a resumed project. Times are shown for successes. Each failed cell gives the last stock and receipt counts. The original cancelled guard run was excluded.

| Product and additional options | General | Recipe candidate |
| --- | --- | --- |
| Ladder, seed 202, base options | Deadline, 0 stored, 0 received | **32.845 s** |
| Barrel, seed 201, base options | Deadline, 3 stored, 0 received | Deadline, 3 stored, 0 received |
| Barrel with `--protect-handoff` | Stopped, 2 stored, 1 received | Stopped, 1 stored, 1 received |
| Guard plus `--verify-grid` | **113.771 s** | **88.111 s** |
| Guard and grid plus `--grid-wait-ms 150` | Deadline, 0 stored, 0 received | Deadline, 0 stored, 0 received |
| Guard and grid plus `--confirm-cells`, no opening delay | **86.900 s** | Deadline, 3 stored, 0 received |

**No overall live winner.** Each model finished two of six trials. These are sequential debugging runs on two layouts. Some overlapped offline computation. A fixed delay after opening the table was associated with 15 first-cell failures in each trial. Keep it off. Checking temporarily empty cells instead allowed 16 delayed placements across the final pair. The guard excluded outgoing stacks from deliberate pickups but could not guarantee receipt.

**What actually drove the choices?** The [field audit](../../benchmark/field-audit.ts) reproduced 320 completed project decisions. In 53, only one action was eligible. An eligible action had a nonzero memory bonus or penalty on 115 decisions, yet removing retrieval changed zero winners. Removing material protection changed 41 General choices and two candidate choices. Zeroing the recipe inputs changed five candidate winners with retrieval off. All replays followed the actual recorded history. They cannot predict completion on a different path.

**What failed physically?** Across [12 trials](../../benchmark/results/experiments/trials.csv) there were 17 confirmed returns to remembered tables. All 90 tracked pickup operations in the fixtures recorded an inventory gain. The open-world sessions still had pickup misses. Among [271 delayed server checks](../../benchmark/results/experiments/samples.csv), 39 disagreed on an output or ingredient count. Three apparent craft failures in the last candidate trial had a later output gain and matching ingredient consumption without a recorded intervening item operation. Those rows are marked `lateGain`. They remain failures in the original action log.

### Next checks

1. Recheck the bot’s own inventory after a table closes before learning from an uncertain cursor result. Compare single and mixed ingredients in a new fixture. Never use the scorer’s privileged counts as feedback.
2. Track where a reserved toss lands relative to both players. Require an actual receipt before claiming success. Retry only after reconciling the outgoing stack to avoid duplicate delivery.
3. Test the compass change on new, counterbalanced route layouts alongside a known-route control. Measure how quickly the model adapts when paths reverse. Keep the failed direction and all building losses in the regression set.

## Running the experiments

Use the project root and the [local setup instructions](../RUNNING.md#local-paper-setup). Node 26.11.1 and the locked dependencies were used here. The first group of commands requires no server. Each training command creates a new private folder under `.learning/experiments/` and prints its path. `--fresh` runs from a new initialization. Reproducing the General-start numbers requires the matching v2 file from [the manifest](../../benchmark/results/experiments/models.json).

```sh
npm run test:offline
npm run experiment:building -- --fresh
npm run experiment:building -- --from .learning/general-model.json
```

Set `CANDIDATE` to the printed folder’s `candidate.json`. The example below uses the General-start candidate already on this machine. Supply `--control` only if you have that checkpoint. The historical `test:attribution` command also requires the private General and delivery-revision files. The reservation run writes `summary.csv` and, for v3, `inputs.csv` under `.benchmark/`.

```sh
CANDIDATE=.learning/experiments/building-LrWBlz/candidate.json
npm run experiment:reservation -- --from "$CANDIDATE" --control .learning/general-model.json
npm run experiment:junctions -- --from "$CANDIDATE" --control .learning/general-model.json
npm run test:attribution
```

### Paper pilots

The next commands start new local worlds. These require Java and the prepared Paper runtime with the EULA accepted. Each field trial uses a new world and one private frozen checkpoint. `wooden_tools` selects the base layout. `--product` changes its order. Use seed 202 and `ladder` for the initial ladder comparison. For the barrel comparison, start with the command below and append the switches in the results table. Run both checkpoints with identical options by replacing `"$CANDIDATE"` with `.learning/general-model.json` for General.

```sh
npm run benchmark -- --split evaluation --task wooden_tools --seed 201 \
  --scenario table_moved --policy online --online-checkpoint "$CANDIDATE" \
  --product barrel --verified-delivery --remember-tables --track-drops \
  --reserve-materials --record-training --port 25574
```

Pass one or more printed directory names to `npm run benchmark:audit-field -- evaluation-XXXXXX`. The audit checks scored stock and receipt against recorded server samples, replays project decisions and writes `trials.csv` and `samples.csv`. Sample `inputs` show client-after/server-later counts. `intervening` counts other recorded crafting or pickup observations between the two timestamps. A late sample can reflect an intervening action. Source traces and checkpoints stay local.

### Autonomous projects

```sh
npm run observe -- --projects --online-checkpoint "$CANDIDATE" --seed 42896 --duration 130 --frozen
npm run observe -- --projects --online-checkpoint "$CANDIDATE" --seed 42896 --duration 130
```

These run sequentially on `127.0.0.1:25568`. The time limit starts when the agent joins. A timed session also stops if startup exceeds three minutes. Omit `--projects` for neutral observation. Omit `--frozen` to update only that session’s working copy. Add `--recent-memory` to an adaptive run to use the eight-slot queue. This option is stored in session settings and must be passed again in a new run. Use `npm run observe:audit -- session-XXXXXX` with a finished session name. The audit checks the action scores against the logged observations, validates deposit claims and reconstructs the final model. It needs at least one completed skill. Session worlds and raw recordings remain under `.learning/open-world/`.

The historical attribution study used code at `428f96c`. Its archived source hashes describe that snapshot. The current branch reran the simulation table independently without changing the archive.

## Experiment log

### 2026-12-15T23:09:32Z · Starting point

The branch starts clean at `428f96c`. The request is to research and add useful capabilities, keep this record current, leave changes uncommitted and avoid publishing. The starting learner has 1,704 parameters. Any capacity increase needs a measured reason. I will first check the project evidence and related work, then record the proposed comparisons before implementing and testing them. The original checkpoints and raw study directories remain separate from new runs.

### 2026-12-15T23:10:49Z · Failure audit and literature

Baseline `npm run test:offline` passed 55/55 on Node 26.11.1. I counted the 123 [failed actions](../../benchmark/results/2026-12-15/attribution/failures.csv) by reason. Of 44 failed pickups, 32 were oak logs and 12 berries. In 28 of these 44 rows the very next action was a successful `pickup_*` (18 after digging, 10 after harvesting). This is a lead, since those traces do not identify the same drop. Of the remaining failures, 40 involved reach, 35 missing outputs and four navigation. In [free play](../../benchmark/results/2026-12-13/free-play.csv) there were four placements of crafting tables and 16 failed pickup actions. The [worksite notes](../NEXT_STEPS.md#follow-up-on-the-moved-table) describe a known replacement table disappearing from the ten-block scan.

| Research | Implication for these experiments |
| --- | --- |
| [Park, Cho and Ahn, MrSteve](https://arxiv.org/abs/2411.06736) | Their Minecraft agent recalls what it saw, where and when. Track verified landmarks separately from the 64 coordinate-free examples. Treat a recalled position as a hypothesis to recheck. |
| [Yuan et al., Plan4MC](https://arxiv.org/abs/2303.16563) | Skill dependencies support longer tasks. Test explicit prerequisites over skills that our client can actually execute. The graph can be small and local here. |
| [Wang et al., DEPS, NeurIPS 2023](https://proceedings.neurips.cc/paper_files/paper/2023/hash/6b8dfb8c0c12e6fafc6c256cb08a5ca7-Abstract-Conference.html) | Reconsider subgoals after feedback and account for feasibility. Separate the decision to go back to a station from the actual outcome of navigating there. |
| [Rolnick et al., CLEAR, NeurIPS 2019](https://proceedings.neurips.cc/paper/2019/hash/fa7cdfad1a5aaf8370ebeda47a1ff1c3-Abstract.html) | Rehearsing previous examples is one way to test retention. This code uses a single random stream for both replay draws and reservoir replacement. Switching rehearsal off can change which examples the agent saves. Compare both on identical inputs and control memory admission independently. |

These are design precedents. Their models, datasets and results do not transfer directly to this project.

### 2026-12-15T23:12:31Z · Representational check and decision

The [CLA-1 report](https://constructoragi.com/cla-1) motivates studying learning from continuing feedback. [Schaul et al.](https://proceedings.mlr.press/v37/schaul15.html) motivate making the goal part of a generalizing representation. Here the implementation question is narrower. Can a choice reflect its relation to the current goal even when it does not produce the final item?

I used a synthetic barrel order with nine oak planks, a visible table and equally distant chest, slab and boat recipes. The three General scores were each −2.426628265919016. These actions all encode as `craft_other` and none produces a barrel. Even a larger downstream scorer cannot distinguish identical vectors. The six inventory/reach groups each reserve four zeroed direction positions. All 24 positions had zero coefficients, optimizer moments and stored inputs in General. I will reuse part of that space for goal-relative recipe features. The network and 64-slot limit stay the same. Checkpoints with new feature semantics will have an explicit version.

### Comparison plan before implementation

1. **Planning and skill transfer.** Add useful wood products with different batch sizes and prerequisites. Offer exactly the same legal actions to every comparison. Measure unmodified weights, further training with the old representation, and training with recipe relationships. Keep a hand-written demonstrator separate. Include unseen recipes, unseen woods, changing stock, relocation, missing storage, finite failures, persistent failures and failed handoffs. Record successes, steps, surplus and regressions on prior orders. Select on validation only.
2. **Continual learning.** Repeat the same demonstration stream with and without rehearsal using separate sampling streams. Freeze each result, toggle retrieval, and check whether tasks learned earlier survive the next block. Verify reloads and unchanged original model hashes. Report any losses.
3. **Embodied memory and pickup.** Offer an opt-in, bounded return to a remembered table. Test visible, out-of-range, moved, gone, blocked and wrong-dimension sites. Follow the current location of the matching dropped entity, with a time bound and inventory verification. Compare a moving or elevated item with a static location and a disappearance with no pickup. Keep controller evidence separate from model results.
4. **Integration.** Provide runnable, opt-in commands and decision logs. Run the offline suite and type checks. Use temporary, isolated Survival fixtures for physical checks if available. Keep the paused study and ordinary co-play world untouched. Preserve existing defaults and never fit evaluation outcomes.

### 2026-12-15T23:14:56Z · Recipe graph and checkpoint format

[The recipe graph](../../src/recipes.ts) now expands missing materials in whole recipe batches. It counts shared planks once, includes a needed table and handles storage setup before the requested stock. The opt-in simulator adds slabs, fences, ladders, composters, fence gates, barrels, doors, trapdoors and boats. The skill list stays unchanged in existing cases. I checked recipe inputs against local 1.21.11 data and will enforce this in tests.

The [learner](../../src/online-learner.ts) now accepts `minecraft-online-v3`. Conversion copies a valid v2 checkpoint, refuses collisions and preserves the original vectors. Eight derived inputs occupy positions 138–141 and 157–160. The v3 control leaves those positions empty. V3 saves an independent rehearsal RNG and the original reservoir RNG. V2 still uses its original single stream. The [parameter ledger](../../benchmark/session-evidence.ts) labels the enabled features. Strict TypeScript and the original 55 offline tests passed. No new training scores yet.

### 2026-12-15T23:15:22Z · Training split locked

For the first study, train on ladders and fences in one block and slabs and composters in another. Run both orders. Each arm starts with the same General weights, examples and full rules. Use a single fixed pass per block in each order. Compare the original representation with eight recipe inputs, crossing rehearsal on/off. Include an untouched General control and a graph-based demonstration policy. Separate validation uses acacia. Select the primary recipe candidate by validation completions, then lowest sum of steps with failures charged the case limit and finally fixed configuration order. Only then score the held-out suite, including barrels, gates, doors, trapdoors and boats never assigned as training goals. Those recipes can be offered as distractors. Run frozen tests with recall on and off, evaluate earlier tasks, and inspect negative controls separately. Do not tune on those final results.

### 2026-12-15T23:16:58Z · Offline protocol implemented

The [case generator](../../training/building.ts) and [runner](../../training/building-experiment.ts) provide `npm run experiment:building -- --from .learning/general-model.json` and `--fresh` for a clone with no archived weights. The independent one-batch demonstrator completed all generated positive examples in a feasibility check. The two training blocks contain 96 orders each, with 1,476 and 1,630 executed transitions. The test includes 64 stick-branch, 64 slab-branch and 160 transfer cases, plus 40 negative controls. Each saved model is read back and its static reservoir entries and outcomes compared across rehearsal conditions. A first type check caught missing types on summary accumulators. I added them before starting the study.

### 2026-12-15T23:17:25Z · Candidate fixed on validation

General initialized run `building-sHyBZP` chose `sticks-recipes-noReplay`. The selected model completed 64/64 validation orders in 1,059 steps. Two other recipe models also reached 64/64, taking 1,076 and 1,117 steps. The selected file is `.learning/experiments/building-sHyBZP/candidate.json`, SHA-256 `99c7c300a0e662f254254905f88f04b42a799dccffbd3315b2dd617cf5eb52cd`. Training used no rehearsal in this arm. Direct recall remains enabled when evaluating it unless explicitly disabled. An independent run `building-ez6sgl` starts with new weights to check the public, archive-free path.

### 2026-12-15T23:19:14Z · Model checks and field design

The graph tests compare all 81 product and wood combinations against installed 1.21.11 recipe shapes. All five new test groups pass, including shared-material accounting, a single demonstration that breaks the slab tie, v2 isolation, memory admission, a save/reload boundary and false-receipt checks. The fresh run selects the sticks-first recipe model with rehearsal. Both full study processes are still evaluating.

For pickups, [Mineflayer’s event API](https://github.com/PrismarineJS/mineflayer/blob/master/docs/api.md#playercollect-collector-collected) offers a collector and an entity. The [pathfinder goal API](https://github.com/PrismarineJS/mineflayer-pathfinder/blob/master/readme.md#goalfollowentity-range) illustrates following a moving target. Use the existing movement engine to replan toward a matching item, and verify success by the player’s own inventory. An entity disappearing by itself is insufficient evidence. For table recall, limit the search to a recent position observed in the current dimension, check the block at arrival, and drop a failed address before falling back to placing a table.

### 2026-12-15T23:19:43Z · First frozen results and observed failure

The General-start run finished 23,688 main evaluation rows, including the demonstrator. In the 160 held-out product simulations General completed 88, the same-order retrained control using the old features completed 110, and the selected recipe model completed 156. It gained 69 over General and lost one. The graph demonstrator achieved 160 in 3,759 steps. The selected model reached 4,585 steps with a charge of 80 per miss. It completed all 128 new-layout orders on familiar products and all 972 earlier regression orders. None of the 40 impossible cases passed. The other recipe model that got 159/160 was not selected on validation.

All four selected-model misses were barrels. Replaying 35502, 35511, 35513 and 35571 showed 12, 10, 10 and 9 unnecessary composters still in inventory. They consumed slabs needed for barrels. The existing `wrongTools` counter only covers wooden tools. I will add a separate count for unrelated building recipes and a separately measured material reservation control. Those four seeds are now diagnostic cases, so a new evaluation will be needed to assess changes. Simulation timings exclude movement and actual crafting windows.

### 2026-12-15T23:20:28Z · Follow-up comparison locked

The fresh-start selection was `sticks-recipes-replay`. It completed 158/160 transfer orders and 127/128 familiar building orders. The starting weights completed 20/160 and 47/128 respectively under the same full rules. These are additional simulations on the same layouts.

The new [material reservation option](../../src/recipes.ts) can veto an unnecessary recipe if it would consume stock needed by another recipe in the current plan. It still allows unrelated use of surplus stock. I added an independent metric for completed building crafts whose product is neither requested nor an intermediate. I will score the four known failures as regressions. For separate evidence I will cross all nine products with three wood types (mangrove, dark oak and spruce), two order quantities and four conditions (supplied slabs, no storage, partial stock removal, moved table with two missing outputs). This gives 216 fresh seeds, with the same frozen weights and menus for both options. The follow-up uses no new training. The original selection, controls and scores remain available.

### 2026-12-15T23:21:16Z · Reservation results

Run `.benchmark/reservation-KlsQFM` kept both source files unchanged. With the selected weights on 216 fresh cases the option improved completions from 212 to 216 and reduced unrelated building crafts from 389 to 16. Total capped steps fell from 6,801 to 5,733. On prior transfer cases the four barrel misses recovered, with 295 unrelated crafts falling to three. For General, the same rule raised fresh completions from 83 to 157 with 76 gains and two losses. Both models scored zero on the 40 negative controls with either setting. This effect belongs to the controller. A dedicated run command and the rechecked inventory remain necessary for live use.

### 2026-12-15T23:24:25Z · Opt-in field experiments wired

[Drop tracking](../../src/pickup.ts) now follows a stable entity ID and checks personal inventory. It ignores pre-existing entities during new harvests, tries a closer approach after a miss and allows a brief wait for inventory packets after disappearance. [Table memory](../../src/table-memory.ts) retains one location for up to 120 seconds and 26 blocks. A return attempt has an eight-second budget. A missing or blocked site needs a new sighting. Full rules check for ingredients before travelling.

[The field runner](../../benchmark/run.ts) now accepts `--product`, `--track-drops`, `--remember-tables`, `--reserve-materials`, `--trace-skills` and frozen `--verified-delivery`. It logs eligibility, scores, recall, crafting-window events, recipe inputs, arrival positions and drop observations. Independent server inventory samples are taken later, serialized after checking the score. They are never sent to the agent. These reads can add latency and cannot prove the order of individual server ticks. All 60 tests passed before starting field-specific checks.

### 2026-12-15T23:24:33Z · Pilot schedule

Start with three ladders on layout 202, a moved table and a one-log interruption. Compare the selected candidate and General with the same menu, navigation, full rules, table memory, drop tracking and reservation. Reverse order for the barrel pilot on 201. Each uses a new loopback-only Paper world, one frozen checkpoint copy, an independent requester, and a 150-second cap. These are smoke tests on previously used layouts, not a reliability estimate. Keep infrastructure failures in the log separately. No ordinary server or transfer-study resume is involved.

### 2026-12-15T23:45:53Z · First Paper result and field tests

The temporary runner started at about 23:44 UTC after the network approval. In `evaluation-s8olu2` the new candidate completed three ladders and the handoff in 32.845 s with zero failed actions. Paper saw stock 3 and receipt 1. Both tracked log gains matched the next server sample. The actual crafting table window opened and closed for the ladder recipe. The original table was invalidated and the replacement observed, but all three ladders were already made. This is not a successful return-to-table probe.

Nine field tests cover address expiry, dimensions, blocked and replaced tables, stock priority, material reservation, different floors, moving entities, other collectors, listener cleanup, cancellation, case feasibility and invalid commands. The first test-only TypeScript pass found that an event emitter's Boolean return leaked from a mock. The callback now returns void. No live implementation changed during this pilot.

### 2026-12-15T23:47:04Z · Independent field audit

[The audit command](../../benchmark/field-audit.ts) now verifies the trial ledger, applied controls, checkpoint hashes, in-budget chest and receipt counts, shutdown, recorded menus, eligibility and exact pre-action scores. It also pairs the client observations with delayed server samples. First pilot replay reproduced all nine project selections. Four had a single eligible action. All six item samples agreed on the observed counts. The General ladder control is still playing and has spent materials on slabs, composters and boats.

### 2026-12-15T23:47:38Z · Open-world follow-up

[Voyager’s automatic curriculum](https://voyager.minedojo.org/) suggests a useful comparison with the earlier free-play session. The old neutral `free_play` token contains no project. I will add an optional local controller that proposes a single batch from recipes supported by observed resources. Its priorities are visible resources, low material cost and trying different products. The learner will rank actions using the resulting objective. The controller must label the origin of the goal, log fallback and effort limits, verify an actual deposit, and respect meals and swimming. This is a hand-written goal selector. It does not establish neural goal invention. Keep neutral mode as the default and add a frozen comparison option.

### 2026-12-15T23:48:32Z · Ladder control

General in `evaluation-4aDbes` hit the ordinary 150 s deadline with no stored ladders or receipt. All 40 completed actions succeeded separately. They included 12 log gains, 12 plank batches, five slab batches, four boats and four composters. The audit reconstructed 40/40 ranking decisions with one forced choice. All 38 sampled item operations matched their delayed Paper counts. A high action success rate can conceal failure of the whole order. The new model and General used the same expanded menu and rules. This one pair is insufficient to estimate a success probability.

### 2026-12-15T23:49:34Z · Open-world controls implemented

The optional [project manager](../../src/projects.ts) estimates the raw wood required for each batch, including a table and chest when needed. It proposes a batch based on carried resources and visible sources. Each project is bounded to 36 observed actions and six failures. The controller cools down a blocked product for 12 decisions, skips completed products, and pauses project work during low hunger or nearby hostiles. Completion requires a successful deposit, a matching inventory decrease and a known target stock. A chest that starts full receives no credit.

The [launcher](../../benchmark/open-world.ts) now saves a private initial model and settings. `--seed`, `--duration`, `--projects`, `--frozen` and `--online-checkpoint` are explicit options. The [free-play client](../../src/free-play.ts) records the offered skills, retained menu, score components, forced decisions and project transitions. With `--frozen` the model still carries context but skips durable updates. The existing neutral mode remains the default.

### 2026-12-15T23:50:06Z · A remembered table and a failed craft

In the General barrel pilot (`evaluation-nlEGKk`) the second table at (−5, 80, 2) was recorded at 36.630 s. At 97.997 s the new return skill reached and confirmed that location. Its last sighting was about 19.47 s earlier. A subsequent barrel craft opened and closed the window but returned no output. At 101.272 s the client still held eight planks and ten slabs, then at 102.302 s Paper reported the same counts and zero barrels. A retry from a different standing position at 103.910 s produced one barrel and consumed six planks and two slabs. This separates a valid table return from a failed craft. The delayed sample cannot establish why the first transaction did not take effect.

### 2026-12-15T23:51:11Z · Full chest, missed receipt

The General barrel control finished its third deposit before 150 s but the requester’s count remained zero. The run is a scored deadline. After the toss event at 45.045 s the project selected `pickup_17` and collected an oak log beside the requester at 49.317 s. Its ID was not captured at toss time, so identity with the handoff is inferred. The audit reproduced 33 project decisions and two successful table returns, plus 21 matching item samples. I will separately track outgoing items and keep them out of the sender’s pickup menu without treating a toss as receipt.

### 2026-12-15T23:54:16Z · Paired baseline complete

The candidate also timed out with three barrels and zero receipt (`evaluation-kXpzHt`). A toss at 43.522 s was followed by self-collection of oak log entity 18 near (−11.63, 80, 0.98) at 47.613 s. A delayed Paper sample at 87.938 s still counted nine planks and two slabs after the bot saw an empty inventory at 86.803 s. A retry produced a barrel at 89.399 s. That is the only disagreement among 85 matched operations across the four trials. The [audit](../../benchmark/field-audit.ts) reproduced all 106 completed project decisions, including 18 with one eligible action. All four servers stopped and port 25574 was free. Next I will add one independent switch for outgoing stacks, keep the two seed 201 checkpoints and scoring fixed, and examine actual collection events.

### 2026-12-16T01:02:29Z · Outgoing item guard and matched repeat

Added [handoff tracking](../../src/handoff.ts) behind `--protect-handoff`. It snapshots nearby identities before a toss, associates one new stack of the same item near both players within two seconds, and excludes that entity from the sender’s pickup menu. It logs which actor collects it, or that it vanished. Association is a proximity heuristic. The server’s independent receipt still decides delivery. Cancellation, id reuse, expiry, bystanders and listener cleanup passed in the 11 field tests and strict TypeScript checking passed. The repeat began on loopback port 25574 with General first and the candidate second. I left throw angle, scoring, seed and all other features unchanged.

### 2026-12-16T01:03:38Z · Paused by request

I cancelled the first guarded barrel repeat (`evaluation-VFnAEr`) 25.228 s into play, before the handoff. Its checkpoint hash was unchanged. The second guarded trial did not launch. Neither belongs in a success rate. Paper shut down, the launcher exited, and no listener remained on the local Minecraft ports checked (25565–25575). The branch is still `experiments` at `428f96c`. All work remains local, unstaged and uncommitted.

**Resume here.** The selected candidate is `.learning/experiments/building-sHyBZP/candidate.json`. The four completed, unguarded Paper results are in `.benchmark/field-audit-5lFlaB`. General and the candidate both missed the barrel receipt. Only the candidate completed the ladder order in this single pair. The new guard has unit coverage only. Repeat both barrel trials with `--protect-handoff` and audit server receipts before drawing conclusions. Recheck delayed inventory updates during failed crafts.

Before any open-world run, fix the new `--duration` conversion in `benchmark/open-world.ts`. The CLI accepts seconds and currently passes that value directly to a millisecond timer. Project selection and frozen/adaptive replay still need tests. Rerun the full offline suite, the original attribution comparison and both building studies with the final extra-craft metric before finalizing the evidence tables. No server or study should restart until work resumes.

### 2026-12-16T19:27:08Z · Resumed from the local branch

Confirmed `428f96c`, no active Minecraft listeners, and matching original, General, revised and selected model hashes. The cancelled `evaluation-VFnAEr` stays excluded. I will rerun both training starts and the archived selector simulations, then verify the guarded barrel pair under the same frozen settings. The open-world check will use separate session copies and a corrected timer.

### 2026-12-16T19:28:07Z · Timer corrected and failed transaction classified

The observation launcher now converts seconds to milliseconds after the first join, limits startup to three minutes for timed sessions and resolves model paths from the repository. I traced the empty candidate inventory at 86.803 s to an early Mineflayer `missing ingredient` exception, distinct from the two ordinary no-output timeouts. Paper counted the inputs intact at the delayed check. A failed, temporary client view cannot establish that materials were spent. New live checks are running sequentially on port 25574. The offline reproducibility runs use a separate process on the same host, so elapsed-time comparisons with the first pilots are descriptive.

### 2026-12-16T19:29:17Z · Free-play test coverage and first observed recipient

Five new [project tests](../../tests/projects.test.ts) and strict TypeScript checking passed. The tests cover setup and a real simulated deposit, pre-existing stock, cancellation, unrelated actions, respawn, action and failure budgets, replay from both learning modes, and rejection of altered scores and stock. I corrected a one-turn cooldown error so 12 subsequent selections skip a blocked product. In `evaluation-Kl5mkU` the sender reserved entity 17 at 43.973 s. The recipient collected that exact stack at 48.415 s and Paper independently counted the receipt. Completion still requires the final stock.

### 2026-12-16T19:30:04Z · Another failure despite a verified handoff

General stopped with two barrels and one receipt in `evaluation-Kl5mkU`. Its last three crafts returned no output from three positions. All three delayed Paper samples still reported six planks, eight slabs and zero barrels in inventory. The handoff observation supports tracking outgoing items. It does not establish a completion improvement.

In the pinned Mineflayer implementation (local package file `mineflayer/lib/plugins/craft.js`), click order follows the recipe rows, which can swap held ingredient types mid-row, and the helper writes its expected result to the local slot before putting it away. I cannot determine the failure cause from this trace. I will separately test `--verify-grid` on the same two checkpoints. Group clicks by ingredient on a fresh 3×3 grid, check the displayed output, collect one batch only and keep the existing inventory verification. No change to model weights, retry limits, scorer or fixture.

### 2026-12-16T19:33:57Z · Guarded pair closed and grid skill implemented

The candidate reserved stack 17 at 46.228 s and the requester collected it at 50.217 s. It stored one barrel before exhausting three consecutive crafting attempts (`evaluation-2kRV7d`). Both guarded episodes therefore failed the combined goal despite a recorded receipt. The six completed field traces passed replay in `.benchmark/field-audit-aTXoYD`.

The new [grid skill](../../src/crafting-grid.ts) uses public Mineflayer window clicks for one shaped table batch. It checks the empty table, source stacks, occupied cells, cursor, displayed result type and batch size, then takes the result into an empty slot. Closing also runs on failure. It leaves shapeless and inventory recipes on the existing path. All 12 field tests and strict TypeScript passed including split source stacks and rejection of a wrong result. The next two runs add only `--verify-grid`.

### 2026-12-16T19:33:58Z · Reproduction check

The General and fresh repeats (`building-LrWBlz`, `building-giQVsU`) each reproduced all 23,688 evaluation rows, 147 group rows and 16 validation rows on the original fields. The new unrelated-craft count changes the row digests. Both model files, manifests and retention tables were byte-identical to their original runs. The archived 12,096 selector evaluations matched [simulations.csv](../../benchmark/results/2026-12-15/attribution/simulations.csv) byte for byte (`selector-BSqGVS`). The General-start candidate still scored 156/160 transfer and 648/648 legacy primary with full rules. Its 295 unrelated crafts on transfer warrant keeping the material controller separately measured.

### 2026-12-16T19:35:06Z · Evidence tables and architecture links

The reservation rerun (`reservation-1G4Rp8`) matched the original summary byte for byte. I saved the two starts’ [model and split hashes](../../benchmark/results/experiments/models.json), [validation](../../benchmark/results/experiments/validation.csv), [retention](../../benchmark/results/experiments/retention.csv), [scores](../../benchmark/results/experiments/scores.csv) and [reservation](../../benchmark/results/experiments/reservation.csv) tables. Session folders, per-case dumps, worlds and weights remain ignored. I added a v3 section to [the architecture](../MODEL.md#experimental-recipe-model) and links from the existing project documents. In the current live trial, several table transactions have already failed at the first cell. A check can reveal a failure without preventing it.

### 2026-12-16T19:35:50Z · A successful retry and a timing test

General completed the combined goal in 113.771 s with the grid skill (`evaluation-sSRGoF`). All four failed actions ended at cell 1, including one on the help turn. The second grid trial uses the same code. For a further matched comparison I will add an optional 150 ms pause immediately after opening a table and before its first click. A delayed initial inventory update is one hypothesis for the cell-1 pattern. Compare observed cell failures and the independent score, holding the three-try limit fixed. The interval is a chosen test value, not an optimized constant.

I also strengthened the free-play audit. Every active-project choice must correspond to an actual proposal and include the entire offered menu. A claim must belong to the immediately associated decision and pass the stock and inventory checks.

### 2026-12-16T19:37:15Z · Next observations and controls

The grid timer is configurable from 0 to 2,000 ms and requires `--verify-grid`. The new CLI validation and 77 offline tests passed along with strict TypeScript. I will compare 150 ms against the recorded zero-delay runs on seed 201. Then I will run two 130-second `--projects` observations on separate normal worlds with seed 42896 and the same selected checkpoint, frozen first and adaptive second. Both use the default Mineflayer crafting path. Compare recorded proposals, successful deposits, failures, session duration and model replay. Identical terrain seeds do not guarantee identical spawn points or conditions, so this tests functionality and auditability, not the causal benefit of learning.

### 2026-12-16T19:37:58Z · First combined successes on barrels

With the explicit table grid, both seed 201 models stored three barrels and the requester received the log. The candidate finished at 88.111 s with one first-cell failure, General at 113.771 s with four. The replay (`field-audit-phTnDF`) found six discrepancies on 44 sampled operations in these two runs. Five concerned the client’s ingredient count immediately after first-cell failures. One was a successful slab craft followed by a composter before the delayed server probe. The time gap matters. I will annotate intervening operations in the exported samples. Each checkpoint has one trial per setting so far.

### 2026-12-16T19:38:45Z · Attribution on recorded choices

I extended the [field audit](../../benchmark/field-audit.ts) to replay current decisions with direct retrieval disabled, with reservation disabled and, for v3, with the eight recipe values zeroed while retrieval is off on both sides. Each replay consumes the same logged actions. This measures immediate changes of winner only. Among the first eight traces, direct retrieval changed zero winners. Removing the recipe inputs changed two ladder choices and zero barrel choices. Removing material protection changed one candidate choice and 33 General choices. I added per-ingredient client/server counts and a count of other item operations before each delayed sample.

### 2026-12-16T19:39:08Z · Input contribution test planned

The recorded replays cannot answer what happens after a different choice. As a diagnostic I will rerun full workshop episodes with the selected parameters frozen, crossing the eight recipe inputs on or zeroed with material protection on or off. Direct retrieval stays off throughout, since the saved examples use the original input representation. Full rules remain on. This tests dependence at inference, separately from the earlier comparison with a model trained from the start without recipe features. The same follow-up and transfer layouts have already been examined.

### 2026-12-16T19:39:47Z · Dependence on the new representation

With the same frozen weights, retrieval disabled and no reservation, masking eight recipe values lowered completed follow-up cases from 212/216 to 89/216. With reservation, masking lowered wins from 216 to 195. On the earlier 160 transfer cases the respective drops were 156 to 54 and 160 to 131. The four settings each passed zero impossible orders. The saved v3 model depends on these inputs, and rules compensate for some of the loss. Zeroing active coordinates is a distribution shift. The [input probe](../../benchmark/results/experiments/inputs.csv) and [training control](../../benchmark/results/experiments/scores.csv) address different questions. The unmasked reservation table remained byte-identical.

### 2026-12-16T19:40:49Z · Do not use a fixed opening delay as a fix

The 150 ms General run (`evaluation-GsF8x7`) failed 15 actions at cell 1, stored nothing and reached 150 s. It never triggered the handoff. This is worse than the zero-delay sample. A pause before picking up an ingredient cannot check the subsequent placement. For one last grid pair, keep opening delay at zero and let an empty destination cell receive updates for up to 350 ms after a right click, without any additional clicks. Record delayed confirmations separately. Retain controls and compare the combined score. This is a diagnostic on a known layout.

### 2026-12-16T19:42:29Z · Conditional cell check and session audit

The opt-in `--confirm-cells` checks an empty destination every 25 ms up to 14 times. A wrong occupied cell fails immediately. Tests inject a late update and verify exactly one right click, a single late-cell record and one output collection. The session audit also reports the project timeline, separate deposit and goal counts, failed skills and hashes of both the initial model and activity file. Deposits require one fewer carried item and one more stored. The 77-test suite and strict TypeScript pass.

### 2026-12-16T19:43:33Z · Fixed-delay pair closed

The candidate also timed out at zero stock and zero receipt (`evaluation-QieVAJ`). Both timed trials recorded 15 cell-1 failures, with no interruption because neither reached the first deposit. The ten traces passed the audit (`field-audit-ahJErE`). The fixed delay stays disabled. The frozen normal-world client joined `session-mVpzxd` on loopback port 25568. The first goal was a spruce fence gate.

### 2026-12-16T19:44:06Z · Continual learning after specialization

An outstanding question is whether a building specialist can still learn a new association from its own outcomes. I will reuse the three-way junction from [the online tests](../../tests/online.test.ts). Each independent copy gets all six destination assignments crossed with six goal orders, 32 own actions per stage, rotating the offered directions. The comparison will include an untrained checkpoint, General and the selected v3 model. Run rehearsal enabled and disabled. Count acquisition and later correct choices separately, requiring a correct winner on all three menu rotations. Read out the same snapshots with retrieval on and off. Do not carry these updates into any real session. This synthetic task measures goal-conditioned route associations, without Minecraft navigation.

### 2026-12-16T19:45:11Z · Adaptation gap and memory design

In `junctions-e3CgLQ`, the selected model with rehearsal acquired 71/108 goal-route associations and answered 66/108 earlier-goal checks correctly. General got 72 and 61. The untrained baseline got all 108 in both columns. Both trained starts ended with zero novel route vectors across all 36 runs, even with rehearsal disabled. Their reservoirs had already seen over 15,000 examples. With 64 slots the incoming admission chance is about 0.35% at 18,229 updates. Each copy reuses the same saved sampling state, so these are not 36 independent random draws.

I will compare a bounded recent buffer with ordinary reservoir admission on identical junctions. After the bank fills, reserve eight of the existing 64 slots for recent self-observations. Leave the older 56 available for retrieval and rehearsal. This explicit mode is for adaptation and does not change the demonstrations, checkpoint shape, number of parameters or previous runs. Test readout with retrieval enabled and disabled, resume after serialization, and score older workshop cases after adaptation. No physical sessions will use this change by default.

### 2026-12-16T19:46:11Z · Frozen normal-world result and adaptation protocol

Session `session-mVpzxd` ended after the configured 130 seconds. It created storage and a crafting table, then completed a spruce fence gate, three ladders, six spruce slabs, a spruce boat and a composter. The barrel was still in progress. The audit replayed 52 skills with 18 forced choices and 12 single-item deposits. The first approach to a log and a composter craft failed. The model hash and all 64 examples stayed unchanged. This uses the chest window, not the benchmark’s independent server probe.

The adaptive session `session-48CiR0` started from the same checkpoint with ordinary memory admission. The separate junction experiment now splits 648 older primary checks evenly over the 36 post-adaptation copies in each arm. Each copy is scored on the same 18 cases as its counterpart with full delivery rules and retrieval enabled. Acquisition and earlier-route probes bypass delivery rules. I will compare both retention measures before recommending a memory setting.

### 2026-12-16T19:46:58Z · Eight recent slots help some checks but leave a gap

In `junctions-aRDXi4` the opt-in `--recent-memory` uses an eight-entry queue at the front of the same 64 examples for new self-feedback. The other examples remain available under the existing contradiction handling. Pass the option again when continuing adaptive observation. Frozen reads never write and demonstrations keep ordinary admission. The queue saved eight new junction vectors per trained copy, compared with zero on ordinary admission. With rehearsal and retrieval on, the candidate improved from 71 to 72 of 108 acquisitions and from 66 to 67 of 108 earlier-goal checks. General stayed at 72 acquisitions and slipped from 61 to 59 on earlier goals. With rehearsal off, the candidate went from 64 to 72 acquisitions and from 62 to 66 on earlier checks. The trained starts retained 648/648 older primary orders in all settings under full rules. These are modest, mixed results. I kept the option off by default. The new test checks the 64-slot cap, reload, frozen evaluation and unchanged demonstrations. All 78 tests passed.

### 2026-12-16T19:49:33Z · Adaptive normal-world result

Session `session-48CiR0` completed three of six proposals with ten deposits. Two fence-gate attempts each exhausted three crafting retries. The server stopped with a composter project active. There were 41 successful skills out of 50, two additional decisions without an eligible action and zero deaths. The audit reproduced all 50 updates to the working copy. It changed 1,197 parameter values and retained all 64 original examples. Both session hashes and timelines are in [projects.json](../../benchmark/results/experiments/projects.json). Seed 42896 produced different starting positions, (214, 67, −75) frozen and (205, 67, −74) adaptive. The totals demonstrate execution and a specific failure mode. They do not isolate a learning effect.

The [junction test](../../training/junctions.ts) rerun with per-goal counters reproduced every original field in all 24 rows. With rehearsal and ordinary admission the candidate acquired 24/36 berry, 23/36 pickaxe and 24/36 log associations. The gap is spread over all goals. I will also check the destination breakdown before interpreting it.

### 2026-12-16T19:51:08Z · Direction breakdown exposes a blind spot

The per-direction rerun `junctions-vrlaiK` reproduced the previous 24 summary rows. Under normal admission and rehearsal General scored 0/36 north, 36/36 east and 36/36 south. The candidate scored 0, 36 and 35. Recent memory still got zero north for both. On the first berry goal with north correct, the candidate scored north −12.496, east −9.754 and south −11.050 at the start. It tried east 11 times, south 21 times and north zero times. It cannot learn from an outcome it never experiences. T0 tried north 30 times in this probe.

For independent new-world copies I will test symmetrizing only the four direction-specific weights within each active condition and their optimizer state. Preserve the mean preference for exploration, all shared weights, learned examples, recipe features and default checkpoints. Rerun all destination assignments with no knowledge of the correct route. The missed direction is now a diagnostic. Compare older tasks and transfer to check the cost of losing geographic preferences. Keep this conversion opt-in and separate from the benchmarked candidate.

### 2026-12-16T19:52:39Z · Compass control restores acquisition on the diagnostic

[Neutral compass initialization](../../src/online-learner.ts) averages each four-way direction group in the four outcome heads and preference vector, plus corresponding optimizer moments. It covers the direct direction group and four active condition groups only. It touches no recipe slots, changes no parameter count and produces a separate model under `.benchmark/junctions-VGKCyS`. Tests confirm the mean initial score across directions, identical non-exploration scores, unchanged memory, recurrent weights and inputs.

With rehearsal and the ordinary reservoir, this candidate reached 108/108 acquisitions including 36/36 north, 98/108 earlier-goal checks and 648/648 older workshop wins. With the recent queue, it got 108, 100 and 648. With neutral General and normal admission the corresponding numbers were 102, 81 and 648. The equalization was designed after looking at these junctions. It is diagnostic evidence of directional bias. In worlds where earlier routes carry meaning, erasing direction-specific preferences can be harmful. These copies have not been evaluated on Paper.

### 2026-12-16T19:53:14Z · The compass conversion has a cost

When I checked the converted file before any junction adaptation (`reservation-YBJlut`), the 216 follow-up building cases dropped from 216 to 213 with material protection. The 160 transfer cases fell from 160 to 155. Without protection the corresponding changes were 212 to 211 and 156 to 149. Pairing by seed showed only losses in all four comparisons. Keep the original recipe checkpoint for the building experiments. [Neutral-start building scores](../../benchmark/results/experiments/neutral-building.csv) label the converted file `candidate` and the unmodified v3 file `control`. The 648/648 prior primary result alone would have missed this regression.

### 2026-12-16T19:54:42Z · Conditional cell trial, late outputs and final receipt

General (`evaluation-jIVfWb`) finished in 86.900 s with no failed actions and three delayed cell confirmations. The candidate (`evaluation-ou3vim`) had 13 delayed confirmations. It stored all three barrels but received no credit for the handoff. Entity 18 was reserved at 44.490 s. Neither a recipient nor a self-collection event was recorded for it, so the reason for the missing receipt remains unresolved.

Three candidate crafts reported an unexpected cursor item during collection. The next Paper samples showed six slabs at 13.092 s, one barrel at 33.907 s and one barrel at 58.009 s. The corresponding ingredient decrements matched each recipe, with no intervening craft or pickup observation. I added `lateGain` to the audit for these cases. It flags likely late observations without changing the live labels or the score. All 12 complete field trials replayed and logged shutdown. The earlier cancelled pilot remains separate.

### 2026-12-16T19:55:20Z · Verified local handoff

The final ordinary junction export (`junctions-B1tk2V`) reproduced all prior measurement fields and adds the same provenance columns as the neutral run. The [field export](../../benchmark/results/experiments/trials.csv) covers 12 scored trials, 320 replayed project decisions and 53 forced choices. Of 272 recorded item operations, 271 had a delayed sample within budget. Direct recall contributed to eligible scores on 115 decisions but changed no winners on these recorded project paths. Both models finished two of six joint orders. No default was replaced.

Final checks passed on Node 26.11.1, including 79/79 offline tests, strict TypeScript, local experiment links, evidence file structure and `git diff --check`. The original T0, General and revised hashes match their starting values. Both open-world servers exited cleanly. No Minecraft listener remained on ports 25565–25575. No further sessions are running. The work is on `experiments` at `428f96c`, unstaged, uncommitted and unpushed.
