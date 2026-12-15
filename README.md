# Minecraft research agent

[Current model state](CLA_CRAFT_CURRENT_STATE.md) · [Next steps](CLA_CRAFT_NEXT_STEPS.md) · [Architecture and training](cla-craft-model.md) · [Survival benchmark](CLA_CRAFT_BENCHMARK.md) · [Open-world observation](OPEN_WORLD_SESSION.md) · [Evidence](benchmark/results/2026-12-13/README.md) · [Reproduction](benchmark/PROTOCOL.md)

## Current research status

**15 December 2026 · [Navigation, retries and learned weights](CLA_CRAFT_BENCHMARK.md#navigation-retries-and-learned-weights).** In 42 scored fresh worlds, General finished 3/6 with the baseline controls, 5/6 with verified navigation alone and 6/6 with retries alone. With verified navigation and full rules, both weight sets finished 6/6. General’s weights averaged 59.44 seconds and the retrained weights averaged 61.50 seconds. One run per layout limits the comparison. [Reproduce the study](benchmark/PROTOCOL.md#isolating-navigation-retries-and-weights) · [Scores and exclusions](benchmark/results/2026-12-15/attribution/attempts.csv)

In the [earlier 12 spectator trials](CLA_CRAFT_BENCHMARK.md#live-delivery-comparison), T0 completed 2/3 orders and General completed 1/3. General with the revised controller and the retrained version each finished 3/3. Each variant played each known layout once. The result supports further testing of the controller. It leaves the value of retraining open.

The new training pass removes demonstrations that rewarded wandering after failed deposits. The revised controller retries the intended interaction from another position and limits repeated failures. On 108 reserved simulations, both General with the revised rules and the [retrained model](.learning/general-revised.json) completed 108 orders. General with the old rules completed 89. [Results and limitations](CLA_CRAFT_CURRENT_STATE.md#delivery-revision) · [Reproduce offline](benchmark/PROTOCOL.md#delivery-revision-offline)

In a [separate six-run Paper pilot](CLA_CRAFT_BENCHMARK.md#live-comparison-of-t0-and-general), T0 finished two of three orders and the original General checkpoint finished one. The default remains at 228 updates. The [Survival transfer study](CLA_CRAFT_BENCHMARK.md#multi-task-study) remains paused at 111/136. The pilot server has shut down. The remaining 25 trials require a separate live session using the original models. [Resume from trial 112](CLA_CRAFT_NEXT_STEPS.md#1-finish-the-paused-study)

The original course comparison, the route reversal studies and the movement checks are complete. On the original six courses CLA-Craft, the earlier neural policy and the rules each finished four. On the last route reversal, restoring the stored examples recovered all five misses across two learners. Across the 90 frozen CLA-Craft evaluations completed so far, the variants finished 42/42 berry orders and 16/48 axe orders. The [failure analysis](CLA_CRAFT_CURRENT_STATE.md#why-axe-orders-fail) distinguishes access, retry and ranking errors.

The saved open-world run recorded 256 completed skills and no deaths. The agent could leave the water after correcting the client collision box. It gathered spruce, made a pickaxe and axe, placed a chest and deposited supplies. [The session record](OPEN_WORLD_SESSION.md) separates the controller fixes from [changes in 1,704 learned weights](cla-craft-model.md#open-world-weight-changes).

The first bot connects to a separate Paper test world on `127.0.0.1:25566`. The test server and bot both bind or connect to the loopback address. The test world uses local usernames so the bot can log in without a second Java account.

## Train and evaluate without a server

From this working copy, use Node.js with native TypeScript support. The training command reads the local T0 checkpoint. The two evaluation commands also need the archived transfer study. All four commands run offline.

```sh
npm run test:offline
npm run test:transfer-offline
npm run train:general
npm run test:general
```

The trainer saves a separate `.learning/general-model.json` and refuses to replace a different candidate. The [training history](benchmark/results/offline/training.json) and [scores](benchmark/results/offline/evaluation.json) are separate from the [simulation of the earlier study](benchmark/results/offline/transfer-simulation.csv).

Links into `.learning/` and `.benchmark/` refer to private files on the experiment machine. The repository includes the study reports and selected evidence tables. Full parameter exports and per-case simulation files stay local. See the [protocol](benchmark/PROTOCOL.md#offline-training-and-evaluation) for the required inputs.

For the delivery revision, run `npm run train:revision` followed by `npm run test:revision`. The evaluation reads the six private pilot traces. The revised checkpoint activates its controller only when explicitly selected. These commands leave Paper off.

## Watch the benchmark

Run `npm run benchmark:spectate` and join `127.0.0.1:25570` in Minecraft Java. The camera follows each new agent through 12 timed trials. Press Shift to fly freely. The [spectator protocol](benchmark/PROTOCOL.md#live-spectator-comparison) covers the three local checkpoints, four variants and offline audit. The session uses its own temporary world and shuts down automatically.

## Watch CLA-Craft in a normal world

Run `node benchmark/open-world.ts` at the project root after installing the local server, accepting its EULA and supplying `.learning/online-model.json`. Each launch creates a fresh, normally generated Survival world on **127.0.0.1:25568**. The server is local to this computer and accepts offline usernames. The installed ViaVersion plugin is copied when available.

In Minecraft Java, open Multiplayer, choose Direct Connection and enter `127.0.0.1:25568`. The server puts visitors in Spectator mode and attaches their camera to `CLA_Craft`. Press Shift to detach and fly. If the bot respawns far away, rejoin to attach again. Use Ctrl+C in the launch terminal to save and close that world.

The [free-play client](src/free-play.ts) ranks currently available skills with the local online model. No project, coordinates, resource order, chat instruction or language-model call is supplied. The model interface requires an objective field, so a neutral `free_play` token fills it. Meals and emergency swimming take priority. The client also filters recently failed or repetitive skills, redundant equipment and visited exploration directions when alternatives exist. Normal deaths and drops remain enabled. This mode can explore and learn from consequences. It has no trained system for inventing a long-term project.

The [launcher](benchmark/open-world.ts) saves each world, its `activity.jsonl`, `current.json` and private `open-model.json` under `.learning/open-world/session-*/`. The original model, ordinary co-play server on port 25566 and scored experiments on port 25567 remain separate. The saved session `session-Wpkvpw` ended at 484 private updates. The launcher creates a new directory on every start. The [saved-state notes](OPEN_WORLD_SESSION.md#saved-state-and-restart-boundaries) explain what survives. The paired movement diagnostics use a short-lived server on port 25569. Stop other heavy local workloads when precise timing comparisons matter.

## Run Phase 1

1. Use Node.js 22.18 or newer and Java. Put the [Paper 1.21.11 server JAR](https://papermc.io/downloads/paper) in `test-server/paper.jar`.
2. Read the [Minecraft EULA](https://www.minecraft.net/en-us/eula). If you accept, put `eula=true` in `test-server/eula.txt`.
3. From the project directory, run `npm ci --ignore-scripts` to install dependencies, then run `npm run server` in one terminal. On first launch the script creates local `server.properties` from the tracked example.
4. Join `127.0.0.1:25566` with Minecraft Java 1.21.11. To use a newer Java client through 26.3, place [ViaVersion 5.12.3](https://github.com/ViaVersion/ViaVersion/releases/tag/5.12.3) in `test-server/plugins/` and restart Paper. Set `BOT_OWNER` in `.env` to your exact in-game username, then run `npm run bot` in a second terminal.
5. Near the bot, type `bot status`, then `bot follow`. Walk away a few blocks, check that it follows, then type `bot stop` and check that it stays put.

Use `Ctrl+C` to close the bot and type `stop` in the Paper console to save and shut down the test world.

## Run Phase 2

Add `OPENAI_API_KEY=...` to the ignored `.env` file alongside `BOT_OWNER`. Restart `npm run bot` after adding the key. The bot starts autoplay on joining. It uses the OpenAI Responses API with `gpt-6-luna` by default. Set `OPENAI_MODEL` in `.env` to override the model with another Responses model that supports Structured Outputs and `reasoning.effort=none`.

The bot can explore, gather wood, craft basic tools, and set up and stock its own supply chest. It sends nearby game observations, choices, and recent outcomes to the model. It prints actions and verified results in the bot console.

The test world uses **Survival on Normal difficulty**. The bot travels through ordinary player movement and requires Survival mode to stay connected. During a run, let it reach locations and acquire supplies through gameplay. Use standard respawn and item drops after death. Autoplay checks actual hunger and eats food from inventory, and can forage for berries, hunt for food, or craft bread when it has wheat.

Exploration, following, and deliveries all use the same movement controller. It sprints on suitable stretches, clears and lands on one-block steps, and recalculates the route when terrain changes or progress stalls. If safer routes are blocked, it can look for a short descent when it has enough health. Following and deliveries track the player's current position and look for an unobstructed approach.

- `bot status` shows its current goal or mode.
- `bot stop` pauses autoplay and stops movement.
- `bot auto` starts or resumes autoplay.
- `bot follow` pauses autoplay and follows you.

## Run Phase 3

Say `bot can you give me one spruce log` or `bot help bring me two planks` while the bot is working. The owner can ask for items from inventory or items the bot can gather or craft with its current skills. Stay close enough for the bot to see you. The bot walks over and drops what it can deliver beside you.

After helping, the bot returns to its previous worksite when it can walk there. It checks its inventory, crafting table, and own chest against its saved observations. If a location is out of range it reports that as unobserved. Repairs confirmed through gameplay are saved in `test-server/agent-repairs.json` for use in later sessions. `bot pause` or `bot stop` cancels the request and pauses gameplay. `bot resume` or `bot auto` continues the autonomous project.

## Phase 4 and 5 recovery benchmark

Each trial creates a fresh Paper world on `127.0.0.1:25567` and starts two regular Survival clients. The players walk, gather, craft, and transfer items without teleporting. The benchmark holds the time at noon and fixes the weather for matched runs.

| Task | Project | Task-specific interruption |
| --- | --- | --- |
| `wooden_tools` | Craft and stock three wooden tools in a designated chest. | `table_moved` relocates the crafting table. |
| `berry_harvest` | Harvest ripe sweet berries and stock six in the chest. | `berry_patch_moved` replaces the original patch with one on the other side of the course. |

Both tasks also support `unchanged`, `path_blocked`, and `stock_advanced`. After the bot deposits one item, it waits for the second client to send the standard chat request for one oak log. The runner verifies that first deposit and applies the condition after the bot accepts the request. All four policies receive the same scripted request.

- **Replan** resumes from current observations.
- **Checkpoint** also rechecks the saved worksite and inventory.
- **Checkpoint memory** can use verified repairs learned in development. Evaluation freezes that library and uses held-out layouts.
- **Rule-based** uses the same checkpoint recheck as **Checkpoint**, with a deterministic local action selector. It prioritizes checking and stocking the chest, uses available resources, and switches approaches after failures. It requires no API key or repair library.

Paper checks the actual chest contents and the requester's inventory to score both objectives before the trial deadline. Results include time to receive help, time to resume, average project decision latency, model calls, failed actions, deaths, and the quantity acquired above the minimum implied by the checkpoint. A single harvest can yield multiple berries, so some surplus is expected.

Use these commands when ready to start a live benchmark. The first runs the baseline by itself. The next two run a development case and the matched four-policy evaluation on a held-out seed.

```sh
npm run benchmark -- --split evaluation --task berry_harvest --seed 201 --scenario berry_patch_moved --policy rule_based
npm run benchmark -- --split development --task berry_harvest --seed 101 --scenario berry_patch_moved
npm run benchmark -- --split evaluation --task berry_harvest --seed 201 --scenario berry_patch_moved
```

The runner starts and stops a temporary Paper instance for each trial. The default development split collects repairs. Evaluation runs all four policies for each selected case, with their order rotated across cases. Omitting the task, seed, and scenario runs both tasks across the full split. Model-driven trials use the configured OpenAI key. The runner defaults to 150 seconds per trial and writes logs, event traces, results, and a repair snapshot under `.benchmark/`. The summary reports success counts per task and policy and compares matched cases where every selected policy has a scored outcome.

Add `--observer YourJavaUsername` to watch a local trial. The runner waits up to five minutes for that player at `127.0.0.1:25567` and sets their game mode to Spectator before starting the timer. It copies the test server's ViaVersion JAR into the temporary server when available.

See [benchmark results](BENCHMARK_RESULTS.md) for recorded trials and comparisons.

## Local recovery model training

Run `npm run test:offline` to verify training and action selection on synthetic decisions. It uses the bot's checkpoint loader and planner and cleans up its temporary checkpoints afterward.

Pass `--record-training` to record decisions in the isolated Paper benchmark. Each trial writes a `training.jsonl` file alongside its benchmark result. The capture includes the bot's inventory and observed stock before and after each action, available choices and distances, the selected action, and its outcome. It records both project and help decisions and keeps raw chat, usernames, and API keys out of the training data. Existing benchmark traces have fewer fields and need a fresh capture for training.

When live data collection is authorized, this records a single development case with the rule-based bot and then trains on any recorded development data under `.benchmark/`.

```sh
npm run benchmark -- --split development --task berry_harvest --seed 101 --scenario berry_patch_moved --policy rule_based --record-training
npm run train
```

The trainer runs offline with Node.js and writes a versioned neural-network checkpoint to `.learning/recovery-model.json`. It learns whether the chosen action was followed by useful progress within three decisions of the same project or help segment. Progress means acquiring the objective item, increasing stock, or verifying a previously unknown stock count. An observed action failure is a negative example. Cancelled decisions and windows that end too early to determine the outcome are skipped. The trainer uses chosen actions only and skips evaluation episodes and infrastructure failures.

Use `--input` with a capture file or batch directory to select what to train on. Repeat it to replay older episodes alongside new ones. `--resume` loads an existing checkpoint for another round of training. Use `--output` to keep the previous weights for comparison. The saved metrics describe the training data and loss. The benchmark reports gameplay outcomes separately.

```sh
npm run train -- --resume .learning/recovery-model.json --output .learning/recovery-model-next.json
```

### Run the learned policy

After training a checkpoint and when ready to start a live trial, select `--policy learned` in the benchmark. It defaults to `.learning/recovery-model.json`. Use `--checkpoint` to choose another checkpoint. The runner validates its schema and weights before starting Paper, copies the weights into the batch directory, and records their SHA-256 fingerprint in the results.

```sh
npm run benchmark -- --split evaluation --task berry_harvest --seed 201 --scenario berry_patch_moved --policy learned --policy rule_based
```

Repeat `--policy` to select comparison policies for the same cases. Use `--policy checkpoint` to include the OpenAI planner with the same worksite recheck. Learned trials use the benchmark's structured objectives and scripted chat request. The model ranks available project and help actions using the same features used in training. Hunger management and immediately reachable help items keep their usual priority. The bot keeps its weights fixed for the trial, and the learned policy requires no API key.

### Collect and learn from failed routes

Add `--probe-route north` (or another cardinal direction) to a recorded rule-based development run. The demonstrator tries that direction at most twice from spawn and returns to its normal policy after the first failure or the second attempt. The recorder marks probe actions in the gameplay transitions. Evaluation uses the ordinary fixture and policy.

```sh
npm run benchmark -- --split development --task berry_harvest --scenario berry_patch_moved --policy rule_based --record-training --probe-route north
npm run train -- --demonstrations --input .benchmark --output .learning/recovery-model.json
```

With `--demonstrations`, the trainer also learns to rank a successful rule-based choice above competing choices offered in the same observation. Deliberately probed actions contribute observed progress or failure labels only. At runtime the learned planner temporarily skips actions whose latest attempt failed in its six-action history when another choice is available. When every choice has a recent failure it ranks the full set again.

## Learning during play

The opt-in `online` policy learns from completed project and help actions in the local Survival benchmark. Ordinary `npm run bot`, the frozen `learned` policy and their checkpoints keep their previous behavior. The new policy uses the benchmark's explicit stock objective and scripted help request. It needs no API key.

### Offline checks

These commands leave Paper off. The first uses synthetic observations and a mocked game. The others use saved development captures. The retention report requires rule-based recordings for both tasks on seeds 101 and 102.

```sh
npm run test:offline
npm run test:retention
npm run test:retention -- --demonstrations
npm run train:online -- --demonstrations --output .learning/rebuilt-online.json
```

The trainer makes one pass through development episodes in file order. It ignores duplicate episode IDs, evaluation episodes, infrastructure failures, cancelled runs and cancelled actions. With `--demonstrations`, successful rule choices also teach relative preferences, excluding deliberate route probes. The default output is `.learning/online-model.json`. Repeat `--input` to specify recordings in order. Use `--resume FILE` with new recordings and `--output FILE` to keep the starting model. Resuming does not deduplicate recordings against earlier invocations.

See [the learner design and retention results](cla-craft-model.md#controlled-and-recorded-evidence) for how to interpret the tests.

### Live trials

The following commands start temporary Paper worlds. Run them only when ready for live play. Development starts with `.learning/online-model.json` if present or an empty model otherwise. An explicit `--online-checkpoint` must exist. Each development trial saves its own updated `online-model.json` inside its result directory, even without `--record-training`. Subsequent online trials in that batch inherit updates from scored runs. The input file stays unchanged.

```sh
npm run benchmark -- --split development --policy online --task berry_harvest --scenario berry_patch_moved --seed 101 --record-training
npm run benchmark -- --split evaluation --policy online --policy learned --task berry_harvest --scenario berry_patch_moved --seed 201
```

The evaluation example compares the two default checkpoints. To evaluate a particular development trial instead, add `--online-checkpoint` with that trial's file path. Evaluation requires an existing checkpoint, starts every trial from the same snapshot and checks that its hash stays unchanged. The network still tracks recent observations within a segment. Results include the starting and ending update counts and SHA-256 hashes.
