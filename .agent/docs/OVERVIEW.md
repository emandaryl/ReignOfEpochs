<!-- rutter:begin -->
# Overview — Reign of Epochs

Reign of Epochs is an original, cross-platform, commercially safe browser city-builder and real-time strategy game built with 100% original code and assets (no proprietary third-party code, art, or audio).

## Scope & Core Capabilities

- **City Building & Economy:** 19×19 walled city grid, 18 buildings (Lv.1–10), adjacency & multiplicative processing bonuses, timed build/recruit queues, research trees, and lazy offline resource catch-up.
- **Military, Combat & Scouting:** 11 player units, Max Units cap, deterministic multi-class dungeon & PvP combat (`infantry`, `cavalry`, `magic`, `artillery`), loot carry capacity, dungeon clearing progress (`0–100%`), scouting for dungeons/cities, and **Block Scouts** counter-intelligence.
- **Multiplayer Realms & AI:** Shared persistent realms over WebSockets plus private single-player realms against 3 AI lords (`easy` / `normal` / `hard`).
- **World Map:** 100×100 tile world rendered in PixiJS v8 with layered biomes, winding river + southern coastal sea, interior mountain ranges, organic forest groves, tiered keeps, pennant flags, and interactive minimap.

## Feature Map

| Feature | Summary |
|---|---|
| `auth-and-realms` | `scrypt` authentication, session expiry, SQLite persistence, realm ACLs, single-player creation, realm chat |
| `city-economy` | 19×19 walled grid, building/upgrade/demolish, adjacency bonuses, timed queues, offline catch-up |
| `military-and-combat` | Recruitment, dungeon/PvP combat resolver, carry capacity, scouting & Block Scouts |
| `world-and-ai` | 100×100 world layout, PixiJS world map rendering, dungeon respawns, AI ticks |
| `app-shell` | Shared types, navigation shell, Web Audio procedural sound engine, parchment Light/Dark theme |

## License Safety

Every dependency is free and permissively licensed for commercial use:
- **MIT:** `react`, `react-dom`, `vite`, `pixi.js`, `fastify`, `@fastify/cors`, `@fastify/websocket`, `zod`, `vitest`, `tsx`, `pnpm`
- **Apache-2.0:** `typescript`
- **Node.js built-ins:** `node:sqlite`, `node:crypto` (`scrypt`)
<!-- rutter:end -->
