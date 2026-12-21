import type { CardFormatSpec, CardThemeSpec } from './types';

const grainCache = new Map<string, CanvasPattern | null>();

export function getGrainPattern(
  ctx: CanvasRenderingContext2D,
  isDark: boolean,
): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  const key = isDark ? 'dark' : 'light';
  if (grainCache.has(key)) return grainCache.get(key) ?? null;

  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  const img = tctx.createImageData(128, 128);
  const data = img.data;
  // Deterministic PRNG for clean repeatable organic wool/paper texture
  let seed = isDark ? 1337 : 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < data.length; i += 4) {
    const v = rand() > 0.5 ? 255 : 0;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = Math.floor(rand() * (isDark ? 11 : 9));
  }
  tctx.putImageData(img, 0, 0);

  // Subtle horizontal woven thread lines
  tctx.strokeStyle = isDark ? 'rgba(255,255,255,0.018)' : 'rgba(20,40,32,0.016)';
  tctx.lineWidth = 1;
  for (let y = 0; y < 128; y += 6) {
    tctx.beginPath();
    tctx.moveTo(0, y + 0.5);
    tctx.lineTo(128, y + 0.5);
    tctx.stroke();
  }

  const pattern = ctx.createPattern(tile, 'repeat');
  grainCache.set(key, pattern);
  return pattern;
}

/** Draw an authentic stepped octagonal Turkmen Teke Göl medallion */
export function drawTekeGol(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  strokeColor: string,
  fillColor: string,
  lineWidth = 2,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = fillColor;
  ctx.lineWidth = lineWidth;

  const octagonalPath = (sx: number, sy: number, chamfer: number) => {
    ctx.beginPath();
    ctx.moveTo(-sx * chamfer, -sy);
    ctx.lineTo(sx * chamfer, -sy);
    ctx.lineTo(sx, -sy * chamfer);
    ctx.lineTo(sx, sy * chamfer);
    ctx.lineTo(sx * chamfer, sy);
    ctx.lineTo(-sx * chamfer, sy);
    ctx.lineTo(-sx, sy * chamfer);
    ctx.lineTo(-sx, -sy * chamfer);
    ctx.closePath();
  };

  // Outer octagon
  octagonalPath(rx, ry, 0.44);
  ctx.fill();
  ctx.stroke();

  // Middle stepped octagon
  octagonalPath(rx * 0.78, ry * 0.78, 0.42);
  ctx.stroke();

  // Cardinal cross arms
  ctx.beginPath();
  ctx.moveTo(-rx, 0);
  ctx.lineTo(rx, 0);
  ctx.moveTo(0, -ry);
  ctx.lineTo(0, ry);
  ctx.stroke();

  // Diagonal stepped diamonds in quadrants
  const qx = rx * 0.36;
  const qy = ry * 0.36;
  const drx = rx * 0.14;
  const dry = ry * 0.14;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * qx, sy * qy - dry);
      ctx.lineTo(sx * qx + drx, sy * qy);
      ctx.lineTo(sx * qx, sy * qy + dry);
      ctx.lineTo(sx * qx - drx, sy * qy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Central diamond & star
  ctx.beginPath();
  ctx.moveTo(0, -ry * 0.32);
  ctx.lineTo(rx * 0.32, 0);
  ctx.lineTo(0, ry * 0.32);
  ctx.lineTo(-rx * 0.32, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -ry * 0.14);
  ctx.lineTo(rx * 0.14, 0);
  ctx.lineTo(0, ry * 0.14);
  ctx.lineTo(-rx * 0.14, 0);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

export function drawGolPattern(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: CardThemeSpec,
  format: CardFormatSpec,
): void {
  // Subtle diagonal woven diamond lattice behind everything
  ctx.save();
  ctx.strokeStyle = theme.patternStroke;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 1.25;
  const step = 120;
  for (let x = -h; x < w + h; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h * 0.65, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - h * 0.65, h);
    ctx.stroke();
  }
  ctx.restore();

  const medSize = format.id === 'story' ? 215 : format.id === 'post' ? 175 : 148;
  // Symmetrical large corner medallions
  drawTekeGol(ctx, 18, format.safeTop * 0.55 + 40, medSize, medSize * 0.8, theme.patternStroke, theme.patternFill, 2.2);
  drawTekeGol(ctx, w - 18, format.safeTop * 0.55 + 40, medSize, medSize * 0.8, theme.patternStroke, theme.patternFill, 2.2);
  drawTekeGol(ctx, 18, h - format.safeBottom * 0.55 - 40, medSize, medSize * 0.8, theme.patternStroke, theme.patternFill, 2.2);
  drawTekeGol(ctx, w - 18, h - format.safeBottom * 0.55 - 40, medSize, medSize * 0.8, theme.patternStroke, theme.patternFill, 2.2);

  // Subtle watermark central medallion
  ctx.save();
  ctx.globalAlpha = theme.isDark ? 0.36 : 0.4;
  const centerR = format.id === 'story' ? 350 : 285;
  drawTekeGol(ctx, w / 2, h / 2 - 20, centerR, centerR * 0.82, theme.patternStroke, 'transparent', 2);
  ctx.restore();
}

function drawKilimBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  bandHeight: number,
  strokeColor: string,
  fillColor: string,
): void {
  const unit = 54;
  const count = Math.ceil(width / unit);
  const startX = x + (width - count * unit) / 2;
  const midY = y + bandHeight / 2;

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = fillColor;
  ctx.lineWidth = 2;

  // Outer double border rails
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x + width, y + 6);
  ctx.moveTo(x, y + bandHeight - 6);
  ctx.lineTo(x + width, y + bandHeight - 6);
  ctx.moveTo(x, y + bandHeight);
  ctx.lineTo(x + width, y + bandHeight);
  ctx.stroke();

  // Stepped diamond motif across band
  for (let i = 0; i < count; i++) {
    const cx = startX + i * unit + unit / 2;
    const hw = unit * 0.38;
    const hh = bandHeight * 0.3;

    ctx.beginPath();
    ctx.moveTo(cx, midY - hh);
    ctx.lineTo(cx + hw, midY);
    ctx.lineTo(cx, midY + hh);
    ctx.lineTo(cx - hw, midY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, midY, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = strokeColor;
    ctx.fill();
    ctx.fillStyle = fillColor;
  }
  ctx.restore();
}

export function drawKilimPattern(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: CardThemeSpec,
  format: CardFormatSpec,
): void {
  // Subtle micro-diamond ground
  ctx.save();
  ctx.strokeStyle = theme.patternStroke;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 1.2;
  const gx = 68;
  const gy = 68;
  for (let y = 0; y < h + gy; y += gy) {
    for (let x = 0; x < w + gx; x += gx) {
      const ox = (Math.floor(y / gy) % 2) * (gx / 2);
      ctx.beginPath();
      ctx.moveTo(x + ox, y - 8);
      ctx.lineTo(x + ox + 8, y);
      ctx.lineTo(x + ox, y + 8);
      ctx.lineTo(x + ox - 8, y);
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();

  const bandH = 44;
  const topY = format.id === 'story' ? Math.max(88, format.safeTop - 102) : 28;
  const botY = format.id === 'story' ? h - format.safeBottom + 58 : h - 28 - bandH;
  const inset = 42;
  drawKilimBand(ctx, inset, topY, w - inset * 2, bandH, theme.patternStroke, theme.patternFill);
  drawKilimBand(ctx, inset, botY, w - inset * 2, bandH, theme.patternStroke, theme.patternFill);
}

export function drawCarpetFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: CardThemeSpec,
  format: CardFormatSpec,
): void {
  const padX = 48;
  const padTop = format.id === 'story' ? Math.max(120, format.safeTop - 68) : 44;
  const padBot = format.id === 'story' ? Math.max(130, format.safeBottom - 78) : 44;
  const x = padX;
  const y = padTop;
  const rw = w - padX * 2;
  const rh = h - padTop - padBot;
  const notch = 26;

  ctx.save();
  ctx.strokeStyle = theme.accentBorder;
  ctx.lineWidth = 2.2;

  // Outer notched architectural carpet frame
  ctx.beginPath();
  ctx.moveTo(x + notch, y);
  ctx.lineTo(x + rw - notch, y);
  ctx.lineTo(x + rw, y + notch);
  ctx.lineTo(x + rw, y + rh - notch);
  ctx.lineTo(x + rw - notch, y + rh);
  ctx.lineTo(x + notch, y + rh);
  ctx.lineTo(x, y + rh - notch);
  ctx.lineTo(x, y + notch);
  ctx.closePath();
  ctx.stroke();

  // Inner hairline border
  const ins = 14;
  ctx.strokeStyle = theme.patternStroke;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x + ins, y + ins, rw - ins * 2, rh - ins * 2, 8);
  ctx.stroke();

  // Corner mini-diamonds
  const corners: Array<[number, number]> = [
    [x + notch, y + notch],
    [x + rw - notch, y + notch],
    [x + rw - notch, y + rh - notch],
    [x + notch, y + rh - notch],
  ];
  ctx.fillStyle = theme.accent;
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 8, cy);
    ctx.lineTo(cx, cy + 8);
    ctx.lineTo(cx - 8, cy);
    ctx.closePath();
    ctx.fill();
  }

  // Cardinal side ticks
  ctx.beginPath();
  for (const sideX of [x + ins - 5, x + rw - ins + 5]) {
    ctx.moveTo(sideX, h / 2 - 14);
    ctx.lineTo(sideX + 7, h / 2);
    ctx.lineTo(sideX, h / 2 + 14);
    ctx.lineTo(sideX - 7, h / 2);
    ctx.closePath();
  }
  ctx.fillStyle = theme.patternFill;
  ctx.strokeStyle = theme.accentBorder;
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function drawDesertDunes(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: CardThemeSpec,
): void {
  ctx.save();
  // Soft sunlit orb high behind dunes
  const sunY = h * 0.28;
  const sun = ctx.createRadialGradient(w * 0.5, sunY, 12, w * 0.5, sunY, w * 0.42);
  sun.addColorStop(0, 'rgba(255, 224, 158, 0.28)');
  sun.addColorStop(0.45, 'rgba(245, 168, 92, 0.1)');
  sun.addColorStop(1, 'transparent');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Far dune ridge
  ctx.fillStyle = 'rgba(26, 12, 18, 0.34)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.8);
  ctx.bezierCurveTo(w * 0.28, h * 0.72, w * 0.56, h * 0.85, w, h * 0.76);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Mid dune ridge
  ctx.fillStyle = 'rgba(18, 8, 14, 0.42)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.86);
  ctx.bezierCurveTo(w * 0.34, h * 0.91, w * 0.68, h * 0.79, w, h * 0.85);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Subtle upper night-dusk stars
  ctx.fillStyle = theme.accent;
  const stars: Array<[number, number, number]> = [
    [0.14, 0.12, 2.2], [0.23, 0.08, 1.4], [0.78, 0.11, 2.0], [0.87, 0.16, 1.5],
    [0.11, 0.22, 1.3], [0.91, 0.08, 1.7], [0.64, 0.07, 1.2], [0.36, 0.15, 1.1],
  ];
  for (const [sx, sy, r] of stars) {
    ctx.globalAlpha = 0.22 + (r / 4) * 0.25;
    ctx.beginPath();
    ctx.arc(w * sx, h * sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawStarMandala(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: CardThemeSpec,
): void {
  ctx.save();
  const cx = w / 2;
  const cy = h * 0.45;
  const r = Math.min(w, h) * 0.36;

  ctx.strokeStyle = theme.accent;
  ctx.globalAlpha = 0.14;
  ctx.lineWidth = 1.6;

  // Concentric fine compass rings
  for (const mul of [0.88, 1.0, 1.04]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * mul, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 8-point celestial star behind headword
  ctx.globalAlpha = 0.11;
  ctx.lineWidth = 1.4;
  for (let rot = 0; rot < 2; rot++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rot * Math.PI) / 4);
    const s = r * 0.62;
    ctx.strokeRect(-s, -s, s * 2, s * 2);
    ctx.restore();
  }

  // Delicate ambient starfield
  ctx.fillStyle = theme.accent;
  const pts: Array<[number, number, number]> = [
    [0.12, 0.1, 2.3], [0.27, 0.16, 1.5], [0.72, 0.13, 2.1], [0.86, 0.09, 1.8],
    [0.18, 0.28, 1.2], [0.84, 0.27, 1.4], [0.1, 0.72, 1.6], [0.89, 0.75, 2.0],
    [0.24, 0.85, 1.3], [0.76, 0.83, 1.5], [0.5, 0.09, 1.4], [0.43, 0.14, 1.0],
  ];
  for (const [px, py, sr] of pts) {
    ctx.globalAlpha = 0.25 + (sr / 5) * 0.35;
    ctx.beginPath();
    ctx.arc(w * px, h * py, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Signature Topragh Göl divider line */
export function drawGolDividerCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfSpan: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  // Fading side hairlines
  const gradL = ctx.createLinearGradient(cx - halfSpan, cy, cx - 34, cy);
  gradL.addColorStop(0, 'transparent');
  gradL.addColorStop(1, color);
  ctx.strokeStyle = gradL;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - halfSpan, cy);
  ctx.lineTo(cx - 32, cy);
  ctx.stroke();

  const gradR = ctx.createLinearGradient(cx + 34, cy, cx + halfSpan, cy);
  gradR.addColorStop(0, color);
  gradR.addColorStop(1, 'transparent');
  ctx.strokeStyle = gradR;
  ctx.beginPath();
  ctx.moveTo(cx + 32, cy);
  ctx.lineTo(cx + halfSpan, cy);
  ctx.stroke();

  // Central Göl diamond
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 14);
  ctx.lineTo(cx + 20, cy);
  ctx.lineTo(cx, cy + 14);
  ctx.lineTo(cx - 20, cy);
  ctx.closePath();
  ctx.stroke();

  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 7);
  ctx.lineTo(cx + 10, cy);
  ctx.lineTo(cx, cy + 7);
  ctx.lineTo(cx - 10, cy);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Draw Topragh's vector crest directly (matches web/public/logo-mark.svg, zero CORS) */
export function drawTopraghCrest(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  primaryColor: string,
  goldColor: string,
  innerColor: string,
): void {
  const s = size / 128;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // Left book page
  ctx.fillStyle = primaryColor;
  ctx.beginPath();
  ctx.moveTo(61, 48);
  ctx.bezierCurveTo(47.5, 41.5, 32, 40, 21, 43.8);
  ctx.bezierCurveTo(19.8, 44.2, 19, 45.2, 19, 46.5);
  ctx.lineTo(19, 86.5);
  ctx.bezierCurveTo(19, 88.2, 20.6, 89.4, 22.3, 88.8);
  ctx.bezierCurveTo(33, 85, 48, 86.2, 61, 93.8);
  ctx.closePath();
  ctx.fill();

  // Right book page
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(67, 48);
  ctx.bezierCurveTo(80.5, 41.5, 96, 40, 107, 43.8);
  ctx.bezierCurveTo(108.2, 44.2, 109, 45.2, 109, 46.5);
  ctx.lineTo(109, 86.5);
  ctx.bezierCurveTo(109, 88.2, 107.4, 89.4, 105.7, 88.8);
  ctx.bezierCurveTo(95, 85, 80, 86.2, 67, 93.8);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Golden ribbon beneath book
  ctx.fillStyle = goldColor;
  ctx.beginPath();
  ctx.moveTo(19, 96.5);
  ctx.bezierCurveTo(34.5, 90.5, 50.2, 93, 64, 103.5);
  ctx.bezierCurveTo(77.8, 93, 93.5, 90.5, 109, 96.5);
  ctx.bezierCurveTo(109.7, 96.8, 109.6, 97.8, 108.8, 98.1);
  ctx.bezierCurveTo(93.2, 102.2, 78.5, 100.8, 64, 109.8);
  ctx.bezierCurveTo(49.5, 100.8, 34.8, 102.2, 19.2, 98.1);
  ctx.bezierCurveTo(18.4, 97.8, 18.3, 96.8, 19, 96.5);
  ctx.closePath();
  ctx.fill();

  // Golden Göl diamond
  ctx.beginPath();
  ctx.moveTo(64, 14);
  ctx.lineTo(80, 30);
  ctx.lineTo(64, 46);
  ctx.lineTo(48, 30);
  ctx.closePath();
  ctx.fill();

  // Inner counter diamond
  ctx.fillStyle = innerColor;
  ctx.beginPath();
  ctx.moveTo(64, 23.2);
  ctx.lineTo(70.8, 30);
  ctx.lineTo(64, 36.8);
  ctx.lineTo(57.2, 30);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}
