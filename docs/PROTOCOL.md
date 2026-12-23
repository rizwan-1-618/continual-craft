# How to test continual learning in CLA-Craft

The key comparison is the **same decision problem before and after experience**. A successful handoff by itself cannot tell us whether the learner changed. This protocol separates the contribution of skills, recent failures, retrieved examples and durable weights.

[Current model state](CURRENT_STATE.md) · [Paused study and next steps](NEXT_STEPS.md) · [Architecture and training](MODEL.md) · [Benchmark review](BENCHMARK.md) · [Runner](../benchmark/run.ts) · [Scoring and trace checks](../benchmark/evidence.ts)

## Isolating navigation, retries and weights

The [schedule](../benchmark/attribution-plan.ts) crosses two approaches to blocks with three selectors. The seventh configuration replaces only the weight vectors under the revised controller. Each arm receives the same 64 General examples and the same check of the destination stock when opening the chest to deposit. The stock check is enabled even for the baseline here. Earlier pilots tied it to verified access. Keep the two studies separate.

| Arm | Approach | Selector | Weight vectors |
| --- | --- | --- | --- |
| `base` | Original | Legacy | General |
| `navigation` | Verified | Legacy | General |
| `retry` | Original | Retry only | General |
| `navRetry` | Verified | Retry only | General |
| `rules` | Original | Full | General |
| `combined` | Verified | Full | General |
| `weights` | Verified | Full | Retrained |

- **Approach.** The original uses the pathfinder’s block goal. The verified version checks the eye-to-center ray and range when finding a destination and on arrival. For a failed interaction with a chest or table it can exclude the last two unsuccessful standing cells. The approach also affects logs. This contrast evaluates those changes together.
- **Selector.** Legacy usually hides a recently failed action when another is available. Retry only intervenes when a required inspection, deposit or target recipe is still offered, still needed and flagged as recently failed. It permits up to three attempts per stable action in a segment, then can stop. Full adds inspection, stock, recipe, setup and exploration restrictions. The [selectors](../src/order-policy.ts) never read the server score.
- **Weights.** Copy only the `w` vectors for recurrent cells, output heads, value and preference from the revised fit. Of 1,704 elements, 1,357 differ. Keep General’s optimizer, update counter, memory, random state and schema. Both selectors and movement are controlled at evaluation time. This isolates weights under one controller and memory configuration. The unmodified retrained checkpoint also has different examples.

### Run the matched comparison

1. Verify the archived source and checkpoint hashes from the project root with `shasum -a 256 --check --quiet benchmark/results/2026-12-15/attribution/study-source.sha256`. Ports 25571–25573 must be available. Use the local Paper installation with the accepted EULA and cached dependencies.
2. `npm run benchmark:attribution` creates a new private directory, records the whole plan before starting any trial and runs up to three separate local servers concurrently. Every trial uses a clean temporary Paper world and two Survival clients. A server closes at the end of each trial. Every arm plays both layouts for moved berries (601, 604), moved table and axes (602, 606), and added pickaxe (603, 605). The arm order is reversed within each task pair and rotated across tasks. Physical drops, tick timing and load can vary.
3. `npm run benchmark:audit-attribution -- attribution-qCe5hX` audits this session offline. Substitute the printed folder for another run. Check the attempt ledger as well as the score ledger. Only infrastructure errors receive an automatic retry. A stop or ordinary deadline is a scored miss. An incomplete schedule prints progress without exporting aggregates.
4. `npm run test:attribution` independently runs the [offline comparison](../training/attribution.ts). It writes private case details and a compact summary. Three selectors, two weight sources and two memory sources share the same simulated workloads. The 36 persistent deposit faults reuse interrupted cases with a permanent fault. Keep these negative controls separate. The simulator cannot assess navigation.

### Interrupted observations

Four host pauses interrupted eight timed trials during the first study. Gaps between the last server sample and the timer event ranged from 159 to 428 seconds. All eight were logged as deadlines. Three further attempts never started a timer. After the first pause we added a [timing check](../benchmark/attribution-ledger.ts) to distinguish interrupted trials from ordinary misses. The check applies uniformly, irrespective of arm or stock. Exclude a deadline only when a single gap between the start, successive server observations or the timer event spans at least the entire 150-second budget. This was a post-start correction. The unmodified ledgers preserve the original outcome.

