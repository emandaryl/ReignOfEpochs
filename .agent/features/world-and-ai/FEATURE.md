# World and AI

## Overview

Owns the 100×100 tile world layout, procedural resource clusters, dungeon respawns, AI opponent behavior (`easy` / `normal` / `hard`), the server's 3-second tick scheduler, and the interactive PixiJS v8 World Map.

## Architecture in One Paragraph

`WorldEngine` (`packages/server/src/engine.ts`) seeds realms with strict spacing (`City↔City ≥ 14`, `City↔Dungeon ≥ 6`, `Dungeon↔Dungeon ≥ 7`), caches procedural `resourceNodes` per `worldId`, respawns cleared dungeons after 90 seconds, and invokes `runAITick` (`packages/core/src/ai.ts`) every 12 seconds so AI lords expand, upgrade, recruit, and raid using the same rules as players. On the client, `WorldMapCanvas.tsx` renders layered biome washes, a winding river with branching tributary and southern coastal sea with white foam, interior snow-capped mountain ranges, organic forest groves, tiered keeps with waving pennant flags, hover/selected labels, sky-blue scout trails, and a clickable minimap.

## Package Structure

- `packages/core/src/ai.ts` — `runAITick` AI lord decision loop
- `packages/server/src/engine.ts` — realm seeding, `resourceCache`, `processScheduledEvents`, `getSnapshot` march fog-of-war
- `packages/client/src/game/WorldMapCanvas.tsx` — interactive 100×100 PixiJS v8 world map and minimap

## Known Gotchas

- `WorldMapCanvas.tsx` keeps static terrain (grass, biome washes, river, coastal sea, mountain ranges) in a one-time layer and only rebuilds dynamic sprites (resources, marches, dungeons, keeps, labels) on state/camera/hover changes.
- Always clean up PixiJS listeners and the march animation `setInterval` via `cleanupListeners` inside the `useEffect` return function.
- Never copy third-party world map imagery; terrain uses repeating original `tile_grass.jpg`, masked `tile_water.jpg`, and transparent PNG sprites.
