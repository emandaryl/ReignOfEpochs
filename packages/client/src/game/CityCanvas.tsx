import { useEffect, useRef } from "react";
import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import type { CityState, TileState, TileType } from "@roe/core";

interface Props {
  city: CityState;
  selected: { x: number; y: number } | null;
  onSelect: (x: number, y: number) => void;
}

const TILE_SIZE = 44;

function drawTileArt(g: Graphics, type: TileType, x: number, y: number): void {
  const px = x * TILE_SIZE;
  const py = y * TILE_SIZE;

  // Checkerboard meadow grass base (100% original procedural art)
  const grass = (x + y) % 2 === 0 ? 0x3b5930 : 0x35502b;
  g.rect(px, py, TILE_SIZE, TILE_SIZE).fill(grass);
  g.rect(px, py, TILE_SIZE, TILE_SIZE).stroke({ width: 0.6, color: 0x263a1f, alpha: 0.45 });

  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;

  switch (type) {
    case "EMPTY":
      break;
    case "RESSOURCE_FOREST":
      g.circle(cx - 8, cy + 2, 9).fill(0x1f4520);
      g.circle(cx + 8, cy + 3, 8).fill(0x214a22);
      g.circle(cx, cy - 5, 11).fill(0x285e2a);
      g.rect(cx - 2, cy + 5, 4, 9).fill(0x4b3320);
      break;
    case "RESSOURCE_STONE":
      g.roundRect(px + 7, py + 14, 22, 18, 6).fill(0x7c8284);
      g.roundRect(px + 18, py + 18, 17, 15, 5).fill(0x989fa1);
      g.roundRect(px + 12, py + 9, 14, 12, 4).fill(0xb2b8ba);
      break;
    case "RESSOURCE_IRON":
      g.poly([cx, py + 7, px + 36, cy + 4, px + 31, py + 37, px + 11, py + 35, px + 7, cy]).fill(0x524844);
      g.poly([cx - 2, py + 13, px + 29, cy + 2, px + 22, py + 28, px + 12, py + 25]).fill(0x8e5c3e);
      g.circle(cx + 4, cy + 2, 4).fill(0xc48b66);
      break;
    case "RESSOURCE_WATER":
      g.roundRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 10).fill(0x2c6b94);
      g.ellipse(cx - 4, cy - 4, 9, 3).fill({ color: 0x67a9d1, alpha: 0.55 });
      g.ellipse(cx + 6, cy + 6, 7, 2.5).fill({ color: 0x67a9d1, alpha: 0.45 });
      break;
    case "RESSOURCE_FIELDS":
      g.roundRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8, 4).fill(0xbda146);
      for (let i = 0; i < 4; i++) {
        g.rect(px + 7, py + 9 + i * 7, TILE_SIZE - 14, 2.5).fill(0x94792a);
      }
      break;
    case "BUILDING_TOWNHALL":
      g.rect(px + 6, py + 16, 32, 22).fill(0xd9ccb2);
      g.poly([px + 3, py + 17, cx, py + 4, px + 41, py + 17]).fill(0x9e322a);
      g.rect(cx - 5, py + 26, 10, 12).fill(0x563924);
      g.rect(px + 10, py + 21, 5, 5).fill(0xf2d179);
      g.rect(px + 29, py + 21, 5, 5).fill(0xf2d179);
      break;
    case "BUILDING_TOWNHOUSE":
    case "BUILDING_MARKETPLACE":
      g.rect(px + 9, py + 20, 26, 17).fill(type === "BUILDING_MARKETPLACE" ? 0xe0c89a : 0xd4c2a3);
      g.poly([px + 6, py + 21, cx, py + 9, px + 38, py + 21]).fill(
        type === "BUILDING_MARKETPLACE" ? 0x3b6e99 : 0xa34d34
      );
      g.rect(cx - 3, py + 28, 6, 9).fill(0x563924);
      break;
    case "BUILDING_WOODCUTTER":
    case "BUILDING_SAWMILL":
      g.rect(px + 8, py + 20, 28, 17).fill(0x7c5332);
      g.poly([px + 6, py + 21, cx, py + 10, px + 38, py + 21]).fill(
        type === "BUILDING_SAWMILL" ? 0xc2934b : 0x593920
      );
      g.circle(px + 14, py + 31, 4).fill(0xc49c68);
      break;
    case "BUILDING_QUARRY":
    case "BUILDING_STONEMASON":
      g.rect(px + 8, py + 18, 28, 19).fill(type === "BUILDING_STONEMASON" ? 0x8b98a0 : 0x6f7578);
      g.rect(px + 12, py + 11, 20, 9).fill(0xa5adb0);
      g.rect(cx - 4, py + 26, 8, 11).fill(0x3a3f40);
      break;
    case "BUILDING_IRONMINE":
    case "BUILDING_FOUNDRY":
      g.rect(px + 8, py + 19, 28, 18).fill(type === "BUILDING_FOUNDRY" ? 0x5f4b44 : 0x4b4340);
      g.poly([px + 6, py + 20, cx, py + 8, px + 38, py + 20]).fill(0x8c3f26);
      g.circle(cx, py + 28, 5).fill(type === "BUILDING_FOUNDRY" ? 0xf29f3d : 0x262220);
      break;
    case "BUILDING_FARM":
    case "BUILDING_MILL":
      g.rect(px + 5, py + 24, 34, 14).fill(0x9a8434);
      g.rect(px + 11, py + 13, 22, 16).fill(type === "BUILDING_MILL" ? 0xe0d2b4 : 0xc4a46e);
      g.poly([px + 9, py + 14, cx, py + 5, px + 35, py + 14]).fill(0x8f4e28);
      break;
    case "BUILDING_WAREHOUSE":
      g.rect(px + 6, py + 16, 32, 22).fill(0x8a7558);
      g.poly([px + 4, py + 17, cx, py + 8, px + 40, py + 17]).fill(0x634b2e);
      g.rect(px + 12, py + 24, 20, 14).fill(0x4a3822);
      break;
    case "BUILDING_RESEARCH_CENTER":
      g.rect(px + 10, py + 17, 24, 21).fill(0xcfd4d9);
      g.circle(cx, py + 15, 11).fill(0x3a6496);
      g.circle(cx, py + 13, 4).fill(0x8dd2ff);
      break;
    case "BUILDING_BARRACK":
    case "BUILDING_CITYGUARD_HOUSE":
    case "BUILDING_TRAINING_GROUND":
    case "BUILDING_STABLE":
    case "BUILDING_ARCANE_SPIRE": {
      const roof =
        type === "BUILDING_ARCANE_SPIRE"
          ? 0x5c3e96
          : type === "BUILDING_STABLE"
            ? 0x8f5b28
            : type === "BUILDING_TRAINING_GROUND"
              ? 0x802b2b
              : 0x455a6e;
      g.rect(px + 8, py + 17, 28, 21).fill(0xb9b1a3);
      g.poly([px + 5, py + 18, cx, py + 6, px + 39, py + 18]).fill(roof);
      g.rect(cx - 4, py + 27, 8, 11).fill(0x3d3228);
      if (type === "BUILDING_ARCANE_SPIRE") {
        g.circle(cx, py + 7, 4).fill(0xc79bff);
      }
      break;
    }
  }
}

