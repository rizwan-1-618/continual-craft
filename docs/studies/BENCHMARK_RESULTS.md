# Early recovery benchmarks · 9–12 December 2026

These runs used the original rules and recovery ranker. Later CLA-Craft results are in the [Survival review](../BENCHMARK.md) and [offline model report](../CURRENT_STATE.md#general-tasks-offline).

## 2026-12-09 · Berry harvest with a moved patch

Both attempts used evaluation seed `201`, the `berry_harvest` task, the `berry_patch_moved` condition, and a 150-second budget. Each started in a fresh local Paper world in Survival, with the same observation and action code. Both policies save and recheck a checkpoint without using the repair library. The rule-based policy chooses actions locally. The OpenAI checkpoint policy was configured to use `gpt-6-luna`.

The runner scores joint success when Paper verifies six sweet berries in the project's chest and one oak log in the scripted requester's inventory, and the agent has resumed within the budget. The patch moves after the first berry deposit and after the agent accepts the chat request.

| Metric | Rule-based checkpoint | OpenAI checkpoint |
|---|---:|---:|
| Outcome | Joint success | Unscored · OpenAI HTTP 401 |
| Completion time | 43.480 s | — |
| Chest berries / log received | 6 / 1 | — |
| Chat request to verified log receipt | 13.157 s | — |
| Help finished to project resumed | 2.194 s | — |
| Mean project decision time | 0.046 ms | — |
| Completed project decisions | 12 | 0 |
| OpenAI requests | 0 | 1 rejected |
| Failed gameplay actions | 1 | — |
| Deaths | 0 | — |
| Items acquired above the checkpoint minimum | 0 | — |

The rule-based bot switched bushes after its first reach attempt failed. It delivered the log, rechecked the old harvest site, found the relocated patch, and finished stocking the chest.

The OpenAI attempt waited for the observer to join and then stopped on the first planner request. The patch had not moved and no gameplay actions had run. A separate authentication check also returned HTTP 401. The comparison is pending a scored OpenAI run.

### Local run evidence

- Rule-based checkpoint. [Result JSON](../../.benchmark/evaluation-8BtQ5G/berry_harvest-201-berry_patch_moved-rule_based/result.json) · [Event trace](../../.benchmark/evaluation-8BtQ5G/berry_harvest-201-berry_patch_moved-rule_based/events.jsonl)
- OpenAI checkpoint. [Result JSON](../../.benchmark/evaluation-C4MYhu/berry_harvest-201-berry_patch_moved-checkpoint/result.json) · [Event trace](../../.benchmark/evaluation-C4MYhu/berry_harvest-201-berry_patch_moved-checkpoint/events.jsonl)

The runner saves raw artifacts under the local, git-ignored `.benchmark/` directory.

## Offline learned-policy check

`npm run test:offline` passed all three checks. The trainer used 40 labelled decisions from eight synthetic development episodes. It skipped one evaluation episode and censored 16 decisions with incomplete outcomes. Training loss fell from 0.7161 to 0.0064 on those synthetic examples.

The bot's checkpoint loader and action selector chose the reachable berry bush when its position in the candidate list changed, chose to stock the chest when carrying berries, and chose to gather the requested oak log. The trainer resumed from saved weights, and the loader rejected a checkpoint with mismatched features. The test used temporary weights and ran with Paper off.

## 2026-12-12 · First checkpoint trained on live Survival gameplay

The rule-based bot played four development episodes in isolated Paper worlds. It completed both moved-patch episodes on seeds 101 and 102. In both moved-table episodes it delivered the log, then reached the deadline with two pickaxes stocked on seed 101 and one on seed 102, against a target of three. [Berry training runs](../../.benchmark/development-YgsDmy/results.jsonl) · [Crafting training runs](../../.benchmark/development-XpXmKP/results.jsonl)

The trainer started from scratch using only these four episodes. Of 107 decisions, 104 had usable labels (49 positive, 55 negative) and three were censored. Training loss fell from 0.7870 to 0.4424 over 25 epochs with trainer seed 42. Both evaluation batches used identical frozen weights after 2,600 updates. The SHA-256 of each evaluation snapshot was `9fa5f8d906423cc6984a55f283439eb1a785ce5f74158e081dbfbe60b9bc4a65`. [Training checkpoint and metrics](../../.learning/recovery-model-v1.json) · [Frozen evaluation weights](../../.benchmark/evaluation-hQEqhZ/recovery-model.json)

Each policy played once per task on held-out seed 201, in a fresh world on loopback port 25567, with the same 150-second budget and scripted requester. The first deposit triggers the help request. The fixture moves only after the bot accepts. Joint success requires the target stock, a verified log delivery and a return to the project.

| Task and target | Policy | Outcome | Elapsed | Stock / logs delivered | Fixture moved | Failed actions |
| --- | --- | --- | ---: | ---: | --- | ---: |
| Moved berry patch · 6 berries | Rule-based | Joint success | 47.900 s | 6 / 1 | Yes | 2 |
| Moved berry patch · 6 berries | Learned | Stopped after six consecutive failures | 37.396 s | 0 / 0 | No | 6 |
| Moved crafting table · 3 pickaxes | Rule-based | Deadline | 150.000 s | 0 / 0 | No | 12 |
| Moved crafting table · 3 pickaxes | Learned | Stopped after six consecutive failures | 36.474 s | 0 / 0 | No | 6 |

The rule-based berry run delivered the log in 13.012 seconds from the request and resumed 2.234 seconds after finishing help. On the crafting run it made a pickaxe, then failed to reach the chest to deposit it. Both policies had zero deaths and made zero external model calls. [Berry evaluation results](../../.benchmark/evaluation-hQEqhZ/results.jsonl) · [Crafting evaluation results](../../.benchmark/evaluation-mU8seT/results.jsonl) · [Rule-based crafting log](../../.benchmark/evaluation-mU8seT/wooden_tools-201-table_moved-rule_based/bot.log)

In both tasks the learned policy inspected the chest, walked north once, and chose north six more times despite route failures. The rule-based demonstrator had been offered `explore_north` in all 107 recorded decisions and had never selected it. The trainer labels only selected actions, leaving this action without direct outcome examples. These runs expose a failure before the first deposit. Recovery after a relocation remains unmeasured for this checkpoint, and one seed per task gives no estimate of run-to-run variability. [Learned berry action log](../../.benchmark/evaluation-hQEqhZ/berry_harvest-201-berry_patch_moved-learned/bot.log) · [Learned crafting action log](../../.benchmark/evaluation-mU8seT/wooden_tools-201-table_moved-learned/bot.log)

## 2026-12-12 · Retraining after blocked routes

On development seeds 101 and 102, the collector walked north in the two berry episodes and east in the two crafting episodes. In all four it hit the arena boundary on the second attempt and handed control back to the rule-based demonstrator. The 121 new decisions included 24 failures with a next decision in the same segment. In 19 cases the next action had a different ID. Both berry episodes and one crafting episode completed. The other crafting episode reached two of three pickaxes. [Berry demonstrations](../../.benchmark/development-BiOQnJ/results.jsonl) · [Crafting demonstrations](../../.benchmark/development-21bv3w/results.jsonl)

The trainer replayed the original four development episodes alongside the four new ones, starting from scratch with seed 42. Of 228 decisions, 224 had progress labels (113 positive, 111 negative) and four were censored. In each of 50 epochs, 175 successful demonstrator choices also supplied a ranking preference against other offered actions. Deliberate probe actions were excluded from these preferences. The checkpoint used in both evaluations had 19,950 updates and SHA-256 `2603b69efe57fc8cf6784ca0ce78b6bd5dd8f9d78ac898cb52c5bb880d851bfd`. [Frozen checkpoint](../../.benchmark/evaluation-O6WLAZ/recovery-model.json)

To isolate the effect of training, we ranked candidates directly with each network on the 24 new development observations that still offered a recently failed exploration direction. The original weights ranked a failed direction first 7 times and matched the demonstrator's choice 7 times. The new weights ranked a failed direction first 0 times and matched the demonstrator 21 times. This is an in-sample diagnostic. The live learned policy also temporarily excludes recently failed actions when alternatives are available.

The live comparison repeated seed 201 with one fresh Survival world per policy and task, a 150-second budget, and ordinary play from spawn. All recorded evaluation episodes were excluded from training. Seed 201 was reused to reproduce the known failure, so the comparison measures a regression on a familiar evaluation case.

| Task | Policy | Joint success | Completion | Chest stock / logs received | Help receipt | Resume | Failed actions |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Moved berry patch | Learned | Yes | 47.925 s | 6 / 1 | 13.051 s | 2.187 s | 2 |
| Moved berry patch | Rule-based | Yes | 63.281 s | 6 / 1 | 13.015 s | 2.189 s | 2 |
| Moved crafting table | Learned | Yes | 89.770 s | 3 / 1 | 10.572 s | 1.488 s | 3 |
| Moved crafting table | Rule-based | Yes | 76.580 s | 3 / 1 | 4.624 s | 1.686 s | 2 |

All four runs triggered the relocation, resumed after helping, and finished with zero deaths and zero external model calls. On the berry course the learned policy selected a different bush immediately after its first reach failure. On the crafting course it collected a dropped log after gathering failed, placed a crafting table, and completed the third deposit. The first learned checkpoint had stopped before the first deposit on both tasks. These single runs show recovery on the reproduced cases. They do not establish a speed advantage across seeds. [Berry evaluation](../../.benchmark/evaluation-O6WLAZ/results.jsonl) · [Crafting evaluation](../../.benchmark/evaluation-NGtobx/results.jsonl) · [Learned berry log](../../.benchmark/evaluation-O6WLAZ/berry_harvest-201-berry_patch_moved-learned/bot.log) · [Learned crafting log](../../.benchmark/evaluation-NGtobx/wooden_tools-201-table_moved-learned/bot.log)

## 2026-12-12 · Frozen checkpoint on seeds 202 and 203

Both policies ran once per seed and scenario in fresh, local Survival worlds on port 25567. Each trial had the same 150-second gameplay budget and scripted oak-log request as seed 201. The runner used the archived seed-201 weights, with SHA-256 `2603b69efe57fc8cf6784ca0ce78b6bd5dd8f9d78ac898cb52c5bb880d851bfd` and 19,950 updates. Training and development route probes were disabled. Seed 202 ran the learned policy first in both tasks and seed 203 ran the rules first. [Seed-201 checkpoint](../../.benchmark/evaluation-O6WLAZ/recovery-model.json)

A distinct world seed need not produce a distinct course. Seed 202 has a different authored layout from both development seeds and requests wooden axes, while development used pickaxes. Seed 203 produces the same authored geometry and objective as development seed 101 for both tasks. Seed 203 tests repeatability in a fresh instance. The axe and layout changes on seed 202 are coupled, so their individual effects cannot be estimated. [Course generator](../../benchmark/scenarios.ts)

| Seed and task | Policy | Outcome | Elapsed | Final stock / logs received | Fixture moved | Failed actions |
| --- | --- | --- | ---: | ---: | --- | ---: |
| 202 · berries | Learned | Success | 43.453 s | 6 / 1 | Yes | 2 |
| 202 · berries | Rule-based | Success | 46.153 s | 6 / 1 | Yes | 2 |
| 202 · axes | Learned | Success | 78.370 s | 3 / 1 | Yes | 2 |
| 202 · axes | Rule-based | Deadline | 150.000 s | 0 / 0 | No | 13 |
| 203 · berries | Learned | Success | 68.751 s | 6 / 1 | Yes | 4 |
| 203 · berries | Rule-based | Success | 66.987 s | 6 / 1 | Yes | 5 |
| 203 · pickaxes | Learned | Deadline | 150.000 s | 1 / 1 | Yes | 10 |
| 203 · pickaxes | Rule-based | Success | 96.888 s | 3 / 1 | Yes | 4 |

Both policies finished **3 of 4** new cases. Including the matched seed-201 regression, each finished **5 of 6**. The two berry comparisons split on time. Each policy won one of the two crafting comparisons. There was one run per cell, zero deaths and zero external model calls. [202 berries](../../.benchmark/evaluation-HWkLm1/results.jsonl) · [202 axes](../../.benchmark/evaluation-MLWWdB/results.jsonl) · [203 berries](../../.benchmark/evaluation-2gSDVX/results.jsonl) · [203 pickaxes](../../.benchmark/evaluation-siO3Wn/results.jsonl)

The two deadlines occurred at different stages. On seed 202 the rule-based bot repeatedly failed to reach the crafting table or produce an axe and never made the first deposit. Its help request and relocation never triggered. On seed 203 the learned bot delivered the log, resumed, and produced three pickaxes after the interruption. Attempts to store tools failed to reach the chest. Paper still counted only the first pickaxe there at the deadline. A targeted follow-up should test whether selecting another approach to the chest reduces unnecessary crafting. [Rule-based axe trace](../../.benchmark/evaluation-MLWWdB/wooden_tools-202-table_moved-rule_based/bot.log) · [Learned pickaxe trace](../../.benchmark/evaluation-siO3Wn/wooden_tools-203-table_moved-learned/bot.log) · [Proposed tests, actions and prior work](../NEXT_STEPS.md#proposed-tests-and-actions)
