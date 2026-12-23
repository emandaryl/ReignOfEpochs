import { MONSTER_DEFINITIONS, UNIT_DEFINITIONS } from "./data/units.js";
import type {
  BattleReport,
  CombatSideSummary,
  DungeonInstance,
  DungeonMonsterId,
  ResourceBag,
  UnitClass,
  UnitId,
} from "./types.js";

interface CombatantEntry {
  id: string;
  count: number;
  unitClass: UnitClass;
  attack: number;
  defVs: Record<UnitClass, number>;
}

function fromPlayerArmy(army: Partial<Record<UnitId, number>>): CombatantEntry[] {
  const entries: CombatantEntry[] = [];
  for (const [id, count] of Object.entries(army) as Array<[UnitId, number]>) {
    if (!count || count <= 0) continue;
    const def = UNIT_DEFINITIONS[id];
    entries.push({
      id,
      count,
      unitClass: def.unitClass,
      attack: def.stats.attack,
      defVs: {
        infantry: def.stats.infantryDefense,
        cavalry: def.stats.cavalryDefense,
        magic: def.stats.magicDefense,
        artillery: def.stats.artilleryDefense,
      },
    });
  }
  return entries;
}

function fromDungeonGarrison(garrison: Partial<Record<DungeonMonsterId, number>>): CombatantEntry[] {
  const entries: CombatantEntry[] = [];
  for (const [id, count] of Object.entries(garrison) as Array<[DungeonMonsterId, number]>) {
    if (!count || count <= 0) continue;
    const def = MONSTER_DEFINITIONS[id];
    entries.push({
      id,
      count,
      unitClass: def.unitClass,
      attack: def.attack,
      defVs: {
        infantry: def.infantryDefense,
        cavalry: def.cavalryDefense,
        magic: def.magicDefense,
        artillery: def.artilleryDefense,
      },
    });
  }
  return entries;
}

function classShares(entries: CombatantEntry[]): Record<UnitClass, number> {
  const raw: Record<UnitClass, number> = { infantry: 0, cavalry: 0, magic: 0, artillery: 0 };
  let totalAttack = 0;
  for (const e of entries) {
    const atk = e.attack * e.count;
    raw[e.unitClass] += atk;
    totalAttack += atk;
  }
  if (totalAttack <= 0) {
    return { infantry: 0.25, cavalry: 0.25, magic: 0.25, artillery: 0.25 };
  }
  return {
    infantry: raw.infantry / totalAttack,
    cavalry: raw.cavalry / totalAttack,
    magic: raw.magic / totalAttack,
    artillery: raw.artillery / totalAttack,
  };
}

function effectiveDefenseAgainst(entries: CombatantEntry[], attackerShares: Record<UnitClass, number>): number {
  let total = 0;
  for (const e of entries) {
    const weighted =
      e.defVs.infantry * attackerShares.infantry +
      e.defVs.cavalry * attackerShares.cavalry +
      e.defVs.magic * attackerShares.magic +
      e.defVs.artillery * attackerShares.artillery;
    total += weighted * e.count;
  }
  return total;
}

function totalAttackOf(entries: CombatantEntry[]): number {
  return entries.reduce((sum, e) => sum + e.attack * e.count, 0);
}

function buildSummary(
  label: string,
  entries: CombatantEntry[],
  survivalRatio: number,
  effectiveAttack: number,
  effectiveDefense: number
): CombatSideSummary {
  const initialUnits: Record<string, number> = {};
  const survivingUnits: Record<string, number> = {};
  const losses: Record<string, number> = {};
  let initialTotal = 0;
  let survivingTotal = 0;

  for (const e of entries) {
    const surv = Math.max(0, Math.min(e.count, Math.round(e.count * survivalRatio)));
    initialUnits[e.id] = e.count;
    survivingUnits[e.id] = surv;
    losses[e.id] = e.count - surv;
    initialTotal += e.count;
    survivingTotal += surv;
  }

  return {
    label,
    initialTotal,
    survivingTotal,
    lostTotal: initialTotal - survivingTotal,
    initialUnits,
    survivingUnits,
    losses,
    effectiveAttack: Math.round(effectiveAttack),
    effectiveDefense: Math.round(effectiveDefense),
  };
}

function resolveCombat(
  attackerLabel: string,
  attackerEntries: CombatantEntry[],
  defenderLabel: string,
  defenderEntries: CombatantEntry[]
): { outcome: "victory" | "defeat"; attacker: CombatSideSummary; defender: CombatSideSummary } {
  const atkPower = totalAttackOf(attackerEntries);
  const defPower = totalAttackOf(defenderEntries);

  const atkShares = classShares(attackerEntries);
  const defShares = classShares(defenderEntries);

  const defRating = Math.max(1, effectiveDefenseAgainst(defenderEntries, atkShares));
  const atkRating = Math.max(1, effectiveDefenseAgainst(attackerEntries, defShares));

  // Lanchester-inspired ratio comparing attack vs countered defense
  const attackerScore = atkPower * (atkPower / (atkPower + defRating * 0.75)) + atkPower * 0.35;
  const defenderScore = defPower * (defPower / (defPower + atkRating * 0.75)) + defPower * 0.35;

  const victory = attackerEntries.length > 0 && attackerScore >= defenderScore;

  if (victory) {
    const ratio = defenderScore / Math.max(1, attackerScore);
    const attackerLossRate = Math.min(0.85, Math.max(0.03, Math.pow(ratio, 1.35) * 0.85));
    return {
      outcome: "victory",
      attacker: buildSummary(attackerLabel, attackerEntries, 1 - attackerLossRate, atkPower, atkRating),
      defender: buildSummary(defenderLabel, defenderEntries, 0, defPower, defRating),
    };
  }

  const ratio = attackerScore / Math.max(1, defenderScore);
  const defenderLossRate = Math.min(0.85, Math.max(0.05, Math.pow(ratio, 1.35) * 0.85));
  return {
    outcome: "defeat",
    attacker: buildSummary(attackerLabel, attackerEntries, 0, atkPower, atkRating),
    defender: buildSummary(defenderLabel, defenderEntries, 1 - defenderLossRate, defPower, defRating),
  };
}

