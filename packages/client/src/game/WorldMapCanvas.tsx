import { useCallback, useEffect, useRef, useState } from "react";
import { Application, Assets, Container, Graphics, Sprite, Text, TextStyle, Texture, TilingSprite } from "pixi.js";
import type { WorldResourceNode, WorldSnapshot } from "@roe/core";

interface SelectedTarget {
  type: "dungeon" | "city";
  id: string;
}

interface Props {
  snapshot: WorldSnapshot;
  myCityId: string;
  selected: SelectedTarget | null;
  onSelect: (target: SelectedTarget) => void;
}

const TILE_PX = 64;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 1.0;
const DEFAULT_ZOOM = 0.6;
const MINIMAP_SIZE = 156;

const labelStyle = new TextStyle({
  fontSize: 12,
  fontWeight: "700",
  fill: 0xfbf2d6,
  fontFamily: "Georgia, serif",
  dropShadow: { color: 0x000000, alpha: 0.9, distance: 1.3, blur: 2 },
});

const badgeStyle = new TextStyle({
  fontSize: 10,
  fontWeight: "700",
  fill: 0xfff8e0,
  fontFamily: "system-ui, sans-serif",
});

function drawResourceNode(g: Graphics, n: WorldResourceNode, px: number, py: number, detail: boolean): void {
  const s = n.richness === 3 ? 1.25 : n.richness === 2 ? 1.0 : 0.8;
  switch (n.type) {
    case "forest":
      if (!detail) {
        g.circle(px, py, 10 * s).fill({ color: 0x265423, alpha: 0.85 });
        return;
      }
      g.ellipse(px + 2, py + 11 * s, 18 * s, 8 * s).fill({ color: 0x16220c, alpha: 0.3 });
      g.poly([px - 9 * s, py - 8 * s, px - 18 * s, py + 9 * s, px + 1 * s, py + 9 * s]).fill(0x1f4d20);
      g.poly([px + 9 * s, py - 6 * s, px, py + 10 * s, px + 18 * s, py + 10 * s]).fill(0x285e27);
      g.poly([px, py - 18 * s, px - 12 * s, py + 6 * s, px + 12 * s, py + 6 * s]).fill(0x31702c);
      break;
    case "stone":
      if (!detail) {
        g.circle(px, py, 8 * s).fill({ color: 0x9aa0a2, alpha: 0.85 });
        return;
      }
      g.ellipse(px + 2, py + 9 * s, 15 * s, 6 * s).fill({ color: 0x16220c, alpha: 0.3 });
      g.roundRect(px - 14 * s, py - 4 * s, 17 * s, 13 * s, 5).fill(0x787e80);
      g.roundRect(px - 2 * s, py - 10 * s, 15 * s, 14 * s, 5).fill(0xaab0b3);
      break;
    case "iron":
      if (!detail) {
        g.circle(px, py, 8 * s).fill({ color: 0xa6673e, alpha: 0.85 });
        return;
      }
      g.ellipse(px + 2, py + 9 * s, 15 * s, 6 * s).fill({ color: 0x16220c, alpha: 0.3 });
      g.poly([px, py - 13 * s, px + 14 * s, py + 3 * s, px + 7 * s, py + 11 * s, px - 11 * s, py + 9 * s, px - 13 * s, py - 2 * s]).fill(0x52423b);
      g.circle(px + 4 * s, py - 2 * s, 4.5 * s).fill(0xc98a5f);
      g.circle(px - 5 * s, py + 3 * s, 3.2 * s).fill(0xa3643b);
      break;
    case "fields":
      g.roundRect(px - 18 * s, py - 11 * s, 36 * s, 22 * s, 6).fill({ color: 0xc9ae49, alpha: detail ? 0.88 : 0.65 });
      if (detail) {
        for (let i = -1; i <= 1; i++) {
          g.rect(px - 13 * s, py + i * 6 * s - 1, 26 * s, 2).fill({ color: 0x947924, alpha: 0.7 });
        }
      }
      break;
    case "lake":
      g.ellipse(px, py, 22 * s, 13 * s).fill({ color: 0x9e8f66, alpha: 0.75 });
      g.ellipse(px, py, 19 * s, 10.5 * s).fill(0x2a6f9c);
      if (detail) {
        g.ellipse(px - 5 * s, py - 2 * s, 8 * s, 3 * s).fill({ color: 0x73bde6, alpha: 0.55 });
      }
      break;
  }
}

