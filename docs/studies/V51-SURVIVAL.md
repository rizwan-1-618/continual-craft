# V5.1 and V5 in Survival

## Primary results

**V5 passed 4/4. V5.1 passed 3/4.** Both produced the required final stock on every order. V5.1 missed the independent log receipt on the axe trial. There was one attempt per model per course. This result is too small to rank the models by reliability or speed.

| Course | V5 | V5.1 | What the server saw |
| --- | ---: | ---: | --- |
| Pickaxe | 72.247 s | 68.642 s | Both stocked 3 and delivered 1 log |
| Ladder | 36.370 s | 35.499 s | Both stocked 3 and delivered 1 log despite movement stalls |
| Oak fence gate | 45.228 s | 45.073 s | Both made 2 gates, the fixture supplied 1, both delivered 1 log |
| Axe | 66.818 s | Deadline at 150 s | Both stocked 3. Only the V5 requester received a log |

The [audited results](../../benchmark/results/v51/survival.json) contain 117 executed decisions, including 21 with only one eligible action. The Python replays agreed on all 117 choices, and the acting policy reproduced all 1,350 logged project scores exactly. The two versions had different scores but agreed on the selected action in the 96 menus with alternatives. There were 8 logged movement replans, 17 delayed craft confirmations and no deaths. No skill reported failure, which is why the separate player inventory check matters.

The missed axe delivery produced a handoff event at 38.799 s. The handoff guard identified a new dropped log at 38.812 s, but no collection event followed. The first three-axe stock reading still showed zero logs received, as did the final server sample and the post-stop check. The logs cannot tell us where the log ultimately landed. Treat this as a failed end-to-end delivery. The data do not establish that a particular model weight or decision caused it.

## Plan

18 December 2026 IST. One isolated Paper process on loopback port 25570. The flat arena resets between trials. Each run gets fresh Survival clients, an empty repair log, a private copy of the same V3 base and either the V5 or V5.1 head. The eight runs alternate which version goes first across four paired orders. World seed 201 stays fixed. The course seeds below choose the orientation and offset of the arena. Reusing these configurations tests the same controller under different orders. It does not sample eight natural worlds.

| Course | Order | Change during interruption | First model |
| --- | --- | --- | --- |
| 305 | Three wooden pickaxes | Move the table | V5.1 |
| 306 | Three ladders | Block the direct route to the requester | V5 |
| 307 | Three oak fence gates | Add one gate to the chest | V5.1 |
| 308 | Three wooden axes | Move the table | V5 |

After the first deposit a second client requests one oak log. Require a measured receipt, project resumption and three items in the designated chest within 150 seconds. The external gate counts toward the stock target. The full controller uses verified access, drop tracking, workstation memory, handoff protection, grid verification and delayed crafting confirmation in both arms. Viewers are switched to spectator mode and attached to the active agent. The benchmark proceeds with or without viewers.

Both models are frozen and begin without site history. These are tests of decision quality during delivery and interruption. The V5.1 action history is active. The trials supply no spatial key and cannot measure adaptive route learning.

## Private run

`.benchmark/spectator-Yfk0rP`. The launcher writes a plan with checkpoint fingerprints, a result per attempt, timed events, complete observations and Paper logs. Keep viewer information and raw sessions local.

## How to interpret the traces

The [audit](../../benchmark/v51-live-audit.ts) reads the original menus and outcomes. It verifies model fingerprints and server samples, then asks both Python policies to rank each recorded menu. Each policy receives feedback for the action that actually ran. The comparison can tell us whether the temporal network changed a ranking on an observed menu. It cannot predict a new trajectory from an unexecuted action. A forced menu has exactly one eligible choice. A movement stall is counted from the bot's navigation log even if the skill later succeeds. Timing includes movement and server communication. Offline tests and replay also used the host during the session.

The first pair illustrates why a faster trial needs interpretation. V5 took a separate `return_to_table` action after the interruption. V5.1 had a different menu during its own run. On replay the two policies chose the same action on all 37 observed decisions across the pickaxe pair. Neither the extra step nor the difference in elapsed time can be attributed to a change in the chosen skill on those same observations.

