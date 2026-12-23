# CLA-Craft in an open world

**13 December 2026 · 19:12:55–19:44:35 IST · Paper 1.21.11 · Survival, Normal difficulty**

The agent first wandered around a river, ate berries and repeatedly jumped against a bank. After a client collision fix it climbed out, walked into a spruce forest, crafted tools and stocked a chest. **The bank fix was a change to movement code.** The model selected skills before and after the change. We measured those two effects separately.

[Architecture and training](../MODEL.md) · [Benchmark review](../BENCHMARK.md) · [Action log](../../benchmark/results/2026-12-13/free-play.csv) · [Weight changes](../MODEL.md#open-world-weight-changes)

## What the observer saw

The [launcher](../../benchmark/open-world.ts) created a normal world on `127.0.0.1:25568` with structures, ordinary weather, time, damage, drops and hunger. Visitors watched in Spectator mode. Only the spectator camera was moved to the agent. The player `CLA_Craft` walked, swam, dug and crafted using Survival controls. The model was the local 1,704-parameter CLA-Craft experiment. Constructor's CLA-1 was the research reference.

The [free-play client](../../src/free-play.ts) accepted no player instructions. It filled the required objective field with `free_play`, quantity 1. No real item matches that token. The controller supplied candidate skills and two automatic behaviors, meals and recovery from water. It never sent a project, a resource order or destination coordinates to the model. The ranker is deterministic given the same candidate list, history and weights. A lack of a long-term objective can still make its movement look random.

| Local time, IST | Evidence from the client |
| --- | --- |
| 19:12:55 | Spawned at `(-3, 94, 2)`. The starting copy had 228 updates. |
| 19:14:10 | Reached river height near `(-25, 62, 18)` with 11 sweet berries. A height reading alone cannot establish when the player first entered water. |
| 19:16:31–19:17:10 | Ate three berries as hunger fell. Each meal restored hunger to 18. |
| 19:24:02 | First dedicated swim log near `(-20, 62, 30)`. The route finder could identify a bank, yet progress stopped at its face. |
| 19:32:18–19:32:59 | A diagnostic client recorded collision and velocity samples. It tried digging footholds. Three grass blocks were removed and three dirt items were collected. Water filled the openings. |
| 19:33:04–19:33:05 | With the revised collision box the player went from `(-37, 62, 43)` to `(-38, 63, 43)`. The client reported `onGround=true` with a grass block underneath 0.977 seconds after starting the swim. |
| 19:35:00–19:35:09 | Reached Y=88, collected spruce, made planks and placed the first crafting table at `(-56, 88, 32)`. |
| 19:35:59 | Crafted a wooden pickaxe. |
| 19:36:21–19:36:23 | Placed a chest at `(-61, 85, 44)`, stored a plank and then six sticks. |
| 19:39:14 | Crafted a wooden axe. |
| 19:44:34–19:44:36 | The last completed action made four spruce planks. The model saved update 484, the client disconnected and Paper confirmed all dimensions saved. |

There were six client connections, including five development reconnects, and zero deaths. Earlier versions of the controller were active for part of the session. The single open-world escape is a useful observation. The matched test below isolates the collision change.

## Action outcomes

| Interval | Completed skills | Succeeded | Failed | Updates in the private copy |
| --- | ---: | ---: | ---: | --- |
| Before the verified exit | 60 | 22 | 38 | 229–288 |
| After the verified exit | 196 | 112 | 84 | 289–484 |
| **Total** | **256** | **134** | **122** | **256 new updates** |

The raw log also contains five meals, 734 swim plans, 729 retry events and 66 explicit stalls. These count controller events, including rapid replanning. They are neither independent river crossings nor model training examples. The checkpoint remained at 288 updates throughout the dedicated river recovery. After leaving the water, the player recorded no further swim plans before shutdown.

| Family of selected skills | Successes / attempts | What the result tells us |
| --- | ---: | --- |
| Explore | 26 / 55 | Reaching the requested area can take several attempts on a slope. Moving some distance can still end in a timeout. |
| Harvest berries | 3 / 6 | One harvest can provide several berries. The skill also checks pickup. |
| Gather a log | 17 / 86 | The main bottleneck. An offered tree can be visible but inaccessible or its item can land elsewhere. |
| Collect an existing drop | 4 / 20 | A dropped item can be visible from a different elevation. |
| Craft | 50 / 51 | 28 plank recipes, 15 stick recipes, four tables, one chest and two tools succeeded. One table-dependent attempt failed. |
| Place a table or chest | 5 / 5 | Four tables at separate locations and one chest. Repeating setup can waste wood. |
| Deposit | 29 / 33 | Successful windows reported a total increase of 48 spruce planks, 56 sticks and two spruce logs. |

The failure messages split into 38 reach failures, 35 missing paths, 26 navigation timeouts, 17 missed spruce-log pickups and six missed berry pickups. Every one of the 38 reach errors occurred after the exit. These totals describe individual actions. Different terrain, inventory, time, candidates and controller revisions prevent treating the before/after success rates as a learning comparison.

The final completed skill logged `(-61, 84, 47)`, health 20, hunger 18, one wooden pickaxe, one wooden axe, four spruce planks, six sweet berries and three dirt. The client measured deposits through its inventory windows. An independent [check of the saved world](../../benchmark/results/2026-12-13/save-verification.json) then confirmed the agent's Survival mode, health, hunger, position cell and every inventory count. The chest block entity in chunk `(-4, 2)`, region `r.-1.0.mca` held exactly 48 spruce planks, 56 sticks and two spruce logs. Those counts match the sum of successful deposits. This verifies the endpoint. The free-play world had no assigned order, so there is no task completion score.

## Why the bank jump failed

A simple physics simulation allowed the jump. On the live server the client approached a vertical face, predicted the upward impulse and repeatedly returned to the same position with zero velocity. For example, the client alternated between X=−34.6969 and contact at X=−34.7000. During contact its predicted vertical speed briefly reached 0.3 blocks per tick. Retrying directions and cutting a lower foothold did not solve the loop.

The stock simulation used half-width `0.3`. Half of the single-precision player width `0.6f` is about `0.300000011920929`. The revised [client code](../../src/shore.ts) uses `max(currentHalfWidth, Math.fround(0.6) / 2 + 1e-6)`, about `0.300001011920929`. This slightly larger collision box stops the client just short of the server's wall. The code only enlarges a smaller box. It leaves speed, gravity, jump impulse, position and velocity under normal client physics.

### Paired riverbank test

The [test](../../benchmark/shore.ts) spawned a fresh Survival player on a pad and replaced the pad with a two-block-deep pool. Three sides were walled off. We varied the open side across all four cardinal directions, the bank distance between one and three cells, and the collision setting. Each pair used the same swim controller. The order of the two settings alternated. Paper verified the wet start, then standing on sandstone with air at the feet, then a second dry sample after 450 ms. Landing had a six-second budget.

| Starting distance | Original collision box | Revised collision box | Median successful landing, revised | Position corrections, original → revised |
| --- | ---: | ---: | ---: | ---: |
| One cell | 0/4 | 4/4 | 1.306 s | 275 → 0 |
| Three cells | 0/4 | 4/4 | 2.165 s | 287 → 0 |
| **All eight pairs** | **0/8** | **8/8** | **1.735 s** | **562 → 0** |

[All 16 observations](../../benchmark/results/2026-12-13/shore.csv) · [Server evidence checks](../../benchmark/shore-evidence.ts)

The paired result supports a collision-clearance problem on these banks. The experiment changed the float-width correction and the tiny safety margin together. It cannot tell us the smallest effective margin. Currents, ice, cliffs and low ceilings still need separate tests.

## Which movement settings mattered

Only the client collision box varied in the paired test. The rest of this table explains how settings in the [shore handler](../../src/shore.ts), [ordinary navigation](../../src/navigation.ts) and [free-play client](../../src/free-play.ts) work. They were held fixed in the respective comparisons or observed during debugging.

| Setting in the observed controller | Function and limitation |
| --- | --- |
| Connected-water search, radius 64 blocks | Breadth-first search follows four horizontal neighbors. It looks for a usable bank before considering a higher step, a natural ledge to clear or a frontier in open water. A route across a corner requires two moves. |
| Surface search up to 24 blocks above the player | Locates the local water surface while submerged. A swim cell requires a clear head space. The preferred bank test checks five clear cells above support. The ledge fallback checks three. |
| 0.27-block waypoint radius, 0.18-block lateral tolerance | The approach stays near the center of the last water cell and lines up with the bank before moving through a corner. Forward movement stops within 0.16 blocks of the target center. |
| Swim checks about every 65 ms | Forward and jump are player controls. The controller can release jump beneath a low lip, wait 120 ms and approach lower. |
| 0.08-block progress threshold, 3 s stall limit, 55 s route limit | Small oscillations do not count as progress. A timeout remembers the failed waypoint. The list holds 12 entries. It excludes failed water cells and landing sites within three blocks of a failure. |
| Obstruction checks at 450 ms and 1.2 s | When blocked, attempt a normal Survival dig only on a reachable natural obstruction. The experimental cut into the bank at water height was removed after observing flooding. Headroom clearing remains available. |
| Ordinary movement budget 16 s, stall check 1.2 s | The land route planner can try a detour, step back or clear a soft obstruction. A normal drop limit of four can grow to six when health is at least 12. The free-play client marks water-like blocks to avoid on land. |
| Hunger threshold 16, recovery threshold 19 | The food controller normally eats at 16 or below. At health 10 or lower it can eat up to hunger 19. Survival food use bypasses the model. |

## Why a reachable chest could fail

The shared [gameplay executor](../../src/gameplay.ts) asks the pathfinder to find a cell where a face is visible. After arrival it checks the actual eye position, a ray to the block's **center** and a maximum reach of **4.5 blocks**. The two tests can disagree, especially at floor level, across a drop or beside a wall.

The [experimental stopping rule](../../src/block-access.ts) uses the same center ray and radius for both navigation and interaction. It uses the real eye position in the current cell and predicts a centered stance in a future cell. The [paired inspection fixture](../../benchmark/reach.ts) used one labeled chest with a single oak log in each layout. Both variants used the same revised player width. Order alternated. The agent had ten seconds to open the chest and report exactly one log. Paper counted the contents before and after each test. The fixture also checked that the player took nothing.

| Layout | Face test | Center test |
| --- | --- | --- |
| Flat, diagonal, chest on post, ledge | 4/4 | 4/4 |
| Chest in floor, both directions | 0/2 | 2/2 |
| Overhead, low shelf, turn, recess, window | 0/5 | 5/5 |
| **Accessible total** | **4/11** | **11/11** |
| Sealed negative control | Correctly refused | Correctly refused |

[All 24 observations](../../benchmark/results/2026-12-13/reach.csv) include the exact end positions, durations and messages. Of the seven accessible misses, six were a failed reach check and one was a missing route. Neither variant received position corrections. The median time among successful inspections was 1.175 s for the original four and 1.227 s for the revised eleven. Their successful subsets differ. There is no speed claim here.

**Deployment boundary.** The revised box and shore handler ran in free play. The center goal ran only in the diagnostic. The transfer study kept the original common executor. A successful chest inspection alone does not establish that multi-step orders, crafting or log collection improve.

## What the learner changed

The start and end files used the same `minecraft-online-v2` schema. The local `parameters.csv` ledger gives a row for every trainable number. [The model chapter](../MODEL.md#open-world-weight-changes) explains the update rule, sign and feature interactions. The two snapshots differed in 1,206 of 1,704 weights. Their overall Euclidean difference was 0.922127.

The 64-slot memory still contained 34 original records, counting identical records once per copy. Failure records increased from 13 to 20 and records with stored demonstration preferences fell from 50 to 26. The model still rehearsed older demonstrations. In free play the objective item never exists, so current acquisition and deposit targets stay zero. Rehearsal, changing predictions, failures and value credit can still move the readouts.

The ordinary history holds up to six actions. The client briefly rests a skill after three consecutive uses if an alternative exists. It filters recent failed descriptions, repeated descriptions, duplicate equipment, surplus berries and wood, and redundant stations. The inventory limits are six for berries, logs and planks, four for sticks and one for most other produced items. It favors those remaining interactions, then reachable exploration directions away from the last 30 recorded positions, then the broader candidate list. This is a preference, so it can retry when alternatives run out. A 65 ms path check tests directions about 14 blocks away.

Consequently a crafted tool demonstrates a successful sequence of offered skills. It cannot establish that a long-term goal emerged. The activity log contains the selected skill and its outcome. It does not preserve every rejected alternative and its pre-action score. We cannot reconstruct exactly which of these 256 choices would have differed without retrieval. That analysis is possible for the separately instrumented project trials.

## Saved state and restart boundaries

The [private world folder](../../.learning/open-world/session-Wpkvpw/) contains `free-play/level.dat`, player saves, `open-model.json`, `logs/latest.log`, `activity.jsonl` and `current.json`. The last file describes the action at **start**. The final `skill` record in `activity.jsonl` is authoritative for the last recorded result. Every action in [the exported CSV](../../benchmark/results/2026-12-13/free-play.csv) has a UTC timestamp. Add 5 hours 30 minutes for IST.

| File | Updates | SHA-256 |
| --- | ---: | --- |
| Original `.learning/online-model.json` | 228 | `4a0aeefae84eb51b6902d143cbd1431ec1b8fd8d6b8951bd9d4f8bc947bb2937` |
| Private `session-Wpkvpw/open-model.json` | 484 | `6fdd1c9533fb3d554406eb8a44c0dac7f583cc9fbc3a84133c2b96c678bfcf59` |

Paper saved all dimensions at 19:44:36 IST. Ports 25565–25569 were clear at the pause. The next benchmark session used only 25567. Running `node benchmark/open-world.ts` starts a fresh observation world from the original checkpoint. It does **not** reopen this saved session. Preserve both files and the world together. Reopening a copy would require a launcher mode that uses an existing folder, validates the model and restores any tracked worksite from observations. The transient history and remembered chest handle were process-local.
