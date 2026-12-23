# App Shell

## Overview

Provides the shared TypeScript contracts (`@roe/core`), React 19 entry point and tabbed navigation shell, Web Audio procedural SFX/music engine, and the warm parchment & bronze Light/Dark CSS theme system.

## Architecture in One Paragraph

`packages/core/src/types.ts` and `packages/core/src/index.ts` export the canonical domain types and simulation functions consumed by both server and client. `packages/client/src/main.tsx` mounts `App.tsx`, which coordinates active tab state (`city`, `army`, `research`, `world`, `reports`), WebSocket sync, smooth per-second resource interpolation, toast notifications, Light/Dark skin toggle, and level badge visibility toggle. `packages/client/src/game/sound.ts` synthesizes SFX and optional background ambience using the Web Audio API with zero external audio files.

## Package Structure

- `packages/core/src/types.ts` — canonical domain interfaces (`CityState`, `MarchOrder`, `BattleReport`, `ScoutIntel`, `WorldSnapshot`, etc.)
- `packages/core/src/index.ts` — package barrel export
- `packages/client/src/main.tsx` — React 19 root mount
- `packages/client/src/App.tsx` — topbar, nav tabs, sidebar, City/Army/Research/World/Reports views, WebSocket listener
- `packages/client/src/styles.css` — Light/Dark parchment CSS variables and responsive layout rules
- `packages/client/src/game/sound.ts` — Web Audio API procedural sound engine (`soundEngine`)

## Known Gotchas

- Always rebuild `@roe/core` (`pnpm --filter @roe/core build`) after changing `packages/core/src/types.ts` so `@roe/server` and `@roe/client` pick up updated `.d.ts` declarations.
- `App.tsx` holds shared layout across tabs; keep feature-specific simulation math inside `@roe/core` rather than duplicating formulas in React components.
