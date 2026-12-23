# City Economy

## Overview

Owns the 19×19 walled city grid, 18 building types (Lv.1–10), 8-way adjacency and multiplicative processing bonuses, Cottage build-speed & gatherer bonuses, 5 research trees (Lv.1–8), timed build/recruit queues with 100%-refund cancels, and lazy offline resource progression.

## Architecture in One Paragraph

All city simulation rules live in `@roe/core`: `economy.ts` calculates rates, storage caps, `isCityWallTile`, and `applyOfflineProgress(city, now)`; `city.ts` executes build/upgrade/demolish/research/recruit/cancel mutations and `calculateCityScore`. `packages/client/src/game/CityCanvas.tsx` renders the 19×19 octagonal walled city in PixiJS v8 with cobblestone plaza, outer forest framing, diagonal cast shadows, and building sprites. `packages/client/src/components/QueueList.tsx` displays live countdown cards with cancel buttons.

## Package Structure

- `packages/core/src/economy.ts` — rate calculations, adjacency/processing bonuses, `isCityWallTile`, `applyOfflineProgress`
- `packages/core/src/city.ts` — `createInitialCity`, `buildOnTile`, `upgradeTile`, `demolishTile`, `upgradeResearch`, `recruitUnits`, `cancelBuildOrder`, `cancelRecruitOrder`, `calculateCityScore`
- `packages/core/src/data/buildings.ts` — definitions for all 18 buildings (`Lv.1–10`, including `Arcane Spire`)
- `packages/core/src/data/research.ts` — 5 research trees (`Wood`, `Stone`, `Iron`, `Food`, `Gold`)
- `packages/client/src/game/CityCanvas.tsx` — interactive PixiJS v8 19×19 city renderer
- `packages/client/src/game/painterly.ts` — procedural painterly canvas helpers
- `packages/client/src/components/QueueList.tsx` — `<BuildQueueCard />` and `<RecruitQueueCard />`

## Known Gotchas

- Always call `applyOfflineProgress(city, now)` before reading or mutating resources, queues, or launching marches.
- Wall mask tiles (`isCityWallTile`) are unbuildable and must remain protected from placement.
- `Arcane Spire` is our original name for the magic military building (never revert to proprietary names).
- Demolishing returns 40% of cost; canceling an active queue order returns 100%.
