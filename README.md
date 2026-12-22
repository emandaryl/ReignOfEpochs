# Reign of Epochs

Original, cross-platform, commercially safe browser city-builder and real-time strategy game. Built from scratch with **100% original code and procedural art** (no proprietary third-party code, art, or audio).

## Features
- **Dungeon Combat & PvP** — Deterministic multi-class battle resolver (`infantry`, `cavalry`, `magic`, `artillery`) with battle reports, troop losses, and resource plunder.
- **Multiplayer Realms** — Shared persistent worlds with live **WebSocket** sync (marches, battle notifications, world updates, realm chat).
- **Real-Time Resources & Offline Progression** — Timestamp-based lazy calculation computes exact accrued production whenever you load or act, capped by storage and accounting for troop food upkeep (no heavy per-second polling cron).
- **Server-Side Saves & Auth** — Persistent SQLite database (`node:sqlite`, easy to swap to PostgreSQL for large deployments) with salted `scrypt` password hashing and session tokens.
- **Single-Player vs AI Opponents** — Create a solo realm (`easy` / `normal` / `hard`) where 3 AI lords expand cities, upgrade buildings, research tech, recruit armies, and raid dungeons using the exact same rules as players.

## Project Structure
- `packages/core` (`@roe/core`) — Headless deterministic simulation core (buildings, units, research, dungeons, economy, combat, marches, AI). Zero UI or server dependencies.
- `packages/server` (`@roe/server`) — Fastify API + WebSocket server + `node:sqlite` persistence + lightweight scheduled event queue.
- `packages/client` (`@roe/client`) — React 19 + Vite + PixiJS v8 interactive 19×19 city builder & world map with original procedural tiles, live resource interpolation, recruitment, research, battle reports, and chat.

## License Safety (Commercial-Free Permissive Stack)
Every dependency is free, widely used, and permissively licensed for commercial use:
- **MIT:** `react`, `react-dom`, `vite`, `pixi.js`, `fastify`, `@fastify/cors`, `@fastify/websocket`, `zod`, `vitest`, `tsx`, `pnpm`
- **Apache-2.0:** `typescript`
- **Built-in Node.js:** `node:sqlite`, `node:crypto` (`scrypt`)

## Quick Start
```bash
# Install dependencies (from repo root)
pnpm install

# Build shared core and run unit tests
pnpm --filter @roe/core build
pnpm --filter @roe/core test

# Start server and client together
pnpm dev
```
Then open `http://localhost:5173` in your browser.
