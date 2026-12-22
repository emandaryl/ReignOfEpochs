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

    // 100 base + 50 first forest + 40 second forest + 30 sawmill lv1 = 220%
    expect(getTileBonusPercent(city.tiles, city.tiles[2][2])).toBe(220);
  });

  it("builds, upgrades, researches, and recruits cleanly", () => {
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

    // find an empty tile
    let ex = 0;
    let ey = 0;
    outer: for (let y = 0; y < city.gridSize; y++) {
      for (let x = 0; x < city.gridSize; x++) {
        if (city.tiles[y][x].type === "EMPTY") {
          ex = x;
          ey = y;
          break outer;
        }
      }
    }

    expect(buildOnTile(city, ex, ey, "BUILDING_RESEARCH_CENTER", 1000).ok).toBe(true);
    expect(upgradeResearch(city, "Wood", 1000).ok).toBe(true);
    expect(city.research.Wood).toBe(1);
    expect(upgradeTile(city, ex, ey, 1000).ok).toBe(true);
    expect(city.tiles[ey][ex].level).toBe(2);

    // find another empty tile for Barracks
    outer2: for (let y = 0; y < city.gridSize; y++) {
      for (let x = 0; x < city.gridSize; x++) {
        if (city.tiles[y][x].type === "EMPTY") {
          ex = x;
          ey = y;
          break outer2;
        }
      }
    }
    expect(buildOnTile(city, ex, ey, "BUILDING_BARRACK", 1000).ok).toBe(true);
    const beforeRangers = city.army.Ranger ?? 0;
    expect(recruitUnits(city, "Ranger", 10, 1000).ok).toBe(true);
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
});
