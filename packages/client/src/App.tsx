import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BUILDING_DEFINITIONS,
  BUILDING_TYPES,
  getTileBonusPercent,
  getTownHallBuildingLimit,
  hasBuilding,
  NATURAL_RESOURCE_BONUSES,
  RESEARCH_DEFINITIONS,
  RESEARCH_IDS,
  UNIT_DEFINITIONS,
  UNIT_IDS,
  type AIDifficulty,
  type BuildingType,
  type CityRates,
  type CityState,
  type ResourceBag,
  type UnitId,
  type WorldSnapshot,
} from "@roe/core";
import { api, getStoredToken, setStoredToken, type AuthUser, type WorldSummary } from "./api.js";
import CityCanvas from "./game/CityCanvas.js";
import WorldMapCanvas from "./game/WorldMapCanvas.js";

type Tab = "city" | "research" | "army" | "world" | "reports";

const BUILDING_PORTRAITS: Partial<Record<BuildingType, string>> = {
  BUILDING_TOWNHALL: "/assets/bldg_townhall.jpg",
  BUILDING_WOODCUTTER: "/assets/bldg_woodcutter.jpg",
  BUILDING_QUARRY: "/assets/bldg_quarry.jpg",
  BUILDING_IRONMINE: "/assets/bldg_ironmine.jpg",
  BUILDING_FARM: "/assets/bldg_farm.jpg",
  BUILDING_BARRACK: "/assets/bldg_barracks.jpg",
};

const RESEARCH_ICONS: Record<string, string> = {
  Wood: "/assets/research_wood.jpg",
  Stone: "/assets/research_stone.jpg",
  Iron: "/assets/research_iron.jpg",
  Food: "/assets/research_food.jpg",
  Gold: "/assets/research_gold.jpg",
};

function fmt(n: number): string {
  return Math.floor(n).toLocaleString();
}

