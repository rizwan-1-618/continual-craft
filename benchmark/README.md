# Benchmarks and audits

Scripts here launch local Paper Survival servers, run live trials, and audit the recorded sessions. Nothing in this folder fits a model. Run everything from the repository root. The [run guide](../docs/RUNNING.md) has the full commands and the [protocol](../docs/PROTOCOL.md) explains scoring.

| Group | Files | Purpose |
| --- | --- | --- |
| Shared plumbing | `paper.ts`, `evidence.ts`, `scenarios.ts`, `diagnostics.ts` | Start and stop Paper, hash evidence, define courses, read server samples. |
| Order benchmark | `run.ts`, `transfer.ts`, `online.ts`, `review.ts` | Scored delivery trials, the transfer study and the public result tables. |
| Attribution study | `attribution*.ts` | Separate the selector, weights and example memory on recorded workloads. |
| Spectator comparisons | `spectate.ts`, `spectator-audit.ts`, `field-audit.ts`, `v51-live-audit.ts` | Paired watchable runs and their replay audits (`--v51`, `--v52` options). |
| Route memory | `routes.ts`, `v52-routes.ts` | Controlled junction tests. `v52-routes.ts` also runs the V5.3 arm with `--v53` and the walled course with `--v53-blocks`. |
| Open world | `open-world.ts`, `free-audit.ts`, `session-evidence.ts` | Unscripted Survival sessions and their audits. |
| Movement and handoff diagnostics | `reach.ts`, `shore.ts`, `shore-evidence.ts`, `handoff.ts` | Physical skill checks that involve no learning. |
| Python V5 | `v5.ts`, `v5-audit.ts` | Frozen V3, V4 and V5 Survival trials. |

## Results

[`results/`](results) holds the published summaries, tables and fingerprints. Raw session logs, worlds and model weights stay in the ignored `.benchmark/` and `.learning/` folders.

| Folder | Study |
| --- | --- |
| `results/2026-12-13` | Original courses, route trips and the paused transfer study. [Index](results/2026-12-13/README.md) |
| `results/2026-12-15` | Attribution study and spectator comparison. |
| `results/offline`, `results/revision` | General-task training and the delivery revision. |
| `results/experiments`, `results/generalist` | Recipe, building and generalist experiments. |
| `results/v5`, `results/v51`, `results/v52`, `results/v53` | The Python model studies. |
