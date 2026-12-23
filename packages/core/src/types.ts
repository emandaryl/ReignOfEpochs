export type ResourceKey = "wood" | "stone" | "iron" | "food" | "gold" | "research";

export interface ResourceBag {
  wood: number;
  stone: number;
  iron: number;
  food: number;
  gold: number;
  research: number;
}

export type TileType =
  | "EMPTY"
  | "RESSOURCE_FOREST"
  | "RESSOURCE_STONE"
  | "RESSOURCE_IRON"
  | "RESSOURCE_WATER"
  | "RESSOURCE_FIELDS"
  | "BUILDING_WOODCUTTER"
  | "BUILDING_SAWMILL"
  | "BUILDING_QUARRY"
  | "BUILDING_STONEMASON"
  | "BUILDING_IRONMINE"
  | "BUILDING_FOUNDRY"
  | "BUILDING_FARM"
  | "BUILDING_MILL"
  | "BUILDING_TOWNHALL"
  | "BUILDING_TOWNHOUSE"
  | "BUILDING_MARKETPLACE"
  | "BUILDING_RESEARCH_CENTER"
  | "BUILDING_WAREHOUSE"
  | "BUILDING_BARRACK"
  | "BUILDING_CITYGUARD_HOUSE"
  | "BUILDING_TRAINING_GROUND"
  | "BUILDING_STABLE"
  | "BUILDING_ARCANE_SPIRE";

export type BuildingType = Exclude<
  TileType,
  "EMPTY" | "RESSOURCE_FOREST" | "RESSOURCE_STONE" | "RESSOURCE_IRON" | "RESSOURCE_WATER" | "RESSOURCE_FIELDS"
>;

export type NaturalResourceType =
  | "RESSOURCE_FOREST"
  | "RESSOURCE_STONE"
  | "RESSOURCE_IRON"
  | "RESSOURCE_WATER"
  | "RESSOURCE_FIELDS";

export interface TileState {
  x: number;
  y: number;
  type: TileType;
  level: number;
}

export interface ElementCost {
  wood: number;
  stone: number;
  iron: number;
  food: number;
  gold: number;
  research: number;
}

export interface ElementProduction {
  wood: number;
  stone: number;
  iron: number;
  food: number;
  gold: number;
  research: number;
}

export interface BuildingDefinition {
  type: BuildingType;
  name: string;
  description: string;
  category: "economy" | "bonus" | "civic" | "military";
  isMilitary: boolean;
  maxLevel: number;
  bonusResource?: NaturalResourceType[];
  bonusBuilding?: BuildingType;
  costs: Record<number, ElementCost>;
  production: Record<number, ElementProduction>;
  productionBonusPercent: Record<number, number>;
  storage: Record<number, number>;
  score: Record<number, number>;
  unlocksUnits?: UnitId[];
}

export type UnitClass = "infantry" | "cavalry" | "magic" | "artillery";

export type UnitId =
  | "Cityguard"
  | "Ranger"
  | "Guardian"
  | "Templar"
  | "Berserker"
  | "Scout"
  | "Crossbow"
  | "Knight"
  | "Paladin"
  | "Mage"
  | "Warlock";

export interface UnitStats {
  attack: number;
  infantryDefense: number;
  cavalryDefense: number;
  magicDefense: number;
  artilleryDefense: number;
  space: number;
  foodUsage: number;
  speed: number; // lower = faster (legacy travel seconds per tile)
  attackStructure: number;
}

export interface UnitDefinition {
  id: UnitId;
  name: string;
  unitClass: UnitClass;
  requiredBuilding: BuildingType;
  stats: UnitStats;
  cost: Partial<ElementCost>;
}

export type DungeonMonsterId =
  | "Spider"
  | "Thief"
  | "Centaur"
  | "Troll"
  | "Skeleton"
  | "Ghoul"
  | "Gargoyle"
  | "Daemon"
  | "Orc"
  | "Troglodyte"
  | "Ettin"
  | "Minotaur";

export interface MonsterDefinition {
  id: DungeonMonsterId;
  name: string;
  unitClass: UnitClass;
  attack: number;
  infantryDefense: number;
  cavalryDefense: number;
  magicDefense: number;
  artilleryDefense: number;
  lootValue: number;
}

export type ResearchId = "Wood" | "Stone" | "Iron" | "Food" | "Gold";

