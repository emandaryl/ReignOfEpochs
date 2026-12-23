import {
  addResources,
  applyOfflineProgress,
  calculateCityRates,
  calculateCityScore,
  calculateMarchDurationMs,
  createDungeonGarrison,
  createInitialCity,
  DUNGEON_FAVORED_CLASSES,
  findCitySpawnPoint,
  generateWorldDungeons,
  generateWorldResources,
  getTotalArmySize,
  resolveCityBattle,
  resolveDungeonBattle,
  runAITick,
  WORLD_SIZE,
  type AIDifficulty,
  type BattleReport,
  type ChatMessage,
  type CityState,
  type MarchMission,
  type MarchOrder,
  type ScoutIntel,
  type UnitId,
  type WorldSnapshot,
} from "@roe/core";
import { createId } from "./auth.js";
import type { GameDatabase } from "./db.js";

export const DEFAULT_WORLD_ID = "world-realm-1";

interface WorldSubscriber {
  userId: string;
  cb: (event: unknown) => void;
}

export class WorldEngine {
  private readonly listeners = new Map<string, Set<WorldSubscriber>>();
  private readonly resourceCache = new Map<string, ReturnType<typeof generateWorldResources>>();
  private tickHandle?: ReturnType<typeof setInterval>;

  constructor(private readonly db: GameDatabase) {
    this.ensureDefaultWorld();
  }

  start(): void {
    if (this.tickHandle) return;
    // Lightweight scheduler: resolves due marches, dungeon respawns, and AI turns
    // (NOT polling/mutating every player's resources every second — those use lazy timestamps!)
    this.tickHandle = setInterval(() => {
      try {
        this.processScheduledEvents(Date.now());
      } catch (err) {
        console.error("[engine] tick error:", err);
      }
    }, 3000);
  }

