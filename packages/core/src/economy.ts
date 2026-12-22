import { BUILDING_DEFINITIONS, NATURAL_RESOURCE_BONUSES } from "./data/buildings.js";
import { RESEARCH_DEFINITIONS } from "./data/research.js";
import { UNIT_DEFINITIONS } from "./data/units.js";
import type {
  BuildingType,
  CityState,
  ElementCost,
  NaturalResourceType,
  ResourceBag,
  TileState,
  UnitId,
} from "./types.js";

const DIRS_8 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function isNaturalResource(type: string): type is NaturalResourceType {
  return type.startsWith("RESSOURCE_");
}

export function isBuildingType(type: string): type is BuildingType {
  return type.startsWith("BUILDING_");
}

/** Original Lord of Ultima 8-way adjacency (diagonals count as touching!). */
export function getNeighbors(tiles: TileState[][], x: number, y: number): TileState[] {
  const size = tiles.length;
  const out: TileState[] = [];
  for (const [dx, dy] of DIRS_8) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
      out.push(tiles[ny][nx]);
    }
  }
  return out;
}

export interface TileBonusBreakdown {
  totalBonus: number;
  naturalCount: number;
  naturalBonus: number;
  bonusBuildingName?: string;
  bonusBuildingBonus: number;
  cottageCount: number;
  cottageBonus: number;
}

/**
 * Legacy adjacency bonus breakdown:
 * totalBonus = 100 + naturalNodeBonus + bonusBuildingPercent + cottageBonus
 */
export function getTileBonusBreakdown(tiles: TileState[][], tile: TileState): TileBonusBreakdown {
  if (!isBuildingType(tile.type)) {
    return { totalBonus: 100, naturalCount: 0, naturalBonus: 0, bonusBuildingBonus: 0, cottageCount: 0, cottageBonus: 0 };
  }
  const def = BUILDING_DEFINITIONS[tile.type];
  let naturalCount = 0;
  let naturalBonus = 0;
  let bonusBuildingBonus = 0;
  let bonusBuildingName: string | undefined;
  let cottageCount = 0;
  let cottageBonus = 0;
  const neighbors = getNeighbors(tiles, tile.x, tile.y);

  if (def.bonusResource && def.bonusResource.length > 0) {
    let first = 0;
    let extra = 0;
    for (const n of neighbors) {
      if (isNaturalResource(n.type) && def.bonusResource.includes(n.type)) {
        const b = NATURAL_RESOURCE_BONUSES[n.type];
        if (naturalCount === 0) {
          first = b.first;
          extra = b.extra;
        }
        naturalCount++;
      }
    }
    if (naturalCount > 0) {
      naturalBonus = first + (naturalCount - 1) * extra;
    }
  }

  if (def.bonusBuilding) {
    for (const n of neighbors) {
      if (n.type === def.bonusBuilding && n.level > 0) {
        const bDef = BUILDING_DEFINITIONS[def.bonusBuilding];
        const pct = bDef.productionBonusPercent[n.level] ?? 0;
        if (pct > bonusBuildingBonus) {
          bonusBuildingBonus = pct;
          bonusBuildingName = bDef.name;
        }
      }
    }
  }

  // Adjacent Townhouse/Cottage boost for resource gathering buildings (up to +30% per cottage at Lv.10)
  const isGatherer =
    tile.type === "BUILDING_WOODCUTTER" ||
    tile.type === "BUILDING_QUARRY" ||
    tile.type === "BUILDING_IRONMINE" ||
    tile.type === "BUILDING_FARM";
  if (isGatherer) {
    for (const n of neighbors) {
      if (n.type === "BUILDING_TOWNHOUSE" && n.level > 0) {
        cottageCount++;
        cottageBonus += Math.min(30, Math.round(8 + n.level * 2.2));
      }
    }
  }

  // Original LoU compounding order: processing building MULTIPLIES (base + nodes + cottages)
  const baseWithNodesAndCottages = 100 + naturalBonus + cottageBonus;
  const totalBonus = Math.round(baseWithNodesAndCottages * (1 + bonusBuildingBonus / 100));

  return {
    totalBonus,
    naturalCount,
    naturalBonus,
    bonusBuildingName,
    bonusBuildingBonus,
    cottageCount,
    cottageBonus,
  };
}