After the complete original schedule, use `node benchmark/attribution-retry.ts --resume-study attribution-qCe5hX` to repeat only those interrupted cases. The [recovery runner](../benchmark/attribution-retry.ts) verifies the plan and models, reuses the original port for each case, starts a new world from the same seed and appends a separate `recovery.jsonl`. It skips cases already holding a valid outcome. On this Mac the command ran under `caffeinate -is` while connected to AC power. That assertion ends with the child process. Run the audit again to include the replacements. The public `attempts.csv` includes every attempt and identifies excluded records.

### Read the comparisons

The [audit](../benchmark/attribution-audit.ts) checks fixtures, player spawns, applied settings reported by the agent, server shutdown, checkpoint hashes, interventions, action failures, inventory samples and frozen replay. An order must have the requested stock, a log received by the requester and a resumption event by 150 seconds. On the pickaxe course the helper contributes one. The score uses the last sample before the deadline. The shutdown sample is diagnostic only.

Every row of `pairs.csv` compares the same six fixtures. `gained` and `lost` count changes in completion from the first arm to the second. All deltas are second minus first. Mean capped cost charges 150 seconds to a miss, including an early stop. It is a score, not elapsed time. Shared-win timing uses only tasks both arms finished. Counts of failed actions depend on how many actions a run lasted. Rows share fixtures and arms, so do not add them as independent trials.

The choice comparison keeps the recorded menu and history, including help and cancellation boundaries. `original`, `retryOnly` and `full` use General. `weightsOnly`, `memoryOnly` and `revised` use full rules and swap the indicated learned components. `stop` means the menu filter left no action. Only `selected` has an observed outcome. The failure table pairs action reports with training records and the next pre-action inventory in the same segment, where available. Its distance and reach flags are observations before movement. The offline summary’s gains and losses are measured against the same selector with General weights and memory.

## Live spectator comparison

Run `npm run benchmark:spectate` with the three private checkpoints present, an accepted Paper EULA and an unused port 25570. The [runner](../benchmark/spectate.ts) launches a temporary Paper instance bound to `127.0.0.1:25570`. Join from the same machine with Minecraft Java 1.21.11. Each arriving viewer enters Spectator mode. The camera follows the current agent. Shift detaches it until the next trial. The action bar shows the variant, disruption, chest count, received log count and time left. The first round waits up to 45 seconds for an observer. Each round has a five-second countdown outside the score clock. The server closes after the last trial or a controlled stop.

The four variants run once on each of three previously studied layouts. `T0` and `General` are the original policies. `Controller` is an exact copy of General with `orderProfile` set to `verified-delivery-v2`. `Revised` uses the retrained weights and memory with the same profile. The flag changes both the allowed actions and the way the agent approaches blocks. The models run frozen, with separate empty repair libraries. No live trial is used for training.

The 39 × 39 arena is rebuilt in one flat world with world seed 201. The runner clears the floor and structures, removes dropped items and experience orbs, and assigns new player identities to the requester and agent. The three layout numbers control the [fixtures](../benchmark/scenarios.ts). The world random sequence continues between trials. Treat this as a live regression check with one attempt per condition. Keep these rows separate from fresh-world studies.

After the first verified deposit, the requester asks for one oak log. The fixture changes on acceptance. Paper checks the destination and requester independently. Success requires the full stock, log receipt and resumption within 150 seconds. A helper supplies one of the three pickaxes on layout 203. Failure to complete before the deadline counts as a miss even if shutdown later reveals more items.

Run `npm run benchmark:audit-spectator -- spectator-J6gJZV` with the session identifier printed at startup. The [audit](../benchmark/spectator-audit.ts) checks the plan, positions, checkpoint fingerprints, intervention, samples and frozen decision replay. It saves `spectator.csv` and `spectator-choices.csv` in the private session once all 12 trials and server shutdown are verified. The choice table has one row per completed project decision. The `selected` and `outcome` columns record the live action. The three named policy columns replay the same recorded menu, including its history and observed inventory. A partial review produces console output only. Keep the raw server logs private because they contain local usernames.

## Delivery revision offline

Run these commands from the project root using the saved T0 and General files, the original training report and the private pilot batches. No server is started.

```sh
npm run test:offline
npm run train:revision
npm run test:revision
```

The [revision trainer](../training/revision.ts) checks both original hashes and refuses to replace a different saved revision. The [evaluator](../training/revision-eval.ts) compares the same menus and task definitions across seven configurations. The [training history](../benchmark/results/revision/training.json) records validation selection. The [evaluation report](../benchmark/results/revision/evaluation.json) includes frozen proposals on the six saved pilot runs and a persistent-fault control. The evaluator writes `benchmark/results/revision/cases.csv` locally. Use `suite`, `policy` and `seed` to identify each simulated episode.

