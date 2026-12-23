import { useCallback, useEffect, useRef, useState } from "react";
import { Application, Assets, Container, Graphics, Sprite, Text, TextStyle, Texture, TilingSprite } from "pixi.js";
import type { WorldSnapshot } from "@roe/core";

interface SelectedTarget {
  type: "dungeon" | "city";
  id: string;
}

interface Props {
  snapshot: WorldSnapshot;
  myCityId: string;
  selected: SelectedTarget | null;
  focusTarget?: SelectedTarget | null;
  onSelect: (target: SelectedTarget) => void;
}

const TILE_PX = 64;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 1.05;
const DEFAULT_ZOOM = 0.65;
const MINIMAP_SIZE = 156;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const labelStyle = new TextStyle({
  fontSize: 12,
  fontWeight: "700",
  fill: 0xfbf2d6,
  fontFamily: "Georgia, serif",
  dropShadow: { color: 0x000000, alpha: 0.92, distance: 1.4, blur: 2 },
});

const badgeStyle = new TextStyle({
  fontSize: 10,
  fontWeight: "700",
  fill: 0xfff8e0,
  fontFamily: "system-ui, sans-serif",
});

type SpriteBank = Record<string, Texture>;

const SPRITE_URLS: Record<string, string> = {
  forest: "/assets/sprite_forest.png",
  stone: "/assets/sprite_stone.png",
  iron: "/assets/sprite_iron.png",
  fields: "/assets/sprite_fields.png",
  lake: "/assets/sprite_lake.png",
  mountain: "/assets/sprite_mountain.png",
  dungeon: "/assets/sprite_dungeon.png",
  keep: "/assets/sprite_keep.png",
};

