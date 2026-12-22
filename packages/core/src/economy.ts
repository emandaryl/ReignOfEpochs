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

const DIRS_4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function isNaturalResource(type: string): type is NaturalResourceType {
  return type.startsWith("RESSOURCE_");
}

export function isBuildingType(type: string): type is BuildingType {
  return type.startsWith("BUILDING_");
}

export function getNeighbors(tiles: TileState[][], x: number, y: number): TileState[] {
  const size = tiles.length;
  const out: TileState[] = [];
  for (const [dx, dy] of DIRS_4) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
      out.push(tiles[ny][nx]);
    }
  }
  return out;
}

/**
 * Legacy adjacency bonus formula:
 * totalBonus = 100 + naturalNodeBonus + bonusBuildingPercent + fieldsBonus (if applicable)
 */
export function getTileBonusPercent(tiles: TileState[][], tile: TileState): number {
  if (!isBuildingType(tile.type)) return 100;
  const def = BUILDING_DEFINITIONS[tile.type];
  let bonus = 100;
  const neighbors = getNeighbors(tiles, tile.x, tile.y);

  if (def.bonusResource && def.bonusResource.length > 0) {
    let natCount = 0;
    let first = 0;
    let extra = 0;
    for (const n of neighbors) {
      if (isNaturalResource(n.type) && def.bonusResource.includes(n.type)) {
        const b = NATURAL_RESOURCE_BONUSES[n.type];
        if (natCount === 0) {
          first = b.first;
          extra = b.extra;
        }
        natCount++;
      }
    }
    if (natCount > 0) {
      bonus += first + (natCount - 1) * extra;
    }
  }

  if (def.bonusBuilding) {
    let bestBonus = 0;
    for (const n of neighbors) {
      if (n.type === def.bonusBuilding && n.level > 0) {
        const bDef = BUILDING_DEFINITIONS[def.bonusBuilding];
        const pct = bDef.productionBonusPercent[n.level] ?? 0;
        if (pct > bestBonus) bestBonus = pct;
      }
    }
    bonus += bestBonus;
  }

  return bonus;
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

export interface CityRates {
  perMinute: ResourceBag;
  foodUpkeepPerMinute: number;
  storageCap: number;
  townHallLevel: number;
  buildingCount: number;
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
  };
}

/**
 * Lazy timestamp-based resource catch-up.
 * Replaces the legacy per-second Timer and missing offline Cron job.
 */
export function applyOfflineProgress(city: CityState, nowMs: number): { elapsedMs: number; rates: CityRates } {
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