- `primary`, `combined` and `combinedRetry` are the earlier regression cases. `interruptions` contains 144 fault probes with 48 actions available. These sets informed diagnosis.
- `reserve` contains 108 further cases across nine order types with 64 actions available. Half begin without storage. Stock can increase or decrease, the worksite can change, and the requested craft or a deposit can fail. The agents receive neither the case identifier nor any hidden count. These cases use the same simulator as fitting. They test combinations of skill choices.
- `controllerOnly` keeps the original General parameters, optimizer and memory and changes the controller. `weightsOnly` keeps the retrained state including its new memory and uses the original controller. `untrainedWithRules`, `t0WithRules` and `revision` share the new rules but start with different weights. `t0` and `general` are the original controls.
- For a negative control, 36 supplied orders fail every deposit. Require zero deposits and an early stop after three failed attempts. In recorded replay the original transition always advances history, including after a proposed stop. Counts of blocked choices do not represent repeated live runs.

The [test doubles](../tests/revision.test.ts) check blocked rays, actual arrival, a changed chest count, cancellation and retry positions. The [spectator comparison](#live-spectator-comparison) exercises movement and real containers together. Isolating movement requires a further test with identical action rules. [What we can conclude](CURRENT_STATE.md#delivery-revision)

## Offline training and evaluation

These commands run from the project root with Node.js and the existing private files. No command in this block launches a server, opens a client connection or requests an API key. The original study is frozen at its archived 111-case snapshot. The training input is `.learning/online-model.json`. The simulation and recorded-choice comparisons use `.learning/experiments/transfer-cbaPyT/`, including `pause-111/results.jsonl`.

```sh
npm run test:offline
npm run test:transfer-offline
npm run train:general
npm run test:general
```

1. The [offline tests](../tests/general.test.ts) check split isolation, feasible examples, inventory costs, hidden stock, receipt loss, failure flags, objective switches, invalid actions and repeatable training. These run alongside the existing retention, evidence and mock gameplay tests.
2. The [transfer simulation](../training/transfer-offline.ts) checks the original schedule against the saved manifest. It maps the 128 frozen entries to simplified courses and uses the saved arms. No development episode is re-scored. The output is [transfer-simulation.csv](../benchmark/results/offline/transfer-simulation.csv). Match `id` to the [paused transfer ledger](../benchmark/results/2026-12-13/transfer-111.csv) with `scored=true`. See the [disagreement counts](BENCHMARK.md#offline-check-of-the-paused-study).
3. The [trainer](../training/general.ts) reproduces four passes from T0, tests each snapshot on validation and saves the best in `.learning/general-model.json`. It accepts a matching checkpoint on repeat and refuses to overwrite a different one. [Training report](../benchmark/results/offline/training.json)
4. The [evaluator](../training/evaluate.ts) checks the hashes of both models and the generated training and validation sets. It runs frozen copies on new cases and compares choices on saved menus. It checks that model snapshots and source files stay unchanged. It writes `benchmark/results/offline/episodes.csv` locally. [Evaluation summary](../benchmark/results/offline/evaluation.json)

### Data split and scoring

The [curriculum](../training/curriculum.ts) draws coordinates, item types and quantities locally. The eight fitting tasks are berries, wooden axes, wooden pickaxes, logs, planks, sticks, crafting tables and chests. The eight conditions are fresh start, supplied inventory, stock added or removed during help, changed worksite, failed first deposit, no stations and an available dropped item. Every task is crossed with every condition. A seed identifies a generated case. Many cases share the same underlying layout rules.

| Split | Seeds | Wood | Cases | First quantity | Action limit |
| --- | --- | --- | ---: | ---: | ---: |
| Fit | 1000–1383 | Oak and spruce | 8 × 8 × 6 | 2–4 | 48 |
| Validation | 3000–3127 | Acacia | 8 × 8 × 2 | 4–5 | 48 |
| Primary | 5000–5647 | Birch and jungle | 9 × 9 × 8 | 5–7 | 64 or 80 for two orders |
| Combined stress | 7000–7071 | Cherry and mangrove | 9 × 8 pairs | 3–8 | 100 |

The primary split adds bread, a two-order sequence and a larger stock addition. A feasibility check found 22 initial cases where the demonstrator ran out of actions or could not replace removed bread. We supplied enough wheat for the replacement and set common primary budgets of 64 and 80 actions. All 648 then passed the feasibility check. The fix left the fitting data, validation data, selected weights and case count unchanged. The additional stress pairs came after the primary evaluation. Both members of a pair use identical seeds and materials. The retry member fails the first attempted deposit. Count a fault as triggered only if an attempt occurred.

The [workshop](../training/workshop.ts) provides a shuffled list of legal skills, visible inventory and the last inspected stock. It consumes finite materials. The destination is unknown until inspected and is invalidated on return from help or a change of order. A successful deposit moves one item. A handoff removes goods from inventory and records receipt separately. A lost handoff fails the joint score. The controller switches goals automatically and never feeds the final verdict to the learner.

Use `suite`, `policy`, `seed` and `condition` as the CSV key. There are 3,240 primary rows for T0, the candidate, the candidate with retrieval disabled, the candidate with recurrent carry disabled and the demonstrator. The 432 stress rows use T0, candidate and demonstrator. Keep the stress pairs separate from primary rates. A win requires exact stock for each order, resumption and full receipt for any help request, all within the budget. `extraCrafts` counts target recipes started when carried plus known stock already covers the current target. `wrongTools` counts wooden tool recipes that differ from the current objective. `pickups` records use of the optional drop. Completion can use another source.

### What the comparisons isolate

- `noRecall` removes direct lookup at choice time. The same weights retain all effects of rehearsal during fitting.
- `noHistory` starts every choice with zero recurrent activity. The simulator continues to supply recent-attempt flags, observed counts and the ordinary retry exclusion.
- The recorded-state comparison reproduces the original choice before scoring alternatives. It advances every policy with the recorded outcome, including help and cancellation. It scores only completed project choices. Never turn an alternative proposal into an inferred deposit or a win.

A skill step has no wall-clock duration. Distances are horizontal, exploration changes position, and an offered interaction succeeds unless a fault is specified. This omits pathfinding, collisions, line of sight, recipient motion, physics, server timing and ordinary gameplay controller overrides. Keep these results separate from the timed Survival tests below.

### Inspect a single failure

This example prints the score rank of each available storage action beside the winning skill. Seed 5401 starts with enough sticks. The first deposit fails, the guard excludes storage for the next six choices, and exploration still wins after storage is eligible. Substitute another seed from the primary rows to inspect a different episode.

```sh
node --input-type=module <<'JS'
import { createOnlineLearner, readOnlineCheckpoint } from './src/online-learner.ts'
import { runWorkshop } from './training/workshop.ts'
import { curriculum } from './training/curriculum.ts'
const model = createOnlineLearner(readOnlineCheckpoint('.learning/general-model.json'), { learn: false })
const { spec } = curriculum('test').find(l => l.spec.seed === 5401)
let step = 0
const result = runWorkshop(spec, c => {
  const allowed = c.candidates.filter(x => !x.failedRecently)
  const ranked = (allowed.length ? allowed : c.candidates)
    .map(x => ({ id: x.id, score: model.score(c, x) })).sort((a, b) => b.score - a.score)
  const rank = ranked.findIndex(x => x.id.startsWith('store_'))
  console.log(++step, ranked[0], rank < 0 ? 'no eligible store' : { rank: rank + 1, score: ranked[rank].score })
  return model.choose(c)
}, model.observe)
console.log(result)
JS
```

## What runs where

The runner binds a fresh Paper 1.21.11 server to `127.0.0.1:25567`, using the installed test server's binaries and accepted EULA. It creates a temporary flat world on Normal difficulty and discards it after shutdown. The co-play world on port 25566 is separate. Start from a setup that has already downloaded Paper's dependencies. Use a local Node.js installation with native TypeScript support, Java and the dependencies in the project lockfile.

The server sets up the course and applies interventions. The clients join in Survival, walk, gather items, use actual inventory windows and hand items to another player through drops. The scripted requester can walk toward the dropped log. No operator gives the bot resources or teleports it to a destination. These commands use only local policies. They require neither an observer nor an API key. The launcher runs each world sequentially. The full series can take several hours.

## What counts as a result

Every project trial starts when the agent is ready, the requester has walked to its assigned location, the target chest is empty and the requester has no oak logs. The timer allows 150 seconds. A player request for one oak log follows the first independently verified deposit of one project item. When the bot accepts, the fixture moves the berry patch or crafting table. A request, change or delivery cannot be assumed for a run that never reached that step.

Joint success requires all of the following before time expires.

1. The fixture changed and the bot emitted a project resumption event.
2. The server measured at least one oak log in the other player's inventory or hotbar.
3. The server measured at least six sweet berries or three requested wooden tools in the designated chest in the same sample as the receipt requirement.

The check uses the last sample inside the time limit. A later deposit during cleanup earns no credit. The runner samples periodically, so event times represent detection and include command latency. The project skill deposits one unit per action and stops when the known count reaches the target. Count exact final quantities separately. The agent cannot see the requester's server-side counts.

- Keep deadlines and agent stops in the denominator. Report infrastructure errors and cancellations separately. The transfer runner allows one fresh attempt on an infrastructure error. It retains both attempts and never retries a scored miss.
- Measure time to receipt from the request. Measure the controller's resume delay from help completion. Also measure time from help completion to the first server observation of stock above the interruption count after resuming. A resume event alone does not prove useful work.
- For timing, give the median among successes alongside a cost of 150 seconds for any miss. A fast failure cannot look like a speed improvement.
- An action failure is a failed skill reported by the bot. Separately count wrong tools, tools crafted when known inventory and stock already cover the order, and crafting or placing a table during a berry task. Successful mechanics can still waste resources. Extra production is the recorded acquisition after interruption above the amount still needed after accounting for already held items. In a berry run a single bush can yield several items, so surplus alone does not prove a bad choice.

## 1. Recheck the existing tasks

Use the three local policies on the same existing six task and seed combinations. Each trial starts from the same frozen model for its policy. The code rotates the order within each task. Use [the original courses](../benchmark/scenarios.ts) as regression checks. Seed 203 reproduces the authored course of development seed 101, and seed 202 couples a change to the axe recipe with a different placement. They cannot support a claim about independent new worlds.

```sh
node benchmark/run.ts --split evaluation --task berry_harvest --scenario berry_patch_moved \
  --policy online --policy learned --policy rule_based --record-training --port 25567
node benchmark/run.ts --split evaluation --task wooden_tools --scenario table_moved \
  --policy online --policy learned --policy rule_based --record-training --port 25567
```

Each run prints a new batch directory under `.benchmark/`. The `online` policy is the 1,704-parameter learner. The `learned` baseline is the earlier frozen neural ranker. The `rule_based` policy uses hand-coded priorities. All share the same action executor and help controller. Their internal retry logic differs.

## 2. Learn and reverse two associations in Survival

[Route schedule and execution](../benchmark/routes.ts) use four new worlds covering both assignments of the open corridor and both orderings of the cues. Each starts with a private copy of the original model. In the real world the player faces an east and a west corridor. A solid wall blocks one. The benchmark limits the offered skills to two 14-block exploration actions of equal reported distance and uses the project objective as the cue. The bot sees normal health and hunger. Its scorer receives no map, wall location, task number, reward label, prior attempt flag or answer. The navigation implementation can find an obstacle only when asked to execute the selected skill.

```sh
node benchmark/run.ts --study routes --port 25567
```

| Phase | Feedback trips | Frozen physical checks |
| --- | ---: | --- |
| Initial | 0 | A, B |
| Learn A | 8 | A |
| Learn B on the opposite side | 8 | A, B |
| Reverse A so both now agree | 8 | A, B |
| Reverse B so the answers differ again | 8 | A, B |

A and B stand for a berry order and a pickaxe order in counterbalanced order. The final pair requires the opposite answers from the original pair. An agent that always picks one side can satisfy only one of those two final checks.

Every trial starts with an ordinary return walk to the central block. The fixture verifies the origin, changes the wall if necessary and clears the learner's transient state. On learning trips the bot acts using its weights and direct retrieval, with the automatic retry exclusion disabled. It sees only the result of the executed skill and its usual observation after the action. Each update is saved. For each physical check, the runner reloads the saved file, empties the examples, disables learning and the retry exclusion, and executes the selected action. It withholds the check result from training. Paper separately checks the player's bounding box in the far part of the open corridor. Score **reaching the endpoint** separately from selecting the open direction.

There are 32 updates and nine frozen checks per world. Compare the same observations against the original weights, swapped candidate order, updated weights with direct retrieval, original weights with the current memory, and weights trained without replay on the identical feedback stream. These extra predictions are computed on logged states. Only the chosen action is executed. The cue is artificial and the two skills already exist. A win shows short-timescale action learning under controlled conditions.

### Follow-up after observing a reversal failure

The first route world ended with a failed memory-cleared probe even though the learner had recently walked the right way. This prompted a separate exploratory comparison on the same four courses. It is a test of that failure mode, with no claim of an independent discovery on new layouts.

```sh
node benchmark/run.ts --study routes --control-for routes-XXXXXX --port 25567
```

Replace the last argument after `--control-for` with the original study directory name. The follow-up loads its original starting model. It repeats the full 41 trips per world, this time **disabling replay of previous examples during the 32 updates**. The agent still reads and writes examples and chooses its own actions. A changed choice can produce a different learning trajectory. Replay also uses the same random generator that samples memory slots, so removing it can change which examples survive. Compare this with the no-replay calculation on the original fixed feedback stream.

After both reversals, the client makes four additional physical trips in the follow-up world. Test A and B with the original final checkpoint, then A and B with the independently trained control, reversing the model order on even seeds. These checkpoints retain their stored examples. The agent never learns from the probes. The audit verifies model hashes, chosen directions, counts of durable updates, every return to the start and every endpoint against Paper's `execute` responses. These 16 extra checks distinguish what a restored model can use from what it retains with the buffer emptied.

### Checking individual memories

For each of the 16 restored trips, [the audit](../benchmark/diagnostics.ts) reads the actual final model and the offered east and west choices. To expose the lookup coefficient for one memory slot, it creates a read-only copy with only that slot, retaining its features and temporarily assigning unit utility. The returned retrieval term is `0.3 × (1 − squared distance)` for a match and zero outside the cutoff. This detects even a stored utility of zero, which can still affect the average. No feedback is supplied. This probe changes no files and does not enter the gameplay score.

For each candidate, keep the closest three matches, breaking equal distances by array order. Multiply each coefficient by the **original** stored utility and divide by the number retained. Check the sum against the unmodified model's recall term and then check the total score, each within `1e-9`. The [ledger](../benchmark/results/2026-12-13/route-memory.csv) includes candidates with no match so the other side of a decision remains visible. Group by `seed`, `round` and `candidate`. Sum `contribution` across slots and read `weightScore`, `recallBonus` and `total` just once per group. The [worked example](MODEL.md#how-two-failures-changed-a-live-route) uses seed 701, round 43.

## 3. Measure task transfer and forgetting

[Transfer plan](../benchmark/transfer.ts) creates a complete schedule and hashes each setup, intervention and objective before launching the first trial. The script saves checkpoints for two separate runs starting at T0. Each run plays two development worlds per task. The first goes from berries to axes, the other from axes to berries. The agent updates from its own chosen actions during development. No demonstration labels are added. A checkpoint is saved after the first task (T1) and after the second (T2). Every bot process starts with empty short-term activity. The original model stays untouched.

```sh
node benchmark/run.ts --study transfer --port 25567
```

If the study stops cleanly partway through, use its printed directory name to continue. Replace the example suffix with the actual six characters. The runner checks the schedule, port and starting checkpoints, reconstructs development updates from feedback, and skips completed cases. An interrupted case begins again in a fresh world. Its incomplete experience stays out of later checkpoints.

```sh
node benchmark/run.ts --study transfer --resume-study transfer-XXXXXX --port 25567
```

Training uses seeds 302 and 304. Evaluation uses 402 and 404 in a southern layout and 406 and 408 in a northern layout. The two seeds within a family mirror the x coordinates. Both tasks are tested on each layout. All tool orders in this study ask for axes, so the recipe no longer depends on which side the chest is on. The model's original demonstrations contained pickaxes. The two recipes share a tool feature, a recipe system and a skill executor. Success on axes measures transfer within that interface.

After adaptation has finished, the runner plays the following 16 conditions on each of eight evaluation cases. It rotates condition order across cases. The original two T0 measurements estimate run-to-run variation. All condition comparisons use identical fixture commands within a case.

| Condition | Runs per case | What is held fixed |
| --- | ---: | --- |
| Rule baseline and earlier neural ranker | 2 | Existing local selectors and skills |
| T0 full and T0 without retrieval, each twice | 4 | Original trained model in fresh worlds |
| T1 full and T1 without retrieval, both orders | 4 | After the first task |
| T2 full and T2 without retrieval, both orders | 4 | After the second task |
| T2 trained without replay, both orders | 2 | Same observed feedback, tested without retrieval |

Total scheduled work is eight adaptive episodes and 128 frozen episodes. A full model keeps its examples. In the data, `weights` means an empty example buffer at evaluation, with the normal retry rule and within-episode recurrent activity still active. The stricter corridor checks clear those controls too. The `no-replay` model starts at the same T0 and omits rehearsal only during the new adaptation. It is trained on the executed feedback of the main learner. Direct recall is removed from both sides of this comparison. Its random draws for memory sampling can differ. It did not collect an independent gameplay history.

Keep the following comparisons separate.

- **Acquisition** compares T1 with T0 on the task just played. **Forward transfer** compares T1 with T0 on the other task.
- **Retention** compares T2 with T1 on the first task. Report which exact cases were lost or gained. A net zero can conceal both.
- **Second-task improvement** compares T2 with T1 on the second task. **Order effects** compare the two T2 checkpoints on the same cases.
- **Retrieval** compares full and empty memory at the same checkpoint. **Replay** compares T2 with and without rehearsal, both evaluated with empty memory. Do not attribute any difference between unmatched runs entirely to one algorithmic feature.

## 4. Isolate movement and interaction failures

The [free-play log](studies/OPEN_WORLD_SESSION.md) identified failures that could occur under any ranker. The following diagnostics use a separate temporary Paper fixture on port 25569. They do not train or load a model. Run them sequentially when the port is available. Each uses new Survival players, a normally enforced player inventory and a controlled flat test world. The fixtures build the terrain before measurement and remove their temporary worlds at the end.

```sh
node benchmark/shore.ts
node benchmark/reach.ts
```

### Riverbank

The [shore test](../benchmark/shore.ts) crosses two starting distances with east, north, west and south. Only one side can be used in a given layout. It alternates the original `playerHalfWidth=0.3` with `max(current, Math.fround(0.6) / 2 + 0.000001)`. The same controls are used in both variants. The player starts on a solid pad that becomes a two-block-deep pool. Paper must verify a wet Survival player before timing. Within six seconds the client must finish its swim grounded and dry. Paper then checks for air at the feet, sandstone directly beneath and the grounded flag. The client waits another 450 ms and requests a second check. Count every failed or timed-out case. Verify client `forcedMove` events separately from successful landings. [Audit](../benchmark/shore-evidence.ts) · [Paired data](../benchmark/results/2026-12-13/shore.csv)

### Reaching a block

The [inspection test](../benchmark/reach.ts) uses 11 accessible layouts and one sealed chest. Each layout is tried twice in alternating order. Both clients use the revised collision box. The original pathfinder uses `GoalLookAtBlock`. The experimental [center goal](../src/block-access.ts) predicts line of sight using the same eye point, 4.5-block reach and center ray as the action. Both must pass that final ray check and open the actual inventory window. A successful action must report exactly one oak log within ten seconds. Paper checks the chest before and after and the player must retain an empty inventory. Score sealed refusal separately from accessible successes. The inspection test can show better stopping positions. It cannot demonstrate faster completion of a project. [Trial data](../benchmark/results/2026-12-13/reach.csv)

### Recorded free play

The [normal world](../README.md#watch-cla-craft-in-a-normal-world) is an observational run on 25568. No assigned task, evaluator, time budget or scripted chest is present. `skill` outcomes advance the private model once each. Meals, swimming, retries and reconnects are separate. Calculate the count from `activity.jsonl` and reconcile with the saved update number. Record candidate lists in future versions before replaying score changes. A run with live controller revisions cannot estimate the isolated effect of adaptation.

The [saved endpoint check](../benchmark/results/2026-12-13/save-verification.json) used read-only NBT records after Paper shut down. The offline-mode identifier for `CLA_Craft` selects its own `playerdata` file. Compare the floored `Pos` vector, `playerGameType`, `Health`, `foodLevel` and inventory with the final completed skill. For the chest, take the position recorded by the placement action. Divide X and Z by 16 and round down to identify the chunk. Divide its coordinates by 32 and round down to identify the region. For this save, the location entry at `4 × ((chunkX & 31) + 32 × (chunkZ & 31))` identifies a zlib-compressed chunk. Read its `block_entities` entry for that exact X, Y, Z and count the items by ID. Compare with the sum of its successful deposits. Only the final state can be verified this way.

## Audit and reproduce the tables

The studies print output directories under `.learning/experiments/`. They are isolated from the normal development data loader. Use the actual directories printed by the runner. Omit `--control` when running only the original schedule. The example below expects shell variables that point to them. Choose an output directory for the generated reports.

```sh
node benchmark/review.ts --berries "$BERRIES" --tools "$TOOLS" \
  --routes "$ROUTES" --control "$CONTROL" --transfer "$TRANSFER" --shore "$SHORE" \
  --reach "$REACH" --open-world "$WORLD" --out "$OUTPUT"
```

The last three study inputs are optional. `--shore` checks the 16 bank trials against Paper. `--reach` validates both arms of each chest layout and the inventory samples. `--open-world` reads a stopped session, checks contiguous updates against the original model and rebuilds the recorded actions and every trainable parameter delta. The [session checks](../benchmark/session-evidence.ts) never start a server. Use only a private session that began from the same T0. The [evidence index](../benchmark/results/2026-12-13/README.md) includes exact paths for this run, the observation-specific records and a separate snapshot of the partial schedule. If a batch was interrupted, supply each original and continuation tool directory with a separate `--tools` flag. The review lists cancellations separately and checks that each case has exactly one scored outcome per policy.

The review rechecks the trial manifest, intervention, cutoff, in-budget stock and receipt, checkpoint hashes and all development updates. It rebuilds the checkpoints from the observed actions, including shutdown cancellations, and compares them with the live files. Scoring always uses only in-budget events. The runner also records the final cleanup inventory to help investigate late changes.

[Decision replay](../benchmark/diagnostics.ts) compares a fixed record of offered candidates under four changes. Remove direct retrieval, clear the running recurrent state, allow recent failures or remove the demonstration preference score. In each comparison all other recorded inputs stay the same, including observed recent-attempt flags. Direct help pickups bypass planning, so decision counts cover completed project actions only. The review checks whether unmodified frozen replay can reproduce the executed selection. A different winner demonstrates influence on the decision. Its unobserved outcome is unknown.

To compare prediction quality independently of which actor collected more difficult observations, replay the same rule and earlier-neural traces through each frozen checkpoint without direct retrieval. Include the actual actions from those traces and compare the first three linear heads with observed labels. Divide each sum of squared errors by its corresponding action count. The fourth head's evolving value target is model-dependent and is omitted from that comparison.

The design has few independent layouts. Repeated actions share a player, world, trajectory and policy. Mirrored worlds share geometry. Four route worlds and two new evaluation families cannot establish a general learning advantage or equivalence to a multimodal system. Report raw paired counts, reversals, failures and repeat variation.

For the separate retention check in `retention.csv`, keep only successful project choices of the rule baseline with at least two candidates on the new courses. Offer each observation independently to T0, T1, T2 and T2 without replay, disabling direct recall, transient history and the automatic retry exclusion. Count lost and gained matches with the demonstrator separately. A lower match rate can reflect another valid strategy. Use verified gameplay to judge task completion.

The `scores.csv` table contains completed frozen CLA-Craft project choices with at least two eligible candidates. Each row compares the selected action with the strongest other eligible one. Sum the signed contributions from failure, acquisition, deposit, credit, preference and direct recall. The sum must match the final margin within `1e-9`. Equal scores go to the earliest offered candidate. The `topTies` column counts all candidates sharing the top score, including the winner. The action favored without recall can differ from the final runner-up. Eligibility and alternative choices are shown separately.

The `tool-decisions.csv` ledger covers every completed frozen **CLA-Craft** project action on a tool order, including actions with a single eligible choice. Filter on `suite=transfer` to study axes on the new layouts. Each row uses inventory and the last observed stock **before** that action. `covered=true` requires known stock below the target and enough finished tools across inventory and stock. The row timestamp is the recorded outcome time. `success` describes the whole trial and `outcome` describes this one action.

To diagnose storage, first ask whether the skill was offered. Then check `storeExcluded`. When all choices have recent failures the fallback keeps all of them. Eligible ranks start at one and preserve offer order on ties. A blank rank means the skill was absent or excluded. An excluded skill can still have a raw score. Compare `selected` with `withoutGuard` on the same observation. The recipe columns use the required tool. `wrongRecipe` identifies a different wooden tool even if the attempted craft failed. These are observations shared within trials, so count affected trials separately.

The generated `explorer.html` opens locally in a browser with no network requests. It pairs trials by course and displays the first observed receipt, resumption, the next chest increase and failure categories. Its route view shows the executed attempts in chronological order. The trial detail includes a score comparison for the first retrieval change, or the first change from clearing history if retrieval never changed the winner. Otherwise it shows the first choice between eligible skills. This selects an illustrative event without using its observed success or failure. For axe trials, the detail reports when the agent already held enough tools and how often storage lost the ranking, was excluded or was attempted. With the follow-up study included, expand the final cue B check for the east and west scores and the evidence behind each retrieval term. All underlying measurements are also available in CSV files.
