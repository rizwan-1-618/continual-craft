# Minecraft research agent

The first bot connects to a separate Paper test world on `127.0.0.1:25566`. The test server and bot both bind or connect to the loopback address. The test world uses local usernames so the bot can log in without a second Java account.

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

Pass `--record-training` to record decisions in the isolated Paper benchmark. Each trial writes a `training.jsonl` file alongside its benchmark result. The capture includes the bot's inventory and observed stock before and after each action, available choices and distances, the selected action, and its outcome. It records both project and help decisions and keeps raw chat, usernames, and API keys out of the training data. Existing benchmark traces have fewer fields and need a fresh capture for training.

When live data collection is authorized, this records a single development case with the rule-based bot and then trains on any recorded development data under `.benchmark/`.

```sh
npm run benchmark -- --split development --task berry_harvest --seed 101 --scenario berry_patch_moved --policy rule_based --record-training
npm run train
```

The trainer runs offline with Node.js and writes a versioned neural-network checkpoint to `.learning/recovery-model.json`. It learns whether the chosen action was followed by useful progress within three decisions of the same project or help segment. Progress means acquiring the objective item, increasing stock, or verifying a previously unknown stock count. An observed action failure is a negative example. Cancelled decisions and windows that end too early to determine the outcome are skipped. The trainer uses chosen actions only and skips evaluation episodes and infrastructure failures.

Use `--input` with a capture file or batch directory to select what to train on. Repeat it to replay older episodes alongside new ones. `--resume` loads an existing checkpoint for another round of training. Use `--output` to keep the previous weights for comparison. The saved metrics describe the training data and loss. Gameplay evaluation and using the learned checkpoint to choose actions are separate milestones.

```sh
npm run train -- --resume .learning/recovery-model.json --output .learning/recovery-model-next.json
```
