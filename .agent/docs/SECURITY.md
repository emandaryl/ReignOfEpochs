<!-- rutter:begin -->
# Security — Reign of Epochs

## Authentication & Passwords

- Implemented in `packages/server/src/auth.ts` using Node.js built-in `node:crypto`.
- Passwords hashed with **salted `scrypt`** (`randomBytes(16)` salt, `scryptSync` 64-byte key) and verified via `timingSafeEqual`.
- Session tokens are 32 random bytes (hex), stored in SQLite `sessions` table, and expire after 30 days. `POST /api/auth/logout` deletes the session row.

## Rate Limiting & CORS

- In-memory auth rate limiter in `packages/server/src/index.ts` (`checkAuthRateLimit`): max **25 attempts/min per IP** on `/api/auth/register` and `/api/auth/login` (returns `429`).
- `@fastify/cors` enforces an allowlist configured by `CORS_ORIGINS` (defaults to `localhost:5173`, `127.0.0.1:5173`, `localhost:3002`, `127.0.0.1:3002`).

## Authorization & Fog-of-War

- Every `/api/worlds/:worldId/*` route and `/ws/:worldId` WebSocket connection calls `getAuthedUser()` and `canAccessWorld(worldId, user.id)`. Single-player realms return `403` to any user other than `world.owner_id`.
- Battle and scout reports are broadcast exclusively to `ownerId` and `defenderOwnerId` via `WorldEngine.broadcastBattleReport()`.
- Active marches in `getSnapshot()` are filtered to own marches plus inbound attacks on the user's cities.
- **Block Scouts:** Cities can enable `blockScouts` to intercept enemy scouts 1-for-1 (plus 1 per 3 Cityguards) and prevent intel leakage.

## Input Validation & Database

- All mutating endpoints validate payloads with **Zod**.
- SQLite runs with `PRAGMA foreign_keys = ON;` and parameterized queries (`DatabaseSync.prepare`).
<!-- rutter:end -->
