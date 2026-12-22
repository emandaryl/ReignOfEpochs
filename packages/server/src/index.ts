import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import Fastify from "fastify";
import { z } from "zod";
import {
  applyOfflineProgress,
  buildOnTile,
  BUILDING_TYPES,
  calculateCityRates,
  demolishTile,
  recruitUnits,
  RESEARCH_IDS,
  UNIT_IDS,
  upgradeResearch,
  upgradeTile,
  type BuildingType,
  type ResearchId,
  type UnitId,
} from "@lou/core";
import { createId, createSessionToken, hashPassword, verifyPassword } from "./auth.js";
import { GameDatabase, type UserRow } from "./db.js";
import { DEFAULT_WORLD_ID, WorldEngine } from "./engine.js";

const PORT = Number(process.env.PORT ?? 3001);
const db = new GameDatabase();
const engine = new WorldEngine(db);
engine.start();

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: true,
  credentials: true,
});
await app.register(websocket);

function getAuthedUser(authHeader?: string): UserRow | undefined {
  if (!authHeader) return undefined;
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : authHeader;
  if (!token) return undefined;
  return db.getUserByToken(token);
}

app.get("/api/health", async () => ({ ok: true, serverTime: Date.now() }));

// --- Auth ---
app.post("/api/auth/register", async (req, reply) => {
  const schema = z.object({
    username: z.string().min(2).max(24),
    email: z.string().email(),
    password: z.string().min(6).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: "Invalid registration details." });
  }
  const { username, email, password } = parsed.data;
  if (db.findUserByEmail(email)) {
    return reply.code(409).send({ error: "Email is already registered." });
  }
  const now = Date.now();
  const user: UserRow = {
    id: createId("usr"),
    username,
    email: email.toLowerCase(),
    password_hash: hashPassword(password),
    created_at: now,
  };
  try {
    db.createUser(user);
  } catch {
    return reply.code(409).send({ error: "Username is already taken." });
  }
  const token = createSessionToken();
  db.createSession(token, user.id, now);
  engine.ensureUserCity(DEFAULT_WORLD_ID, user.id, user.username);
  return { token, user: { id: user.id, username: user.username, email: user.email } };
});

app.post("/api/auth/login", async (req, reply) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: "Invalid login credentials." });
  }
  const user = db.findUserByEmail(parsed.data.email);
  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return reply.code(401).send({ error: "Incorrect email or password." });
  }
  const token = createSessionToken();
  db.createSession(token, user.id, Date.now());
  engine.ensureUserCity(DEFAULT_WORLD_ID, user.id, user.username);
  return { token, user: { id: user.id, username: user.username, email: user.email } };
});

app.get("/api/auth/me", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  return {
    user: { id: user.id, username: user.username, email: user.email },
    worlds: db.listWorldsForUser(user.id),
  };
});

// --- Worlds ---
app.post("/api/worlds/singleplayer", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const schema = z.object({ difficulty: z.enum(["easy", "normal", "hard"]).default("normal") });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return reply.code(400).send({ error: "Invalid difficulty." });
  const created = engine.createSinglePlayerWorld(user.id, user.username, parsed.data.difficulty);
  return {
    worldId: created.worldId,
    city: created.city,
    rates: calculateCityRates(created.city),
    snapshot: engine.getSnapshot(created.worldId, user.id),
  };
});

app.get("/api/worlds/:worldId/state", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const { worldId } = req.params as { worldId: string };
  const world = db.getWorld(worldId);
  if (!world) return reply.code(404).send({ error: "World not found." });

  const city = engine.ensureUserCity(worldId, user.id, user.username);
  const { rates, elapsedMs } = applyOfflineProgress(city, Date.now());
  db.saveCity(city);
  return {
    serverTime: Date.now(),
    offlineElapsedMs: elapsedMs,
    city,
    rates,
    snapshot: engine.getSnapshot(worldId, user.id),
  };
});

