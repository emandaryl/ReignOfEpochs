# Military and Combat

## Overview

Covers the 11 player units, 12 dungeon monsters, `Max Units` cap (`30 + TownHall*10 + Military*25`), march timing (outbound + returning), deterministic multi-class combat, dungeon terrain type-matching (`0.75×` mismatched), loot carry capacity, dungeon progress (`0–100%`), scouting, and **Block Scouts** counter-intelligence.

## Architecture in One Paragraph

`packages/core/src/combat.ts` resolves dungeon and PvP battles deterministically across `infantry`, `cavalry`, `magic`, and `artillery`, applying `DUNGEON_FAVORED_CLASSES` and carry-capacity capping. `packages/core/src/marches.ts` calculates march travel times. `packages/server/src/engine.ts` (`WorldEngine.launchMarch` and `resolveMarch`) handles outbound/returning troop movements, scouting missions (`mission: "scout"`), **Block Scouts** interception (1-for-1 defending Scouts + 1 per 3 Cityguards when enabled), and private `broadcastBattleReport()` delivery.

## Package Structure

- `packages/core/src/combat.ts` — `resolveDungeonBattle`, `resolveCityBattle`, `DUNGEON_FAVORED_CLASSES`, `getArmyCarryCapacity`
- `packages/core/src/marches.ts` — `calculateMarchDurationMs`
- `packages/core/src/data/units.ts` — 11 player units and 12 dungeon monster definitions
- `packages/core/src/data/dungeons.ts` — dungeon generation and garrison builders
- `packages/server/src/engine.ts` — march validation, resolution, scouting, Block Scouts, private report broadcast
- `packages/server/src/index.ts` — `/api/worlds/:worldId/marches`, `/api/worlds/:worldId/city/recruit*`, `/api/worlds/:worldId/city/scout-defense`

## Known Gotchas

- `Cityguard` units never march on offense — they stay to defend walls (and contribute `floor(count / 3)` interception power when `blockScouts` is enabled).
- Scout missions only allow `Scout` units. Existing saved cities created before the starter-army update won't automatically have the 2 starter Scouts until recruited at the Stables.
- Defeated attack marches do not spawn a returning march when `0` troops survive.
- Battle and scout reports are **participant-private** (`ownerId` / `defenderOwnerId` only).
