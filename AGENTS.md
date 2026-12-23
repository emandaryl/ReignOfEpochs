<!-- rutter:begin -->
# AGENTS.md — Reign of Epochs

## Master Context for AI Coding Agents

> Read this file at the start of every session.
> For feature-specific work, also load the relevant feature doc from `.agent/features/` — see the bottom of this file.
> For a known recurring procedure, check `.agent/skills/INDEX.md` first — see "Skills" below.
>
> **Context Budget:** keep the project-specific sections concise (~150–200 lines combined); long-form material belongs in `.agent/docs/` or feature references, linked by explicit path.

---

## What Reign of Epochs Is

Reign of Epochs is an original, cross-platform, commercially safe browser city-builder and real-time strategy game featuring dungeon combat, PvP, scouting, real-time resource progression with offline catch-up, persistent multiplayer realms, and single-player realms against AI lords. Built from scratch with 100% original code and assets (no proprietary third-party code, art, or audio).

---

## Tech Stack

| Layer | Technology |
|---|---|
| Monorepo / Package manager | `pnpm` workspaces (`packages/*`) |
| Shared simulation (`@roe/core`) | TypeScript 5.8 (zero runtime deps), Vitest 3.1 |
| Backend (`@roe/server`) | Fastify 5.2, `@fastify/cors`, `@fastify/websocket`, Zod 3.24, `tsx` |
| Persistence & Auth | Node.js built-in `node:sqlite` (`DatabaseSync`, WAL mode) and `node:crypto` (`scrypt`) |
| Frontend (`@roe/client`) | React 19, Vite 6.2, PixiJS v8 (`pixi.js`) |
| Audio | Web Audio API procedural sound engine (`sound.ts`) |

**Build config:** ESM (`"type": "module"`), TypeScript 5.8 (`tsconfig.base.json`), permissive commercial-safe licenses only (MIT / Apache-2.0 / Node built-ins).

---

## Package Structure

Root directory: `packages/`

```
packages/core/src/           ← @roe/core headless deterministic simulation (types, economy, city, combat, marches, ai)
packages/core/src/data/      ← static definitions (18 buildings, 11 units, 12 monsters, 5 research trees, dungeons)
packages/core/tests/         ← Vitest unit test suite for simulation rules
packages/server/src/         ← @roe/server Fastify REST + WebSocket API, auth, SQLite DB, world engine tick loop
packages/client/src/         ← @roe/client React 19 UI shell, API client, parchment Light/Dark CSS theme
packages/client/src/components/ ← shared UI components (QueueList)
packages/client/src/game/    ← PixiJS v8 canvases (CityCanvas, WorldMapCanvas), painterly helpers, Web Audio engine
packages/client/public/assets/ ← original painted tiles, sprites, medallions, and research icons
```

---

## Architecture Pattern

Strict headless-core separation: `@roe/core` owns all deterministic game math and state transitions with zero UI, DOM, or database dependencies. `@roe/server` wraps `@roe/core` in a Fastify HTTP + WebSocket API backed by `node:sqlite`, using **lazy timestamp-based offline progression** (`applyOfflineProgress`) rather than per-second polling across all players. A lightweight 3-second server interval (`WorldEngine.processScheduledEvents`) resolves due marches, completed build/recruit queues, dungeon respawns, and AI ticks. `@roe/client` renders the 19×19 walled city and 100×100 world map in PixiJS v8, interpolates resources smoothly between server snapshots, and subscribes to `/ws/:worldId` for live updates.

`React UI (App.tsx) → api.ts (fetch + Bearer token) → Fastify routes (index.ts) → WorldEngine / @roe/core → GameDatabase (node:sqlite)`

---

## Data Layer Conventions

- **SQLite (`GameDatabase` in `packages/server/src/db.ts`):** Uses `node:sqlite` `DatabaseSync` at `data/roe.sqlite` (configurable via constructor for `:memory:` tests) with `PRAGMA journal_mode = WAL;` and `PRAGMA foreign_keys = ON;`.
- Domain aggregates (`CityState`, `DungeonInstance`, `MarchOrder`, `BattleReport`, `ChatMessage`) are serialized as `state_json` columns inside normalized tables (`users`, `sessions`, `worlds`, `cities`, `dungeons`, `marches`, `reports`, `chat`).
- Always call `applyOfflineProgress(city, now)` before mutating resources, queues, or launching marches.

---

## Key Shared Utilities