// --- City Actions ---
app.post("/api/worlds/:worldId/city/build", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const { worldId } = req.params as { worldId: string };
  const schema = z.object({
    x: z.number().int(),
    y: z.number().int(),
    buildingType: z.enum(BUILDING_TYPES as [BuildingType, ...BuildingType[]]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid build request." });

  const city = engine.ensureUserCity(worldId, user.id, user.username);
  const res = buildOnTile(city, parsed.data.x, parsed.data.y, parsed.data.buildingType, Date.now());
  if (!res.ok) return reply.code(400).send({ error: res.error });
  db.saveCity(city);
  engine.broadcast(worldId, { type: "world_update" });
  return { city, rates: calculateCityRates(city) };
});

app.post("/api/worlds/:worldId/city/upgrade", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const { worldId } = req.params as { worldId: string };
  const schema = z.object({ x: z.number().int(), y: z.number().int() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid upgrade request." });

  const city = engine.ensureUserCity(worldId, user.id, user.username);
  const res = upgradeTile(city, parsed.data.x, parsed.data.y, Date.now());
  if (!res.ok) return reply.code(400).send({ error: res.error });
  db.saveCity(city);
  engine.broadcast(worldId, { type: "world_update" });
  return { city, rates: calculateCityRates(city) };
});

app.post("/api/worlds/:worldId/city/demolish", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const { worldId } = req.params as { worldId: string };
  const schema = z.object({ x: z.number().int(), y: z.number().int() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid demolish request." });

  const city = engine.ensureUserCity(worldId, user.id, user.username);
  const res = demolishTile(city, parsed.data.x, parsed.data.y, Date.now());
  if (!res.ok) return reply.code(400).send({ error: res.error });
  db.saveCity(city);
  engine.broadcast(worldId, { type: "world_update" });
  return { city, rates: calculateCityRates(city) };
});

app.post("/api/worlds/:worldId/city/research", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const { worldId } = req.params as { worldId: string };
  const schema = z.object({
    researchId: z.enum(RESEARCH_IDS as [ResearchId, ...ResearchId[]]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid research request." });

  const city = engine.ensureUserCity(worldId, user.id, user.username);
  const res = upgradeResearch(city, parsed.data.researchId, Date.now());
  if (!res.ok) return reply.code(400).send({ error: res.error });
  db.saveCity(city);
  return { city, rates: calculateCityRates(city) };
});

app.post("/api/worlds/:worldId/city/recruit", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const { worldId } = req.params as { worldId: string };
  const schema = z.object({
    unitId: z.enum(UNIT_IDS as [UnitId, ...UnitId[]]),
    quantity: z.number().int().min(1).max(10000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid recruitment request." });

  const city = engine.ensureUserCity(worldId, user.id, user.username);
  const res = recruitUnits(city, parsed.data.unitId, parsed.data.quantity, Date.now());
  if (!res.ok) return reply.code(400).send({ error: res.error });
  db.saveCity(city);
  engine.broadcast(worldId, { type: "world_update" });
  return { city, rates: calculateCityRates(city) };
});

// --- Marches (Dungeon Combat & PvP) ---
app.post("/api/worlds/:worldId/marches", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const { worldId } = req.params as { worldId: string };
  const schema = z.object({
    targetType: z.enum(["dungeon", "city"]),
    targetId: z.string().min(1),
    units: z.record(z.string(), z.number().int().min(0)),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid march request." });

  const city = engine.ensureUserCity(worldId, user.id, user.username);
  const res = engine.launchMarch({
    city,
    targetType: parsed.data.targetType,
    targetId: parsed.data.targetId,
    units: parsed.data.units as Partial<Record<UnitId, number>>,
    nowMs: Date.now(),
  });
  if (!res.ok) return reply.code(400).send({ error: res.error });
  return {
    march: res.march,
    city,
    rates: calculateCityRates(city),
    snapshot: engine.getSnapshot(worldId, user.id),
  };
});

// --- Chat ---
app.post("/api/worlds/:worldId/chat", async (req, reply) => {
  const user = getAuthedUser(req.headers.authorization);
  if (!user) return reply.code(401).send({ error: "Unauthorized" });
  const { worldId } = req.params as { worldId: string };
  const schema = z.object({ text: z.string().min(1).max(400) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ error: "Message cannot be empty." });

  const msg = engine.postChat(worldId, user.id, user.username, parsed.data.text);
  return { message: msg };
});

// --- WebSocket real-time sync ---
app.get("/ws/:worldId", { websocket: true }, (socket, req) => {
  const { worldId } = req.params as { worldId: string };
  const url = new URL(req.url, "http://localhost");
  const token = url.searchParams.get("token") ?? "";
  const user = db.getUserByToken(token);
  if (!user) {
    socket.close(1008, "Unauthorized");
    return;
  }

  const unsubscribe = engine.subscribe(worldId, (event) => {
    try {
      socket.send(JSON.stringify(event));
    } catch {
      // socket closed
    }
  });

  socket.on("message", (raw: Buffer) => {
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; text?: string };
      if (msg.type === "chat" && typeof msg.text === "string" && msg.text.trim()) {
        engine.postChat(worldId, user.id, user.username, msg.text);
      }
    } catch {
      // ignore malformed messages
    }
  });

  socket.on("close", () => {
    unsubscribe();
  });
});

app.addHook("onClose", async () => {
  engine.stop();
});

await app.listen({ port: PORT, host: "0.0.0.0" });
console.log(`LordOfUltima-Redo server running at http://localhost:${PORT}`);
