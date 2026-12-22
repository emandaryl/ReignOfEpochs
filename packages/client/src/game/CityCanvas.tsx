import { useEffect, useRef } from "react";
import { Application, Assets, Container, Graphics, Sprite, Text, TextStyle, Texture } from "pixi.js";
import { isCityWallTile, type CityState, type TileState, type TileType } from "@roe/core";
import { createCityMeadowCanvas } from "./painterly.js";

interface Props {
  city: CityState;
  selected: { x: number; y: number } | null;
  showLevelBadges?: boolean;
  onSelect: (x: number, y: number) => void;
}

const TILE_SIZE = 44;

const SPRITE_MAP: Partial<Record<TileType, string>> = {
  RESSOURCE_FOREST: "/assets/sprite_forest.png",
  RESSOURCE_STONE: "/assets/sprite_stone.png",
  RESSOURCE_IRON: "/assets/sprite_iron.png",
  RESSOURCE_FIELDS: "/assets/sprite_fields.png",
  RESSOURCE_WATER: "/assets/sprite_lake.png",
  BUILDING_TOWNHALL: "/assets/bldg_townhall.png",
  BUILDING_WOODCUTTER: "/assets/bldg_woodcutter.png",
  BUILDING_QUARRY: "/assets/bldg_quarry.png",
  BUILDING_IRONMINE: "/assets/bldg_ironmine.png",
  BUILDING_FARM: "/assets/bldg_farm.png",
  BUILDING_BARRACK: "/assets/bldg_barracks.png",
};

function drawShadow(g: Graphics, cx: number, cy: number, rx: number, ry: number): void {
  g.ellipse(cx + 2, cy + 12, rx, ry).fill({ color: 0x1a240e, alpha: 0.34 });
}

function drawTileFallback(g: Graphics, type: TileType, x: number, y: number): void {
  const px = x * TILE_SIZE;
  const py = y * TILE_SIZE;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;

  switch (type) {
    case "EMPTY":
      break;
    case "BUILDING_TOWNHOUSE":
    case "BUILDING_MARKETPLACE":
      drawShadow(g, cx, cy + 2, 15, 7);
      g.rect(px + 8, py + 20, 28, 16).fill(type === "BUILDING_MARKETPLACE" ? 0xe8d2a6 : 0xdbc8a8);
      g.rect(px + 8, py + 20, 28, 16).stroke({ width: 0.8, color: 0x5e4931 });
      g.poly([px + 5, py + 21, cx, py + 9, px + 39, py + 21]).fill(
        type === "BUILDING_MARKETPLACE" ? 0x2f6a99 : 0xad4c2e
      );
      g.rect(cx - 3.5, py + 27, 7, 9).fill(0x4f321e);
      g.rect(px + 11, py + 24, 4, 4).fill(0xf5d67f);
      break;
    case "BUILDING_SAWMILL":
      drawShadow(g, cx, cy + 2, 15, 7);
      g.rect(px + 7, py + 20, 30, 16).fill(0x8a5b34);
      g.poly([px + 5, py + 21, cx, py + 9, px + 39, py + 21]).fill(0xc79546);
      g.circle(px + 13, py + 32, 3.5).fill(0xcda46a);
      break;
    case "BUILDING_STONEMASON":
      drawShadow(g, cx, cy + 2, 15, 7);
      g.rect(px + 7, py + 18, 30, 18).fill(0x9aa4a9);
      g.rect(px + 11, py + 11, 22, 8).fill(0xbcc2c4);
      g.rect(cx - 4, py + 26, 8, 10).fill(0x3a3f40);
      break;
    case "BUILDING_FOUNDRY":
      drawShadow(g, cx, cy + 2, 15, 7);
      g.rect(px + 7, py + 19, 30, 17).fill(0x6e5246);
      g.poly([px + 5, py + 20, cx, py + 8, px + 39, py + 20]).fill(0x964024);
      g.circle(cx, py + 28, 5.5).fill(0xffae42);
      break;
    case "BUILDING_MILL":
      drawShadow(g, cx, cy + 2, 16, 7);
      g.rect(px + 5, py + 24, 34, 13).fill(0xc4ab46);
      g.rect(px + 11, py + 12, 22, 16).fill(0xe8dbc0);
      g.poly([px + 8, py + 13, cx, py + 4, px + 36, py + 13]).fill(0x964f26);
      break;
    case "BUILDING_WAREHOUSE":
      drawShadow(g, cx, cy + 2, 17, 7);
      g.rect(px + 6, py + 17, 32, 20).fill(0x967c5a);
      g.poly([px + 4, py + 18, cx, py + 8, px + 40, py + 18]).fill(0x634828);
      g.rect(px + 12, py + 24, 20, 13).fill(0x47331d);
      break;
    case "BUILDING_RESEARCH_CENTER":
      drawShadow(g, cx, cy + 2, 15, 7);
      g.rect(px + 10, py + 17, 24, 20).fill(0xd9dee3);
      g.circle(cx, py + 14, 11.5).fill(0x2f6196);
      g.circle(cx - 2, py + 12, 4.5).fill(0x88d4ff);
      break;
    case "BUILDING_CITYGUARD_HOUSE":
    case "BUILDING_TRAINING_GROUND":
    case "BUILDING_STABLE":
    case "BUILDING_ARCANE_SPIRE": {
      drawShadow(g, cx, cy + 2, 16, 7);
      const roof =
        type === "BUILDING_ARCANE_SPIRE"
          ? 0x5c3e96
          : type === "BUILDING_STABLE"
            ? 0x8f5b28
            : type === "BUILDING_TRAINING_GROUND"
              ? 0x8a2c2c
              : 0x3f5b75;
      g.rect(px + 8, py + 17, 28, 20).fill(0xc9bfa9);
      g.poly([px + 5, py + 18, cx, py + 5, px + 39, py + 18]).fill(roof);
      g.rect(cx - 4, py + 27, 8, 10).fill(0x3b2f23);
      if (type === "BUILDING_ARCANE_SPIRE") {
        g.circle(cx, py + 6, 4.5).fill(0xd0aaff);
      }
      break;
    }
    default:
      break;
  }
}

