import type {
  AIDifficulty,
  BuildingType,
  ChatMessage,
  CityRates,
  CityState,
  MarchMission,
  MarchOrder,
  ResearchId,
  UnitId,
  WorldSnapshot,
} from "@roe/core";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
}

export interface WorldSummary {
  id: string;
  name: string;
  mode: "multiplayer" | "singleplayer";
  owner_id: string | null;
  created_at: number;
}

export interface WorldStateResponse {
  serverTime: number;
  offlineElapsedMs: number;
  city: CityState;
  rates: CityRates;
  snapshot: WorldSnapshot;
}

const TOKEN_KEY = "roe_auth_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  register: (username: string, email: string, password: string) =>
    apiFetch<{ token: string; user: AuthUser }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    }),
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  me: () => apiFetch<{ user: AuthUser; worlds: WorldSummary[] }>("/api/auth/me"),
  createSinglePlayer: (difficulty: AIDifficulty) =>
    apiFetch<{ worldId: string; city: CityState; rates: CityRates; snapshot: WorldSnapshot }>(
      "/api/worlds/singleplayer",
      { method: "POST", body: JSON.stringify({ difficulty }) }
    ),
  getWorldState: (worldId: string) =>
    apiFetch<WorldStateResponse>(`/api/worlds/${worldId}/state`),
  build: (worldId: string, x: number, y: number, buildingType: BuildingType) =>
    apiFetch<{ city: CityState; rates: CityRates }>(`/api/worlds/${worldId}/city/build`, {
      method: "POST",
      body: JSON.stringify({ x, y, buildingType }),
    }),
  upgrade: (worldId: string, x: number, y: number) =>
    apiFetch<{ city: CityState; rates: CityRates }>(`/api/worlds/${worldId}/city/upgrade`, {
      method: "POST",
      body: JSON.stringify({ x, y }),
    }),
  demolish: (worldId: string, x: number, y: number) =>
    apiFetch<{ city: CityState; rates: CityRates }>(`/api/worlds/${worldId}/city/demolish`, {
      method: "POST",
      body: JSON.stringify({ x, y }),
    }),
  research: (worldId: string, researchId: ResearchId) =>
    apiFetch<{ city: CityState; rates: CityRates }>(`/api/worlds/${worldId}/city/research`, {
      method: "POST",
      body: JSON.stringify({ researchId }),
    }),
  recruit: (worldId: string, unitId: UnitId, quantity: number) =>
    apiFetch<{ city: CityState; rates: CityRates }>(`/api/worlds/${worldId}/city/recruit`, {
      method: "POST",
      body: JSON.stringify({ unitId, quantity }),
    }),
  cancelBuild: (worldId: string, orderId: string) =>
    apiFetch<{ city: CityState; rates: CityRates }>(`/api/worlds/${worldId}/city/build/cancel`, {
      method: "POST",
      body: JSON.stringify({ orderId }),
    }),
  cancelRecruit: (worldId: string, orderId: string) =>
    apiFetch<{ city: CityState; rates: CityRates }>(`/api/worlds/${worldId}/city/recruit/cancel`, {
      method: "POST",
      body: JSON.stringify({ orderId }),
    }),
  setBlockScouts: (worldId: string, enabled: boolean) =>
    apiFetch<{ city: CityState; rates: CityRates }>(`/api/worlds/${worldId}/city/scout-defense`, {
      method: "POST",
      body: JSON.stringify({ enabled }),
    }),
  launchMarch: (
    worldId: string,
    targetType: "dungeon" | "city",
    targetId: string,
    units: Partial<Record<UnitId, number>>,
    mission: MarchMission = "attack"
  ) =>
    apiFetch<{ march: MarchOrder; city: CityState; rates: CityRates; snapshot: WorldSnapshot }>(
      `/api/worlds/${worldId}/marches`,
      { method: "POST", body: JSON.stringify({ targetType, targetId, units, mission }) }
    ),
  sendChat: (worldId: string, text: string) =>
    apiFetch<{ message: ChatMessage }>(`/api/worlds/${worldId}/chat`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
};
