import { useEffect, useRef } from "react";
import { Application, Assets, Container, Graphics, Sprite, Text, TextStyle, Texture } from "pixi.js";
import type { WorldSnapshot } from "@roe/core";
import { createWorldMapCanvas } from "./painterly.js";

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

const PAD_X = 76;
const PAD_Y = 58;

function toScreen(wx: number, wy: number, viewW: number, viewH: number): { x: number; y: number } {
  return {
    x: PAD_X + (wx / 19) * Math.max(100, viewW - PAD_X * 2),
    y: PAD_Y + (wy / 19) * Math.max(100, viewH - PAD_Y * 2),
  };
}

const labelStyle = new TextStyle({
  fontSize: 11,
  fontWeight: "700",
  fill: 0xfbf2d6,
  fontFamily: "Georgia, serif",
  dropShadow: { color: 0x000000, alpha: 0.88, distance: 1.2, blur: 2 },
});

const badgeStyle = new TextStyle({
  fontSize: 10,
  fontWeight: "700",
  fill: 0xfff8e0,
  fontFamily: "system-ui, sans-serif",
});

export default function WorldMapCanvas({ snapshot, myCityId, selected, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const layerRef = useRef<Container | null>(null);
  const bgTexRef = useRef<Texture | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;

    const app = new Application();
    void app
      .init({
        background: 0x2c3b1c,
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
          bgTexRef.current = await Assets.load<Texture>("/assets/world_map.jpg");
        } catch {
          bgTexRef.current = Texture.from(createWorldMapCanvas(1280, 720));
        }

        const layer = new Container();
        app.stage.addChild(layer);

        appRef.current = app;
        layerRef.current = layer;
        renderWorld(layer, app.screen.width, app.screen.height, snapshot, myCityId, selected, bgTexRef.current);

        const onClick = (e: PointerEvent) => {
          const rect = app.canvas.getBoundingClientRect();
          const lx = e.clientX - rect.left;
          const ly = e.clientY - rect.top;
          const snap = snapshotRef.current;
          const vw = app.screen.width;
          const vh = app.screen.height;

          let best: { type: "dungeon" | "city"; id: string; dist: number } | null = null;
          for (const d of snap.dungeons) {
            const p = toScreen(d.worldX, d.worldY, vw, vh);
            const dist = Math.hypot(lx - p.x, ly - p.y);
            if (dist < 30 && (!best || dist < best.dist)) best = { type: "dungeon", id: d.id, dist };
          }
          for (const c of snap.cities) {
            const p = toScreen(c.worldX, c.worldY, vw, vh);
            const dist = Math.hypot(lx - p.x, ly - p.y);
            if (dist < 30 && (!best || dist < best.dist)) best = { type: "city", id: c.id, dist };
          }
          if (best) onSelectRef.current({ type: best.type, id: best.id });
        };

        app.canvas.addEventListener("pointerup", onClick);
        return () => app.canvas.removeEventListener("pointerup", onClick);
      });

    return () => {
      disposed = true;
      if (appRef.current) {
        appRef.current.destroy(true);
        appRef.current = null;
        layerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    const app = appRef.current;
    if (!layer || !app) return;
    renderWorld(layer, app.screen.width, app.screen.height, snapshot, myCityId, selected, bgTexRef.current);
  }, [snapshot, myCityId, selected]);

  return (
    <div
      ref={hostRef}
      style={{
        width: "100%",
        height: 460,
        borderRadius: 8,
        overflow: "hidden",
        border: "2px solid var(--bronze-dark)",
      }}
    />
  );
}

function drawDungeonCave(g: Graphics, cx: number, cy: number, type: string, cleared: boolean): void {
  g.ellipse(cx + 2, cy + 12, 22, 9).fill({ color: 0x161b0e, alpha: 0.45 });
  const moundColor = cleared ? 0x6b6f63 : type === "Forest" ? 0x446330 : type === "Hill" ? 0x8f7a4b : 0x7c756c;
  const shadeColor = cleared ? 0x4d5047 : type === "Forest" ? 0x2c421e : type === "Hill" ? 0x635432 : 0x524d47;
  g.poly([cx - 22, cy + 11, cx - 10, cy - 12, cx + 6, cy - 15, cx + 22, cy + 11]).fill(moundColor);
  g.poly([cx + 2, cy - 14, cx + 6, cy - 15, cx + 22, cy + 11, cx + 4, cy + 11]).fill(shadeColor);
  g.poly([cx - 22, cy + 11, cx - 10, cy - 12, cx + 6, cy - 15, cx + 22, cy + 11]).stroke({
    width: 1.4,
    color: 0x2c2419,
  });
  g.roundRect(cx - 7, cy - 2, 14, 13, 6).fill(0x1b1510);
  const glow = cleared ? 0x69b87a : type === "Forest" ? 0xffb347 : type === "Hill" ? 0xff7043 : 0x5ce1e6;
  g.circle(cx, cy + 6, cleared ? 3 : 4.2).fill({ color: glow, alpha: cleared ? 0.65 : 0.92 });
}