function drawDungeonCave(g: Graphics, cx: number, cy: number, type: string, cleared: boolean, detail: boolean): void {
  if (!detail) {
    g.poly([cx, cy - 16, cx + 16, cy + 12, cx - 16, cy + 12]).fill(
      cleared ? 0x69b87a : type === "Forest" ? 0x3b8a42 : type === "Hill" ? 0xc29746 : 0xa35a4b
    );
    return;
  }
  g.ellipse(cx + 2, cy + 13, 24, 10).fill({ color: 0x161b0e, alpha: 0.45 });
  const moundColor = cleared ? 0x6b6f63 : type === "Forest" ? 0x446330 : type === "Hill" ? 0x8f7a4b : 0x7c756c;
  const shadeColor = cleared ? 0x4d5047 : type === "Forest" ? 0x2c421e : type === "Hill" ? 0x635432 : 0x524d47;
  g.poly([cx - 24, cy + 12, cx - 11, cy - 13, cx + 7, cy - 16, cx + 24, cy + 12]).fill(moundColor);
  g.poly([cx + 2, cy - 15, cx + 7, cy - 16, cx + 24, cy + 12, cx + 4, cy + 12]).fill(shadeColor);
  g.poly([cx - 24, cy + 12, cx - 11, cy - 13, cx + 7, cy - 16, cx + 24, cy + 12]).stroke({
    width: 1.5,
    color: 0x2c2419,
  });
  g.roundRect(cx - 8, cy - 2, 16, 14, 6).fill(0x1b1510);
  const glow = cleared ? 0x69b87a : type === "Forest" ? 0xffb347 : type === "Hill" ? 0xff7043 : 0x5ce1e6;
  g.circle(cx, cy + 6, cleared ? 3 : 4.5).fill({ color: glow, alpha: cleared ? 0.65 : 0.94 });
}

function drawCityKeep(g: Graphics, cx: number, cy: number, color: number, isMe: boolean, detail: boolean): void {
  if (!detail) {
    g.circle(cx, cy, isMe ? 24 : 20).fill(color);
    g.circle(cx, cy, isMe ? 24 : 20).stroke({ width: 3, color: isMe ? 0xf7da6d : 0x1e160d });
    return;
  }
  g.ellipse(cx + 2, cy + 14, 24, 10).fill({ color: 0x161b0e, alpha: 0.48 });
  g.roundRect(cx - 19, cy - 4, 38, 19, 4).fill(0xcfc1a3);
  g.roundRect(cx - 19, cy - 4, 38, 19, 4).stroke({ width: 1.5, color: 0x473623 });
  g.rect(cx - 10, cy - 12, 20, 17).fill(0xe6d8ba);
  g.poly([cx - 14, cy - 11, cx, cy - 25, cx + 14, cy - 11]).fill(color);
  g.poly([cx - 14, cy - 11, cx, cy - 25, cx + 14, cy - 11]).stroke({ width: 1.3, color: 0x2b1e12 });
  g.rect(cx + 11, cy - 27, 2, 19).fill(0x3a2a1a);
  g.poly([cx + 13, cy - 27, cx + 25, cy - 21, cx + 13, cy - 15]).fill(isMe ? 0xf2cb5c : color);
}