export function getTileBonusPercent(tiles: TileState[][], tile: TileState): number {
  return getTileBonusBreakdown(tiles, tile).totalBonus;
}

export function getCityStorageCap(city: CityState): number {
  let total = 5000;
  let hasTownHall = false;
  for (const row of city.tiles) {
    for (const tile of row) {
      if (tile.level <= 0 || !isBuildingType(tile.type)) continue;
      const def = BUILDING_DEFINITIONS[tile.type];
      const cap = def.storage[tile.level] ?? 0;
      if (tile.type === "BUILDING_TOWNHALL") {
        hasTownHall = true;
        total += cap - 5000;
      } else {
        total += cap;
      }
    }
  }
  return Math.max(hasTownHall ? total : 5000, 5000);
}

export function getUnitFoodUpkeepPerMinute(army: Partial<Record<UnitId, number>>): number {
  let upkeep = 0;
  for (const [id, count] of Object.entries(army) as Array<[UnitId, number]>) {
    if (count > 0) {
      upkeep += (UNIT_DEFINITIONS[id]?.stats.foodUsage ?? 0) * count * 0.25;
    }
  }
  return upkeep;
}

export function getUsedUnitSpace(army: Partial<Record<UnitId, number>>): number {
  let space = 0;
  for (const [id, count] of Object.entries(army) as Array<[UnitId, number]>) {
    if (count > 0) {
      space += (UNIT_DEFINITIONS[id]?.stats.space ?? 1) * count;
    }
  }
  return space;
}

/**
 * Total army housing space (Max Units).
 * Base 30 space + Town Hall (+10/lvl) + Military buildings (+25/lvl each).
 */
export function getCityUnitCap(city: CityState): number {
  let cap = 30;
  for (const row of city.tiles) {
    for (const tile of row) {
      if (tile.level <= 0 || !isBuildingType(tile.type)) continue;
      if (tile.type === "BUILDING_TOWNHALL") {
        cap += tile.level * 10;
      } else if (BUILDING_DEFINITIONS[tile.type].isMilitary) {
        cap += tile.level * 25;
      }
    }
  }
  return cap;
}

export interface CityRates {
  perMinute: ResourceBag;
  foodUpkeepPerMinute: number;
  storageCap: number;
  townHallLevel: number;
  buildingCount: number;
  usedUnitSpace: number;
  maxUnitSpace: number;
  buildSpeedPercent: number;
}

/**
 * Original LoU Cottage Construction Speed Bonus:
 * Each Townhouse level adds +8% construction speed (100% base).
 */
export function getCityBuildSpeedPercent(city: CityState): number {
  let bonus = 0;
  for (const row of city.tiles) {
    for (const tile of row) {
      if (tile.type === "BUILDING_TOWNHOUSE" && tile.level > 0) {
        bonus += tile.level * 8;
      }
    }
  }
  return 100 + bonus;
}

export function calculateCityRates(city: CityState): CityRates {
  const perMinute: ResourceBag = {
    wood: 0,
    stone: 0,
    iron: 0,
    food: 0,
    gold: 0,
    research: 0,
  };

  let townHallLevel = 1;
  let buildingCount = 0;

  for (const row of city.tiles) {
    for (const tile of row) {
      if (!isBuildingType(tile.type) || tile.level <= 0) continue;
      buildingCount++;
      if (tile.type === "BUILDING_TOWNHALL") {
        townHallLevel = tile.level;
      }
      const def = BUILDING_DEFINITIONS[tile.type];
      const prod = def.production[tile.level];
      if (!prod) continue;

      const tileBonus = getTileBonusPercent(city.tiles, tile);
      const rWood = RESEARCH_DEFINITIONS.Wood.levels[city.research.Wood]?.bonusPercent ?? 0;
      const rStone = RESEARCH_DEFINITIONS.Stone.levels[city.research.Stone]?.bonusPercent ?? 0;
      const rIron = RESEARCH_DEFINITIONS.Iron.levels[city.research.Iron]?.bonusPercent ?? 0;
      const rFood = RESEARCH_DEFINITIONS.Food.levels[city.research.Food]?.bonusPercent ?? 0;
      const rGold = RESEARCH_DEFINITIONS.Gold.levels[city.research.Gold]?.bonusPercent ?? 0;

      perMinute.wood += prod.wood * ((tileBonus + rWood) / 100);
      perMinute.stone += prod.stone * ((tileBonus + rStone) / 100);
      perMinute.iron += prod.iron * ((tileBonus + rIron) / 100);
      perMinute.food += prod.food * ((tileBonus + rFood) / 100);
      perMinute.gold += prod.gold * ((tileBonus + rGold) / 100);
      perMinute.research += prod.research * (tileBonus / 100);
    }
  }

  // Gentle baseline civic income so new cities never deadlock
  perMinute.wood += 8;
  perMinute.stone += 6;
  perMinute.iron += 4;
  perMinute.food += 10;
  perMinute.gold += 6;
  perMinute.research += 2;

  const foodUpkeepPerMinute = getUnitFoodUpkeepPerMinute(city.army);
  perMinute.food -= foodUpkeepPerMinute;

  return {
    perMinute,
    foodUpkeepPerMinute,
    storageCap: getCityStorageCap(city),
    townHallLevel,
    buildingCount,
    usedUnitSpace: getUsedUnitSpace(city.army),
    maxUnitSpace: getCityUnitCap(city),
    buildSpeedPercent: getCityBuildSpeedPercent(city),
  };
}

