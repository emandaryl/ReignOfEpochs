<!-- rutter:begin -->
# Architecture — Reign of Epochs

## High-Level Layers

```
packages/client (React 19 + Vite + PixiJS v8)
   ├── HTTP (REST + Bearer token via api.ts) ──┐
   └── WebSocket (/ws/:worldId?token=...) ─────┤
                                               ▼
packages/server (Fastify 5 + @fastify/websocket + WorldEngine)
   ├── Validates input (Zod) & realm access (canAccessWorld)
   ├── Calls deterministic simulation rules in @roe/core
   └── Persists state_json aggregates to node:sqlite (data/roe.sqlite)
                                               │
                                               ▼
packages/core (Pure TypeScript, zero runtime dependencies)
   └── Economy, City, Combat, Marches, AI, static data definitions
```

## Key Design Decisions

1. **Headless simulation core (`@roe/core`):** Both server and client import the same rules, constants, and types so resource rates, costs, and validation never drift.
2. **Lazy timestamp offline progression:** Instead of polling and mutating every player's resources every second, `applyOfflineProgress(city, now)` computes exact accrued resources and completes finished build/recruit queue items on demand.
3. **Lightweight 3-second server scheduler (`WorldEngine.processScheduledEvents`):** Only handles time-bound world events: arriving/returning marches, completed queues for live WebSocket refresh, dungeon respawns, and AI turns (every 12 seconds).
4. **Participant-private reports & march fog-of-war:** Battle and scout reports are emitted exclusively to `ownerId` and `defenderOwnerId` via `broadcastBattleReport()`. `getSnapshot()` returns only the player's own marches plus inbound attacks targeting their cities.
5. **Cached world resources:** Procedural `resourceNodes` for each `worldId` are generated deterministically and cached in `WorldEngine.resourceCache`.

## Real-Time Sync Flow

- Client loads initial snapshot via `GET /api/worlds/:worldId/state`.
- Client connects to `/ws/:worldId?token=<token>` for live `world_update`, `march_created`, `battle_report`, and `chat` events.
- Between snapshots, the client smoothly interpolates displayed resources using `rates.perMinute`.
<!-- rutter:end -->
