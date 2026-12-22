# Daily model-routing review (portable playbook)

This playbook is project-agnostic. The project-local configuration at
`docs/model-routing/config.json` supplies paths, providers, schedule, and
source list. The project's routing document and `.opencode/agents/*.md` supply
the roster, model pins, and fallback matrix.

It is a **proposal-and-apply-when-clear** loop, not a leaderboard chaser.

## Hard guardrails (never violate)

- Zero additional spend: never enter payment details, never start or upgrade a
  subscription, never enable paid balance/usage. Prefer the configured free
  models first, then the configured fallback plan models. Never pin an agent
  primary to a paid per-token model.
- Free-first: keep agent primaries on zero-cost models while a suitable free
  model exists. Free fallbacks are tried while quota permits; the fallback
  provider is for quota exhaustion, unavailability, or unsuitability.
- Price-aware: read `cost.input`, `cost.output`, and cache prices from the
  catalog for every roster/fallback model and candidate. Among fallback-plan
  models prefer the lowest-cost option that meets the role's suitability bar;
  do not move to a costlier model without role-relevant evidence, and record
  price changes even when no pin changes.
- Project isolation: edit only this project and approved temp workspace. Never
  edit global OpenCode config, global environment variables, OS settings, other
  projects, or system tools. Never push, deploy, publish, or force-push; local
  commits only.
- Honesty: never fabricate measurements, catalog facts, or source results.
  Record actual model + variant, date, command/URL, and what was UNRUN or
  unreachable. A green task that did not check behavior is not evidence.
- Read-only agents stay read-only; test-only agents stay test-only. Do not
  loosen permissions.
- No unattended heavy runs (GPU benchmarks, weight downloads, large fan-out).
  At most `maxDailyProbes` tiny read-only probes when free quota permits;
  none when quota is exhausted.

## Procedure

1. **Load project configuration**
   - Read `docs/model-routing/config.json` (project name, routing/log docs,
     agents directory, provider names, maxDailyProbes, sources).
   - Read the routing doc and the log doc it names.
2. **Catalog snapshot (authoritative)**
   - Query the OpenCode catalog for this project's absolute directory (e.g.
     `opencode api get "/api/provider?location[directory]=<encoded>"` and
     `/api/model?location[directory]=<encoded>` using the CLI available on
     this machine).
   - Discover agents from `<agentsDir>/*.md`: parse frontmatter `name`,
     `description`, `mode`, `model`, and permissions. Verify every roster
     primary and fallback model exists, is enabled/active, has the named
     variant, and that free models have `cost.input == 0` and
     `cost.output == 0`.
   - Record catalog prices (`cost.input`, `cost.output`, cache read/write) for
     fallback-plan models and candidates; compare against the routing doc's
     pricing notes when present.
   - Record provider availability. A missing, disabled, no-longer-free model
     or lost variant is automatic-update evidence.
3. **External signals (weak-to-moderate evidence)**
   - Use primary sources from `sources` (model catalog metadata, official
     docs/release notes, provider changelogs). Public leaderboards are weak
     context only: cite URL + date, note benchmark/harness mismatch and
     provenance caveats. If a source is unreachable, record it as unreachable;
     never guess.
4. **Own evidence**
   - Read the routing doc's validation log, the project's experiment/backlog/
     session log if present, and the previous rows of the routing log.
   - Look for quota errors, model-unavailable errors, fallback triggers,
     repeated task failures, or suitability mismatches; cite where recorded.
5. **Optional tiny probes (budgeted)**
   - Only when there is a concrete candidate or doubt and free quota is
     available: run at most `maxDailyProbes` tiny deterministic read-only
     tasks with incumbent/challenger; record actual model+variant and raw
     outcome. Skip probes when free quota is exhausted.
6. **Decide** using the rules below.
7. **Apply / verify / commit**
   - Routing changes: update the routing doc and matching
     `<agentsDir>/*.md` model pins/fallback matrix. Keep free primaries,
     valid variants, and at least one working fallback per role.
   - Append a dated row to the routing log: catalog delta, sources checked,
     own evidence, probes, decision, models used, unreachable/UNRUN items.
   - If any code/tests changed, run the cheapest relevant gate and report the
     exact command and exit code. Config/docs-only changes normally need no
     code gates.
   - Commit locally with problem/mechanism/solution/verification. If nothing
     changed, append the log row and commit it; never leave the tree dirty.
8. **Stop cleanly** on quota/auth/network failure: record the blocker, make no
   speculative model changes, do not retry in a loop.

## Decision rules (avoid daily churn)

- **Must update** (correctness): an incumbent/fallback model is missing,
  disabled, no longer zero-cost, or a referenced variant is gone. Replace it
  with the next suitable model in the same tier (free first, then fallback
  provider) that passes the catalog check; verify and commit.
- **May update** (evidence): at least two independent observations (or one
  clear hard failure) show a role's incumbent is unsuitable, repeatedly
  failing, or meaningfully worse on role-relevant work; or a newly available
  free/fallback model has strong authoritative role-relevant evidence **and**
  a micro-probe confirms basic suitability. Update only the affected role; keep
  the displaced model as a fallback where useful.
- **Price tie-breaker**: if two models both clear the role's suitability bar
  for evidence, prefer the lower catalog cost (input, output, cache); if a
  costlier fallback-plan model is chosen for a quality/latency reason, record
  the reason and price multiple in the log. A price change alone does not churn
  a working incumbent, but a free model becoming paid is still a must-update
  and large fallback-plan price changes must be recorded and reviewed.
- **Do not update**: a leaderboard rank changed, a model is new/hyped without
  role-relevant evidence, or the only evidence is one noisy run. Record the
  candidate and leave the roster stable.
- Keep fallback ordering sensible: suitable free models before fallback-plan
  models; among fallback-plan models prefer the cheapest suitable option; never
  silently switch to an unlisted paid model.

## MarkView specifics

- MarkView has no project `opencode.jsonc` or `.opencode/agents/` at setup
  (2026-12-22): it inherits the shared global profile in `~/.config/opencode`
  (`agents/*.md`, `AGENTS.md`, `MODEL_ROUTING.md`, cmd.exe shell, built-in
  `general`/`explore`/`title` model routes). Those global files are READ-ONLY
  for this review. When a role needs a project-local change, create a project
  overlay under `.opencode/agents/<role>.md` (matching the global role's name,
  description, mode, model, permissions) and record the decision in
  `ROUTING.md` and `LOG.md`. Never edit `~/.config/opencode` or other projects.
- Discover the effective agents with the OpenCode API for this directory
  (`/api/agent?location[directory]=...`, `/api/config?location[directory]=...`,
  `/api/model?location[directory]=...`) and compare with
  `~/.config/opencode/agents/*.md` and `~/.config/opencode/MODEL_ROUTING.md`.
- MarkView's own `AGENTS.md`/`CLAUDE.md` describe focused branches and pull
  requests for feature work. The global guardrails are stricter for autonomous
  runs: local commits only; never push, create/merge PRs, deploy, or publish
  without explicit owner approval. This review edits only `docs/model-routing/`
  and optional project `.opencode/agents/` overlays, and commits locally in
  MarkView.
- Project verification commands (from `CLAUDE.md`): `bun run typecheck`,
  `bun run lint`, `bun --filter @markview/web build`,
  `bun --filter @markview/web test`. Docs-only changes normally need no code
  gates; if any code or tests change, run the relevant command and report the
  exact exit code.
