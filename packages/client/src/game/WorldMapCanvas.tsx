import { useEffect, useRef } from "react";
import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import type { WorldSnapshot } from "@roe/core";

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

const WORLD_GRID = 20;
const CELL = 34;

const labelStyle = new TextStyle({
  fontSize: 10,
  fontWeight: "600",
  fill: 0xf4ecd8,
  fontFamily: "system-ui, sans-serif",
  dropShadow: { color: 0x000000, alpha: 0.75, distance: 1, blur: 1 },
});

const badgeStyle = new TextStyle({
  fontSize: 9,
  fontWeight: "700",
  fill: 0x16140c,
  fontFamily: "system-ui, sans-serif",
});

export default function WorldMapCanvas({ snapshot, myCityId, selected, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const layerRef = useRef<Container | null>(null);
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
        background: 0x162119,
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
        const layer = new Container();
        const total = WORLD_GRID * CELL;
        const pad = 24;
        const scale = Math.min(
          (host.clientWidth - pad * 2) / total,
          (host.clientHeight - pad * 2) / total
        );
        layer.scale.set(scale);
        layer.x = Math.floor((host.clientWidth - total * scale) / 2);
        layer.y = Math.floor((host.clientHeight - total * scale) / 2);
        app.stage.addChild(layer);

        appRef.current = app;
        layerRef.current = layer;
        renderWorld(layer, snapshot, myCityId, selected);

        const onClick = (e: PointerEvent) => {
          const rect = app.canvas.getBoundingClientRect();
          const lx = (e.clientX - rect.left - layer.x) / layer.scale.x;
          const ly = (e.clientY - rect.top - layer.y) / layer.scale.y;
          const snap = snapshotRef.current;

          let best: { type: "dungeon" | "city"; id: string; dist: number } | null = null;
          for (const d of snap.dungeons) {
            const dist = Math.hypot(lx - (d.worldX * CELL + CELL / 2), ly - (d.worldY * CELL + CELL / 2));
            if (dist < 22 && (!best || dist < best.dist)) best = { type: "dungeon", id: d.id, dist };
          }
          for (const c of snap.cities) {
            const dist = Math.hypot(lx - (c.worldX * CELL + CELL / 2), ly - (c.worldY * CELL + CELL / 2));
            if (dist < 22 && (!best || dist < best.dist)) best = { type: "city", id: c.id, dist };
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
    if (!layer) return;
    renderWorld(layer, snapshot, myCityId, selected);
  }, [snapshot, myCityId, selected]);

  return <div ref={hostRef} style={{ width: "100%", height: 460, borderRadius: 10, overflow: "hidden", border: "1px solid var(--border)" }} />;
}

function renderWorld(
  layer: Container,
  snapshot: WorldSnapshot,
  myCityId: string,
  selected: SelectedTarget | null
): void {
  layer.removeChildren();
  const g = new Graphics();

  // Terrain grid
  for (let y = 0; y < WORLD_GRID; y++) {
    for (let x = 0; x < WORLD_GRID; x++) {
      const shade = (x * 7 + y * 13) % 5 === 0 ? 0x243823 : (x + y) % 2 === 0 ? 0x1e301d : 0x1b2b1a;
      g.rect(x * CELL, y * CELL, CELL, CELL).fill(shade);
      g.rect(x * CELL, y * CELL, CELL, CELL).stroke({ width: 0.5, color: 0x2e452c, alpha: 0.4 });
    }
  }

  // Draw active march routes
  const cityById = new Map(snapshot.cities.map((c) => [c.id, c]));
  const dungeonById = new Map(snapshot.dungeons.map((d) => [d.id, d]));
  for (const m of snapshot.marches) {
    const src = cityById.get(m.sourceCityId);
    const dst = m.targetType === "dungeon" ? dungeonById.get(m.targetId) : cityById.get(m.targetId);
    if (!src || !dst) continue;
    g.moveTo(src.worldX * CELL + CELL / 2, src.worldY * CELL + CELL / 2)
      .lineTo(dst.worldX * CELL + CELL / 2, dst.worldY * CELL + CELL / 2)
      .stroke({ width: 2, color: 0xf2cb72, alpha: 0.85 });
  }

  const labels: Array<{ x: number; y: number; text: string; badge?: boolean }> = [];

  // Dungeons
  for (const d of snapshot.dungeons) {
    const cx = d.worldX * CELL + CELL / 2;
    const cy = d.worldY * CELL + CELL / 2;
    const isSel = selected?.type === "dungeon" && selected.id === d.id;
    const color = d.cleared
      ? 0x4b554b
      : d.type === "Forest"
        ? 0x2d7a42
        : d.type === "Hill"
          ? 0x8f7443
          : 0x7c5454;

    if (isSel) g.circle(cx, cy, 17).stroke({ width: 2.5, color: 0xf2cb72 });
    g.poly([cx, cy - 11, cx + 11, cy + 8, cx - 11, cy + 8]).fill(color);
    g.poly([cx, cy - 11, cx + 11, cy + 8, cx - 11, cy + 8]).stroke({ width: 1, color: 0x16140c });
    g.circle(cx + 8, cy - 8, 6).fill(d.cleared ? 0x79c484 : 0xd4a84f);
    labels.push({ x: cx + 8, y: cy - 8, text: d.cleared ? "✓" : String(d.level), badge: true });
    labels.push({ x: cx, y: cy + 16, text: `${d.type} Lv.${d.level}` });
  }

  // Cities
  for (const c of snapshot.cities) {
    const cx = c.worldX * CELL + CELL / 2;
    const cy = c.worldY * CELL + CELL / 2;
    const isMe = c.id === myCityId;
    const isSel = selected?.type === "city" && selected.id === c.id;

    if (isSel) g.circle(cx, cy, 18).stroke({ width: 2.5, color: 0xf2cb72 });
    g.roundRect(cx - 10, cy - 10, 20, 20, 4).fill(isMe ? 0x3b78b8 : c.isAI ? 0xb34b3b : 0x8a5cb8);
    g.roundRect(cx - 10, cy - 10, 20, 20, 4).stroke({ width: 1.5, color: isMe ? 0xf2cb72 : 0x16140c });
    labels.push({ x: cx, y: cy + 17, text: c.name });
  }

  layer.addChild(g);

  for (const l of labels) {
    const t = new Text({ text: l.text, style: l.badge ? badgeStyle : labelStyle });
    t.anchor.set(0.5);
    t.position.set(l.x, l.y);
    layer.addChild(t);
  }
}
