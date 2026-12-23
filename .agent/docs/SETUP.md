<!-- rutter:begin -->
# Setup — Reign of Epochs

## Prerequisites

- **Node.js** with built-in `node:sqlite` support (v22+ / verified on v26.12.1)
- **pnpm** (workspace manager)

## Install & Run

```bash
# Install dependencies from repo root
pnpm install

# Build shared core and run unit tests
pnpm --filter @roe/core build
pnpm --filter @roe/core test

# Start API server and Vite client together
pnpm dev
```

Client runs at `http://localhost:5173` and proxies `/api` and `/ws` to the API server.

## Environment Variables

| Variable | Package | Default | Purpose |
|---|---|---|---|
| `PORT` | `@roe/server` | `3001` | HTTP/WebSocket listen port |
| `API_PORT` | `@roe/client` | `3001` | Vite proxy target port for `/api` and `/ws` |
| `CORS_ORIGINS` | `@roe/server` | localhost allowlist | Comma-separated allowed CORS origins |

If port `3001` is already occupied locally, start both with `3002`:
```bash
PORT=3002 pnpm --filter @roe/server dev
API_PORT=3002 pnpm --filter @roe/client dev
```

## Build & Typecheck

```bash
pnpm build       # Builds @roe/core, @roe/server, @roe/client
pnpm typecheck   # Runs tsc --noEmit across all workspaces
pnpm test        # Runs Vitest suite in @roe/core
```
<!-- rutter:end -->
