import { describe, expect, it } from "vitest";
import {
  applyOfflineProgress,
  buildOnTile,
  calculateCityRates,
  createInitialCity,
  generateWorldDungeons,
  getTileBonusPercent,
  recruitUnits,
  resolveCityBattle,
  resolveDungeonBattle,
  runAITick,
  upgradeResearch,
  upgradeTile,
} from "../src/index.js";

describe("Reign of Epochs core simulation", () => {
  it("computes lazy offline resource catch-up capped by storage", () => {
    const city = createInitialCity({
      id: "city-1",
      worldId: "w1",
      ownerId: "u1",
      ownerName: "Alice",
      name: "Oakkeep",
      worldX: 2,
      worldY: 2,
      nowMs: 1_000_000,
    });
    const before = { ...city.resources };
    const { elapsedMs, rates } = applyOfflineProgress(city, 1_000_000 + 60_000 * 5);
    expect(elapsedMs).toBe(300_000);
    expect(city.resources.wood).toBeGreaterThan(before.wood);
    expect(city.resources.wood).toBeLessThanOrEqual(rates.storageCap);
    expect(city.resources.research).toBeGreaterThan(before.research);
  });

  it("applies adjacency bonus for woodcutter near forest and sawmill", () => {
    const city = createInitialCity({
      id: "city-bonus",
      worldId: "w1",
      ownerId: "u1",
      ownerName: "Alice",
      name: "Pineford",
      worldX: 3,
      worldY: 3,
    });
    city.tiles[2][2] = { x: 2, y: 2, type: "BUILDING_WOODCUTTER", level: 1 };
    city.tiles[2][3] = { x: 3, y: 2, type: "RESSOURCE_FOREST", level: 0 };
    city.tiles[2][1] = { x: 1, y: 2, type: "RESSOURCE_FOREST", level: 0 };
    city.tiles[1][2] = { x: 2, y: 1, type: "BUILDING_SAWMILL", level: 1 };
    city.tiles[3][2] = { x: 2, y: 3, type: "EMPTY", level: 0 };
    // Clear diagonals around (2,2) so random clusters don't affect exact math
    city.tiles[1][1] = { x: 1, y: 1, type: "EMPTY", level: 0 };
    city.tiles[1][3] = { x: 3, y: 1, type: "EMPTY", level: 0 };
    city.tiles[3][1] = { x: 1, y: 3, type: "EMPTY", level: 0 };
    city.tiles[3][3] = { x: 3, y: 3, type: "EMPTY", level: 0 };

    // Original LoU multiplicative order: (100 + 50 + 40) * 1.30 = 247%
    expect(getTileBonusPercent(city.tiles, city.tiles[2][2])).toBe(247);
  });

  it("builds, upgrades, researches, and recruits cleanly", async () => {
    const city = createInitialCity({
      id: "city-ops",
      worldId: "w1",
      ownerId: "u1",
      ownerName: "Bob",
      name: "Ironvale",
      worldX: 5,
      worldY: 5,
      nowMs: 1000,
    });
    city.resources.wood = 5000;
    city.resources.stone = 5000;
    city.resources.iron = 5000;
    city.resources.gold = 5000;
    city.resources.research = 5000;

    const { isCityWallTile } = await import("../src/index.js");
    // find an empty non-wall tile
    let ex = 0;
    let ey = 0;
    outer: for (let y = 0; y < city.gridSize; y++) {
      for (let x = 0; x < city.gridSize; x++) {
        if (!isCityWallTile(x, y, city.gridSize) && city.tiles[y][x].type === "EMPTY") {
          ex = x;
          ey = y;
          break outer;
        }
      }
    }

    expect(buildOnTile(city, ex, ey, "BUILDING_RESEARCH_CENTER", 1000).ok).toBe(true);
    expect(city.buildQueue?.length).toBe(1);
    applyOfflineProgress(city, 1000 + 10_000);
    expect(city.buildQueue?.length ?? 0).toBe(0);
    expect(upgradeResearch(city, "Wood", 11_000).ok).toBe(true);
    expect(city.research.Wood).toBe(1);
    expect(upgradeTile(city, ex, ey, 11_000).ok).toBe(true);
    applyOfflineProgress(city, 11_000 + 20_000);
    expect(city.tiles[ey][ex].level).toBe(2);

    // find another empty non-wall tile for Barracks
    outer2: for (let y = 0; y < city.gridSize; y++) {
      for (let x = 0; x < city.gridSize; x++) {
        if (!isCityWallTile(x, y, city.gridSize) && city.tiles[y][x].type === "EMPTY") {
          ex = x;
          ey = y;
          break outer2;
        }
      }
    }
    expect(buildOnTile(city, ex, ey, "BUILDING_BARRACK", 31_000).ok).toBe(true);
    applyOfflineProgress(city, 31_000 + 10_000);
    const beforeRangers = city.army.Ranger ?? 0;
    expect(recruitUnits(city, "Ranger", 10, 41_000).ok).toBe(true);
    expect(city.recruitQueue?.length).toBe(1);
    applyOfflineProgress(city, 41_000 + 20_000);
    expect(city.army.Ranger).toBe(beforeRangers + 10);
    expect(calculateCityRates(city).buildingCount).toBeGreaterThan(4);
  });

  it("resolves dungeon combat and grants loot on victory", () => {
    const dungeons = generateWorldDungeons("w1");
    const lv1 = dungeons[0];

    const win = resolveDungeonBattle({
      reportId: "r-win",
      worldId: "w1",
      ownerId: "u1",
      attackerCityName: "Oakkeep",
      attackerArmy: { Knight: 30, Mage: 20, Ranger: 40 },
      dungeon: lv1,
    });
    expect(win.outcome).toBe("victory");
    expect(win.attacker.survivingTotal).toBeGreaterThan(0);
    expect(win.defender.survivingTotal).toBe(0);
    expect((win.loot.gold ?? 0)).toBeGreaterThan(0);

    const lose = resolveDungeonBattle({
      reportId: "r-lose",
      worldId: "w1",
      ownerId: "u1",
      attackerCityName: "Oakkeep",
      attackerArmy: { Ranger: 1 },
      dungeon: dungeons[dungeons.length - 1],
    });
    expect(lose.outcome).toBe("defeat");
    expect(lose.attacker.survivingTotal).toBe(0);
  });

  it("resolves city-vs-city PvP combat with resource plunder", () => {
    const attacker = createInitialCity({ id: "a", worldId: "w1", ownerId: "u1", ownerName: "A", name: "A", worldX: 1, worldY: 1 });
    const defender = createInitialCity({ id: "b", worldId: "w1", ownerId: "u2", ownerName: "B", name: "B", worldX: 2, worldY: 2 });
    const report = resolveCityBattle({
      reportId: "pvp-1",
      worldId: "w1",
      ownerId: "u1",
      defenderOwnerId: "u2",
      attackerCityName: "A",
      attackerArmy: { Knight: 20, Berserker: 30 },
      defenderCityName: "B",
      defenderArmy: { Cityguard: 5 },
      defenderResources: defender.resources,
    });
    expect(report.outcome).toBe("victory");
    expect((report.loot.wood ?? 0)).toBeGreaterThan(0);
  });

  it("drives AI city expansion via runAITick", () => {
    const ai = createInitialCity({
      id: "ai-1",
      worldId: "w1",
      ownerId: "bot-1",
      ownerName: "Baron Vex",
      name: "Vexhold",
      worldX: 15,
      worldY: 15,
      isAI: true,
      aiDifficulty: "normal",
    });
    ai.resources = { wood: 3000, stone: 3000, iron: 3000, food: 3000, gold: 2000, research: 500 };
    const dungeons = generateWorldDungeons("w1");
    const d1 = runAITick(ai, dungeons);
    expect(d1.action).toBe("build");
  });

  it("distributes 100x100 world dungeons and resource nodes with strict spacing", async () => {
    const { generateWorldResources, findCitySpawnPoint, WORLD_SIZE } = await import("../src/index.js");
    const cities = [
      { x: 50, y: 50 },
      findCitySpawnPoint([{ x: 50, y: 50 }], "ai-a"),
    ];
    expect(Math.hypot(cities[0].x - cities[1].x, cities[0].y - cities[1].y)).toBeGreaterThanOrEqual(14);

    const dungeons = generateWorldDungeons("w-big", cities);
    expect(dungeons.length).toBeGreaterThanOrEqual(18);
    for (const d of dungeons) {
      expect(d.worldX).toBeGreaterThanOrEqual(0);
      expect(d.worldX).toBeLessThan(WORLD_SIZE);
      for (const c of cities) {
        expect(Math.hypot(d.worldX - c.x, d.worldY - c.y)).toBeGreaterThanOrEqual(6);
      }
    }

    const res = generateWorldResources("w-big", [
      ...cities,
      ...dungeons.map((d) => ({ x: d.worldX, y: d.worldY })),
    ]);
    expect(res.length).toBeGreaterThan(80);
    for (const r of res) {
      for (const c of cities) {
        expect(Math.hypot(r.worldX - c.x, r.worldY - c.y)).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("enforces unbuildable 19x19 district wall mask tiles", async () => {
    const { isCityWallTile } = await import("../src/index.js");
    const city = createInitialCity({
      id: "city-walls",
      worldId: "w1",
      ownerId: "u1",
      ownerName: "Alice",
      name: "Wallkeep",
      worldX: 50,
      worldY: 50,
    });
    expect(isCityWallTile(0, 0)).toBe(true);
    expect(isCityWallTile(9, 0)).toBe(true); // radial divider wall
    expect(isCityWallTile(6, 4)).toBe(true); // inner octagonal wall
    expect(isCityWallTile(9, 9)).toBe(false); // Town Hall center

    const res = buildOnTile(city, 0, 0, "BUILDING_WOODCUTTER");
    expect(res.ok).toBe(false);
  });

  it("applies Townhouse cottage adjacency bonus and enforces Max Units cap", async () => {
    const { getTileBonusBreakdown, getCityUnitCap } = await import("../src/index.js");
    const city = createInitialCity({
      id: "city-cap",
      worldId: "w1",
      ownerId: "u1",
      ownerName: "Alice",
      name: "Capkeep",
      worldX: 50,
      worldY: 50,
      nowMs: 1000,
    });
    city.tiles[7][7] = { x: 7, y: 7, type: "BUILDING_WOODCUTTER", level: 1 };
    city.tiles[7][6] = { x: 6, y: 7, type: "BUILDING_TOWNHOUSE", level: 1 };
    // Clear all other 8-way neighbors around (7,7) for deterministic test
    for (const [nx, ny] of [[7,6],[8,6],[8,7],[8,8],[7,8],[6,8],[6,6]]) {
      city.tiles[ny][nx] = { x: nx, y: ny, type: "EMPTY", level: 0 };
    }

    const bd = getTileBonusBreakdown(city.tiles, city.tiles[7][7]);
    expect(bd.cottageCount).toBe(1);
    expect(bd.cottageBonus).toBe(10);
    expect(bd.totalBonus).toBe(110);

    // Base 30 + Town Hall Lv.1 (10) = 40 space; starter army uses 18 space
    expect(getCityUnitCap(city)).toBe(40);
    city.tiles[8][8] = { x: 8, y: 8, type: "BUILDING_BARRACK", level: 1 };
    expect(getCityUnitCap(city)).toBe(65);
    city.resources.wood = 50000;
    expect(recruitUnits(city, "Ranger", 100, 1000).ok).toBe(false);
  });

  it("handles queue cancels with 100% refund, demolish race, cottage build speed, and dungeon carry cap", async () => {
    const {
      cancelBuildOrder,
      cancelRecruitOrder,
      demolishTile,
      getCityBuildSpeedPercent,
      getArmyCarryCapacity,
      spawnFieldsAroundFarm,
    } = await import("../src/index.js");
    const city = createInitialCity({
      id: "city-q",
      worldId: "w1",
      ownerId: "u1",
      ownerName: "Alice",
      name: "Queuekeep",
      worldX: 50,
      worldY: 50,
      nowMs: 1000,
    });
    city.resources = { wood: 5000, stone: 5000, iron: 5000, food: 5000, gold: 5000, research: 5000 };

    // Cottage build speed bonus (starter Townhouse Lv.1 = 108%)
    expect(getCityBuildSpeedPercent(city)).toBeGreaterThanOrEqual(108);

    // Cancel build refunds 100%
    const woodBefore = city.resources.wood;
    expect(buildOnTile(city, 7, 7, "BUILDING_WOODCUTTER", 1000).ok).toBe(true);
    const buildId = city.buildQueue![0].id;
    expect(cancelBuildOrder(city, buildId, 1100).ok).toBe(true);
    expect(city.resources.wood).toBe(woodBefore);

    // Demolishing a tile with a queued upgrade removes the upgrade order (no resurrection!)
    city.tiles[7][7] = { x: 7, y: 7, type: "BUILDING_WOODCUTTER", level: 1 };
    expect(upgradeTile(city, 7, 7, 1200).ok).toBe(true);
    expect(demolishTile(city, 7, 7, 1300).ok).toBe(true);
    expect(city.buildQueue?.length ?? 0).toBe(0);
    applyOfflineProgress(city, 60_000);
    expect(city.tiles[7][7].type).toBe("EMPTY");

    // Cancel recruit refunds 100%
    city.tiles[8][8] = { x: 8, y: 8, type: "BUILDING_BARRACK", level: 1 };
    applyOfflineProgress(city, 61_000);
    const woodRecBefore = city.resources.wood;
    expect(recruitUnits(city, "Ranger", 5, 61_000).ok).toBe(true);
    const recId = city.recruitQueue![0].id;
    expect(cancelRecruitOrder(city, recId, 61_000).ok).toBe(true);
    expect(city.resources.wood).toBe(woodRecBefore);

    // Farm sprouts fields without overwriting wall tiles
    city.tiles[3][6] = { x: 6, y: 3, type: "BUILDING_FARM", level: 1 };
    city.tiles[3][5] = { x: 5, y: 3, type: "EMPTY", level: 0 };
    spawnFieldsAroundFarm(city, 6, 3);
    expect(city.tiles[4][6].type).not.toBe("RESSOURCE_FIELDS"); // (6,4) is inner octagonal wall!

    // Carry capacity & dungeon progress
    expect(getArmyCarryCapacity({ Ranger: 10 })).toBe(600);
    const dungeon = generateWorldDungeons("w-cap")[0];
    const r = resolveDungeonBattle({
      reportId: "r-cap",
      worldId: "w-cap",
      ownerId: "u1",
      attackerCityName: "Queuekeep",
      attackerArmy: { Knight: 5, Ranger: 10 },
      dungeon,
    });
    expect(r.carryCapacity).toBeGreaterThanOrEqual(0);
    expect(r.dungeonProgress).toBeDefined();
  });

  it("seeds starter scouts, exports favored classes, and keeps world spawns north of the coastal sea", async () => {
    const {
      DUNGEON_FAVORED_CLASSES,
      MAX_LAND_Y,
      findCitySpawnPoint,
      generateWorldResources,
    } = await import("../src/index.js");

    const city = createInitialCity({
      id: "city-scout",
      worldId: "w-coast",
      ownerId: "u1",
      ownerName: "Alice",
      name: "Watchkeep",
      worldX: 50,
      worldY: 50,
      nowMs: 1000,
    });
    expect(city.army.Scout).toBe(2);
    expect(DUNGEON_FAVORED_CLASSES.Forest).toContain("infantry");
    expect(DUNGEON_FAVORED_CLASSES.Hill).toContain("cavalry");
    expect(DUNGEON_FAVORED_CLASSES.Mountain).toContain("magic");

    const existing: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 12; i++) {
      const pt = findCitySpawnPoint(existing, `coast-city-${i}`, 12);
      expect(pt.y).toBeLessThanOrEqual(MAX_LAND_Y);
      existing.push(pt);
    }
    const dungeons = generateWorldDungeons("w-coast", existing);
    for (const d of dungeons) {
      expect(d.worldY).toBeLessThanOrEqual(MAX_LAND_Y);
    }
    const nodes = generateWorldResources("w-coast", [...existing, ...dungeons.map((d) => ({ x: d.worldX, y: d.worldY }))]);
    for (const n of nodes) {
      expect(n.worldY).toBeLessThanOrEqual(MAX_LAND_Y);
    }
  });
});
