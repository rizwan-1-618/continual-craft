# Running Continual Craft

[Research overview](../README.md) · [Study protocol](PROTOCOL.md) · [Model internals](MODEL.md) · [Building experiments](studies/EXPERIMENTS.md)

Use the project root for all commands. The offline tests need Node.js 22.18 or newer with native TypeScript support and npm. Install the pinned dependencies once.

```sh
npm ci --ignore-scripts
npm run test:offline
```

For a first experiment, use **`online`** to train the 1,704-parameter CLA-Craft learner. The earlier `learned` policy uses a separate network. The interactive `npm run bot` client uses manual commands or an optional API planner. Neither of those modes loads an `online` checkpoint.

For the Python policy, see [Python V5 experiments](#python-v5-experiments). The V5 comparison and the original generalist study have separate result directories.

## Generalist training

The extra experiment needs Python 3.11 or newer and NumPy. It runs entirely offline after downloading the pinned Plancraft files on the first pass. The published run used Node 26.11.1, Python 3.14.7 and NumPy 2.5.2. From a checkout without private models, start with the fresh control.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install numpy
npm run experiment:generalist -- --fresh
```

This initializes a recipe-aware v3 and trains the added v4 head. The online base remains at its initial weights until it is adapted. For a direct reproduction of the measured comparison, use the original v3 source identified in [the model hashes](../benchmark/results/generalist/hashes.csv). The local command on the study machine is below.

```sh
npm run experiment:generalist -- --from .learning/experiments/building-LrWBlz/candidate.json --full
```

Use exactly one of `--fresh` and `--from PATH`. The first run downloads the dataset, license and repository archive into `.learning/data/plancraft/` and verifies SHA-256 digests. The driver reads JSON directly, trains three model families with three seeds, and uses validation to select a candidate. It prints the fresh output directory under `.learning/experiments/`. `candidate.json` is the loadable checkpoint. The individual `*.net.json` files contain only the offline weights. The driver compares independent inference scores and finite differences with the numerical gradient. No server or API key is used.

Add `--full` to evaluate the held-out sets, export the attribution controls, adapt the original and new model copies, test autonomous projects and train the isolated navigation, quantity and missing-source follow-ups. The latter exports `search-candidate.json`, `v3-search.json` and an exploratory `combined.json`. Reports stay in the run's `reports/` directory. The [generalist log](studies/GENERALIST.md) explains which studies use private starting weights, which reuse an examined split, what the numbers mean and why a fresh control can differ. To check two reports, use `diff -qr path/to/reports benchmark/results/generalist`.

The full driver runs a final lineage and totals check. To verify an existing full run, use `python3 training/generalist/audit.py path/to/run`. To audit the study files on the original machine, use `python3 -B training/generalist/audit.py .learning/experiments/generalist-ISiJ0r benchmark/results/generalist`. The first twelve reports matched on a clean reproduction. The subsequent missing-source and hybrid diagnostics have their own exports. Some NumPy builds emitted arithmetic warnings during matrix multiplication. The trainer explicitly checks every product for non-finite output and stops on an invalid result. Keep the independent numerical checks enabled.

### Compare a missing-source order offline

Each model receives the same shuffled menu generator, initial inventory and hidden patch schedule. The command accepts any number of checkpoints. Add `--trace` for a table of inventory changes, eligible counts and contributions to each chosen score. This is a frozen simulator run.

```sh
run=.learning/experiments/generalist-ISiJ0r
npm run demo:generalist -- --task book --condition search-3 \
  --checkpoint "$run/candidate.json" \
  --checkpoint "$run/search-candidate.json" \
  --checkpoint "$run/v3-search.json"
```

Replace `run` with a full experiment directory when reproducing the study. Try `--task paper --condition search-4` or `--task orange_dye --condition setup`. Search conditions reveal a new patch after one to four exploration actions in any direction. Use `--variant 0`, `1` or `2` to select the scenario seed. The two defective bookshelf fixtures use their corrected supplies in this demo. The aggregate study retains the original cases.

### Optional field trial

This command **starts a local Paper world** after the setup below. It was not used in the offline study. Use a disposable world. The production option permits harvesting mature plants, top cane, flowers and pumpkins. It does not replant crops or dig sand. Some projects require supplied materials. The observation launcher uses a private checkpoint copy.

```sh
npm run observe -- --projects --production --frozen --duration 300 --online-checkpoint .learning/experiments/generalist-ISiJ0r/v3-search.json
```

Supply the path printed by your own run when working elsewhere. `--production` requires `--projects` and a recipe-aware v3 or v4 checkpoint. For the larger control, use `search-candidate.json`. The optional `--bounded-search` flag rotates tried headings and ends unproductive searches after six moves. It can abandon reachable but distant resources. Keep it off when measuring independent model choices. The default launcher retains its existing options. The separate route scorer needs an experimental site and discovery signal and is unavailable in the live launcher.

## Local Paper setup

Skip this section for offline tests. The templates bind the server to `127.0.0.1` and allow local usernames. Keep them on the loopback address.

1. Install Java compatible with Paper 1.21.11 and place the [Paper server JAR](https://papermc.io/downloads/paper) at `test-server/paper.jar`.
2. Read the [Minecraft EULA](https://www.minecraft.net/en-us/eula). If you accept, put `eula=true` in `test-server/eula.txt`.
3. Run `npm run server` once. The script creates `server.properties` from the tracked example. Let Paper finish its initial downloads and startup. Type `stop` in the Paper console to save and close it. The isolated benchmark copies the local runtime and caches into its own directory.

## Train your first CLA-Craft checkpoint

Start in a fresh clone after the local setup. These commands need no API key. The first and last commands each start a temporary Paper world. The middle command trains offline on completed development recordings under `.benchmark/`.

```sh
npm run benchmark -- --split development --task berry_harvest --seed 101 --scenario berry_patch_moved --policy rule_based --record-training
npm run train:online -- --demonstrations --output .learning/online-model.json
npm run benchmark -- --split evaluation --task berry_harvest --seed 201 --scenario berry_patch_moved --policy online --online-checkpoint .learning/online-model.json
```

This example trains on one order and checks a second layout with learning frozen. It produces your own checkpoint. The research runs used a longer training stream. If you already have a checkpoint, choose a new output path and pass it to `--online-checkpoint`. To limit training to one batch, pass its directory with `--input` to the trainer.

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

See [the learner design and retention results](MODEL.md#controlled-and-recorded-evidence) for how to interpret the tests.

### Live trials

The following commands start temporary Paper worlds. Run them only when ready for live play. Development starts with `.learning/online-model.json` if present or an empty model otherwise. An explicit `--online-checkpoint` must exist. Each development trial saves its own updated `online-model.json` inside its result directory, even without `--record-training`. Subsequent online trials in that batch inherit updates from scored runs. The input file stays unchanged.

```sh
npm run benchmark -- --split development --policy online --task berry_harvest --scenario berry_patch_moved --seed 101 --record-training
npm run benchmark -- --split evaluation --policy online --policy learned --task berry_harvest --scenario berry_patch_moved --seed 201
```

The evaluation example compares the two default checkpoints. To evaluate a particular development trial instead, add `--online-checkpoint` with that trial's file path. Evaluation requires an existing checkpoint, starts every trial from the same snapshot and checks that its hash stays unchanged. The network still tracks recent observations within a segment. Results include the starting and ending update counts and SHA-256 hashes.

## Watch CLA-Craft in a normal world

Run `node benchmark/open-world.ts` at the project root after installing the local server, accepting its EULA and supplying `.learning/online-model.json`. Each launch creates a fresh, normally generated Survival world on **127.0.0.1:25568**. The server is local to this computer and accepts offline usernames. The installed ViaVersion plugin is copied when available.

In Minecraft Java, open Multiplayer, choose Direct Connection and enter `127.0.0.1:25568`. The server puts visitors in Spectator mode and attaches their camera to `CLA_Craft`. Press Shift to detach and fly. If the bot respawns far away, rejoin to attach again. Use Ctrl+C in the launch terminal to save and close that world.

The [free-play client](../src/free-play.ts) ranks currently available skills with the local online model. No project, coordinates, resource order, chat instruction or language-model call is supplied. The model interface requires an objective field, so a neutral `free_play` token fills it. Meals and emergency swimming take priority. The client also filters recently failed or repetitive skills, redundant equipment and visited exploration directions when alternatives exist. Normal deaths and drops remain enabled. This mode can explore and learn from consequences. It has no trained system for inventing a long-term project.

The [launcher](../benchmark/open-world.ts) saves each world, its `activity.jsonl`, `current.json` and private `open-model.json` under `.learning/open-world/session-*/`. The original model, ordinary co-play server on port 25566 and scored experiments on port 25567 remain separate. The saved session `session-Wpkvpw` ended at 484 private updates. The launcher creates a new directory on every start. The [saved-state notes](studies/OPEN_WORLD_SESSION.md#saved-state-and-restart-boundaries) explain what survives. The paired movement diagnostics use a short-lived server on port 25569. Stop other heavy local workloads when precise timing comparisons matter.

## Archived experiments

The named checkpoints and raw session directories used by the original studies are local to the experiment machine. References to `.learning/` and `.benchmark/` in archived reports point to these inputs. The repository contains the code, study reports and selected evidence tables. Full parameter exports and per-case simulation dumps stay local.

### Offline training and evaluation

The General trainer reads the original T0 checkpoint. The two evaluation commands also need the archived transfer study. See the [input requirements](PROTOCOL.md#offline-training-and-evaluation).

```sh
npm run test:transfer-offline
npm run train:general
npm run test:general
```

The trainer saves a separate `.learning/general-model.json` and refuses to replace a different candidate. The [training history](../benchmark/results/offline/training.json) and [scores](../benchmark/results/offline/evaluation.json) are separate from the [simulation of the earlier study](../benchmark/results/offline/transfer-simulation.csv).

For the delivery revision, run `npm run train:revision` followed by `npm run test:revision`. The evaluation reads the six private pilot traces. The revised checkpoint activates its controller only when explicitly selected. These commands leave Paper off.

### Watch the benchmark

For the [paired V5.1 Survival study](studies/V51-SURVIVAL.md), the following command starts a separate local server at `127.0.0.1:25570`. Open Minecraft Java 1.21.11 on this machine and use Direct Connection. A viewer can join at any point. The server switches viewers to spectator mode and attaches their camera at the beginning of each trial. Press Shift to detach. The schedule proceeds automatically and the server closes after the last trial.

```sh
base=.learning/experiments/generalist-ISiJ0r/v3-search.json
v5=.learning/experiments/v5-Iv1W4S/selected.json
v51=.learning/experiments/v51-JqjyuW/candidate.json
npm run benchmark:spectate -- --v51 "$base" "$v5" "$v51"
```

Use the session folder printed at startup to replay recorded decisions offline. Replace the example path with that folder. Omit the last argument to inspect completed trials while the session is still running. Supply a separate output folder for a complete audit after shutdown.

```sh
session=.benchmark/spectator-Yfk0rP
node benchmark/v51-live-audit.ts "$session" "$v5" "$v51" "$session/report"
```

For the separate two-run axe check use `--v51-handoff` in place of `--v51`. This reverses the model order on course 308 and adds passive pickup diagnostics. Audit the new session in the same way as the primary run. Its report is `handoff.json`.

Use `--v51-fix` in place of `--v51` to test the original and revised delivery skill on the same frozen V5.1 checkpoint. This runs eight paired trials and writes `delivery-fix.json` when audited with an output directory. The V5 checkpoint is used for replay only. The original comparison and axe follow-up retain their original delivery code.

Run `node benchmark/handoff.ts` separately when port 25570 is free to compare 24 throws to a stationary player. The script creates a temporary Paper world, prints its output directory and saves the server counts in `stationary.json`. Use `node benchmark/handoff.ts --reverse` for the opposite order within each pair. Both commands use the current short-range correction in the revised arm. The first archived set used a fixed 0.15-block aim point. Neither a model nor a checkpoint is needed for this skill test.

Ordinary `npm run bot` sessions use the revised throw. For a custom online field evaluation add `--precise-handoff` to `npm run benchmark -- --policy online ...`. It includes protection of the outgoing stack. Archived studies keep their previous behavior.

With the original T0, General and revised checkpoints available, run `npm run benchmark:spectate` and join `127.0.0.1:25570` in Minecraft Java. The camera follows each new agent through 12 timed trials. Press Shift to fly freely. The [spectator protocol](PROTOCOL.md#live-spectator-comparison) covers the four variants and offline audit. The session uses its own temporary world and shuts down automatically.

## Interactive co-play

After [local setup](#local-paper-setup), run `npm run server` and join `127.0.0.1:25566` with Minecraft Java 1.21.11. Set `BOT_OWNER` in `.env` to your exact in-game username, then run `npm run bot` in a second terminal. Near the bot, type `bot status`, then `bot follow`. Walk away a few blocks and type `bot stop` to check that it stays put.

Use `Ctrl+C` to close the bot and type `stop` in the Paper console to save and shut down the test world.

### Optional API planner

Add `OPENAI_API_KEY` to the ignored `.env` file alongside `BOT_OWNER`. Set `OPENAI_MODEL` to a Responses model available to your account that supports Structured Outputs and `reasoning.effort=none`. Restart `npm run bot` after adding the key. The bot starts autoplay on joining.

The bot can explore, gather wood, craft basic tools, and set up and stock its own supply chest. It sends nearby game observations, choices, and recent outcomes to the model. It prints actions and verified results in the bot console.

The test world uses **Survival on Normal difficulty**. The bot travels through ordinary player movement and requires Survival mode to stay connected. During a run, let it reach locations and acquire supplies through gameplay. Use standard respawn and item drops after death. Autoplay checks actual hunger and eats food from inventory, and can forage for berries, hunt for food, or craft bread when it has wheat.

Exploration, following, and deliveries all use the same movement controller. It sprints on suitable stretches, clears and lands on one-block steps, and recalculates the route when terrain changes or progress stalls. If safer routes are blocked, it can look for a short descent when it has enough health. Following and deliveries track the player's current position and look for an unobstructed approach.

- `bot status` shows its current goal or mode.
- `bot stop` pauses autoplay and stops movement.
- `bot auto` starts or resumes autoplay.
- `bot follow` pauses autoplay and follows you.

### Help requests

Say `bot can you give me one spruce log` or `bot help bring me two planks` while the bot is working. The owner can ask for items from inventory or items the bot can gather or craft with its current skills. Stay close enough for the bot to see you. The bot walks over and drops what it can deliver beside you.

After helping, the bot returns to its previous worksite when it can walk there. It checks its inventory, crafting table, and own chest against its saved observations. If a location is out of range it reports that as unobserved. Repairs confirmed through gameplay are saved in `test-server/agent-repairs.json` for use in later sessions. `bot pause` or `bot stop` cancels the request and pauses gameplay. `bot resume` or `bot auto` continues the autonomous project.

## Recovery benchmark

Each trial creates a fresh Paper world on `127.0.0.1:25567` and starts two regular Survival clients. The players walk, gather, craft, and transfer items without teleporting. The benchmark holds the time at noon and fixes the weather for matched runs.

| Task | Project | Task-specific interruption |
| --- | --- | --- |
| `wooden_tools` | Craft and stock three wooden tools in a designated chest. | `table_moved` relocates the crafting table. |
| `berry_harvest` | Harvest ripe sweet berries and stock six in the chest. | `berry_patch_moved` replaces the original patch with one on the other side of the course. |

Both tasks also support `unchanged`, `path_blocked`, and `stock_advanced`. After the bot deposits one item, it waits for the second client to send the standard chat request for one oak log. The runner verifies that first deposit and applies the condition after the bot accepts the request. The four original policies receive the same scripted request.

- **Replan** resumes from current observations.
- **Checkpoint** also rechecks the saved worksite and inventory.
- **Checkpoint memory** can use verified repairs learned in development. Evaluation freezes that library and uses held-out layouts.
- **Rule-based** uses the same checkpoint recheck as **Checkpoint**, with a deterministic local action selector. It prioritizes checking and stocking the chest, uses available resources, and switches approaches after failures. It requires no API key or repair library.

Paper checks the actual chest contents and the requester's inventory to score both objectives before the trial deadline. Results include time to receive help, time to resume, average project decision latency, model calls, failed actions, deaths, and the quantity acquired above the minimum implied by the checkpoint. A single harvest can yield multiple berries, so some surplus is expected.

Use these commands when ready to start a live benchmark. The first runs the rule-based baseline by itself. The remaining commands require an API key. The next two run a development case and the matched four-policy evaluation on a held-out seed.

```sh
npm run benchmark -- --split evaluation --task berry_harvest --seed 201 --scenario berry_patch_moved --policy rule_based
npm run benchmark -- --split development --task berry_harvest --seed 101 --scenario berry_patch_moved
npm run benchmark -- --split evaluation --task berry_harvest --seed 201 --scenario berry_patch_moved
```

The runner starts and stops a temporary Paper instance for each trial. The default development split collects repairs. Evaluation runs all four policies for each selected case, with their order rotated across cases. Omitting the task, seed, and scenario runs both tasks across the full split. Model-driven trials use the configured OpenAI key. The runner defaults to 150 seconds per trial and writes logs, event traces, results, and a repair snapshot under `.benchmark/`. The summary reports success counts per task and policy and compares matched cases where every selected policy has a scored outcome.

Add `--observer YourJavaUsername` to watch a local trial. The runner waits up to five minutes for that player at `127.0.0.1:25567` and sets their game mode to Spectator before starting the timer. It copies the test server's ViaVersion JAR into the temporary server when available.

See [benchmark results](studies/BENCHMARK_RESULTS.md) for recorded trials and comparisons.

## Earlier recovery model

Run `npm run test:offline` to verify training and action selection on synthetic decisions. It uses the bot's checkpoint loader and planner and cleans up its temporary checkpoints afterward.

Pass `--record-training` to record decisions in the isolated Paper benchmark. Each trial writes a `training.jsonl` file alongside its benchmark result. The capture includes the bot's inventory and observed stock before and after each action, available choices and distances, the selected action, and its outcome. It records both project and help decisions and keeps raw chat, usernames, and API keys out of the training data. Existing benchmark traces have fewer fields and need a fresh capture for training.

This records a single development case with the rule-based bot and then trains on any recorded development data under `.benchmark/`.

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

## Python V5 experiments

Use Python 3.12 for the pinned V5 environment. The [generalist training](#generalist-training) command above with `--full` produces the required V3, V4, training menus and feature list. A fresh run has different initial weights. The commands below use the measured local source. Substitute the path printed by your own full run when necessary. The output directory must be new.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r agent/requirements.txt
base=.learning/experiments/generalist-ISiJ0r
out=$(mktemp -d .learning/experiments/v5-XXXXXX)
node training/v5-data.ts "$out"
.venv/bin/python agent/studies/scale.py "$base" "$out"
.venv/bin/python agent/studies/scale.py "$base" "$out" --devices
node training/v5-parity.ts "$base" "$out"
.venv/bin/python agent/tests/test_memory.py
npm run test:v5 -- "$out"
node training/v5-workshop.ts "$base" "$out" v3 v4 90 268 400 660
width=$(node -p "require('./$out/scaling.json').selected")
node training/v5-workshop.ts "$base" "$out" --full "$width" v3 v4
node training/v5-challenge.ts "$base" "$out" v5 v3 v4
node training/v5-stream.ts "$base" "$out"
.venv/bin/python agent/studies/study.py "$base" "$out"
node training/v5-workshop.ts "$base" "$out" protected unprotected
.venv/bin/python agent/studies/report.py "$base" "$out" "$out/reports"
```

The first fit runs on CPU. `--devices` runs a separate timing comparison and includes Apple MPS only if PyTorch detects it. The bridge uses `.venv/bin/python` by default. Set `CRAFT_PYTHON` to another compatible interpreter if needed. The numbers in the workshop command are first-layer widths. `selected.json` is the lowest validation loss head. V5 always needs both a V3 base and a head. [V5.md](studies/V5.md) gives results, file locations and caveats.

### Matched Survival trials

Requires a configured local Paper server installation and accepted EULA as described above. These commands start a temporary server on `127.0.0.1:25579` for each of six trials and then run two independent V5 checks of delayed crafting feedback. Keep the output directory separate from other runs. The audit and report commands work with servers stopped.

```sh
npm run benchmark:v5 -- "$base" "$out" v3 v4 v5
npm run benchmark:audit-v5 -- "$out"
npm run benchmark:v5 -- "$base" "$out" --confirm v5
npm run benchmark:audit-v5 -- "$out" --confirm
.venv/bin/python agent/studies/report.py "$base" "$out" "$out/reports"
```

### Optional open-world Python policy

Use the existing private model locally or set `out` to your own run. This is a distinct observation session on `127.0.0.1:25568`. The example starts frozen. Omit `--frozen` to learn on a session copy. The source files stay unchanged. Use `--python` without `--python-head` to run the V3 or V4 Python port with its corresponding checkpoint. Use neither flag for the original TypeScript runtime.

```sh
base=.learning/experiments/generalist-ISiJ0r
out=.learning/experiments/v5-Iv1W4S
npm run observe -- --projects --production --duration 180 --frozen \
  --online-checkpoint "$base/v3-search.json" --python-head "$out/selected.json"
```

After shutdown run `npm run observe:audit -- session-XXXXXX` with the printed session name. It checks action scores, eligibility, inventory evidence, the base and the extra network. The parameter counts in the legacy session summary cover the base only. The V5 head is checked separately by replay and fingerprint. The launcher exits on a Python session error instead of restarting from a possibly incomplete checkpoint pair.

## V5.1 training and compatibility

Start with the V5 Python environment, a full generalist run and the corresponding V5 experiment as described above. The V5 directory must contain its validation menus, scaling report, selected model, stream, probes and `full-660.json`. The study used the selected width of 660. These commands run offline against the existing local data. Each new fit needs a new output folder.

```sh
base=.learning/experiments/generalist-ISiJ0r
old=.learning/experiments/v5-Iv1W4S
out=$(mktemp -d .learning/experiments/v51-XXXXXX)
node training/v51-data.ts "$out"
.venv/bin/python agent/studies/train_temporal.py "$base" "$old" "$out"
node training/v5-parity.ts "$base" "$out"
node training/v5-workshop.ts "$base" "$out" --full selected
node training/v5-challenge.ts "$base" "$out" v5
node training/v51-inventory.ts "$base" "$old" "$out" raw
node training/v51-inventory.ts "$base" "$old" "$out" calibrate
node training/v51-inventory.ts "$base" "$old" "$out" guarded
.venv/bin/python agent/studies/check_temporal.py "$base" "$old" "$out"
node training/v51-probes.ts "$out"
.venv/bin/python agent/studies/four.py "$base" "$old" "$out"
node training/v5-workshop.ts "$base" "$out" candidate
npm run test:v5 -- "$out" --candidate
.venv/bin/python -m unittest discover -s agent/tests
npm run test:offline
.venv/bin/python agent/studies/report_temporal.py "$old" "$out" "$out/study.json"
```

The challenge runner calls its Python arm `v5` and loads `selected.json` from the supplied directory. Here that file is the raw V5.1 fit. `calibrated.json` adds the inventory strength. `candidate.json` also reduces the prior direction preference when site evidence exists. `adapted-base.json` and `adapted-head.json` are a separate checkpoint pair from the training replay. Keep the files paired.

To use the final candidate with the optional Python launcher, substitute `--python-head "$out/candidate.json"` and keep `--online-checkpoint "$base/v3-search.json"`. The measured local value of `out` is `.learning/experiments/v51-JqjyuW`. Use the [V5.1 report](studies/V51.md) to distinguish simulated tests from live results.

## Continual learning regression checks

Run from the project root with the V5 and V5.1 training artifacts available, including the saved stream, validation events and four-exit probes. Use your own experiment folders if the local paths differ.

```sh
base=.learning/experiments/generalist-ISiJ0r
v5=.learning/experiments/v5-Iv1W4S
v51=.learning/experiments/v51-JqjyuW
npm run test:offline
npm run test:continual -- "$base" "$v5" "$v51"
```

The second command runs Python unit tests, worker restart and replay checks, V3/V4 parity, and two V5.1 comparisons. Each run creates a fresh `.benchmark/continual-*` directory. Compare `mask-retention.json` and `route-recheck.json` with [the reference study](studies/V51-RELIABILITY.md). The runner uses `.venv/bin/python` unless `CRAFT_PYTHON` is set. It starts no server and writes no learned weights into the input folders.

## V5.2 offline experiments

Run from the repository root with the V5.1 training artifacts and Python environment in place. The paths below use the local study folders. The recorded candidate lives in `.learning/experiments/v52-c3FcZt/candidate.json`. This sequence creates a fresh output directory and leaves that candidate intact.

```sh
set -e
base=.learning/experiments/generalist-ISiJ0r
v5=.learning/experiments/v5-Iv1W4S
v51=.learning/experiments/v51-JqjyuW
out=$(mktemp -d .learning/experiments/v52-XXXXXX)
py=.venv/bin/python
"$py" -B agent/studies/train_sequence.py "$v51/candidate.json" "$out"
node training/v5-check.ts "$out" --candidate
node training/v5-workshop.ts "$base" "$out" --full candidate
"$py" -B agent/studies/sequence_eval.py "$base/v3-search.json" "$v51/candidate.json" "$v51/four.json" "$out"
"$py" -B agent/studies/sequence_eval.py "$base/v3-search.json" "$v51/candidate.json" "$v51/four.json" "$out" --belief
"$py" -B agent/studies/check_rehearsal.py "$base/v3-search.json" "$v5" "$v51" "$out"
node training/v52-search.ts > "$out/search-probes.jsonl"
"$py" -B agent/studies/interference.py "$base/v3-search.json" "$v5" "$v51" "$out"
```

The first route run saves `routes.json`. The `--belief` run creates separate in-memory configurations and saves `belief.json`. It leaves `candidate.json` unchanged. The component diagnostic uses `boundary.json` from the rehearsal run. See [V5.2 results and limitations](studies/V52.md). All commands above run offline.

## V5.2 Paper tests

Use the [local Paper setup](#local-paper-setup) and the Python environment for [V5.2](#v52-offline-experiments). The tests use temporary local Survival worlds with offline usernames. The order test uses port 25570. The route test and its separate control each use port 25571, so finish the first route run before launching the control. Each server stops automatically. For timing studies run one server at a time.

```sh
base=.learning/experiments/generalist-ISiJ0r/v3-search.json
parent=.learning/experiments/v51-JqjyuW/candidate.json
candidate=.learning/experiments/v52-c3FcZt/candidate.json
node benchmark/spectate.ts --v52 "$base" "$parent" "$candidate"
# Optional paired repeat of the axe course
node benchmark/spectate.ts --v52-axe "$base" "$parent" "$candidate"
node benchmark/v52-routes.ts "$base" "$parent" "$candidate"
node benchmark/v52-routes.ts "$base" "$parent" "$candidate" --no-recall
```

Use the printed session directories in place of the paths below. The checks run offline. Each replay requires the original model files. The permutation study reuses the route menus and changes which compass directions have logs. Its outcomes are simulated.

```sh
orders=.benchmark/spectator-0zyewp
axe_session=.benchmark/spectator-UntCKY
routes=.benchmark/routes52-SSiEnf
control=.benchmark/routes52-P8YZwG
node benchmark/v51-live-audit.ts "$orders" "$parent" "$candidate" "$orders/report"
node benchmark/v51-live-audit.ts "$axe_session" "$parent" "$candidate" "$axe_session/report"
py=.venv/bin/python
"$py" -B agent/studies/check_live_routes.py "$routes" "$base" "$parent" "$candidate"
"$py" -B agent/studies/check_live_routes.py "$control" "$base" "$parent" "$candidate"
"$py" -B agent/studies/check_live_routes.py "$routes" "$base" "$parent" "$candidate" --simulate
```

The [live report](studies/V52-LIVE.md) explains the difference between the frozen order test and adaptive route test. The route test keeps learning in the worker process. It saves measurements and a private pooled configuration while preserving the input checkpoints.

## V5.3 route filter

The [V5.3 study](studies/V53.md#how-to-build-and-test-it) has the complete build, offline evaluation, live Paper test and audit commands. The short version, from the repository root:

```sh
base=.learning/experiments/generalist-ISiJ0r/v3-search.json
v51=.learning/experiments/v51-JqjyuW
v52=.learning/experiments/v52-c3FcZt/candidate.json
out=$(mktemp -d .learning/experiments/v53-XXXXXX)
npm run v53:build -- "$v51/candidate.json" "$out/candidate.json"
node training/v5-check.ts "$out" --candidate
npm run v53:eval -- "$base" "$v51/candidate.json" "$v52" "$v51/four.json" "$out/routes.json"
npm run v53:live -- "$base" "$v51/candidate.json" "$v52" --v53 "$out/candidate.json"
```