export interface ResearchLevelDef {
  level: number;
  goldCost: number;
  researchCost: number;
  resourceCost: Partial<ElementCost>;
  bonusPercent: number;
}

export interface ResearchDefinition {
  id: ResearchId;
  name: string;
  maxLevel: number;
  levels: Record<number, ResearchLevelDef>;
}

export type DungeonType = "Forest" | "Hill" | "Mountain";

export interface DungeonInstance {
  id: string;
  type: DungeonType;
  level: number;
  name: string;
  worldX: number;
  worldY: number;
  garrison: Partial<Record<DungeonMonsterId, number>>;
  loot: Partial<ResourceBag>;
  progress?: number; // 0..100 (original LoU dungeon clearing progression)
  cleared: boolean;
  respawnAt?: number | null;
}

export type AIDifficulty = "easy" | "normal" | "hard";

export interface BuildOrder {
  id: string;
  x: number;
  y: number;
  buildingType: BuildingType;
  targetLevel: number;
  startedAt: number;
  finishesAt: number;
}

export interface RecruitOrder {
  id: string;
  unitId: UnitId;
  quantity: number;
  startedAt: number;
  finishesAt: number;
}

export interface CityState {
  id: string;
  worldId: string;
  ownerId: string;
  ownerName: string;
  name: string;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  worldX: number;
  worldY: number;
  gridSize: number;
  tiles: TileState[][];
  resources: ResourceBag;
  research: Record<ResearchId, number>;
  army: Partial<Record<UnitId, number>>;
  blockScouts?: boolean;
  buildQueue?: BuildOrder[];
  recruitQueue?: RecruitOrder[];
  score: number;
  lastUpdatedAt: number; // unix ms
  /** Minutes of game production per real minute (default 1 = real time; server can speed up for playtesting). */
  speedMultiplier: number;
}

export type MarchMission = "attack" | "scout";

export interface MarchOrder {
  id: string;
  worldId: string;
  sourceCityId: string;
  sourceCityName: string;
  ownerId: string;
  targetType: "dungeon" | "city";
  targetId: string;
  targetName: string;
  units: Partial<Record<UnitId, number>>;
  mission?: MarchMission;
  phase?: "outbound" | "returning";
  loot?: Partial<ResourceBag>;
  departedAt: number;
  arrivesAt: number;
  resolved: boolean;
}

export interface CombatSideSummary {
  label: string;
  initialTotal: number;
  survivingTotal: number;
  lostTotal: number;
  initialUnits: Record<string, number>;
  survivingUnits: Record<string, number>;
  losses: Record<string, number>;
  effectiveAttack: number;
  effectiveDefense: number;
}

export interface ScoutIntel {
  garrison: Record<string, number>;
  resources?: Partial<ResourceBag>;
  buildingCount?: number;
  townHallLevel?: number;
  score?: number;
  dungeonProgress?: number;
  favoredClasses?: UnitClass[];
}

export interface BattleReport {
  id: string;
  worldId: string;
  ownerId: string;
  defenderOwnerId?: string;
  timestamp: number;
  reportType?: "battle" | "scout";
  targetType: "dungeon" | "city";
  targetId: string;
  targetName: string;
  attackerCityName: string;
  outcome: "victory" | "defeat";
  attacker: CombatSideSummary;
  defender: CombatSideSummary;
  loot: Partial<ResourceBag>;
  carryCapacity?: number;
  dungeonProgress?: number;
  scoutIntel?: ScoutIntel;
}

export interface ChatMessage {
  id: string;
  worldId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: number;
}

export type WorldResourceType = "forest" | "stone" | "iron" | "fields" | "lake";

export interface WorldResourceNode {
  id: string;
  type: WorldResourceType;
  worldX: number;
  worldY: number;
  richness: 1 | 2 | 3; // cluster visual scale
}

export interface WorldSnapshot {
  worldId: string;
  worldName: string;
  worldSize: number;
  serverTime: number;
  cities: Array<{
    id: string;
    ownerId: string;
    ownerName: string;
    name: string;
    isAI: boolean;
    aiDifficulty?: AIDifficulty;
    worldX: number;
    worldY: number;
    score: number;
    armySize: number;
  }>;
  dungeons: DungeonInstance[];
  resourceNodes: WorldResourceNode[];
  marches: MarchOrder[];
  reports: BattleReport[];
  chat: ChatMessage[];
}