function fmtCost(cost: Partial<ResourceBag>): string {
  const parts: string[] = [];
  if (cost.wood) parts.push(`${fmt(cost.wood)} Wood`);
  if (cost.stone) parts.push(`${fmt(cost.stone)} Stone`);
  if (cost.iron) parts.push(`${fmt(cost.iron)} Iron`);
  if (cost.food) parts.push(`${fmt(cost.food)} Food`);
  if (cost.gold) parts.push(`${fmt(cost.gold)} Gold`);
  if (cost.research) parts.push(`${fmt(cost.research)} RP`);
  return parts.length ? parts.join(" · ") : "Free";
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [activeWorldId, setActiveWorldId] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [city, setCity] = useState<CityState | null>(null);
  const [rates, setRates] = useState<CityRates | null>(null);
  const [snapshot, setSnapshot] = useState<WorldSnapshot | null>(null);
  const [displayRes, setDisplayRes] = useState<ResourceBag | null>(null);
  const [syncTime, setSyncTime] = useState<number>(Date.now());

  const [tab, setTab] = useState<Tab>("city");
  const [selected, setSelected] = useState<{ x: number; y: number } | null>(null);
  const [recruitQty, setRecruitQty] = useState<Record<string, number>>({});
  const [marchDraft, setMarchDraft] = useState<Record<string, number>>({});
  const [worldTarget, setWorldTarget] = useState<{ type: "dungeon" | "city"; id: string } | null>(null);
  const [chatText, setChatText] = useState("");
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3600);
  }, []);

  const refreshWorld = useCallback(
    async (worldId: string) => {
      const state = await api.getWorldState(worldId);
      setCity(state.city);
      setRates(state.rates);
      setSnapshot(state.snapshot);
      setDisplayRes(state.city.resources);
      setSyncTime(Date.now());
      if (state.offlineElapsedMs > 15_000) {
        const mins = Math.round(state.offlineElapsedMs / 60_000);
        if (mins >= 1) {
          notify(`Welcome back! Accrued ${mins} min of offline production.`);
        }
      }
    },
    [notify]
  );

  // Restore session on mount
  useEffect(() => {
    if (!getStoredToken()) return;
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setWorlds(res.worlds);
      })
      .catch(() => {
        setStoredToken(null);
      });
  }, []);

  // Connect WebSocket for live sync (marches, battle reports, AI ticks, chat)
  useEffect(() => {
    if (!activeWorldId || !user) return;
    const token = getStoredToken();
    if (!token) return;

    void refreshWorld(activeWorldId);

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/${activeWorldId}?token=${token}`);
    wsRef.current = ws;

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data as string) as { type: string; report?: { outcome: string; targetName: string }; message?: WorldSnapshot["chat"][number] };
        if (msg.type === "chat" && msg.message) {
          setSnapshot((prev) =>
            prev ? { ...prev, chat: [...prev.chat.slice(-49), msg.message!] } : prev
          );
        } else if (msg.type === "battle_report") {
          if (msg.report) {
            notify(`Battle ${msg.report.outcome.toUpperCase()}: ${msg.report.targetName}`);
          }
          void refreshWorld(activeWorldId);
        } else if (msg.type === "world_update" || msg.type === "march_created") {
          void refreshWorld(activeWorldId);
        }
      } catch {
        // ignore
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [activeWorldId, user, refreshWorld, notify]);

  // Smooth client-side resource interpolation between server syncs
  useEffect(() => {
    if (!city || !rates) return;
    const id = window.setInterval(() => {
      const elapsedMin = ((Date.now() - syncTime) / 60000) * (city.speedMultiplier || 1);
      const cap = rates.storageCap;
      setDisplayRes({
        wood: Math.min(cap, city.resources.wood + rates.perMinute.wood * elapsedMin),
        stone: Math.min(cap, city.resources.stone + rates.perMinute.stone * elapsedMin),
        iron: Math.min(cap, city.resources.iron + rates.perMinute.iron * elapsedMin),
        food: Math.max(0, Math.min(cap, city.resources.food + rates.perMinute.food * elapsedMin)),
        gold: Math.max(0, city.resources.gold + rates.perMinute.gold * elapsedMin),
        research: Math.max(0, city.resources.research + rates.perMinute.research * elapsedMin),
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [city, rates, syncTime]);

  const applyCityUpdate = (nextCity: CityState, nextRates: CityRates) => {
    setCity(nextCity);
    setRates(nextRates);
    setDisplayRes(nextCity.resources);
    setSyncTime(Date.now());
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res =
        authMode === "register"
          ? await api.register(username.trim(), email.trim(), password)
          : await api.login(email.trim(), password);
      setStoredToken(res.token);
      setUser(res.user);
      const me = await api.me();
      setWorlds(me.worlds);
    } catch (err) {
      setAuthError((err as Error).message);
    }
  };

  const handleStartSinglePlayer = async (difficulty: AIDifficulty) => {
    try {
      const created = await api.createSinglePlayer(difficulty);
      const me = await api.me();
      setWorlds(me.worlds);
      setActiveWorldId(created.worldId);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const selectedTile = useMemo(() => {
    if (!city || !selected) return null;
    return city.tiles[selected.y]?.[selected.x] ?? null;
  }, [city, selected]);

  // --- Auth / World Picker Screens ---
  if (!user) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <h1>Reign of Epochs</h1>
          <p className="subtitle">
            Modern open-source city-builder, dungeon combat, AI skirmishes &amp; multiplayer realms.
          </p>
          <div className="auth-tabs">
            <button
              className={authMode === "register" ? "active" : ""}
              onClick={() => setAuthMode("register")}
            >
              Create Account
            </button>
            <button
              className={authMode === "login" ? "active" : ""}
              onClick={() => setAuthMode("login")}
            >
              Sign In
            </button>
          </div>
          <form className="auth-form" onSubmit={handleAuth}>
            {authMode === "register" && (
              <label>
                Commander Name
                <input id="auth-username" name="username" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={2} />
              </label>
            )}
            <label>
              Email
              <input id="auth-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label>
              Password
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={authMode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </label>
            {authError && <p style={{ color: "var(--danger)", margin: 0, fontSize: 13 }}>{authError}</p>}
            <button type="submit" className="primary">
              {authMode === "register" ? "Enter the Realm" : "Sign In"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!activeWorldId || !city || !rates || !snapshot || !displayRes) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <h1>Welcome, {user.username}</h1>
          <p className="subtitle">Choose a multiplayer realm or start a single-player world against AI lords.</p>

          <div className="mode-grid">
            <button
              className="primary"
              onClick={() => setActiveWorldId("world-realm-1")}
            >
              Join Shared Multiplayer Realm
            </button>

            <div className="card">
              <h4>New Single-Player vs AI</h4>
              <p>3 AI opponents expand, recruit, and raid dungeons alongside you (3x speed).</p>
              <div style={{ display: "flex", gap: 8 }}>
                <button style={{ flex: 1 }} onClick={() => void handleStartSinglePlayer("easy")}>Easy</button>
                <button style={{ flex: 1 }} onClick={() => void handleStartSinglePlayer("normal")}>Normal</button>
                <button style={{ flex: 1 }} onClick={() => void handleStartSinglePlayer("hard")}>Hard</button>
              </div>
            </div>

            {worlds.filter((w) => w.mode === "singleplayer").length > 0 && (
              <div className="card">
                <h4>Saved Realms</h4>
                {worlds
                  .filter((w) => w.mode === "singleplayer")
                  .map((w) => (
                    <button key={w.id} onClick={() => setActiveWorldId(w.id)}>
                      Resume: {w.name}
                    </button>
                  ))}
              </div>
            )}

            <button
              onClick={() => {
                setStoredToken(null);
                setUser(null);
                setActiveWorldId(null);
              }}
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const buildingLimit = getTownHallBuildingLimit(rates.townHallLevel);

  const handleBuild = async (buildingType: BuildingType) => {
    if (!selected) return;
    try {
      const res = await api.build(activeWorldId, selected.x, selected.y, buildingType);
      applyCityUpdate(res.city, res.rates);
      notify(`Built ${BUILDING_DEFINITIONS[buildingType].name}`);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleUpgrade = async () => {
    if (!selected) return;
    try {
      const res = await api.upgrade(activeWorldId, selected.x, selected.y);
      applyCityUpdate(res.city, res.rates);
      notify("Building upgraded!");
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleDemolish = async () => {
    if (!selected) return;
    try {
      const res = await api.demolish(activeWorldId, selected.x, selected.y);
      applyCityUpdate(res.city, res.rates);
      notify("Building demolished (40% refunded).");
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleResearch = async (researchId: (typeof RESEARCH_IDS)[number]) => {
    try {
      const res = await api.research(activeWorldId, researchId);
      applyCityUpdate(res.city, res.rates);
      notify(`Completed ${RESEARCH_DEFINITIONS[researchId].name} upgrade!`);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleRecruit = async (unitId: UnitId) => {
    const qty = Math.max(1, Math.floor(recruitQty[unitId] ?? 5));
    try {
      const res = await api.recruit(activeWorldId, unitId, qty);
      applyCityUpdate(res.city, res.rates);
      notify(`Recruited ${qty} ${UNIT_DEFINITIONS[unitId].name}`);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleAttack = async (targetType: "dungeon" | "city", targetId: string) => {
    const units: Partial<Record<UnitId, number>> = {};
    for (const uid of UNIT_IDS) {
      if (uid === "Cityguard") continue;
      const val = Math.floor(marchDraft[uid] ?? 0);
      if (val > 0) units[uid] = val;
    }
    try {
      const res = await api.launchMarch(activeWorldId, targetType, targetId, units);
      applyCityUpdate(res.city, res.rates);
      setSnapshot(res.snapshot);
      setMarchDraft({});
      notify(`Army marching to ${res.march.targetName}!`);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    try {
      await api.sendChat(activeWorldId, chatText.trim());
      setChatText("");
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const resEntries: Array<{ label: string; val: number; rate: number; cap?: number }> = [
    { label: "Wood", val: displayRes.wood, rate: rates.perMinute.wood, cap: rates.storageCap },
    { label: "Stone", val: displayRes.stone, rate: rates.perMinute.stone, cap: rates.storageCap },
    { label: "Iron", val: displayRes.iron, rate: rates.perMinute.iron, cap: rates.storageCap },
    { label: "Food", val: displayRes.food, rate: rates.perMinute.food, cap: rates.storageCap },
    { label: "Gold", val: displayRes.gold, rate: rates.perMinute.gold },
    { label: "RP", val: displayRes.research, rate: rates.perMinute.research },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-title">Reign of Epochs</span>
          <span className="badge">{city.name}</span>
          <span className="badge">Score {fmt(city.score)}</span>
        </div>
        <div className="resource-bar">
          {resEntries.map((r) => (
            <div className="res-pill" key={r.label} title={r.cap ? `Cap: ${fmt(r.cap)}` : undefined}>
              <span className="res-label">{r.label}</span>
              <strong>{fmt(r.val)}</strong>
              <span className={`rate ${r.rate < 0 ? "neg" : ""}`}>
                {r.rate >= 0 ? "+" : ""}
                {Math.round(r.rate)}/m
              </span>
            </div>
          ))}
        </div>
        <button onClick={() => setActiveWorldId(null)}>Worlds</button>
      </header>

      <nav className="nav-tabs">
        <button className={tab === "city" ? "active" : ""} onClick={() => setTab("city")}>
          City ({rates.buildingCount}/{buildingLimit})
        </button>
        <button className={tab === "army" ? "active" : ""} onClick={() => setTab("army")}>
          Recruit &amp; Army
        </button>
        <button className={tab === "research" ? "active" : ""} onClick={() => setTab("research")}>
          Research
        </button>
        <button className={tab === "world" ? "active" : ""} onClick={() => setTab("world")}>
          Dungeons &amp; World ({snapshot.marches.length})
        </button>
        <button className={tab === "reports" ? "active" : ""} onClick={() => setTab("reports")}>
          Reports ({snapshot.reports.length})
        </button>
        {toast && <div className={`toast ${toast.isError ? "error" : ""}`}>{toast.text}</div>}
      </nav>

      <main className="workspace">
        {tab === "city" && (
          <>
            <section className="canvas-pane">
              <CityCanvas
                city={city}
                selected={selected}
                onSelect={(x, y) => setSelected({ x, y })}
              />
              <div className="canvas-hint">Click tile to build/upgrade · Drag to pan · Scroll to zoom</div>
            </section>
            <aside className="sidebar">
              <div className="sidebar-scroll">
                {!selectedTile ? (
                  <div className="card">
                    <h3>City Overview</h3>
                    <p>
                      Select any tile on the 19×19 grid to construct buildings or inspect production bonuses.
                      Place Woodcutters next to Forests (+50% / +40%), Quarries near Stone, Iron Mines near Iron,
                      and Farms near Fields/Water!
                    </p>
                  </div>
                ) : selectedTile.type === "EMPTY" ? (
                  <div className="card">
                    <h3>
                      Build on ({selectedTile.x}, {selectedTile.y})
                    </h3>
                    <p>Choose a structure to construct (limit {rates.buildingCount}/{buildingLimit}).</p>
                    <div className="build-list">
                      {BUILDING_TYPES.filter((t) => t !== "BUILDING_TOWNHALL").map((bt) => {
                        const def = BUILDING_DEFINITIONS[bt];
                        const portrait = BUILDING_PORTRAITS[bt];
                        return (
                          <button key={bt} className="build-item" onClick={() => void handleBuild(bt)}>
                            {portrait && <img src={portrait} alt={def.name} className="bldg-thumb" />}
                            <div className="row-between">
                              <strong>{def.name}</strong>
                            </div>
                            <span className="meta">{fmtCost(def.costs[1])}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : selectedTile.type.startsWith("RESSOURCE_") ? (
                  <div className="card">
                    <h3>
                      {NATURAL_RESOURCE_BONUSES[selectedTile.type as keyof typeof NATURAL_RESOURCE_BONUSES]?.name}
                    </h3>
                    <p>
                      Natural deposit at ({selectedTile.x}, {selectedTile.y}). Build matching gathering structures
                      orthogonally adjacent for +50% first bonus and +40% per additional node.
                    </p>
                  </div>
                ) : (
                  (() => {
                    const def = BUILDING_DEFINITIONS[selectedTile.type as BuildingType];
                    const nextCost = def.costs[selectedTile.level + 1];
                    const bonusPct = getTileBonusPercent(city.tiles, selectedTile);
                    const portrait = BUILDING_PORTRAITS[def.type];
                    return (
                      <div className="card">
                        <div className="row-between">
                          <h3>{def.name}</h3>
                          <span className="badge">Lv. {selectedTile.level}</span>
                        </div>
                        {portrait && <img src={portrait} alt={def.name} className="bldg-medallion" />}
                        <p>{def.description}</p>
                        <div className="cost-row">
                          <span>Efficiency: <strong>{bonusPct}%</strong></span>
                          <span>Score: <strong>{def.score[selectedTile.level] ?? 0}</strong></span>
                        </div>
                        {nextCost ? (
                          <>
                            <p>Next level cost: {fmtCost(nextCost)}</p>
                            <button className="primary" onClick={() => void handleUpgrade()}>
                              Upgrade to Lv. {selectedTile.level + 1}
                            </button>
                          </>
                        ) : (
                          <p>Max level reached.</p>
                        )}
                        {def.type !== "BUILDING_TOWNHALL" && (
                          <button className="danger" onClick={() => void handleDemolish()}>
                            Demolish (40% refund)
                          </button>
                        )}
                      </div>
                    );
                  })()
                )}
              </div>

              <div className="chat-box">
                <div className="chat-messages">
                  {snapshot.chat.length === 0 ? (
                    <span style={{ color: "var(--muted)" }}>No messages yet. Say hello!</span>
                  ) : (
                    snapshot.chat.map((m) => (
                      <div key={m.id}>
                        <span className="author">{m.authorName}:</span> {m.text}
                      </div>
                    ))
                  )}
                </div>
                <form className="chat-form" onSubmit={handleChat}>
                  <input
                    id="realm-chat-input"
                    name="chat"
                    placeholder="Realm chat..."
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                  />
                  <button type="submit">Send</button>
                </form>
              </div>
            </aside>
          </>
        )}

        {tab === "army" && (
          <section className="full-panel">
            <div className="card">
              <h3>Current Garrison &amp; Food Upkeep</h3>
              <p>
                Upkeep: {Math.round(rates.foodUpkeepPerMinute)} Food/min. Build Barracks, Training Ground, Stables,
                or Arcane Spire to unlock stronger units.
              </p>
              <div className="cost-row">
                {UNIT_IDS.filter((id) => (city.army[id] ?? 0) > 0).map((id) => (
                  <span key={id} className="badge">
                    {UNIT_DEFINITIONS[id].name}: {city.army[id]}
                  </span>
                ))}
              </div>
            </div>
            <div className="grid-cards">
              {UNIT_IDS.map((uid) => {
                const def = UNIT_DEFINITIONS[uid];
                const unlocked = hasBuilding(city, def.requiredBuilding);
                return (
                  <div className="card" key={uid}>
                    <div className="row-between">
                      <h4>{def.name}</h4>
                      <span className="badge">{def.unitClass}</span>
                    </div>
                    <p>
                      ATK {def.stats.attack} · DEF (I/C/M): {def.stats.infantryDefense}/{def.stats.cavalryDefense}/
                      {def.stats.magicDefense} · Owned: {city.army[uid] ?? 0}
                    </p>
                    <div className="cost-row">{fmtCost(def.cost)}</div>
                    {!unlocked ? (
                      <p style={{ color: "var(--danger)" }}>
                        Requires {BUILDING_DEFINITIONS[def.requiredBuilding].name}
                      </p>
                    ) : (
                      <div style={{ display: "flex", gap: 8 }}>
                        <input
                          type="number"
                          min={1}
                          max={500}
                          style={{ width: 80 }}
                          value={recruitQty[uid] ?? 5}
                          onChange={(e) => setRecruitQty({ ...recruitQty, [uid]: Number(e.target.value) })}
                        />
                        <button className="primary" style={{ flex: 1 }} onClick={() => void handleRecruit(uid)}>
                          Recruit
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === "research" && (
          <section className="full-panel">
            {!hasBuilding(city, "BUILDING_RESEARCH_CENTER") && (
              <div className="card">
                <h3>Research Center Required</h3>
                <p>Construct a Research Center in your city to unlock upgrades.</p>
              </div>
            )}
            <div className="grid-cards">
              {RESEARCH_IDS.map((rid) => {
                const def = RESEARCH_DEFINITIONS[rid];
                const lvl = city.research[rid] ?? 0;
                const next = def.levels[lvl + 1];
                return (
                  <div className="card" key={rid}>
                    <div className="research-row">
                      <img src={RESEARCH_ICONS[rid]} alt={def.name} className="research-icon" />
                      <div style={{ display: "grid", gap: 6 }}>
                        <div className="row-between">
                          <h4>{def.name} ({rid})</h4>
                          <span className="badge">Lv. {lvl}/{def.maxLevel}</span>
                        </div>
                        <p>
                          Current bonus: +{def.levels[lvl]?.bonusPercent ?? 0}%
                          {next ? ` → Next: +${next.bonusPercent}%` : " (MAX)"}
                        </p>
                        {next && (
                          <div className="cost-row">
                            {fmtCost({
                              ...next.resourceCost,
                              gold: next.goldCost,
                              research: next.researchCost,
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                    {next && (
                      <button
                        className="primary"
                        disabled={!hasBuilding(city, "BUILDING_RESEARCH_CENTER")}
                        onClick={() => void handleResearch(rid)}
                      >
                        Research Lv. {lvl + 1}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === "world" && (
          <section className="full-panel">
            <div className="card world-map-card">
              <div className="row-between">
                <h3>Realm World Map</h3>
                <span className="badge">Blue Keep = You · Red Keep = AI · Caves = Dungeons</span>
              </div>
              <WorldMapCanvas
                snapshot={snapshot}
                myCityId={city.id}
                selected={worldTarget}
                onSelect={(t) => setWorldTarget(t)}
              />
              {worldTarget && (() => {
                if (worldTarget.type === "dungeon") {
                  const d = snapshot.dungeons.find((x) => x.id === worldTarget.id);
                  if (!d) return null;
                  return (
                    <div className="row-between selected-banner" style={{ paddingTop: 8 }}>
                      <span style={{ fontSize: 13 }}>
                        Selected: <strong>{d.name}</strong> —{" "}
                        {Object.entries(d.garrison).map(([k, v]) => `${v} ${k}`).join(", ")}
                      </span>
                      <button
                        className="primary"
                        disabled={d.cleared}
                        onClick={() => void handleAttack("dungeon", d.id)}
                      >
                        {d.cleared ? "Respawning..." : "Raid Selected Dungeon"}
                      </button>
                    </div>
                  );
                }
                const c = snapshot.cities.find((x) => x.id === worldTarget.id);
                if (!c) return null;
                return (
                  <div className="row-between selected-banner" style={{ paddingTop: 8 }}>
                    <span style={{ fontSize: 13 }}>
                      Selected: <strong>{c.name}</strong> ({c.ownerName}) · Score {fmt(c.score)} · Army {c.armySize}
                    </span>
                    {c.id !== city.id ? (
                      <button className="danger" onClick={() => void handleAttack("city", c.id)}>
                        Attack Selected City
                      </button>
                    ) : (
                      <span className="badge">Your Capital</span>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="card">
              <h3>Select Strike Force</h3>
              <p>Pick how many troops to dispatch on your next dungeon raid or city attack.</p>
              <div className="cost-row">
                {UNIT_IDS.filter((id) => id !== "Cityguard" && (city.army[id] ?? 0) > 0).map((id) => (
                  <label key={id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {UNIT_DEFINITIONS[id].name} ({city.army[id]}):
                    <input
                      type="number"
                      min={0}
                      max={city.army[id] ?? 0}
                      style={{ width: 68 }}
                      value={marchDraft[id] ?? 0}
                      onChange={(e) => setMarchDraft({ ...marchDraft, [id]: Number(e.target.value) })}
                    />
                  </label>
                ))}
                <button
                  onClick={() => {
                    const all: Record<string, number> = {};
                    for (const id of UNIT_IDS) {
                      if (id !== "Cityguard" && (city.army[id] ?? 0) > 0) all[id] = city.army[id]!;
                    }
                    setMarchDraft(all);
                  }}
                >
                  Select All
                </button>
              </div>
            </div>

            {snapshot.marches.length > 0 && (
              <div className="card">
                <h3>Active Marches</h3>
                {snapshot.marches.map((m) => (
                  <div key={m.id} className="row-between" style={{ fontSize: 13 }}>
                    <span>
                      {m.sourceCityName} → <strong>{m.targetName}</strong>
                    </span>
                    <span className="badge">
                      Arrives in {Math.max(0, Math.ceil((m.arrivesAt - Date.now()) / 1000))}s
                    </span>
                  </div>
                ))}
              </div>
            )}

            <h3 style={{ margin: "4px 0 0", color: "var(--gold-bright)" }}>Dungeons</h3>
            <div className="grid-cards">
              {snapshot.dungeons.map((d) => (
                <div className="card" key={d.id}>
                  <div className="row-between">
                    <h4>{d.name}</h4>
                    <span className={`badge ${d.cleared ? "win" : ""}`}>
                      {d.cleared ? "Cleared" : d.type}
                    </span>
                  </div>
                  <p>
                    Garrison:{" "}
                    {Object.entries(d.garrison)
                      .map(([k, v]) => `${v} ${k}`)
                      .join(", ")}
                  </p>
                  <div className="cost-row">Loot: {fmtCost(d.loot)}</div>
                  <button
                    className="primary"
                    disabled={d.cleared}
                    onClick={() => void handleAttack("dungeon", d.id)}
                  >
                    {d.cleared ? "Respawning..." : "Launch Raid"}
                  </button>
                </div>
              ))}
            </div>

            <h3 style={{ margin: "8px 0 0", color: "var(--gold-bright)" }}>Cities (AI &amp; Players)</h3>
            <div className="grid-cards">
              {snapshot.cities.map((c) => (
                <div className="card" key={c.id}>
                  <div className="row-between">
                    <h4>{c.name}</h4>
                    <span className="badge">{c.isAI ? `AI (${c.aiDifficulty})` : "Player"}</span>
                  </div>
                  <p>
                    Lord: {c.ownerName} · Score: {fmt(c.score)} · Army: {c.armySize}
                  </p>
                  {c.id !== city.id ? (
                    <button className="danger" onClick={() => void handleAttack("city", c.id)}>
                      Attack City
                    </button>
                  ) : (
                    <span className="badge">Your Capital</span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "reports" && (
          <section className="full-panel">
            {snapshot.reports.length === 0 ? (
              <div className="card">
                <h3>No Battle Reports Yet</h3>
                <p>Launch a raid against a dungeon or rival city to see combat summaries and plunder.</p>
              </div>
            ) : (
              snapshot.reports.map((r) => (
                <div className="card" key={r.id}>
                  <div className="row-between">
                    <h4>
                      {r.attackerCityName} vs {r.targetName}
                    </h4>
                    <span className={`badge ${r.outcome === "victory" ? "win" : "lose"}`}>
                      {r.outcome.toUpperCase()}
                    </span>
                  </div>
                  <p>
                    Attacker: {r.attacker.survivingTotal}/{r.attacker.initialTotal} survived (ATK{" "}
                    {r.attacker.effectiveAttack}) · Defender: {r.defender.survivingTotal}/
                    {r.defender.initialTotal} survived (DEF {r.defender.effectiveDefense})
                  </p>
                  {r.outcome === "victory" && (
                    <div className="cost-row">Loot: {fmtCost(r.loot)}</div>
                  )}
                </div>
              ))
            )}
          </section>
        )}
      </main>
    </div>
  );
}
