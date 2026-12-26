# Documentation

Start with the [project overview](../README.md). Everything else is here.

## Where things stand

| Page | Read it for |
| --- | --- |
| [Current state](CURRENT_STATE.md) | Which checkpoint is the default, what each study concluded and what is paused. |
| [Next steps](NEXT_STEPS.md) | The paused transfer study and the experiments queued behind it. |
| [Audit and roadmap, December 2026](studies/V53.md#what-to-do-next) | Known shortcomings of the model and what to try next. |

## How it works and how to run it

| Page | Read it for |
| --- | --- |
| [Model](MODEL.md) | Architecture, features, update rules and memory for every version. |
| [Running](RUNNING.md) | Setup, live play, training and every reproduction command. |
| [Benchmark protocol](PROTOCOL.md) | How live trials are scored and audited. |
| [Benchmark review](BENCHMARK.md) | The delivery, route and attribution results in one place. |

## Studies, newest first

| Study | Question | Outcome |
| --- | --- | --- |
| [Episodic memory and open-world fixes](studies/MEMORY-WIP.md) | Why does the learner lock onto failing actions, and what fails in open play? | Paused partway. Opt-in fixes, early numbers. |
| [V5.3 route filter](studies/V53.md) | Does a per-site Bayesian filter beat learned route scorers? | +0.4 points over V5.1 in simulation. Tied at 48/64 on Paper, 41 against 31 on one walled course. |
| [V5.2 on Paper](studies/V52-LIVE.md) | Do the V5.2 route gains survive in Survival? | Tied V5.1 at 48/64. |
| [V5.2](studies/V52.md) | Can a recurrent scorer learn when to change direction? | Trailed V5.1 alone. A pooled filter helped in aggregate. |
| [V5.1 reliability](studies/V51-RELIABILITY.md) | Are saves, masks and restarts consistent? | Fixed. No model promoted. |
| [V5.1 in Survival](studies/V51-SURVIVAL.md) | Does V5.1 change live orders? | No choice differences. Delivery skill repaired. |
| [V5.1](studies/V51.md) | Do larger continual components help route memory? | Better than V5 on noisy exits. |
| [V5](studies/V5.md) | Can scoring and learning move to Python? | Matched V3. Opt-in. |
| [Generalist](studies/GENERALIST.md) | Does a larger model handle more recipes? | The small model matched it after retraining. |
| [Experiments](studies/EXPERIMENTS.md) | Recipe model, handoffs and autonomous projects. | Log of controlled experiments. |
| [Open-world session](studies/OPEN_WORLD_SESSION.md) | What happens with no task? | 256 skills, no deaths, weak log gathering. |
| [First benchmark](studies/BENCHMARK_RESULTS.md) | The original six courses. | 4/6 for every policy. |

## Repository layout

| Folder | Contents |
| --- | --- |
| [`src/`](../src) | The TypeScript client: observation, skills, navigation, order rules and the bridge to Python. |
| [`agent/`](../agent) | The Python policy, its study scripts and tests. |
| [`training/`](../training) | Simulators, TypeScript model fitting and offline evaluation. |
| [`benchmark/`](../benchmark) | Live Paper benchmarks, audits and published results. |
| [`tests/`](../tests) | Offline TypeScript tests. |
| `.learning/`, `.benchmark/` | Local checkpoints, session logs and worlds. Ignored by git. |