  stop(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = undefined;
    }
  }

  subscribe(worldId: string, userId: string, cb: (event: unknown) => void): () => void {
    let set = this.listeners.get(worldId);
    if (!set) {
      set = new Set();
      this.listeners.set(worldId, set);
    }
    const sub: WorldSubscriber = { userId, cb };
    set.add(sub);
    return () => {
      set?.delete(sub);
    };
  }

  broadcast(worldId: string, event: unknown): void {
    const set = this.listeners.get(worldId);
    if (!set) return;
    for (const sub of set) sub.cb(event);
  }

  /** Sends full battle report ONLY to participants; sends plain world_update to observers. */
  broadcastBattleReport(
    worldId: string,
    report: { ownerId: string; defenderOwnerId?: string }
  ): void {
    const set = this.listeners.get(worldId);
    if (!set) return;
    for (const sub of set) {
      const isParticipant = sub.userId === report.ownerId || sub.userId === report.defenderOwnerId;
      sub.cb(isParticipant ? { type: "battle_report", report } : { type: "world_update" });
    }
  }

  ensureDefaultWorld(): void {
    const existing = this.db.getWorld(DEFAULT_WORLD_ID);
    if (existing) return;
    const now = Date.now();
    this.db.createWorld({
      id: DEFAULT_WORLD_ID,
      name: "Realm I (Shared)",
      mode: "multiplayer",
      owner_id: null,
      created_at: now,
    });
    // Seed AI rivals well-spaced across the 100x100 realm
    const aiPoints: Array<{ x: number; y: number }> = [];
    const p1 = findCitySpawnPoint(aiPoints, `${DEFAULT_WORLD_ID}:ai1`, 24);
    aiPoints.push(p1);
    const p2 = findCitySpawnPoint(aiPoints, `${DEFAULT_WORLD_ID}:ai2`, 24);
    aiPoints.push(p2);
    const p3 = findCitySpawnPoint(aiPoints, `${DEFAULT_WORLD_ID}:ai3`, 24);
    aiPoints.push(p3);

    for (const dungeon of generateWorldDungeons(DEFAULT_WORLD_ID, aiPoints)) {
      this.db.saveDungeon(DEFAULT_WORLD_ID, dungeon);
    }
    this.seedAICities(DEFAULT_WORLD_ID, now, [
      { name: "Ironhold", ownerName: "Baron Vex (AI)", difficulty: "normal", x: p1.x, y: p1.y },
      { name: "Silverkeep", ownerName: "Lady Mira (AI)", difficulty: "easy", x: p2.x, y: p2.y },
      { name: "Ravencrest", ownerName: "Lord Kael (AI)", difficulty: "hard", x: p3.x, y: p3.y },
    ]);
  }

  createSinglePlayerWorld(ownerId: string, ownerName: string, difficulty: AIDifficulty): { worldId: string; city: CityState } {
    const now = Date.now();
    const worldId = createId("sp");
    this.db.createWorld({
      id: worldId,
      name: `${ownerName}'s Realm (${difficulty})`,
      mode: "singleplayer",
      owner_id: ownerId,
      created_at: now,
    });

    const playerPt = { x: 50, y: 50 };
    const cityPts: Array<{ x: number; y: number }> = [playerPt];
    const ai1 = findCitySpawnPoint(cityPts, `${worldId}:ai1`, 20);
    cityPts.push(ai1);
    const ai2 = findCitySpawnPoint(cityPts, `${worldId}:ai2`, 20);
    cityPts.push(ai2);
    const ai3 = findCitySpawnPoint(cityPts, `${worldId}:ai3`, 20);
    cityPts.push(ai3);

    for (const dungeon of generateWorldDungeons(worldId, cityPts)) {
      this.db.saveDungeon(worldId, dungeon);
    }
    const city = createInitialCity({
      id: createId("city"),
      worldId,
      ownerId,
      ownerName,
      name: `${ownerName}'s Keep`,
      worldX: playerPt.x,
      worldY: playerPt.y,
      nowMs: now,
      speedMultiplier: 3, // snappy progression in single-player
    });
    this.db.saveCity(city);

    this.seedAICities(worldId, now, [
      { name: "Vexhold", ownerName: "Baron Vex (AI)", difficulty, x: ai1.x, y: ai1.y },
      { name: "Ashspire", ownerName: "Lord Kael (AI)", difficulty, x: ai2.x, y: ai2.y },
      { name: "Thornwall", ownerName: "Lady Mira (AI)", difficulty, x: ai3.x, y: ai3.y },
    ], 3);

    return { worldId, city };
  }

  private seedAICities(
    worldId: string,
    now: number,
    specs: Array<{ name: string; ownerName: string; difficulty: AIDifficulty; x: number; y: number }>,
    speedMultiplier = 1
  ): void {
    for (const spec of specs) {
      const botId = createId("ai");
      const city = createInitialCity({
        id: createId("city"),
        worldId,
        ownerId: botId,
        ownerName: spec.ownerName,
        name: spec.name,
        worldX: spec.x,
        worldY: spec.y,
        isAI: true,
        aiDifficulty: spec.difficulty,
        nowMs: now,
        speedMultiplier,
      });
      this.db.saveCity(city);
    }
  }

  ensureUserCity(worldId: string, userId: string, username: string): CityState {
    const existing = this.db.findCityByOwner(worldId, userId);
    if (existing) {
      applyOfflineProgress(existing, Date.now());
      this.db.saveCity(existing);
      return existing;
    }
    const existingCities = this.db.listCitiesInWorld(worldId);
    const spawn = findCitySpawnPoint(
      existingCities.map((c) => ({ x: c.worldX, y: c.worldY })),
      `${worldId}:user:${userId}`,
      14
    );

    const city = createInitialCity({
      id: createId("city"),
      worldId,
      ownerId: userId,
      ownerName: username,
      name: `${username}'s Keep`,
      worldX: spawn.x,
      worldY: spawn.y,
      nowMs: Date.now(),
      speedMultiplier: 1,
    });
    this.db.saveCity(city);
    this.broadcast(worldId, { type: "world_update" });
    return city;
  }

  getSnapshot(worldId: string, userId: string): WorldSnapshot {
    const world = this.db.getWorld(worldId);
    const cities = this.db.listCitiesInWorld(worldId);
    const dungeons = this.db.listDungeonsInWorld(worldId);
    const myCityIds = new Set(cities.filter((c) => c.ownerId === userId).map((c) => c.id));
    const marches = this.db.listActiveMarches(worldId).filter(
      (m) =>
        m.ownerId === userId ||
        (m.phase !== "returning" && m.targetType === "city" && myCityIds.has(m.targetId))
    );
    const reports = this.db.listReportsForUser(worldId, userId, 30);
    const chat = this.db.listChat(worldId, 50);

    let resourceNodes = this.resourceCache.get(worldId);
    if (!resourceNodes) {
      resourceNodes = generateWorldResources(worldId, [
        ...cities.map((c) => ({ x: c.worldX, y: c.worldY })),
        ...dungeons.map((d) => ({ x: d.worldX, y: d.worldY })),
      ]);
      this.resourceCache.set(worldId, resourceNodes);
    }

    return {
      worldId,
      worldName: world?.name ?? worldId,
      worldSize: WORLD_SIZE,
      serverTime: Date.now(),
      cities: cities.map((c) => ({
        id: c.id,
        ownerId: c.ownerId,
        ownerName: c.ownerName,
        name: c.name,
        isAI: c.isAI,
        aiDifficulty: c.aiDifficulty,
        worldX: c.worldX,
        worldY: c.worldY,
        score: c.score,
        armySize: getTotalArmySize(c.army),
      })),
      dungeons,
      resourceNodes,
      marches,
      reports,
      chat,
    };
  }

  launchMarch(params: {
    city: CityState;
    targetType: "dungeon" | "city";
    targetId: string;
    units: Partial<Record<UnitId, number>>;
    mission?: MarchMission;
    nowMs?: number;
  }): { ok: true; march: MarchOrder } | { ok: false; error: string } {
    const now = params.nowMs ?? Date.now();
    const mission: MarchMission = params.mission ?? "attack";
    applyOfflineProgress(params.city, now);

    // Validate units available
    let totalSending = 0;
    const cleaned: Partial<Record<UnitId, number>> = {};
    for (const [id, raw] of Object.entries(params.units) as Array<[UnitId, number]>) {
      const count = Math.floor(raw ?? 0);
      if (count <= 0) continue;
      if (id === "Cityguard") {
        return { ok: false, error: "Cityguards stay behind to defend the walls." };
      }
      if (mission === "scout" && id !== "Scout") {
        return { ok: false, error: "Only Scouts may be sent on scouting missions." };
      }
      const have = params.city.army[id] ?? 0;
      if (count > have) {
        return { ok: false, error: `Not enough ${id} units (have ${have}).` };
      }
      cleaned[id] = count;
      totalSending += count;
    }
    if (mission === "scout" && (cleaned.Scout ?? 0) <= 0) {
      return { ok: false, error: "You need at least 1 Scout to scout a target." };
    }
    if (totalSending <= 0) {
      return { ok: false, error: "Select at least one unit to send." };
    }

    let targetName = "";
    let toX = 0;
    let toY = 0;

    if (params.targetType === "dungeon") {
      const dungeon = this.db.getDungeon(params.targetId);
      if (!dungeon) return { ok: false, error: "Dungeon not found." };
      if (dungeon.cleared) return { ok: false, error: "Dungeon is cleared and awaiting respawn." };
      targetName = dungeon.name;
      toX = dungeon.worldX;
      toY = dungeon.worldY;
    } else {
      const targetCity = this.db.getCity(params.targetId);
      if (!targetCity || targetCity.id === params.city.id) {
        return { ok: false, error: "Invalid target city." };
      }
      targetName = targetCity.name;
      toX = targetCity.worldX;
      toY = targetCity.worldY;
    }

    // Deduct marching troops from city
    for (const [id, count] of Object.entries(cleaned) as Array<[UnitId, number]>) {
      params.city.army[id] = (params.city.army[id] ?? 0) - count;
      if (params.city.army[id] === 0) delete params.city.army[id];
    }
    params.city.score = calculateCityScore(params.city);
    this.db.saveCity(params.city);

    const durationMs = calculateMarchDurationMs(params.city.worldX, params.city.worldY, toX, toY, cleaned);
    const march: MarchOrder = {
      id: createId("march"),
      worldId: params.city.worldId,
      sourceCityId: params.city.id,
      sourceCityName: params.city.name,
      ownerId: params.city.ownerId,
      targetType: params.targetType,
      targetId: params.targetId,
      targetName,
      units: cleaned,
      mission,
      phase: "outbound",
      departedAt: now,
      arrivesAt: now + durationMs,
      resolved: false,
    };
    this.db.saveMarch(march);
    this.broadcast(params.city.worldId, { type: "march_created", march });
    return { ok: true, march };
  }

  private lastAITickAt = 0;

  processScheduledEvents(now: number): void {
    const activeMarches = this.db.listActiveMarches();
    const touchedWorlds = new Set<string>();

    for (const march of activeMarches) {
      if (march.arrivesAt > now) continue;
      this.resolveMarch(march, now);
      touchedWorlds.add(march.worldId);
    }

    // Resolve finished build & recruit queues for human cities in real time
    const allWorldRows = this.db.db.prepare("SELECT id FROM worlds").all() as unknown as Array<{ id: string }>;
    for (const w of allWorldRows) {
      for (const city of this.db.listCitiesInWorld(w.id)) {
        const hasDueBuild = city.buildQueue?.some((q) => q.finishesAt <= now);
        const hasDueRecruit = city.recruitQueue?.some((q) => q.finishesAt <= now);
        if (hasDueBuild || hasDueRecruit) {
          applyOfflineProgress(city, now);
          city.score = calculateCityScore(city);
          this.db.saveCity(city);
          touchedWorlds.add(w.id);
        }
      }
    }

    // Run AI decisions and dungeon respawns every 12 seconds
    if (now - this.lastAITickAt >= 12000) {
      this.lastAITickAt = now;
      const worldIds = new Set<string>([DEFAULT_WORLD_ID]);
      for (const w of this.db.db.prepare("SELECT id FROM worlds").all() as unknown as Array<{ id: string }>) {
        worldIds.add(w.id);
      }

      for (const wid of worldIds) {
        const dungeons = this.db.listDungeonsInWorld(wid);
        for (const d of dungeons) {
          if (d.cleared && d.respawnAt && d.respawnAt <= now) {
            d.cleared = false;
            d.progress = 0;
            d.respawnAt = null;
            d.garrison = createDungeonGarrison(d.type, d.level);
            this.db.saveDungeon(wid, d);
            touchedWorlds.add(wid);
          }
        }
        const cities = this.db.listCitiesInWorld(wid);
        for (const city of cities) {
          if (!city.isAI) continue;
          const decision = runAITick(city, dungeons, now);
          this.db.saveCity(city);
          if (decision.action === "attack_dungeon" && decision.attackTargetDungeonId && decision.attackUnits) {
            this.launchMarch({
              city,
              targetType: "dungeon",
              targetId: decision.attackTargetDungeonId,
              units: decision.attackUnits,
              nowMs: now,
            });
          }
          if (decision.action !== "idle") touchedWorlds.add(wid);
        }
      }
    }

    for (const wid of touchedWorlds) {
      this.broadcast(wid, { type: "world_update" });
    }
  }

  private resolveMarch(march: MarchOrder, now: number): void {
    const sourceCity = this.db.getCity(march.sourceCityId);
    if (!sourceCity) {
      march.resolved = true;
      this.db.saveMarch(march);
      return;
    }
    applyOfflineProgress(sourceCity, now);

    // Returning soldiers arriving back home with plunder
    if (march.phase === "returning") {
      for (const [id, count] of Object.entries(march.units) as Array<[UnitId, number]>) {
        if (count > 0) {
          sourceCity.army[id] = (sourceCity.army[id] ?? 0) + count;
        }
      }
      if (march.loot) {
        const cap = calculateCityRates(sourceCity).storageCap;
        addResources(sourceCity.resources, march.loot, cap);
      }
      sourceCity.score = calculateCityScore(sourceCity);
      this.db.saveCity(sourceCity);
      march.resolved = true;
      this.db.saveMarch(march);
      this.broadcast(march.worldId, { type: "world_update" });
      return;
    }

    const tripDurationMs = Math.max(4000, march.arrivesAt - march.departedAt);
    const spawnReturnMarch = (
      survivingUnits: Partial<Record<UnitId, number>>,
      loot?: Partial<Record<string, number>>
    ) => {
      const total = Object.values(survivingUnits).reduce((s, n) => s + (n ?? 0), 0);
      if (total <= 0) return;
      const ret: MarchOrder = {
        id: createId("ret"),
        worldId: march.worldId,
        sourceCityId: march.sourceCityId,
        sourceCityName: march.sourceCityName,
        ownerId: march.ownerId,
        targetType: march.targetType,
        targetId: march.targetId,
        targetName: march.targetName,
        units: survivingUnits,
        mission: march.mission,
        phase: "returning",
        loot,
        departedAt: now,
        arrivesAt: now + tripDurationMs,
        resolved: false,
      };
      this.db.saveMarch(ret);
      this.broadcast(march.worldId, { type: "march_created", march: ret });
    };

    if (march.mission === "scout") {
      const scoutsSent = march.units.Scout ?? 0;
      const makeScoutSummary = (label: string, initial: number, surviving: number, units: Record<string, number>) => {
        const survivingUnits: Record<string, number> = surviving > 0 ? { Scout: surviving } : {};
        const losses: Record<string, number> = initial > surviving ? { Scout: initial - surviving } : {};
        return {
          label,
          initialTotal: initial,
          survivingTotal: surviving,
          lostTotal: Math.max(0, initial - surviving),
          initialUnits: { ...units },
          survivingUnits,
          losses,
          effectiveAttack: 0,
          effectiveDefense: 0,
        };
      };

      if (march.targetType === "dungeon") {
        const dungeon = this.db.getDungeon(march.targetId);
        if (!dungeon) {
          spawnReturnMarch(march.units);
          march.resolved = true;
          this.db.saveMarch(march);
          return;
        }
        const garrison: Record<string, number> = {};
        for (const [k, v] of Object.entries(dungeon.garrison)) {
          if (v && v > 0) garrison[k] = v;
        }
        const scoutIntel: ScoutIntel = {
          garrison,
          resources: { ...dungeon.loot },
          dungeonProgress: dungeon.cleared ? 100 : (dungeon.progress ?? 0),
          favoredClasses: DUNGEON_FAVORED_CLASSES[dungeon.type],
        };
        const report: BattleReport = {
          id: createId("rpt"),
          worldId: march.worldId,
          ownerId: march.ownerId,
          timestamp: now,
          reportType: "scout",
          targetType: "dungeon",
          targetId: dungeon.id,
          targetName: dungeon.name,
          attackerCityName: sourceCity.name,
          outcome: "victory",
          attacker: makeScoutSummary(sourceCity.name, scoutsSent, scoutsSent, { Scout: scoutsSent }),
          defender: makeScoutSummary(dungeon.name, 0, 0, {}),
          loot: {},
          dungeonProgress: scoutIntel.dungeonProgress,
          scoutIntel,
        };
        spawnReturnMarch({ Scout: scoutsSent });
        this.db.saveReport(report);
        march.resolved = true;
        this.db.saveMarch(march);
        this.broadcastBattleReport(march.worldId, report);
        return;
      }

      const targetCity = this.db.getCity(march.targetId);
      if (!targetCity) {
        spawnReturnMarch(march.units);
        march.resolved = true;
        this.db.saveMarch(march);
        return;
      }
      applyOfflineProgress(targetCity, now);
      const defendingScouts = targetCity.army.Scout ?? 0;
      const defendingGuards = targetCity.army.Cityguard ?? 0;
      const blockEnabled = Boolean(targetCity.blockScouts);
      const interceptPower = blockEnabled
        ? defendingScouts + Math.floor(defendingGuards / 3)
        : Math.floor(defendingScouts * 0.25);
      const lostScouts = Math.min(scoutsSent, interceptPower);
      const survivingScouts = Math.max(0, scoutsSent - lostScouts);
      const defenderScoutLosses = blockEnabled && defendingScouts > 0
        ? Math.min(defendingScouts, Math.floor(lostScouts * 0.5))
        : 0;
      if (defenderScoutLosses > 0) {
        targetCity.army.Scout = defendingScouts - defenderScoutLosses;
        if (targetCity.army.Scout === 0) delete targetCity.army.Scout;
        targetCity.score = calculateCityScore(targetCity);
        this.db.saveCity(targetCity);
      }
      const garrison: Record<string, number> = {};
      for (const [k, v] of Object.entries(targetCity.army)) {
        if (v && v > 0) garrison[k] = v;
      }
      const targetRates = calculateCityRates(targetCity);
      const scoutIntel: ScoutIntel = {
        garrison,
        resources: { ...targetCity.resources },
        buildingCount: targetRates.buildingCount,
        townHallLevel: targetRates.townHallLevel,
        score: targetCity.score,
      };
      const outcome: "victory" | "defeat" = survivingScouts > 0 ? "victory" : "defeat";
      const report: BattleReport = {
        id: createId("rpt"),
        worldId: march.worldId,
        ownerId: march.ownerId,
        defenderOwnerId: targetCity.ownerId,
        timestamp: now,
        reportType: "scout",
        targetType: "city",
        targetId: targetCity.id,
        targetName: targetCity.name,
        attackerCityName: sourceCity.name,
        outcome,
        attacker: makeScoutSummary(sourceCity.name, scoutsSent, survivingScouts, { Scout: scoutsSent }),
        defender: makeScoutSummary(
          targetCity.name,
          defendingScouts,
          defendingScouts - defenderScoutLosses,
          defendingScouts > 0 ? { Scout: defendingScouts } : {}
        ),
        loot: {},
        scoutIntel: outcome === "victory" ? scoutIntel : undefined,
      };
      if (survivingScouts > 0) {
        spawnReturnMarch({ Scout: survivingScouts });
      }
      this.db.saveReport(report);
      march.resolved = true;
      this.db.saveMarch(march);
      this.broadcastBattleReport(march.worldId, report);
      return;
    }

    if (march.targetType === "dungeon") {
      const dungeon = this.db.getDungeon(march.targetId);
      if (!dungeon || dungeon.cleared) {
        spawnReturnMarch(march.units);
        march.resolved = true;
        this.db.saveMarch(march);
        return;
      }

      const report = resolveDungeonBattle({
        reportId: createId("rpt"),
        worldId: march.worldId,
        ownerId: march.ownerId,
        attackerCityName: sourceCity.name,
        attackerArmy: march.units,
        dungeon,
        nowMs: now,
      });

      const survivors: Partial<Record<UnitId, number>> = {};
      for (const [id, count] of Object.entries(report.attacker.survivingUnits)) {
        if (count > 0) survivors[id as UnitId] = count;
      }

      if (report.outcome === "victory") {
        dungeon.progress = report.dungeonProgress ?? 100;
        if (dungeon.progress >= 100) {
          dungeon.cleared = true;
          dungeon.respawnAt = now + 90_000;
        }
        this.db.saveDungeon(march.worldId, dungeon);
        spawnReturnMarch(survivors, report.loot);
      } else {
        spawnReturnMarch(survivors);
      }

      sourceCity.score = calculateCityScore(sourceCity);
      this.db.saveCity(sourceCity);
      this.db.saveReport(report);
      march.resolved = true;
      this.db.saveMarch(march);
      this.broadcastBattleReport(march.worldId, report);
      return;
    }

    // PvP / vs AI city battle
    const targetCity = this.db.getCity(march.targetId);
    if (!targetCity) {
      march.resolved = true;
      this.db.saveMarch(march);
      return;
    }
    applyOfflineProgress(targetCity, now);

    const report = resolveCityBattle({
      reportId: createId("rpt"),
      worldId: march.worldId,
      ownerId: march.ownerId,
      defenderOwnerId: targetCity.ownerId,
      attackerCityName: sourceCity.name,
      attackerArmy: march.units,
      defenderCityName: targetCity.name,
      defenderArmy: targetCity.army,
      defenderResources: targetCity.resources,
      nowMs: now,
    });

    const atkSurvivors: Partial<Record<UnitId, number>> = {};
    for (const [id, count] of Object.entries(report.attacker.survivingUnits)) {
      if (count > 0) atkSurvivors[id as UnitId] = count;
    }
    // Update defender survivors
    targetCity.army = {};
    for (const [id, count] of Object.entries(report.defender.survivingUnits)) {
      if (count > 0) {
        targetCity.army[id as UnitId] = count;
      }
    }
    if (report.outcome === "victory") {
      targetCity.resources.wood = Math.max(0, targetCity.resources.wood - (report.loot.wood ?? 0));
      targetCity.resources.stone = Math.max(0, targetCity.resources.stone - (report.loot.stone ?? 0));
      targetCity.resources.iron = Math.max(0, targetCity.resources.iron - (report.loot.iron ?? 0));
      targetCity.resources.food = Math.max(0, targetCity.resources.food - (report.loot.food ?? 0));
      targetCity.resources.gold = Math.max(0, targetCity.resources.gold - (report.loot.gold ?? 0));
      spawnReturnMarch(atkSurvivors, report.loot);
    } else {
      spawnReturnMarch(atkSurvivors);
    }

    sourceCity.score = calculateCityScore(sourceCity);
    targetCity.score = calculateCityScore(targetCity);
    this.db.saveCity(sourceCity);
    this.db.saveCity(targetCity);
    this.db.saveReport(report);
    march.resolved = true;
    this.db.saveMarch(march);
    this.broadcastBattleReport(march.worldId, report);
  }

  postChat(worldId: string, authorId: string, authorName: string, text: string): ChatMessage {
    const msg: ChatMessage = {
      id: createId("msg"),
      worldId,
      authorId,
      authorName,
      text: text.trim().slice(0, 400),
      createdAt: Date.now(),
    };
    this.db.addChat(msg);
    this.broadcast(worldId, { type: "chat", message: msg });
    return msg;
  }
}
