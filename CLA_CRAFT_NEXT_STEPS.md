# CLA-Craft | Next steps

## After V5.2

The [offline study](V52.md#verified-results) found that the pooled filter alone matched the hybrid overall. Keep the simpler filter as a control. On new seeds, test sites that change reliability independently, several usable exits and delayed pickups. Score resource gains and completed orders before judging whether the two alternative search headings matter. Keep V5.1 and the default intact.

## After V5.1

The [offline extension](V51.md) improved route recall but relied too long on obsolete evidence after a reversal. A [new test with the last-outcome control](V51-RELIABILITY.md) found that one failure was enough to improve clean reversals but hurt noisy recall. Next distinguish confirmed obstructions from failed collection and retest both feedback conditions on new layouts. Use a fresh inventory split to verify the stopping adjustment. Keep the current default. The [paired Survival study](V51-SURVIVAL.md) found a missing receipt and no action differences on replay. The [delivery repair](V51-SURVIVAL.md#paired-delivery-results) reduced pickup timeouts in a paired repeat. Both versions finished all four orders. Next evaluate the final short-range aim on fresh courses, elevation changes and moving recipients with the same server-side inventory check. Compare moving-target tracking separately so changes to requester behavior cannot mask a bad throw. Record sender and recipient positions, stack trajectory and both inventories.

## After the V5 comparison

The [six steps](V5.md#six-steps) are complete. Preserve the six original field results separately from the two delayed-receipt checks.

1. Compare frozen V3 and V5 on unseen production orders and more seeds with the same delayed-receipt check. Counterbalance run order. Record server-confirmed items, time, failures and action choices. Include a V5 head-off control using the identical base.
2. Test adaptive V5 in a persistent world with repeated visits, reversed routes and decoy resources. Compare the same weights with site recall enabled and suppressed. Track productive exits, unrelated pickups, deaths and movement failures separately.
3. Isolate anchors and recent replay in a longer training stream. Measure acquisition and previously correct choices lost after each stage. Evaluate on untouched tasks across several seeds. The short protection test lost two net choices.
4. Keep V5 optional until these comparisons show a reproducible improvement. The original 111/136 transfer study is a separate project.

**17 December 2026 · Generalist follow-up.** The [offline comparison](GENERALIST.md) found a tie after matching local demonstrations. Keep the earlier study frozen. For a separate field test, compare both models under identical project menus, conditions and observation budgets. Verify real crop pickup, table access and confirmed deposits before drawing conclusions from completion rates. Use `v3-search.json` and `search-candidate.json` as the initial pair. Keep the optional six-move search cap off during attribution. Test the combined checkpoint on new layouts with counterbalanced resource directions. Record the bot’s position before and after each search, whether the resource became visible, and whether it was actually collected. The site-keyed navigation study needs real discovery signals first.

For the separate recipe model, handoff trials and autonomous projects, see the [experiment log](EXPERIMENTS.md). The default and paused study below are unchanged.

**Updated 15 December 2026 after the delivery revision** · [Current model state](CLA_CRAFT_CURRENT_STATE.md) · [Study protocol](benchmark/PROTOCOL.md) · [Evidence](benchmark/results/2026-12-13/README.md)

The [general task model](CLA_CRAFT_CURRENT_STATE.md#general-tasks-offline) is saved separately. Training, 648 primary simulations, 72 paired stress tests and the [offline check of all 128 transfer conditions](CLA_CRAFT_BENCHMARK.md#offline-check-of-the-paused-study) are complete. The original Survival comparison still needs 25 worlds. Keep the existing checkpoints and executor for those worlds.

The [live delivery comparison](CLA_CRAFT_BENCHMARK.md#live-delivery-comparison) adds a first physical check of T0, General, General with the revised controller, and the retrained revision. Keep the original pilot and the paused study separate. Retain T0 until repeated trials on fresh layouts show a reliable benefit.

The [42-trial component comparison](CLA_CRAFT_BENCHMARK.md#navigation-retries-and-learned-weights) is complete. No verified-approach trial recorded a reach failure. Both weight sets completed all six orders with verified navigation and full rules. Retry alone with the original navigation also went 6/6. The comparison needs more than one observation per condition before choosing between them.

### Diagnose missing items before changing the model

1. Instrument the next run with matched server and client item counts, recipe inputs, inventory window open and close events, and the player position on arrival. Keep diagnostic reads outside the controller. Check whether the server consumed ingredients, whether it created the output and when each client saw the change. Start with axe layout 602. Three repeated crafts on that course triggered an early stop even with verified navigation.
2. For each drop, record the entity position, collector and inventory changes. Separate an item that stayed on the ground from a late pickup or a pickup by the requester. The latest study recorded 44 pickup failures and 35 crafts with no observed output.
3. Compare T0, General with retry alone and General with verified navigation and full rules on repeated layouts in fresh worlds. Add a matched retrained-weight arm using the same examples. Rotate the order and hold back new geometry. Report timing on shared wins, cost with misses charged at the deadline, and the number of inventory errors. Keep automatic sleep prevention scoped to the benchmark process and record timing gaps.

### Follow up on the moved table

In spectator trial 07 the agent reported a replacement at `(5, 80, 3)` when it resumed. At 73.911 seconds the menu showed no visible table. The agent crafted another one, then placed it at `(-5, 80, 3)`. The [gameplay scan](src/gameplay.ts) looks for tables within ten blocks. The [bot](src/bot.ts) passes a status to the order policy and drops recovery context after eight project actions. The recorded replacement coordinates never become a durable navigation target. There is no proof in the trace that reaching the earlier table would have saved time.

Test three cases with identical inventory and a crafting table just outside the scan radius. Leave it in place, remove it, or block the route. Compare the current policy with one that remembers the last verified table position and checks it again before spending four planks. Track time to a usable table, redundant crafts, failed paths, final storage and receipt. Bound the return attempt and retain a fallback for a genuinely missing table.

## Next offline experiments

1. **Keep known failures as regressions.** Preserve the setup case 5126 and the stuck stick orders 5401, 5405 and 5407. The new controller completed them in simulation. Test a disappearing destination, a blocked approach that reopens later, and delayed inventory changes. Record failed rechecks as well as confirmed deposits.
2. **Test the retry limit.** Movement and order rules now have independent evaluation controls. Vary the delay and stopping policy on simulated missing-output cases, keeping the weight vectors, examples and fault sequence fixed. Confirm persistent failures never count as deliveries.
3. **Protect earlier skills.** The retrained state with the old rules still made 35 wrong tools on the primary regression set. Compare identical demonstrations with and without rehearsal. Measure each frozen policy with and without retrieval before changing the default.

## Next live comparison

This is a proposed work sequence. The benchmark, observation world and movement servers are stopped. No automatic restart is scheduled.

| Order | Question | Deliverable |
| --- | --- | --- |
| 1 | What is the outcome under the original conditions? | Complete and audit 136 cases. Record the matched results and cancellations. |
| 2 | Can the player actually interact with the target? | A paired comparison of the current navigation goal with the center-ray prototype. |
| 3 | Why does the player keep making tools it already has? | Separate tests for stock accounting and the recent-failure rule. |
| 4 | Who picked up the item? | Independent checks for personal pickup and requester receipt. |
| 5 | Do learned choices persist after a task change? | Retention and retrieval tests on repeated and fresh layouts. |
| 6 | Does learning help when there is no assignment? | Paired, instrumented open-world runs and a verified way to reopen a copy of a save. |

## 1. Finish the paused study

### Starting point

- The study folder is `.learning/experiments/transfer-cbaPyT/`. The current [attempt ledger](benchmark/results/2026-12-13/transfer-111.csv) contains 111 completed trials and two cancelled attempts. Trial 031 already has a scored retry. Do not play it again.
- All eight adaptive episodes finished. They produced two T1 and two T2 checkpoints. The remaining worlds are frozen evaluations. No further learning is required to complete this study.
- Trial 112 stopped after 71.056 seconds, with no deposit or receipt. Its first attempt remains excluded. The next case is `112-axes-first-T1-weights-408-axes-attempt-2`, using the 294-update checkpoint with an empty example buffer.
- Finish **nine axe cases including the retry, then 16 berry cases**, all on seed 408. There are at most 62.5 minutes of timed play for 25 uninterrupted 150-second trials. World startup, shutdown and any infrastructure retries take extra time.

### Check the saved state

Run the following from the repository root on the machine holding the private study files. These commands do not start Paper. The checksums include archived ledgers, so the three comparisons also verify that the live ledgers still match this specific pause. Once the study advances, use the new counts and preserve the archive.

```sh
study=.learning/experiments/transfer-cbaPyT
reports=benchmark/results/2026-12-13
shasum -a 256 --check --quiet "$reports/pause-111.sha256"
(cd .benchmark/frozen-transfer-111 && shasum -a 256 --check --quiet "../../$reports/transfer-source.sha256")
cmp "$study/results.jsonl" "$study/pause-111/results.jsonl"
cmp "$study/attempts.jsonl" "$study/pause-111/attempts.jsonl"
cmp "$study/updates.jsonl" "$study/pause-111/updates.jsonl"
wc -l "$study/results.jsonl" "$study/attempts.jsonl" "$study/updates.jsonl"
lsof -nP -iTCP:25567 -sTCP:LISTEN
```

Expect no checksum or comparison errors, 111 results, 113 attempts, eight update rows and no listener on 25567. An empty `lsof` result normally has exit status 1. If files differ, determine whether the study already advanced or a source changed. Keep the evidence intact. The runner validates the original schedule, port and checkpoints.

### Resume when requested

The preserved source tree at `.benchmark/frozen-transfer-111` contains the exact pre-revision TypeScript files, package metadata and relative links to the same local `test-server` and `.learning` directories. Verify its hashes above. The working tree now has a different executor and selector. The following command uses the preserved runner and starts the isolated Paper study. Leave the spectator and co-play servers off. The [runner](benchmark/transfer.ts) reconstructs development from saved feedback, skips completed cases and starts a fresh world for the interrupted one. It uses the study's own starting model and fixed schedule.

```sh
node .benchmark/frozen-transfer-111/benchmark/run.ts --study transfer --resume-study transfer-cbaPyT --port 25567
```

Confirm the first new directory ends in `112-axes-first-T1-weights-408-axes-attempt-2`. If a later pause is needed, interrupt the launcher once, wait for Paper to close, and record the latest completed ID, attempt status and file hashes. A deadline counts as a result. A cancelled attempt does not.

### Review before changing gameplay

1. Require 136 scheduled results, eight development episodes and 128 scored evaluations, each of 16 conditions tested on the same eight fixtures. Explain any missing or excluded attempt. Verify that durable state stayed fixed in every frozen trial.
2. Run the [exact offline review command](benchmark/results/2026-12-13/README.md#rebuild-the-cross-study-review) **after** the schedule is complete. The review intentionally rejects a partial schedule. Keep the `-111` files beside the final tables so the two pauses remain auditable.
3. Record the completed comparison in [the benchmark review](CLA_CRAFT_BENCHMARK.md). Report each policy, stage and task separately. List exact layouts gained and lost. Give median successful time alongside time with each miss charged 150 seconds. Separate receipt, the resume event and the next verified increase in chest stock.
4. Compare training stages on matched cases, as specified below. Include baseline repeat variation, wrong recipes, reach failures, unnecessary crafts and pickup errors. Use the fixed rule and earlier-network trajectories for prediction errors. Divide each summed squared error by the corresponding decision count.
5. Check the final tables against the logs and exercise the generated explorer's two training orders, two retrieval settings and route controls. Record the final model hashes and confirm the experiment port closed.

| Comparison | What it can tell us |
| --- | --- |
| T0 → T1 on the first task | Acquisition after direct experience |
| T0 → T1 on the other task | Forward transfer before training on it |
| T1 → T2 on the first task | Retention, including old wins lost and new wins gained |
| T1 → T2 on the second task | Improvement from training on the second task |
| Full vs empty at the same checkpoint | Effect of using stored examples during selection |
| Rehearsal on vs off at T2, both tested empty | Effect of rehearsing older examples on the recorded adaptation stream |
| T0 vs its repeat, then the two T2 orders | Run-to-run variability and sensitivity to training order |

## 2. Test physical access first

The [inspection fixture](benchmark/results/2026-12-13/reach.csv) improved from 4/11 to 11/11 accessible chest reads. Both versions refused a sealed chest. The common gameplay code still navigates to a visible face and then checks the center of the block. The prototype uses the same center ray for both steps. A successful read alone says little about depositing while interrupted.

**Implementation status.** The [center-ray goal](src/block-access.ts) is now wired into the [executor](src/gameplay.ts) through the revised checkpoint profile. The original models retain the face-based approach. For the next comparison isolate the stopping position from the separate ordering changes. Keep the actual 4.5-block interaction check, movement limits, collision settings, inventory checks and time budget fixed. Log the end position, target, rejected ray and observed chest contents.

**First comparison.** Repeat all 24 inspections through the shared executor. Then run four axe layouts × two navigation settings × two repetitions, giving 16 fresh trials with T0 full. Alternate which setting goes first. Compare the first failed interaction and the next verified deposit in each pair. Keep these trials separate from the original study.

**Decision.** Preserve all 11 reachable reads and sealed refusal. Look for fewer failed reaches and more verified deposits in paired gameplay. If reads improve but orders still fail, report the narrower movement result and inspect action selection. If results disagree across repeats, expand the pairs before selecting a default.

## 3. Separate inventory reasoning from retry behavior

In [210 decisions with enough axes](CLA_CRAFT_CURRENT_STATE.md#when-the-tools-were-already-available), storage was excluded 87 times and outranked 89 times. These require different interventions. Hold the navigation setting and weights fixed. Cross two stock rules with two retry rules on the same layouts.

| Factor | Existing behavior | Proposed comparison |
| --- | --- | --- |
| Stock accounting | The selector can choose another tool even when the agent holds enough to finish. | After inspection, compute `toMake = max(0, target − stored − held)` and `toDeliver = min(held, max(0, target − stored))`. Suppress unnecessary crafting. When stock is unknown, inspect before declaring completion. |
| Retry eligibility | A recent failure can exclude a whole skill while other skills remain. | Track the failed target and approach. Permit a bounded retry from another valid position if the material and recipe remain usable. Stop after distinct approaches are exhausted. |

With three axes held and an empty chest, the proposed rule gives `toMake = 0` and `toDeliver = 3`. After one verified deposit, recompute both values. Finish only after verifying the chest count and receipt.

Use [trials 029 and 055](cla-craft-model.md#when-the-guard-and-the-model-disagree) as regressions. Include a sealed target, a missing ingredient and a changed stock count. Record unavailable, excluded, outranked, attempted and verified storage separately. Count wrong tools, unnecessary successful crafts, time lost to retries and total joint wins.

A count rule is a controller baseline. The offline candidate learned from new simulated demonstrations without this rule. After the original study ends, compare T0 and the candidate under the same executor on new layouts. Test the count rule separately and preserve the independent receipt check. Exclude evaluation recordings from fitting.

## 4. Verify pickup and handoff independently

- **Personal pickup.** The current [pickup skill](src/gameplay.ts#L143) approaches the original X and Z. Compare that behavior with tracking the actual dropped entity in three dimensions. Test drops on the same level, above and below the player, and away from the original block. A success requires a gain of the intended item.
- **Handoff.** The [requester](benchmark/run.ts#L274) already approaches a nearby dropped log. Log the toss, item path, collector, recipient inventory change and time remaining. Test a moving recipient, a bystander, and a repeated message for the same request. Give the agent an ordinary acknowledgment while keeping server inventory private.
- **Decision.** Reject false delivery when only the sender's count falls. Require exactly one verified receipt per distinct request, none for a bystander, and no duplicate delivery after acknowledgment. Report missed pickups separately from failure to start the interruption. Recheck the pattern in [trial 097](CLA_CRAFT_BENCHMARK.md#three-failures-with-different-remedies).

## 5. Test whether learning persists

The question of forgetting comes from the [three fully paired seeds](CLA_CRAFT_CURRENT_STATE.md#a-possible-loss-after-switching-tasks). The axes-first model passed 3/3 axe cases with examples removed at T1 and 0/3 after berries at T2. Identical T0 runs also disagreed on 406. The first result needs replication before calling it forgetting.

1. Repeat both T0 controls and both training orders with balanced starting conditions. Hold out new layout families before tuning. Mirroring one course does not create an independent family.
2. Give replay sampling and memory replacement separate random generators. First compare identical feedback streams, then allow independent learners to collect their own experience. Version the checkpoint if its saved random state changes.
3. Reload after every stage. For the two-cue route test, disable retries, clear recurrent activity and test with examples removed and restored. Report per-cue flips, retrieved records, stale successes and actual endpoint checks.
4. Construct a paired history test where an earlier visible cue differs but the current observation and action menu match. Compare normal history to a reset at every choice and keep retrieval fixed. This checks whether the recurrent layers use information that is otherwise absent.
5. Compare both verified gameplay and agreement on identical recorded decisions. A lower match to the rules can still be a valid strategy. Only promote a checkpoint if gains recur on fresh layouts, exceed the variability of repeated controls and preserve earlier task performance.

## 6. Return to open-world autonomy

Start from a **copy** of the saved [world and 484-update model](OPEN_WORLD_SESSION.md#saved-state-and-restart-boundaries) for continuity. First add launcher support to open that copy and verify the inventory, chest and worksite after joining. The existing launcher creates a fresh world. Use separate fresh worlds for comparisons.

Pair frozen and adapting copies of T0 on identical natural-world starts for equal durations. Supply no chat task, target coordinates, scripted order or manual rescue. Log the full candidate menu, exclusions, pre-action scores, selected skill, result and whether a controller forced the action. Keep meals and emergency swimming outside learned-choice counts.

Measure time trapped, longest repeated failure, survival, useful new items, repeated station placement and return to known storage. Retain the [eight bank pairs](benchmark/results/2026-12-13/shore.csv) and add currents, low ceilings and ice. Report a movement fix as an executor result. Compare autonomous behavior only under the same controller version.

## Proposed tests and actions

The simulator already covers a single destination with a signed stock change. A future Survival test needs distinct containers, observable order markers and evidence of the actual recipient. Keep the server measurements private to the scorer. Pair each intervention with an unchanged control on the same layout. Measure time to the next useful deposit separately from the time to announce resumption.

| Test | Fixture and intervention | Actions available to both policies | Independent success check |
| --- | --- | --- | --- |
| **1. Shared order changes during delivery** | Pack exactly four non-stackable wooden tools in a marked order chest. After the first deposit, the requester asks for one log. During the handoff a helper either adds two tools, removes the first one, or leaves the chest alone. Include an identical nearby chest marked for another order. | Read the order marker, inspect that container, reconcile its count with carried items, then deposit up to the remaining quantity. Reuse crafting and delivery. | Paper sees exactly four tools in the correct chest, the distractor chest intact, and one log received. Record how many tools were newly crafted beyond the remaining need after accounting for what the bot already held. Compare add, remove and unchanged from the same initial state. |
| **2. Furnace keeps working while the agent helps** | Load a furnace to make four glass blocks. Interrupt after the first block appears. While the bot is away, let the furnace continue. In one variant a helper transfers finished glass to the order chest. In a matched control the output stays in the furnace. | Inspect input, fuel and output slots, load counted input and fuel, collect a bounded quantity, and check the destination before starting another batch. | Verify four glass in the order chest and receipt of the help item. A server-side transfer log distinguishes glass moved by the helper from new smelting. Count surplus glass and fuel spent per finished order. |
| **3. Recipient moves and repeats the request** | During a delivery the named recipient walks to a second station. A second player stays at the first station. Resend the same request with the same order ID before receipt. In a control, send a genuinely new order with a different ID. | Track the named recipient, reacquire them, check an order's handoff status and acknowledge a duplicate. Give the bot an ordinary recipient acknowledgment after pickup. Keep the scorer's inventory view private. | Paper checks an inventory increase of one per distinct order for the named player, zero for the bystander, and completion of the suspended project. Count wrong and duplicate handoffs separately. |
| **4. Finished tools, obstructed chest** | After the first deposit and help acceptance, obstruct the previously used approach to the destination chest. Leave one reachable face on the opposite side. Keep the tools and chest contents intact. Use a matched unobstructed control. | Inspect carried stock, select a different reachable interaction position for the same chest, walk there, reopen it and deposit the carried tools. | Require three stored tools and one received log. Measure time from the first failed deposit to the next verified deposit, successful side changes and extra tools crafted while enough finished units were already available. This isolates the failure seen on seed 203. |

## What the literature already covers

| Closest work | Overlap and implication for this project |
| --- | --- |
| Open-ended and collaborative Minecraft | Voyager builds executable skills using environmental feedback. MineCollab already measures collaborative cooking, crafting and building. A human–Minecraft-agent study also supports real-time plan changes and backtracking to alternatives. Its separate new-task command discards the old graph. Our experiment keeps the original obligation alive and scores what happens to it. [Voyager](https://voyager.minedojo.org/) · [MineCollab](https://mindcraft-minecollab.github.io/) · [Human-guided planning study, §§3.2–3.3](https://www.mdpi.com/2076-3417/16/2/1135) |
| Interruptions and resumption | Gierse and colleagues demonstrated preemption and restoration of task requirements on a service robot. PIFR evaluates single, repeated and nested navigation interruptions and includes a lightweight candidate ranker. Interruption, nesting and action ranking all have direct precedents. [Gierse et al.](https://kbsg.rwth-aachen.de/papers/GierseEtAl2016.pdf) · [PIFR preprint](https://arxiv.org/abs/2610.35576) |
| Changes to physical state | LIBERO-Pro2.0 applies disturbances during manipulation. REMM revises previously satisfied conditions after receiving new physical evidence, including in robot trials. Both matter when evaluating a moved workstation or an outdated stock count. [LIBERO-Pro2.0 preprint](https://arxiv.org/abs/2610.24587) · [REMM preprint](https://arxiv.org/abs/2610.12710) |
| Human–robot teamwork and continual learning | PARTNR tests household collaboration and can include real people. LIBERO studies knowledge transfer across robot tasks. For this project, human interaction and retention after sequential updates each need their own experiment. [PARTNR](https://aihabitat.org/partnr/) · [LIBERO](https://arxiv.org/abs/2306.03310) |
