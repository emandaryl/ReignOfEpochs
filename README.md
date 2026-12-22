# Crown of Ultima (LordOfUltima-Redo)

Modern, cross-platform, commercially safe browser redo of the classic *Lord of Ultima* city-builder and strategy game. Built with **100% original procedural art** (no EA-copyrighted assets or audio from the legacy repo).

## Goals Implemented
- **Dungeon Combat & PvP** — Deterministic multi-class battle resolver (`infantry`, `cavalry`, `magic`, `artillery`) with battle reports, troop losses, and resource plunder.
- **Multiplayer Realms** — Shared persistent worlds with live **WebSocket** sync (marches, battle notifications, world updates, realm chat).
- **Real-Time Resources & Offline Progression** — Timestamp-based lazy calculation computes exact accrued production whenever you load or act, capped by storage and accounting for troop food upkeep (no heavy per-second polling cron).
- **Server-Side Saves & Auth** — Persistent SQLite database (`node:sqlite`, easy to swap to PostgreSQL for large deployments) with salted `scrypt` password hashing and session tokens.
- **Single-Player vs AI Opponents** — Create a solo realm (`easy` / `normal` / `hard`) where 3 AI lords expand cities, upgrade buildings, research tech, recruit armies, and raid dungeons using the exact same rules as players.

## Project Structure
- `packages/core` — Headless deterministic simulation core (buildings, units, research, dungeons, economy, combat, marches, AI). Zero UI or server dependencies.
- `packages/server` — Fastify API + WebSocket server + `node:sqlite` persistence + lightweight scheduled event queue.
- `packages/client` — React 19 + Vite + PixiJS v8 interactive 19×19 city builder with original procedural tiles, live resource interpolation, army recruitment, research, world/dungeons view, battle reports, and chat.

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
pnpm --filter @lou/core build
pnpm --filter @lou/core test

# Start server (port 3001) and client (port 5173) together
pnpm dev
```
Then open `http://localhost:5173` in your browser.