| Class / Module | Role |
|---|---|
| `packages/core/src/economy.ts` | Resource rates, adjacency & processing bonuses, storage cap, `isCityWallTile`, `applyOfflineProgress` |
| `packages/core/src/city.ts` | Build/upgrade/demolish/research/recruit/cancel rules, `createInitialCity`, `calculateCityScore` |
| `packages/core/src/combat.ts` | Deterministic multi-class combat, carry capacity, `DUNGEON_FAVORED_CLASSES`, dungeon/city battle reports |
| `packages/server/src/engine.ts` | `WorldEngine` — realm seeding, march launch/resolution, scouting & Block Scouts, private report broadcast, AI ticks |
| `packages/server/src/db.ts` | `GameDatabase` — schema migration and CRUD for users, sessions, worlds, cities, dungeons, marches, reports, chat |
| `packages/client/src/api.ts` | Typed REST client (`api`) injecting `Authorization: Bearer <token>` from `localStorage` |
| `packages/client/src/game/sound.ts` | Web Audio API procedural SFX & background ambience (`soundEngine`) |

---

## Coding Conventions

- **Original IP & permissive licenses only:** Never copy proprietary EA/Lord of Ultima code, art, or audio. Stick to MIT, Apache-2.0, or Node built-in modules.
- **Check before creating:** Before adding new game math, check `packages/core/src/` first — both server and client import `@roe/core` so rules never drift. Before adding a new API call in React components, add it to `packages/client/src/api.ts`.
- **Server-side authorization:** Every `/api/worlds/:worldId/*` route and `/ws/:worldId` socket must verify `getAuthedUser()` and `canAccessWorld(worldId, user.id)`.
- **Private battle/scout reports & march fog-of-war:** Always route battle and scout reports through `WorldEngine.broadcastBattleReport()` (participants only). Filter `getSnapshot().marches` to own marches plus incoming attacks on the user's cities.
- **Dev port override:** Default server port is `3001` (`PORT`), but `3001` can conflict locally; pass `PORT=3002` to `@roe/server` and `API_PORT=3002` to `@roe/client` when needed.
- **GitHub identity:** Use `emandaryl` (`emandaryl@gmail.com`) and SSH alias `git@github.com-emandaryl:emandaryl/ReignOfEpochs.git`.

### Shared abstractions vs. duplication — the parallel-safety rule

> **Rule: duplicate on the second occurrence, extract on the third.** Don't pull a shared
> helper/base class out of another feature's existing code just because a new feature needs the
> same boilerplate (a status-mapping function, a parsing routine, etc.).

- Two copies of the same small helper (~20–50 lines) is an acceptable, often preferable, cost.
  Extracting a shared class from a single prior example means guessing at the right shape from one
  data point — and it forces a touch (even just a `// TODO` comment) into a file that belongs to a
  different, possibly in-progress feature.
- **Why this matters more here than in most codebases:** features are built by parallel agent
  sessions, one per `.agent/features/<feature>/TASKS.md` (see "To run features in parallel" below).
  Branch isolation already has to absorb the shared-file collisions that doc-currency updates can
  cause on `AGENTS.md`/`.agent/docs/` — a shared *code* abstraction spanning two feature packages
  would pile an avoidable code-level collision on top of that, for no real benefit this early.
- A feature's tasks should only ever create or edit files under its own feature package (plus
  genuinely shared, already-established infrastructure everyone already depends on — those are fine
  to *read*, just don't refactor them mid-feature). If implementing a task would require editing
  another feature's files to extract something reusable, duplicate the boilerplate into the new
  feature instead and defer the extraction.
- Once a third feature needs the same boilerplate, that's the right time to extract — by then there
  are three real call sites to generalize from, and the extraction can be its own scoped task that
  doesn't block any single feature's session.

---

## Domain Concepts (quick reference)

- **World / Realm:** Persistent `100×100` tile world (`multiplayer` shared realm or `singleplayer` private realm with 3 AI lords).
- **CityState:** Player or AI walled `19×19` city grid with resources, research levels, army, optional `blockScouts` toggle, timed `buildQueue` & `recruitQueue`, score, and `lastUpdatedAt` timestamp.
- **DungeonInstance:** `Forest`, `Hill`, or `Mountain` PVE lair with level, garrison, loot, `progress` (`0–100%`), `cleared` flag, and respawn timer.
- **MarchOrder:** Outbound or returning troop movement (`mission: "attack" | "scout"`, `phase: "outbound" | "returning"`).
- **BattleReport:** Participant-private combat or scouting report (`reportType: "battle" | "scout"`, optional `scoutIntel`).

---

## App-Wide Docs

Engineering reference docs for the whole project. Read these when you need deeper context beyond
what AGENTS.md provides. The three `*-CREATION.md` guides are process docs, not project docs — read
the matching one before creating a feature, `TASKS.md` or skill.

