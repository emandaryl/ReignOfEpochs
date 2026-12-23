import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BUILDING_DEFINITIONS,
  BUILDING_TYPES,
  getTileBonusBreakdown,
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
import { BuildQueueCard, RecruitQueueCard } from "./components/QueueList.js";
import { soundEngine } from "./game/sound.js";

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
  const [sidebarTab, setSidebarTab] = useState<"build" | "queues" | "army">("build");
  const [selected, setSelected] = useState<{ x: number; y: number } | null>(null);
  const [recruitQty, setRecruitQty] = useState<Record<string, number>>({});
  const [marchDraft, setMarchDraft] = useState<Record<string, number>>({});
  const [worldTarget, setWorldTarget] = useState<{ type: "dungeon" | "city"; id: string } | null>(null);
  const [worldFocus, setWorldFocus] = useState<{ type: "dungeon" | "city"; id: string } | null>(null);
  const [chatText, setChatText] = useState("");
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [showLevelBadges, setShowLevelBadges] = useState(() => localStorage.getItem("roe_show_levels") !== "0");
  const [chatMinimized, setChatMinimized] = useState(() => localStorage.getItem("roe_chat_min") === "1");
  const [darkTheme, setDarkTheme] = useState(() => localStorage.getItem("roe_theme") === "dark");
  const [musicOn, setMusicOn] = useState(false);
  const [sfxOn, setSfxOn] = useState(true);
  const [nowTick, setNowTick] = useState(Date.now());
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = darkTheme ? "dark" : "light";
    localStorage.setItem("roe_theme", darkTheme ? "dark" : "light");
  }, [darkTheme]);

  useEffect(() => {
    localStorage.setItem("roe_show_levels", showLevelBadges ? "1" : "0");
  }, [showLevelBadges]);

  useEffect(() => {
    localStorage.setItem("roe_chat_min", chatMinimized ? "1" : "0");
  }, [chatMinimized]);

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
        const msg = JSON.parse(evt.data as string) as {
          type: string;
          report?: { ownerId?: string; defenderOwnerId?: string; outcome: string; targetName: string };
          message?: WorldSnapshot["chat"][number];
        };
        if (msg.type === "chat" && msg.message) {
          setSnapshot((prev) =>
            prev ? { ...prev, chat: [...prev.chat.slice(-49), msg.message!] } : prev
          );
        } else if (msg.type === "battle_report") {
          const isMine =
            msg.report &&
            (msg.report.ownerId === user.id || msg.report.defenderOwnerId === user.id);
          if (isMine && msg.report) {
            if (msg.report.outcome === "victory") soundEngine.playVictory();
            else soundEngine.playDefeat();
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

  // Smooth client-side resource interpolation + live queue countdowns
  useEffect(() => {
    if (!city || !rates) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      const elapsedMin = ((now - syncTime) / 60000) * (city.speedMultiplier || 1);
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
                void api.logout().catch(() => {});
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
      soundEngine.playBuild();
      notify(`Queued ${BUILDING_DEFINITIONS[buildingType].name} construction!`);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleUpgrade = async () => {
    if (!selected) return;
    try {
      const res = await api.upgrade(activeWorldId, selected.x, selected.y);
      applyCityUpdate(res.city, res.rates);
      soundEngine.playUpgrade();
      notify("Upgrade queued!");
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
      soundEngine.playResearch();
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
      soundEngine.playRecruit();
      notify(`Training ${qty} ${UNIT_DEFINITIONS[unitId].name}!`);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleCancelBuild = async (orderId: string) => {
    try {
      const res = await api.cancelBuild(activeWorldId, orderId);
      applyCityUpdate(res.city, res.rates);
      notify("Construction canceled (100% refunded).");
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleCancelRecruit = async (orderId: string) => {
    try {
      const res = await api.cancelRecruit(activeWorldId, orderId);
      applyCityUpdate(res.city, res.rates);
      notify("Training canceled (100% refunded).");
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
      const res = await api.launchMarch(activeWorldId, targetType, targetId, units, "attack");
      applyCityUpdate(res.city, res.rates);
      setSnapshot(res.snapshot);
      setMarchDraft({});
      notify(`Army marching to ${res.march.targetName}!`);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleScout = async (targetType: "dungeon" | "city", targetId: string) => {
    const scoutCount = Math.max(1, Math.floor(marchDraft.Scout ?? 0) || 1);
    try {
      const res = await api.launchMarch(
        activeWorldId,
        targetType,
        targetId,
        { Scout: scoutCount },
        "scout"
      );
      applyCityUpdate(res.city, res.rates);
      setSnapshot(res.snapshot);
      setMarchDraft({ ...marchDraft, Scout: 0 });
      notify(`${scoutCount} Scout${scoutCount > 1 ? "s" : ""} dispatched to ${res.march.targetName}!`);
    } catch (err) {
      notify((err as Error).message, true);
    }
  };

  const handleToggleBlockScouts = async () => {
    try {
      const next = !city.blockScouts;
      const res = await api.setBlockScouts(activeWorldId, next);
      applyCityUpdate(res.city, res.rates);
      notify(next ? "Scout defense enabled — incoming scouts will be intercepted." : "Scout defense disabled.");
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
          <span className="badge">Units {rates.usedUnitSpace}/{rates.maxUnitSpace}</span>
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
        <div style={{ display: "flex", gap: 5, marginLeft: "auto", alignItems: "center" }}>
          {toast && <div className={`toast ${toast.isError ? "error" : ""}`} style={{ marginLeft: 0 }}>{toast.text}</div>}
          <button
            type="button"
            title="Toggle building level badges"
            onClick={() => setShowLevelBadges((v) => !v)}
          >
            Levels: {showLevelBadges ? "On" : "Off"}
          </button>
          <button
            type="button"
            title="Toggle ambient medieval music"
            onClick={() => {
              const next = !musicOn;
              setMusicOn(next);
              soundEngine.setMusicEnabled(next);
            }}
          >
            Music: {musicOn ? "On" : "Off"}
          </button>
          <button
            type="button"
            title="Toggle sound effects"
            onClick={() => {
              const next = !sfxOn;
              setSfxOn(next);
              soundEngine.setSfxEnabled(next);
            }}
          >
            SFX: {sfxOn ? "On" : "Off"}
          </button>
          <button
            type="button"
            title="Switch light parchment or dark obsidian skin"
            onClick={() => setDarkTheme((v) => !v)}
          >
            {darkTheme ? "Light" : "Dark"}
          </button>
        </div>
      </nav>

      <main className="workspace">
        {tab === "city" && (
          <>
            <aside className="sidebar">
              <div className="sidebar-tabs">
                <button
                  type="button"
                  className={sidebarTab === "build" ? "active" : ""}
                  onClick={() => setSidebarTab("build")}
                >
                  Build Info
                </button>
                <button
                  type="button"
                  className={sidebarTab === "queues" ? "active" : ""}
                  onClick={() => setSidebarTab("queues")}
                >
                  Queues ({(city.buildQueue?.length ?? 0) + (city.recruitQueue?.length ?? 0)})
                </button>
                <button
                  type="button"
                  className={sidebarTab === "army" ? "active" : ""}
                  onClick={() => setSidebarTab("army")}
                >
                  Army ({rates.usedUnitSpace}/{rates.maxUnitSpace})
                </button>
              </div>

              <div className="sidebar-scroll">
                {sidebarTab === "queues" && (
                  <>
                    <BuildQueueCard
                      title="Construction Queue"
                      orders={city.buildQueue ?? []}
                      nowTick={nowTick}
                      buildSpeedPercent={rates.buildSpeedPercent}
                      emptyText="No active construction. Select an empty tile or building to queue one."
                      compact
                      onCancel={(id) => void handleCancelBuild(id)}
                    />
                    <RecruitQueueCard
                      title="Recruitment Queue"
                      orders={city.recruitQueue ?? []}
                      nowTick={nowTick}
                      emptyText="No troops training. Use the Army tab to recruit units."
                      compact
                      onCancel={(id) => void handleCancelRecruit(id)}
                    />
                    {snapshot.marches.length > 0 && (
                      <div className="card">
                        <h4>Command Summary ({snapshot.marches.length})</h4>
                        {snapshot.marches.map((m) => (
                          <div key={m.id} className="row-between" style={{ fontSize: 12 }}>
                            <span>{m.phase === "returning" ? "↩ " : "⚔ "}{m.targetName}</span>
                            <span className={`badge ${m.phase === "returning" ? "win" : ""}`}>
                              {Math.max(0, Math.ceil((m.arrivesAt - nowTick) / 1000))}s
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {sidebarTab === "army" && (
                  <div className="card">
                    <div className="row-between">
                      <h4>Garrison &amp; Upkeep</h4>
                      <span className="badge">{rates.usedUnitSpace}/{rates.maxUnitSpace}</span>
                    </div>
                    <p>Food upkeep: {Math.round(rates.foodUpkeepPerMinute)}/min</p>
                    <div className="build-list" style={{ gridTemplateColumns: "1fr" }}>
                      {UNIT_IDS.filter((id) => hasBuilding(city, UNIT_DEFINITIONS[id].requiredBuilding)).map((uid) => (
                        <div key={uid} className="row-between" style={{ fontSize: 12 }}>
                          <span><strong>{UNIT_DEFINITIONS[uid].name}</strong> ({city.army[uid] ?? 0})</span>
                          <button type="button" className="primary" style={{ padding: "3px 8px", fontSize: 11 }} onClick={() => void handleRecruit(uid)}>
                            +5
                          </button>
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => setTab("army")}>Open Full Recruitment</button>
                  </div>
                )}

                {sidebarTab === "build" && (
                  <>
                    {(city.buildQueue?.length ?? 0) > 0 && (
                      <BuildQueueCard
                        title="Building Queue"
                        orders={city.buildQueue!}
                        nowTick={nowTick}
                        buildSpeedPercent={rates.buildSpeedPercent}
                        compact
                        onCancel={(id) => void handleCancelBuild(id)}
                      />
                    )}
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
                    const bd = getTileBonusBreakdown(city.tiles, selectedTile);
                    const curProd = def.production[selectedTile.level];
                    const nextProd = def.production[selectedTile.level + 1];
                    const fmtProd = (p?: typeof curProd) => {
                      if (!p) return null;
                      const parts: string[] = [];
                      if (p.wood) parts.push(`${p.wood} Wood`);
                      if (p.stone) parts.push(`${p.stone} Stone`);
                      if (p.iron) parts.push(`${p.iron} Iron`);
                      if (p.food) parts.push(`${p.food} Food`);
                      if (p.gold) parts.push(`${p.gold} Gold`);
                      if (p.research) parts.push(`${p.research} RP`);
                      return parts.length ? `${parts.join(", ")}/m` : null;
                    };
                    const curProdText = fmtProd(curProd);
                    const nextProdText = fmtProd(nextProd);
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
                          <span>Efficiency: <strong>{bd.totalBonus}%</strong></span>
                          <span>Score: <strong>{def.score[selectedTile.level] ?? 0}</strong></span>
                        </div>
                        {(curProdText || bd.naturalCount > 0 || bd.cottageCount > 0 || bd.bonusBuildingBonus > 0) && (
                          <div style={{ fontSize: 12, background: "rgba(95,79,59,0.08)", borderRadius: 6, padding: "7px 9px", display: "grid", gap: 3 }}>
                            {curProdText && <div>Base Output: <strong>{curProdText}</strong></div>}
                            {nextProdText && <div>Next Level: <strong>{nextProdText}</strong></div>}
                            {def.bonusResource && (
                              <div>Adjacent Resources: <strong>{bd.naturalCount}</strong> (+{bd.naturalBonus}%)</div>
                            )}
                            {bd.bonusBuildingBonus > 0 && bd.bonusBuildingName && (
                              <div>{bd.bonusBuildingName}: <strong>+{bd.bonusBuildingBonus}%</strong></div>
                            )}
                            {bd.cottageCount > 0 && (
                              <div>Adjacent Cottages: <strong>{bd.cottageCount}</strong> (+{bd.cottageBonus}%)</div>
                            )}
                            {def.isMilitary && (
                              <div>Army Space Bonus: <strong>+{selectedTile.level * 25}</strong></div>
                            )}
                          </div>
                        )}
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
                  </>
                )}
              </div>

              <div className="chat-box">
                <div className="row-between">
                  <strong style={{ fontSize: 12, color: "var(--gold-bright)" }}>Realm Chat ({snapshot.chat.length})</strong>
                  <button
                    type="button"
                    style={{ padding: "2px 8px", fontSize: 11 }}
                    onClick={() => setChatMinimized((v) => !v)}
                  >
                    {chatMinimized ? "Expand" : "Minimize"}
                  </button>
                </div>
                {!chatMinimized && (
                  <>
                    <div className="chat-messages">
                      {snapshot.chat.length === 0 ? (
                        <span style={{ color: "var(--ink-muted)" }}>No messages yet. Say hello!</span>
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
                  </>
                )}
              </div>
            </aside>
            <section className="canvas-pane">
              <CityCanvas
                city={city}
                selected={selected}
                showLevelBadges={showLevelBadges}
                onSelect={(x, y) => setSelected({ x, y })}
              />
              <div className="canvas-hint">Click tile to build/upgrade · Drag to pan · Scroll to zoom</div>
            </section>
          </>
        )}

        {tab === "army" && (
          <section className="full-panel">
            <div className="card">
              <div className="row-between">
                <h3>Current Garrison &amp; Food Upkeep</h3>
                <span className="badge">Army Space {rates.usedUnitSpace}/{rates.maxUnitSpace}</span>
              </div>
              <p>
                Upkeep: {Math.round(rates.foodUpkeepPerMinute)} Food/min. Build or upgrade Barracks, Training Ground,
                Stables, Cityguard House, or Arcane Spire to unlock units and raise Max Units (+25/lvl).
              </p>
              <div className="cost-row">
                {UNIT_IDS.filter((id) => (city.army[id] ?? 0) > 0).map((id) => (
                  <span key={id} className="badge">
                    {UNIT_DEFINITIONS[id].name}: {city.army[id]}
                  </span>
                ))}
              </div>
            </div>
            <div className="card">
              <div className="row-between">
                <div>
                  <h4 style={{ margin: 0 }}>Scout Defense (Counter-Intelligence)</h4>
                  <p style={{ margin: "4px 0 0", fontSize: 12 }}>
                    {city.blockScouts
                      ? `ACTIVE — Interception power: ${(city.army.Scout ?? 0) + Math.floor((city.army.Cityguard ?? 0) / 3)} enemy scouts (1 per Scout + 1 per 3 Cityguards). Blocked scouts reveal 0 intel.`
                      : `PASSIVE — Only ${Math.floor((city.army.Scout ?? 0) * 0.25)} enemy scouts intercepted (25% of garrisoned Scouts).`}
                  </p>
                </div>
                <button
                  type="button"
                  className={city.blockScouts ? "primary" : ""}
                  onClick={() => void handleToggleBlockScouts()}
                >
                  {city.blockScouts ? "Block Scouts: ON" : "Block Scouts: OFF"}
                </button>
              </div>
            </div>
            {(city.recruitQueue?.length ?? 0) > 0 && (
              <RecruitQueueCard
                title="Training Queue"
                orders={city.recruitQueue!}
                nowTick={nowTick}
                onCancel={(id) => void handleCancelRecruit(id)}
              />
            )}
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
          <section className="world-full">
            <WorldMapCanvas
              snapshot={snapshot}
              myCityId={city.id}
              selected={worldTarget}
              focusTarget={worldFocus}
              onSelect={(t) => setWorldTarget(t)}
            />

            {/* Floating Left Quick-Jump & Active Marches Overlay */}
            <div className="world-overlay-left">
              {snapshot.marches.length > 0 && (
                <div className="world-panel">
                  <h4>Active Marches ({snapshot.marches.length})</h4>
                  <div className="world-quick-list">
                    {snapshot.marches.map((m) => (
                      <div key={m.id} className="row-between" style={{ fontSize: 11.5 }}>
                        <span>
                          {m.phase === "returning" ? "↩ " : m.mission === "scout" ? "👁 " : "⚔ "}
                          {m.targetName}
                        </span>
                        <span className={`badge ${m.phase === "returning" ? "win" : ""}`}>
                          {Math.max(0, Math.ceil((m.arrivesAt - nowTick) / 1000))}s
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="world-panel">
                <h4>Cities ({snapshot.cities.length})</h4>
                <div className="world-quick-list" style={{ maxHeight: 130 }}>
                  {snapshot.cities.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`world-quick-item ${worldTarget?.type === "city" && worldTarget.id === c.id ? "active" : ""}`}
                      onClick={() => {
                        setWorldTarget({ type: "city", id: c.id });
                        setWorldFocus({ type: "city", id: c.id });
                      }}
                    >
                      <span>{c.id === city.id ? "★ " : ""}{c.name}</span>
                      <span className="badge">{c.id === city.id ? "You" : c.isAI ? "AI" : "P"}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="world-panel">
                <h4>Dungeons ({snapshot.dungeons.filter((d) => !d.cleared).length} active)</h4>
                <div className="world-quick-list">
                  {[...snapshot.dungeons]
                    .sort((a, b) => Number(a.cleared) - Number(b.cleared) || a.level - b.level)
                    .map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        className={`world-quick-item ${worldTarget?.type === "dungeon" && worldTarget.id === d.id ? "active" : ""}`}
                        onClick={() => {
                          setWorldTarget({ type: "dungeon", id: d.id });
                          setWorldFocus({ type: "dungeon", id: d.id });
                        }}
                      >
                        <span>{d.type}</span>
                        <span className={`badge ${d.cleared ? "win" : ""}`}>
                          {d.cleared ? "✓" : `Lv.${d.level}${d.progress ? ` · ${d.progress}%` : ""}`}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            </div>

            {/* Floating Bottom-Center Target & Strike Force Dock */}
            {worldTarget && (() => {
              const selectableUnits = UNIT_IDS.filter((id) => id !== "Cityguard" && (city.army[id] ?? 0) > 0);
              const strikeForceRow = (
                <div className="cost-row" style={{ alignItems: "center" }}>
                  {selectableUnits.map((id) => (
                    <label key={id} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12 }}>
                      {UNIT_DEFINITIONS[id].name} ({city.army[id]}):
                      <input
                        type="number"
                        min={0}
                        max={city.army[id] ?? 0}
                        style={{ width: 58, padding: "4px 6px" }}
                        value={marchDraft[id] ?? 0}
                        onChange={(e) => setMarchDraft({ ...marchDraft, [id]: Number(e.target.value) })}
                      />
                    </label>
                  ))}
                  {selectableUnits.length > 0 && (
                    <button
                      type="button"
                      style={{ padding: "4px 9px", fontSize: 11.5 }}
                      onClick={() => {
                        const all: Record<string, number> = {};
                        for (const id of selectableUnits) all[id] = city.army[id]!;
                        setMarchDraft(all);
                      }}
                    >
                      Select All
                    </button>
                  )}
                </div>
              );

              if (worldTarget.type === "dungeon") {
                const d = snapshot.dungeons.find((x) => x.id === worldTarget.id);
                if (!d) return null;
                const lastScout = snapshot.reports.find(
                  (r) =>
                    r.reportType === "scout" &&
                    r.outcome === "victory" &&
                    r.ownerId === user.id &&
                    r.targetType === "dungeon" &&
                    r.targetId === d.id &&
                    r.scoutIntel
                );
                return (
                  <div className="world-target-dock">
                    <div className="row-between">
                      <h4>{d.name}</h4>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <span className={`badge ${d.cleared ? "win" : ""}`}>{d.cleared ? "Cleared" : d.type}</span>
                        <button type="button" style={{ padding: "2px 8px", fontSize: 11 }} onClick={() => setWorldTarget(null)}>✕</button>
                      </div>
                    </div>
                    <div className="cost-row">
                      <span>
                        <strong>Garrison:</strong>{" "}
                        {lastScout?.scoutIntel
                          ? Object.entries(lastScout.scoutIntel.garrison).map(([k, v]) => `${v} ${k}`).join(", ") || "None"
                          : "Scout to reveal"}
                      </span>
                      <span>
                        <strong>Loot:</strong>{" "}
                        {lastScout?.scoutIntel?.resources ? fmtCost(lastScout.scoutIntel.resources) : "Scout to reveal"}
                      </span>
                      <span><strong>Progress:</strong> {d.cleared ? "100%" : `${d.progress ?? 0}%`}</span>
                    </div>
                    {!d.cleared && strikeForceRow}
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        className="primary"
                        style={{ flex: 1 }}
                        disabled={d.cleared}
                        onClick={() => void handleAttack("dungeon", d.id)}
                      >
                        {d.cleared ? "Respawning..." : "Launch Raid"}
                      </button>
                      {!d.cleared && (
                        <button
                          type="button"
                          disabled={(city.army.Scout ?? 0) <= 0}
                          title={(city.army.Scout ?? 0) <= 0 ? "Recruit Scouts at Stables first" : "Send Scouts for intel"}
                          onClick={() => void handleScout("dungeon", d.id)}
                        >
                          Scout ({city.army.Scout ?? 0})
                        </button>
                      )}
                    </div>
                  </div>
                );
              }

              const c = snapshot.cities.find((x) => x.id === worldTarget.id);
              if (!c) return null;
              const isOwnCity = c.id === city.id;
              const lastCityScout = isOwnCity
                ? undefined
                : snapshot.reports.find(
                    (r) =>
                      r.reportType === "scout" &&
                      r.outcome === "victory" &&
                      r.ownerId === user.id &&
                      r.targetType === "city" &&
                      r.targetId === c.id &&
                      r.scoutIntel
                  );
              const scoutedArmyTotal = lastCityScout?.scoutIntel
                ? Object.values(lastCityScout.scoutIntel.garrison).reduce((s, n) => s + n, 0)
                : null;
              return (
                <div className="world-target-dock">
                  <div className="row-between">
                    <h4>{c.name}</h4>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <span className="badge">{isOwnCity ? "Your Capital" : c.isAI ? `AI (${c.aiDifficulty})` : "Player"}</span>
                      <button type="button" style={{ padding: "2px 8px", fontSize: 11 }} onClick={() => setWorldTarget(null)}>✕</button>
                    </div>
                  </div>
                  <div className="cost-row">
                    <span>Lord: <strong>{c.ownerName}</strong></span>
                    <span>Score: <strong>{fmt(c.score)}</strong></span>
                    <span>
                      Army:{" "}
                      <strong>
                        {isOwnCity
                          ? c.armySize
                          : scoutedArmyTotal !== null
                            ? `${scoutedArmyTotal} (scouted)`
                            : "Scout to reveal"}
                      </strong>
                    </span>
                  </div>
                  {c.id !== city.id && (
                    <>
                      {strikeForceRow}
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="danger" style={{ flex: 1 }} onClick={() => void handleAttack("city", c.id)}>
                          Attack City
                        </button>
                        <button
                          type="button"
                          disabled={(city.army.Scout ?? 0) <= 0}
                          title={(city.army.Scout ?? 0) <= 0 ? "Recruit Scouts at Stables first" : "Send Scouts for intel"}
                          onClick={() => void handleScout("city", c.id)}
                        >
                          Scout ({city.army.Scout ?? 0})
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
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
                      {r.reportType === "scout"
                        ? r.defenderOwnerId === user.id
                          ? r.outcome === "defeat"
                            ? `Blocked scout from ${r.attackerCityName}`
                            : `${r.attackerCityName} scouted ${r.targetName}`
                          : `Scouted ${r.targetName}`
                        : `${r.attackerCityName} vs ${r.targetName}`}
                    </h4>
                    <span className={`badge ${r.reportType === "scout" ? (r.outcome === "defeat" ? "win" : "") : r.outcome === "victory" ? "win" : "lose"}`}>
                      {r.reportType === "scout"
                        ? r.outcome === "victory" ? "SCOUT" : "BLOCKED"
                        : r.outcome.toUpperCase()}
                    </span>
                  </div>
                  {r.reportType === "scout" ? (
                    <>
                      <p>
                        Scouts returning: {r.attacker.survivingTotal}/{r.attacker.initialTotal}
                        {r.scoutIntel?.score !== undefined ? ` · Score: ${fmt(r.scoutIntel.score)}` : ""}
                        {r.scoutIntel?.townHallLevel !== undefined ? ` · TH Lv.${r.scoutIntel.townHallLevel}` : ""}
                        {r.scoutIntel?.buildingCount !== undefined ? ` · Buildings: ${r.scoutIntel.buildingCount}` : ""}
                        {typeof r.scoutIntel?.dungeonProgress === "number"
                          ? ` · Dungeon Progress: ${r.scoutIntel.dungeonProgress}%`
                          : ""}
                      </p>
                      {r.scoutIntel ? (
                        <div className="cost-row">
                          <span>
                            <strong>Garrison:</strong>{" "}
                            {Object.keys(r.scoutIntel.garrison).length > 0
                              ? Object.entries(r.scoutIntel.garrison)
                                  .map(([k, v]) => `${v} ${k}`)
                                  .join(", ")
                              : "None"}
                          </span>
                          {r.scoutIntel.resources && (
                            <span>
                              <strong>Resources:</strong> {fmtCost(r.scoutIntel.resources)}
                            </span>
                          )}
                          {r.scoutIntel.favoredClasses && (
                            <span>
                              <strong>Favored Classes:</strong> {r.scoutIntel.favoredClasses.join(", ")}
                            </span>
                          )}
                        </div>
                      ) : (
                        <p style={{ color: r.defenderOwnerId === user.id ? "var(--accent, #2f6e27)" : "var(--danger)" }}>
                          {r.defenderOwnerId === user.id
                            ? "Your watch intercepted all enemy scouts before they gathered intelligence."
                            : "All scouts were intercepted before gathering intelligence."}
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <p>
                        Attacker: {r.attacker.survivingTotal}/{r.attacker.initialTotal} survived (ATK{" "}
                        {r.attacker.effectiveAttack}) · Defender: {r.defender.survivingTotal}/
                        {r.defender.initialTotal} survived (DEF {r.defender.effectiveDefense})
                      </p>
                      {r.outcome === "victory" && (
                        <div className="cost-row">
                          <span>Loot: {fmtCost(r.loot)}</span>
                          {typeof r.carryCapacity === "number" && (
                            <span>Carry Cap: {fmt(r.carryCapacity)}</span>
                          )}
                          {typeof r.dungeonProgress === "number" && (
                            <span>Dungeon Progress: {r.dungeonProgress}%</span>
                          )}
                        </div>
                      )}
                    </>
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