export default function WorldMapCanvas({ snapshot, myCityId, selected, focusTarget, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const appRef = useRef<Application | null>(null);
  const worldRef = useRef<Container | null>(null);
  const dynamicRef = useRef<Container | null>(null);
  const spritesRef = useRef<SpriteBank>({});
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const hoverRef = useRef<SelectedTarget | null>(null);
  const myCityIdRef = useRef(myCityId);
  myCityIdRef.current = myCityId;

  const camRef = useRef({ x: 0, y: 0, zoom: DEFAULT_ZOOM, initialized: false });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const [zoomPct, setZoomPct] = useState(Math.round(DEFAULT_ZOOM * 100));

  const worldSize = snapshot.worldSize || 100;
  const worldPx = worldSize * TILE_PX;

  const clampCamera = useCallback(
    (cx: number, cy: number, zoom: number, viewW: number, viewH: number) => {
      const minX = viewW - worldPx * zoom;
      const minY = viewH - worldPx * zoom;
      return {
        x: minX > 0 ? minX / 2 : Math.max(minX, Math.min(0, cx)),
        y: minY > 0 ? minY / 2 : Math.max(minY, Math.min(0, cy)),
      };
    },
    [worldPx]
  );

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

    // Southern coastal sea
    ctx.fillStyle = "#2b6f9e";
    ctx.fillRect(0, MINIMAP_SIZE * 0.9, MINIMAP_SIZE, MINIMAP_SIZE * 0.1);
    ctx.strokeStyle = "#5ba0cf";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const rx = t * MINIMAP_SIZE;
      const ry = MINIMAP_SIZE * (0.52 + Math.sin(t * Math.PI * 3.0 + 0.4) * 0.1);
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();

    for (const r of snap.resourceNodes) {
      ctx.fillStyle =
        r.type === "forest" ? "#26471f" :
        r.type === "lake" ? "#2d6f9c" :
        r.type === "stone" ? "#9aa0a2" :
        r.type === "iron" ? "#8c5737" : "#bfa344";
      ctx.fillRect(r.worldX * scale - 1, r.worldY * scale - 1, 2.5, 2.5);
    }

    for (const d of snap.dungeons) {
      ctx.fillStyle = d.cleared ? "#69b87a" : "#e8a848";
      ctx.beginPath();
      ctx.arc(d.worldX * scale, d.worldY * scale, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const c of snap.cities) {
      ctx.fillStyle = c.id === myCityIdRef.current ? "#4da3ff" : c.isAI ? "#e05045" : "#a870e0";
      ctx.fillRect(c.worldX * scale - 3, c.worldY * scale - 3, 6, 6);
    }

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

    const viewLeft = -cam.x / cam.zoom - 160;
    const viewTop = -cam.y / cam.zoom - 160;
    const viewRight = viewLeft + app.screen.width / cam.zoom + 320;
    const viewBottom = viewTop + app.screen.height / cam.zoom + 320;
    const detail = cam.zoom >= 0.4;
    const bank = spritesRef.current;

    dyn.removeChildren();
    const g = new Graphics();
    const spriteLayer = new Container();
    const snap = snapshotRef.current;
    const now = Date.now();

    // 1. World resource sprites (viewport culled; forests draw organic overlapping groves)
    for (const n of snap.resourceNodes) {
      const px = n.worldX * TILE_PX;
      const py = n.worldY * TILE_PX;
      if (px < viewLeft || px > viewRight || py < viewTop || py > viewBottom) continue;

      const tex = bank[n.type];
      if (tex && detail) {
        if (n.type === "forest" && n.richness >= 2) {
          const offsets =
            n.richness === 3
              ? [[-22, -10, 0.72], [20, -6, 0.7], [0, 12, 0.86]]
              : [[-16, -6, 0.78], [16, 8, 0.74]];
          for (const [ox, oy, mult] of offsets) {
            g.ellipse(px + ox, py + oy + 16, 26 * mult, 11 * mult).fill({ color: 0x16220e, alpha: 0.24 });
            const sp = new Sprite(tex);
            sp.anchor.set(0.5);
            sp.scale.set((78 * mult) / Math.max(tex.width, tex.height));
            sp.position.set(px + ox, py + oy);
            spriteLayer.addChild(sp);
          }
        } else {
          const targetSize = n.richness === 3 ? 96 : n.richness === 2 ? 78 : 62;
          if (n.type !== "lake" && n.type !== "fields") {
            g.ellipse(px, py + targetSize * 0.26, targetSize * 0.34, targetSize * 0.14).fill({ color: 0x16220e, alpha: 0.22 });
          }
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          sp.scale.set(targetSize / Math.max(tex.width, tex.height));
          sp.position.set(px, py);
          spriteLayer.addChild(sp);
        }
      } else {
        const col =
          n.type === "forest" ? 0x265423 :
          n.type === "lake" ? 0x2a6f9c :
          n.type === "stone" ? 0x9aa0a2 :
          n.type === "iron" ? 0xa6673e : 0xc9ae49;
        g.circle(px, py, 10).fill({ color: col, alpha: 0.85 });
      }
    }

    // 2. Active march paths + animated troop dots
    const cityById = new Map(snap.cities.map((c) => [c.id, c]));
    const dungeonById = new Map(snap.dungeons.map((d) => [d.id, d]));
    for (const m of snap.marches) {
      const src = cityById.get(m.sourceCityId);
      const dst = m.targetType === "dungeon" ? dungeonById.get(m.targetId) : cityById.get(m.targetId);
      if (!src || !dst) continue;
      const returning = m.phase === "returning";
      const isScout = m.mission === "scout";
      const x1 = (returning ? dst : src).worldX * TILE_PX;
      const y1 = (returning ? dst : src).worldY * TILE_PX;
      const x2 = (returning ? src : dst).worldX * TILE_PX;
      const y2 = (returning ? src : dst).worldY * TILE_PX;
      const trailBg = isScout ? 0x1b3c54 : returning ? 0x1b331c : 0x3b2810;
      const trailFg = isScout ? 0x5cc8ff : returning ? 0x7be088 : 0xf7d774;
      const dotFill = isScout ? 0xc2eeff : returning ? 0xb7ffc1 : 0xfff2a8;
      const dotStroke = isScout ? 0x1c5c82 : returning ? 0x205926 : 0x6b3e12;
      g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 5 / cam.zoom, color: trailBg, alpha: 0.55 });
      g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 2.5 / cam.zoom, color: trailFg, alpha: 0.95 });

      const t = Math.max(0, Math.min(1, (now - m.departedAt) / Math.max(1, m.arrivesAt - m.departedAt)));
      const mx = x1 + (x2 - x1) * t;
      const my = y1 + (y2 - y1) * t;
      g.circle(mx, my, 7 / Math.max(0.4, cam.zoom)).fill(dotFill);
      g.circle(mx, my, 7 / Math.max(0.4, cam.zoom)).stroke({ width: 1.5 / Math.max(0.4, cam.zoom), color: dotStroke });
    }

    const labels: Array<{ x: number; y: number; text: string; badge?: boolean }> = [];
    const sel = selectedRef.current;
    const hov = hoverRef.current;

    // 3. Dungeons (real painted cave sprite + contact shadow + cleaner hover/selected label)
    for (const d of snap.dungeons) {
      const px = d.worldX * TILE_PX;
      const py = d.worldY * TILE_PX;
      if (px < viewLeft || px > viewRight || py < viewTop || py > viewBottom) continue;
      const isSelected = sel?.type === "dungeon" && sel.id === d.id;
      const isHovered = hov?.type === "dungeon" && hov.id === d.id;
      if (isSelected) {
        g.circle(px, py, 44).stroke({ width: 3.5, color: 0xf7d86e });
      } else if (isHovered) {
        g.circle(px, py, 42).stroke({ width: 2, color: 0xf7e6a8, alpha: 0.7 });
      }
      const dTex = bank.dungeon;
      if (dTex && detail) {
        g.ellipse(px, py + 24, 34, 13).fill({ color: 0x16120b, alpha: 0.34 });
        const sp = new Sprite(dTex);
        sp.anchor.set(0.5);
        sp.scale.set(86 / Math.max(dTex.width, dTex.height));
        sp.alpha = d.cleared ? 0.58 : 1;
        sp.position.set(px, py);
        spriteLayer.addChild(sp);

        g.roundRect(px - 11, py + 24, 22, 17, 3).fill(d.cleared ? 0x2f6e27 : 0x261d14);
        g.roundRect(px - 11, py + 24, 22, 17, 3).stroke({ width: 1.3, color: 0xd9a441 });
        labels.push({ x: px, y: py + 32.5, text: d.cleared ? "✓" : String(d.level), badge: true });
        if (isSelected || isHovered) {
          labels.push({ x: px, y: py - 42, text: `${d.type} Dungeon` });
        }
      } else {
        g.poly([px, py - 18, px + 18, py + 14, px - 18, py + 14]).fill(d.cleared ? 0x69b87a : 0xd49a3a);
      }
    }

    // 4. Cities (tiered medieval keep size + waving pennant banner flag!)
    for (const c of snap.cities) {
      const px = c.worldX * TILE_PX;
      const py = c.worldY * TILE_PX;
      if (px < viewLeft || px > viewRight || py < viewTop || py > viewBottom) continue;
      const isMe = c.id === myCityIdRef.current;
      const isSelected = sel?.type === "city" && sel.id === c.id;
      const isHovered = hov?.type === "city" && hov.id === c.id;
      const color = isMe ? 0x2b6cb0 : c.isAI ? 0xa83228 : 0x7b4ca8;
      const trim = isMe ? 0xf7da6d : 0x24190d;
      const tierBoost = c.score >= 2500 ? 1.18 : c.score >= 800 ? 1.08 : 1;
      const baseSize = (isMe ? 114 : 100) * tierBoost;

      if (isSelected) {
        g.circle(px, py, 58 * tierBoost).stroke({ width: 4, color: 0xf7d86e });
      } else if (isHovered) {
        g.circle(px, py, 54 * tierBoost).stroke({ width: 2.2, color: 0xf7e6a8, alpha: 0.72 });
      }

      const kTex = bank.keep;
      if (kTex && detail) {
        g.ellipse(px, py + baseSize * 0.28, baseSize * 0.44, baseSize * 0.16).fill({ color: 0x16140b, alpha: 0.36 });
        const sp = new Sprite(kTex);
        sp.anchor.set(0.5);
        sp.scale.set(baseSize / Math.max(kTex.width, kTex.height));
        sp.position.set(px, py);
        spriteLayer.addChild(sp);

        // Pennant flag on flagpole above the keep (LoU-style faction banner)
        const fx = px + 6;
        const fy = py - baseSize * 0.56;
        g.moveTo(fx, py - baseSize * 0.26).lineTo(fx, fy).stroke({ width: 2.4, color: 0x2a1d11 });
        g.poly([fx, fy, fx + 34, fy + 4, fx + 27, fy + 11, fx + 34, fy + 18, fx, fy + 18]).fill(color);
        g.poly([fx, fy, fx + 34, fy + 4, fx + 27, fy + 11, fx + 34, fy + 18, fx, fy + 18]).stroke({ width: 1.4, color: trim });
        if (isMe || isSelected || isHovered || cam.zoom >= 0.52) {
          labels.push({ x: px, y: py + baseSize * 0.45, text: c.name });
        }
      } else {
        g.circle(px, py, isMe ? 24 : 20).fill(color);
        g.circle(px, py, isMe ? 24 : 20).stroke({ width: 3, color: trim });
        if (isMe) labels.push({ x: px, y: py + 32, text: c.name });
      }
    }

    dyn.addChild(spriteLayer);
    dyn.addChild(g);
    for (const l of labels) {
      const t = new Text({ text: l.text, style: l.badge ? badgeStyle : labelStyle });
      t.anchor.set(0.5);
      t.position.set(l.x, l.y);
      dyn.addChild(t);
    }

    drawMinimap();
  }, [drawMinimap]);

  const centerOnCity = useCallback(
    (cityId?: string, resetZoom?: number) => {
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
    },
    [clampCamera, redrawDynamic]
  );

  const setZoomAt = useCallback(
    (nextZoom: number, pivotX?: number, pivotY?: number) => {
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
    },
    [clampCamera, redrawDynamic]
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanupListeners: (() => void) | undefined;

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

        // Load all painted transparent PNG sprites in parallel
        const bank: SpriteBank = {};
        await Promise.all(
          Object.entries(SPRITE_URLS).map(async ([k, url]) => {
            try {
              bank[k] = await Assets.load<Texture>(url);
            } catch {
              // graceful fallback
            }
          })
        );
        spritesRef.current = bank;

        const world = new Container();

        // Seamless repeating grass tile (user's custom tile_grass.jpg!)
        try {
          const grassTex = await Assets.load<Texture>("/assets/tile_grass.jpg");
          const tiled = new TilingSprite({ texture: grassTex, width: worldPx, height: worldPx });
          tiled.tileScale.set(0.75);
          world.addChild(tiled);
        } catch {
          world.addChild(new Graphics().rect(0, 0, worldPx, worldPx).fill(0x567832));
        }

        // Layered biome washes (golden grassy hills, warm dirt plateaus, lush dark glades)
        const rand = mulberry32(hashSeed(snapshotRef.current.worldId));
        const biomeLayer = new Graphics();
        for (let i = 0; i < 48; i++) {
          const bx = rand() * worldPx;
          const by = rand() * (worldPx * 0.88);
          const rx = 220 + rand() * 380;
          const ry = 140 + rand() * 240;
          const roll = rand();
          if (roll < 0.42) {
            // Golden grassy hill patch
            biomeLayer.ellipse(bx, by, rx, ry).fill({ color: 0xb7a652, alpha: 0.16 });
            biomeLayer.ellipse(bx, by, rx * 0.62, ry * 0.62).fill({ color: 0xcaba66, alpha: 0.14 });
          } else if (roll < 0.78) {
            // Deep olive forest glade
            biomeLayer.ellipse(bx, by, rx, ry).fill({ color: 0x263f18, alpha: 0.18 });
          } else {
            // Warm highland dirt / ochre wash
            biomeLayer.ellipse(bx, by, rx * 0.8, ry * 0.75).fill({ color: 0x8f7443, alpha: 0.15 });
          }
        }
        world.addChild(biomeLayer);

        // Winding main river + branching tributary connecting to the southern coastal sea
        const riverBanks = new Graphics();
        const riverPts: Array<{ x: number; y: number }> = [];
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const x = t * worldPx;
          const y =
            worldPx * 0.52 +
            Math.sin(t * Math.PI * 3.0 + 0.4) * (worldPx * 0.1) +
            Math.cos(t * Math.PI * 6.2) * (worldPx * 0.03);
          riverPts.push({ x, y });
        }
        const branchStart = riverPts[19];
        const branchPts: Array<{ x: number; y: number }> = [];
        for (let i = 0; i <= 20; i++) {
          const t = i / 20;
          const x = branchStart.x + Math.sin(t * Math.PI * 2.2) * 190 + t * 240;
          const y = branchStart.y + t * (worldPx * 0.92 - branchStart.y);
          branchPts.push({ x, y });
        }
        const tracePts = (g: Graphics, pts: Array<{ x: number; y: number }>) => {
          g.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
        };
        const seaTopY = worldPx * 0.9;
        const coastPts: Array<{ x: number; y: number }> = [];
        for (let i = 0; i <= 32; i++) {
          const t = i / 32;
          const x = t * worldPx;
          const y = seaTopY + Math.sin(t * Math.PI * 4.5 + 0.7) * 58 + Math.cos(t * Math.PI * 9.0) * 24;
          coastPts.push({ x, y });
        }
        const traceSea = (g: Graphics, offset = 0) => {
          g.moveTo(0, worldPx);
          for (const p of coastPts) g.lineTo(p.x, p.y + offset);
          g.lineTo(worldPx, worldPx);
          g.closePath();
        };

        // River sandbanks + subtle cliff edge
        tracePts(riverBanks, riverPts);
        riverBanks.stroke({ width: 112, color: 0x3b3524, alpha: 0.25, cap: "round", join: "round" });
        tracePts(riverBanks, riverPts);
        riverBanks.stroke({ width: 88, color: 0xc2ae7c, alpha: 0.92, cap: "round", join: "round" });
        tracePts(riverBanks, branchPts);
        riverBanks.stroke({ width: 72, color: 0xc2ae7c, alpha: 0.9, cap: "round", join: "round" });
        // Coastal sand & white shoreline foam
        traceSea(riverBanks, -26);
        riverBanks.fill({ color: 0x6e5c3e, alpha: 0.52 });
        traceSea(riverBanks, -14);
        riverBanks.fill({ color: 0xc9b482, alpha: 0.95 });
        traceSea(riverBanks, -3);
        riverBanks.fill({ color: 0xe6f4fb, alpha: 0.68 });
        world.addChild(riverBanks);

        try {
          const waterTex = await Assets.load<Texture>("/assets/tile_water.jpg");
          const waterMask = new Graphics();
          tracePts(waterMask, riverPts);
          waterMask.stroke({ width: 64, color: 0xffffff, cap: "round", join: "round" });
          tracePts(waterMask, branchPts);
          waterMask.stroke({ width: 48, color: 0xffffff, cap: "round", join: "round" });
          traceSea(waterMask, 6);
          waterMask.fill(0xffffff);
          const waterSprite = new TilingSprite({ texture: waterTex, width: worldPx, height: worldPx });
          waterSprite.tileScale.set(0.65);
          waterSprite.mask = waterMask;
          world.addChild(waterMask);
          world.addChild(waterSprite);
        } catch {
          const fallbackWater = new Graphics();
          tracePts(fallbackWater, riverPts);
          fallbackWater.stroke({ width: 64, color: 0x2f74a3, alpha: 0.95, cap: "round", join: "round" });
          tracePts(fallbackWater, branchPts);
          fallbackWater.stroke({ width: 48, color: 0x2f74a3, alpha: 0.95, cap: "round", join: "round" });
          traceSea(fallbackWater, 6);
          fallbackWater.fill({ color: 0x2b6fa0, alpha: 0.95 });
          world.addChild(fallbackWater);
        }

        // Painted snow-capped mountain ranges (corners + scenic interior peaks avoiding cities/dungeons)
        const bgLandmarks = new Container();
        const bgShadows = new Graphics();
        const mTex = bank.mountain;
        if (mTex) {
          const cornerPeaks = [
            [0.06, 0.07, 290], [0.13, 0.09, 210], [0.05, 0.15, 190],
            [0.94, 0.07, 300], [0.87, 0.11, 220], [0.95, 0.16, 195],
            [0.06, 0.84, 240], [0.94, 0.83, 250],
          ];
          const placePeak = (x: number, y: number, sz: number) => {
            bgShadows.ellipse(x + 12, y + sz * 0.24, sz * 0.36, sz * 0.14).fill({ color: 0x161c12, alpha: 0.28 });
            const sp = new Sprite(mTex);
            sp.anchor.set(0.5);
            sp.scale.set(sz / Math.max(mTex.width, mTex.height));
            sp.position.set(x, y);
            bgLandmarks.addChild(sp);
          };
          for (const [fx, fy, sz] of cornerPeaks) {
            placePeak(fx * worldPx, fy * worldPx, sz);
          }

          const occupied = [
            ...snapshotRef.current.cities.map((c) => ({ x: c.worldX, y: c.worldY, r: 8 })),
            ...snapshotRef.current.dungeons.map((d) => ({ x: d.worldX, y: d.worldY, r: 5 })),
          ];
          let placed = 0;
          for (let attempt = 0; attempt < 160 && placed < 18; attempt++) {
            const tx = 10 + rand() * 80;
            const ty = 10 + rand() * 72;
            const tooClose = occupied.some((o) => Math.hypot(o.x - tx, o.y - ty) < o.r);
            if (tooClose) continue;
            occupied.push({ x: tx, y: ty, r: 6 });
            const sz = 135 + rand() * 95;
            placePeak(tx * TILE_PX, ty * TILE_PX, sz);
            if (rand() < 0.55) {
              placePeak((tx + 1.8) * TILE_PX, (ty + 0.8) * TILE_PX, sz * 0.72);
            }
            placed++;
          }
        }
        world.addChild(bgShadows);
        world.addChild(bgLandmarks);

        // Outer border
        world.addChild(new Graphics().rect(0, 0, worldPx, worldPx).stroke({ width: 12, color: 0x3b2a17 }));

        const dyn = new Container();
        world.addChild(dyn);
        app.stage.addChild(world);

        appRef.current = app;
        worldRef.current = world;
        dynamicRef.current = dyn;

        if (!camRef.current.initialized) {
          camRef.current.initialized = true;
          centerOnCity(undefined, DEFAULT_ZOOM);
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
          if (!dr.active) {
            const rect = canvas.getBoundingClientRect();
            const wx = (e.clientX - rect.left - camRef.current.x) / camRef.current.zoom;
            const wy = (e.clientY - rect.top - camRef.current.y) / camRef.current.zoom;
            const snap = snapshotRef.current;
            const hitR = Math.max(40, 32 / camRef.current.zoom);
            let nextHover: SelectedTarget | null = null;
            for (const d of snap.dungeons) {
              if (Math.hypot(wx - d.worldX * TILE_PX, wy - d.worldY * TILE_PX) < hitR) {
                nextHover = { type: "dungeon", id: d.id };
                break;
              }
            }
            if (!nextHover) {
              for (const c of snap.cities) {
                if (Math.hypot(wx - c.worldX * TILE_PX, wy - c.worldY * TILE_PX) < hitR) {
                  nextHover = { type: "city", id: c.id };
                  break;
                }
              }
            }
            const prev = hoverRef.current;
            if (prev?.type !== nextHover?.type || prev?.id !== nextHover?.id) {
              hoverRef.current = nextHover;
              canvas.style.cursor = nextHover ? "pointer" : "grab";
              redrawDynamic();
            }
            return;
          }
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
            const hitR = Math.max(40, 32 / camRef.current.zoom);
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

        const animTimer = window.setInterval(() => {
          if (snapshotRef.current.marches.length > 0) redrawDynamic();
        }, 400);

        cleanupListeners = () => {
          window.clearInterval(animTimer);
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
        dynamicRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    redrawDynamic();
  }, [snapshot, myCityId, selected, redrawDynamic]);

  // Smoothly jump camera when user clicks a Dungeon/City in the floating quick-jump list
  useEffect(() => {
    if (!focusTarget) return;
    const app = appRef.current;
    if (!app) return;
    const snap = snapshotRef.current;
    const pt =
      focusTarget.type === "dungeon"
        ? snap.dungeons.find((d) => d.id === focusTarget.id)
        : snap.cities.find((c) => c.id === focusTarget.id);
    if (!pt) return;
    const zoom = Math.max(0.58, camRef.current.zoom);
    camRef.current.zoom = zoom;
    setZoomPct(Math.round(zoom * 100));
    const clamped = clampCamera(
      app.screen.width / 2 - pt.worldX * TILE_PX * zoom,
      app.screen.height / 2 - pt.worldY * TILE_PX * zoom,
      zoom,
      app.screen.width,
      app.screen.height
    );
    camRef.current.x = clamped.x;
    camRef.current.y = clamped.y;
    redrawDynamic();
  }, [focusTarget, clampCamera, redrawDynamic]);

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
    <div className="world-viewport">
      <div ref={hostRef} style={{ width: "100%", height: "100%" }} />
      <div className="world-vignette" />

      <div className="map-controls">
        <button type="button" onClick={() => setZoomAt(camRef.current.zoom * 1.25)} title="Zoom in">+</button>
        <span className="map-zoom-label">{zoomPct}%</span>
        <button type="button" onClick={() => setZoomAt(camRef.current.zoom * 0.8)} title="Zoom out">−</button>
        <button type="button" onClick={() => centerOnCity(undefined, DEFAULT_ZOOM)} title="Center on your capital">Home</button>
      </div>

      <canvas
        ref={minimapRef}
        width={MINIMAP_SIZE}
        height={MINIMAP_SIZE}
        className="map-minimap"
        onClick={handleMinimapClick}
        title="Click to jump anywhere on the 100×100 realm"
      />

      <div className="map-compass" aria-hidden="true">N</div>
      <div className="canvas-hint">Drag to pan · Scroll to zoom · Click a keep or cave to inspect</div>
    </div>
  );
}