export default function CityCanvas({ city, selected, showLevelBadges = true, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const worldRef = useRef<Container | null>(null);
  const bgTexRef = useRef<Texture | null>(null);
  const spriteBankRef = useRef<Partial<Record<TileType, Texture>>>({});
  const hoverRef = useRef<{ x: number; y: number } | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const cityRef = useRef(city);
  cityRef.current = city;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const showLevelsRef = useRef(showLevelBadges);
  showLevelsRef.current = showLevelBadges;

  const panState = useRef({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0, moved: false });
  const zoomRef = useRef(1);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanupListeners: (() => void) | undefined;

    const app = new Application();
    void app
      .init({
        background: 0x4b6b29,
        resizeTo: host,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      })
      .then(async () => {
        if (disposed) {
          app.destroy(true);
          return;
        }
        host.appendChild(app.canvas);

        try {
          bgTexRef.current = await Assets.load<Texture>("/assets/tile_grass.jpg");
        } catch {
          try {
            bgTexRef.current = await Assets.load<Texture>("/assets/city_bg.jpg");
          } catch {
            const total = city.gridSize * TILE_SIZE;
            bgTexRef.current = Texture.from(createCityMeadowCanvas(total + 32, total + 32));
          }
        }
        await Promise.all(
          (Object.entries(SPRITE_MAP) as Array<[TileType, string]>).map(async ([t, url]) => {
            try {
              spriteBankRef.current[t] = await Assets.load<Texture>(url);
            } catch {
              // graceful fallback
            }
          })
        );

        const world = new Container();
        const total = city.gridSize * TILE_SIZE;
        const pad = 54;
        const fitScale = Math.max(
          0.45,
          Math.min(1, (host.clientWidth - pad * 2) / total, (host.clientHeight - pad * 2) / total)
        );
        zoomRef.current = fitScale;
        world.scale.set(fitScale);
        world.x = Math.floor((host.clientWidth - total * fitScale) / 2);
        world.y = Math.floor((host.clientHeight - total * fitScale) / 2);
        app.stage.addChild(world);

        appRef.current = app;
        worldRef.current = world;
        renderGrid(world, city, selected, null, bgTexRef.current, spriteBankRef.current, showLevelsRef.current);

        const canvas = app.canvas;
        const getTileAt = (e: PointerEvent) => {
          const rect = canvas.getBoundingClientRect();
          const lx = (e.clientX - rect.left - world.x) / zoomRef.current;
          const ly = (e.clientY - rect.top - world.y) / zoomRef.current;
          const tx = Math.floor(lx / TILE_SIZE);
          const ty = Math.floor(ly / TILE_SIZE);
          if (tx >= 0 && tx < cityRef.current.gridSize && ty >= 0 && ty < cityRef.current.gridSize) {
            return { x: tx, y: ty };
          }
          return null;
        };

        const onDown = (e: PointerEvent) => {
          panState.current = {
            dragging: true,
            startX: e.clientX,
            startY: e.clientY,
            origX: world.x,
            origY: world.y,
            moved: false,
          };
        };
        const onMove = (e: PointerEvent) => {
          if (panState.current.dragging) {
            const dx = e.clientX - panState.current.startX;
            const dy = e.clientY - panState.current.startY;
            if (Math.hypot(dx, dy) > 4) panState.current.moved = true;
            world.x = panState.current.origX + dx;
            world.y = panState.current.origY + dy;
            return;
          }
          const t = getTileAt(e);
          const prev = hoverRef.current;
          if ((t?.x ?? -1) !== (prev?.x ?? -1) || (t?.y ?? -1) !== (prev?.y ?? -1)) {
            hoverRef.current = t;
            renderGrid(world, cityRef.current, selectedRef.current, t, bgTexRef.current, spriteBankRef.current, showLevelsRef.current);
          }
        };
        const onUp = (e: PointerEvent) => {
          const st = panState.current;
          st.dragging = false;
          if (!st.moved) {
            const t = getTileAt(e);
            if (t) onSelectRef.current(t.x, t.y);
          }
        };
        const onWheel = (e: WheelEvent) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.1 : 0.9;
          const next = Math.max(0.45, Math.min(2.2, zoomRef.current * factor));
          zoomRef.current = next;
          world.scale.set(next);
        };

        canvas.addEventListener("pointerdown", onDown);
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        canvas.addEventListener("wheel", onWheel, { passive: false });

        cleanupListeners = () => {
          canvas.removeEventListener("pointerdown", onDown);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          canvas.removeEventListener("wheel", onWheel);
        };
      });

    return () => {
      disposed = true;
      cleanupListeners?.();
      if (appRef.current) {
        appRef.current.destroy(true);
        appRef.current = null;
        worldRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city.id]);

  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    renderGrid(world, city, selected, hoverRef.current, bgTexRef.current, spriteBankRef.current, showLevelBadges);
  }, [city, selected, showLevelBadges]);

  return <div ref={hostRef} style={{ width: "100%", height: "100%" }} />;
}

