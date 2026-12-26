# Episodic memory and open-world fixes · work in progress

23 December 2026 IST · Paused partway. Nothing here is a finished study. Every new behaviour is opt-in and the default learner is unchanged. [V5.3 study](V53.md) · [Model](../MODEL.md#episodic-memory)

## What was found

**1. The learner can lock onto a failing action.** In the [reversal study](../../training/memory-study.ts) the model learns three goal-to-route associations from its own outcomes, then every association is reversed. With the retry guard off, the default learner often repeats the failing route for all 32 attempts. Tracing one case showed why. The outcome heads are linear over shared features, so each failure of the chosen route also raises the failure forecast of the untried routes, to 1.44 in the traced case. An untested option therefore stays ranked below a known failure. Live play hides this behind the retry guard.

**2. Episodic memory stops admitting experience in a mature model.** Reservoir sampling admits a new moment with probability 64 divided by the update count. The first open-world session below started near 26,900 updates and kept all 64 original slots after 140 new updates.

**3. Rehearsing stale memories slows reversal.** Turning rehearsal off raised reversed associations for T0 from 60 to 76 of 108 and cost 40 of 648 older workshop cases.

**4. Open-world failures are executor failures.** Of 68 failed skills in the first session, 36 were "No walkable route found", 18 were crafting with every ingredient in hand, and 14 were missed pickups. The same unreachable trunk was chosen again in each new project, because a log has no identity the learner can remember.

## What was added (all opt-in)

| Setting | Where | Effect |
| --- | --- | --- |
| `boundedOutcomes` | [`src/online-learner.ts`](../../src/online-learner.ts) | Reads failure, acquisition and deposit forecasts clipped to 0–1 when ranking. |
| `earnedMemory` | same | Admits a moment when it is harder to predict than the easiest stored one, and evicts what the weights already reproduce. Newest first. |
| `recencyRecall` | same | Among equally close matches the newest counts most, and a recollection fades with the number of moments stored since. |
| `rememberUnreachable` | [`src/gameplay.ts`](../../src/gameplay.ts) | Stops re-offering a log column or dropped item for three minutes after the bot failed to get to it. |
| `fieldFixes` session setting | [`benchmark/open-world.ts`](../../benchmark/open-world.ts) | New open-world project sessions use the verified crafting grid and `rememberUnreachable`. `--legacy-executor` turns both off. |

The three learner settings exist only in the TypeScript learner. The Python worker's copy of the base learner does not have them yet, so no live session has used them.

## Reversal study

36 runs per row (six route assignments by six goal orders), 108 associations, 3,456 attempts per phase. [All columns](../../benchmark/results/memory/reversal.csv)

| Start | Memory setting | Acquired first | Kept all three | Correct after reversal | Wins during reversal | Older workshop cases / 648 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Untrained | Default | 108 | 108 | 40 | 1,136 | 320 |
| Untrained | Bounded | 108 | 108 | 67 | 1,575 | 320 |
| Untrained | Bounded + earned | 108 | 108 | 92 | 2,310 | 329 |
| Untrained | All three | 108 | 108 | 100 | 2,803 | 336 |
| T0 | Default | 107 | 107 | 60 | 1,324 | 611 |
| T0 | Recent queue (existing option) | 102 | 90 | 75 | 2,423 | 638 |
| T0 | Bounded | 107 | 107 | 90 | 2,097 | 612 |
| T0 | Bounded + earned | 104 | 103 | 87 | 2,430 | 641 |
| T0 | All three | 97 | 96 | 88 | 2,608 | 642 |
| General | Default | 72 | 65 | 63 | 1,695 | 648 |
| General | Bounded | 72 | 63 | 66 | 1,981 | 648 |
| General | All three | 72 | 64 | 72 | 2,184 | 648 |
| Building candidate | Default | 71 | 65 | 58 | 1,588 | 648 |
| Building candidate | Bounded | 72 | 66 | 63 | 1,969 | 648 |
| Building candidate | All three | 72 | 66 | 72 | 2,157 | 648 |

Reading it honestly:

- **Bounded forecasts** raised wins during reversal on all four starts and never lowered first acquisition. It is the only change with no visible cost here.
- **All three together** reverse best everywhere, and cost T0 ten of 107 first acquisitions. The cause is not diagnosed.
- **General and the building candidate cap at 72 of 108** acquisitions under every setting. That is the directional bias already recorded in the [experiment log](EXPERIMENTS.md), and none of these settings touch it.
- The settings were designed after looking at untrained and T0 runs. General and the building candidate were scored once afterwards. The harness is deterministic, so there are no intervals. It needs randomized seeds before any of this is a result.

## Open-world sessions

Both used seed 5301, the V5.3 head learning, projects and production on. The second was stopped early by request.

| | Before fixes · `session-MBhZHh` | With fixes · `session-BUi4Ow` |
| --- | ---: | ---: |
| Play time | 15 min | 9 min |
| Skills succeeded / all | 190 / 258 | 154 / 166 |
| Crafting succeeded / all | 83 / 101 | 74 / 74 |
| Log gathering succeeded / all | 53 / 86 | 47 / 54 |
| Projects completed / blocked | 13 / 19 | 10 / 41 |

Crafting failures disappeared and gathering failures fell. **Blocked projects rose from 19 to 41, and that is not yet explained.** One guess is that hiding unreachable trunks leaves a project with no source, so it gives up at once where it used to spend attempts. That needs checking before the fix is called an improvement. These are two unpaired runs of different length. The first session passed its replay audit. The second has not been audited.

## To pick up later

1. Explain the rise in blocked projects in `session-BUi4Ow`, then repeat both arms for the full 15 minutes on two or three seeds.
2. Diagnose why all three memory settings cost T0 first acquisitions.
3. Randomize the reversal study (shuffled attempt order, noisy feedback) and report intervals.
4. Port `boundedOutcomes` to the Python base learner and replay recorded sessions through it before any live use.
5. Then the ideas from the literature pass, in this order: a change-point reset for the route filter ([Adams and MacKay](https://arxiv.org/abs/0710.3742), [GLR-klUCB](https://arxiv.org/abs/1902.01575)); kernel-weighted recall with a per-slot usefulness score ([Neural Episodic Control](https://arxiv.org/abs/1703.01988), [MemRL](https://arxiv.org/abs/2601.03192)); an A, then B, then A benchmark scored with the forgetting and forward-transfer definitions from [Continual World](https://arxiv.org/abs/2105.10919); and a port of the skill-selection layer to [Craftax](https://arxiv.org/abs/2402.16801) for thousands of seeds.