function drawCityKeep(g: Graphics, cx: number, cy: number, color: number, isMe: boolean): void {
  g.ellipse(cx + 2, cy + 13, 22, 9).fill({ color: 0x161b0e, alpha: 0.45 });
  g.roundRect(cx - 17, cy - 4, 34, 17, 4).fill(0xcfc1a3);
  g.roundRect(cx - 17, cy - 4, 34, 17, 4).stroke({ width: 1.4, color: 0x473623 });
  g.rect(cx - 9, cy - 11, 18, 16).fill(0xe6d8ba);
  g.poly([cx - 12, cy - 10, cx, cy - 22, cx + 12, cy - 10]).fill(color);
  g.poly([cx - 12, cy - 10, cx, cy - 22, cx + 12, cy - 10]).stroke({ width: 1.2, color: 0x2b1e12 });
  g.rect(cx + 10, cy - 24, 2, 18).fill(0x3a2a1a);
  g.poly([cx + 12, cy - 24, cx + 23, cy - 19, cx + 12, cy - 14]).fill(isMe ? 0xf2cb5c : color);
}

function renderWorld(
  layer: Container,
  viewW: number,
  viewH: number,
  snapshot: WorldSnapshot,
  myCityId: string,
  selected: SelectedTarget | null,
  bgTex: Texture | null
): void {
  layer.removeChildren();

  // Cover-scale ONLY the painted background texture so zero dark margins appear
  const tex = bgTex ?? Texture.from(createWorldMapCanvas(1280, 720));
  const bg = new Sprite(tex);
  const coverScale = Math.max(viewW / tex.width, viewH / tex.height);
  bg.width = tex.width * coverScale;
  bg.height = tex.height * coverScale;
  bg.x = (viewW - bg.width) / 2;
  bg.y = (viewH - bg.height) / 2;
  layer.addChild(bg);

  const g = new Graphics();

  // Active march paths
  const cityById = new Map(snapshot.cities.map((c) => [c.id, c]));
  const dungeonById = new Map(snapshot.dungeons.map((d) => [d.id, d]));
  for (const m of snapshot.marches) {
    const src = cityById.get(m.sourceCityId);
    const dst = m.targetType === "dungeon" ? dungeonById.get(m.targetId) : cityById.get(m.targetId);
    if (!src || !dst) continue;
    const p1 = toScreen(src.worldX, src.worldY, viewW, viewH);
    const p2 = toScreen(dst.worldX, dst.worldY, viewW, viewH);
    g.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ width: 4, color: 0x3b2810, alpha: 0.65 });
    g.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ width: 2.2, color: 0xf7d774, alpha: 0.95 });
  }

  const labels: Array<{ x: number; y: number; text: string; badge?: boolean }> = [];

  for (const d of snapshot.dungeons) {
    const p = toScreen(d.worldX, d.worldY, viewW, viewH);
    const isSel = selected?.type === "dungeon" && selected.id === d.id;
    if (isSel) g.circle(p.x, p.y, 26).stroke({ width: 3, color: 0xf7d86e });
    drawDungeonCave(g, p.x, p.y, d.type, d.cleared);
    g.roundRect(p.x - 9, p.y + 13, 18, 15, 3).fill(d.cleared ? 0x2f6e27 : 0x261d14);
    g.roundRect(p.x - 9, p.y + 13, 18, 15, 3).stroke({ width: 1.2, color: 0xd9a441 });
    labels.push({ x: p.x, y: p.y + 20.5, text: d.cleared ? "✓" : String(d.level), badge: true });
    labels.push({ x: p.x, y: p.y - 23, text: d.type });
  }

  for (const c of snapshot.cities) {
    const p = toScreen(c.worldX, c.worldY, viewW, viewH);
    const isMe = c.id === myCityId;
    const isSel = selected?.type === "city" && selected.id === c.id;
    if (isSel) g.circle(p.x, p.y, 27).stroke({ width: 3, color: 0xf7d86e });
    drawCityKeep(g, p.x, p.y, isMe ? 0x2b6cb0 : c.isAI ? 0xa83228 : 0x7b4ca8, isMe);
    labels.push({ x: p.x, y: p.y + 22, text: c.name });
  }

  layer.addChild(g);

  for (const l of labels) {
    const t = new Text({ text: l.text, style: l.badge ? badgeStyle : labelStyle });
    t.anchor.set(0.5);
    t.position.set(l.x, l.y);
    layer.addChild(t);
  }
}
