/**
 * 100% original procedural painterly terrain & map renderer.
 * Produces rich, sunlit medieval-fantasy textures with zero external copyrighted assets.
 */

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a warm, sunlit rolling meadow canvas texture for the 19×19 city view.
 */
export function createCityMeadowCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const rng = mulberry32(2026);

  // Base sunlit olive-meadow gradient
  const grad = ctx.createRadialGradient(
    width * 0.48,
    height * 0.45,
    width * 0.08,
    width * 0.5,
    height * 0.5,
    width * 0.75
  );
  grad.addColorStop(0, "#7ea346");
  grad.addColorStop(0.55, "#648935");
  grad.addColorStop(1, "#4b6d29");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Soft painterly patches of warm yellow-green and deep moss
  for (let i = 0; i < 160; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const r = 24 + rng() * 68;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const warm = rng() > 0.45;
    g.addColorStop(0, warm ? "rgba(155, 186, 78, 0.16)" : "rgba(56, 86, 30, 0.18)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle dirt footpaths radiating from the central plaza
  ctx.save();
  ctx.strokeStyle = "rgba(168, 141, 93, 0.34)";
  ctx.lineWidth = 18;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(width * 0.5, height * 0.08);
  ctx.lineTo(width * 0.5, height * 0.92);
  ctx.moveTo(width * 0.08, height * 0.5);
  ctx.lineTo(width * 0.92, height * 0.5);
  ctx.stroke();
  ctx.restore();

  // Tiny wildflower & grass blade speckles
  for (let i = 0; i < 900; i++) {
    const x = rng() * width;
    const y = rng() * height;
    ctx.fillStyle =
      rng() > 0.94
        ? "rgba(246, 232, 168, 0.42)"
        : rng() > 0.5
          ? "rgba(145, 178, 72, 0.25)"
          : "rgba(42, 68, 22, 0.22)";
    ctx.fillRect(x, y, 2 + rng() * 2, 1 + rng() * 2);
  }

  return canvas;
}

/**
 * Generates a full-bleed painterly medieval world map with rolling hills,
 * a winding blue river, scattered pine forests, and mountain ridges.
 */
export function createWorldMapCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const rng = mulberry32(7731);

  // Lush sunlit valley gradient
  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, "#5e7d34");
  base.addColorStop(0.42, "#75943f");
  base.addColorStop(0.75, "#5c7a30");
  base.addColorStop(1, "#486126");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  // Soft sunlit elevation contours
  for (let i = 0; i < 120; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const rx = 40 + rng() * 110;
    const ry = 25 + rng() * 75;
    const g = ctx.createRadialGradient(x, y, 5, x, y, rx);
    const light = rng() > 0.48;
    g.addColorStop(0, light ? "rgba(176, 198, 92, 0.18)" : "rgba(46, 66, 26, 0.20)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Winding sunlit blue river cutting west-to-east with gentle curves
  const drawRiver = (offsetX: number, offsetY: number, lineWidth: number, color: string) => {
    ctx.beginPath();
    ctx.moveTo(-20 + offsetX, height * 0.56 + offsetY);
    for (let x = 0; x <= width + 30; x += 40) {
      const t = x / width;
      const y =
        height * 0.56 +
        Math.sin(t * Math.PI * 3.1) * 34 +
        Math.cos(t * Math.PI * 6.4) * 12 +
        offsetY;
      ctx.lineTo(x + offsetX, y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  };
  drawRiver(0, 3, 24, "rgba(70, 56, 36, 0.42)"); // muddy bank shadow
  drawRiver(0, 0, 18, "#c2ab77"); // sandy banks
  drawRiver(0, 0, 12, "#2f74a3"); // deep water
  drawRiver(-1, -1.5, 6, "#5ba8d6"); // sunlit riffles

  // Scenic mountain ridges (decorative backdrop)
  const drawMountain = (mx: number, my: number, size: number) => {
    ctx.save();
    // drop shadow
    ctx.fillStyle = "rgba(25, 32, 16, 0.35)";
    ctx.beginPath();
    ctx.ellipse(mx + size * 0.14, my + size * 0.44, size * 0.95, size * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    // sunlit left slope
    ctx.fillStyle = "#8a857c";
    ctx.beginPath();
    ctx.moveTo(mx, my - size * 0.85);
    ctx.lineTo(mx - size * 0.85, my + size * 0.45);
    ctx.lineTo(mx + size * 0.05, my + size * 0.48);
    ctx.closePath();
    ctx.fill();
    // shaded right slope
    ctx.fillStyle = "#56534e";
    ctx.beginPath();
    ctx.moveTo(mx, my - size * 0.85);
    ctx.lineTo(mx + size * 0.85, my + size * 0.45);
    ctx.lineTo(mx + size * 0.05, my + size * 0.48);
    ctx.closePath();
    ctx.fill();
    // snow highlight
    ctx.fillStyle = "#e5e3dc";
    ctx.beginPath();
    ctx.moveTo(mx, my - size * 0.85);
    ctx.lineTo(mx - size * 0.28, my - size * 0.36);
    ctx.lineTo(mx - size * 0.05, my - size * 0.42);
    ctx.lineTo(mx + size * 0.18, my - size * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const ridgeCoords = [
    [0.09, 0.14, 34], [0.14, 0.19, 24],
    [0.88, 0.16, 36], [0.83, 0.22, 26],
    [0.41, 0.10, 28], [0.46, 0.14, 22],
    [0.07, 0.82, 32], [0.13, 0.86, 23],
    [0.92, 0.84, 34], [0.64, 0.88, 28],
    [0.32, 0.72, 26],
  ];
  for (const [fx, fy, sz] of ridgeCoords) {
    drawMountain(fx * width, fy * height, sz);
  }

  // Painted forest clusters around the valley
  for (let i = 0; i < 165; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const tr = 5 + rng() * 9;
    ctx.fillStyle = "rgba(22, 36, 14, 0.32)";
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 3, tr, tr * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rng() > 0.5 ? "#2e5e25" : "#3a6e2d";
    ctx.beginPath();
    ctx.arc(x, y, tr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(138, 179, 68, 0.28)";
    ctx.beginPath();
    ctx.arc(x - tr * 0.28, y - tr * 0.28, tr * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft warm parchment vignette along outer edge
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    width * 0.32,
    width * 0.5,
    height * 0.5,
    width * 0.62
  );
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(38, 28, 14, 0.48)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return canvas;
}