export default function WorldMapCanvas({ snapshot, myCityId, selected, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const appRef = useRef<Application | null>(null);
  const worldRef = useRef<Container | null>(null);
  const dynamicRef = useRef<Container | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const myCityIdRef = useRef(myCityId);
  myCityIdRef.current = myCityId;

  const camRef = useRef({ x: 0, y: 0, zoom: DEFAULT_ZOOM, initialized: false });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const [zoomPct, setZoomPct] = useState(Math.round(DEFAULT_ZOOM * 100));

  const worldSize = snapshot.worldSize || 100;
  const worldPx = worldSize * TILE_PX;

  const clampCamera = useCallback((cx: number, cy: number, zoom: number, viewW: number, viewH: number) => {
    const minX = viewW - worldPx * zoom;
    const minY = viewH - worldPx * zoom;
    return {
      x: minX > 0 ? minX / 2 : Math.max(minX, Math.min(0, cx)),
      y: minY > 0 ? minY / 2 : Math.max(minY, Math.min(0, cy)),
    };
  }, [worldPx]);

  const drawMinimap = useCallback(() => {
    const canvas = minimapRef.current;
    const app = appRef.current;
    if (!canvas || !app) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const snap = snapshotRef.current;
    const w = snap.worldSize || 100;
    const scale = MINIMAP_SIZE / w;

    ctx.fillStyle = "#3f5d29";
    ctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

    // subtle terrain clusters
    for (const r of snap.resourceNodes) {
      ctx.fillStyle =
        r.type === "forest" ? "#26471f" :
        r.type === "lake" ? "#2d6f9c" :
        r.type === "stone" ? "#9aa0a2" :
        r.type === "iron" ? "#8c5737" : "#bfa344";
      ctx.fillRect(r.worldX * scale - 1, r.worldY * scale - 1, 2.5, 2.5);
    }

    // dungeons
    for (const d of snap.dungeons) {
      ctx.fillStyle = d.cleared ? "#69b87a" : "#e8a848";
      ctx.beginPath();
      ctx.arc(d.worldX * scale, d.worldY * scale, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // cities
    for (const c of snap.cities) {
      ctx.fillStyle = c.id === myCityIdRef.current ? "#4da3ff" : c.isAI ? "#e05045" : "#a870e0";
      ctx.fillRect(c.worldX * scale - 3, c.worldY * scale - 3, 6, 6);
    }

    // camera viewport box
    const cam = camRef.current;
    const vx = (-cam.x / cam.zoom / TILE_PX) * scale;
    const vy = (-cam.y / cam.zoom / TILE_PX) * scale;
    const vw = (app.screen.width / cam.zoom / TILE_PX) * scale;
    const vh = (app.screen.height / cam.zoom / TILE_PX) * scale;
    ctx.strokeStyle = "#f7da6d";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, vw, vh);
  }, []);

  const redrawDynamic = useCallback(() => {
    const app = appRef.current;
    const world = worldRef.current;
    const dyn = dynamicRef.current;
    if (!app || !world || !dyn) return;

    const cam = camRef.current;
    world.position.set(cam.x, cam.y);
    world.scale.set(cam.zoom);

    const viewLeft = -cam.x / cam.zoom - 120;
    const viewTop = -cam.y / cam.zoom - 120;
    const viewRight = viewLeft + app.screen.width / cam.zoom + 240;
    const viewBottom = viewTop + app.screen.height / cam.zoom + 240;
    const detail = cam.zoom >= 0.42;

    dyn.removeChildren();
    const g = new Graphics();
    const snap = snapshotRef.current;
    const now = Date.now();

    // Visible world resource nodes (viewport culled!)
    for (const n of snap.resourceNodes) {
      const px = n.worldX * TILE_PX;
      const py = n.worldY * TILE_PX;
      if (px < viewLeft || px > viewRight || py < viewTop || py > viewBottom) continue;
      drawResourceNode(g, n, px, py, detail);
    }

    // Active march routes + animated troop dot
    const cityById = new Map(snap.cities.map((c) => [c.id, c]));
    const dungeonById = new Map(snap.dungeons.map((d) => [d.id, d]));
    for (const m of snap.marches) {
      const src = cityById.get(m.sourceCityId);
      const dst = m.targetType === "dungeon" ? dungeonById.get(m.targetId) : cityById.get(m.targetId);
      if (!src || !dst) continue;
      const x1 = src.worldX * TILE_PX;
      const y1 = src.worldY * TILE_PX;
      const x2 = dst.worldX * TILE_PX;
      const y2 = dst.worldY * TILE_PX;
      g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 5 / cam.zoom, color: 0x3b2810, alpha: 0.55 });
      g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 2.5 / cam.zoom, color: 0xf7d774, alpha: 0.95 });

      const t = Math.max(0, Math.min(1, (now - m.departedAt) / Math.max(1, m.arrivesAt - m.departedAt)));
      const mx = x1 + (x2 - x1) * t;
      const my = y1 + (y2 - y1) * t;
      g.circle(mx, my, 7 / Math.max(0.4, cam.zoom)).fill(0xfff2a8);
      g.circle(mx, my, 7 / Math.max(0.4, cam.zoom)).stroke({ width: 1.5 / Math.max(0.4, cam.zoom), color: 0x6b3e12 });
    }

    const labels: Array<{ x: number; y: number; text: string; badge?: boolean }> = [];
    const sel = selectedRef.current;

    // Dungeons (viewport culled!)
    for (const d of snap.dungeons) {
      const px = d.worldX * TILE_PX;
      const py = d.worldY * TILE_PX;
      if (px < viewLeft || px > viewRight || py < viewTop || py > viewBottom) continue;
      if (sel?.type === "dungeon" && sel.id === d.id) {
        g.circle(px, py, 30).stroke({ width: 3.5, color: 0xf7d86e });
      }
      drawDungeonCave(g, px, py, d.type, d.cleared, detail);
      if (detail) {
        g.roundRect(px - 10, py + 14, 20, 16, 3).fill(d.cleared ? 0x2f6e27 : 0x261d14);
        g.roundRect(px - 10, py + 14, 20, 16, 3).stroke({ width: 1.2, color: 0xd9a441 });
        labels.push({ x: px, y: py + 22, text: d.cleared ? "✓" : String(d.level), badge: true });
        labels.push({ x: px, y: py - 24, text: d.type });
      }
    }

    // Cities (viewport culled!)
    for (const c of snap.cities) {
      const px = c.worldX * TILE_PX;
      const py = c.worldY * TILE_PX;
      if (px < viewLeft || px > viewRight || py < viewTop || py > viewBottom) continue;
      const isMe = c.id === myCityIdRef.current;
      if (sel?.type === "city" && sel.id === c.id) {
        g.circle(px, py, 32).stroke({ width: 3.5, color: 0xf7d86e });
      }
      drawCityKeep(g, px, py, isMe ? 0x2b6cb0 : c.isAI ? 0xa83228 : 0x7b4ca8, isMe, detail);
      if (detail || isMe) {
        labels.push({ x: px, y: py + 26, text: c.name });
      }
    }

    dyn.addChild(g);
    for (const l of labels) {
      const t = new Text({ text: l.text, style: l.badge ? badgeStyle : labelStyle });
      t.anchor.set(0.5);
      t.position.set(l.x, l.y);
      dyn.addChild(t);
    }

    drawMinimap();
  }, [drawMinimap]);

  const centerOnCity = useCallback((cityId?: string, resetZoom?: number) => {
    const app = appRef.current;
    if (!app) return;
    const snap = snapshotRef.current;
    const target = snap.cities.find((c) => c.id === (cityId ?? myCityIdRef.current)) ?? snap.cities[0];
    if (!target) return;
    const zoom = resetZoom ?? camRef.current.zoom;
    camRef.current.zoom = zoom;
    setZoomPct(Math.round(zoom * 100));
    const clamped = clampCamera(
      app.screen.width / 2 - target.worldX * TILE_PX * zoom,
      app.screen.height / 2 - target.worldY * TILE_PX * zoom,
      zoom,
      app.screen.width,
      app.screen.height
    );
    camRef.current.x = clamped.x;
    camRef.current.y = clamped.y;
    redrawDynamic();
  }, [clampCamera, redrawDynamic]);

  const setZoomAt = useCallback((nextZoom: number, pivotX?: number, pivotY?: number) => {
    const app = appRef.current;
    if (!app) return;
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    const px = pivotX ?? app.screen.width / 2;
    const py = pivotY ?? app.screen.height / 2;
    const cam = camRef.current;
    const worldX = (px - cam.x) / cam.zoom;
    const worldY = (py - cam.y) / cam.zoom;
    const clamped = clampCamera(px - worldX * z, py - worldY * z, z, app.screen.width, app.screen.height);
    cam.zoom = z;
    cam.x = clamped.x;
    cam.y = clamped.y;
    setZoomPct(Math.round(z * 100));
    redrawDynamic();
  }, [clampCamera, redrawDynamic]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    void app
      .init({
        background: 0x3b5424,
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

        const world = new Container();
        // Repeating seamless meadow base across the entire 6,400 x 6,400 px realm
        try {
          const meadowTex = await Assets.load<Texture>("/assets/city_bg.jpg");
          const tiled = new TilingSprite({ texture: meadowTex, width: worldPx, height: worldPx });
          tiled.tileScale.set(0.65);
          world.addChild(tiled);
        } catch {
          const fallback = new Graphics().rect(0, 0, worldPx, worldPx).fill(0x567832);
          world.addChild(fallback);
        }

        // Layer crisp 2x2 stitched world quadrants (world_nw, world_ne, world_sw, world_se).
        // If not yet present, fall back cleanly to 1:1 mirrored tiling of world_map.jpg (no ugly 4x zoom/blur!).
        const half = worldPx / 2;
        const quads: Array<{ url: string; x: number; y: number; flipX?: boolean; flipY?: boolean }> = [
          { url: "/assets/world_nw.jpg", x: 0, y: 0 },
          { url: "/assets/world_ne.jpg", x: half, y: 0 },
          { url: "/assets/world_sw.jpg", x: 0, y: half },
          { url: "/assets/world_se.jpg", x: half, y: half },
        ];
        try {
          const loaded = await Promise.all(quads.map((q) => Assets.load<Texture>(q.url)));
          loaded.forEach((tex, i) => {
            const sp = new Sprite(tex);
            sp.x = quads[i].x;
            sp.y = quads[i].y;
            sp.width = half;
            sp.height = half;
            world.addChild(sp);
          });

          // Softly feather the vertical/horizontal quadrant seams and blend the central river confluence
          const seamCanvas = document.createElement("canvas");
          seamCanvas.width = 512;
          seamCanvas.height = 512;
          const sctx = seamCanvas.getContext("2d")!;
          // vertical center mist
          const vg = sctx.createLinearGradient(256 - 26, 0, 256 + 26, 0);
          vg.addColorStop(0, "rgba(104, 128, 68, 0)");
          vg.addColorStop(0.5, "rgba(104, 128, 68, 0.58)");
          vg.addColorStop(1, "rgba(104, 128, 68, 0)");
          sctx.fillStyle = vg;
          sctx.fillRect(256 - 26, 0, 52, 512);
          // horizontal center mist
          const hg = sctx.createLinearGradient(0, 256 - 26, 0, 256 + 26);
          hg.addColorStop(0, "rgba(104, 128, 68, 0)");
          hg.addColorStop(0.5, "rgba(104, 128, 68, 0.58)");
          hg.addColorStop(1, "rgba(104, 128, 68, 0)");
          sctx.fillStyle = hg;
          sctx.fillRect(0, 256 - 26, 512, 52);
          // central valley confluence haze & calm lake basin where the 4 rivers meet
          const cg = sctx.createRadialGradient(256, 256, 12, 256, 256, 62);
          cg.addColorStop(0, "rgba(74, 134, 166, 0.62)");
          cg.addColorStop(0.45, "rgba(122, 146, 86, 0.45)");
          cg.addColorStop(1, "rgba(104, 128, 68, 0)");
          sctx.fillStyle = cg;
          sctx.beginPath();
          sctx.arc(256, 256, 62, 0, Math.PI * 2);
          sctx.fill();

          const seamOverlay = new Sprite(Texture.from(seamCanvas));
          seamOverlay.width = worldPx;
          seamOverlay.height = worldPx;
          world.addChild(seamOverlay);
        } catch {
          try {
            const mapTex = await Assets.load<Texture>("/assets/world_map.jpg");
            // Crisp 2x2 mirrored tile mosaic so rivers/forests never stretch past native resolution
            const tileW = worldPx / 4;
            const tileH = worldPx / 4;
            for (let ty = 0; ty < 4; ty++) {
              for (let tx = 0; tx < 4; tx++) {
                const sp = new Sprite(mapTex);
                sp.width = tileW;
                sp.height = tileH;
                sp.anchor.set(0.5);
                sp.x = tx * tileW + tileW / 2;
                sp.y = ty * tileH + tileH / 2;
                sp.scale.x = (tx % 2 === 1 ? -1 : 1) * Math.abs(sp.scale.x);
                sp.scale.y = (ty % 2 === 1 ? -1 : 1) * Math.abs(sp.scale.y);
                world.addChild(sp);
              }
            }
          } catch {
            // meadow tiling already underneath
          }
        }

        // World border frame
        const border = new Graphics().rect(0, 0, worldPx, worldPx).stroke({ width: 12, color: 0x3b2a17 });
        world.addChild(border);

        const dyn = new Container();
        world.addChild(dyn);
        app.stage.addChild(world);

        appRef.current = app;
        worldRef.current = world;
        dynamicRef.current = dyn;

        if (!camRef.current.initialized) {
          camRef.current.initialized = true;
          centerOnCity();
        } else {
          redrawDynamic();
        }

        const canvas = app.canvas;
        const onDown = (e: PointerEvent) => {
          dragRef.current = {
            active: true,
            moved: false,
            startX: e.clientX,
            startY: e.clientY,
            origX: camRef.current.x,
            origY: camRef.current.y,
          };
          canvas.style.cursor = "grabbing";
        };
        const onMove = (e: PointerEvent) => {
          const dr = dragRef.current;
          if (!dr.active) return;
          const dx = e.clientX - dr.startX;
          const dy = e.clientY - dr.startY;
          if (Math.hypot(dx, dy) > 5) dr.moved = true;
          const clamped = clampCamera(
            dr.origX + dx,
            dr.origY + dy,
            camRef.current.zoom,
            app.screen.width,
            app.screen.height
          );
          camRef.current.x = clamped.x;
          camRef.current.y = clamped.y;
          redrawDynamic();
        };
        const onUp = (e: PointerEvent) => {
          const dr = dragRef.current;
          dr.active = false;
          canvas.style.cursor = "grab";
          if (!dr.moved) {
            const rect = canvas.getBoundingClientRect();
            const wx = (e.clientX - rect.left - camRef.current.x) / camRef.current.zoom;
            const wy = (e.clientY - rect.top - camRef.current.y) / camRef.current.zoom;
            const snap = snapshotRef.current;
            const hitR = Math.max(28, 22 / camRef.current.zoom);
            let best: { type: "dungeon" | "city"; id: string; dist: number } | null = null;
            for (const d of snap.dungeons) {
              const dist = Math.hypot(wx - d.worldX * TILE_PX, wy - d.worldY * TILE_PX);
              if (dist < hitR && (!best || dist < best.dist)) best = { type: "dungeon", id: d.id, dist };
            }
            for (const c of snap.cities) {
              const dist = Math.hypot(wx - c.worldX * TILE_PX, wy - c.worldY * TILE_PX);
              if (dist < hitR && (!best || dist < best.dist)) best = { type: "city", id: c.id, dist };
            }
            if (best) onSelectRef.current({ type: best.type, id: best.id });
          }
        };
        const onWheel = (e: WheelEvent) => {
          e.preventDefault();
          const rect = canvas.getBoundingClientRect();
          const factor = e.deltaY < 0 ? 1.14 : 0.88;
          setZoomAt(camRef.current.zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
        };

        canvas.style.cursor = "grab";
        canvas.addEventListener("pointerdown", onDown);
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        canvas.addEventListener("wheel", onWheel, { passive: false });

        // Animate active march troop dots smoothly
        const animTimer = window.setInterval(() => {
          if (snapshotRef.current.marches.length > 0) redrawDynamic();
        }, 400);

        return () => {
          window.clearInterval(animTimer);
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
        dynamicRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    redrawDynamic();
  }, [snapshot, myCityId, selected, redrawDynamic]);

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const app = appRef.current;
    const canvas = minimapRef.current;
    if (!app || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / MINIMAP_SIZE;
    const fy = (e.clientY - rect.top) / MINIMAP_SIZE;
    const zoom = camRef.current.zoom;
    const clamped = clampCamera(
      app.screen.width / 2 - fx * worldPx * zoom,
      app.screen.height / 2 - fy * worldPx * zoom,
      zoom,
      app.screen.width,
      app.screen.height
    );
    camRef.current.x = clamped.x;
    camRef.current.y = clamped.y;
    redrawDynamic();
  };

  return (
    <div style={{ position: "relative", width: "100%", height: 500, borderRadius: 8, overflow: "hidden", border: "2px solid var(--bronze-dark)" }}>
      <div ref={hostRef} style={{ width: "100%", height: "100%" }} />

      {/* Zoom & Home HUD */}
      <div className="map-controls">
        <button type="button" onClick={() => setZoomAt(camRef.current.zoom * 1.25)} title="Zoom in">+</button>
        <span className="map-zoom-label">{zoomPct}%</span>
        <button type="button" onClick={() => setZoomAt(camRef.current.zoom * 0.8)} title="Zoom out">−</button>
        <button type="button" onClick={() => centerOnCity(undefined, DEFAULT_ZOOM)} title="Center on your capital">Home</button>
      </div>

      {/* Clickable Minimap */}
      <canvas
        ref={minimapRef}
        width={MINIMAP_SIZE}
        height={MINIMAP_SIZE}
        className="map-minimap"
        onClick={handleMinimapClick}
        title="Click to jump anywhere on the 100×100 realm"
      />

      <div className="canvas-hint">Drag to pan · Scroll to zoom ({worldSize}×{worldSize} realm, {worldPx.toLocaleString()}×{worldPx.toLocaleString()}px)</div>
    </div>
  );
}