export function getBuildDurationMs(targetLevel: number, speedMultiplier = 1, buildSpeedPercent = 100): number {
  const baseSec = Math.min(60, Math.max(4, targetLevel * 5));
  const cottageFactor = Math.max(1, buildSpeedPercent / 100);
  return Math.max(2000, Math.round((baseSec * 1000) / (Math.max(1, speedMultiplier) * cottageFactor)));
}

export function getRecruitDurationMs(quantity: number, speedMultiplier = 1): number {
  const baseSec = Math.min(45, Math.max(3, quantity * 1.5));
  return Math.max(2000, Math.round((baseSec * 1000) / Math.max(1, speedMultiplier)));
}

/**
 * Resolves any finished construction or recruitment queue orders up to nowMs.
 * Returns true if any order completed so callers know to persist/broadcast.
 */
export const CITY_GRID_SIZE = 19;

/**
 * Single source of truth for the classic 19×19 walled-city district mask:
 * - Beveled outer corners
 * - 4 radial divider walls separating outer quarters
 * - Inner octagonal citadel ring surrounding the Town Hall at (9, 9)
 */
export function isCityWallTile(x: number, y: number, size = CITY_GRID_SIZE): boolean {
  if (size !== 19) return false;
  if ((x === 0 && (y <= 1 || y >= 17)) || (x === 1 && (y === 0 || y === 18))) return true;
  if ((x === 18 && (y <= 1 || y >= 17)) || (x === 17 && (y === 0 || y === 18))) return true;
  if (y === 9 && (x < 5 || x > 13)) return true;
  if (x === 9 && (y < 5 || y > 13)) return true;
  if ((y === 4 || y === 14) && x >= 6 && x <= 12) return true;
  if ((x === 4 || x === 14) && y >= 6 && y <= 12) return true;
  const innerCorners = [
    [5, 5], [6, 5], [5, 6],
    [5, 13], [5, 12], [6, 13],
    [13, 5], [12, 5], [13, 6],
    [13, 13], [13, 12], [12, 13],
  ];
  return innerCorners.some(([cx, cy]) => cx === x && cy === y);
}

/**
 * Spawns up to 2 adjacent golden wheat Fields around a newly built Farm
 * (matching legacy BuildEvent.cs SpawnFields behavior).
 */
export function spawnFieldsAroundFarm(city: CityState, x: number, y: number): void {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let spawned = 0;
  for (const [dx, dy] of dirs) {
    if (spawned >= 2) break;
    const nx = x + dx;
    const ny = y + dy;
    const t = city.tiles[ny]?.[nx];
    if (!t || t.type !== "EMPTY" || isCityWallTile(nx, ny, city.gridSize)) continue;
    t.type = "RESSOURCE_FIELDS";
    t.level = 0;
    spawned++;
  }
}