const badgeStyle = new TextStyle({
  fontSize: 10,
  fontWeight: "700",
  fill: 0xf7dca0,
  fontFamily: "system-ui, sans-serif",
});

function drawConnectedWallRun(
  g: Graphics,
  pts: Array<[number, number]>,
  thickness: number
): void {
  const trace = () => {
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  };
  // drop shadow
  g.moveTo(pts[0][0] + 3, pts[0][1] + 5);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] + 3, pts[i][1] + 5);
  g.stroke({ width: thickness + 6, color: 0x1b2410, alpha: 0.36, cap: "round", join: "round" });

  // dark outer masonry border
  trace();
  g.stroke({ width: thickness + 5, color: 0x453b2f, cap: "round", join: "round" });
  // main stone rampart
  trace();
  g.stroke({ width: thickness, color: 0x8d826e, cap: "round", join: "round" });
  // sunlit walkway highlight
  trace();
  g.stroke({ width: Math.max(4, thickness * 0.48), color: 0xb7ab94, cap: "round", join: "round" });
}

function drawTower(g: Graphics, tx: number, ty: number, flag = false): void {
  g.ellipse(tx + 3, ty + 6, 15, 10).fill({ color: 0x1b2410, alpha: 0.36 });
  g.circle(tx, ty, 14).fill(0x7c7260);
  g.circle(tx, ty, 14).stroke({ width: 2.5, color: 0x453b2f });
  g.circle(tx, ty, 8.5).fill(0xa89d88);
  if (flag) {
    g.rect(tx - 1, ty - 19, 2, 19).fill(0x3a2b1c);
    g.poly([tx + 1, ty - 19, tx + 13, ty - 14, tx + 1, ty - 9]).fill(0xb82e24);
  }
}

