# Agent routing — MarkView

MarkView inherits the shared global OpenCode profile at `~/.config/opencode`
(installed 2026-12-22): `AGENTS.md`, `MODEL_ROUTING.md`, `agents/*.md`, the
`orchestrator` default agent, and the cmd.exe shell. MarkView has no project
`opencode.jsonc` or `.opencode/agents/` at setup; project-local overlays, when
needed, belong in `.opencode/agents/<role>.md` and override the global agents
of the same ID. Global files are **read-only** for this project's review.

## Roster (effective 2026-12-22, inherited from `~/.config/opencode`)

| Agent | Mode / scope | Primary model | Variant | Role |
| --- | --- | --- | --- | --- |
| `orchestrator` | primary | `opencode-go/deepseek-v4.1-flash` | `#max` | Plans, delegates, verifies, commits, reports |
| `architect` | subagent (read-only) | `opencode/subq-savant-1.4-free` | `#max` | Structure/invariant audits, design notes |
| `software-engineer` | subagent | `opencode/mimo-v2.6-flash-free` | model default (no variants exposed) | Implementation of scoped plans |
| `reviewer` | subagent (read-only) | `opencode/hy4-flash-free` | `#high` | Adversarial review of diffs/claims/tests |
| `qa-engineer` | subagent (tests/scripts only) | `opencode/nemotron-3.5-lightning-free` | model default (no variants exposed) | Test design, defect reproduction, gates |
| `researcher` | subagent (read-only) | `opencode/nemotron-3.5-super-vl-free` | `#low` | External docs/specs/model research |
| `general` | built-in subagent | `opencode/muse-ember-1.1-free` | `#max` | Multi-step research/tasks |
| `explore` | built-in subagent (read-only) | `opencode/flint-v1.1-free` | none | Broad codebase search |
| `title` | built-in hidden helper | `opencode-go/mimo-v2.6-flash` | none | Session title generation |

There is no `gpu-engineer` in MarkView; that specialist is ZeroTVM-only.

## Free-first fallback matrix

Free fallbacks are tried while quota permits; OpenCode Go models are used when
free quota is exhausted, a free model is unavailable, or it is unsuitable.
Read-only agents stay read-only; `qa-engineer` edits only tests/harnesses.

| Role | Free fallback 1 | Free fallback 2 | Fallback-provider model | Fallback cost (in/out per 1M) |
| --- | --- | --- | --- | --- |
| orchestrator | `opencode/deepseek-v4.1-flash-free#high` | `opencode/muse-ember-1.1-free#max` | alternate `opencode-go/deepseek-v4.1-flash-fast#max` (primary is Go pin) | 0.30 / 1.20 |
| architect | `opencode/muse-ember-1.1-free#max` | `opencode/deepseek-v4.1-flash-free#max` | `opencode-go/deepseek-v4.1-flash#max` (alt `deepseek-v4-pro#max`) | 0.15 / 0.60 (alt 0.66 / 1.98) |
| software-engineer | `opencode/deepseek-v4.1-flash-free#high` | `opencode/muse-ember-1.1-free#high` | `opencode-go/mimo-v2.6-flash` (alt `deepseek-v4.1-flash#high`) | 0.14 / 0.28 |
| reviewer | `opencode/deepseek-v4.1-flash-free#max` | `opencode/muse-ember-1.1-free#max` | `opencode-go/hy4-flash#high` (alt `deepseek-v4.1-flash#max`) | 0.07 / 0.281 |
| qa-engineer | `opencode/flint-v1.1-free` | `opencode/deepseek-v4.1-flash-free#high` | `opencode-go/deepseek-v4.1-flash#high` (alt `mimo-v2.6-flash`) | 0.15 / 0.60 |
| researcher | `opencode/flint-v1.1-free` | — | `opencode-go/deepseek-v4.1-flash#low` (alt `qwen3.8-flash#low`) | 0.15 / 0.60 (alt 0.15 / 0.47) |
| general | `opencode/deepseek-v4.1-flash-free#high` | — | `opencode-go/deepseek-v4.1-flash#high` (alt `mimo-v2.6-flash`) | 0.15 / 0.60 |
| explore | `opencode/nemotron-3.5-lightning-free` | — | `opencode-go/mimo-v2.6-flash` (alt `hy4-flash`) | 0.14 / 0.28 |

Prefer the lowest-cost fallback-plan model that meets the role's suitability
bar; record catalog prices and re-check them in the daily review. Catalog
prices observed 2026-12-22 (USD per 1M in/out): orchestrator pin
`opencode-go/deepseek-v4.1-flash#max` 0.15/0.60 (cache read 0.003); cheaper
1M-context Go candidates `muse-ember-1.1#max` 0.07/0.35, `claude-haiku-5-5#max`
0.10/0.50 (432k ctx), `qwen3.8-flash#xhigh` 0.15/0.47, `glm-5.3-flash#max`
0.15/0.50; premium `deepseek-v4-pro#max` 0.66/1.98, `qwen4-max#xhigh`
1.50/4.50, `glm-5.4#max` 1.40/4.40, `kimi-k3.1-pro#max` 2/10.

## Automation

- OpenCode automation `aut_29c5b1f89001SMyi57HebP6EVG` "MarkView daily model-fit
  review", project MarkView (`C:\Users\azend\OneDrive\Documents\Default Project`),
  target session `ses_d63a50eefffeZ1dujZ9FM2HbFJ`, cron `0 9 * * *` in
  `Asia/Bangkok`, next due 2026-12-23 09:00 +07. Fires only while the OpenCode
  service is running.

## Validation log

| Date | Agent | Model + variant | Validation task | Result |
| --- | --- | --- | --- | --- |
| 2026-12-22 | orchestrator + all inherited roles | see roster above | Live `/api/agent` and `/api/config` check for the MarkView directory during setup (no task run yet) | PASS (config/catalog check only) — orchestrator `opencode-go/deepseek-v4.1-flash#max`, five generic specialists on free primaries, `general`/`explore`/`title` routed, no `gpu-engineer`, `MODEL_ROUTING.md` instruction loaded |
