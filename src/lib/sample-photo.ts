/**
 * Generates a rich 1920x1080 procedural alpine landscape photograph ("mountain-summit-golden-hour.png")
 * so users can test compression, compare slider, side-by-side view, and loupe inspection immediately
 * without uploading a file. Pure client-side Canvas 2D — zero network fetches.
 */
export async function generateSample1080pPhoto(): Promise<File> {
  const width = 1920;
  const height = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");

  // Deterministic pseudo-random helper for repeatable organic mountain ridgelines
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Golden-hour twilight sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.68);
  sky.addColorStop(0, "#0A1024");
  sky.addColorStop(0.28, "#1B2547");
  sky.addColorStop(0.56, "#4E3A69");
  sky.addColorStop(0.76, "#B95A5E");
  sky.addColorStop(0.91, "#ED9152");
  sky.addColorStop(1, "#FCD385");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Subtle high-altitude stars
  for (let i = 0; i < 160; i++) {
    const x = rand() * width;
    const y = rand() * height * 0.36;
    const r = rand() * 1.4 + 0.3;
    const alpha = (1 - y / (height * 0.36)) * (rand() * 0.55 + 0.15);
    ctx.fillStyle = `rgba(248, 250, 252, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Solar glow behind central peak saddle
  const sunX = width * 0.58;
  const sunY = height * 0.52;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 540);
  sunGlow.addColorStop(0, "rgba(255, 248, 220, 0.96)");
  sunGlow.addColorStop(0.08, "rgba(254, 215, 130, 0.78)");
  sunGlow.addColorStop(0.25, "rgba(244, 132, 74, 0.32)");
  sunGlow.addColorStop(0.58, "rgba(180, 74, 96, 0.10)");
  sunGlow.addColorStop(1, "rgba(20, 24, 48, 0)");
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, width, height);

  // 3. Layered backlit cirrus clouds
  for (let i = 0; i < 24; i++) {
    const cx = rand() * width;
    const cy = height * (0.14 + rand() * 0.34);
    const rw = 110 + rand() * 260;
    const rh = 10 + rand() * 22;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
    cg.addColorStop(0, cy > height * 0.3 ? "rgba(255, 204, 148, 0.24)" : "rgba(148, 135, 194, 0.16)");
    cg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, rh / rw);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rw, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Helper to draw multi-octave mountain ridges with rim light
  const drawRidge = (
    baseY: number,
    amp: number,
    roughness: number,
    topColor: string,
    botColor: string,
    rimColor?: string,
    snowCaps = false
  ) => {
    const pts: Array<{ x: number; y: number }> = [];
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = t * width;
      // Dramatic central-left summit silhouette
      const peakA = Math.exp(-Math.pow((t - 0.34) / 0.16, 2)) * amp * 1.15;
      const peakB = Math.exp(-Math.pow((t - 0.72) / 0.19, 2)) * amp * 0.92;
      const peakC = Math.exp(-Math.pow((t - 0.08) / 0.13, 2)) * amp * 0.72;
      const peakD = Math.exp(-Math.pow((t - 0.95) / 0.12, 2)) * amp * 0.65;
      const detail =
        Math.sin(t * 21.3 + baseY) * amp * 0.09 * roughness +
        Math.sin(t * 49.7 + amp) * amp * 0.045 * roughness +
        Math.sin(t * 107.1) * amp * 0.02 * roughness +
        (rand() - 0.5) * amp * 0.022 * roughness;
      pts.push({ x, y: baseY - peakA - peakB - peakC - peakD + detail });
    }

    const grad = ctx.createLinearGradient(0, baseY - amp * 1.2, 0, height);
    grad.addColorStop(0, topColor);
    grad.addColorStop(1, botColor);

    ctx.beginPath();
    ctx.moveTo(0, height);
    pts.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    if (snowCaps) {
      ctx.save();
      ctx.clip();
      for (let i = 1; i < pts.length - 1; i += 2) {
        const p = pts[i];
        const next = pts[Math.min(pts.length - 1, i + 4)];
        const slope = next.y - p.y;
        const lit = slope > 0;
        const ridgeLen = 70 + rand() * 140;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + (lit ? 22 : -18) + (rand() - 0.5) * 14, p.y + ridgeLen * 0.55);
        ctx.lineTo(p.x + (lit ? -10 : 12), p.y + ridgeLen);
        ctx.closePath();
        ctx.fillStyle = lit
          ? "rgba(255, 224, 178, 0.22)"
          : "rgba(30, 41, 78, 0.34)";
        ctx.fill();
      }
      ctx.restore();
    }

    if (rimColor) {
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    return pts;
  };

  // 4. Four depth-layered mountain ranges
  drawRidge(height * 0.62, 235, 1.0, "#6E4A73", "#2A2444", "rgba(255, 200, 145, 0.42)", true);

  // Atmospheric valley mist between far & mid ridges
  const mist1 = ctx.createLinearGradient(0, height * 0.48, 0, height * 0.72);
  mist1.addColorStop(0, "rgba(253, 186, 116, 0)");
  mist1.addColorStop(0.5, "rgba(244, 162, 132, 0.26)");
  mist1.addColorStop(1, "rgba(30, 35, 62, 0)");
  ctx.fillStyle = mist1;
  ctx.fillRect(0, height * 0.48, width, height * 0.24);

  drawRidge(height * 0.68, 210, 1.25, "#3E3156", "#161B33", "rgba(251, 169, 108, 0.28)", true);
  drawRidge(height * 0.74, 155, 1.4, "#242540", "#0E1324", "rgba(99, 102, 241, 0.16)", false);

  // 5. Mirror alpine lake reflecting golden sky and silhouettes
  const lakeTop = height * 0.74;
  const lakeGrad = ctx.createLinearGradient(0, lakeTop, 0, height);
  lakeGrad.addColorStop(0, "#312C50");
  lakeGrad.addColorStop(0.28, "#1F223D");
  lakeGrad.addColorStop(0.65, "#11162B");
  lakeGrad.addColorStop(1, "#080B14");
  ctx.fillStyle = lakeGrad;
  ctx.fillRect(0, lakeTop, width, height - lakeTop);

  // Shimmering sun reflection across water ripples
  for (let y = lakeTop + 4; y < height; y += 3) {
    const depth = (y - lakeTop) / (height - lakeTop);
    const spread = 90 + depth * 380;
    const xOffset = (rand() - 0.5) * 40;
    const w = 18 + rand() * (spread * 0.65);
    const alpha = (1 - depth * 0.75) * (0.14 + rand() * 0.24);
    ctx.fillStyle =
      depth < 0.45
        ? `rgba(252, 211, 133, ${alpha.toFixed(3)})`
        : `rgba(125, 211, 252, ${(alpha * 0.35).toFixed(3)})`;
    ctx.fillRect(sunX - w / 2 + xOffset, y, w, 1.8);
  }

  // Subtle horizontal lake ripples
  for (let i = 0; i < 140; i++) {
    const y = lakeTop + rand() * (height - lakeTop);
    const x = rand() * width;
    const len = 30 + rand() * 140;
    ctx.fillStyle = `rgba(248, 250, 252, ${(0.015 + rand() * 0.04).toFixed(3)})`;
    ctx.fillRect(x, y, len, 1);
  }

  // 6. Foreground conifer silhouette banks
  const drawPine = (x: number, baseY: number, h: number) => {
    const w = h * 0.34;
    ctx.fillStyle = "#070B14";
    ctx.beginPath();
    ctx.moveTo(x, baseY - h);
    ctx.lineTo(x + w * 0.32, baseY - h * 0.66);
    ctx.lineTo(x + w * 0.16, baseY - h * 0.68);
    ctx.lineTo(x + w * 0.46, baseY - h * 0.34);
    ctx.lineTo(x + w * 0.26, baseY - h * 0.36);
    ctx.lineTo(x + w * 0.58, baseY);
    ctx.lineTo(x - w * 0.58, baseY);
    ctx.lineTo(x - w * 0.26, baseY - h * 0.36);
    ctx.lineTo(x - w * 0.46, baseY - h * 0.34);
    ctx.lineTo(x - w * 0.16, baseY - h * 0.68);
    ctx.lineTo(x - w * 0.32, baseY - h * 0.66);
    ctx.closePath();
    ctx.fill();
  };

  ctx.fillStyle = "#070B14";
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.85);
  ctx.quadraticCurveTo(width * 0.18, height * 0.89, width * 0.31, height);
  ctx.lineTo(0, height);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(width, height);
  ctx.lineTo(width, height * 0.82);
  ctx.quadraticCurveTo(width * 0.82, height * 0.87, width * 0.68, height);
  ctx.lineTo(width, height);
  ctx.fill();

  for (let i = 0; i < 20; i++) {
    const lx = rand() * width * 0.25;
    drawPine(lx, height * (0.89 + rand() * 0.12), 70 + rand() * 140);
    const rx = width - rand() * width * 0.27;
    drawPine(rx, height * (0.87 + rand() * 0.14), 80 + rand() * 165);
  }

  // Subtle fine photographic grain so lossy vs lossless comparison is genuinely revealing
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = ((rand() - 0.5) * 9) | 0;
    d[i] = Math.min(255, Math.max(0, d[i] + n));
    d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
    d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed to create sample photo"))),
      "image/png"
    );
  });

  canvas.width = 0;
  canvas.height = 0;

  return new File([blob], "mountain-summit-golden-hour.png", {
    type: "image/png",
    lastModified: Date.now(),
  });
}