/**
 * Unit carry capacity for dungeon/city loot (original LoU mechanic).
 * Infantry haul efficiently; heavy cavalry & mages carry moderately.
 */
const CARRY_PER_UNIT: Record<UnitClass, number> = {
  infantry: 60,
  cavalry: 85,
  magic: 45,
  artillery: 40,
};

export function getArmyCarryCapacity(units: Record<string, number>): number {
  let total = 0;
  for (const [id, count] of Object.entries(units)) {
    if (!count || count <= 0) continue;
    const def = UNIT_DEFINITIONS[id as UnitId];
    if (!def) continue;
    total += count * CARRY_PER_UNIT[def.unitClass];
  }
  return total;
}

function capLootByCarry(loot: Partial<ResourceBag>, carryCap: number): Partial<ResourceBag> {
  const keys: Array<keyof ResourceBag> = ["wood", "stone", "iron", "food", "gold", "research"];
  const rawTotal = keys.reduce((s, k) => s + (loot[k] ?? 0), 0);
  if (rawTotal <= 0 || carryCap <= 0 || rawTotal <= carryCap) {
    return { ...loot };
  }
  const ratio = carryCap / rawTotal;
  const out: Partial<ResourceBag> = {};
  for (const k of keys) {
    if (loot[k]) out[k] = Math.floor(loot[k]! * ratio);
  }
  return out;
}

/**
 * Original LoU terrain type matching:
 * - Forest favors Infantry / Magic
 * - Hill favors Cavalry / Infantry
 * - Mountain favors Magic / Cavalry
 * Mismatched classes fight at 75% strength.
 */
export const DUNGEON_FAVORED_CLASSES: Record<DungeonInstance["type"], UnitClass[]> = {
  Forest: ["infantry", "magic"],
  Hill: ["cavalry", "infantry"],
  Mountain: ["magic", "cavalry"],
};

export function resolveDungeonBattle(params: {
  reportId: string;
  worldId: string;
  ownerId: string;
  attackerCityName: string;
  attackerArmy: Partial<Record<UnitId, number>>;
  dungeon: DungeonInstance;
  nowMs?: number;
}): BattleReport {
  const favored = DUNGEON_FAVORED_CLASSES[params.dungeon.type] ?? [];
  const entries = fromPlayerArmy(params.attackerArmy).map((e) =>
    favored.includes(e.unitClass) ? e : { ...e, attack: Math.round(e.attack * 0.75) }
  );
  const result = resolveCombat(
    params.attackerCityName,
    entries,
    params.dungeon.name,
    fromDungeonGarrison(params.dungeon.garrison)
  );

  const carryCapacity = getArmyCarryCapacity(result.attacker.survivingUnits);
  const loot: Partial<ResourceBag> =
    result.outcome === "victory" ? capLootByCarry(params.dungeon.loot, carryCapacity) : {};
  const nextProgress =
    result.outcome === "victory" ? Math.min(100, (params.dungeon.progress ?? 0) + 34) : (params.dungeon.progress ?? 0);

  return {
    id: params.reportId,
    worldId: params.worldId,
    ownerId: params.ownerId,
    timestamp: params.nowMs ?? Date.now(),
    targetType: "dungeon",
    targetId: params.dungeon.id,
    targetName: params.dungeon.name,
    attackerCityName: params.attackerCityName,
    outcome: result.outcome,
    attacker: result.attacker,
    defender: result.defender,
    loot,
    carryCapacity,
    dungeonProgress: nextProgress,
  };
}

export function resolveCityBattle(params: {
  reportId: string;
  worldId: string;
  ownerId: string;
  defenderOwnerId: string;
  attackerCityName: string;
  attackerArmy: Partial<Record<UnitId, number>>;
  defenderCityName: string;
  defenderArmy: Partial<Record<UnitId, number>>;
  defenderResources: ResourceBag;
  nowMs?: number;
}): BattleReport {
  const result = resolveCombat(
    params.attackerCityName,
    fromPlayerArmy(params.attackerArmy),
    params.defenderCityName,
    fromPlayerArmy(params.defenderArmy)
  );

  const loot: Partial<ResourceBag> =
    result.outcome === "victory"
      ? {
          wood: Math.floor(params.defenderResources.wood * 0.2),
          stone: Math.floor(params.defenderResources.stone * 0.2),
          iron: Math.floor(params.defenderResources.iron * 0.2),
          food: Math.floor(params.defenderResources.food * 0.15),
          gold: Math.floor(params.defenderResources.gold * 0.25),
        }
      : {};

  return {
    id: params.reportId,
    worldId: params.worldId,
    ownerId: params.ownerId,
    defenderOwnerId: params.defenderOwnerId,
    timestamp: params.nowMs ?? Date.now(),
    targetType: "city",
    targetId: params.defenderOwnerId,
    targetName: params.defenderCityName,
    attackerCityName: params.attackerCityName,
    outcome: result.outcome,
    attacker: result.attacker,
    defender: result.defender,
    loot,
  };
}
