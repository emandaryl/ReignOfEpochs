import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  BattleReport,
  ChatMessage,
  CityState,
  DungeonInstance,
  MarchOrder,
} from "@roe/core";

export interface UserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  created_at: number;
}

export interface WorldRow {
  id: string;
  name: string;
  mode: "multiplayer" | "singleplayer";
  owner_id: string | null;
  created_at: number;
}

export class GameDatabase {
  public readonly db: DatabaseSync;

  constructor(filePath?: string) {
    const target = filePath ?? resolve(process.cwd(), "data", "roe.sqlite");
    if (target !== ":memory:") {
      mkdirSync(dirname(target), { recursive: true });
    }
    this.db = new DatabaseSync(target);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS worlds (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        mode TEXT NOT NULL,
        owner_id TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cities (
        id TEXT PRIMARY KEY,
        world_id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        state_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS dungeons (
        id TEXT PRIMARY KEY,
        world_id TEXT NOT NULL,
        state_json TEXT NOT NULL,
        FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS marches (
        id TEXT PRIMARY KEY,
        world_id TEXT NOT NULL,
        arrives_at INTEGER NOT NULL,
        resolved INTEGER NOT NULL DEFAULT 0,
        state_json TEXT NOT NULL,
        FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        world_id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        defender_owner_id TEXT,
        created_at INTEGER NOT NULL,
        state_json TEXT NOT NULL,
        FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        world_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (world_id) REFERENCES worlds(id) ON DELETE CASCADE
      );
    `);
  }

  // --- Users & Sessions ---
  createUser(user: UserRow): void {
    this.db
      .prepare("INSERT INTO users (id, username, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(user.id, user.username, user.email.toLowerCase(), user.password_hash, user.created_at);
  }

  findUserByEmail(email: string): UserRow | undefined {
    return this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email.toLowerCase()) as UserRow | undefined;
  }

  findUserById(id: string): UserRow | undefined {
    return this.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  }

  createSession(token: string, userId: string, nowMs: number): void {
    this.db
      .prepare("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)")
      .run(token, userId, nowMs);
  }

  deleteSession(token: string): void {
    this.db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  }

  getUserByToken(token: string): UserRow | undefined {
    const maxAgeMs = 30 * 24 * 60 * 60 * 1000; // 30 days
    const row = this.db
      .prepare(
        `SELECT u.*, s.created_at as session_created_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`
      )
      .get(token) as (UserRow & { session_created_at: number }) | undefined;
    if (!row) return undefined;
    if (Date.now() - row.session_created_at > maxAgeMs) {
      this.deleteSession(token);
      return undefined;
    }
    return row;
  }

  // --- Worlds ---
  createWorld(world: WorldRow): void {
    this.db
      .prepare("INSERT INTO worlds (id, name, mode, owner_id, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(world.id, world.name, world.mode, world.owner_id, world.created_at);
  }

  getWorld(worldId: string): WorldRow | undefined {
    return this.db.prepare("SELECT * FROM worlds WHERE id = ?").get(worldId) as WorldRow | undefined;
  }

  listWorldsForUser(userId: string): WorldRow[] {
    return this.db
      .prepare("SELECT * FROM worlds WHERE mode = 'multiplayer' OR owner_id = ? ORDER BY created_at DESC")
      .all(userId) as unknown as WorldRow[];
  }

  // --- Cities ---
  saveCity(city: CityState): void {
    this.db
      .prepare(
        `INSERT INTO cities (id, world_id, owner_id, state_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
      )
      .run(city.id, city.worldId, city.ownerId, JSON.stringify(city), city.lastUpdatedAt);
  }

  getCity(cityId: string): CityState | undefined {
    const row = this.db.prepare("SELECT state_json FROM cities WHERE id = ?").get(cityId) as
      | { state_json: string }
      | undefined;
    return row ? (JSON.parse(row.state_json) as CityState) : undefined;
  }

  listCitiesInWorld(worldId: string): CityState[] {
    const rows = this.db
      .prepare("SELECT state_json FROM cities WHERE world_id = ?")
      .all(worldId) as unknown as Array<{ state_json: string }>;
    return rows.map((r) => JSON.parse(r.state_json) as CityState);
  }

  findCityByOwner(worldId: string, ownerId: string): CityState | undefined {
    const row = this.db
      .prepare("SELECT state_json FROM cities WHERE world_id = ? AND owner_id = ? LIMIT 1")
      .get(worldId, ownerId) as { state_json: string } | undefined;
    return row ? (JSON.parse(row.state_json) as CityState) : undefined;
  }

  // --- Dungeons ---
  saveDungeon(worldId: string, dungeon: DungeonInstance): void {
    this.db
      .prepare(
        `INSERT INTO dungeons (id, world_id, state_json)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json`
      )
      .run(dungeon.id, worldId, JSON.stringify(dungeon));
  }

  getDungeon(dungeonId: string): DungeonInstance | undefined {
    const row = this.db.prepare("SELECT state_json FROM dungeons WHERE id = ?").get(dungeonId) as
      | { state_json: string }
      | undefined;
    return row ? (JSON.parse(row.state_json) as DungeonInstance) : undefined;
  }

  listDungeonsInWorld(worldId: string): DungeonInstance[] {
    const rows = this.db
      .prepare("SELECT state_json FROM dungeons WHERE world_id = ?")
      .all(worldId) as unknown as Array<{ state_json: string }>;
    return rows.map((r) => JSON.parse(r.state_json) as DungeonInstance);
  }

  // --- Marches ---
  saveMarch(march: MarchOrder): void {
    this.db
      .prepare(
        `INSERT INTO marches (id, world_id, arrives_at, resolved, state_json)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET resolved = excluded.resolved, state_json = excluded.state_json`
      )
      .run(march.id, march.worldId, march.arrivesAt, march.resolved ? 1 : 0, JSON.stringify(march));
  }

  listActiveMarches(worldId?: string): MarchOrder[] {
    const rows = worldId
      ? (this.db
          .prepare("SELECT state_json FROM marches WHERE world_id = ? AND resolved = 0 ORDER BY arrives_at ASC")
          .all(worldId) as unknown as Array<{ state_json: string }>)
      : (this.db
          .prepare("SELECT state_json FROM marches WHERE resolved = 0 ORDER BY arrives_at ASC")
          .all() as unknown as Array<{ state_json: string }>);
    return rows.map((r) => JSON.parse(r.state_json) as MarchOrder);
  }

  // --- Reports ---
  saveReport(report: BattleReport): void {
    this.db
      .prepare(
        `INSERT INTO reports (id, world_id, owner_id, defender_owner_id, created_at, state_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        report.id,
        report.worldId,
        report.ownerId,
        report.defenderOwnerId ?? null,
        report.timestamp,
        JSON.stringify(report)
      );
  }

  listReportsForUser(worldId: string, userId: string, limit = 30): BattleReport[] {
    const rows = this.db
      .prepare(
        `SELECT state_json FROM reports
         WHERE world_id = ? AND (owner_id = ? OR defender_owner_id = ?)
         ORDER BY created_at DESC LIMIT ?`
      )
      .all(worldId, userId, userId, limit) as unknown as Array<{ state_json: string }>;
    return rows.map((r) => JSON.parse(r.state_json) as BattleReport);
  }

  // --- Chat ---
  addChat(msg: ChatMessage): void {
    this.db
      .prepare(
        `INSERT INTO chat_messages (id, world_id, author_id, author_name, text, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(msg.id, msg.worldId, msg.authorId, msg.authorName, msg.text, msg.createdAt);
  }

  listChat(worldId: string, limit = 50): ChatMessage[] {
    const rows = this.db
      .prepare(
        `SELECT id, world_id as worldId, author_id as authorId, author_name as authorName, text, created_at as createdAt
         FROM chat_messages WHERE world_id = ? ORDER BY created_at DESC LIMIT ?`
      )
      .all(worldId, limit) as unknown as ChatMessage[];
    return rows.reverse();
  }
}
