<!-- rutter:begin -->
# Flows — Reign of Epochs

Primary screens and tabs rendered by `packages/client/src/App.tsx`:

1. **Auth & Realm Select** — Sign in or register (`scrypt` session stored in `localStorage` under `roe_auth_token`). Choose **Realm I (Shared)** or create a private **Single-Player vs AI** realm (`easy`/`normal`/`hard`).
2. **City View (`city`)** — Click any tile on the 19×19 `CityCanvas` to inspect adjacency bonuses, construct/upgrade/demolish buildings, monitor `BuildQueueCard` / `RecruitQueueCard`, or post in collapsible Realm Chat.
3. **Recruit & Army (`army`)** — View current garrison, `Max Units` cap, food upkeep, **Scout Defense (`Block Scouts`)** toggle, training queue, and recruit unlocked units.
4. **Research (`research`)** — Upgrade the 5 research trees (`Wood`, `Stone`, `Iron`, `Food`, `Gold`) once a Research Center is built.
5. **Dungeons & World (`world`)** — Pan/zoom the 100×100 `WorldMapCanvas`, jump to any city/dungeon via left floating lists or the minimap, inspect targets in the bottom dock, and dispatch raids (**Launch Raid** / **Attack City**) or **Scout** missions.
6. **Reports (`reports`)** — Review participant-private battle reports (casualties, ATK/DEF, carry cap, loot, dungeon progress) and scout reports (`SCOUT`, `BLOCKED`, garrison, resources, favored classes).
<!-- rutter:end -->