function drawSmoothDistrictWalls(g: Graphics, total: number): void {
  const T = TILE_SIZE;
  const bevel = T * 1.85;

  // Continuous outer octagonal curtain wall
  const outerPts: Array<[number, number]> = [
    [bevel, -8],
    [total - bevel, -8],
    [total + 8, bevel],
    [total + 8, total - bevel],
    [total - bevel, total + 8],
    [bevel, total + 8],
    [-8, total - bevel],
    [-8, bevel],
    [bevel, -8],
  ];
  drawConnectedWallRun(g, outerPts, 14);

  // 4 radial divider walls from outer wall to inner octagonal ring
  const c = total / 2;
  const innerR = T * 4.95;
  drawConnectedWallRun(g, [[c, -8], [c, c - innerR]], 10);
  drawConnectedWallRun(g, [[c, total + 8], [c, c + innerR]], 10);
  drawConnectedWallRun(g, [[-8, c], [c - innerR, c]], 10);
  drawConnectedWallRun(g, [[total + 8, c], [c + innerR, c]], 10);

  // Continuous inner octagonal citadel ring around the Town Hall
  const ib = T * 1.65;
  const innerPts: Array<[number, number]> = [
    [c - innerR + ib, c - innerR],
    [c + innerR - ib, c - innerR],
    [c + innerR, c - innerR + ib],
    [c + innerR, c + innerR - ib],
    [c + innerR - ib, c + innerR],
    [c - innerR + ib, c + innerR],
    [c - innerR, c + innerR - ib],
    [c - innerR, c - innerR + ib],
    [c - innerR + ib, c - innerR],
  ];
  drawConnectedWallRun(g, innerPts, 11);

  // Gatehouse arches on all 4 inner cardinal sides
  for (const [gx, gy] of [
    [c, c - innerR],
    [c, c + innerR],
    [c - innerR, c],
    [c + innerR, c],
  ]) {
    drawTower(g, gx, gy, false);
  }

  // Outer corner watchtowers with crimson pennants
  for (const [tx, ty] of [
    [bevel, -8],
    [total - bevel, -8],
    [total + 8, bevel],
    [total + 8, total - bevel],
    [total - bevel, total + 8],
    [bevel, total + 8],
    [-8, total - bevel],
    [-8, bevel],
  ]) {
    drawTower(g, tx, ty, true);
  }
}

