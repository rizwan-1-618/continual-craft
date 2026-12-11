# Minecraft recovery benchmark results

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

- Rule-based checkpoint. [Result JSON](.benchmark/evaluation-8BtQ5G/berry_harvest-201-berry_patch_moved-rule_based/result.json) · [Event trace](.benchmark/evaluation-8BtQ5G/berry_harvest-201-berry_patch_moved-rule_based/events.jsonl)
- OpenAI checkpoint. [Result JSON](.benchmark/evaluation-C4MYhu/berry_harvest-201-berry_patch_moved-checkpoint/result.json) · [Event trace](.benchmark/evaluation-C4MYhu/berry_harvest-201-berry_patch_moved-checkpoint/events.jsonl)

The runner saves raw artifacts under the local, git-ignored `.benchmark/` directory.
