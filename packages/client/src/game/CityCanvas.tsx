import { useEffect, useRef } from "react";
import { Application, Assets, Container, Graphics, Sprite, Text, TextStyle, Texture } from "pixi.js";
import type { CityState, TileState, TileType } from "@roe/core";
import { createCityMeadowCanvas } from "./painterly.js";

interface Props {
  city: CityState;
  selected: { x: number; y: number } | null;
  onSelect: (x: number, y: number) => void;
}

const TILE_SIZE = 44;

function drawShadow(g: Graphics, cx: number, cy: number, rx: number, ry: number): void {
  g.ellipse(cx + 2, cy + 12, rx, ry).fill({ color: 0x1a240e, alpha: 0.34 });
}

function drawTileArt(g: Graphics, type: TileType, x: number, y: number): void {
  const px = x * TILE_SIZE;
  const py = y * TILE_SIZE;
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;

  // Very subtle grid hint so build slots stay easy to read without breaking the meadow look
  g.rect(px, py, TILE_SIZE, TILE_SIZE).stroke({ width: 0.5, color: 0x2c4218, alpha: 0.14 });

  switch (type) {
    case "EMPTY":
      break;
    case "RESSOURCE_FOREST":
      drawShadow(g, cx, cy, 16, 7);
      // pine cluster
      g.rect(cx - 10, cy + 5, 3, 7).fill(0x4a311c);
      g.rect(cx + 7, cy + 6, 3, 6).fill(0x4a311c);
      g.rect(cx - 1, cy + 7, 3, 8).fill(0x3f2917);
      g.poly([cx - 8, cy - 8, cx - 17, cy + 7, cx + 1, cy + 7]).fill(0x1f4d20);
      g.poly([cx + 8, cy - 6, cx, cy + 8, cx + 17, cy + 8]).fill(0x285f27);
      g.poly([cx, cy - 16, cx - 11, cy + 5, cx + 11, cy + 5]).fill(0x2f6d2c);
      g.poly([cx, cy - 16, cx - 7, cy - 4, cx + 4, cy - 4]).fill(0x498f3c);
      break;
    case "RESSOURCE_STONE":
      drawShadow(g, cx, cy, 15, 7);
      g.roundRect(px + 6, py + 15, 22, 17, 6).fill(0x73797b);
      g.roundRect(px + 18, py + 18, 17, 14, 5).fill(0x8e9598);
      g.roundRect(px + 12, py + 9, 15, 13, 4).fill(0xb6bcbf);
      g.roundRect(px + 15, py + 11, 7, 4, 2).fill(0xd6dadc);
      break;
    case "RESSOURCE_IRON":
      drawShadow(g, cx, cy, 15, 7);
      g.poly([cx, py + 7, px + 36, cy + 5, px + 31, py + 36, px + 11, py + 35, px + 7, cy + 1]).fill(0x4f413c);
      g.poly([cx - 2, py + 12, px + 29, cy + 2, px + 22, py + 29, px + 12, py + 25]).fill(0x965a38);
      g.circle(cx + 5, cy + 2, 4.5).fill(0xd4966a);
      g.circle(cx - 5, cy + 6, 3).fill(0xba7c52);
      break;
    case "RESSOURCE_WATER":
      g.roundRect(px + 2, py + 4, TILE_SIZE - 4, TILE_SIZE - 8, 12).fill(0x9e8f66);
      g.roundRect(px + 4, py + 6, TILE_SIZE - 8, TILE_SIZE - 12, 10).fill(0x286a94);
      g.ellipse(cx - 4, cy - 3, 10, 3.5).fill({ color: 0x70b6de, alpha: 0.55 });
      g.ellipse(cx + 6, cy + 5, 7, 2.5).fill({ color: 0x99d1ef, alpha: 0.45 });
      break;
    case "RESSOURCE_FIELDS":
      g.roundRect(px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 10, 5).fill(0xcab04b);
      for (let i = 0; i < 4; i++) {
        g.rect(px + 7, py + 10 + i * 7, TILE_SIZE - 14, 2.5).fill(0x9a7f24);
      }
      g.rect(px + 3, py + 5, TILE_SIZE - 6, TILE_SIZE - 10).stroke({ width: 1, color: 0x7c6724, alpha: 0.6 });
      break;
    case "BUILDING_TOWNHALL":
      drawShadow(g, cx, cy + 2, 19, 8);
      g.rect(px + 5, py + 17, 34, 20).fill(0xe4d6b8);
      g.rect(px + 5, py + 17, 34, 20).stroke({ width: 1, color: 0x5c4730 });
      g.poly([px + 2, py + 18, cx, py + 4, px + 42, py + 18]).fill(0xa33228);
      // twin spires
      g.poly([px + 9, py + 14, px + 13, py + 2, px + 17, py + 14]).fill(0x47413d);
      g.poly([px + 27, py + 14, px + 31, py + 2, px + 35, py + 14]).fill(0x47413d);
      g.rect(cx - 5, py + 26, 10, 11).fill(0x52341e);
      g.rect(px + 9, py + 22, 5, 5).fill(0xf7d87c);
      g.rect(px + 30, py + 22, 5, 5).fill(0xf7d87c);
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
    case "BUILDING_WOODCUTTER":
    case "BUILDING_SAWMILL":
      drawShadow(g, cx, cy + 2, 15, 7);
      g.rect(px + 7, py + 20, 30, 16).fill(0x8a5b34);
      g.rect(px + 7, py + 20, 30, 16).stroke({ width: 0.8, color: 0x452d18 });
      g.poly([px + 5, py + 21, cx, py + 9, px + 39, py + 21]).fill(
        type === "BUILDING_SAWMILL" ? 0xc79546 : 0x5a381d
      );
      // stacked logs
      g.circle(px + 13, py + 32, 3.5).fill(0xcda46a);
      g.circle(px + 18, py + 32, 3.5).fill(0xb98d54);
      break;
    case "BUILDING_QUARRY":
    case "BUILDING_STONEMASON":
      drawShadow(g, cx, cy + 2, 15, 7);
      g.rect(px + 7, py + 18, 30, 18).fill(type === "BUILDING_STONEMASON" ? 0x9aa4a9 : 0x7a8082);
      g.rect(px + 7, py + 18, 30, 18).stroke({ width: 0.8, color: 0x464a4c });
      g.rect(px + 11, py + 11, 22, 8).fill(0xbcc2c4);
      g.rect(cx - 4, py + 26, 8, 10).fill(0x3a3f40);
      break;
    case "BUILDING_IRONMINE":
    case "BUILDING_FOUNDRY":
      drawShadow(g, cx, cy + 2, 15, 7);
      g.rect(px + 7, py + 19, 30, 17).fill(type === "BUILDING_FOUNDRY" ? 0x6e5246 : 0x524540);
      g.poly([px + 5, py + 20, cx, py + 8, px + 39, py + 20]).fill(0x964024);
      g.circle(cx, py + 28, 5.5).fill(type === "BUILDING_FOUNDRY" ? 0xffae42 : 0x26211f);
      break;
    case "BUILDING_FARM":
    case "BUILDING_MILL":
      drawShadow(g, cx, cy + 2, 16, 7);
      g.rect(px + 5, py + 24, 34, 13).fill(0xc4ab46);
      g.rect(px + 11, py + 12, 22, 16).fill(type === "BUILDING_MILL" ? 0xe8dbc0 : 0xcaa970);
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
    case "BUILDING_BARRACK":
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
      g.rect(px + 8, py + 17, 28, 20).stroke({ width: 0.8, color: 0x4d4336 });
      g.poly([px + 5, py + 18, cx, py + 5, px + 39, py + 18]).fill(roof);
      g.rect(cx - 4, py + 27, 8, 10).fill(0x3b2f23);
      if (type === "BUILDING_ARCANE_SPIRE") {
        g.circle(cx, py + 6, 4.5).fill(0xd0aaff);
      }
      break;
    }
  }
}

