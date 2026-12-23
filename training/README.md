# Training and offline experiments

Server-free TypeScript: simulators, data builders, fitting for the small TypeScript models, and offline evaluations. Python fitting for V5 and later lives in [`agent/studies`](../agent/studies). Unit tests live in [`tests`](../tests). The [run guide](../docs/RUNNING.md) has the command sequence for each study.

| Group | Files | Purpose |
| --- | --- | --- |
| Simulators | `workshop.ts`, `building.ts`, `junctions.ts`, `mock-gameplay.ts` | Skill-level environments with no game client. |
| TypeScript models | `train.ts`, `online.ts`, `general.ts`, `revision.ts`, `dataset.ts`, `curriculum.ts` | Fit the recovery model, T0, General and the delivery revision. |
| Offline evaluation | `evaluate.ts`, `revision-eval.ts`, `transfer-offline.ts`, `retention.ts`, `attribution.ts` | Score checkpoints on held-out simulated orders. |
| Experiments | `building-experiment.ts`, `reservation.ts`, `continual-check.ts`, `memory-study.ts` | One-off controlled studies. |
| Generalist study | [`generalist/`](generalist) | Recipe-aware models, Plancraft data, search and route training. |
| Python model support | `v5-*.ts`, `v51-*.ts`, `v52-search.ts`, `v53-restart.ts` | Build data for, and check, the V5 to V5.3 Python heads. `v5-check.ts` is the restart check used for every Python head. `v53-restart.ts` saves and resumes a learning V5.3 session. |
