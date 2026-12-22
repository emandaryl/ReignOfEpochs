import { buildOnTile, hasBuilding, isCityWallTile, recruitUnits, upgradeResearch, upgradeTile } from "./city.js";
import { applyOfflineProgress, calculateCityRates } from "./economy.js";
import type { AIDifficulty, BuildingType, CityState, DungeonInstance, ResearchId, UnitId } from "./types.js";

export interface AIDecision {
  cityId: string;
  action: "build" | "upgrade" | "research" | "recruit" | "attack_dungeon" | "idle";
  detail: string;
  attackTargetDungeonId?: string;
  attackUnits?: Partial<Record<UnitId, number>>;
}

function findEmptyTileNear(city: CityState, nearType?: string): { x: number; y: number } | null {
  const center = Math.floor(city.gridSize / 2);
  let best: { x: number; y: number; score: number } | null = null;
  for (let y = 0; y < city.gridSize; y++) {
    for (let x = 0; x < city.gridSize; x++) {
      if (isCityWallTile(x, y, city.gridSize) || city.tiles[y][x].type !== "EMPTY") continue;
      let score = -Math.hypot(x - center, y - center);
      if (nearType) {
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < city.gridSize && ny >= 0 && ny < city.gridSize) {
            if (city.tiles[ny][nx].type === nearType) score += 20;
          }
        }
      }
      if (!best || score > best.score) best = { x, y, score };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

const BUILD_PRIORITIES: Array<{ type: BuildingType; near?: string }> = [
  { type: "BUILDING_WOODCUTTER", near: "RESSOURCE_FOREST" },
  { type: "BUILDING_QUARRY", near: "RESSOURCE_STONE" },
  { type: "BUILDING_IRONMINE", near: "RESSOURCE_IRON" },
  { type: "BUILDING_FARM", near: "RESSOURCE_FIELDS" },
  { type: "BUILDING_WAREHOUSE" },
  { type: "BUILDING_TOWNHOUSE" },
  { type: "BUILDING_RESEARCH_CENTER" },
  { type: "BUILDING_BARRACK" },
  { type: "BUILDING_TRAINING_GROUND" },
  { type: "BUILDING_STABLE" },
];

/**
 * Goal-driven AI controller that uses the exact same simulation rules as human players.
 */
export function runAITick(
  city: CityState,
  dungeons: DungeonInstance[],
  nowMs = Date.now()
): AIDecision {
  const diff: AIDifficulty = city.aiDifficulty ?? "normal";
  applyOfflineProgress(city, nowMs);
  const rates = calculateCityRates(city);

  // 1. Ensure essential buildings exist
  for (const spec of BUILD_PRIORITIES) {
    if (!hasBuilding(city, spec.type)) {
      const slot = findEmptyTileNear(city, spec.near);
      if (slot && buildOnTile(city, slot.x, slot.y, spec.type, nowMs).ok) {
        return { cityId: city.id, action: "build", detail: `Built ${spec.type}` };
      }
    }
  }

  // 2. Upgrade lowest economy/civic building if affordable
  const maxUpgradeLvl = diff === "easy" ? 3 : diff === "normal" ? 6 : 10;
  let candidateTile: { x: number; y: number; level: number; type: BuildingType } | null = null;
  for (const row of city.tiles) {
    for (const tile of row) {
      if (!tile.type.startsWith("BUILDING_") || tile.level <= 0 || tile.level >= maxUpgradeLvl) continue;
      if (tile.type === "BUILDING_TOWNHALL" && rates.buildingCount >= 10 + tile.level * 8 - 2) {
        candidateTile = { x: tile.x, y: tile.y, level: tile.level, type: tile.type as BuildingType };
        break;
      }
      if (!candidateTile || tile.level < candidateTile.level) {
        candidateTile = { x: tile.x, y: tile.y, level: tile.level, type: tile.type as BuildingType };
      }
    }
  }
  if (candidateTile && upgradeTile(city, candidateTile.x, candidateTile.y, nowMs).ok) {
    return { cityId: city.id, action: "upgrade", detail: `Upgraded ${candidateTile.type} to Lv.${candidateTile.level + 1}` };
  }

  // 3. Research when affordable
  if (hasBuilding(city, "BUILDING_RESEARCH_CENTER")) {
    const order: ResearchId[] = ["Wood", "Stone", "Iron", "Food", "Gold"];
    for (const rid of order) {
      if (upgradeResearch(city, rid, nowMs).ok) {
        return { cityId: city.id, action: "research", detail: `Researched ${rid}` };
      }
    }
  }

  // 4. Recruit troops
  const batch = diff === "easy" ? 2 : diff === "normal" ? 4 : 6;
  const recruitOrder: UnitId[] = ["Knight", "Berserker", "Templar", "Guardian", "Ranger"];
  for (const uid of recruitOrder) {
    if (recruitUnits(city, uid, batch, nowMs).ok) {
      return { cityId: city.id, action: "recruit", detail: `Recruited ${batch} ${uid}` };
    }
  }

  // 5. Launch dungeon raid if army is strong enough
  const totalUnits = Object.entries(city.army).reduce(
    (sum, [id, n]) => sum + (id === "Cityguard" ? 0 : (n ?? 0)),
    0
  );
  const raidThreshold = diff === "easy" ? 30 : diff === "normal" ? 22 : 16;
  if (totalUnits >= raidThreshold) {
    const target = dungeons
      .filter((d) => !d.cleared)
      .sort((a, b) => a.level - b.level)[0];
    if (target) {
      const send: Partial<Record<UnitId, number>> = {};
      for (const [id, count] of Object.entries(city.army) as Array<[UnitId, number]>) {
        if (id === "Cityguard" || !count || count <= 0) continue;
        send[id] = Math.max(1, Math.floor(count * 0.65));
      }
      return {
        cityId: city.id,
        action: "attack_dungeon",
        detail: `Raiding ${target.name}`,
        attackTargetDungeonId: target.id,
        attackUnits: send,
      };
    }
  }

  return { cityId: city.id, action: "idle", detail: "Saving resources" };
}
