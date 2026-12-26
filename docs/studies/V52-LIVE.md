# V5.2 on Paper

22 December 2026 · Local Survival tests of the checkpoints described in [the V5.2 study](V52.md) at commit `53ae529`. [Run the tests and replay the traces](../RUNNING.md#v52-paper-tests).

**Keep V5.1 as the baseline.** Recall helped the agent find resources on this course. The new sequence scorer and the pooled filter each tied V5.1. The frozen orders provide a separate check of crafting and handoff compatibility.

## Live route choices

| Condition | North to south | East to west | Intermittent south | Two exits change | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| V5.1 | 9 | 14 | 11 | 14 | 48/64 |
| V5.2 | 10 | 14 | 11 | 13 | 48/64 |
| V5.2 with pooled filter | 10 | 14 | 11 | 13 | 48/64 |
| V5.2 without recall | 0 | 13 | 0 | 8 | 21/64 |

The agent collected **27 more logs with recall**. Each of the three memory-enabled policies collected 26 logs in the first half and 22 after the switch. On the first route V5.2 found the new exit one visit earlier. Where two exits worked it took an extra visit. The pooled configuration chose the same headings as the saved candidate across all 64 attempts.

The [main replay](../../benchmark/results/v52/live/routes.json) and [control replay](../../benchmark/results/v52/live/no-recall.json) reproduced every choice and pickup. Each policy made 60 route updates after the four initial visits. Comparing the logged total score with the same score minus its route term changed the winning heading on 10 V5.1 decisions and 9 decisions for each V5.2 variant. This comparison holds the history fixed. It does not measure how the full trajectory would evolve without that term.

All 256 completed attempts matched the [stock schedule](../../benchmark/results/v52/live/route-plan.json). Every visit to a stocked exit produced one server-confirmed log and every other search produced zero. The no-recall control restarted from scratch after a timeout interrupted the first attempt at 11 completed searches. Those 11 were excluded. Both the control and axe repeat used macOS idle sleep prevention limited to the lifetime of the command.

## Survival orders

| Course | Change during delivery | V5.1 | V5.2 |
| --- | --- | ---: | ---: |
| 311 · Wooden pickaxes | Table moved | 67.55 s | 74.09 s |
| 312 · Ladders | Path blocked | 36.11 s | 36.08 s |
| 313 · Oak fence gates | Stock increased | 44.79 s | 44.75 s |
| 314 · Wooden axes | Table moved | Deadline after disconnect | 81.25 s |

The [original order run](../../benchmark/results/v52/live/orders.json) scored 3/4 for V5.1 and 4/4 for V5.2. Both delivered all four logs. The [interruption record](../../benchmark/results/v52/live/interruptions.json) shows a 44.66 s sample gap on V5.1's axe trial. The client reported a 30 s keepalive timeout. The final successful sample was at 89.31 s with one axe stocked. The V5.2 axe trial had its own 16.19 s sample gap. Both observations remain in the table. The original order session used a local copy of the spectator driver with the V5.2 pairing. The reusable `--v52` option implements that schedule.

Both checkpoints agreed on all 110 replayed decisions in the original run. All 1,248 checked project candidate scores matched the logged policy scores. One project menu on the interrupted trial lacked a completed transition. The agents recovered from movement stalls on the ladder course, each replanning three times.

**[Paired axe repeat](../../benchmark/results/v52/live/axe-repeat.json).** On a fresh server V5.1 completed the order in 70.13 s and V5.2 in 68.30 s. Both stocked three axes and delivered the requested log. The longest sample gap was 1.52 s. The two checkpoints again agreed on all 37 replayed decisions. Across both sessions that gives 147 matched choices. Taking the three uninterrupted pairs and the repeat together, both models completed all four orders. There is no evidence of a crafting advantage for either version.

## Verification

I checked model fingerprints before and after the sessions and verified server item counts against the route records. The full set of 96 TypeScript tests, 10 Python tests, strict TypeScript compilation and the frozen and adaptive restart checks passed. The original model files were unchanged. Both loopback ports were free after shutdown. The [evidence directory](../../benchmark/results/v52/live) contains summaries and fingerprints. Raw logs, worlds and parameter files are excluded from version control.

## What the tests measure

**Orders.** A frozen V5.1 worker and a frozen V5.2 worker each played the same four scripted courses on a temporary Paper 1.21.11 flat world with seed 201. Each got 150 seconds per course. Their shared base, action filters, movement, late craft confirmation and precise handoff settings were identical. The order alternated by pair. The agent had to deposit one item, respond to a request for a log, resume and reach three stocked items. Paper counted the stock and receipt. In the fence gate course the fixture contributes one gate during the interruption. Course IDs 311–314 repeat the geometry of 305–308 because the generator uses parity and the remainder modulo three. These are repeats on a fresh server.

The standard order bridge supplies no site key. This checks compatibility with the existing crafting and delivery system. The audit sends every recorded observation and outcome to both checkpoints and compares candidate scores and actions. A timing difference between two physical runs can come from movement, inventory updates or server load. The two test servers shared the machine for part of the run.

**Route memory.** A second test used a dedicated flat Survival world with seed 52301. The bot visited four junctions in rotation for 16 rounds. Paper reset its inventory and teleported it to the start of each attempt. The model received the site key, a one-log goal, its own prior feedback and a rotating menu of four compass directions. Only the fixture knew which directions were stocked. Mineflayer walked four blocks in the chosen direction. The server supplied dropped logs. This tests choosing a route and picking up a log. It leaves finding a tree, chopping it and navigating natural terrain untested.

Each model started from its own checkpoint copy. Learning persisted between visits within a run. A search with no pickup counted as negative feedback, even when walking succeeded. The intermittent site had no log on visits 5, 10 and 14, so a perfect policy could collect 61 logs in 64 attempts. The main session ran V5.1, V5.2 and the pooled V5.2 variant in that order. A follow-up used the same fixture with V5.2 site recall disabled. That switch removes the spatial lookup, learned route adjustment and base episodic bonus at decision time. The logged base bonus was zero on every choice in the memory-enabled runs. The learner still updates. This control measures combined recall. It cannot isolate the GRU or the benefit of updating its weights.

## Sensitivity to compass directions

I replayed the [recorded menus offline](../../benchmark/results/v52/live/permutations.json) with all 24 assignments of the four compass directions to the resource schedule. Each run started from the same respective checkpoint. The calculation assumes a log is collected whenever the chosen exit is stocked. It includes the live assignment. These correlated simulations share a single task design.

| Policy | Simulated pickups / 1,536 | Mean per 64 | Range | Wins / ties / losses against V5.1 |
| --- | ---: | ---: | ---: | ---: |
| V5.1 | 1,130 | 47.08 | 43–50 | — |
| V5.2 | 1,134 | 47.25 | 45–49 | 9 / 4 / 11 |
| V5.2 with pooled filter | 1,086 | 45.25 | 37–49 | 8 / 8 / 8 |
| Pooled filter alone | 1,087 | 45.29 | 39–51 | 8 / 2 / 14 |
| V5.2 without site recall | 524 | 21.83 | 13–32 | 0 / 0 / 24 |

V5.2 gained four pickups in aggregate and lost on eleven assignments. The pooled variant lost 44 pickups relative to V5.1. Its [earlier offline gain](V52.md#verified-results) came from a different task distribution. The filter alone was only evaluated offline here.

## Next experiment

Vary the time of each switch and the number of useful exits independently across sites. Separate a blocked route, an empty exit and a delayed pickup in the feedback. Add an arm that keeps site lookup enabled while freezing the sequence weights. Use natural resource collection and completed orders to test whether these changes help beyond a four-way choice.