See [the run guide](../RUNNING.md#watch-the-benchmark) for the session and replay commands.

## Follow-up protocol

Before the last trial reached its deadline, the bot reported a drop but the requester's inventory still read zero. Schedule exactly one additional pair for course 308 with the order reversed, V5.1 then V5. Keep all scoring thresholds, pickup logic, the 150-second limit and controller settings. Log what the receiver sees during item search, the distances to observed oak log stacks, target selection and movement errors. Use a fresh server to isolate the follow-up. Report the two observations separately regardless of outcome. They cannot change any of the first eight results.

## Follow-up results

Both [additional axe trials](../../benchmark/results/v51/handoff.json) met both targets. V5.1 finished in 71.376 seconds and V5 in 66.851 seconds. The original V5.1 deadline remains a miss. These repeats were prompted by that miss and have their own denominator. Private session `.benchmark/spectator-sExH3Z`.

- The V5.1 requester first targeted entity 16 at 36.606 seconds, while it was 1.32 blocks above the ground. The navigation attempt timed out after 2.5 seconds. The next search found the same stack on the ground 3.52 blocks from the requester. It collected the stack at 40.527 seconds.
- The V5 requester first targeted entity 24 at 37.492 seconds. It was already on the ground 0.83 blocks away. Collection was recorded at 38.901 seconds.
- Both policies agreed on all 37 recorded follow-up choices. All 456 project scores matched the acting policies in replay. Across both sessions 154 choices were replayed, with no observed selection differences.

The pickup loop chooses the nearest log within four blocks, walks to its observed block and may spend 2.5 seconds reaching an outdated position. The first follow-up demonstrates that the target can move substantially during this interval. The original missed receipt has no receiver trajectory. A future experiment should compare continuous tracking of the thrown entity with this fixed-position approach, using the same score and preserving failed trials. Neither policy nor the pickup controller was changed for the follow-up.

Both isolated servers logged shutdown and port 25570 was clear. Strict TypeScript compilation, all 93 offline tests and the two session audits passed. No model was trained during this study.

## Delivery repair protocol

The failed course 308 log was announced at 38.799 s. The sender saw a new stack 13 ms later. No collection by the intended player was logged, and the server still counted zero at shutdown. The follow-up shows a plausible failure path. A player can walk toward the initial position of a moving stack and end up outside the four-block search radius. The missing trajectory prevents a definitive attribution of the first failure.

The [sender](../../src/gameplay.ts) had called Mineflayer 4.39's forced `lookAt` and tossed immediately. The forced call updates local yaw and pitch. The next movement update sends that pose. A throw that goes out first can therefore use the previous facing direction. In the [revised handoff](../../src/handoff.ts) the sender aims 0.15 blocks above the player's feet instead of 0.35, waits one physics tick, then checks that the player is still visible and within three blocks and has moved at most half a block. After a drop, it waits up to 13 intervals of 50 ms for the stack to settle before announcing it. Only an observed collection by the intended player ends that wait early. Missing confirmation never authorizes a duplicate throw. The console describes the drop, while Paper independently checks receipt.

Two separate tests address different questions.

1. Run the same V5.1 candidate on 305–308 twice each. Alternate the original and revised sender with the revised sender first on 305 and 307. Keep the requester, four-block search radius, 2.5-second movement timeout, 150-second deadline, server inventory checks and controller settings unchanged. Record stack positions on each search. The primary outcome is joint success. Include all eight runs.
2. Test the delivery skill alone against a stationary Survival client. Pair three starting distances (1.5, 2 and 2.5 blocks) with four initial heading offsets (0°, 30°, 90° and 180°). Compare both versions on all 12 combinations. Supply one log per attempt and reset both players. Count one log in the recipient's server inventory three seconds after the start of delivery. This tests the ability to throw directly to someone who stands still. It cannot measure planning or full-order success.

## Paired delivery results

Both versions of V5.1 passed **4/4** in the [new eight trials](../../benchmark/results/v51/delivery-fix.json). The older failure remains in the primary comparison. The revised sender reduced the number of pickup timeouts. There is no measured gain in full-order success in this paired test.

| Course | Total time, original → revised | Pickup delay, original → revised | Receiver movement timeouts, original → revised |
| --- | ---: | ---: | ---: |
| Pickaxe | 74.063 → 71.019 s | 1.956 → 1.959 s | 0 → 0 |
| Ladder | 35.523 → 36.083 s | 4.039 → 1.975 s | 1 → 0 |
| Fence gate | 44.169 → 45.874 s | 4.218 → 2.002 s | 1 → 0 |
| Axe | 67.635 → 73.983 s | 1.973 → 1.966 s | 0 → 0 |

Pickup delay starts at the sender's first observation of the outgoing stack and ends at the intended player's collection event. This includes the settling wait. Median delay was 3.006 s originally and 1.971 s after the change. Paper independently confirmed the receipt in all eight trials. The mean time from the player's request to the first positive server sample was 11.918 s originally and 10.994 s with the change.

The original ladder and gate requesters targeted airborne stacks and timed out. Both eventually recovered the same stack. In all four revised runs, the first search saw a grounded stack within 0.63 blocks. Delaying the announcement also delays the first search, so this distance alone cannot establish better aim. Overall completion was slower on three revised courses. Replaying all 119 choices through V5 and V5.1 showed zero differences. The [auditor](../../benchmark/v51-live-audit.ts) reproduced both previous reports byte for byte. Private session `.benchmark/spectator-yv0eTv`.

## Stationary recipient results

The [first direct-delivery test](../../benchmark/results/v51/stationary-initial.json) recorded **3/12 original and 10/12 revised**. At each of the six 90° and 180° starts, the original throw traveled within 3° of the old heading. All six missed. All six revised throws traveled within 3° of the target direction. Five reached the requester. We measured direction from the sender's starting position to the log position observed one second after delivery started. Zero degrees points at the recipient. These measurements support a stale facing direction as a failure mechanism. We lack that measurement for the original failed axe order.

The revised sender missed twice at 1.5 blocks. One stack was still 2.24 blocks from the target after a second. The other was only 0.22 blocks away. That session did not measure the sender's final inventory, so we cannot infer who picked up the second log. The session was `.benchmark/handoff-8mY3X7`. An earlier startup (`.benchmark/handoff-ZS2ord`) timed out before the first throw because Minecraft centered the integer x coordinate. The harness uses decimal coordinates and checks actual positions before testing.

### Short-range follow-up

For the follow-up, keep the original control, reverse the order within each pair and repeat all 12 combinations in a fresh world. Measure the sender's remaining inventory as well. The revised aim now rises by 0.65 blocks per block closer than two, capped at a 0.35-block increase. At 1.5 blocks the aim point moves from 0.15 to 0.475 blocks above the player's feet. The intent is to avoid leaving the log within the sender's reach. This follow-up uses the same cases that motivated the adjustment. It is a regression check on familiar geometry. The eight full orders above used the first revision.

In the [reversed follow-up](../../benchmark/results/v51/stationary-final.json), **2/12 original and 12/12 adjusted throws** reached the stationary player. The median separation between log and recipient at one second was 2.50 blocks with the original and 0.38 with the adjusted sender. The sender held zero logs after each of the 24 attempts in this follow-up. This leaves self-collection unconfirmed as an explanation for the earlier close miss. Private session `.benchmark/handoff-VeX2bq`.

| Starting distance | Original, first session | First revision | Original, reversed session | Final revision |
| --- | ---: | ---: | ---: | ---: |
| 1.5 blocks | 0/4 | 2/4 | 0/4 | 4/4 |
| 2 blocks | 1/4 | 4/4 | 1/4 | 4/4 |
| 2.5 blocks | 2/4 | 4/4 | 1/4 | 4/4 |

The [skill harness](../../benchmark/handoff.ts) gave one log to the sender for each trial. The recipient did not move. All 48 logged recipient counts matched the raw Paper inventory and hotbar checks. Sampling started 2,999–3,001 ms after each call to deliver. These are skill tests on level ground. They bypass the learned model, use the same fixtures twice and cannot establish a general success rate. Aim height, waiting for a physics tick and the landing delay changed together in the first revision. Separate tests would be needed to estimate each contribution.

Strict TypeScript compilation and 96 offline tests passed. The test servers shut down and port 25570 was clear. No weights changed. See [the commands](../RUNNING.md#watch-the-benchmark) to repeat the tests.