function renderGrid(
  world: Container,
  city: CityState,
  selected: { x: number; y: number } | null,
  hover: { x: number; y: number } | null,
  bgTex: Texture | null,
  spriteBank: Partial<Record<TileType, Texture>> = {},
  showLevelBadges = true
): void {
  world.removeChildren();
  const total = city.gridSize * TILE_SIZE;

  // Painterly sunlit meadow backdrop
  const bg = new Sprite(bgTex ?? Texture.from(createCityMeadowCanvas(total + 32, total + 32)));
  bg.x = -120;
  bg.y = -120;
  bg.width = total + 240;
  bg.height = total + 240;
  world.addChild(bg);

  // Outer lush forest framing around the octagonal walls (living valley feel!)
  const forestTex = spriteBank.RESSOURCE_FOREST;
  if (forestTex) {
    const outerTrees = new Container();
    const spots: Array<[number, number, number]> = [
      [-64, 40, 1.35], [-74, 150, 1.1], [-68, total - 130, 1.25], [-58, total - 20, 1.35],
      [total + 64, 55, 1.3], [total + 74, 175, 1.15], [total + 66, total - 140, 1.2], [total + 60, total - 30, 1.35],
      [50, -56, 1.2], [170, -68, 1.1], [total - 165, -66, 1.2], [total - 48, -54, 1.25],
      [60, total + 56, 1.25], [total - 62, total + 58, 1.2],
    ];
    for (const [tx, ty, sc] of spots) {
      const sp = new Sprite(forestTex);
      sp.anchor.set(0.5);
      sp.scale.set((TILE_SIZE * sc * 1.4) / Math.max(forestTex.width, forestTex.height));
      sp.position.set(tx, ty);
      sp.alpha = 0.92;
      outerTrees.addChild(sp);
    }
    world.addChild(outerTrees);
  }

  // Cobblestone central plaza & 4 warm sandstone avenues radiating through the citadel gates
  const roadG = new Graphics();
  const mid = total / 2;
  // Sandstone avenue borders
  roadG.roundRect(mid - 16, 16, 32, total - 32, 6).fill({ color: 0xb0986e, alpha: 0.48 });
  roadG.roundRect(16, mid - 16, total - 32, 32, 6).fill({ color: 0xb0986e, alpha: 0.48 });
  // Lighter cobblestone center strips
  roadG.roundRect(mid - 11, 20, 22, total - 40, 4).fill({ color: 0xd9c79e, alpha: 0.56 });
  roadG.roundRect(20, mid - 11, total - 40, 22, 4).fill({ color: 0xd9c79e, alpha: 0.56 });
  // Central Town Hall courtyard plaza
  roadG.roundRect(mid - TILE_SIZE * 1.45, mid - TILE_SIZE * 1.45, TILE_SIZE * 2.9, TILE_SIZE * 2.9, 14).fill({ color: 0xb39b70, alpha: 0.58 });
  roadG.roundRect(mid - TILE_SIZE * 1.32, mid - TILE_SIZE * 1.32, TILE_SIZE * 2.64, TILE_SIZE * 2.64, 12).fill({ color: 0xe0cea6, alpha: 0.65 });
  roadG.circle(mid, mid, TILE_SIZE * 0.95).stroke({ width: 2, color: 0x99805a, alpha: 0.45 });
  world.addChild(roadG);

  const wallG = new Graphics();
  drawSmoothDistrictWalls(wallG, total);
  world.addChild(wallG);

  const shadowG = new Graphics();
  const spriteLayer = new Container();
  const fgG = new Graphics();
  const labels: Array<{ x: number; y: number; text: string }> = [];

  // Subtle hover highlight on buildable tiles (no harsh permanent checkerboard lines!)
  if (hover && !isCityWallTile(hover.x, hover.y, city.gridSize)) {
    fgG.roundRect(
      hover.x * TILE_SIZE + 2,
      hover.y * TILE_SIZE + 2,
      TILE_SIZE - 4,
      TILE_SIZE - 4,
      4
    ).fill({ color: 0xf7da6d, alpha: 0.16 });
    fgG.roundRect(
      hover.x * TILE_SIZE + 2,
      hover.y * TILE_SIZE + 2,
      TILE_SIZE - 4,
      TILE_SIZE - 4,
      4
    ).stroke({ width: 1.5, color: 0xf7da6d, alpha: 0.65 });
  }

  // Y-sorted render pass so roofs and trees overlap naturally
  for (let y = 0; y < city.gridSize; y++) {
    for (let x = 0; x < city.gridSize; x++) {
      if (isCityWallTile(x, y, city.gridSize)) continue;
      const tile: TileState = city.tiles[y][x];
      const spTex = spriteBank[tile.type];
      if (spTex) {
        // Unified golden-hour diagonal cast shadow pointing bottom-right
        shadowG.ellipse(
          x * TILE_SIZE + TILE_SIZE / 2 + 5,
          y * TILE_SIZE + TILE_SIZE / 2 + 12,
          tile.type === "BUILDING_TOWNHALL" ? 24 : 18,
          tile.type === "BUILDING_TOWNHALL" ? 10 : 7
        ).fill({ color: 0x1a220c, alpha: 0.30 });
        const sp = new Sprite(spTex);
        sp.anchor.set(0.5);
        const isTownHall = tile.type === "BUILDING_TOWNHALL";
        const scaleMult = isTownHall ? 1.38 : 1.18;
        sp.scale.set((TILE_SIZE * scaleMult) / Math.max(spTex.width, spTex.height));
        sp.position.set(x * TILE_SIZE + TILE_SIZE / 2, y * TILE_SIZE + TILE_SIZE / 2 - (isTownHall ? 4 : 1));
        spriteLayer.addChild(sp);
      } else {
        drawTileFallback(fgG, tile.type, x, y);
      }

      if (showLevelBadges && tile.level > 0) {
        fgG.roundRect(x * TILE_SIZE + 27, y * TILE_SIZE + 2, 16, 14, 3).fill(0x2b2015);
        fgG.roundRect(x * TILE_SIZE + 27, y * TILE_SIZE + 2, 16, 14, 3).stroke({ width: 1, color: 0xe6be63 });
        labels.push({ x: x * TILE_SIZE + 35, y: y * TILE_SIZE + 9, text: String(tile.level) });
      }
      if (city.buildQueue?.some((q) => q.x === x && q.y === y)) {
        fgG.roundRect(x * TILE_SIZE + 2, y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4, 4).stroke({
          width: 2,
          color: 0x73d7ff,
          alpha: 0.9,
        });
        fgG.circle(x * TILE_SIZE + 9, y * TILE_SIZE + 9, 6).fill(0x1f3d56);
        labels.push({ x: x * TILE_SIZE + 9, y: y * TILE_SIZE + 9, text: "⚒" });
      }
    }
  }

  world.addChild(shadowG);
  world.addChild(spriteLayer);

  if (selected) {
    fgG.roundRect(selected.x * TILE_SIZE + 1, selected.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2, 4).stroke({
      width: 3,
      color: 0xe8ef48,
    });
  }

  world.addChild(fgG);

  for (const l of labels) {
    const t = new Text({ text: l.text, style: badgeStyle });
    t.anchor.set(0.5);
    t.position.set(l.x, l.y);
    world.addChild(t);
  }
}
