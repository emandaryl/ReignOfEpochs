<!-- rutter:begin -->
# API — Reign of Epochs

Base server: `packages/server/src/index.ts` (default port `3001`, override with `PORT`). Authenticated endpoints require `Authorization: Bearer <token>`. All `/api/worlds/:worldId/*` routes also enforce `canAccessWorld()`.

## REST Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | No | Health check + `serverTime` |
| `POST` | `/api/auth/register` | Rate-limited | Register user (`username`, `email`, `password`), create session + default realm city |
| `POST` | `/api/auth/login` | Rate-limited | Authenticate user, create 30-day session token |
| `POST` | `/api/auth/logout` | Optional | Delete session token |
| `GET` | `/api/auth/me` | Yes | Return current user and accessible worlds |
| `POST` | `/api/worlds/singleplayer` | Yes | Create private realm (`difficulty`: `easy`/`normal`/`hard`) with 3 AI lords |
| `GET` | `/api/worlds/:worldId/state` | Yes + ACL | Apply offline catch-up and return `{ serverTime, offlineElapsedMs, city, rates, snapshot }` |
| `POST` | `/api/worlds/:worldId/city/build` | Yes + ACL | Queue building construction at `(x, y)` |
| `POST` | `/api/worlds/:worldId/city/upgrade` | Yes + ACL | Queue building upgrade at `(x, y)` |
| `POST` | `/api/worlds/:worldId/city/demolish` | Yes + ACL | Demolish building at `(x, y)` (40% refund) |
| `POST` | `/api/worlds/:worldId/city/research` | Yes + ACL | Upgrade research tree (`Wood`/`Stone`/`Iron`/`Food`/`Gold`) |
| `POST` | `/api/worlds/:worldId/city/recruit` | Yes + ACL | Queue unit recruitment (`unitId`, `quantity`) |
| `POST` | `/api/worlds/:worldId/city/build/cancel` | Yes + ACL | Cancel build queue order (100% refund) |
| `POST` | `/api/worlds/:worldId/city/recruit/cancel` | Yes + ACL | Cancel recruit queue order (100% refund) |
| `POST` | `/api/worlds/:worldId/city/scout-defense` | Yes + ACL | Toggle `blockScouts` (`{ enabled: boolean }`) |
| `POST` | `/api/worlds/:worldId/marches` | Yes + ACL | Launch march (`targetType`, `targetId`, `units`, optional `mission: "attack" \| "scout"`) |
| `POST` | `/api/worlds/:worldId/chat` | Yes + ACL | Post message to realm chat (max 400 chars) |

## WebSocket

- **Path:** `GET /ws/:worldId?token=<sessionToken>`
- **Client → Server:** `{ type: "chat", text: string }`
- **Server → Client events:**
  - `{ type: "world_update" }` — refresh state/snapshot
  - `{ type: "march_created", march }` — new outbound or returning march
  - `{ type: "battle_report", report }` — sent **only** to `ownerId` and `defenderOwnerId`
  - `{ type: "chat", message }` — new realm chat message
<!-- rutter:end -->
