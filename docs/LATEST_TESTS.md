# Latest tests · CLA-Craft in open Survival

**Stopped by request · 17 Normal sessions, 2 Hard sessions and 47 scored short starts · 19 longer runs · 16 long-session replays passed · 2 required an order check · 1 failed the project guard**  
Updated 2026-12-24 at 15:46:49 UTC · [Study design](#study-design) · [Run log](#run-log) · [Checks and reproduction](#checks-and-reproduction)

[Open worlds](#open-world-production) · [Hard Survival](#hard-survival) · [Fresh seeds](#fresh-seeds) · [Chest trials](#controlled-chest-checks) · [Changing stock](#obstacles-and-changing-inventory) · [Skill retention](#do-earlier-skills-survive-open-world-learning) · [Harder orders](#challenge-orders-with-interruptions-and-injected-failures) · [Memory](#offline-memory-checks) · [Evidence](#evidence-and-limits)

## Results at shutdown

**The current code completed 88 projects against 77 for the previous version across 16 matched Normal runs.** The result depends heavily on the world. On snowy seed `42896` the score was 18–6. Across the other three seeds combined it was 70–71. The current code deposited 205 units against 185 and recorded 45 deaths against 42. The evidence supports a gain on one snowy world. It does not establish a general advantage.

**The second window added 52 scored runs on 49 fresh seeds across 18 spawn biomes.** All 52 passed the original replay audit. Five lasted 15 minutes and 47 lasted 90 seconds. The short tests measure early progress only. [See the seed and biome results](#fresh-seeds).

| New test | What happened | What it means |
|---|---|---|
| Birch forest, `-2058841310` | With earned memory the current code won 12–9. With default memory it lost 9–14. | Overall, the current code completed 21 projects against 23 and recorded 15 deaths against 12. Spawn positions varied even on the same seed. |
| Desert, `-1619064627` | The current code with earned memory finished 4 projects, deposited 11 units and survived. All four return walks led to completions. | 101 of 210 finished skills failed to find a walkable route. One more timed out. The comparison run was interrupted, so this seed is outside the matched totals. |
| Fresh starts | 26 of 47 delivered within 90 seconds (55.3%). The agent completed 79 projects, deposited 171 units and succeeded at 1,168 of 1,342 skills. | Successful starts took a median 52.9 seconds from spawn to first completion. The other 21 had no delivery by the cutoff. One death occurred. |

**Main issues to investigate** include route finding in the desert, the difference between skill success and actual deliveries on difficult terrain, and the loss of performance on a frozen diagnostic after the desert run. The desert state solved 102 of 128 cases versus 124 before play. This single comparison cannot identify the cause.

**Coverage and exclusions.** Of 55 new starts, 53 reached their full duration. Q29 failed the event-order check. P18 and Q49 ended at shutdown. All three are excluded from the scores. The two servers saved and closed. The original models, source files and server data were left unchanged.

## Fresh seeds

I started the current V3 search and V5.3 pair with earned memory on fresh, normally generated Survival worlds. Each Q session gets 90 seconds from join, a new player and a separate Paper process. These are early-game tests. Their counts stay out of the full-length comparison. Q01 and Q02 check the largest and smallest signed 64-bit seeds. The next 48 planned seeds use the first eight bytes of SHA-256 of `CLA-Craft/terrain/2026-12-24/i` interpreted as a signed big-endian integer for i from 1 through 48. The new player can spawn at a slightly different position each time.

47 scored sessions out of 48 full-duration starts across 17 distinct spawn biomes. 26 reached a first delivery, 0 needed a swim plan and 1 recorded a death. The original audit confirmed 47 clean replays. Median time to a first completion among successful starts was 52.9 seconds after spawn.

<details>
<summary>Early results by spawn biome</summary>

| Biome | Runs | Delivered | Projects | Units | Logs | Craft | Swim runs | Deaths |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| badlands | 1 | 0 | 0 | 0 | — | — | 0 | 0 |
| bamboo jungle | 1 | 0 | 0 | 0 | 0/14 (0.0%) | — | 0 | 0 |
| beach | 1 | 0 | 0 | 0 | 10/13 (76.9%) | 11/11 (100.0%) | 0 | 0 |
| birch forest | 2 | 1 | 4 | 11 | 19/19 (100.0%) | 24/24 (100.0%) | 0 | 0 |
| dark forest | 2 | 0 | 0 | 0 | 3/38 (7.9%) | 3/3 (100.0%) | 0 | 0 |
| flower forest | 1 | 1 | 3 | 3 | 8/10 (80.0%) | 15/15 (100.0%) | 0 | 0 |
| forest | 13 | 9 | 28 | 56 | 90/134 (67.2%) | 165/165 (100.0%) | 0 | 0 |
| jagged peaks | 1 | 0 | 0 | 0 | — | — | 0 | 0 |
| jungle | 1 | 1 | 4 | 11 | 8/8 (100.0%) | 17/17 (100.0%) | 0 | 0 |
| old growth pine taiga | 1 | 1 | 4 | 11 | 8/8 (100.0%) | 16/16 (100.0%) | 0 | 0 |
| plains | 10 | 7 | 20 | 35 | 46/51 (90.2%) | 93/93 (100.0%) | 0 | 0 |
| savanna | 1 | 1 | 4 | 11 | 7/7 (100.0%) | 17/17 (100.0%) | 0 | 0 |
| snowy plains | 5 | 1 | 1 | 1 | 19/28 (67.9%) | 26/26 (100.0%) | 0 | 1 |
| snowy taiga | 2 | 1 | 3 | 10 | 10/20 (50.0%) | 23/23 (100.0%) | 0 | 0 |
| sparse jungle | 2 | 2 | 6 | 15 | 13/18 (72.2%) | 31/31 (100.0%) | 0 | 0 |
| sunflower plains | 1 | 0 | 0 | 0 | 4/4 (100.0%) | 6/6 (100.0%) | 0 | 0 |
| taiga | 2 | 1 | 2 | 7 | 16/17 (94.1%) | 27/27 (100.0%) | 0 | 0 |

</details>

<details>
<summary>All 90-second starts and replay identifiers</summary>

Y is starting elevation. Swim gives plans / grounded exits. First is time to a completed project from spawn. The trace column is the first 12 characters of each activity log SHA-256.

| ID | UTC | Seed | Biome | Y | Ticks | Done | Units | Skills OK | Deaths | Swim | First | Replay | Session | Trace |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| Q01 | 14:18:06 | 9223372036854775807 | plains | 113 | 1803 | 5 | 10 | 33/34 | 0 | 0/0 | 54.3 | OK | session-NNFGbQ | 4ce7b7713e9e |
| Q02 | 14:19:55 | -9223372036854775808 | jagged peaks | 151 | 1805 | 0 | 0 | 19/19 | 0 | 0/0 | — | OK | session-PwiQTc | cb55fe0e2e2f |
| Q03 | 14:21:42 | 1422736310154129137 | snowy taiga | 125 | 1803 | 0 | 0 | 16/23 | 0 | 0/0 | — | OK | session-fezSZT | 61d138276501 |
| Q04 | 14:23:32 | 7062439227985867059 | forest | 119 | 1803 | 3 | 8 | 34/35 | 0 | 0/0 | 41.5 | OK | session-pXGZXD | 13051f2ef6a2 |
| Q05 | 14:25:19 | -6614253996009416798 | forest | 96 | 1803 | 3 | 10 | 36/36 | 0 | 0/0 | 55.4 | OK | session-WOIG4f | 338d3c8857c4 |
| Q06 | 14:27:07 | 9111190778527887356 | badlands | 80 | 1806 | 0 | 0 | 20/20 | 0 | 0/0 | — | OK | session-dUHLnE | 77c0dbcc0997 |
| Q07 | 14:28:55 | -2630510352896599483 | sparse jungle | 73 | 1806 | 2 | 4 | 28/30 | 0 | 0/0 | 60.2 | OK | session-UL7frV | 1d52941e8317 |
| Q08 | 14:30:43 | 5063065241786901390 | forest | 73 | 1804 | 0 | 0 | 13/22 | 0 | 0/0 | — | OK | session-oBl26j | b0cdc16ead09 |
| Q09 | 14:32:30 | 2735238057820301769 | plains | 67 | 1803 | 3 | 4 | 31/33 | 0 | 0/0 | 69.1 | OK | session-4AFzgd | 047b7d83089b |
| Q10 | 14:34:20 | 6400949622952340247 | forest | 98 | 1803 | 0 | 0 | 8/26 | 0 | 0/0 | — | OK | session-4VThpG | 4d05de22b458 |
| Q11 | 14:36:08 | -526171425245743894 | plains | 75 | 1803 | 4 | 4 | 31/31 | 0 | 0/0 | 64.8 | OK | session-bT1654 | d0b46ed04a68 |
| Q12 | 14:37:56 | -5736732836521203691 | savanna | 110 | 1802 | 4 | 11 | 37/37 | 0 | 0/0 | 41.6 | OK | session-SGKbec | 34a1995a0134 |
| Q13 | 14:39:42 | 4680938292953083620 | dark forest | 75 | 1802 | 0 | 0 | 7/21 | 0 | 0/0 | — | OK | session-JlwqnK | b73d64cc2d23 |
| Q14 | 14:41:30 | -7545480068351123873 | sunflower plains | 82 | 1802 | 0 | 0 | 22/22 | 0 | 0/0 | — | OK | session-H91Xby | 22be1b831058 |
| Q15 | 14:43:18 | 21232125304355073 | flower forest | 67 | 1803 | 3 | 3 | 29/31 | 0 | 0/0 | 61.7 | OK | session-5MAy6V | d9d64c1badae |
| Q16 | 14:45:05 | -1319055940811360494 | forest | 77 | 1803 | 0 | 0 | 15/23 | 0 | 0/0 | — | OK | session-xrNyKo | 26ff0378636c |
| Q17 | 14:46:53 | -2627375507495417838 | snowy plains | 72 | 1806 | 0 | 0 | 19/21 | 0 | 0/0 | — | OK | session-smUx0H | 841c9df7188e |
| Q18 | 14:48:42 | -8290254263401962569 | plains | 64 | 1802 | 0 | 0 | 23/23 | 0 | 0/0 | — | OK | session-83vrtG | ed8679ea5623 |
| Q19 | 14:50:30 | 3885771285202120911 | snowy taiga | 71 | 1805 | 3 | 10 | 32/36 | 0 | 0/0 | 51.8 | OK | session-oXHpnr | 57fbe314075f |
| Q20 | 14:52:18 | 8091079085580216611 | bamboo jungle | 79 | 1805 | 0 | 0 | 0/17 | 0 | 0/0 | — | OK | session-Ds1IMt | 5b6aa4772b5c |
| Q21 | 14:54:06 | -7410679818232217989 | beach | 67 | 1802 | 0 | 0 | 21/24 | 0 | 0/0 | — | OK | session-sXdaxl | 7fee9fccd2a7 |
| Q22 | 14:55:55 | 4913497795340557896 | snowy plains | 72 | 1802 | 0 | 0 | 22/23 | 0 | 0/0 | — | OK | session-rz8kyq | 5d17824c2461 |
| Q23 | 14:57:41 | -2712711367697266276 | plains | 67 | 1803 | 1 | 1 | 27/27 | 0 | 0/0 | 84.2 | OK | session-ZAyCjL | 5569dce0282b |
| Q24 | 14:59:29 | 6851833917511910109 | sparse jungle | 66 | 1802 | 4 | 11 | 36/39 | 0 | 0/0 | 37.4 | OK | session-5ehoBj | b607d0f31b53 |
| Q25 | 15:01:17 | -777609431813293845 | forest | 64 | 1803 | 2 | 2 | 32/33 | 0 | 0/0 | 53.9 | OK | session-bbj3dl | 2990603a2f8a |
| Q26 | 15:03:06 | -1345156961096857549 | dark forest | 76 | 1804 | 0 | 0 | 2/24 | 0 | 0/0 | — | OK | session-K0I2Tt | c1d0b19f3842 |
| Q27 | 15:04:54 | -3891436390554576831 | taiga | 69 | 1802 | 0 | 0 | 23/24 | 0 | 0/0 | — | OK | session-3ZCZL7 | 58e5af2ad501 |
| Q28 | 15:06:41 | 1294598862794925368 | snowy plains | 69 | 1806 | 0 | 0 | 19/21 | 0 | 0/0 | — | OK | session-MYaUkY | 3ea3c4e4063a |
| Q29 | 15:08:29 | -4534138059450638713 | forest | 98 | 1803 | 0 | 0 | 25/26 | 0 | 0/0 | — | Check | session-2MHM1F | 4b7b1804d410 |
| Q30 | 15:10:18 | 8216331823546074642 | jungle | 72 | 1803 | 4 | 11 | 38/38 | 0 | 0/0 | 36.3 | OK | session-g6gERQ | f3a6a2ed2b45 |
| Q31 | 15:12:06 | -4418879489377372697 | plains | 73 | 1803 | 0 | 0 | 18/19 | 0 | 0/0 | — | OK | session-qH9RtX | 04e873d0ed1a |
| Q32 | 15:13:54 | 61751389213003269 | forest | 69 | 1802 | 4 | 4 | 34/34 | 0 | 0/0 | 43.7 | OK | session-j2Nkhc | 1cfbfdfe5c70 |
| Q33 | 15:15:42 | 4038296168973123531 | snowy plains | 68 | 1803 | 1 | 1 | 25/28 | 1 | 0/0 | 46.5 | OK | session-XpdIUT | 659f7e6c011f |
| Q34 | 15:17:29 | 4740653544766598659 | plains | 49 | 1803 | 2 | 4 | 24/26 | 0 | 0/0 | 64.7 | OK | session-lWAEOv | 574d71b334d0 |
| Q35 | 15:19:17 | -2971298765855772704 | birch forest | 70 | 1803 | 0 | 0 | 28/28 | 0 | 0/0 | — | OK | session-x3o8XC | 78f287b6d411 |
| Q36 | 15:21:05 | 8539719597905234854 | forest | 82 | 1803 | 0 | 0 | 12/20 | 0 | 0/0 | — | OK | session-Uh8dhp | 8f9dceedf4d5 |
| Q37 | 15:22:54 | -9115418218052646117 | forest | 63 | 1802 | 4 | 11 | 38/38 | 0 | 0/0 | 37.2 | OK | session-j1Y0qS | 389888fbbb42 |
| Q38 | 15:24:42 | 2048066309328800680 | taiga | 103 | 1803 | 2 | 7 | 36/36 | 0 | 0/0 | 35.9 | OK | session-tsaNH0 | 22a8f3ec87d0 |
| Q39 | 15:26:31 | -2385884869204464140 | forest | 70 | 1803 | 3 | 3 | 29/31 | 0 | 0/0 | 58.0 | OK | session-lKeNsh | da6571a00c6b |
| Q40 | 15:28:19 | -4612080456469630897 | old growth pine taiga | 72 | 1802 | 4 | 11 | 37/37 | 0 | 0/0 | 49.9 | OK | session-0kXjaE | c904f6da10b0 |
| Q41 | 15:30:07 | 987605953952651987 | plains | 64 | 1803 | 1 | 1 | 26/28 | 0 | 0/0 | 82.4 | OK | session-zBk9ay | 9066d8e46294 |
| Q42 | 15:31:55 | -3921245457508179663 | plains | 70 | 1802 | 4 | 11 | 36/36 | 0 | 0/0 | 41.5 | OK | session-wWJuoR | 0cb13265efde |
| Q43 | 15:33:41 | -5462543313087442008 | plains | 72 | 1802 | 0 | 0 | 6/34 | 0 | 0/0 | — | OK | session-BnxiIJ | 6fc8990e7ff4 |
| Q44 | 15:35:29 | 7515534595507158181 | forest | 78 | 1803 | 1 | 1 | 25/29 | 0 | 0/0 | 54.9 | OK | session-IVYM5f | 46d346a3d06a |
| Q45 | 15:37:19 | -2290950052557651189 | snowy plains | 71 | 1804 | 0 | 0 | 12/16 | 0 | 0/0 | — | OK | session-E7eheR | ceede483bd16 |
| Q46 | 15:39:07 | 1650001411553637327 | forest | 68 | 1803 | 4 | 6 | 34/34 | 0 | 0/0 | 66.5 | OK | session-MytCSC | 233b26decbdf |
| Q47 | 15:40:53 | 4688303272859536842 | forest | 65 | 1803 | 4 | 11 | 37/37 | 0 | 0/0 | 42.3 | OK | session-OByddw | 1e3d1454c603 |
| Q48 | 15:42:42 | -4933290124568469781 | birch forest | 91 | 1803 | 4 | 11 | 38/38 | 0 | 0/0 | 37.5 | OK | session-z7gSRW | 4233df6a4e71 |

</details>

| Start | Included | Issue |
| --- | --- | --- |
| Q29 | no | mode or disconnect, replay error |

Forest starts delivered in 9 of 13 cases (28 projects), plains in 7 of 10 (20 projects) and snowy plains in 1 of 5 (one project). Samples for individual biomes are small. The only death was to a zombie in Q33. No short run exercised a swim plan.

Q01, the largest signed 64-bit seed, spawned on plains at Y=113 and led the short runs with five completions. Q02, the smallest seed, spawned in jagged peaks at Y=151. It completed 19 of 19 skills without delivering a project. Q06 in badlands had the same outcome with 20 of 20 successful skills. Q29 is retained in the log for traceability and excluded from all totals. See [the stopping point](#second-window-and-stopping-point) for the two interrupted sessions.

<details>
<summary>Measured terrain around each early start</summary>

I decoded 4,225 columns per world directly from region files. Y is the saved initial spawn elevation. Relief is the 90th minus the 10th percentile of the motion-blocking height excluding leaves. Cover uses only the uppermost non-air block. Tree includes leaves and logs. Rock includes stone variants and gravel. Biomes counts distinct biome names one block above that surface. The biome at the player’s feet is the spawn label.

| Pilot | Spawn biome | Y | Relief | Water | Snow | Sand | Tree | Rock | Biomes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Q01 | plains | 113 | 10 | 0.0% | 0.0% | 0.0% | 29.6% | 0.4% | 3 |
| Q02 | jagged peaks | 151 | 24 | 0.7% | 99.3% | 0.0% | 0.0% | 0.0% | 3 |
| Q03 | snowy taiga | 125 | 17 | 0.0% | 97.3% | 0.0% | 0.7% | 0.0% | 1 |
| Q04 | forest | 119 | 47 | 0.0% | 2.3% | 0.0% | 40.4% | 0.0% | 3 |
| Q05 | forest | 96 | 30 | 1.8% | 0.0% | 0.0% | 47.5% | 0.0% | 2 |
| Q06 | badlands | 80 | 19 | 0.0% | 0.0% | 94.0% | 0.0% | 0.0% | 2 |
| Q07 | sparse jungle | 73 | 5 | 0.2% | 0.0% | 0.0% | 12.2% | 0.2% | 2 |
| Q08 | forest | 73 | 6 | 0.0% | 0.0% | 0.1% | 50.0% | 0.2% | 2 |
| Q09 | plains | 67 | 7 | 12.6% | 0.0% | 0.4% | 22.0% | 4.3% | 3 |
| Q10 | forest | 98 | 8 | 0.0% | 0.0% | 0.0% | 59.8% | 0.0% | 2 |
| Q11 | plains | 75 | 10 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 1 |
| Q12 | savanna | 110 | 24 | 6.2% | 0.0% | 0.0% | 9.8% | 5.3% | 3 |
| Q13 | dark forest | 75 | 5 | 44.8% | 0.0% | 3.2% | 37.8% | 0.0% | 3 |
| Q14 | sunflower plains | 82 | 42 | 0.0% | 0.0% | 0.0% | 0.0% | 8.3% | 2 |
| Q15 | flower forest | 67 | 3 | 0.1% | 0.0% | 0.0% | 39.7% | 0.4% | 2 |
| Q16 | forest | 77 | 7 | 3.5% | 0.0% | 0.1% | 48.6% | 0.0% | 2 |
| Q17 | snowy plains | 72 | 19 | 0.0% | 98.6% | 0.0% | 0.2% | 0.0% | 2 |
| Q18 | plains | 64 | 5 | 13.1% | 0.0% | 3.2% | 0.0% | 0.1% | 3 |
| Q19 | snowy taiga | 71 | 7 | 0.0% | 97.4% | 0.0% | 1.9% | 0.0% | 2 |
| Q20 | bamboo jungle | 79 | 8 | 20.5% | 0.0% | 1.5% | 44.1% | 0.6% | 3 |
| Q21 | beach | 67 | 8 | 41.1% | 0.0% | 8.9% | 23.6% | 0.3% | 3 |
| Q22 | snowy plains | 72 | 6 | 0.0% | 98.1% | 0.0% | 0.0% | 0.0% | 1 |
| Q23 | plains | 67 | 17 | 0.0% | 0.0% | 0.0% | 2.5% | 0.0% | 2 |
| Q24 | sparse jungle | 66 | 5 | 9.3% | 0.0% | 0.7% | 12.6% | 0.6% | 2 |
| Q25 | forest | 64 | 10 | 0.0% | 0.0% | 0.0% | 43.8% | 0.0% | 1 |
| Q26 | dark forest | 76 | 9 | 0.0% | 0.0% | 0.0% | 76.9% | 0.0% | 1 |
| Q27 | taiga | 69 | 7 | 42.8% | 0.0% | 1.2% | 29.8% | 0.0% | 3 |
| Q28 | snowy plains | 69 | 9 | 0.0% | 98.3% | 0.0% | 0.1% | 0.0% | 1 |
| Q30 | jungle | 72 | 20 | 3.5% | 0.0% | 0.0% | 70.5% | 0.2% | 2 |
| Q31 | plains | 73 | 6 | 3.2% | 0.0% | 0.0% | 0.0% | 0.4% | 1 |
| Q32 | forest | 69 | 11 | 5.6% | 0.0% | 10.7% | 37.5% | 4.9% | 3 |
| Q33 | snowy plains | 68 | 9 | 0.0% | 98.4% | 0.0% | 0.1% | 0.0% | 2 |
| Q34 | plains | 49 | 9 | 0.1% | 0.0% | 0.0% | 1.4% | 3.1% | 1 |
| Q35 | birch forest | 70 | 8 | 35.2% | 0.0% | 0.0% | 26.0% | 16.7% | 4 |
| Q36 | forest | 82 | 18 | 0.0% | 0.0% | 0.0% | 47.6% | 0.0% | 1 |
| Q37 | forest | 63 | 1 | 10.1% | 0.0% | 25.0% | 30.8% | 0.0% | 3 |
| Q38 | taiga | 103 | 29 | 0.0% | 33.6% | 0.0% | 32.7% | 0.0% | 3 |
| Q39 | forest | 70 | 8 | 2.7% | 0.0% | 0.1% | 46.7% | 0.0% | 1 |
| Q40 | old growth pine taiga | 72 | 28 | 10.4% | 0.0% | 0.0% | 33.3% | 0.4% | 2 |
| Q41 | plains | 64 | 6 | 28.4% | 0.0% | 0.1% | 1.4% | 0.0% | 4 |
| Q42 | plains | 70 | 10 | 18.8% | 0.0% | 0.0% | 2.0% | 29.3% | 4 |
| Q43 | plains | 72 | 9 | 24.3% | 0.0% | 0.0% | 0.0% | 0.7% | 2 |
| Q44 | forest | 78 | 20 | 11.9% | 0.0% | 0.1% | 34.6% | 17.4% | 2 |
| Q45 | snowy plains | 71 | 5 | 0.0% | 98.1% | 0.0% | 0.0% | 0.0% | 1 |
| Q46 | forest | 68 | 4 | 0.0% | 0.0% | 0.0% | 51.7% | 0.0% | 1 |
| Q47 | forest | 65 | 7 | 0.0% | 0.0% | 1.2% | 50.5% | 0.0% | 2 |
| Q48 | birch forest | 91 | 22 | 0.0% | 0.0% | 0.0% | 42.6% | 0.0% | 2 |

</details>

## Open-world production

CE and CD use the current code. HE and HD use commit `70c8216`. E means earned memory and D means default memory. Every row uses the same V3 search base and V5.3 head. Each run lasts 15 minutes. The table includes the unpaired desert run P17. All matched comparisons exclude it.

| Arm | Runs | Delivered ≥1 | Projects (mean) | Blocked (0 steps) | Units | Skills OK | Deaths | Death-free |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE | 5 | 5 | 50 (10.00) | 3 (0) | 116 | 1,011/1,186 (85.2%) | 22 | 1 |
| HE | 4 | 4 | 36 (9.00) | 12 (1) | 89 | 756/970 (77.9%) | 21 | 1 |
| CD | 4 | 4 | 42 (10.50) | 4 (0) | 100 | 860/961 (89.5%) | 23 | 0 |
| HD | 4 | 4 | 41 (10.25) | 169 (153) | 96 | 901/976 (92.3%) | 21 | 0 |

### Matched comparisons

For each shared seed, subtract the second run from the first. A positive project or unit difference favors the first. Negative values favor it for blocks and deaths. W / T / L counts more, equal or fewer completed projects. The intervals resample whole seed pairs, with 10,000 draws and a fixed seed of 20261224. Intervals appear from five pairs onward. They describe variation in this sample.

| First − second | Seeds | Δ projects | 95% interval | W / T / L | Δ units | Δ blocks | Δ deaths |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE − HE | 4 | +2.50 | — | 3 / 1 / 0 | +4.00 | -2.2 | +0.25 |
| CD − HD | 4 | +0.25 | — | 1 / 2 / 1 | +1.00 | -41.2 | +0.50 |
| CE − CD | 4 | +1.00 | — | 2 / 2 / 0 | +1.25 | -0.2 | -0.25 |
| HE − HD | 4 | -1.25 | — | 0 / 3 / 1 | -1.75 | -39.2 | +0.00 |

### Effects across both settings

Each complete seed contributes one difference. For chest return, average the current runs and subtract the two prior runs’ average. For earned memory, average both earned runs and subtract both default runs’ average. Drop-one shows how the project estimate changes when each seed is omitted in turn. These are descriptive checks on the same data.

| Change | Seeds | Δ projects | 95% interval | W / T / L | Drop-one range | Δ ready blocks | Δ deaths |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chest return | 4 | +1.38 | — | 2 / 1 / 1 | -0.17 to +2.17 | -20.88 | +0.38 |
| Earned memory | 4 | -0.12 | — | 1 / 2 / 1 | -0.33 to +0.17 | -20.88 | -0.12 |

### Does the change transfer to new seeds?

The two prior-study seeds were known before the test. The other seeds came from the fixed generator in the study design. Rows show current / prior totals across both memory settings. The project difference is per run and each seed contributes one average difference. This is a descriptive split of the primary sample.

| Terrain | Seeds | Projects | Δ per run | 95% interval | W / T / L | Ready blocks | Deaths |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Prior study | 2 | 48 / 36 | +3.00 | — | 1 / 1 / 0 | 6 / 173 | 17 / 17 |
| Generated | 2 | 40 / 41 | -0.25 | — | 1 / 0 / 1 | 0 / 0 | 28 / 25 |

### What happened at the chest

| Arm | Ready, no store | Back offered | Eligible | Runs using it | Walks OK | Then complete | Ready blocks | 0-step blocks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE | 14 | 34 | 12 | 3 | 10/12 (83.3%) | 10 | 2 | 0 |
| HE | 4 | 0 | 0 | 0 | — | 0 | 4 | 1 |
| CD | 15 | 15 | 11 | 2 | 7/11 (63.6%) | 5 | 4 | 0 |
| HD | 169 | 0 | 0 | 0 | — | 0 | 169 | 153 |

“Ready, no store” counts decision menus in which the bot knew the chest and its stock, held enough to finish and had no matching store action. A return can also be offered before a batch is ready. Walks OK counts finished attempts. Then complete counts projects completed after a successful walk. A blocked proposal can immediately recur, sometimes without a skill. Zero-step blocks are a subset of all blocks.

The action filter matched the logged eligible sets in 1,983/1,983 project menus across 17 runs. On 23 menus, removing the new skill and applying the prior rules changed a sole return to no choice. There were 0 other eligibility differences. These comparisons hold the observed choices and outcomes fixed.

<details>
<summary>How many distinct deliveries were affected?</summary>

A ready block can recur, so one run can contribute hundreds of proposals. I counted each item type once per run before measuring repeats. A repeated proposal consumes time and may eventually succeed.

| Code | Runs affected | Ready blocks | Run–item pairs | Repeats | With 0 steps | Largest single run |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Current | 2/9 | 6 | 6 | 0 | 0 | P06 · 4 |
| Prior | 3/8 | 173 | 16 | 157 | 154 | P03 · 157 |

</details>

<details>
<summary>Every primary return attempt and its project outcome</summary>

Recorded 23 selections across 5 runs. 17 walks succeeded, 6 failed and 0 were interrupted. Median successful walk time was 9.62 seconds. The time includes the action and policy save. Deposit counts refer to the entire proposal. Multiple walks may belong to one proposal.

| Run | Proposal | Item | At s | Range | Walk | Seconds | Units | End |
| --- | ---: | --- | ---: | ---: | --- | ---: | ---: | --- |
| P06 | 4 | spruce boat | 134.29 | 106.24 | failed | 16.12 | 0 | blocked |
| P06 | 5 | composter | 200.1 | 70.52 | succeeded | 15.43 | 1 | completed |
| P06 | 7 | barrel | 262.81 | 71.37 | succeeded | 15.83 | 1 | completed |
| P06 | 8 | spruce trapdoor | 322.97 | 105.29 | failed | 16.11 | 0 | blocked |
| P06 | 9 | spruce door | 403.85 | 112.73 | failed | 16.12 | 0 | blocked |
| P06 | 10 | spruce trapdoor | 421.28 | 47.34 | succeeded | 9.42 | 2 | completed |
| P06 | 11 | spruce door | 477.59 | 57.63 | succeeded | 11.87 | 3 | completed |
| P06 | 12 | spruce fence | 544.94 | 106.29 | failed | 16.12 | 0 | blocked |
| P06 | 13 | spruce fence | 599.05 | 44.19 | succeeded | 9.87 | 3 | completed |
| P07 | 4 | spruce boat | 134.53 | 106.31 | failed | 16.11 | 0 | blocked |
| P07 | 5 | composter | 182.66 | 42.73 | succeeded | 9.22 | 1 | completed |
| P07 | 8 | spruce trapdoor | 316.49 | 105.31 | failed | 16.12 | 0 | blocked |
| P07 | 9 | spruce fence | 372.13 | 72.41 | succeeded | 15.93 | 3 | completed |
| P07 | 11 | spruce door | 435.93 | 35.59 | succeeded | 7.72 | 3 | completed |
| P07 | 14 | barrel | 818.3 | 46.94 | succeeded | 9.86 | 1 | completed |
| P14 | 11 | red dye | 223.5 | 24.41 | succeeded | 4.57 | 1 | completed |
| P14 | 13 | orange dye | 280.29 | 26.25 | succeeded | 6.08 | 2 | completed |
| P15 | 11 | red dye | 746.01 | 46.67 | succeeded | 11.11 | 0 | respawn |
| P15 | 12 | yellow dye | 852.89 | 43.43 | succeeded | 10.44 | 0 | respawn |
| P17 | 1 | oak fence gate | 164.08 | 37.22 | succeeded | 8.54 | 1 | completed |
| P17 | 2 | sugar | 191.52 | 38.74 | succeeded | 7.89 | 1 | completed |
| P17 | 3 | ladder | 231.32 | 36.91 | succeeded | 8.3 | 3 | completed |
| P17 | 4 | oak slab | 314.9 | 39.1 | succeeded | 9.62 | 6 | completed |

</details>

#### Goods in hand while the chest is out of view

A second case falls outside the “ready, no store” count above. The inventory and last recorded stock cover the order, but the client cannot see a chest block. Stock can be stale. Hidden counts such menus without a matching store action. An offered return is a physical skill. The [order rules](../src/order-policy.ts) still require a visible chest for the return to be selected. Proposals are counted once per run and proposal number, regardless of how many times this happened. Other endings include respawn and cut-off.

| Arm | Runs | Hidden | Offered | Selected | Explore | Proposals | Done | Budget | Blocked |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE | 1/5 | 20 | 20 | 0 | 20 | 2 | 0 | 1 | 0 |
| HE | 1/4 | 38 | 0 | 0 | 34 | 5 | 0 | 1 | 4 |
| CD | 0/4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| HD | 1/4 | 26 | 0 | 0 | 26 | 2 | 0 | 1 | 0 |

P05 had the largest count with 38 affected menus. The longest sequence of identical exploration choices was 18 in P05 (explore_south, spruce_trapdoor, from 210 s to 272 s within one segment). This sequence is measured across all menus and can include successful movement.

**Snowy plains, seed 42896.** Both earlier-code runs stopped at three projects and ten units, with their last completion by 81 seconds. Both current runs reached nine projects and 21 units. Nine current returns from 35.59–72.41 blocks succeeded and the associated orders completed. All six from 105.29–112.73 blocks failed and the proposals blocked. Those failures took 16.11–16.12 seconds each including the policy save. The [return skill](../src/gameplay.ts#L736) allows 30 seconds, but [navigation](../src/navigation.ts#L282) has an inner 16-second timer. Timing is consistent with that timer. A failed walk only reports a generic return error, so the exact exception is unavailable.

**Forest, seed 5301.** All four versions finished 15 projects and delivered 37 units. Even the earlier version with 157 ready blocks finished all 15, though it had only six by minute ten. The two current runs never had to select the new skill. Seed 5301 illustrates how repeated proposals inflate block counts without necessarily changing the final score.

**Old-growth birch forest, seed −88031102.** Three versions finished nine projects and stored 21 units. P12 finished ten and stored 22, despite nine deaths. There were no blocked proposals and no returns across these four servers. Completion and survival can move independently.

### Skills and survival

| Arm | Logs | Craft | Store | Explore | Done by 10m | After death | Meals | Mean retained | Route updates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE | 252/317 (79.5%) | 250/250 (100.0%) | 291/291 (100.0%) | 165/265 (62.3%) | 49 | 6 | 0 | 10.2 | 66 |
| HE | 198/294 (67.3%) | 194/194 (100.0%) | 231/231 (100.0%) | 92/201 (45.8%) | 35 | 0 | 1 | 11.5 | 47 |
| CD | 220/298 (73.8%) | 224/224 (100.0%) | 251/251 (100.0%) | 105/118 (89.0%) | 41 | 0 | 0 | 64.0 | 31 |
| HD | 245/301 (81.4%) | 264/264 (100.0%) | 234/234 (100.0%) | 108/117 (92.3%) | 32 | 0 | 0 | 64.0 | 45 |

Success fractions use finished skills. Storage here includes neutral play. “Done by 10m” and “After death” count projects, and can overlap. Retention counts exact original entries in the 64-slot base memory. Route updates count writes to the V5.3 filter. Neither count establishes a benefit on its own.

Primary skill failures by leading category — no route 502, missed pickup 48, navigation timeout 7, chest return 6. Leading recorded causes of death — zombie 57, spider 10, creeper 9, skeleton 7.

<details>
<summary>Seed comparison · completed projects / blocked proposals / deaths</summary>

| Seed | Spawn biomes | CE | HE | CD | HD |
| --- | --- | ---: | ---: | ---: | ---: |
| 5301 | forest | 15 / 0 / 4 | 15 / 2 / 8 | 15 / 0 / 8 | 15 / 157 / 2 |
| 42896 | snowy plains | 9 / 2 / 2 | 3 / 8 / 0 | 9 / 4 / 3 | 3 / 12 / 7 |
| -88031102 | old growth birch forest | 10 / 0 / 9 | 9 / 0 / 6 | 9 / 0 / 4 | 9 / 0 / 7 |
| -2058841310 | birch forest | 12 / 1 / 7 | 9 / 2 / 7 | 9 / 0 / 8 | 14 / 0 / 5 |
| -1619064627 | desert | 4 / 0 / 0 | — | — | — |

</details>

<details>
<summary>Where time went and which skills failed</summary>

The four failure columns group common messages. Other reasons make up the remainder. Late crafts succeeded after a delayed inventory update. Failure time averages seconds per run from decision to logged failure, including policy updates and saves. Cuts are selections without a finished skill. A gap over 60 seconds may include swimming, repeated blocked proposals or other controller work.

| Arm | All failed | No route | Pickup | Nav timeout | Craft failed | Late crafts | Failure s | Cuts | Runs with gap >60 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE | 175 | 158 | 12 | 3 | 0 | 49 | 156.9 | 20 | 0 |
| HE | 214 | 198 | 14 | 2 | 0 | 38 | 165.2 | 16 | 0 |
| CD | 101 | 88 | 8 | 0 | 1 | 34 | 95.6 | 21 | 0 |
| HD | 75 | 58 | 14 | 2 | 0 | 49 | 96.6 | 19 | 0 |

The longest gaps between finished skills occurred in P14 (41 s), P11 (27 s), P04 (24 s).

</details>

### Replay exception at death

The stock [audit](../benchmark/free-audit.ts) clears the pending action on death. In the flagged traces the game logged a matching skill result later in the same segment, before the next spawn. The original logs were left intact. In a separate diagnostic copy I moved only each death marker after that skill, preserving every line byte-for-byte. For Order-only cases the standard replay then reproduced the recorded choices, scores, updates and final checkpoints. Any cases with an additional guard failure are listed separately. These sessions count in full-window gameplay totals and are labeled **Order**. They remain raw audit failures. The table in the disclosure below also reports the comparison restricted to clean raw replays.

<details>
<summary>Trace positions and strict replay comparison</summary>

| Run | Segment | Death / skill lines | Action | Delay ms |
| --- | ---: | ---: | --- | ---: |
| P02 | 33 | 646 / 647 | gather_log_1 | 109 |
| P04 | 19 | 605 / 606 | store_birch_log | 29 |

| First − second | Seeds | Δ projects | 95% interval | W / T / L | Δ units | Δ blocks | Δ deaths |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE − HE | 3 | +3.33 | — | 3 / 0 / 0 | +5.33 | -2.3 | +1.67 |
| CD − HD | 3 | +0.33 | — | 1 / 1 / 1 | +1.33 | -2.7 | -1.33 |
| CE − CD | 3 | +1.33 | — | 2 / 1 / 0 | +1.67 | -0.3 | +1.00 |
| HE − HD | 3 | -1.67 | — | 0 / 2 / 1 | -2.33 | -0.7 | -2.00 |

</details>

### Projects selected with danger present

**Guard is a failed raw audit.** The [free-play loop](../src/free-play.ts#L79) checks hunger and nearby enemies before selecting a project. It can await a policy reset and then take a fresh observation for the logged decision. The [audit](../benchmark/free-audit.ts#L76) requires that observation to show hunger of at least 14 and no hostiles. The rows below violate this requirement. The first view is absent from the trace, so the exact timing of a change in the surroundings is unknown.

Across 1 affected runs there were 1 such decisions. A separate read-only diagnostic reported each violation. Given 336 recorded skill outcomes, it reproduced all 412 choices and scores, the updates and the final saved parameters. It also checked 13 one-unit project transfers and 6 completions against the logged inventories. All of these runs remain in the full-window gameplay tables. None count as clean replays. **Both** means the trace also had a late result after death.

| Run | Line | UTC | Segment | Food | Hostiles | Order | Selected | Next |
| --- | ---: | --- | --- | ---: | ---: | --- | --- | --- |
| H02 | 1051 | 06:31:59 | 138 | 20 | 1 | spruce trapdoor | gather log 1 | failed |

In H02, a spruce trapdoor proposal began at line 1050. The next decision arrived 23 ms later with one nearby hostile and full food. Gathering failed with “No walkable route found”. The following decision returned to neutral play with two hostiles nearby. The trace does not show that the hostile caused the failed path.

<details>
<summary>How much do the raw replay exceptions affect the results?</summary>

Each pair matches on seed. The code comparison also matches memory, while the memory comparison matches code. Each complete pair gets equal weight. One seed can contribute two pairs. These are arithmetic differences per run, with no claim that pairs on the same seed are independent. Clean columns keep a pair only when both original traces passed the full, unmodified audit.

| Comparison | All pairs | Clean pairs | Δ projects, all | Δ projects, clean | Δ deaths, all | Δ deaths, clean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| P · current − prior | 8 | 6 | +1.38 | +1.83 | +0.38 | +0.17 |
| P · earned − default | 8 | 6 | -0.12 | -0.17 | -0.12 | -0.50 |
| H · current − prior | 1 | 0 | +3.00 | — | +16.00 | — |

</details>

## Hard Survival

The H runs use the same V3 base, V5.3 head, controller, new world and private state as the main comparison, with Hard difficulty and a longer time window. They receive no supplies or operator help. Matched pairs use two independent Paper processes on this machine. The saved world must report difficulty 3, the exact seed, structures on, Survival mode and at least 98% of 24,000 play ticks.

| Arm | Runs | Delivered ≥1 | Projects (mean) | Blocked (0 steps) | Units | Skills OK | Deaths | Death-free |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE | 1 | 1 | 9 (9.00) | 0 (0) | 21 | 296/313 (94.6%) | 36 | 0 |
| HE | 1 | 1 | 6 (6.00) | 64 (58) | 13 | 319/336 (94.9%) | 20 | 0 |

Each cell below gives completed projects / additional completions after minute 15 from spawn / deaths. Simultaneous starts can have different spawn locations.

| Seed | Spawn biome | CE | HE | CD | HD |
| --- | --- | ---: | ---: | ---: | ---: |
| 42896 | snowy plains | 9 / 0 / 36 | 6 / 0 / 20 | — | — |

| First − second | Pairs | Δ projects | W / T / L | Δ units | Δ deaths | Δ ready blocks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CE − HE | 1 | +3.00 | 1 / 0 / 0 | +8.00 | +16.00 | -64.00 |

<details>
<summary>Return outcomes on Hard</summary>

| Arm | Ready, no store | Back offered | Eligible | Runs using it | Walks OK | Then complete | Ready blocks | 0-step blocks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CE | 3 | 10 | 3 | 1 | 3/3 (100.0%) | 3 | 0 | 0 |
| HE | 64 | 0 | 0 | 0 | — | 0 | 64 | 58 |

</details>

**Snow, earned memory.** H01 completed nine projects and 21 project deposits, including successful returns from 75.13, 76.13 and 38.22 blocks. H02 completed six projects and 13 deposits. The prior controller blocked 64 ready proposals, 58 without a finished step. H01 took its last delivery at 380 seconds and H02 at 174 seconds. All 56 deaths across the pair came later, with no further completions. H01 alone recorded 17 deaths to strays and 13 to skeletons. One chain had 18 deaths with no gap above 30 seconds. H02 had a project-guard failure, so this pair does not enter clean-only comparisons. These players spawned at different coordinates on the same seed.

### Repeated deaths and recovery

Died counts runs with at least one death. Early counts deaths within 600 seconds of initial spawn. First is the median seconds to first death among runs with a death. Repeat counts deaths within 30 seconds of the previous death, including respawn time. Chain is the longest such sequence including its initial death. Recovered requires another completed project after the first death. A late death can leave little time to recover. Mob counts come from the server’s saved killed-by statistics and can omit environmental causes.

| Group | Died | Deaths | Early | First | Repeat | Chain | Recovered | Top mobs |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | --- |
| Normal 15m | 15/17 | 87 | 3 | 755 | 48 | 8 in P02 | 2/15 (13.3%) | zombie 57, spider 10 |
| Hard 20m | 2/2 | 56 | 0 | 674 | 45 | 18 in H01 | 0/2 (0.0%) | stray 20, skeleton 14 |

### Would a different setting choose another skill?

For each completed trace a second worker starts at the same base checkpoint, changes one setting and scores the exact same menus. It receives the actual recorded action and outcome after each decision, even when it preferred another action. Eligible sets must agree. The fractions count different first choices among menus with at least two legal skills. No-choice and forced menus are excluded from both denominators.

| Source runs | Change | Runs | All menus | Project flips | Neutral flips | Runs with flips | Checked UTC |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Production | Earned ↔ default | 17 | 4352 | 3/1,305 (0.2%) | 30/2,159 (1.4%) | 12 | 15:31:21 |
| Production | V5.3 ↔ V5.1 | 17 | 4352 | 3/1,305 (0.2%) | 0/2,159 (0.0%) | 2 | 15:31:22 |
| Hard | Earned ↔ default | 2 | 748 | 0/182 (0.0%) | 7/371 (1.9%) | 2 | 06:36:04 |
| Hard | V5.3 ↔ V5.1 | 2 | 748 | 0/182 (0.0%) | 0/371 (0.0%) | 0 | 06:36:05 |

This isolates ranking differences under the same observations. It cannot tell us what the alternate action would have done in Minecraft. A head swap leaves the common base in charge of neutral actions.

### How often did local route memory affect a choice?

Project exploration counts selected directions, including interrupted attempts. Revisit requires the same ordered item and the same eight-block site as an earlier exploration choice in this server. Menus have at least two eligible options, including a compass direction. Scored counts those with a nonzero route component on an eligible option. For each menu I removed only that recorded component and recomputed the winner. A flip is an immediate ranking change. The original play history stays fixed. Writes counts changes to the V5.3 route filter, including any outside project menus.

| Runs | N | Exploration | Revisit | Menus | Scored | Flips | Runs with flips | Writes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Primary | 17 | 207 | 14/207 (6.8%) | 880 | 13 | 3/880 (0.3%) | 2 | 189 |
| Hard | 2 | 54 | 0/54 (0.0%) | 142 | 0 | 0/142 (0.0%) | 0 | 45 |

## Controlled chest checks

These are separate flat Survival servers on loopback port 25571. Each case gives the bot birch doors, sets its starting position, and uses a frozen V5.3 pair, the real action menu and the real movement and storage skills. The test reads the chest and player inventory directly from Paper before and after. Only the fixture uses commands. These trials never enter open-world totals.

| Snapshot | Accessible targets delivered | Net delivered units | Units left in hand |
| --- | ---: | ---: | ---: |
| current | 9/9 (100.0%) | 12 | 0 |
| head | 2/9 (22.2%) | 2 | 10 |

“Sealed” is a negative control. “Partial” and “unknown” record the first choice only. Every other trial lets the selected return and storage actions run. Top-up starts with one item in the chest. Detour requires walking around a wall. Distances are Euclidean blocks from the initial feet cell to the chest.

<details>
<summary>Fixture results by server</summary>

| ID | UTC | Case | Source | Range | Given | Choices | Walk s | Chest/goal | Held |
| --- | --- | --- | --- | ---: | ---: | --- | ---: | ---: | ---: |
| F01 | 02:38:54 | local | current | 3.0 | 1 | store | — | 1/1 | 0 |
| F02 | 02:39:26 | local | head | 3.0 | 1 | store | — | 1/1 | 0 |
| F03 | 02:40:02 | edge | head | 23.0 | 1 | store | — | 1/1 | 0 |
| F04 | 02:40:37 | edge | current | 23.0 | 1 | store | — | 1/1 | 0 |
| F05 | 02:41:15 | boundary | current | 24.0 | 1 | back → store | 3.78 | 1/1 | 0 |
| F06 | 02:41:47 | boundary | head | 24.0 | 1 | stop | — | 0/1 | 1 |
| F07 | 02:42:17 | fullbatch | head | 26.0 | 3 | stop | — | 0/3 | 3 |
| F08 | 02:42:54 | fullbatch | current | 26.0 | 3 | back → store ×3 | 4.13 | 3/3 | 0 |
| F09 | 02:43:33 | topup | current | 30.0 | 2 | back → store ×2 | 4.87 | 3/3 | 0 |
| F10 | 02:44:05 | topup | head | 30.0 | 2 | stop | — | 1/3 | 2 |
| F11 | 02:44:35 | diagonal | head | 28.3 | 1 | stop | — | 0/1 | 1 |
| F12 | 02:45:10 | diagonal | current | 28.3 | 1 | back → store | 4.53 | 1/1 | 0 |
| F13 | 02:45:49 | detour | current | 28.0 | 1 | back → store | 5.78 | 1/1 | 0 |
| F14 | 02:46:22 | detour | head | 28.0 | 1 | stop | — | 0/1 | 1 |
| F15 | 02:46:52 | distant | head | 48.0 | 1 | stop | — | 0/1 | 1 |
| F16 | 02:47:31 | distant | current | 48.0 | 1 | back → store | 8.03 | 1/1 | 0 |
| F17 | 02:48:15 | limit | current | 63.0 | 1 | back → store | 10.74 | 1/1 | 0 |
| F18 | 02:48:47 | limit | head | 63.0 | 1 | stop | — | 0/1 | 1 |
| F19 | 02:53:58 | sealed | head | 28.0 | 1 | stop | — | 0/1 | 1 |
| F20 | 02:54:58 | sealed | current | 28.0 | 1 | back failed → store failed → store failed → store failed → stop | 11.20 | 0/1 | 1 |
| F21 | 02:55:11 | partial | current | 27.0 | 1 | explore_east | — | 0/3 | 1 |
| F22 | 02:55:41 | partial | head | 27.0 | 1 | explore_east | — | 0/3 | 1 |
| F23 | 02:56:10 | unknown | head | 27.0 | 1 | explore_east | — | 0/1 | 1 |
| F24 | 02:56:23 | unknown | current | 27.0 | 1 | explore_east | — | 0/1 | 1 |

</details>

**The 24-block boundary is real.** Both versions delivered at 3 and 23 blocks. At 24 blocks the previous version had no legal delivery action. The current version walked back in 3.78 seconds and then stored the item. Across the seven reachable starts at or beyond 24 blocks, the current version delivered 7/7 and the previous version 0/7. The median successful return took 4.87 seconds, with a range of 3.78–10.74 seconds. This includes a detour, a diagonal route and a three-item order. Each layout was run once per version.

**The cost of an unreachable target.** In F20 the sealed wall stopped the bot five blocks from the chest. The 11.20-second walk failed, then the bot tried to store three times. All three attempts produced “No walkable route found”. The sequence took 30.13 seconds including the test’s 0.9-second gaps. F19 stopped immediately. Both versions kept the door and the chest stayed empty. The retry guard can stop a second return while still allowing three costly store attempts once the bot crosses into storage range.

**When the bot waits.** With one of three required doors or with an uninspected chest 27 blocks away, both versions chose to explore east. The current executor offered a return in both cases, but the controller ruled it out. F21–F24 test only this first choice. Eventual delivery remains unknown. Paper confirmed that all starting items were accounted for in the chest and player inventory across 24 independent servers.

### Long approaches and unloaded chests

This follow-up uses the open-world view distance of seven chunks in an isolated flat fixture. P05 recorded a ready order roughly 105 blocks from the placed chest. I checked pairs at 80, 92, 96, 105, 112, 128 and 160 blocks plus a diagonal start (72, 72). These new tests are separate from F01–F24. Each begins after a verified empty chest, one birch door and a move to the stated coordinates. The bot waits for chunks and 40 ticks. Only return and storage commands run. If the policy chooses a different skill, I record that choice and stop.

| Code | Loaded | Tests | Walk OK | Stored | Stored after failed walk |
| --- | --- | ---: | ---: | ---: | ---: |
| current | yes | 7 | 2/7 (28.6%) | 6/7 (85.7%) | 4 |
| current | no | 1 | — | 0/1 (0.0%) | 0 |
| prior | yes | 7 | — | 0/7 (0.0%) | 0 |
| prior | no | 1 | — | 0/1 (0.0%) | 0 |

“Loaded” requires the client to see the chest block. A known server location can fall outside the client’s view. “Left” measures distance at the end of the walk before storage. The walk result and the inventory outcome can differ.

<details>
<summary>Range, selection and server inventory by test</summary>

| ID | UTC | x, z | Code | Range | Loaded | Offered | First | Walk · s | Left | Item |
| --- | --- | ---: | --- | ---: | --- | --- | --- | ---: | ---: | --- |
| D01 | 05:28:42 | 80, 0 | current | 80.0 | yes | yes | walk | OK · 13.72 | 3.0 | stored |
| D02 | 05:29:23 | 80, 0 | prior | 80.0 | yes | no | stop | — | — | kept |
| D03 | 05:29:59 | 92, 0 | prior | 92.0 | yes | no | stop | — | — | kept |
| D04 | 05:30:53 | 92, 0 | current | 92.0 | yes | yes | walk | OK · 15.88 | 3.0 | stored |
| D05 | 05:31:51 | 96, 0 | current | 96.0 | yes | yes | walk | Fail · 16.0 | 7.0 | stored |
| D06 | 05:32:32 | 96, 0 | prior | 96.0 | yes | no | stop | — | — | kept |
| D07 | 05:33:08 | 105, 0 | prior | 105.0 | yes | no | stop | — | — | kept |
| D08 | 05:34:04 | 105, 0 | current | 105.0 | yes | yes | walk | Fail · 16.0 | 16.0 | stored |
| D09 | 05:35:03 | 72, 72 | current | 101.8 | yes | yes | walk | Fail · 16.0 | 12.7 | stored |
| D10 | 05:35:44 | 72, 72 | prior | 101.8 | yes | no | stop | — | — | kept |
| D11 | 05:36:21 | 112, 0 | prior | 112.0 | yes | no | stop | — | — | kept |
| D12 | 05:37:18 | 112, 0 | current | 112.0 | yes | yes | walk | Fail · 16.0 | 23.0 | stored |
| D13 | 05:38:16 | 128, 0 | current | 128.0 | yes | yes | walk | Fail · 16.0 | 39.0 | kept |
| D14 | 05:38:38 | 128, 0 | prior | 128.0 | yes | no | stop | — | — | kept |
| D15 | 05:39:16 | 160, 0 | prior | 160.0 | no | no | explore east | — | — | kept |
| D16 | 05:39:52 | 160, 0 | current | 160.0 | no | yes | explore east | — | — | kept |

</details>

**Why a failed walk can still deliver.** On flat ground D05 and D08 exhausted 16 seconds but stopped 7 and 16 blocks from the chest. Both then deposited the door, confirmed by Paper. In P06 and P07 the six failed walks on snow stopped **34.23–47.34 blocks** from the placed chest, outside direct storage range. All six proposals blocked. P06 later tried some of those items again from closer positions and delivered them. A universal maximum distance would hide this dependence on terrain and the bot’s final position.

**Two distinct limits.** At 112 blocks the current walk stopped 23 blocks away and storage succeeded. At 128 blocks the chest was still loaded, but 39 blocks remained when the walk stopped and the item stayed in hand. At 160 blocks both clients reported no chest block. The current executor still offered the remembered return, its controller excluded it and both policies chose east. These single trials locate failures in the tested layouts. They do not establish a fixed chunk-unload threshold.

### Obstacles and changing inventory

The K fixtures use separate flat Survival servers. Both versions face the same setup. The only executed skills are returning and storing. A different choice ends the test. The server counts doors in the chest and on the player before and after each attempted walk or transfer. Initial stock is inspected, then the test can change the container without updating the bot’s memory. The last two tests of each code path repeat the stock changes within direct storage range.

| Code | Tests | Fixed tasks delivered | Conserved | Overfilled | Verified stores | Stale deltas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| current | 14 | 5/5 (100.0%) | 14/14 (100.0%) | 0 | 15/15 (100.0%) | 4 |
| prior | 14 | 0/5 (0.0%) | 14/14 (100.0%) | 0 | 4/4 (100.0%) | 2 |

Fixed tasks include a single-block-wide offset bridge, alternating walls, a ten-block descent, a start 22 blocks across and ten blocks up, and a delivery with spare doors. For the inventory tests I also filled every slot with cobblestone, swapped the chest for a barrel or changed the stock before or during a batch. A target that an external change already filled earns no delivery credit. “Conserved” accounts for those external changes. “Stale deltas” counts successful store actions where the cached stock change or item removal would miss the one-unit check in [free-audit](../benchmark/free-audit.ts#L100). These are fixture observations, separate from raw open-world replay failures.

<details>
<summary>All obstacle and inventory trials</summary>

Start gives chest + player, with any subsequent external addition or removal in parentheses. Chest gives the final count / target. Held is the player’s final count.

| ID | UTC | Challenge | Code | Range | Start | Decisions | Chest | Held | Stale deltas |
| --- | --- | --- | --- | ---: | ---: | --- | ---: | ---: | ---: |
| K01 | 05:40:22 | offset bridge | current | 36.0 | 0 + 1 | walk → store | 1/1 | 0 | 0 |
| K02 | 05:40:54 | offset bridge | prior | 36.0 | 0 + 1 | stop | 0/1 | 1 | 0 |
| K03 | 05:41:24 | three walls | prior | 33.0 | 0 + 1 | stop | 0/1 | 1 | 0 |
| K04 | 05:42:10 | three walls | current | 33.0 | 0 + 1 | walk → store | 1/1 | 0 | 0 |
| K05 | 05:42:53 | high terrace | current | 37.4 | 0 + 1 | walk → store | 1/1 | 0 | 0 |
| K06 | 05:43:25 | high terrace | prior | 37.4 | 0 + 1 | stop | 0/1 | 1 | 0 |
| K07 | 05:43:55 | 3D threshold | prior | 24.2 | 0 + 1 | stop | 0/1 | 1 | 0 |
| K08 | 05:44:35 | 3D threshold | current | 24.2 | 0 + 1 | walk → store | 1/1 | 0 | 0 |
| K09 | 05:45:17 | surplus | current | 33.0 | 1 + 5 | walk → store ×2 | 3/3 | 3 | 0 |
| K10 | 05:45:50 | surplus | prior | 33.0 | 1 + 5 | stop | 1/3 | 5 | 0 |
| K11 | 05:46:22 | filled nearby | prior | 12.0 | 0 + 1 (+1) | store failed | 1/1 | 1 | 0 |
| K12 | 05:46:57 | filled nearby | current | 12.0 | 0 + 1 (+1) | store failed | 1/1 | 1 | 0 |
| K13 | 05:47:38 | filled far | current | 38.0 | 0 + 1 (+1) | walk → store failed | 1/1 | 1 | 0 |
| K14 | 05:48:10 | filled far | prior | 38.0 | 0 + 1 (+1) | stop | 1/1 | 1 | 0 |
| K15 | 05:48:41 | add one far | prior | 33.0 | 0 + 3 (+1) | stop | 1/3 | 3 | 0 |
| K16 | 05:49:20 | add one far | current | 33.0 | 0 + 3 (+1) | walk → store ×2 | 3/3 | 1 | 1 |
| K17 | 05:50:03 | take one far | current | 32.0 | 1 + 2 (-1) | walk → store ×2 → explore south | 2/3 | 0 | 1 |
| K18 | 05:50:34 | take one far | prior | 32.0 | 1 + 2 (-1) | stop | 0/3 | 2 | 0 |
| K19 | 05:51:05 | fill mid-batch | prior | 35.0 | 0 + 3 | stop | 0/3 | 3 | 0 |
| K20 | 05:51:45 | fill mid-batch | current | 35.0 | 0 + 3 (+2) | walk → store → store failed | 3/3 | 2 | 0 |
| K21 | 05:52:30 | full container | current | 30.0 | 0 + 1 | walk → store failed ×3 → stop | 0/1 | 1 | 0 |
| K22 | 05:53:01 | full container | prior | 30.0 | 0 + 1 | stop | 0/1 | 1 | 0 |
| K23 | 05:53:31 | replace with barrel | prior | 27.0 | 0 + 1 | explore east | 0/1 | 1 | 0 |
| K24 | 05:54:01 | replace with barrel | current | 27.0 | 0 + 1 | explore east | 0/1 | 1 | 0 |
| K25 | 05:54:36 | take one near | current | 15.0 | 1 + 2 (-1) | store ×2 → explore south | 2/3 | 0 | 1 |
| K26 | 05:55:14 | take one near | prior | 15.0 | 1 + 2 (-1) | store ×2 → explore south | 2/3 | 0 | 1 |
| K27 | 05:55:50 | add one near | prior | 15.0 | 0 + 3 (+1) | store ×2 | 3/3 | 1 | 1 |
| K28 | 05:56:27 | add one near | current | 15.0 | 0 + 3 (+1) | store ×2 | 3/3 | 1 | 1 |

</details>

**Delivery on the obstacle courses.** The current bot walked back in 7.70 seconds on the bridge layout, 13.79 on the alternating walls, 8.68 on the high terrace and 6.40 on the shorter descent. A horizontal offset of 22 and vertical offset of ten put K08 just beyond the 24-block threshold. All four deliveries succeeded. The earlier controller offered no delivery action. In K09 the current bot brought five doors to a chest with one, deposited exactly two and kept three.

**No overfill when someone else supplies the chest.** K11–K13 and K20 recorded “Supply target already met on reinspection”. The system counts this as a failed store. Paper confirmed that the agent retained the extra unit or units. In K20 another source supplied the last two doors after the bot’s first transfer. In K21 the current agent tried a full chest three times, completed no transfer and kept its door. The server still had all 1,728 filler items. With a barrel substituted at the exact location in K23–K24, neither version treated it as the original chest. Both chose east. The test stopped at that choice.

**Stale stock can make the audit disagree with a real delivery.** In K16 an outside addition made the first transfer look like 0 → 2 from the agent’s perspective. The server saw 1 → 2 and the agent lost exactly one door. After an outside removal in K17, the first observed change was 1 → 1 while the server saw 0 → 1. K25 and K26 reproduce that second discrepancy with both versions within direct storage range. In K27 and K28 both also reproduced the 0 → 2 reading after an outside addition. All 19 successful store actions in K moved exactly one item on Paper, including the six with stale counts. This is a shared limitation when inventory changes between inspections. The distant return creates another opportunity to encounter it. These injected changes do not establish how often it happens on an unattended Survival server.

**Independent fixture save check · 06:13:11 UTC.** I read the actual saved player and container inventories for 68 distinct worlds across F, D and K. All 68 matched the live Paper counts after shutdown, including the two full chests and both barrels. I also verified Survival mode, one player join, the seed, the view distance and separate world IDs. The save check covers the final state. Intermediate transfers use the counts taken during play.

## Run log

Times are UTC on 24 December 2026 unless marked with a different day. The run log gives the time each result was checked. Biome comes from the saved biome cell at initial spawn. Done / started counts verified project endings and all proposals, including retries and work still open at shutdown. Blocks (0) gives blocked proposals and the subset with no finished steps. Units counts successful one-item project deposits. Back OK gives successful walks over finished return attempts. Dashes mean the measure does not apply or has no attempts.

### Primary comparison · 15 minutes

| Run · arm | UTC | Seed | Biome | Done / started | Blocks (0) | Units | Skills OK | Deaths | Back OK | Replay |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| P01 · CE | 02:38:34 | 5301 | forest | 15/15 | 0 (0) | 37 | 245/269 | 4 | — | OK |
| P02 · HE | 01:53:09 | 5301 | forest | 15/17 | 2 (0) | 37 | 201/246 | 8 | — | Order |
| P03 · HD | 02:07:44 | 5301 | forest | 15/172 | 157 (148) | 37 | 237/254 | 2 | — | OK |
| P04 · CD | 02:23:03 | 5301 | forest | 15/16 | 0 (0) | 37 | 217/232 | 8 | — | Order |
| P05 · HE | 03:11:50 | 42896 | snowy plains | 3/12 | 8 (1) | 10 | 138/250 | 0 | — | OK |
| P06 · CD | 03:27:07 | 42896 | snowy plains | 9/13 | 4 (0) | 21 | 229/245 | 3 | 5/9 | OK |
| P07 · CE | 03:42:26 | 42896 | snowy plains | 9/14 | 2 (0) | 21 | 229/245 | 2 | 4/6 | OK |
| P08 · HD | 03:57:44 | 42896 | snowy plains | 3/19 | 12 (5) | 10 | 203/220 | 7 | — | OK |
| P09 · CD | 04:13:03 | -88031102 | old growth birch forest | 9/9 | 0 (0) | 21 | 203/241 | 4 | — | OK |
| P10 · HD | 04:28:22 | -88031102 | old growth birch forest | 9/9 | 0 (0) | 21 | 206/231 | 7 | — | OK |
| P11 · HE | 04:43:39 | -88031102 | old growth birch forest | 9/10 | 0 (0) | 21 | 205/228 | 6 | — | OK |
| P12 · CE | 04:58:58 | -88031102 | old growth birch forest | 10/10 | 0 (0) | 22 | 214/229 | 9 | — | OK |
| P13 · HD | 14:30:07 | -2058841310 | birch forest | 14/14 | 0 (0) | 28 | 255/271 | 5 | — | OK |
| P14 · CE | 14:45:26 | -2058841310 | birch forest | 12/13 | 1 (0) | 25 | 215/233 | 7 | 2/2 | OK |
| P15 · CD | 15:00:44 | -2058841310 | birch forest | 9/12 | 0 (0) | 21 | 211/243 | 8 | 2/2 | OK |
| P16 · HE | 15:16:03 | -2058841310 | birch forest | 9/12 | 2 (0) | 21 | 212/246 | 7 | — | OK |
| P17 · CE | 15:31:19 | -1619064627 | desert | 4/4 | 0 (0) | 11 | 108/210 | 0 | 4/4 | OK |

### Hard Survival · 20 minutes

| Run · arm | UTC | Seed | Biome | Done / started | Blocks (0) | Units | Skills OK | Deaths | Back OK | Replay |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| H01 · CE | 06:34:11 | 42896 | snowy plains | 9/10 | 0 (0) | 21 | 296/313 | 36 | 3/3 | OK |
| H02 · HE | 06:36:02 | 42896 | snowy plains | 6/76 | 64 (58) | 13 | 319/336 | 20 | — | Guard |

<details>
<summary>Skill results, other project endings and main failures for every run</summary>

Fractions give successes over finished attempts. Store includes neutral storage. First is seconds from first spawn to the first completed project. Other endings are budget exhausted / respawn / already stocked / still active. A cut is a selection without a final skill row. Swim gives plans / grounded exits. Gap is the longest interval in seconds without a finished skill, including the start and end. The failure column groups messages and counts their most frequent category.

| Run | Logs | Craft | Explore | Store | First | Other endings | Cut | Swim | Gap | Leading issue |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| P01 | 73/93 | 71/71 | 4/4 | 88/88 | 168 | 0/0/0/0 | 2 | 0/0 | 13 | no route ×19 |
| P02 | 49/88 | 56/56 | 11/11 | 69/69 | 97 | 0/0/0/0 | 4 | 0/0 | 19 | no route ×35 · late skill after death |
| P03 | 71/83 | 88/88 | 11/13 | 52/52 | 76 | 0/0/0/0 | 3 | 0/0 | 16 | no route ×12 |
| P04 | 56/70 | 60/60 | 2/2 | 74/74 | 145 | 1/0/0/0 | 8 | 0/0 | 24 | no route ×12 · late skill after death |
| P05 | 15/18 | 33/33 | 74/183 | 10/10 | 48 | 1/0/0/0 | 0 | 20/20 | 17 | no route ×110 |
| P06 | 31/43 | 58/58 | 99/99 | 27/27 | 49 | 0/0/0/0 | 3 | 0/0 | 17 | no route ×12 |
| P07 | 31/43 | 62/62 | 96/98 | 26/26 | 53 | 1/2/0/0 | 1 | 0/0 | 17 | no route ×12 |
| P08 | 30/40 | 60/60 | 94/101 | 10/10 | 50 | 1/3/0/0 | 7 | 0/0 | 24 | no route ×15 |
| P09 | 68/89 | 51/51 | 0/13 | 78/78 | 35 | 0/0/0/0 | 4 | 0/0 | 20 | no route ×33 |
| P10 | 67/88 | 53/53 | — | 76/76 | 49 | 0/0/0/0 | 5 | 0/0 | 19 | no route ×18 |
| P11 | 65/87 | 51/51 | 2/2 | 77/77 | 54 | 0/1/0/0 | 5 | 0/0 | 27 | no route ×21 |
| P12 | 70/83 | 51/51 | 1/1 | 82/82 | 38 | 0/0/0/0 | 8 | 0/0 | 19 | no route ×11 |
| P13 | 77/90 | 63/63 | 3/3 | 96/96 | 32 | 0/0/0/0 | 4 | 0/0 | 8 | no route ×13 |
| P14 | 71/87 | 49/49 | 1/1 | 82/82 | 66 | 0/0/0/0 | 8 | 0/0 | 41 | no route ×15 |
| P15 | 65/96 | 55/55 | 4/4 | 72/72 | 67 | 0/3/0/0 | 6 | 0/0 | 16 | no route ×31 |
| P16 | 69/101 | 54/54 | 5/5 | 75/75 | 98 | 0/0/0/1 | 7 | 0/0 | 24 | no route ×32 |
| P17 | 7/11 | 17/17 | 63/161 | 13/13 | 174 | 0/0/0/0 | 1 | 0/0 | 17 | no route ×101 |
| H01 | 36/51 | 78/78 | 131/131 | 27/27 | 50 | 0/1/0/0 | 23 | 0/0 | 24 | no route ×13 |
| H02 | 42/59 | 86/86 | 154/154 | 14/14 | 100 | 0/6/0/0 | 12 | 0/0 | 12 | no route ×17 · project guard violation |

</details>

<details>
<summary>Movement, survival and delivered items</summary>

Radius is the largest recorded horizontal distance from the initial spawn at a spawn or skill boundary. Travel sums server walking, crouching, sprinting and swimming distance, rounded to blocks. HP and food come from the saved player. Early counts completions in the first 600 seconds from spawn. Recovery counts completions after the first death. Recipes counts distinct successful craft actions.

| Run | Radius | Travel | HP / food | Meals | Early | Recovery | Recipes | Completed project items |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| P01 | 31 | 749 | 20 / 20 | 0 | 15 | 2 | 20 | oak fence gate, oak boat, birch boat, barrel, composter, oak trapdoor, birch fence gate, birch trapdoor, oak door, birch door, ladder, oak fence, oak slab, birch slab, birch fence |
| P02 | 25 | 870 | 10.3 / 20 | 0 | 14 | 0 | 20 | ladder, oak fence gate, birch fence gate, oak slab, oak boat, barrel, oak trapdoor, oak door, birch slab, composter, oak fence, birch boat, birch trapdoor, birch door, birch fence |
| P03 | 49 | 676 | 17.8 / 20 | 0 | 6 | 0 | 22 | oak fence gate, oak boat, ladder, oak slab, birch fence gate, birch slab, birch fence, barrel, composter, birch boat, oak trapdoor, birch trapdoor, oak door, oak fence, birch door |
| P04 | 29 | 873 | 2.3 / 20 | 0 | 15 | 0 | 20 | oak boat, barrel, composter, oak trapdoor, oak fence gate, ladder, oak slab, oak door, birch fence gate, birch slab, birch boat, birch trapdoor, oak fence, birch door, birch fence |
| P05 | 452 | 1234 | 7.3 / 17 | 1 | 3 | 0 | 11 | spruce fence gate, ladder, spruce slab |
| P06 | 132 | 1976 | 1.0 / 20 | 0 | 8 | 0 | 13 | spruce fence gate, ladder, spruce slab, composter, spruce boat, barrel, spruce trapdoor, spruce door, spruce fence |
| P07 | 467 | 1834 | 20 / 20 | 0 | 8 | 4 | 15 | spruce fence gate, ladder, spruce slab, composter, spruce boat, spruce fence, spruce trapdoor, spruce door, barrel |
| P08 | 497 | 1454 | 20 / 20 | 0 | 3 | 0 | 12 | spruce fence gate, ladder, spruce slab |
| P09 | 21 | 763 | 17.3 / 17 | 0 | 9 | 0 | 13 | birch fence gate, ladder, birch slab, birch boat, birch trapdoor, composter, barrel, birch door, birch fence |
| P10 | 27 | 643 | 20 / 20 | 0 | 9 | 0 | 13 | birch fence gate, ladder, birch slab, birch boat, birch trapdoor, composter, barrel, birch door, birch fence |
| P11 | 31 | 741 | 14.3 / 20 | 0 | 9 | 0 | 13 | birch fence gate, ladder, birch slab, birch boat, birch trapdoor, composter, barrel, birch door, birch fence |
| P12 | 25 | 842 | 20 / 20 | 0 | 10 | 0 | 14 | white dye, birch fence gate, ladder, birch slab, birch boat, birch trapdoor, composter, barrel, birch door, birch fence |
| P13 | 40 | 993 | 20 / 20 | 0 | 14 | 0 | 18 | red dye, white dye, yellow dye, orange dye, pink dye, birch fence gate, ladder, birch slab, birch boat, birch trapdoor, composter, barrel, birch door, birch fence |
| P14 | 28 | 857 | 7.3 / 19 | 0 | 12 | 0 | 16 | ladder, birch fence gate, birch slab, birch boat, birch trapdoor, composter, barrel, birch door, birch fence, red dye, yellow dye, orange dye |
| P15 | 34 | 894 | 8.3 / 20 | 0 | 9 | 0 | 15 | birch fence gate, ladder, birch slab, birch boat, birch trapdoor, composter, barrel, birch door, birch fence |
| P16 | 43 | 862 | 20 / 20 | 0 | 9 | 0 | 13 | birch slab, birch boat, birch fence gate, ladder, birch trapdoor, composter, barrel, birch door, birch fence |
| P17 | 117 | 1793 | 20 / 17 | 0 | 4 | 0 | 8 | oak fence gate, sugar, ladder, oak slab |
| H01 | 294 | 2321 | 20 / 20 | 0 | 9 | 0 | 16 | spruce fence gate, ladder, spruce slab, spruce boat, composter, barrel, spruce trapdoor, spruce door, spruce fence |
| H02 | 444 | 2344 | 20 / 20 | 0 | 6 | 0 | 18 | spruce fence gate, ladder, spruce slab, spruce boat, composter, barrel |

</details>

<details>
<summary>Replay identifiers, save checks and learning counters</summary>

Decisions gives total / sole eligible / no selection. Updates gives changes in the base counter / dense network counter / V5.3 route filter counter. Memory gives original entries retained / final slots. Chest gives units in the final save / total successful storage including neutral actions. A dash means no tracked chest. The trace is the first 16 hexadecimal characters of the SHA-256 of activity.jsonl.

| Run | Directory | Spawn x, y, z | Ticks | Decisions | Updates | Memory | Chest | Trace |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| P01 | `session-WQtBIC` | -3, 71, -3 | 18003 | 271/45/0 | 269/52/0 | 7/64 | 125/125 | `66cacd9f54b9ef60` |
| P02 | `session-OnoAjs` | 3, 78, 8 | 18003 | 250/65/0 | 246/94/1 | 13/63 | 95/95 | `1c9f01148e5362e9` |
| P03 | `session-iDmM4C` | 6, 77, -6 | 18003 | 414/55/157 | 254/65/3 | 64/64 | 85/85 | `a584d98d2a75f93a` |
| P04 | `session-wuSNKO` | -8, 74, -7 | 18003 | 240/52/0 | 232/57/1 | 64/64 | 109/109 | `ef9cf496681e5392` |
| P05 | `session-bPBEFM` | 213, 67, -75 | 18003 | 258/59/8 | 250/59/44 | 8/64 | 10/10 | `28889d45162441b6` |
| P06 | `session-XNNiaY` | 216, 67, -79 | 18003 | 252/60/4 | 245/60/29 | 64/64 | 42/42 | `945f825b94cc9d17` |
| P07 | `session-HvqHil` | 207, 67, -76 | 18003 | 248/44/2 | 245/84/43 | 11/64 | 28/28 | `8482d0a8306e93c7` |
| P08 | `session-Jkl9XE` | 214, 67, -78 | 18002 | 239/33/12 | 220/84/41 | 64/64 | 10/10 | `4e070716b20b5d1f` |
| P09 | `session-JZx9j5` | 9, 75, 4 | 18003 | 245/30/0 | 241/49/0 | 64/64 | 134/134 | `a1838bb7fb9fc33c` |
| P10 | `session-r8N9iy` | -6, 81, 8 | 18003 | 236/30/0 | 231/47/0 | 64/64 | 126/126 | `5f7435ca1a6942b2` |
| P11 | `session-UwEsv0` | 10, 85, 8 | 18003 | 233/25/0 | 228/53/1 | 13/64 | 132/132 | `d61c15e7d2b4ad9b` |
| P12 | `session-783605` | -10, 77, 6 | 18003 | 237/24/0 | 229/50/0 | 16/64 | 135/135 | `b652969f6a65e474` |
| P13 | `session-mNiIYC` | 8, 64, -10 | 18003 | 275/29/0 | 271/64/1 | 64/64 | 164/164 | `9778a461326718d8` |
| P14 | `session-v334YO` | -6, 70, 6 | 18003 | 241/29/0 | 233/62/0 | 12/64 | 131/131 | `9e8014dc0fe199b0` |
| P15 | `session-8CBXU3` | -9, 69, 9 | 18003 | 249/28/0 | 243/57/1 | 64/64 | 122/122 | `d91b5e6898328642` |
| P16 | `session-mebh1l` | -9, 70, -5 | 18003 | 253/26/0 | 246/56/1 | 12/64 | 131/131 | `6df688285e0a8548` |
| P17 | `session-6OEDYm` | -373, 64, -325 | 18002 | 211/71/0 | 210/32/23 | 5/64 | 13/13 | `9270126da42c55f7` |
| H01 | `session-tzxRLA` | 216, 68, -90 | 24003 | 336/73/0 | 313/58/10 | 10/64 | 33/33 | `7d2a2c0c94d2f25e` |
| H02 | `session-8spxKM` | 203, 67, -74 | 24003 | 412/58/64 | 336/58/35 | 8/64 | 15/15 | `56b8f605188276cd` |

</details>

## Study design

**Planned scope.** The first window stopped at 06:38 UTC. The second started at 14:14 UTC and stopped at 15:43 UTC with five additional full-length Normal sessions and 47 valid short starts. Only completed, checked runs in the run log contribute to results.

Does the new walk back to a known supply chest help the agent finish projects in ordinary terrain? Does opting in to earned memory change the result? A completed project requires a verified final deposit. The primary measure is completed projects per fixed 15-minute session. A failed skill, a blocked proposal, a death and a session interrupted by infrastructure are different outcomes.

| Arm | Source snapshot | Memory | Starting files |
| --- | --- | --- | --- |
| CE | Working tree with chest return | Earned | V3 search + V5.3 |
| HE | Commit `70c8216` | Earned | Same |
| CD | Working tree with chest return | Default | Same |
| HD | Commit `70c8216` | Default | Same |

Each primary run gets a new local Paper process, new normally generated world, a fresh player and private copies of the two inputs. Normal difficulty, structures, autonomous projects and production are enabled. The server stops 900 seconds after the first join. The stock launcher uses 127.0.0.1 port 25568, so primary servers run in sequence. No arena, inventory grants, chat orders or shared learning. Replays check the decision log and final checkpoint pair.

Two previously studied seeds (5301 and 42896) and ten generated seeds. The generated seeds are the first signed big-endian 32 bits of SHA-256 of `CLA-Craft/2026-12-24/i`, for decimal i from 1 through 10. Compare CE against HE and CD against HD for chest return, CE against CD and HE against HD for memory. Rotate order across seeds. Spawn offsets, timing and mobs can differ even on the same seed. Follow-up free play is scored separately.

### Scope set before the first 15-minute finish

- **P** · 48 runs. Seeds in order are 5301, 42896, −88031102, −2058841310, −1619064627, −1938818907, −636779942, 1971672804, 1495159996, −2039722230, 917405930 and 119080010. The four launch orders cycle through CE HE HD CD, HE CD CE HD, CD HD HE CE, HD CE CD HE.
- **N** · 12 runs. No projects or production on seed positions 1, 3, 5, 7, 9 and 11. Compare earned (NE) and default (ND) memory in the Python V3 base. The launcher requires projects for a separate Python head.
- **R** · 12 runs. Same six seeds with projects enabled. Compare a V5.1 head with earned memory (51E) and a frozen V5.3 pair (CF) with the matching P runs.
- **L** · 4 runs. Two 30-minute survival comparisons on seeds 5301 and −88031102, current code with earned and default memory.
- **V** · 8 runs. Repeat the four P configurations in reverse order on the same two seeds to measure run-to-run variation.

Plans are separate from results. Only completed sessions contribute measurements. Order and follow-up groups are preselected to avoid relying on whichever terrain gives the most favorable outcome.

### Second window and stopping point

P13–P16 completed the four-way birch comparison. P17 completed one side of the desert comparison. Q01–Q48 reached the 90-second window. P and Q used separate local processes and world directories on the same host. The remaining planned sessions were cancelled at the stop request.

| Excluded run | Seed | Evidence | Reason |
|---|---|---|---|
| Q29 | `-4534138059450638713` | 1,803 play ticks, saved forest world | A field observation appeared 330 ms after the disconnect. The [session reader](../benchmark/session-evidence.ts#L81) requires a terminal disconnect and rejected the trace. |
| P18 | `-1619064627` | 14,854 ticks, 739.35 seconds since spawn, 0 projects | Stopped during the earlier version’s earned-memory run. |
| Q49 | `-5031126720304458160` | 1,202 ticks, 57.52 seconds since spawn, 2 projects and 2 units | Stopped before the full scoring window. |

## Checks and reproduction

### Working-tree regression checks

| End (UTC) | Check | Result | Evidence |
| --- | --- | --- | --- |
| 00:07:49 | TypeScript 5.9.3 | Pass | Strict no-emit check, zero diagnostics (1.0 s) |
| 00:07:50 | Python unit suite | Pass | 24 passed (1.0 s) |
| 00:07:53 | Node unit suite | Pass | pass 103, fail 0, cancelled 0, skipped 0, todo 0. Includes the new return rule (2.9 s) |
| 00:08:04 | TypeScript vs Python parity | Pass | 8 configurations, 4,096 choices, 0 mismatches, max score error 2.8e-14 (10.8 s) |
| 00:08:07 | V5.3 save and restart | Pass | V5.3 restart reproduced 40 decisions and the final state, 3 sites, 40 filter updates (3.4 s) |

### Additional regression checks

| Test | UTC | Check | Status | Evidence |
| --- | --- | --- | --- | --- |
| O06 | 02:57:33 | V5.3 session integration | Pass | Replayed adaptive and frozen observations, rejected a mismatched saved pair (6.7 s) |
| O07 | 02:57:39 | V5.1 session integration | Pass | Replayed adaptive and frozen observations, rejected a mismatched saved pair (6.4 s) |
| O08 | 02:58:14 | Route input check | Pass | The route study’s in-memory V5.3 configuration and all parameters equal the saved candidate. |

### Do earlier skills survive open-world learning?

I froze a copy of each tested checkpoint and ran the full [workshop test](../training/v5-workshop.ts), then the [directional and distant searches](../training/v5-challenge.ts). “Before” uses the starting input for that mode. Every case resets short-term context. The controller reserves materials for orders, leaves bounded search off and uses the same current eligibility rules throughout. There is no site key or physical navigation. All saved state must match the starting copy after 1,680 trials. Times are UTC.

| Before | Checked | Of 1,600 | Production | Search | Prior | Building | Direction | Distant |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| V5.3 default | 02:59:46 | 1598 | 598/600 | 192/192 | 648/648 | 160/160 | 64/64 | 16/16 |
| V5.3 earned | 03:00:38 | 1598 | 598/600 | 192/192 | 648/648 | 160/160 | 64/64 | 16/16 |
| V5.1 earned | 03:01:27 | 1598 | 598/600 | 192/192 | 648/648 | 160/160 | 64/64 | 16/16 |
| V3 earned, no head | 03:02:03 | 1598 | 598/600 | 192/192 | 648/648 | 160/160 | 64/64 | 16/16 |
| V3 default, no head | 03:02:39 | 1598 | 598/600 | 192/192 | 648/648 | 160/160 | 64/64 | 16/16 |

Each row summarizes the session files after play. Lost / gained counts paired cases over all runs in the row. Δ steps is the mean change in total actions to run the 1,600 cases, including failed attempts. Stopping early can reduce steps. Direction and distant show mean successes out of 64 and 16 respectively. The same fixed cases are reused, so results measure retention on this suite.

| After | Runs | Mean / 1,600 | Range | Lost / gained | Δ steps | Direction | Distant |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| P CE | 5 | 1598.00 | 1598–1598 | 0 / 0 | +7.4 | 63.8 | 16.0 |
| P HE | 4 | 1598.00 | 1598–1598 | 0 / 0 | -0.8 | 64.0 | 16.0 |
| P CD | 4 | 1598.00 | 1598–1598 | 0 / 0 | +2.5 | 64.0 | 16.0 |
| P HD | 4 | 1598.00 | 1598–1598 | 0 / 0 | +6.5 | 64.0 | 16.0 |
| H CE | 1 | 1598.00 | 1598–1598 | 0 / 0 | +28.0 | 64.0 | 16.0 |
| H HE | 1 | 1598.00 | 1598–1598 | 0 / 0 | +13.0 | 64.0 | 16.0 |

<details>
<summary>After-play workshop scores by run</summary>

| Run | UTC | Start | Of 1,600 | Lost | Gained | Δ steps | Direction | Distant |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| P01 | 03:03:28 | V5.3 earned | 1598 | 0 | 0 | -1 | 64 | 16 |
| P02 | 03:04:18 | V5.3 earned | 1598 | 0 | 0 | -2 | 64 | 16 |
| P03 | 03:05:07 | V5.3 default | 1598 | 0 | 0 | -2 | 64 | 16 |
| P04 | 03:05:56 | V5.3 default | 1598 | 0 | 0 | 0 | 64 | 16 |
| P05 | 05:28:53 | V5.3 earned | 1598 | 0 | 0 | 0 | 64 | 16 |
| P06 | 03:28:00 | V5.3 default | 1598 | 0 | 0 | 13 | 64 | 16 |
| P07 | 03:43:17 | V5.3 earned | 1598 | 0 | 0 | 26 | 64 | 16 |
| P08 | 03:58:34 | V5.3 default | 1598 | 0 | 0 | 28 | 64 | 16 |
| P09 | 04:13:52 | V5.3 default | 1598 | 0 | 0 | -3 | 64 | 16 |
| P10 | 04:29:12 | V5.3 default | 1598 | 0 | 0 | 0 | 64 | 16 |
| P11 | 04:44:29 | V5.3 earned | 1598 | 0 | 0 | -1 | 64 | 16 |
| P12 | 04:59:45 | V5.3 earned | 1598 | 0 | 0 | -1 | 64 | 16 |
| P13 | 14:30:59 | V5.3 default | 1598 | 0 | 0 | 0 | 64 | 16 |
| P14 | 14:46:17 | V5.3 earned | 1598 | 0 | 0 | 0 | 64 | 16 |
| P15 | 15:01:35 | V5.3 default | 1598 | 0 | 0 | 0 | 64 | 16 |
| P16 | 15:16:54 | V5.3 earned | 1598 | 0 | 0 | 0 | 64 | 16 |
| P17 | 15:32:11 | V5.3 earned | 1598 | 0 | 0 | 13 | 63 | 16 |
| H01 | 06:35:08 | V5.3 earned | 1598 | 0 | 0 | 28 | 64 | 16 |
| H02 | 06:36:52 | V5.3 earned | 1598 | 0 | 0 | 13 | 64 | 16 |

</details>

**Two impossible workshop orders.** All five starting configurations missed the same two bookshelf cases. In seeds 72650 and 72671 the [simulator](../training/workshop.ts) removes the first deposited shelf. Finishing with six shelves therefore takes seven, or 21 leather under the [book recipe](../src/production.ts). Only 20 are supplied. I varied leather and the step limit independently on copies of these two inputs. The main denominator stays at 1,600. Each cell below is steps to success on 72650 / 72671 or “fail” at the limit.

| Mode | UTC | 20 · 150 | 20 · 180 | 21 · 150 | 21 · 180 |
| --- | --- | ---: | ---: | ---: | ---: |
| V5.3 default | 03:04:39 | fail / fail | fail / fail | 144 / fail | 144 / 151 |
| V5.3 earned | 03:04:42 | fail / fail | fail / fail | 144 / fail | 144 / 151 |
| V5.1 earned | 03:04:46 | fail / fail | fail / fail | 144 / fail | 144 / 151 |
| V3 earned, no head | 03:04:48 | fail / fail | fail / fail | 144 / fail | 144 / 151 |
| V3 default, no head | 03:04:50 | fail / fail | fail / fail | 144 / fail | 144 / 151 |

### Repeated route choices in simulation

The [route study](../agent/studies/filter_eval.py) compares three heads using new seeds 91001–91200. Each condition uses 200 paired worlds and 24 walks per site. Menus rotate. Feedback is the result of the agent’s own action. Hits count productive, unblocked choices even when the feedback flips. Δ is extra hits per world for V5.3 over V5.1 with a 95% interval from 10,000 paired bootstrap resamples. W / T / L compares world hit totals. Each row is a separate test.

| ID | UTC | Condition | Walks per head | V5.1 | V5.2 | V5.3 | Δ [95%] | W / T / L |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| T01 | 03:02:43 | clean | 28,800 | 68.7% | 69.0% | 68.8% | +0.17 [-0.20, +0.56] | 87 / 27 / 86 |
| T02 | 03:07:14 | noisy | 28,800 | 57.4% | 55.4% | 56.3% | -1.56 [-2.21, -0.91] | 67 / 18 / 115 |
| T03 | 03:11:38 | stationary | 28,800 | 79.9% | 83.0% | 82.8% | +4.19 [+3.69, +4.71] | 173 / 16 / 11 |
| T04 | 03:16:04 | multiple | 28,800 | 82.6% | 81.6% | 82.1% | -0.68 [-1.25, -0.10] | 79 / 19 / 102 |
| T05 | 03:20:31 | mixed | 28,800 | 56.4% | 56.1% | 56.4% | -0.04 [-0.69, +0.62] | 85 / 20 / 95 |
| T06 | 03:24:58 | blocked | 28,800 | 48.8% | 47.8% | 49.3% | +0.71 [-0.03, +1.45] | 102 / 11 / 87 |
| T07 | 03:29:26 | walled | 28,800 | 76.1% | 75.6% | 77.0% | +1.39 [+0.79, +2.00] | 114 / 18 / 68 |
| T08 | 03:41:06 | crowded | 86,400 | 57.0% | 56.6% | 57.0% | -0.27 [-1.36, +0.81] | 91 / 9 / 100 |

Each world has six sites, or 18 for crowded. Clean switches the productive exit twice. Noisy flips 15% of feedback in expectation. Stationary removes the switches. Multiple has two productive exits. Mixed alternates clean sites with 28% noise. Blocked stops all directions on about one in five turns. Walled closes one direction permanently. Crowded adds competing sites. None of these scores measure Minecraft pathfinding.

Over 288,000 attempted walks per head, V5.3 made 185,344 hits, V5.2 made 183,868 and V5.1 made 184,562. This total weights crowded worlds three times as heavily as other conditions because they have three times as many sites.

The overall V5.3 edge against V5.1 was 782 hits, or 0.27 percentage points. The biggest gain came when the productive direction stayed fixed. V5.3 also did better with one permanently closed exit. V5.1 led with noisy feedback or two productive exits. The intervals for clean, mixed, blocked and crowded conditions include zero. The intervals are descriptive for individual comparisons, with no adjustment for testing eight conditions.

### Challenge orders with interruptions and injected failures

These tests use the project’s [workshop simulator](../training/workshop.ts), with 64 orders per cell from the first four test seeds per product across all 16 [search goals](../training/generalist/search.ts). Every cell starts fresh. Each worker keeps its private learning across its 64 orders and resets short-term context per order. CF is frozen. NE and ND are V3 without an extra head, asked to solve the same orders here. Every arm sees the same input sequence within a row. The cells give fully successful orders out of 64. A missing handoff fails the order even if the chest is full.

| Test | Condition | CE | CD | CF | 51E | NE | ND |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| B01 | Standard search | 64 | 64 | 64 | 64 | 64 | 64 |
| B02 | Two deposit failures | 64 | 64 | 64 | 64 | 54 | 60 |
| B03 | Three deposit failures | 0 | 0 | 0 | 0 | 0 | 0 |
| B04 | Two target craft failures | 64 | 64 | 64 | 64 | 22 | 47 |
| B05 | Three target craft failures | 8 | 8 | 8 | 8 | 6 | 8 |
| B06 | Missing table and chest | 64 | 64 | 64 | 64 | 64 | 64 |
| B07 | Interrupt and remove stock | 64 | 64 | 64 | 64 | 64 | 64 |
| B08 | Handoff lost after throw | 0 | 0 | 0 | 0 | 0 | 0 |
| B09 | Interrupt + 2 craft + 2 deposit failures | 64 | 64 | 64 | 64 | 5 | 8 |
| B10 | Three correct headings | 61 | 62 | 64 | 61 | 64 | 64 |
| B11 | Combined faults, 150 steps | 24 | 32 | 62 | 24 | 4 | 3 |
| B12 | Combined faults, 64 steps | 16 | 22 | 39 | 16 | 1 | 1 |

B01 removes incidental interruptions and failure injections. B02–B05 vary only the number of failed attempts before the interaction can succeed. Two raw crops need no target crafting. B06 removes the starting stations. B07 requests a log after the first deposit, removes that deposit and the table, then resumes. B08 drops that handoff. B09 adds two craft and two later deposit failures to B07. B10 reveals supplies only after the correct compass direction is chosen three times. B11 combines B06, B09 and B10. B12 shortens the limit from 150 to 64 steps. No simulator trial counts as a live server.

<details>
<summary>Every challenge batch and its failure types</summary>

Stocked counts tasks that reached the chest goal. Lost is a missing handoff despite that stock. Stop and cap are unfinished orders ending before the limit or at it. Updates are changes in the base learning counter.

| Test | Arm | UTC | Won | Stocked | Lost | Stop | Cap | Steps | Updates |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| B01 | CE | 05:34:35 | 64 | 64 | 0 | 0 | 0 | 1955 | 1955 |
| B01 | CD | 05:34:43 | 64 | 64 | 0 | 0 | 0 | 1955 | 1955 |
| B01 | CF | 05:34:47 | 64 | 64 | 0 | 0 | 0 | 1956 | 0 |
| B01 | 51E | 05:34:55 | 64 | 64 | 0 | 0 | 0 | 1955 | 1955 |
| B01 | NE | 05:34:58 | 64 | 64 | 0 | 0 | 0 | 1959 | 1959 |
| B01 | ND | 05:35:01 | 64 | 64 | 0 | 0 | 0 | 1958 | 1958 |
| B02 | CE | 05:35:10 | 64 | 64 | 0 | 0 | 0 | 2082 | 2082 |
| B02 | CD | 05:35:18 | 64 | 64 | 0 | 0 | 0 | 2082 | 2082 |
| B02 | CF | 05:35:22 | 64 | 64 | 0 | 0 | 0 | 2084 | 0 |
| B02 | 51E | 05:35:32 | 64 | 64 | 0 | 0 | 0 | 2082 | 2082 |
| B02 | NE | 05:35:37 | 54 | 54 | 0 | 0 | 10 | 3332 | 3332 |
| B02 | ND | 05:35:41 | 60 | 60 | 0 | 0 | 4 | 2645 | 2645 |
| B03 | CE | 05:35:46 | 0 | 0 | 0 | 64 | 0 | 937 | 937 |
| B03 | CD | 05:35:50 | 0 | 0 | 0 | 64 | 0 | 937 | 937 |
| B03 | CF | 05:35:52 | 0 | 0 | 0 | 64 | 0 | 936 | 0 |
| B03 | 51E | 05:35:57 | 0 | 0 | 0 | 64 | 0 | 937 | 937 |
| B03 | NE | 05:36:02 | 0 | 0 | 0 | 54 | 10 | 2641 | 2641 |
| B03 | ND | 05:36:05 | 0 | 0 | 0 | 63 | 1 | 1533 | 1533 |
| B04 | CE | 05:36:13 | 64 | 64 | 0 | 0 | 0 | 2071 | 2071 |
| B04 | CD | 05:36:22 | 64 | 64 | 0 | 0 | 0 | 2066 | 2066 |
| B04 | CF | 05:36:25 | 64 | 64 | 0 | 0 | 0 | 2068 | 0 |
| B04 | 51E | 05:36:34 | 64 | 64 | 0 | 0 | 0 | 2071 | 2071 |
| B04 | NE | 05:36:47 | 22 | 22 | 0 | 0 | 42 | 7000 | 7000 |
| B04 | ND | 05:36:53 | 47 | 47 | 0 | 0 | 17 | 3976 | 3976 |
| B05 | CE | 05:36:58 | 8 | 8 | 0 | 56 | 0 | 977 | 977 |
| B05 | CD | 05:37:03 | 8 | 8 | 0 | 56 | 0 | 969 | 969 |
| B05 | CF | 05:37:05 | 8 | 8 | 0 | 56 | 0 | 932 | 0 |
| B05 | 51E | 05:37:10 | 8 | 8 | 0 | 56 | 0 | 977 | 977 |
| B05 | NE | 05:37:19 | 6 | 6 | 0 | 29 | 29 | 5402 | 5402 |
| B05 | ND | 05:37:22 | 8 | 8 | 0 | 54 | 2 | 1851 | 1851 |
| B06 | CE | 05:37:32 | 64 | 64 | 0 | 0 | 0 | 2526 | 2526 |
| B06 | CD | 05:37:43 | 64 | 64 | 0 | 0 | 0 | 2526 | 2526 |
| B06 | CF | 05:37:48 | 64 | 64 | 0 | 0 | 0 | 2528 | 0 |
| B06 | 51E | 05:37:58 | 64 | 64 | 0 | 0 | 0 | 2526 | 2526 |
| B06 | NE | 05:38:03 | 64 | 64 | 0 | 0 | 0 | 2527 | 2527 |
| B06 | ND | 05:38:07 | 64 | 64 | 0 | 0 | 0 | 2527 | 2527 |
| B07 | CE | 05:38:17 | 64 | 64 | 0 | 0 | 0 | 2537 | 2537 |
| B07 | CD | 05:38:27 | 64 | 64 | 0 | 0 | 0 | 2537 | 2537 |
| B07 | CF | 05:38:32 | 64 | 64 | 0 | 0 | 0 | 2538 | 0 |
| B07 | 51E | 05:38:42 | 64 | 64 | 0 | 0 | 0 | 2537 | 2537 |
| B07 | NE | 05:38:46 | 64 | 64 | 0 | 0 | 0 | 2541 | 2541 |
| B07 | ND | 05:38:50 | 64 | 64 | 0 | 0 | 0 | 2541 | 2541 |
| B08 | CE | 05:39:02 | 0 | 64 | 64 | 0 | 0 | 2537 | 2537 |
| B08 | CD | 05:39:12 | 0 | 64 | 64 | 0 | 0 | 2537 | 2537 |
| B08 | CF | 05:39:17 | 0 | 64 | 64 | 0 | 0 | 2538 | 0 |
| B08 | 51E | 05:39:27 | 0 | 64 | 64 | 0 | 0 | 2537 | 2537 |
| B08 | NE | 05:39:31 | 0 | 64 | 64 | 0 | 0 | 2541 | 2541 |
| B08 | ND | 05:39:36 | 0 | 64 | 64 | 0 | 0 | 2541 | 2541 |
| B09 | CE | 05:39:47 | 64 | 64 | 0 | 0 | 0 | 2776 | 2776 |
| B09 | CD | 05:39:58 | 64 | 64 | 0 | 0 | 0 | 2776 | 2776 |
| B09 | CF | 05:40:04 | 64 | 64 | 0 | 0 | 0 | 2778 | 0 |
| B09 | 51E | 05:40:15 | 64 | 64 | 0 | 0 | 0 | 2776 | 2776 |
| B09 | NE | 05:40:31 | 5 | 5 | 0 | 0 | 59 | 9044 | 9044 |
| B09 | ND | 05:40:46 | 8 | 8 | 0 | 0 | 56 | 8802 | 8802 |
| B10 | CE | 05:40:58 | 61 | 61 | 0 | 0 | 3 | 2988 | 2988 |
| B10 | CD | 05:41:08 | 62 | 62 | 0 | 0 | 2 | 2892 | 2892 |
| B10 | CF | 05:41:13 | 64 | 64 | 0 | 0 | 0 | 2705 | 0 |
| B10 | 51E | 05:41:24 | 61 | 61 | 0 | 0 | 3 | 2988 | 2988 |
| B10 | NE | 05:41:29 | 64 | 64 | 0 | 0 | 0 | 2752 | 2752 |
| B10 | ND | 05:41:33 | 64 | 64 | 0 | 0 | 0 | 2754 | 2754 |
| B11 | CE | 05:41:56 | 24 | 24 | 0 | 0 | 40 | 7280 | 7280 |
| B11 | CD | 05:42:14 | 32 | 32 | 0 | 0 | 32 | 6463 | 6463 |
| B11 | CF | 05:42:20 | 62 | 62 | 0 | 0 | 2 | 4101 | 0 |
| B11 | 51E | 05:42:43 | 24 | 24 | 0 | 0 | 40 | 7280 | 7280 |
| B11 | NE | 05:42:59 | 4 | 4 | 0 | 0 | 60 | 9285 | 9285 |
| B11 | ND | 05:43:15 | 3 | 3 | 0 | 0 | 61 | 9397 | 9397 |
| B12 | CE | 05:43:28 | 16 | 16 | 0 | 0 | 48 | 3762 | 3762 |
| B12 | CD | 05:43:39 | 22 | 22 | 0 | 0 | 42 | 3644 | 3644 |
| B12 | CF | 05:43:46 | 39 | 39 | 0 | 0 | 25 | 3502 | 0 |
| B12 | 51E | 05:43:59 | 16 | 16 | 0 | 0 | 48 | 3762 | 3762 |
| B12 | NE | 05:44:07 | 1 | 1 | 0 | 0 | 63 | 4087 | 4087 |
| B12 | ND | 05:44:13 | 1 | 1 | 0 | 0 | 63 | 4083 | 4083 |

</details>

**Where the controller stops.** I repeated the same batches with action-level logging and checked every case against its original outcome, action count and inventory totals. The [retry rule](../src/order-policy.ts#L4) limits stable interactions to three attempts after consecutive failures. The table counts capped cases separately from cases in which no eligible action remained. The last two count columns overlap.

| Test | Arms rechecked | Cases | Won | Hit cap | Empty menu | Empty after 3 failures | UTC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| B02 | 6 | 384 | 370 | 14 | 0 | 0 | 05:39:52 |
| B03 | 6 | 384 | 0 | 11 | 373 | 373 | 05:39:10 |
| B04 | 6 | 384 | 325 | 59 | 0 | 0 | 05:40:42 |
| B05 | 6 | 384 | 46 | 31 | 307 | 307 | 05:41:14 |

The four runs with a separate head cleared all 256 orders with two failed deposits. With three failures, all 256 ended at a menu with no eligible move. Of the two V3-only batches, 11 orders ran to the cap instead. For three target craft failures, carrots and potatoes bypassed crafting and account for the eight wins per head-equipped arm.

**Does training order matter?** Each arrow gives original → reverse order successes on the same 64 cases. The earlier cases can influence later decisions within one adaptive batch. A change in this table demonstrates sensitivity to sequence. These runs are repeated inputs, so the sample size for generalization stays the same.

| Test | CE | CD | CF | 51E | NE | ND | UTC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| B02 | 64 → 64 | 64 → 64 | 64 → 64 | 64 → 64 | 54 → 34 | 60 → 62 | 05:43:39 |
| B04 | 64 → 64 | 64 → 64 | 64 → 64 | 64 → 64 | 22 → 35 | 47 → 63 | 05:44:26 |
| B10 | 61 → 60 | 62 → 60 | 64 → 64 | 61 → 60 | 64 → 62 | 64 → 64 | 05:45:16 |
| B11 | 24 → 27 | 32 → 34 | 62 → 62 | 24 → 27 | 4 → 3 | 3 → 7 | 05:47:05 |
| B12 | 16 → 23 | 22 → 27 | 39 → 39 | 16 → 23 | 1 → 1 | 1 → 2 | 05:48:06 |

<details>
<summary>Exact time for each challenge recheck</summary>

| Test | Arm | Order | UTC | Wins | Stopped early | Cap |
| --- | --- | --- | --- | ---: | ---: | ---: |
| B02 | 51E | reverse | 05:43:26 | 64 | 0 | 0 |
| B02 | CD | reverse | 05:43:12 | 64 | 0 | 0 |
| B02 | CE | reverse | 05:43:04 | 64 | 0 | 0 |
| B02 | CF | reverse | 05:43:17 | 64 | 0 | 0 |
| B02 | ND | reverse | 05:43:39 | 62 | 0 | 2 |
| B02 | NE | reverse | 05:43:36 | 34 | 0 | 30 |
| B04 | 51E | reverse | 05:44:11 | 64 | 0 | 0 |
| B04 | CD | reverse | 05:43:58 | 64 | 0 | 0 |
| B04 | CE | reverse | 05:43:49 | 64 | 0 | 0 |
| B04 | CF | reverse | 05:44:02 | 64 | 0 | 0 |
| B04 | ND | reverse | 05:44:26 | 63 | 0 | 1 |
| B04 | NE | reverse | 05:44:22 | 35 | 0 | 29 |
| B10 | 51E | reverse | 05:45:07 | 60 | 0 | 4 |
| B10 | CD | reverse | 05:44:48 | 60 | 0 | 4 |
| B10 | CE | reverse | 05:44:37 | 60 | 0 | 4 |
| B10 | CF | reverse | 05:44:53 | 64 | 0 | 0 |
| B10 | ND | reverse | 05:45:16 | 64 | 0 | 0 |
| B10 | NE | reverse | 05:45:12 | 62 | 0 | 2 |
| B11 | 51E | reverse | 05:46:30 | 27 | 0 | 37 |
| B11 | CD | reverse | 05:45:57 | 34 | 0 | 30 |
| B11 | CE | reverse | 05:45:38 | 27 | 0 | 37 |
| B11 | CF | reverse | 05:46:05 | 62 | 0 | 2 |
| B11 | ND | reverse | 05:47:05 | 7 | 0 | 57 |
| B11 | NE | reverse | 05:46:49 | 3 | 0 | 61 |
| B12 | 51E | reverse | 05:47:51 | 23 | 0 | 41 |
| B12 | CD | reverse | 05:47:32 | 27 | 0 | 37 |
| B12 | CE | reverse | 05:47:19 | 23 | 0 | 41 |
| B12 | CF | reverse | 05:47:38 | 39 | 0 | 25 |
| B12 | ND | reverse | 05:48:06 | 2 | 0 | 62 |
| B12 | NE | reverse | 05:47:59 | 1 | 0 | 63 |
| B02 | 51E | same | 05:39:41 | 64 | 0 | 0 |
| B02 | CD | same | 05:39:28 | 64 | 0 | 0 |
| B02 | CE | same | 05:39:19 | 64 | 0 | 0 |
| B02 | CF | same | 05:39:32 | 64 | 0 | 0 |
| B02 | ND | same | 05:39:52 | 60 | 0 | 4 |
| B02 | NE | same | 05:39:47 | 54 | 0 | 10 |
| B03 | 51E | same | 05:39:02 | 0 | 64 | 0 |
| B03 | CD | same | 05:38:54 | 0 | 64 | 0 |
| B03 | CE | same | 05:38:50 | 0 | 64 | 0 |
| B03 | CF | same | 05:38:57 | 0 | 64 | 0 |
| B03 | ND | same | 05:39:10 | 0 | 63 | 1 |
| B03 | NE | same | 05:39:07 | 0 | 54 | 10 |
| B04 | 51E | same | 05:40:23 | 64 | 0 | 0 |
| B04 | CD | same | 05:40:10 | 64 | 0 | 0 |
| B04 | CE | same | 05:40:01 | 64 | 0 | 0 |
| B04 | CF | same | 05:40:14 | 64 | 0 | 0 |
| B04 | ND | same | 05:40:42 | 47 | 0 | 17 |
| B04 | NE | same | 05:40:36 | 22 | 0 | 42 |
| B05 | 51E | same | 05:41:00 | 8 | 56 | 0 |
| B05 | CD | same | 05:40:52 | 8 | 56 | 0 |
| B05 | CE | same | 05:40:48 | 8 | 56 | 0 |
| B05 | CF | same | 05:40:55 | 8 | 56 | 0 |
| B05 | ND | same | 05:41:14 | 8 | 54 | 2 |
| B05 | NE | same | 05:41:10 | 6 | 29 | 29 |

</details>

#### Why the combined test was harder

Starting from B11, I checked the original 64 order results with extra logging. Two more panels use the other eight project test seeds per product, four at a time. They retain the same failure pattern and the same compass assignment by seed index within each group of four. Each new worker starts from the original input. I also remove one challenge at a time on the first panel. “Fresh policy” starts a separate adaptive worker for every order, which isolates learning carried over from other orders. Dashes are untested combinations.

| Variant | CE | CD | CF | NE | ND |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original order, traced | 24 | 32 | 62 | 4 | 3 |
| Next four seeds per item | 22 | 28 | 62 | — | — |
| Last four seeds per item | 24 | 26 | 62 | — | — |
| Restore normal starting stations | 28 | 34 | 63 | — | — |
| Remove interruption and interaction faults | 52 | 51 | 64 | — | — |
| Restore standard search | 64 | 64 | 64 | — | — |
| Fresh policy on every order | 62 | 62 | — | 57 | 61 |

<details>
<summary>Search and repeated choices for each batch</summary>

Missed means the order failed before triggering the supply reveal. Later means a failed order did trigger it. Moves averages exploration choices. Repeat counts cases with at least 20 consecutive identical choices. First and last give successes in the first and final 16 orders.

| Variant | Arm | UTC | Wins | Missed | Later | Moves | Repeat | First | Last |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original order, traced | CE | 05:44:50 | 24 | 40 | 0 | 87.5 | 36 | 10 | 4 |
| Original order, traced | CD | 05:45:11 | 32 | 32 | 0 | 71.3 | 26 | 10 | 4 |
| Original order, traced | CF | 05:45:17 | 62 | 0 | 2 | 14.5 | 2 | 16 | 15 |
| Original order, traced | NE | 05:45:35 | 4 | 60 | 0 | 0.9 | 0 | 4 | 0 |
| Original order, traced | ND | 05:45:51 | 3 | 61 | 0 | 2.1 | 0 | 3 | 0 |
| Next four seeds per item | CE | 05:46:17 | 22 | 42 | 0 | 91.8 | 39 | 10 | 6 |
| Next four seeds per item | CD | 05:46:38 | 28 | 36 | 0 | 78.9 | 32 | 11 | 6 |
| Next four seeds per item | CF | 05:46:46 | 62 | 0 | 2 | 14.4 | 2 | 16 | 14 |
| Last four seeds per item | CE | 05:47:09 | 24 | 40 | 0 | 87.8 | 38 | 10 | 5 |
| Last four seeds per item | CD | 05:47:32 | 26 | 38 | 0 | 83.8 | 33 | 11 | 6 |
| Last four seeds per item | CF | 05:47:39 | 62 | 0 | 2 | 14.4 | 3 | 16 | 15 |
| Restore normal starting stations | CE | 05:48:01 | 28 | 36 | 0 | 84.6 | 24 | 12 | 4 |
| Restore normal starting stations | CD | 05:48:19 | 34 | 30 | 0 | 73.8 | 20 | 13 | 6 |
| Restore normal starting stations | CF | 05:48:24 | 63 | 0 | 1 | 14.0 | 1 | 16 | 16 |
| Remove interruption and interaction faults | CE | 05:48:41 | 52 | 12 | 0 | 37.8 | 1 | 16 | 10 |
| Remove interruption and interaction faults | CD | 05:48:56 | 51 | 13 | 0 | 39.3 | 0 | 16 | 8 |
| Remove interruption and interaction faults | CF | 05:49:02 | 64 | 0 | 0 | 15.1 | 0 | 16 | 16 |
| Restore standard search | CE | 05:49:16 | 64 | 0 | 0 | 2.5 | 11 | 16 | 16 |
| Restore standard search | CD | 05:49:29 | 64 | 0 | 0 | 2.5 | 8 | 16 | 16 |
| Restore standard search | CF | 05:49:34 | 64 | 0 | 0 | 2.6 | 2 | 16 | 16 |
| Fresh policy on every order | CE | 05:50:58 | 62 | 1 | 1 | 16.4 | 2 | 16 | 15 |
| Fresh policy on every order | CD | 05:52:21 | 62 | 0 | 2 | 14.7 | 2 | 16 | 15 |
| Fresh policy on every order | NE | 05:52:32 | 57 | 6 | 1 | 24.6 | 3 | 14 | 14 |
| Fresh policy on every order | ND | 05:52:42 | 61 | 1 | 2 | 16.0 | 3 | 15 | 15 |

</details>

**The same search failure repeated on new inputs.** Across the three disjoint panels, earned memory finished 70/192, default memory 86/192 and the frozen pair 186/192. All 122 earned and 106 default misses occurred before the hidden supply was unlocked. The six frozen misses came later. On bread seed 95003 in the original CE panel, west was eligible on 140 decisions. The worker chose east 140 times, never exposed the wheat and deposited nothing. Overall, 113 CE orders, 91 CD and seven CF orders contained at least 20 identical actions in a row. Some long sequences are productive, so the count alone is insufficient to classify a failure.

**Starting a fresh worker matters.** With the same adaptive settings but an independent start for each of the first 64 orders, CE rose from 24 to 62 and CD from 32 to 62. NE rose from four to 57 and ND from three to 61. Switching back to ordinary supply discovery also restored 64/64 for both adaptive head-equipped workers. These checks implicate the combination of state carried between orders and difficult search. They do not isolate which parameter or memory update is responsible.

### Does changing the compass assignment change the result?

The combined orders above initially associate each seed with one heading. I rotated all four headings on the exact same 64 inputs, giving every order one turn per direction. I also tested whether the existing [bounded-search option](../src/search-control.ts) helps. It favors untried directions and stops exploration after six moves without a qualifying gain. No original model or default was changed. Each 64-order cell begins from the same checkpoint. The original three-hit, zero-rotation, normal setting is a replication of B11. I count it once within this panel.

Needed is the number of times the correct compass exit must be chosen after the original source runs out. N / E / S / W counts successes grouped by the hidden exit. Stop counts incomplete orders ending before 150 steps, cap counts those that reach the limit. Moves averages all exploration choices. Repeat counts orders with 20 or more identical choices in sequence. These simulator menus have no site keys.

| Needed | Search | Arm | Success | N / E / S / W | Stop | Cap | Moves | Repeat |
| ---: | --- | --- | ---: | --- | ---: | ---: | ---: | ---: |
| 1 | normal | CE | 105/256 (41.0%) | 3 / 64 / 25 / 13 | 0 | 151 | 80.7 | 131 |
| 1 | normal | CD | 110/256 (43.0%) | 4 / 32 / 58 / 16 | 0 | 146 | 78.9 | 125 |
| 1 | normal | CF | 256/256 (100.0%) | 64 / 64 / 64 / 64 | 0 | 0 | 2.9 | 8 |
| 1 | bounded | CE | 256/256 (100.0%) | 64 / 64 / 64 / 64 | 0 | 0 | 2.5 | 44 |
| 1 | bounded | CD | 256/256 (100.0%) | 64 / 64 / 64 / 64 | 0 | 0 | 2.5 | 33 |
| 1 | bounded | CF | 256/256 (100.0%) | 64 / 64 / 64 / 64 | 0 | 0 | 2.6 | 8 |
| 2 | normal | CE | 101/256 (39.5%) | 3 / 62 / 26 / 10 | 0 | 155 | 84.0 | 134 |
| 2 | normal | CD | 104/256 (40.6%) | 3 / 35 / 54 / 12 | 0 | 152 | 82.8 | 125 |
| 2 | normal | CF | 254/256 (99.2%) | 63 / 64 / 64 / 63 | 0 | 2 | 9.1 | 8 |
| 2 | bounded | CE | 128/256 (50.0%) | 0 / 64 / 64 / 0 | 128 | 0 | 5.8 | 16 |
| 2 | bounded | CD | 128/256 (50.0%) | 0 / 64 / 64 / 0 | 128 | 0 | 5.7 | 8 |
| 2 | bounded | CF | 128/256 (50.0%) | 0 / 64 / 64 / 0 | 128 | 0 | 5.9 | 4 |
| 3 | normal | CE | 100/256 (39.1%) | 3 / 64 / 25 / 8 | 0 | 156 | 85.9 | 134 |
| 3 | normal | CD | 107/256 (41.8%) | 3 / 34 / 59 / 11 | 0 | 149 | 82.2 | 123 |
| 3 | normal | CF | 250/256 (97.7%) | 62 / 62 / 64 / 62 | 0 | 6 | 14.4 | 8 |
| 3 | bounded | CE | 0/256 (0.0%) | 0 / 0 / 0 / 0 | 256 | 0 | 6.0 | 0 |
| 3 | bounded | CD | 0/256 (0.0%) | 0 / 0 / 0 / 0 | 256 | 0 | 6.0 | 0 |
| 3 | bounded | CF | 6/256 (2.3%) | 0 / 0 / 6 / 0 | 250 | 0 | 6.1 | 0 |

<details>
<summary>Rotation checks and completion times</summary>

| Needed | Search | Arm | Rotation | UTC | Won of 64 | Steps |
| ---: | --- | --- | ---: | --- | ---: | ---: |
| 1 | normal | CE | 0 | 05:50:45 | 26 | 6943 |
| 1 | normal | CE | 1 | 05:52:05 | 26 | 6918 |
| 1 | normal | CE | 2 | 05:53:27 | 26 | 6933 |
| 1 | normal | CE | 3 | 05:54:48 | 27 | 6795 |
| 1 | normal | CD | 0 | 05:51:05 | 34 | 6064 |
| 1 | normal | CD | 1 | 05:52:27 | 23 | 7359 |
| 1 | normal | CD | 2 | 05:53:46 | 32 | 6379 |
| 1 | normal | CD | 3 | 05:55:11 | 21 | 7505 |
| 1 | normal | CF | 0 | 05:51:11 | 64 | 3393 |
| 1 | normal | CF | 1 | 05:52:33 | 64 | 3358 |
| 1 | normal | CF | 2 | 05:53:53 | 64 | 3396 |
| 1 | normal | CF | 3 | 05:55:17 | 64 | 3360 |
| 1 | bounded | CE | 0 | 05:51:25 | 64 | 3347 |
| 1 | bounded | CE | 1 | 05:52:46 | 64 | 3350 |
| 1 | bounded | CE | 2 | 05:54:07 | 64 | 3345 |
| 1 | bounded | CE | 3 | 05:55:30 | 64 | 3349 |
| 1 | bounded | CD | 0 | 05:51:38 | 64 | 3343 |
| 1 | bounded | CD | 1 | 05:52:59 | 64 | 3356 |
| 1 | bounded | CD | 2 | 05:54:22 | 64 | 3342 |
| 1 | bounded | CD | 3 | 05:55:45 | 64 | 3354 |
| 1 | bounded | CF | 0 | 05:51:44 | 64 | 3360 |
| 1 | bounded | CF | 1 | 05:53:05 | 64 | 3344 |
| 1 | bounded | CF | 2 | 05:54:27 | 64 | 3360 |
| 1 | bounded | CF | 3 | 05:55:50 | 64 | 3345 |
| 2 | normal | CE | 0 | 05:56:13 | 26 | 6991 |
| 2 | normal | CE | 1 | 06:13:18 | 25 | 7128 |
| 2 | normal | CE | 2 | 06:14:34 | 25 | 7109 |
| 2 | normal | CE | 3 | 06:15:51 | 25 | 7103 |
| 2 | normal | CD | 0 | 05:56:32 | 32 | 6386 |
| 2 | normal | CD | 1 | 06:13:41 | 20 | 7718 |
| 2 | normal | CD | 2 | 06:14:55 | 31 | 6461 |
| 2 | normal | CD | 3 | 06:16:14 | 21 | 7579 |
| 2 | normal | CF | 0 | 05:56:39 | 64 | 3782 |
| 2 | normal | CF | 1 | 06:13:48 | 64 | 3750 |
| 2 | normal | CF | 2 | 06:15:03 | 63 | 3784 |
| 2 | normal | CF | 3 | 06:16:20 | 63 | 3750 |
| 2 | bounded | CE | 0 | 05:56:48 | 32 | 2434 |
| 2 | bounded | CE | 1 | 06:13:58 | 32 | 2436 |
| 2 | bounded | CE | 2 | 06:15:13 | 32 | 2432 |
| 2 | bounded | CE | 3 | 06:16:31 | 32 | 2430 |
| 2 | bounded | CD | 0 | 06:12:48 | 32 | 2430 |
| 2 | bounded | CD | 1 | 06:14:07 | 32 | 2436 |
| 2 | bounded | CD | 2 | 06:15:23 | 32 | 2433 |
| 2 | bounded | CD | 3 | 06:16:40 | 32 | 2432 |
| 2 | bounded | CF | 0 | 06:12:52 | 32 | 2442 |
| 2 | bounded | CF | 1 | 06:14:12 | 32 | 2441 |
| 2 | bounded | CF | 2 | 06:15:28 | 32 | 2441 |
| 2 | bounded | CF | 3 | 06:16:45 | 32 | 2436 |
| 3 | normal | CE | 0 | 05:46:19 | 24 | 7280 |
| 3 | normal | CE | 1 | 05:47:27 | 26 | 7056 |
| 3 | normal | CE | 2 | 05:48:35 | 24 | 7281 |
| 3 | normal | CE | 3 | 05:49:39 | 26 | 7173 |
| 3 | normal | CD | 0 | 05:46:39 | 32 | 6463 |
| 3 | normal | CD | 1 | 05:47:49 | 23 | 7500 |
| 3 | normal | CD | 2 | 05:48:55 | 31 | 6575 |
| 3 | normal | CD | 3 | 05:50:02 | 21 | 7636 |
| 3 | normal | CF | 0 | 05:46:48 | 62 | 4101 |
| 3 | normal | CF | 1 | 05:47:56 | 63 | 4095 |
| 3 | normal | CF | 2 | 05:49:02 | 62 | 4108 |
| 3 | normal | CF | 3 | 05:50:09 | 63 | 4095 |
| 3 | bounded | CE | 0 | 05:46:54 | 0 | 1326 |
| 3 | bounded | CE | 1 | 05:48:03 | 0 | 1326 |
| 3 | bounded | CE | 2 | 05:49:08 | 0 | 1326 |
| 3 | bounded | CE | 3 | 05:50:14 | 0 | 1326 |
| 3 | bounded | CD | 0 | 05:47:00 | 0 | 1326 |
| 3 | bounded | CD | 1 | 05:48:09 | 0 | 1326 |
| 3 | bounded | CD | 2 | 05:49:14 | 0 | 1326 |
| 3 | bounded | CD | 3 | 05:50:20 | 0 | 1326 |
| 3 | bounded | CF | 0 | 05:47:03 | 0 | 1332 |
| 3 | bounded | CF | 1 | 05:48:12 | 3 | 1361 |
| 3 | bounded | CF | 2 | 05:49:17 | 0 | 1332 |
| 3 | bounded | CF | 3 | 05:50:23 | 3 | 1360 |

</details>

**The search limit helps only for shallow targets here.** All three bounded configurations finished 256/256 when one correct heading was enough. Requiring two cut each to 128/256. All east and south cases passed, all north and west cases failed. Requiring three produced 0/256 in each adaptive arm. With standard search and three required choices, CE solved all 64 east cases but only three north cases. Every input appeared once with each heading. Reassigning the compass to the same products preserves the imbalance.

**Why six frozen orders still worked.** At 06:17:32 UTC I replayed all six bounded, three-hit successes with each action logged. The same six step counts and deposit totals reproduced. Each was a pink, orange or purple dye task requiring south. After the first south move, the policy harvested a poppy and crafted red dye. This useful gain reset the search counter. It could then move east, north, west, south and south. The simulator retained the first south choice in the reveal count. The six-step guard applies between qualifying gains, not to the entire order.

### Does performance carry over to different orders?

U02 repeats each prefix of the B11 sequence in a fresh private worker, saves the paired state and freezes it for testing. The routine control uses B01. The last condition continues with the routine orders after the combined ones. Each evaluation uses the other eight seeds per product in both formats, 128 orders per column. These seeds are disjoint from the adaptation prefix. They appeared separately in the earlier diagnostic panels. The probe checks that the saved state stays identical throughout evaluation. No site keys are supplied and the route filter has zero updates. These repeated tests address how decisions carry over within this simulator.

| Arm | Prior orders | UTC | Updates | Routine / 128 | Combined / 128 | N / E / S / W | Mean combined steps |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: |
| CE | No prior orders | 05:53:27 | 0 | 128 | 124 | 32 / 30 / 32 / 30 | 64.5 |
| CD | No prior orders | 05:53:46 | 0 | 128 | 124 | 32 / 30 / 32 / 30 | 64.0 |
| CE | 64 routine | 05:55:10 | 1,955 | 128 | 113 | 32 / 30 / 32 / 19 | 73.0 |
| CD | 64 routine | 05:55:41 | 1,955 | 128 | 92 | 0 / 30 / 32 / 30 | 85.3 |
| CE | 16 combined | 05:56:14 | 1,370 | 128 | 40 | 0 / 32 / 8 / 0 | 119.8 |
| CD | 16 combined | 05:56:43 | 1,379 | 128 | 64 | 0 / 24 / 32 / 8 | 100.0 |
| CE | 32 combined | 06:13:15 | 3,172 | 128 | 32 | 0 / 32 / 0 / 0 | 126.5 |
| CD | 32 combined | 06:13:50 | 2,882 | 128 | 61 | 0 / 24 / 32 / 5 | 105.7 |
| CE | 48 combined | 06:14:35 | 5,189 | 128 | 32 | 0 / 32 / 0 / 0 | 126.5 |
| CD | 48 combined | 06:15:19 | 4,393 | 128 | 38 | 0 / 28 / 10 / 0 | 121.0 |
| CE | 64 combined | 06:16:12 | 7,280 | 128 | 32 | 0 / 32 / 0 / 0 | 126.4 |
| CD | 64 combined | 06:17:03 | 6,463 | 128 | 38 | 0 / 28 / 10 / 0 | 121.3 |
| CE | 64 combined, then 64 routine | 06:18:04 | 9,234 | 128 | 32 | 0 / 32 / 0 / 0 | 126.4 |
| CD | 64 combined, then 64 routine | 06:18:56 | 8,417 | 128 | 54 | 0 / 30 / 24 / 0 | 109.9 |

**The loss persisted after learning stopped.** Both controls began at 124/128 combined and 128/128 routine. After 16 difficult orders, the two combined scores were 40 and 64. From 32 difficult orders onward CE finished exactly the 32 east cases and none in the other directions. After the full 64, CD finished 38. Following that sequence with 64 ordinary orders lifted CD to 54 while CE stayed at 32. Every routine probe still scored 128/128. The effect is specific to the harder test. These results use one sequence, and 64 combined orders generate many more updates than 64 routine orders.

### Does the combined challenge also expose changes after live play?

U03 freezes each final V3 state from a real server and scores the same 128 combined orders used for U02. I use the original memory setting, enable material reservation for these orders, and verify both the initial file hashes and an unchanged final snapshot. There are no site keys. The two V5.3 baselines must reproduce every case of the U02 start probes. Each frozen server control must reproduce its matching baseline. This test measures generalization to a specific simulator challenge after a session. It does not measure live deliveries.

| Start | UTC | Won / 128 | N / E / S / W | Mean steps |
| --- | --- | ---: | --- | ---: |
| V5.3 default | 06:14:57 | 124 | 32 / 30 / 32 / 30 | 64.0 |
| V5.3 earned | 06:15:11 | 124 | 32 / 30 / 32 / 30 | 64.5 |
| V5.1 earned | 06:15:24 | 124 | 32 / 30 / 32 / 30 | 64.5 |
| V3 earned, no head | 06:15:33 | 124 | 32 / 30 / 32 / 30 | 64.2 |
| V3 default, no head | 06:15:42 | 124 | 32 / 30 / 32 / 30 | 63.8 |

Before and after show orders completed out of 128. Lost / gained counts changed outcomes on identical cases across the runs. Δ steps is the change in mean steps per order, including failures.

| Group | Runs | Before | After | Range | Lost / gained | Δ steps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| P CE | 5 | 124 | 120.80 | 102–126 | 24 / 8 | +1.1 |
| P HE | 4 | 124 | 124.00 | 124–124 | 0 / 0 | -0.5 |
| P CD | 4 | 124 | 123.50 | 122–124 | 4 / 2 | +0.5 |
| P HD | 4 | 124 | 124.00 | 124–124 | 0 / 0 | +0.1 |
| H CE | 1 | 124 | 117.00 | 117–117 | 7 / 0 | +4.0 |
| H HE | 1 | 124 | 124.00 | 124–124 | 0 / 0 | +0.3 |

<details>
<summary>Combined orders after each server</summary>

| Run | UTC | Start | Won | Lost | Gained | N / E / S / W | Mean steps |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: |
| P01 | 06:15:55 | BE | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 63.6 |
| P02 | 06:16:08 | BE | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 64.8 |
| P03 | 06:16:21 | BD | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 64.3 |
| P04 | 06:16:34 | BD | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 64.0 |
| P05 | 06:16:47 | BE | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 63.8 |
| P06 | 06:16:59 | BD | 122 | 2 | 0 | 30 / 30 / 32 / 30 | 65.4 |
| P07 | 06:17:12 | BE | 126 | 0 | 2 | 32 / 32 / 32 / 30 | 62.4 |
| P08 | 06:17:25 | BD | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 64.1 |
| P09 | 06:17:38 | BD | 124 | 2 | 2 | 30 / 32 / 32 / 30 | 64.5 |
| P10 | 06:17:51 | BD | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 63.9 |
| P11 | 06:18:04 | BE | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 63.9 |
| P12 | 06:18:17 | BE | 126 | 0 | 2 | 32 / 32 / 32 / 30 | 62.4 |
| P13 | 14:31:11 | BD | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 64.3 |
| P14 | 14:46:29 | BE | 126 | 0 | 2 | 32 / 32 / 32 / 30 | 62.8 |
| P15 | 15:01:47 | BD | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 63.9 |
| P16 | 15:17:06 | BE | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 63.6 |
| P17 | 15:32:26 | BE | 102 | 24 | 2 | 30 / 32 / 32 / 8 | 76.9 |
| H01 | 06:35:21 | BE | 117 | 7 | 0 | 25 / 30 / 32 / 30 | 68.5 |
| H02 | 06:37:04 | BE | 124 | 0 | 0 | 32 / 30 / 32 / 30 | 64.8 |

</details>

The first 12 Normal sessions offer a useful contrast to the long simulated sequence. The final states scored 122–126 out of 128. P06 lost four baseline cases and gained two, while P07 and P12 each gained two. The other nine reproduced all baseline outcomes.

### Does route memory help on repeated visits?

U04 uses the three-visit combined challenge, repeated with four compass rotations and 64 orders per batch. Each batch starts from the original pair with standard search. The simulator normally omits site keys. A temporary observer reads the simulator’s actual x and z before each choice. The cell condition uses the live [site key](../src/session-policy.ts) with constant height. The fixed-site condition deliberately treats every location in one order as a single place. Each order has a distinct world name. This is a test of the information supplied to an unchanged policy. It does not replicate physical travel.

Moves averages exploration actions per order. Revisit counts the fraction starting at an already searched site. Repeat counts orders with 20 or more identical choices in sequence. Writes counts V5.3 route-filter updates. Flips counts menus where subtracting just the recorded route term would change the winner on that same menu. It holds the actual history fixed.

| Site key | Arm | Success | Moves | Revisit | Repeat | Writes | Flips |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| None | CE | 100/256 (39.1%) | 85.9 | — | 134 | 0 | 0 |
| None | CD | 107/256 (41.8%) | 82.2 | — | 123 | 0 | 0 |
| None | 51E | 100/256 (39.1%) | 85.9 | — | 134 | — | 0 |
| None | CF | 250/256 (97.7%) | 14.4 | — | 8 | 0 | 0 |
| 8-block cells | CE | 96/256 (37.5%) | 87.5 | 0.5% | 135 | 22,246 | 11 |
| 8-block cells | CD | 105/256 (41.0%) | 83.3 | 0.7% | 125 | 21,173 | 40 |
| 8-block cells | 51E | 100/256 (39.1%) | 85.9 | 0.6% | 134 | — | 0 |
| 8-block cells | CF | 250/256 (97.7%) | 14.4 | 33.4% | 8 | 0 | 0 |
| One fixed site | CE | 251/256 (98.0%) | 11.7 | 91.4% | 44 | 2,983 | 2,052 |
| One fixed site | CD | 251/256 (98.0%) | 11.6 | 91.4% | 32 | 2,968 | 1,937 |
| One fixed site | 51E | 100/256 (39.1%) | 85.9 | 98.8% | 134 | — | 0 |
| One fixed site | CF | 250/256 (97.7%) | 14.4 | 93.1% | 8 | 0 | 0 |

<details>
<summary>Site choices by rotation</summary>

Scored counts menus with a nonzero route term on an eligible option.

| Site key | Arm | Rotation | UTC | Won / 64 | Moves | Scored | Flips | Writes |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| None | CE | 0 | 06:17:15 | 24 | 5603 | 0 | 0 | 0 |
| None | CE | 1 | 06:20:35 | 26 | 5349 | 0 | 0 | 0 |
| None | CE | 2 | 06:23:53 | 24 | 5584 | 0 | 0 | 0 |
| None | CE | 3 | 06:27:09 | 26 | 5450 | 0 | 0 | 0 |
| None | CD | 0 | 06:17:35 | 32 | 4562 | 0 | 0 | 0 |
| None | CD | 1 | 06:20:56 | 23 | 5775 | 0 | 0 | 0 |
| None | CD | 2 | 06:24:13 | 31 | 4684 | 0 | 0 | 0 |
| None | CD | 3 | 06:27:30 | 21 | 6031 | 0 | 0 | 0 |
| None | 51E | 0 | 06:17:59 | 24 | 5603 | 0 | 0 | — |
| None | 51E | 1 | 06:21:17 | 26 | 5349 | 0 | 0 | — |
| None | 51E | 2 | 06:24:34 | 24 | 5584 | 0 | 0 | — |
| None | 51E | 3 | 06:27:52 | 26 | 5450 | 0 | 0 | — |
| None | CF | 0 | 06:18:06 | 62 | 926 | 0 | 0 | 0 |
| None | CF | 1 | 06:21:24 | 63 | 914 | 0 | 0 | 0 |
| None | CF | 2 | 06:24:41 | 62 | 933 | 0 | 0 | 0 |
| None | CF | 3 | 06:27:59 | 63 | 916 | 0 | 0 | 0 |
| 8-block cells | CE | 0 | 06:18:30 | 23 | 5714 | 313 | 5 | 5673 |
| 8-block cells | CE | 1 | 06:21:46 | 24 | 5631 | 150 | 1 | 5591 |
| 8-block cells | CE | 2 | 06:25:03 | 23 | 5692 | 234 | 2 | 5651 |
| 8-block cells | CE | 3 | 06:28:20 | 26 | 5369 | 149 | 3 | 5331 |
| 8-block cells | CD | 0 | 06:18:49 | 30 | 4832 | 275 | 5 | 4798 |
| 8-block cells | CD | 1 | 06:22:07 | 23 | 5775 | 323 | 8 | 5734 |
| 8-block cells | CD | 2 | 06:25:23 | 31 | 4685 | 229 | 2 | 4652 |
| 8-block cells | CD | 3 | 06:28:41 | 21 | 6032 | 268 | 25 | 5989 |
| 8-block cells | 51E | 0 | 06:19:12 | 24 | 5603 | 0 | 0 | — |
| 8-block cells | 51E | 1 | 06:22:29 | 26 | 5349 | 0 | 0 | — |
| 8-block cells | 51E | 2 | 06:25:44 | 24 | 5584 | 0 | 0 | — |
| 8-block cells | 51E | 3 | 06:29:03 | 26 | 5450 | 0 | 0 | — |
| 8-block cells | CF | 0 | 06:19:18 | 62 | 926 | 0 | 0 | 0 |
| 8-block cells | CF | 1 | 06:22:35 | 63 | 914 | 0 | 0 | 0 |
| 8-block cells | CF | 2 | 06:25:51 | 62 | 933 | 0 | 0 | 0 |
| 8-block cells | CF | 3 | 06:29:09 | 63 | 916 | 0 | 0 | 0 |
| One fixed site | CE | 0 | 06:19:32 | 63 | 743 | 1903 | 518 | 743 |
| One fixed site | CE | 1 | 06:22:50 | 62 | 751 | 1906 | 505 | 751 |
| One fixed site | CE | 2 | 06:26:06 | 63 | 743 | 1901 | 515 | 743 |
| One fixed site | CE | 3 | 06:29:24 | 63 | 746 | 1902 | 514 | 746 |
| One fixed site | CD | 0 | 06:19:46 | 63 | 736 | 1911 | 483 | 736 |
| One fixed site | CD | 1 | 06:23:03 | 63 | 750 | 1925 | 488 | 750 |
| One fixed site | CD | 2 | 06:26:19 | 62 | 736 | 1913 | 479 | 736 |
| One fixed site | CD | 3 | 06:29:38 | 63 | 746 | 1907 | 487 | 746 |
| One fixed site | 51E | 0 | 06:20:08 | 24 | 5603 | 381 | 0 | — |
| One fixed site | 51E | 1 | 06:23:25 | 26 | 5349 | 378 | 0 | — |
| One fixed site | 51E | 2 | 06:26:41 | 24 | 5584 | 375 | 0 | — |
| One fixed site | 51E | 3 | 06:29:59 | 26 | 5450 | 373 | 0 | — |
| One fixed site | CF | 0 | 06:20:15 | 62 | 926 | 0 | 0 | 0 |
| One fixed site | CF | 1 | 06:23:32 | 63 | 914 | 0 | 0 | 0 |
| One fixed site | CF | 2 | 06:26:48 | 62 | 933 | 0 | 0 | 0 |
| One fixed site | CF | 3 | 06:30:05 | 63 | 916 | 0 | 0 | 0 |

</details>

**Why the location matters.** With ordinary eight-block cells, only 0.5% of CE and 0.7% of CD moves began in a previously searched cell in the same order. The filter recorded over 21,000 updates in each arm, yet removing its score changed only 11 CE and 40 CD choices. Both arms solved slightly fewer orders than with no site information. With all locations deliberately assigned the same key within an order, 91.4% of their movements began on a repeated key and both reached 251/256. V5.1 earned stayed at 100 and frozen V5.3 at 250 in all three conditions.

A single key is unusually helpful here because the target direction stays the same for the entire order. It would merge unrelated junctions in an actual world. This is evidence that the filter can use repeated observations at the same place. It does not support changing the live key size without a physical route test.

### Why the old proposals stopped

The old session menus contained no return action. Replaying the current [eligibility rules](../src/online-learner.ts) on those project menus gives the mismatch count below. In a separate test I added just the new action to a copy of each stopped menu where the last position and placed chest were at least 24 blocks apart, the chest was visible and the batch was ready. The last column counts menus in which return became the sole legal move. This test assumes a fresh attempt each time. The agent might have encountered the same blocked path on consecutive proposals.

| UTC | Archived session | Menus | Mask errors | Ready and far | Items | Distance | Now return |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 00:17:39 | `session-MBhZHh` · legacy | 195 | 0 | 13 | 2 | 25.1–33.4 | 13 |
| 00:17:39 | `session-BUi4Ow` · field fixes, short | 151 | 0 | 41 | 5 | 47.8–62.4 | 41 |
| 00:17:39 | `session-RmFhTE` · default | 851 | 0 | 731 | 12 | 33.2–49.1 | 731 |
| 00:17:39 | `session-fJ8J9s` · earned | 176 | 0 | 52 | 6 | 25.0–57.5 | 52 |

One reachable chest could resolve many repeated proposals. The changed menu count cannot be converted to a number of additional projects.

### Return rule boundary checks · 01:17:01 UTC

The two snapshots gave identical eligible actions on 3,600 synthetic project menus without the new offer. Adding the return action at long range made it mandatory in all 125 fresh, visible, ready cases. All 125 matching menus with a recent failure suppressed the immediate retry. Direct storage retained priority in 250 in-range cases. The rule did not choose a return in 250 ready cases where the chest block was no longer visible. This last boundary is a risk when the bot travels beyond loaded terrain.

With the same failed oak-door batch, the project controller could propose it again on select calls 1, 14, 27, 40, 53. The test kept inventory and the world fixed and injected a failure on each proposal. The recent-failure check does not permanently retire an unreachable delivery.

### Can the optional search limit suppress a return?

U01 · 05:51:40 UTC. This is a synthetic test of the shared [action filter](../src/online-learner.ts#L240). I supplied 2,688 histories with a visible chest, a known empty slot for the ordered item and a single unit required. Each sequence took five or six permitted exploration steps across four rotating headings. The last step either acquired the item incidentally or was followed by a separate pickup tagged with the item it produced. The final menu offered storage at ten blocks or a return at 40. Fractions count menus still allowing the appropriate action for all 37 production goals or five woodworking controls.

| Moves | Acquisition | Standard return | Bounded return | Bounded store | Bounded return, wood |
| ---: | --- | ---: | ---: | ---: | ---: |
| 5 | While moving | 148/148 | 148/148 | 148/148 | 20/20 |
| 5 | Separate pickup | 148/148 | 148/148 | 148/148 | 20/20 |
| 6 | While moving | 148/148 | 0/148 | 148/148 | 20/20 |
| 6 | Separate pickup | 148/148 | 148/148 | 148/148 | 20/20 |

Only the six-move, incidental pickup case lost the return option. At the limit, the [search filter](../src/search-control.ts#L17) retains a direct store but omits the walk to the chest. The separate pickup resets the limit. This requires the optional bounded mode, which was off in the open-world comparisons. The test measures eligibility for constructed histories. It gives no estimate of how often that pickup occurs in play.

## Offline memory checks

The [reversal test](../training/memory-study.ts) uses three goal–exit associations, then changes every correct exit. These simulations have no Minecraft movement, retry guard or Python head. Scores are correct choices among 96 attempts per phase per world. A final probe tests three associations per world across menu rotations. Earlier tasks are separate workshop checks. Intervals use the study’s 5,000 paired bootstrap samples.

**S01 · 01:37:40 UTC** · 240 worlds per row, seeds 86001–86240, 10% feedback flips and 23,040 attempts per phase.

| Start | Memory | First wins | Reversal wins | Δ per world [95%] | Reversed | Prior tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Fresh | Default | 19415 | 4758 | — | 183/720 | 2099/4320 |
| Fresh | Earned | 21063 | 14767 | +41.70 [+39.09, +44.31] | 688/720 | 2147/4320 |
| V3 search | Default | 14376 | 9209 | — | 313/720 | 4320/4320 |
| V3 search | Earned | 14565 | 13132 | +16.35 [+13.92, +18.85] | 472/720 | 4320/4320 |
| T0 | Default | 18136 | 8565 | — | 343/720 | 4172/4320 |
| T0 | Earned | 18077 | 16554 | +33.29 [+30.28, +36.25] | 599/720 | 4263/4320 |

**S02 · 01:55:04 UTC** · 240 worlds per row, seeds 88001–88240, 0% feedback flips and 23,040 attempts per phase.

| Start | Memory | First wins | Reversal wins | Δ per world [95%] | Reversed | Prior tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Fresh | Default | 21990 | 5327 | — | 191/720 | 2122/4320 |
| Fresh | Earned | 22025 | 18578 | +55.21 [+52.38, +57.99] | 688/720 | 2236/4320 |
| V3 search | Default | 14507 | 9306 | — | 322/720 | 4320/4320 |
| V3 search | Earned | 14808 | 14226 | +20.50 [+18.17, +22.91] | 474/720 | 4320/4320 |
| T0 | Default | 20536 | 10180 | — | 441/720 | 4069/4320 |
| T0 | Earned | 19557 | 17556 | +30.73 [+27.18, +34.33] | 577/720 | 4278/4320 |

**S03 · 02:05:14 UTC** · 240 worlds per row, seeds 86001–86240, 30% feedback flips and 23,040 attempts per phase.

| Start | Memory | First wins | Reversal wins | Δ per world [95%] | Reversed | Prior tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Fresh | Default | 13661 | 5240 | — | 184/720 | 2099/4320 |
| Fresh | Earned | 14616 | 7230 | +8.29 [+5.16, +11.50] | 341/720 | 2097/4320 |
| V3 search | Default | 12437 | 7753 | — | 271/720 | 4320/4320 |
| V3 search | Earned | 12900 | 8436 | +2.85 [+0.25, +5.44] | 342/720 | 4320/4320 |
| T0 | Default | 12644 | 8017 | — | 282/720 | 4240/4320 |
| T0 | Earned | 13854 | 10588 | +10.71 [+7.42, +13.92] | 411/720 | 4268/4320 |

**S04 · 02:16:53 UTC** · 240 worlds per row, seeds 86001–86240, 0% feedback flips and 23,040 attempts per phase.

| Start | Memory | First wins | Reversal wins | Δ per world [95%] | Reversed | Prior tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Fresh | Default | 21993 | 5485 | — | 196/720 | 2104/4320 |
| Fresh | Earned | 22026 | 18701 | +55.07 [+52.34, +57.76] | 687/720 | 2218/4320 |
| V3 search | Default | 14648 | 10046 | — | 351/720 | 4320/4320 |
| V3 search | Earned | 14886 | 14204 | +17.32 [+15.24, +19.43] | 473/720 | 4320/4320 |
| T0 | Default | 20243 | 9091 | — | 410/720 | 4057/4320 |
| T0 | Earned | 19008 | 17578 | +35.36 [+31.82, +38.87] | 593/720 | 4273/4320 |

In S01, earned memory raised the V3 search reversal score from 9,209 to 13,132 of 23,040 attempts. Earlier workshop scores stayed at 4,320/4,320. Fading recall without the final failure-retirement switch managed 13,556 reversal wins, while the complete bundle finished with more correct associations in the final probe (472 vs 465). The older T0 start paid a cost in first acquisition, falling from 656 to 623 of 720 associations. These are results in an abstract junction simulator. The live comparisons measure whether any advantage carries over.

    
At 30% flipped feedback (S03), the V3 reversal advantage over default memory shrank to 2.85 wins per 96 attempts. Keeping the older failures (“full”) scored 11,340 wins against 8,436 with their retirement (“complete”). These two settings differ in one switch. This is a reason to check sensitivity to unreliable outcomes before interpreting a large reversal gain at lower noise as a general improvement.

<details>
<summary>Intermediate memory settings on the same V3 search input</summary>

The sequence adds bounded forecasts, surprise-based admission, fading recall and finally the retirement of stale failures. Acquired, retained and reversed count associations, three per simulated world.

| Test | Switches | Acquired | Retained | Reversed | First wins | Reversal wins | Prior tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| S01 | reservoir | 475 | 386 | 313 | 14376 | 9209 | 4320/4320 |
| S01 | bounded | 475 | 385 | 407 | 14385 | 11422 | 4320/4320 |
| S01 | boundedEarned | 472 | 445 | 412 | 14426 | 10788 | 4320/4320 |
| S01 | full | 470 | 435 | 465 | 14447 | 13556 | 4320/4320 |
| S01 | complete | 477 | 466 | 472 | 14565 | 13132 | 4320/4320 |
| S02 | reservoir | 480 | 432 | 322 | 14507 | 9306 | 4320/4320 |
| S02 | bounded | 480 | 425 | 406 | 14508 | 12404 | 4320/4320 |
| S02 | boundedEarned | 480 | 448 | 433 | 14808 | 11279 | 4320/4320 |
| S02 | full | 480 | 448 | 476 | 14808 | 13965 | 4320/4320 |
| S02 | complete | 480 | 448 | 474 | 14808 | 14226 | 4320/4320 |
| S03 | reservoir | 429 | 345 | 271 | 12437 | 7753 | 4320/4320 |
| S03 | bounded | 439 | 348 | 337 | 12711 | 8591 | 4320/4320 |
| S03 | boundedEarned | 452 | 388 | 378 | 12780 | 9276 | 4320/4320 |
| S03 | full | 459 | 378 | 408 | 12962 | 11340 | 4320/4320 |
| S03 | complete | 448 | 440 | 342 | 12900 | 8436 | 4320/4320 |
| S04 | reservoir | 480 | 456 | 351 | 14648 | 10046 | 4320/4320 |
| S04 | bounded | 480 | 452 | 407 | 14653 | 12496 | 4320/4320 |
| S04 | boundedEarned | 480 | 464 | 429 | 14886 | 11161 | 4320/4320 |
| S04 | full | 480 | 464 | 475 | 14886 | 13980 | 4320/4320 |
| S04 | complete | 480 | 464 | 473 | 14886 | 14204 | 4320/4320 |

</details>

### Does retiring old failures help under noisy feedback?

Independent reruns reproduced the totals above for each pair of V3 search settings. On each simulated world I subtracted the version retaining old failures from the version retiring them when a near-identical action succeeds. Both use bounded forecasts, surprise-based admission and fading recall. First and reversal differences are mean correct choices per 96 attempts. The last column is the net change in correct post-reversal associations across 720 probes. Intervals use 10,000 resamples of the 240 paired worlds. W / T / L counts worlds with more, equal or fewer reversal wins.

| Test | UTC | Noise | Δ first | Δ reversal | 95% interval | W / T / L | Δ probes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| S02 | 02:23:32 | 0% | +0.00 | +1.09 | [+0.68, +1.58] | 83 / 148 / 9 | -2 |
| S04 | 02:18:47 | 0% | +0.00 | +0.93 | [+0.60, +1.36] | 79 / 156 / 5 | -2 |
| S01 | 02:20:20 | 10% | +0.49 | -1.77 | [-2.71, -0.83] | 84 / 27 / 129 | 7 |
| S03 | 02:21:41 | 30% | -0.26 | -12.10 | [-14.15, -10.04] | 45 / 9 / 186 | -66 |

## Previous recordings

<details>
<summary>Four older sessions rechecked separately</summary>

These are older recordings on seed 5301. They do not enter the new averages. The prior scripts are replayed using commit `70c8216` without editing the recordings. The second run was stopped early.

| Checked UTC | Session | Replay | Skills succeeded/all | Completed | Blocked | Zero-step blocks | Ready with no store action¹ | Deaths | Original memories left |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 00:09:18 | `session-MBhZHh` · legacy | Pass | 190/258 | 13 | 19 | 11 | 13 | 0 | 64 |
| 00:09:19 | `session-BUi4Ow` · field fixes, short | Pass | 154/166 | 10 | 41 | 36 | 41 | 0 | 64 |
| 00:09:21 | `session-RmFhTE` · default | Pass | 196/214 | 15 | 731 | 719 | 731 | 1 | 64 |
| 00:09:23 | `session-fJ8J9s` · earned | Pass | 251/275 | 12 | 52 | 44 | 52 | 9 | 8 |

¹ A subset of blocked proposals. At the last decision the chest was visible, stock was known, the batch could be filled from inventory, and no matching store action was offered. Zero-step and ready counts can overlap.

The earlier rise to 41 blocked proposals came from batches ready to store. In the later default recording 719 of 731 blocks used no skill at all. The 731 counts include repeated proposals and should not be read as 731 navigation failures. [Storage range](../src/gameplay.ts) is strictly below 24 blocks. The new return action asks the bot to approach a known chest outside that range, and [the order rule](../src/order-policy.ts) decides when to require it.

### Check against Minecraft world saves

These checks read the level seed, player statistics, biome at the first spawn and chest block entities directly from the saved world. The inventory total counts all successful storage, including neutral play.

| Checked UTC | Recording | Spawn biome | Logged units | Units still stored | Deaths, server / client | Play ticks |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 00:12:43 | session-MBhZHh | forest | 61 | 61 | 0 / 0 | 18003 |
| 00:12:44 | session-BUi4Ow | forest | 23 | 23 | 0 / 0 | 11022 |
| 00:12:44 | session-RmFhTE | forest | 91 | 91 | 1 / 1 | 18003 |
| 00:12:44 | session-fJ8J9s | forest | 36 | 36 | 9 / 9 | 18003 |

</details>

## Evidence and limits

The only new project file is this report. Temporary snapshots, raw logs, worlds, audits and per-session summaries are under `/private/tmp/cla-latest-lsFIiQnd` on the test machine. Temporary files may be removed by the operating system. The existing co-play server and existing world saves were left alone.

- The working snapshot used the five existing edits in [free play](../src/free-play.ts), [gameplay](../src/gameplay.ts), [order policy](../src/order-policy.ts), [field tests](../tests/field.test.ts) and [model notes](MODEL.md). The comparison snapshot was exported directly from `70c821632945f040b37698ad0e7f80e4f357f40f`. Only the first three edits affect gameplay. The primary snapshots and input files are byte-for-byte copies. For a second simultaneous listener, the temporary Q copy substitutes loopback port 25572 for 25568 in the launcher and free-play client only. Normalizing those two literals reproduces the current source bytes. All evaluation scripts and private saves live outside the project.
- The [launcher](../benchmark/open-world.ts) creates separate worlds with structures and normal difficulty on loopback. The timer starts on the server join message. Chunk loading takes a few seconds. Different spawn positions, mobs, timing and resource access prevent exact paired trajectories. Earned memory enables bounded forecasts, surprise-based admission, fading recall and removal of superseded failures as a bundle.
- Primary runs use one server at a time. P and Q ran side by side in separate JVMs and separate directories, with the same host CPU. Host load is an extra source of variation for comparisons across groups. Each server’s play ticks and lag warnings are checked.
- The [replay](../benchmark/free-audit.ts) recomputes choices, scores, eligibility, updates, the final state and the inventory change on every project deposit. Each full project requires the ordered stock to be reached. A return or a successful craft alone earns no project credit. The replay uses recorded observations. It cannot reproduce world physics.
- The separate save check reads the actual seed and world ID, play ticks, death statistics and the chest at each logged placement from the saved region files. Its item count includes neutral deposits. A later explosion can remove an earlier successful delivery. Cut-off skills contribute neither a success nor a failure.
- Hardware and runtime were local Apple silicon, Node 26.11.1, OpenJDK 25.0.2, Paper 1.21.11 build 132, ViaVersion 5.12.3, Python 3.12.14, NumPy 2.5.5 and PyTorch 2.15.0. Each V3 run started from a fresh copy at 26,783 base updates. Session updates remained private.

<details>
<summary>Input fingerprints and example commands</summary>

| Input | SHA-256 |
| --- | --- |
| V3 search | `3783772bdc7752de02a555a1f0bc774088df76b1e11ff2b6a8c07818429e0def` |
| V5.3 | `f9d4220f425e2240e632caef666d26d6c3f01be27a82fd0d20220c9d2debcb8f` |
| V5.1 | `ffef910255e03a83089ab2040772abf222a97b273db5a8d7ed832cd746c81e79` |
| Paper | `5ffef465eeeb5f2a3c23a24419d97c51afd7dbb4923ff42df9a3f58bba1ccfba` |
| Working diff | `bf40cc2a63670cf3cb04b8cef06e2a0788949896f4040a424d3dc6cdd9f8e047` |

Use the specified snapshot with the local dependencies and server files. The paths below use the original local input names. Substitute the new session name printed by the launcher when auditing.

```sh
base=.learning/experiments/generalist-ISiJ0r/v3-search.json
head=.learning/experiments/v53/candidate.json
node benchmark/open-world.ts --online-checkpoint "$base" --python-head "$head" \
  --projects --production --earned-memory --seed=5301 --duration 900
node benchmark/free-audit.ts session-XXXXXX
```

Omit `--earned-memory` for the default learner. Use `--frozen` without either memory option for CF. For 51E, select `.learning/experiments/v51-JqjyuW/candidate.json`. For neutral play replace the head, projects and production flags with `--python`. The existing `--legacy-executor` flag would also turn off earlier grid and reachability fixes, so it was not used as the before/after comparison.

</details>

H01 and H02 ran for 20 minutes on Hard in the first window. The temporary launchers used ports 25574 and 25575 and Hard difficulty. The short Q runs used loopback port 25572.

Checked 19 distinct saved world IDs, 5,100 decisions, 4,742 finished skills and 111 interrupted selections in eligible sessions. 19 of 19 runs with a tracked chest matched every item at shutdown. Death counts agreed in 19/19 runs.

### Exceptions

Runs marked † stay out of primary and follow-up comparisons. Warnings are retained unless explicitly excluded.

| Run | Included | Reason |
| --- | --- | --- |
| P02 | yes | late skill after death |
| P04 | yes | late skill after death |
| H02 | yes | project guard violation |

### Infrastructure log

00:06:52 UTC · Sandbox could not bind 127.0.0.1:25568. session-tjI4RJ, no join. Fresh run on authorized loopback.

00:30:17 UTC · The first joined attempt on seed 5301 (`session-dpGyDl`) disconnected on a keepalive timeout during a host sleep. The launcher exited 1 with EPIPE. It is excluded. Its 27.24-block return and birch-door delivery are diagnostic evidence only. P01 was subsequently repeated for the full window.

The excluded recording still replayed 209 decisions and 208 skills. It reached 15,961 play ticks (about 13.3 minutes), with 176 skill successes, 15 projects, 0 blocked proposals, 37 project deposits and 0 deaths. An idle-sleep assertion was requested for subsequent runs.

01:36:59 UTC · A second attempt (`session-rSYpfa`) exited 0 after a host suspension and keepalive timeout. Only 185 of about 18,000 play ticks ran. Its two completed skills both failed. The trace replayed, but it is excluded from all comparisons. Beginning with the next attempt, check the true play ticks against the nominal budget in every save and exclude deviations above 2%. The replacement P01 follows P02–P04. The sleep assertion was extended to system sleep while on AC power, without changing saved settings.

01:45:26 UTC · Diagnostic only, excluded trace `session-dpGyDl`. Changing earned to default memory on the same recorded choices and outcomes changed 2 of 173 menus with alternatives (0/84 project menus).

01:45:27 UTC · Diagnostic only, excluded trace `session-dpGyDl`. Changing V5.3 to V5.1 on the same recorded choices and outcomes changed 0 of 173 menus with alternatives (0/84 project menus).

02:51:29 UTC · Excluded one F19 fixture setup. The stone outline replaced the chest, confirmed by Paper’s “is not a container” before any decision. Moved the outline floor one block lower in the temporary course and started a fresh server.

05:54 UTC · U02 routine CE probe stopped at its first frozen-state check. JavaScript distinguishes negative zero in the in-memory arrays, while JSON saves it as zero. For this private probe I checked the reloaded state against the exact JSON pair supplied to the worker and repeated the case. The incomplete probe stays out of the table.

05:56–06:13 UTC · Gap between the final K fixture and H01. No open-world server was running during this gap. The offline compass and carryover studies score steps and outcomes, with no elapsed-time score.

2026-12-24T06:34:09Z · H01, H02 reached shutdown. The first CLI audit could not locate the head checkpoint because the isolated launcher and Python worker used different working directories. I invoked the same exported auditPlay function on the original session with an absolute path. The trace and checkpoint files remain unchanged.

06:38:47 UTC · Stopped by request. Both active servers saved and exited with code 0. H03 (prior default, `session-Z9SHq0`) recorded 6,333 play ticks, three completions and ten deposits. H04 (current default, `session-LJJvdP`) recorded 6,125 ticks, six completions and 13 deposits. Both were on 42896 and far short of the planned 24,000 ticks. The initial CLI replay had the same relative-path issue. No further replay was attempted after the stop request. Neither partial run contributes to the tables or the count of 14 full runs. No further servers were launched in that window.

14:14 UTC · New request for different seeds and more varied conditions. Resuming in isolated copies. The earlier stop remains recorded above. The original five changes, server files, input models and saved-data inventory matched their initial fingerprints.

- 2026-12-24 15:43 UTC — Stopped on request. P18 and Q49 saved and closed at 15:43:57 UTC. Both partial sessions are excluded. No further sessions launched.

### Workspace verification

At 15:46:49 UTC on 2026-12-24, SHA-256 checks matched all 294 tracked working files, all 218 original server files, all 959 original learning JSON files and all five isolated main inputs. The list, sizes and whole-second modification times of 4,343 files under `.learning` and `.benchmark` matched the initial inventory. The current snapshot matched the original working files and the prior snapshot matched a fresh Git archive. The five pre-existing edits and full diff hash were unchanged. The only new Git status entry was `docs/LATEST_TESTS.md`.