export default function CityCanvas({ city, selected, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const worldRef = useRef<Container | null>(null);
  const bgTexRef = useRef<Texture | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const panState = useRef({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0, moved: false });
  const zoomRef = useRef(1);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;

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

        // Try loading our generated painterly meadow background; fallback to procedural canvas
        try {
          bgTexRef.current = await Assets.load<Texture>("/assets/city_bg.jpg");
        } catch {
          const total = city.gridSize * TILE_SIZE;
          bgTexRef.current = Texture.from(createCityMeadowCanvas(total + 32, total + 32));
        }

        const world = new Container();
        const total = city.gridSize * TILE_SIZE;
        const pad = 64;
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
        renderGrid(world, city, selected, bgTexRef.current);

        const canvas = app.canvas;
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
          if (!panState.current.dragging) return;
          const dx = e.clientX - panState.current.startX;
          const dy = e.clientY - panState.current.startY;
          if (Math.hypot(dx, dy) > 4) panState.current.moved = true;
          world.x = panState.current.origX + dx;
          world.y = panState.current.origY + dy;
        };
        const onUp = (e: PointerEvent) => {
          const st = panState.current;
          st.dragging = false;
          if (!st.moved) {
            const rect = canvas.getBoundingClientRect();
            const lx = (e.clientX - rect.left - world.x) / zoomRef.current;
            const ly = (e.clientY - rect.top - world.y) / zoomRef.current;
            const tx = Math.floor(lx / TILE_SIZE);
            const ty = Math.floor(ly / TILE_SIZE);
            if (tx >= 0 && tx < city.gridSize && ty >= 0 && ty < city.gridSize) {
              onSelectRef.current(tx, ty);
            }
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

        return () => {
          canvas.removeEventListener("pointerdown", onDown);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          canvas.removeEventListener("wheel", onWheel);
        };
      });

    return () => {
      disposed = true;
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
    renderGrid(world, city, selected, bgTexRef.current);
  }, [city, selected]);

  return <div ref={hostRef} style={{ width: "100%", height: "100%" }} />;
}

