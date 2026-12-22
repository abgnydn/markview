# Model-routing decision log

Daily rows are appended by the project's "MarkView daily model-fit review"
automation (playbook: `docs/model-routing/OPTIMIZER.md`). Each row records what
was checked, what was found, and what changed (or why nothing changed). Only
real observed facts; unreachable sources and UNRUN work are named.

| Date (local/UTC) | Catalog delta | External / own evidence | Probe / verification | Decision | Models used |
| --- | --- | --- | --- | --- | --- |
| 2026-12-22 (setup) | Live API for the MarkView directory: orchestrator `opencode-go/deepseek-v4.1-flash#max`; generic specialists `architect`/`software-engineer`/`reviewer`/`qa-engineer`/`researcher` on free primaries; built-ins `general` `opencode/muse-ember-1.1-free#max`, `explore` `opencode/flint-v1.1-free`, `title` `opencode-go/mimo-v2.6-flash`; no `gpu-engineer` | Inherited shared global profile (`~/.config/opencode/AGENTS.md`, `MODEL_ROUTING.md`; ZeroTVM ADR-0019) | Setup only; daily automation `aut_29c5b1f89001SMyi57HebP6EVG` active (cron `0 9 * * *` Asia/Bangkok, next due 2026-12-23 09:00 +07); daily job not yet run | Scaffolded `docs/model-routing/` kit for MarkView and created project automation; no model pin changes | Setup session `ses_d63a50eefffeZ1dujZ9FM2HbFJ`: `opencode-go/deepseek-v4.1-flash#max` |
