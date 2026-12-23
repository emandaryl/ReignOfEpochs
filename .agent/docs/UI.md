<!-- rutter:begin -->
# UI — Reign of Epochs

## Aesthetic & Theme System

- Warm medieval **parchment & bronze** theme with a **Light / Dark skin toggle**, defined via CSS custom properties in `packages/client/src/styles.css`.
- Original painted/procedural assets live under `packages/client/public/assets/` (`login_hero.jpg`, `tile_grass.jpg`, `tile_water.jpg`, `sprite_*.png`, `bldg_*.png`, `research_*.jpg`).
- Never introduce copyrighted EA/Lord of Ultima art or audio assets.

## Layout Patterns

- **City View:** Left `340px` command sidebar (`Build Info` | `Queues` | `Army` + collapsible `Realm Chat`) alongside the interactive PixiJS v8 `CityCanvas` (19×19 walled grid with octagonal walls, cobblestone plaza, and cast shadows).
- **World View:** Full-viewport PixiJS v8 `WorldMapCanvas` (100×100 realm) with layered biomes, southern coastal sea, branching river, interior mountain ranges, floating left quick-jump panels (Active Marches, Cities, Dungeons), bottom-center Target & Strike Force dock (`Launch Raid` / `Attack City` / `Scout`), compass rose, zoom controls, `Home` button, and clickable minimap.
- **Shared Components:** `packages/client/src/components/QueueList.tsx` renders `<BuildQueueCard />` and `<RecruitQueueCard />` with live countdowns and 100%-refund cancel buttons.
- **Audio:** `packages/client/src/game/sound.ts` provides Web Audio API SFX and optional background ambience.
- **Canvas lifecycle:** Every PixiJS `useEffect` stores listener/interval teardown in a cleanup function and destroys the `Application` on unmount.
<!-- rutter:end -->