```
.agent/docs/
├── OVERVIEW.md          ← what the project is, scope, feature map
├── ARCHITECTURE.md      ← deeper technical flow than the summary above
├── SETUP.md             ← install, env vars, dev ports, build commands
├── TESTING.md           ← Vitest test suite and verification commands
├── SECURITY.md          ← scrypt auth, sessions, CORS, rate limit, world ACLs
├── UI.md                ← parchment Light/Dark theme tokens and canvas conventions
├── API.md               ← REST endpoints and WebSocket protocol
├── FLOWS.md             ← user journeys across login, city, army, research, world, reports
├── FEATURE-CREATION.md  ← how to add a feature or a references/ file
├── TASK-CREATION.md     ← how to write a TASKS.md
└── SKILL-CREATION.md    ← how to add a skill
```

---

## Feature Docs — Feature-Specific Context

When working on a specific feature, load its feature doc before writing code. Feature docs are the
authoritative agent-facing reference — more accurate and up to date than `.agent/docs/`.

> **Path note:** feature docs live at `.agent/features/<slug>/FEATURE.md`. Whether referred to as
> "feature/", "features/", singular or plural, with or without the `.agent/` prefix, or by just the
> feature name — this table is the source of truth for the real path. Resolve here first rather
> than trusting the literal path as typed.

### Resolving a shorthand feature instruction

A request like `"Read AGENTS, {name} and fix {issue}"` must resolve to `.agent/features/<slug>/FEATURE.md`.
**Resolution algorithm:**
1. Match `{name}` against the Feature Docs tree below, tolerating case and `feature`/`features`/`.agent/` prefixes.
2. If ambiguous or no match, **ask which feature** — never guess.
3. Ad hoc bug fix or small change: no task file needed; work from `FEATURE.md`, and if it surfaces a non-obvious constraint, add it to that feature's Known Gotchas before finishing.
4. Load `FEATURE.md` always; `TASKS.md` only if continuing tracked work; the specific `references/<TOPIC>.md` files linked from `FEATURE.md` — not the whole folder.

A feature may also have a `.agent/features/<name>/TASKS.md` — a phased, checkbox-driven task list
for an active multi-step piece of work in that feature area. If one exists and the request is
continuing that work, read it and follow its own instructions header; work through it one task at
a time and don't skip ahead. Not every feature needs one — only add `TASKS.md` when there's real, in-progress multi-step work to
track, and remove or archive it once the work is done and the feature's own "Known
Gotchas"/"Architecture in One Paragraph" sections have been updated to reflect the new state. When
archiving, move it to `.agent/features/<slug>/archive/TASKS-v{N}.md` (e.g. `TASKS-v1.0.md` or
`TASKS-2026-09.md`) so active context remains lean while preserving a permanent audit trail.

```
.agent/features/
├── auth-and-realms/
│   └── FEATURE.md
├── city-economy/
│   └── FEATURE.md
├── military-and-combat/
│   └── FEATURE.md
├── world-and-ai/
│   └── FEATURE.md
└── app-shell/
    └── FEATURE.md
```

### FEATURE.md Format

**Before creating a new `FEATURE.md` or a `references/<TOPIC>.md` file, read `.agent/docs/FEATURE-CREATION.md` and follow its format exactly — do not write one from memory.**

If no feature doc exists for the area you're working on, check `.agent/docs/` for engineering reference docs.

---

## Task Files — Feature-Specific Work Tracking

### TASKS.md Format

**Before creating or restructuring any `TASKS.md`, read `.agent/docs/TASK-CREATION.md` and follow its format exactly — do not write one from memory.**

**Managed content.** Anything between the rutter begin and end marker comments in `AGENTS.md`, the adapters and `.agent/docs/` files is managed: a task-completing agent may update it directly (the doc-currency rule in every `TASKS.md`). Anything outside the markers is a human's own notes — never touch it.

Each feature has its own task file at `.agent/features/<feature-name>/TASKS.md`. New rows are added
to the table below as features are created — see "Creating a Feature / Reference / Task" at
the bottom of this file.

| Feature | Task file |
|---|---|

**To work on a feature:** load `AGENTS.md` + the feature's `FEATURE.md` + its `TASKS.md`.
**To run features in parallel:** give each session its own git branch or worktree — never run two
feature sessions directly against the same uncommitted working tree. Task files are scoped so
sessions shouldn't need to touch the same *code*, but the doc-currency rule in each `TASKS.md` (keeping
`AGENTS.md`/`.agent/docs/` updated as tasks complete) means two sessions genuinely can end up
editing the same shared file. With separate branches, that's safe: it surfaces as a normal git
merge, auto-resolved if the edits don't overlap, a visible conflict for a human to resolve if they
do. Without separate branches, it's not a conflict at all — it's a silent overwrite. Whichever
session writes `AGENTS.md` second wins, and the first session's update just vanishes with no
warning. Keep code isolation too, on top of branch isolation: a feature's tasks should only
create/edit files inside its own package/module. Don't write a task that extracts a shared helper
out of another feature's existing files, even for obviously-duplicated boilerplate — see "Shared
abstractions vs. duplication" above. Branch isolation protects shared docs; package isolation
protects code — a parallel run needs both.

