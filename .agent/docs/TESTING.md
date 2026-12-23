<!-- rutter:begin -->
# Testing — Reign of Epochs

## Test Framework

- **Vitest 3.1** in `packages/core/tests/core.test.ts` (10 unit tests covering simulation rules).

## Commands

```bash
pnpm --filter @roe/core test   # Run core unit tests
pnpm test                      # Run tests across workspaces
pnpm build                     # Verify production builds for all 3 packages
pnpm typecheck                 # Verify TypeScript types across all 3 packages
```

## Current Coverage Focus (`packages/core/tests/core.test.ts`)

- Lazy offline resource catch-up capped by storage
- Adjacency bonuses (Woodcutter near forest + sawmill)
- Build, upgrade, research, and recruitment rules
- Dungeon combat & loot carry capacity
- City-vs-city PvP combat & resource plunder
- AI city expansion (`runAITick`)
- 100×100 world dungeon & resource spacing
- Unbuildable 19×19 city wall mask (`isCityWallTile`)
- Townhouse cottage adjacency bonus & Max Units cap
- Queue cancels (100% refund), demolish race, cottage build speed bonus
<!-- rutter:end -->
