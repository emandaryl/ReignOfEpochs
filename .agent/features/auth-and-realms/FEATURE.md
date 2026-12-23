# Auth and Realms

## Overview

Handles user registration, salted `scrypt` login, session tokens with 30-day expiry, SQLite persistence (`node:sqlite`), multiplayer vs single-player realm creation, realm authorization (`canAccessWorld`), and realm chat.

## Architecture in One Paragraph

`packages/server/src/auth.ts` provides `scrypt` hashing, timing-safe verification, and token/ID generation. `packages/server/src/db.ts` (`GameDatabase`) manages the normalized SQLite schema (`users`, `sessions`, `worlds`, `cities`, `dungeons`, `marches`, `reports`, `chat`) with `WAL` mode and foreign keys enabled. `packages/server/src/index.ts` exposes auth/realm/chat endpoints protected by an IP rate limiter (`25/min`), `CORS_ORIGINS` allowlist, and `canAccessWorld()`. The client stores the Bearer token in `localStorage` (`roe_auth_token`) via `packages/client/src/api.ts`.

## Package Structure

- `packages/server/src/auth.ts` — `hashPassword`, `verifyPassword`, `createSessionToken`, `createId`
- `packages/server/src/db.ts` — `GameDatabase` SQLite migrations and CRUD helpers
- `packages/server/src/index.ts` — `/api/auth/*`, `/api/worlds/singleplayer`, `/api/worlds/:worldId/state`, `/api/worlds/:worldId/chat`, `/ws/:worldId`
- `packages/client/src/api.ts` — typed REST client (`api`, token storage helpers)
- `packages/client/src/App.tsx` — login/register view, world picker, realm chat widget

## Known Gotchas

- Single-player worlds must always return `403` to any user other than `world.owner_id` (enforced via `canAccessWorld` on both REST routes and `/ws/:worldId`).
- Sessions are deleted on `POST /api/auth/logout` and checked against expiry in `db.getUserByToken()`.