export function processCityQueues(city: CityState, nowMs: number): boolean {
  let changed = false;

  if (city.buildQueue && city.buildQueue.length > 0) {
    const remaining = [];
    for (const order of city.buildQueue) {
      if (order.finishesAt <= nowMs) {
        const tile = city.tiles[order.y]?.[order.x];
        if (tile) {
          const isNewFarm = order.buildingType === "BUILDING_FARM" && order.targetLevel === 1 && tile.type === "EMPTY";
          tile.type = order.buildingType;
          tile.level = order.targetLevel;
          if (isNewFarm) spawnFieldsAroundFarm(city, order.x, order.y);
        }
        changed = true;
      } else {
        remaining.push(order);
      }
    }
    city.buildQueue = remaining;
  }

  if (city.recruitQueue && city.recruitQueue.length > 0) {
    const remaining = [];
    for (const order of city.recruitQueue) {
      if (order.finishesAt <= nowMs) {
        city.army[order.unitId] = (city.army[order.unitId] ?? 0) + order.quantity;
        changed = true;
      } else {
        remaining.push(order);
      }
    }
    city.recruitQueue = remaining;
  }

  return changed;
}

/**
 * Lazy timestamp-based resource catch-up + timed queue resolution.
 * Replaces the legacy per-second Timer and missing offline Cron job.
 */
export function applyOfflineProgress(city: CityState, nowMs: number): { elapsedMs: number; rates: CityRates } {
  processCityQueues(city, nowMs);
  const rates = calculateCityRates(city);
  const elapsedMs = Math.max(0, nowMs - city.lastUpdatedAt);
  if (elapsedMs === 0) {
    return { elapsedMs: 0, rates };
  }

  const elapsedMinutes = (elapsedMs / 60000) * (city.speedMultiplier || 1);
  const cap = rates.storageCap;

  city.resources.wood = Math.min(cap, city.resources.wood + rates.perMinute.wood * elapsedMinutes);
  city.resources.stone = Math.min(cap, city.resources.stone + rates.perMinute.stone * elapsedMinutes);
  city.resources.iron = Math.min(cap, city.resources.iron + rates.perMinute.iron * elapsedMinutes);
  city.resources.food = Math.max(0, Math.min(cap, city.resources.food + rates.perMinute.food * elapsedMinutes));
  city.resources.gold = Math.max(0, city.resources.gold + rates.perMinute.gold * elapsedMinutes);
  city.resources.research = Math.max(0, city.resources.research + rates.perMinute.research * elapsedMinutes);

  // If food hit zero and upkeep exceeds food income, gradually lose a small portion of troops (starvation)
  if (city.resources.food <= 0 && rates.perMinute.food < 0) {
    const minutesStarving = Math.min(elapsedMinutes, 10);
    const totalUnits = Object.values(city.army).reduce((a, b) => a + (b ?? 0), 0);
    if (totalUnits > 0 && minutesStarving >= 2) {
      let toRemove = Math.max(1, Math.floor(totalUnits * 0.02));
      for (const id of Object.keys(city.army) as UnitId[]) {
        const have = city.army[id] ?? 0;
        if (have <= 0 || toRemove <= 0) continue;
        const drop = Math.min(have, toRemove);
        city.army[id] = have - drop;
        if (city.army[id] === 0) delete city.army[id];
        toRemove -= drop;
      }
    }
  }

  city.lastUpdatedAt = nowMs;
  return { elapsedMs, rates };
}

export function canAfford(resources: ResourceBag, cost: Partial<ElementCost>): boolean {
  return (
    resources.wood >= (cost.wood ?? 0) &&
    resources.stone >= (cost.stone ?? 0) &&
    resources.iron >= (cost.iron ?? 0) &&
    resources.food >= (cost.food ?? 0) &&
    resources.gold >= (cost.gold ?? 0) &&
    resources.research >= (cost.research ?? 0)
  );
}

export function spendResources(resources: ResourceBag, cost: Partial<ElementCost>): void {
  resources.wood -= cost.wood ?? 0;
  resources.stone -= cost.stone ?? 0;
  resources.iron -= cost.iron ?? 0;
  resources.food -= cost.food ?? 0;
  resources.gold -= cost.gold ?? 0;
  resources.research -= cost.research ?? 0;
}

export function addResources(resources: ResourceBag, delta: Partial<ResourceBag>, cap: number): void {
  resources.wood = Math.min(cap, resources.wood + (delta.wood ?? 0));
  resources.stone = Math.min(cap, resources.stone + (delta.stone ?? 0));
  resources.iron = Math.min(cap, resources.iron + (delta.iron ?? 0));
  resources.food = Math.min(cap, resources.food + (delta.food ?? 0));
  resources.gold += delta.gold ?? 0;
  resources.research += delta.research ?? 0;
}