export default function CityCanvas({ city, selected, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const worldRef = useRef<Container | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const panState = useRef({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0, moved: false });
  const zoomRef = useRef(1);

  // Initialize PixiJS Application once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    void app
      .init({
        background: 0x172015,
        resizeTo: host,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      })
      .then(() => {
        if (disposed) {
          app.destroy(true);
          return;
        }
        host.appendChild(app.canvas);
        const world = new Container();
        const total = city.gridSize * TILE_SIZE;
        const pad = 28;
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
        renderGrid(world, city, selected);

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
          const next = Math.max(0.55, Math.min(2.2, zoomRef.current * factor));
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

  // Re-render tiles whenever city state or selection changes
  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    renderGrid(world, city, selected);
  }, [city, selected]);

  return (
    <div ref={hostRef} style={{ width: "100%", height: "100%" }} />
  );
}

const badgeStyle = new TextStyle({
  fontSize: 10,
  fontWeight: "700",
  fill: 0xf7dca0,
  fontFamily: "system-ui, sans-serif",
});

function renderGrid(world: Container, city: CityState, selected: { x: number; y: number } | null): void {
  world.removeChildren();
  const g = new Graphics();
  const labels: Array<{ x: number; y: number; text: string }> = [];

  // Subtle wall border framing the 19x19 city
  const total = city.gridSize * TILE_SIZE;
  g.roundRect(-8, -8, total + 16, total + 16, 10).fill(0x524c42);
  g.roundRect(-4, -4, total + 8, total + 8, 6).stroke({ width: 2, color: 0x7c7465 });

  for (let y = 0; y < city.gridSize; y++) {
    for (let x = 0; x < city.gridSize; x++) {
      const tile: TileState = city.tiles[y][x];
      drawTileArt(g, tile.type, x, y);
      if (tile.level > 0) {
        g.roundRect(x * TILE_SIZE + 26, y * TILE_SIZE + 2, 16, 14, 3).fill(0x1f251e);
        g.roundRect(x * TILE_SIZE + 26, y * TILE_SIZE + 2, 16, 14, 3).stroke({ width: 1, color: 0xd4a84f });
        labels.push({ x: x * TILE_SIZE + 34, y: y * TILE_SIZE + 9, text: String(tile.level) });
      }
    }
  }

  if (selected) {
    g.rect(selected.x * TILE_SIZE + 1, selected.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2).stroke({
      width: 2.5,
      color: 0xf2cb72,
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