---

## Skills — Tool-Agnostic Reusable Procedures

`.agent/skills/` holds reusable multi-step procedures any tool can follow, in tool-agnostic language. Before starting a task that looks like a known recurring procedure, check `.agent/skills/INDEX.md` — a one-line-per-skill lookup. A row may point at a skill living outside `.agent/skills/` (e.g. `.claude/skills/<name>/SKILL.md`); the index is the single lookup table either way.

**Before creating a skill, read `.agent/docs/SKILL-CREATION.md` and follow its format exactly.**

---

## Delegation & Token Efficiency

Keep the main session's context small and the bill low. Delegate only when the input is large and the answer is small (many files to search, a long log to read); each delegation has a fixed cost (the agent starts cold and re-reads this file), so a small job is cheaper inline. Use a cheap model for the delegated job where the tool allows it.

- **Broad search** ("where is X", "what touches Y", sweeps across many files) → a *search* agent; ask for a short answer with `path:line` references, not file contents.
- **Noisy output** (full test runs, build logs, migrations, any long output) → a *test runner* agent, which runs a documented command and returns only the failures and the fix-relevant lines.
- **Post-task doc updates** → after a change touching several files, a *doc updater* agent applies the mechanical "After Every Task" edits (file lists, commands, endpoints) from a one-paragraph summary of the change. For a one- or two-file change, edit the docs inline. You still write Known Gotchas, Architecture changes and `DECISIONS.md` entries yourself; the agent only flags them.
- **Commits, review and task status** (Claude Code only) → a *committer* commits only when the user asked and never pushes (pass it any attribution trailer the session requires, since it cannot see your instructions); a *code reviewer* reviews the diff read-only, before a PR or when asked, not after every edit; a *task tracker* records `[x]` / `[~]` / `[!]` in `TASKS.md` after the user approves (it refuses `[x]` without the approval quoted). You still decide whether a task is done.
- **Push, PRs and debugging stay with you.** Push or open a PR only when the user asks, from the main session. Root-cause debugging needs the context you hold: use the search agent to locate code and the test runner to reproduce, then reason inline.
- **Do it yourself** when the target file is already known, the edit is small, the output will be short anyway, or the task needs the context you already hold.

| Job | Claude Code (`.claude/agents/`) | Codex (`.codex/agents/`) |
|---|---|---|
| Search | `explorer` | `repo_explorer` |
| Test runner | `test-runner` | `test_runner` |
| Doc updater | `doc-updater` | `doc_updater` |
| Commit / review / task status | `committer`, `code-reviewer`, `task-tracker` | none |

Claude Code agents with Bash run behind a guard hook in `.claude/hooks/`, a safety net and not a sandbox. If it blocks a command, rerun it as one plain command or do that step yourself. Codex agents have no guard, only their instructions; they inherit the session model unless `default_subagent_model` is set under `[agents]` in `config.toml`, and Codex spawns them only when asked, so ask by name. In any other tool, use its own sub-agent feature for the same jobs, or work inline with short outputs.

When delegating, state the exact question and the output you want (length, format). Read targeted line ranges instead of whole files, and do not paste large outputs back into the conversation.

---

## Creating a Feature / Reference / Task / Skill

Read the matching guide before creating anything — never write these from memory:

| To add… | Read first |
|---|---|
| A new feature, or a `references/<TOPIC>.md` file | `.agent/docs/FEATURE-CREATION.md` |
| A `TASKS.md` (only for real multi-step work) | `.agent/docs/TASK-CREATION.md` |
| A skill | `.agent/docs/SKILL-CREATION.md` |

After adding a feature, add it to the tree in "Feature Docs" and, if it has a `TASKS.md`, to the Task Files table. When a feature's work is done, fold permanent gotchas into its `FEATURE.md` "Known Gotchas" and archive the `TASKS.md` as described in "Feature Docs" above.

---

## After Every Task: Keep the Docs Current

When you finish any task, in the same change as the code:

1. Update the matching `.agent/features/<slug>/FEATURE.md`: Package Structure for any file added, moved or removed; Known Gotchas for anything non-obvious you hit; the Architecture paragraph if the shape changed.
2. Update any `.agent/docs/` file the change touches: `API.md` (endpoints, models), `UI.md` (tokens, components), `SETUP.md` (commands, ports, prerequisites), `ARCHITECTURE.md` (data flows), `DECISIONS.md` (a new non-obvious decision, with the why). Only files that exist.
3. Update the project plan (e.g. `docs/PLAN.md`) if one exists and scope, phase order or a decision changed, and the root `README.md` if run steps changed.
4. If a doc line is now wrong, fix the line. Do not leave stale text for later.

Do not re-run Rutter to do this; edit the docs directly and keep changes small.
<!-- rutter:end -->
