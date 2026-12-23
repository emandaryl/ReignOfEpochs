import { BUILDING_DEFINITIONS, getTownHallBuildingLimit } from "./data/buildings.js";
import { RESEARCH_DEFINITIONS } from "./data/research.js";
import { UNIT_DEFINITIONS } from "./data/units.js";
import {
  applyOfflineProgress,
  calculateCityRates,
  canAfford,
  CITY_GRID_SIZE,
  getBuildDurationMs,
  getCityBuildSpeedPercent,
  getCityUnitCap,
  getRecruitDurationMs,
  getUsedUnitSpace,
  isBuildingType,
  isCityWallTile,
  spawnFieldsAroundFarm,
  spendResources,
} from "./economy.js";
export { CITY_GRID_SIZE, isCityWallTile };
import type {
  AIDifficulty,
  BuildingType,
  CityState,
  ResearchId,
  TileState,
  TileType,
  UnitId,
} from "./types.js";



/** Simple deterministic PRNG (Mulberry32) so maps are reproducible. */
export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function generateCityGrid(seed: number, size = CITY_GRID_SIZE): TileState[][] {
  const rng = createRng(seed);
  const center = Math.floor(size / 2);
  const tiles: TileState[][] = [];

  for (let y = 0; y < size; y++) {
    const row: TileState[] = [];
    for (let x = 0; x < size; x++) {
      row.push({ x, y, type: "EMPTY", level: 0 });
    }
    tiles.push(row);
  }

  // Place Town Hall at the center
  tiles[center][center] = { x: center, y: center, type: "BUILDING_TOWNHALL", level: 1 };

  const canPlace = (x: number, y: number): boolean => {
    if (x < 0 || x >= size || y < 0 || y >= size) return false;
    if (isCityWallTile(x, y, size)) return false;
    if (tiles[y][x].type !== "EMPTY") return false;
    if (Math.abs(x - center) <= 1 && Math.abs(y - center) <= 1) return false;
    return true;
  };

  const randomValid = (): TileState | null => {
    for (let guard = 0; guard < 300; guard++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      if (canPlace(x, y)) return tiles[y][x];
    }
    return null;
  };

  // Organic orthogonal expansion mirroring the classic cluster feel
  const expandCluster = (seedTile: TileState, type: TileType) => {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const firstLayer: TileState[] = [];
    for (const [dx, dy] of dirs) {
      const nx = seedTile.x + dx;
      const ny = seedTile.y + dy;
      if (canPlace(nx, ny) && rng() < 0.52) {
        tiles[ny][nx] = { x: nx, y: ny, type, level: 0 };
        firstLayer.push(tiles[ny][nx]);
      }
    }
    for (const base of firstLayer) {
      for (const [dx, dy] of dirs) {
        const nx = base.x + dx;
        const ny = base.y + dy;
        if (canPlace(nx, ny) && rng() < 0.34) {
          tiles[ny][nx] = { x: nx, y: ny, type, level: 0 };
        }
      }
    }
  };

  // 6 Forest, 6 Stone, 6 Iron organic veins + 6 Fields + 4 Lakes
  for (let i = 0; i < 6; i++) {
    for (const resType of ["RESSOURCE_FOREST", "RESSOURCE_STONE", "RESSOURCE_IRON"] as TileType[]) {
      const t = randomValid();
      if (t) {
        t.type = resType;
        expandCluster(t, resType);
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const f = randomValid();
    if (f) f.type = "RESSOURCE_FIELDS";
  }
  for (let i = 0; i < 4; i++) {
    const l = randomValid();
    if (l) l.type = "RESSOURCE_WATER";
  }

  // Starter economy buildings inside the inner citadel ring
  tiles[center - 1][center] = { x: center, y: center - 1, type: "BUILDING_TOWNHOUSE", level: 1 };
  tiles[center][center - 1] = { x: center - 1, y: center, type: "BUILDING_WOODCUTTER", level: 1 };
  tiles[center][center + 1] = { x: center + 1, y: center, type: "BUILDING_FARM", level: 1 };

  return tiles;
}

export function calculateCityScore(city: CityState): number {
  let score = 0;
  for (const row of city.tiles) {
    for (const tile of row) {
      if (tile.level > 0 && isBuildingType(tile.type)) {
        score += BUILDING_DEFINITIONS[tile.type].score[tile.level] ?? 0;
      }
    }
  }
  const researchScore = Object.values(city.research).reduce((acc, lvl) => acc + lvl * 15, 0);
  const unitScore = Math.floor(getTotalArmySize(city.army) * 0.5);
  return score + researchScore + unitScore;
}

export function getTotalArmySize(army: Partial<Record<UnitId, number>>): number {
  return Object.values(army).reduce((sum, n) => sum + (n ?? 0), 0);
}

export function createInitialCity(params: {
  id: string;
  worldId: string;
  ownerId: string;
  ownerName: string;
  name: string;
  worldX: number;
  worldY: number;
  isAI?: boolean;
  aiDifficulty?: AIDifficulty;
  nowMs?: number;
  speedMultiplier?: number;
}): CityState {
  const now = params.nowMs ?? Date.now();
  const city: CityState = {
    id: params.id,
    worldId: params.worldId,
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    name: params.name,
    isAI: Boolean(params.isAI),
    aiDifficulty: params.aiDifficulty,
    worldX: params.worldX,
    worldY: params.worldY,
    gridSize: CITY_GRID_SIZE,
    tiles: generateCityGrid(hashString(params.id)),
    resources: {
      wood: 1200,
      stone: 800,
      iron: 500,
      food: 1200,
      gold: 600,
      research: 150,
    },
    research: { Wood: 0, Stone: 0, Iron: 0, Food: 0, Gold: 0 },
    army: { Ranger: 12, Cityguard: 6, Scout: 2 },
    score: 0,
    lastUpdatedAt: now,
    speedMultiplier: params.speedMultiplier ?? 1,
  };
  city.score = calculateCityScore(city);
  return city;
}

export type ActionResult = { ok: true } | { ok: false; error: string };

export function hasBuilding(city: CityState, buildingType: BuildingType): boolean {
  for (const row of city.tiles) {
    for (const tile of row) {
      if (tile.type === buildingType && tile.level > 0) return true;
    }
  }
  return false;
}

export function buildOnTile(
  city: CityState,
  x: number,
  y: number,
  buildingType: BuildingType,
  nowMs = Date.now()
): ActionResult {
  applyOfflineProgress(city, nowMs);
  if (y < 0 || y >= city.gridSize || x < 0 || x >= city.gridSize) {
    return { ok: false, error: "Tile out of bounds." };
  }
  const tile = city.tiles[y][x];
  if (isCityWallTile(x, y, city.gridSize)) {
    return { ok: false, error: "Cannot build on city walls." };
  }
  if (tile.type !== "EMPTY") {
    return { ok: false, error: "Tile is already occupied." };
  }
  if (buildingType === "BUILDING_TOWNHALL" && hasBuilding(city, "BUILDING_TOWNHALL")) {
    return { ok: false, error: "You can only have one Town Hall." };
  }

  const rates = calculateCityRates(city);
  const queuedBuilds = city.buildQueue?.length ?? 0;
  const limit = getTownHallBuildingLimit(rates.townHallLevel);
  if (rates.buildingCount + queuedBuilds >= limit) {
    return { ok: false, error: `Building limit reached (${limit}). Upgrade Town Hall.` };
  }
  if (city.buildQueue?.some((q) => q.x === x && q.y === y)) {
    return { ok: false, error: "This tile already has construction queued." };
  }

  const def = BUILDING_DEFINITIONS[buildingType];
  const cost = def.costs[1];
  if (!cost) return { ok: false, error: "Invalid building cost." };
  if (!canAfford(city.resources, cost)) {
    return { ok: false, error: "Not enough resources to construct this building." };
  }

  spendResources(city.resources, cost);
  if (city.isAI) {
    tile.type = buildingType;
    tile.level = 1;
    if (buildingType === "BUILDING_FARM") spawnFieldsAroundFarm(city, x, y);
  } else {
    const buildSpeedPct = getCityBuildSpeedPercent(city);
    city.buildQueue = city.buildQueue ?? [];
    city.buildQueue.push({
      id: `bld-${nowMs}-${x}-${y}`,
      x,
      y,
      buildingType,
      targetLevel: 1,
      startedAt: nowMs,
      finishesAt: nowMs + getBuildDurationMs(1, city.speedMultiplier, buildSpeedPct),
    });
  }
  city.score = calculateCityScore(city);
  return { ok: true };
}



export function upgradeTile(city: CityState, x: number, y: number, nowMs = Date.now()): ActionResult {
  applyOfflineProgress(city, nowMs);
  if (y < 0 || y >= city.gridSize || x < 0 || x >= city.gridSize) {
    return { ok: false, error: "Tile out of bounds." };
  }
  const tile = city.tiles[y][x];
  if (!isBuildingType(tile.type)) {
    return { ok: false, error: "This tile cannot be upgraded." };
  }
  const def = BUILDING_DEFINITIONS[tile.type];
  if (tile.level >= def.maxLevel) {
    return { ok: false, error: `${def.name} is already at max level (${def.maxLevel}).` };
  }

  const nextLevel = tile.level + 1;
  if (city.buildQueue?.some((q) => q.x === x && q.y === y)) {
    return { ok: false, error: "Upgrade already in progress on this tile." };
  }
  const cost = def.costs[nextLevel];
  if (!cost || !canAfford(city.resources, cost)) {
    return { ok: false, error: "Not enough resources to upgrade." };
  }

  spendResources(city.resources, cost);
  if (city.isAI) {
    tile.level = nextLevel;
  } else {
    const buildSpeedPct = getCityBuildSpeedPercent(city);
    city.buildQueue = city.buildQueue ?? [];
    city.buildQueue.push({
      id: `upg-${nowMs}-${x}-${y}`,
      x,
      y,
      buildingType: tile.type,
      targetLevel: nextLevel,
      startedAt: nowMs,
      finishesAt: nowMs + getBuildDurationMs(nextLevel, city.speedMultiplier, buildSpeedPct),
    });
  }
  city.score = calculateCityScore(city);
  return { ok: true };
}



export function demolishTile(city: CityState, x: number, y: number, nowMs = Date.now()): ActionResult {
  applyOfflineProgress(city, nowMs);
  if (y < 0 || y >= city.gridSize || x < 0 || x >= city.gridSize) {
    return { ok: false, error: "Tile out of bounds." };
  }
  const tile = city.tiles[y][x];
  if (!isBuildingType(tile.type)) {
    return { ok: false, error: "No building on this tile." };
  }
  if (tile.type === "BUILDING_TOWNHALL") {
    return { ok: false, error: "Cannot demolish the Town Hall." };
  }
  // Cancel any queued upgrade on this tile so it can never resurrect after demolition
  if (city.buildQueue && city.buildQueue.length > 0) {
    city.buildQueue = city.buildQueue.filter((q) => !(q.x === x && q.y === y));
  }
  const def = BUILDING_DEFINITIONS[tile.type];
  const refund = def.costs[tile.level];
  if (refund) {
    const rates = calculateCityRates(city);
    city.resources.wood = Math.min(rates.storageCap, city.resources.wood + Math.floor(refund.wood * 0.4));
    city.resources.stone = Math.min(rates.storageCap, city.resources.stone + Math.floor(refund.stone * 0.4));
    city.resources.iron = Math.min(rates.storageCap, city.resources.iron + Math.floor(refund.iron * 0.4));
  }
  tile.type = "EMPTY";
  tile.level = 0;
  city.score = calculateCityScore(city);
  return { ok: true };
}



export function upgradeResearch(city: CityState, researchId: ResearchId, nowMs = Date.now()): ActionResult {
  applyOfflineProgress(city, nowMs);
  if (!hasBuilding(city, "BUILDING_RESEARCH_CENTER")) {
    return { ok: false, error: "Build a Research Center first." };
  }
  const def = RESEARCH_DEFINITIONS[researchId];
  const current = city.research[researchId] ?? 0;
  if (current >= def.maxLevel) {
    return { ok: false, error: `${def.name} is already maxed.` };
  }
  const next = def.levels[current + 1];
  const totalCost = {
    wood: next.resourceCost.wood ?? 0,
    stone: next.resourceCost.stone ?? 0,
    iron: next.resourceCost.iron ?? 0,
    food: next.resourceCost.food ?? 0,
    gold: next.goldCost,
    research: next.researchCost,
  };
  if (!canAfford(city.resources, totalCost)) {
    return { ok: false, error: "Not enough resources or research points." };
  }
  spendResources(city.resources, totalCost);
  city.research[researchId] = current + 1;
  city.score = calculateCityScore(city);
  return { ok: true };
}



export function recruitUnits(
  city: CityState,
  unitId: UnitId,
  quantity: number,
  nowMs = Date.now()
): ActionResult {
  applyOfflineProgress(city, nowMs);
  const qty = Math.floor(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    return { ok: false, error: "Quantity must be a positive integer." };
  }
  const def = UNIT_DEFINITIONS[unitId];
  if (!def) return { ok: false, error: "Unknown unit type." };
  if (!hasBuilding(city, def.requiredBuilding)) {
    return {
      ok: false,
      error: `Requires ${BUILDING_DEFINITIONS[def.requiredBuilding].name}.`,
    };
  }
  const usedSpace = getUsedUnitSpace(city.army);
  const queuedSpace = (city.recruitQueue ?? []).reduce(
    (sum, q) => sum + (UNIT_DEFINITIONS[q.unitId]?.stats.space ?? 1) * q.quantity,
    0
  );
  const maxSpace = getCityUnitCap(city);
  const neededSpace = def.stats.space * qty;
  if (usedSpace + queuedSpace + neededSpace > maxSpace) {
    return {
      ok: false,
      error: `Not enough army space (${usedSpace + queuedSpace}/${maxSpace}). Build or upgrade military buildings.`,
    };
  }
  const cost = {
    wood: (def.cost.wood ?? 0) * qty,
    stone: (def.cost.stone ?? 0) * qty,
    iron: (def.cost.iron ?? 0) * qty,
    food: (def.cost.food ?? 0) * qty,
    gold: (def.cost.gold ?? 0) * qty,
    research: 0,
  };
  if (!canAfford(city.resources, cost)) {
    return { ok: false, error: "Not enough resources to recruit these units." };
  }
  spendResources(city.resources, cost);
  if (city.isAI) {
    city.army[unitId] = (city.army[unitId] ?? 0) + qty;
  } else {
    city.recruitQueue = city.recruitQueue ?? [];
    city.recruitQueue.push({
      id: `rec-${nowMs}-${unitId}-${city.recruitQueue.length}`,
      unitId,
      quantity: qty,
      startedAt: nowMs,
      finishesAt: nowMs + getRecruitDurationMs(qty, city.speedMultiplier),
    });
  }
  city.score = calculateCityScore(city);
  return { ok: true };
}

export function cancelBuildOrder(city: CityState, orderId: string, nowMs = Date.now()): ActionResult {
  applyOfflineProgress(city, nowMs);
  const idx = city.buildQueue?.findIndex((q) => q.id === orderId) ?? -1;
  if (idx < 0 || !city.buildQueue) {
    return { ok: false, error: "Build order not found or already completed." };
  }
  const [order] = city.buildQueue.splice(idx, 1);
  const cost = BUILDING_DEFINITIONS[order.buildingType]?.costs[order.targetLevel];
  if (cost) {
    const cap = calculateCityRates(city).storageCap;
    city.resources.wood = Math.min(cap, city.resources.wood + cost.wood);
    city.resources.stone = Math.min(cap, city.resources.stone + cost.stone);
    city.resources.iron = Math.min(cap, city.resources.iron + cost.iron);
    city.resources.food = Math.min(cap, city.resources.food + cost.food);
    city.resources.gold += cost.gold;
  }
  city.score = calculateCityScore(city);
  return { ok: true };
}

export function cancelRecruitOrder(city: CityState, orderId: string, nowMs = Date.now()): ActionResult {
  applyOfflineProgress(city, nowMs);
  const idx = city.recruitQueue?.findIndex((q) => q.id === orderId) ?? -1;
  if (idx < 0 || !city.recruitQueue) {
    return { ok: false, error: "Training order not found or already completed." };
  }
  const [order] = city.recruitQueue.splice(idx, 1);
  const def = UNIT_DEFINITIONS[order.unitId];
  if (def) {
    const cap = calculateCityRates(city).storageCap;
    city.resources.wood = Math.min(cap, city.resources.wood + (def.cost.wood ?? 0) * order.quantity);
    city.resources.stone = Math.min(cap, city.resources.stone + (def.cost.stone ?? 0) * order.quantity);
    city.resources.iron = Math.min(cap, city.resources.iron + (def.cost.iron ?? 0) * order.quantity);
    city.resources.food = Math.min(cap, city.resources.food + (def.cost.food ?? 0) * order.quantity);
    city.resources.gold += (def.cost.gold ?? 0) * order.quantity;
  }
  city.score = calculateCityScore(city);
  return { ok: true };
}