const badgeStyle = new TextStyle({
  fontSize: 10,
  fontWeight: "700",
  fill: 0xf7dca0,
  fontFamily: "system-ui, sans-serif",
});

function drawCityWalls(g: Graphics, total: number): void {
  // Outer stone curtain wall
  g.roundRect(-14, -14, total + 28, total + 28, 18).stroke({ width: 14, color: 0x7a7162 });
  g.roundRect(-14, -14, total + 28, total + 28, 18).stroke({ width: 3, color: 0xb0a591 });
  g.roundRect(-20, -20, total + 40, total + 40, 22).stroke({ width: 2, color: 0x3b342b });

  // Corner watchtowers with crimson flags
  const corners = [
    [-14, -14],
    [total + 14, -14],
    [-14, total + 14],
    [total + 14, total + 14],
  ];
  for (const [tx, ty] of corners) {
    g.circle(tx, ty, 14).fill(0x8a8070);
    g.circle(tx, ty, 14).stroke({ width: 2.5, color: 0x453d32 });
    g.circle(tx, ty, 8).fill(0x635b4f);
    // flag
    g.rect(tx - 1, ty - 16, 2, 16).fill(0x3a2b1c);
    g.poly([tx + 1, ty - 16, tx + 11, ty - 12, tx + 1, ty - 8]).fill(0xa82e26);
  }

  // Subtle inner district ring around the Town Hall
  const center = total / 2;
  const ring = TILE_SIZE * 3.1;
  g.roundRect(center - ring, center - ring, ring * 2, ring * 2, 22).stroke({
    width: 5,
    color: 0x998e7b,
    alpha: 0.52,
  });
}

function renderGrid(
  world: Container,
  city: CityState,
  selected: { x: number; y: number } | null,
  bgTex: Texture | null
): void {
  world.removeChildren();
  const total = city.gridSize * TILE_SIZE;

  // Painterly meadow backdrop
  const bg = new Sprite(bgTex ?? Texture.from(createCityMeadowCanvas(total + 32, total + 32)));
  bg.x = -16;
  bg.y = -16;
  bg.width = total + 32;
  bg.height = total + 32;
  world.addChild(bg);

  const g = new Graphics();
  drawCityWalls(g, total);

  const labels: Array<{ x: number; y: number; text: string }> = [];

  for (let y = 0; y < city.gridSize; y++) {
    for (let x = 0; x < city.gridSize; x++) {
      const tile: TileState = city.tiles[y][x];
      drawTileArt(g, tile.type, x, y);
      if (tile.level > 0) {
        g.roundRect(x * TILE_SIZE + 26, y * TILE_SIZE + 2, 16, 14, 3).fill(0x2b2015);
        g.roundRect(x * TILE_SIZE + 26, y * TILE_SIZE + 2, 16, 14, 3).stroke({ width: 1, color: 0xe6be63 });
        labels.push({ x: x * TILE_SIZE + 34, y: y * TILE_SIZE + 9, text: String(tile.level) });
      }
    }
  }

  if (selected) {
    g.rect(selected.x * TILE_SIZE + 1, selected.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2).stroke({
      width: 3,
      color: 0xf7da6d,
    });
  }

  world.addChild(g);

  for (const l of labels) {
    const t = new Text({ text: l.text, style: badgeStyle });
    t.anchor.set(0.5);
    t.position.set(l.x, l.y);
    world.addChild(t);
  }
}
