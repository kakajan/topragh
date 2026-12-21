import {
  drawCarpetFrame,
  drawDesertDunes,
  drawGolDividerCanvas,
  drawGolPattern,
  drawKilimPattern,
  drawStarMandala,
  drawTopraghCrest,
  getGrainPattern,
} from './patterns.ts';
import { CARD_THEMES } from './themes.ts';
import {
  CARD_FORMATS,
  type CardOptions,
  type ShareWordPayload,
} from './types.ts';

let fontReadyPromise: Promise<void> | null = null;

/** Ensure both Vazirmatn & IBM Plex Sans weights are loaded before painting Canvas */
export function ensureCardFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return Promise.resolve();
  }
  if (!fontReadyPromise) {
    const loads = [
      document.fonts.load('400 32px "Vazirmatn"'),
      document.fonts.load('600 40px "Vazirmatn"'),
      document.fonts.load('700 64px "Vazirmatn"'),
      document.fonts.load('400 32px "IBM Plex Sans"'),
      document.fonts.load('600 40px "IBM Plex Sans"'),
      document.fonts.load('700 72px "IBM Plex Sans"'),
    ];
    fontReadyPromise = Promise.allSettled(loads).then(() => document.fonts.ready).then(() => undefined);
  }
  return fontReadyPromise;
}

export function formatNumber(n: number, locale: 'fa' | 'en'): string {
  return locale === 'fa' ? n.toLocaleString('fa-IR') : String(n);
}

/** Word-wrap supporting Persian RTL & Latin LTR with safe hard-breaking for very long tokens */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushEllipsis = (line: string): string => {
    let out = line.replace(/[،,;:.!?]+$/, '').trim();
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1).trim();
    }
    return `${out}…`;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        lines[lines.length - 1] = pushEllipsis(lines[lines.length - 1] ?? '');
        return lines;
      }
    }

    if (ctx.measureText(word).width <= maxWidth) {
      current = word;
    } else {
      // Hard-break single token wider than line
      let chunk = '';
      for (const ch of word) {
        const next = chunk + ch;
        if (ctx.measureText(next).width > maxWidth && chunk) {
          lines.push(chunk);
          if (lines.length === maxLines) {
            lines[lines.length - 1] = pushEllipsis(lines[lines.length - 1] ?? '');
            return lines;
          }
          chunk = ch;
        } else {
          chunk = next;
        }
      }
      current = chunk;
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function fitHeadwordLayout(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
): { size: number; lines: string[] } {
  const family = '"IBM Plex Sans", system-ui, sans-serif';
  // Try single line first from maxSize down to minSize
  for (let size = maxSize; size >= minSize; size -= 4) {
    ctx.font = `700 ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) {
      return { size, lines: [text] };
    }
  }
  // Wrap to 2 lines cleanly if still too wide
  const twoLineSize = Math.max(46, Math.round(minSize * 0.92));
  ctx.font = `700 ${twoLineSize}px ${family}`;
  const lines = wrapText(ctx, text, maxWidth, 2);
  // Shrink slightly if even 2 lines are tight
  if (lines.some((l) => ctx.measureText(l).width > maxWidth)) {
    const fallback = Math.max(42, twoLineSize - 8);
    ctx.font = `700 ${fallback}px ${family}`;
    return { size: fallback, lines: wrapText(ctx, text, maxWidth, 2) };
  }
  return { size: twoLineSize, lines };
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  font: string,
  bg: string,
  border: string,
  color: string,
  padX = 24,
  height = 48,
  dir: 'rtl' | 'ltr' = 'rtl',
): number {
  ctx.save();
  ctx.font = font;
  ctx.direction = dir;
  const textW = ctx.measureText(text).width;
  const width = textW + padX * 2;
  const x = cx - width / 2;
  const y = cy - height / 2;

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height / 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 1);
  ctx.restore();
  return width;
}

function drawMetadataPills(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  labels: string[],
  maxWidth: number,
  font: string,
  bg: string,
  border: string,
  color: string,
  dir: 'rtl' | 'ltr',
): number {
  if (!labels.length) return y;
  const gap = 14;
  const height = 46;
  const padX = 22;

  ctx.save();
  ctx.font = font;
  ctx.direction = dir;
  const measured = labels.map((label) => ({
    label,
    w: ctx.measureText(label).width + padX * 2,
  }));
  ctx.restore();

  // Group pills into wrapped rows
  const rows: Array<Array<{ label: string; w: number }>> = [];
  let curRow: Array<{ label: string; w: number }> = [];
  let curW = 0;
  for (const item of measured) {
    const nextW = curRow.length ? curW + gap + item.w : item.w;
    if (curRow.length && nextW > maxWidth) {
      rows.push(curRow);
      curRow = [item];
      curW = item.w;
    } else {
      curRow.push(item);
      curW = nextW;
    }
  }
  if (curRow.length) rows.push(curRow);

  let rowY = y + height / 2;
  for (const row of rows) {
    const totalW = row.reduce((acc, it) => acc + it.w, 0) + gap * (row.length - 1);
    let cursorX = dir === 'rtl' ? cx + totalW / 2 : cx - totalW / 2;
    for (const item of row) {
      const pillCx = dir === 'rtl' ? cursorX - item.w / 2 : cursorX + item.w / 2;
      drawRoundedPill(ctx, pillCx, rowY, item.label, font, bg, border, color, padX, height, dir);
      cursorX += dir === 'rtl' ? -(item.w + gap) : item.w + gap;
    }
    rowY += height + 14;
  }

  return y + rows.length * height + Math.max(0, rows.length - 1) * 14;
}

export function renderWordCard(
  canvas: HTMLCanvasElement,
  word: ShareWordPayload,
  options: CardOptions,
  scale = 1,
): void {
  const format = CARD_FORMATS[options.format];
  const theme = CARD_THEMES[options.theme];
  const w = format.width;
  const h = format.height;

  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  if (scale !== 1) ctx.scale(scale, scale);

  const isFa = options.locale === 'fa';
  const isStory = format.id === 'story';
  const isSquare = format.id === 'square';
  const fontFa = '"Vazirmatn", system-ui, sans-serif';
  const fontEn = '"IBM Plex Sans", system-ui, sans-serif';
  const contentWidth = w - format.sidePad * 2;
  const cx = w / 2;

  // 1. Background multi-stop gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w * 0.25, h);
  bgGrad.addColorStop(0, theme.bgStops[0]);
  bgGrad.addColorStop(0.55, theme.bgStops[1]);
  bgGrad.addColorStop(1, theme.bgStops[2]);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Ambient radial glows for depth
  const g1 = ctx.createRadialGradient(w * 0.5, h * 0.34, 40, w * 0.5, h * 0.34, w * 0.68);
  g1.addColorStop(0, theme.glowColor);
  g1.addColorStop(1, 'transparent');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const g2 = ctx.createRadialGradient(w * 0.16, h * 0.84, 20, w * 0.16, h * 0.84, w * 0.56);
  g2.addColorStop(0, theme.glowSecondary);
  g2.addColorStop(1, 'transparent');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Theme bespoke atmosphere
  if (theme.layoutStyle === 'horizon') {
    drawDesertDunes(ctx, w, h, theme);
  } else if (theme.layoutStyle === 'celestial') {
    drawStarMandala(ctx, w, h, theme);
  }

  // Pattern layer
  if (options.pattern === 'gol') {
    drawGolPattern(ctx, w, h, theme, format);
  } else if (options.pattern === 'kilim') {
    drawKilimPattern(ctx, w, h, theme, format);
  } else if (options.pattern === 'frame') {
    drawCarpetFrame(ctx, w, h, theme, format);
  }

  // Tactile woven grain overlay
  const grain = getGrainPattern(ctx, theme.isDark);
  if (grain) {
    ctx.save();
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Safe inner bounds
  const topAnchor = isStory ? format.safeTop + 34 : isSquare ? 96 : 112;
  const footerY = isStory ? h - format.safeBottom - 54 : isSquare ? h - 98 : h - 114;

  // 2. Top cultural tag (clean title case, zero ALL-CAPS cliché)
  const tagText = isFa ? 'واژهٔ ترکمنی' : 'Turkmen Word';
  drawRoundedPill(
    ctx,
    cx,
    topAnchor,
    tagText,
    `600 ${isSquare ? 22 : 24}px ${isFa ? fontFa : fontEn}`,
    theme.accentSoft,
    theme.accentBorder,
    theme.accentInk,
    28,
    46,
    isFa ? 'rtl' : 'ltr',
  );

  // 3. Measure all dynamic blocks first so content centers optically with zero clipping
  const headMaxSize = isStory ? 116 : isSquare ? 88 : 102;
  const headMinSize = isSquare ? 56 : 62;
  const headLayout = fitHeadwordLayout(ctx, word.tk, contentWidth - 40, headMaxSize, headMinSize);
  const headLineH = Math.round(headLayout.size * 1.14);
  const headBlockH = headLayout.lines.length * headLineH;

  const showScript = options.showScript && Boolean(word.ar?.trim());
  const scriptSize = isStory ? 56 : isSquare ? 42 : 48;
  const scriptBlockH = showScript ? scriptSize + 30 : 0;

  const dividerGap = isSquare ? 48 : 64;

  // Primary & secondary glosses
  const primaryText = isFa ? (word.fa || word.en || '') : (word.en || word.fa || '');
  const primaryIsRtl = isFa ? Boolean(word.fa) : !word.en && Boolean(word.fa);
  const secondaryText = options.showSecondaryLang
    ? isFa ? (word.fa && word.en ? word.en : '') : (word.en && word.fa ? word.fa : '')
    : '';
  const secondaryIsRtl = !primaryIsRtl;

  const panelInnerW = contentWidth - (isSquare ? 84 : 104);
  const primarySize = isStory ? 46 : isSquare ? 36 : 42;
  const primaryLineH = Math.round(primarySize * (primaryIsRtl ? 1.62 : 1.42));
  ctx.font = `${primaryIsRtl ? 700 : 600} ${primarySize}px ${primaryIsRtl ? fontFa : fontEn}`;
  const primaryLines = wrapText(ctx, primaryText, panelInnerW, isStory ? 3 : 2);
  const primaryBlockH = primaryLines.length * primaryLineH;

  const secSize = isStory ? 31 : isSquare ? 25 : 28;
  const secLineH = Math.round(secSize * (secondaryIsRtl ? 1.56 : 1.42));
  let secLines: string[] = [];
  if (secondaryText) {
    ctx.font = `400 ${secSize}px ${secondaryIsRtl ? fontFa : fontEn}`;
    secLines = wrapText(ctx, secondaryText, panelInnerW, 2);
  }
  const secBlockH = secLines.length ? 36 + secLines.length * secLineH : 0;

  // Extra senses (optional, concise)
  const extraSenses =
    options.showExtraSenses && word.senses && word.senses.length > 1
      ? word.senses.slice(0, isStory ? 3 : 2)
      : [];
  const senseSize = isStory ? 26 : 22;
  const senseLineH = Math.round(senseSize * 1.52);
  const senseLinesRendered: string[] = [];
  if (extraSenses.length) {
    ctx.font = `400 ${senseSize}px ${isFa ? fontFa : fontEn}`;
    extraSenses.forEach((s, idx) => {
      const val = isFa ? (s.fa || s.en || '') : (s.en || s.fa || '');
      if (!val) return;
      const prefix = `${formatNumber(idx + 1, options.locale)}. `;
      const wrapped = wrapText(ctx, `${prefix}${val}`, panelInnerW - 12, 1);
      if (wrapped[0]) senseLinesRendered.push(wrapped[0]);
    });
  }
  const sensesBlockH = senseLinesRendered.length ? 34 + senseLinesRendered.length * senseLineH : 0;

  const panelPadY = isSquare ? 36 : 46;
  const panelH =
    panelPadY * 2 +
    primaryBlockH +
    secBlockH +
    sensesBlockH;

  // Metadata pills (skip generic fallback POS label if uninformative)
  const metaLabels: string[] = [];
  if (options.showMeta) {
    const pos = isFa ? word.posFa : word.posEn;
    const dom = isFa ? word.domainFa : word.domainEn;
    const isGenericPos = !pos || pos === 'واژه / اسم یا صفت' || pos === 'Lexical entry';
    if (pos && !isGenericPos) metaLabels.push(pos);
    if (dom) metaLabels.push(dom);
    if (word.syllables && word.syllables > 0) {
      metaLabels.push(
        isFa
          ? `${formatNumber(word.syllables, 'fa')} هجا`
          : `${word.syllables} ${word.syllables === 1 ? 'syllable' : 'syllables'}`,
      );
    }
  }
  const metaBlockH = metaLabels.length ? 76 : 0;

  const note = options.customNote.trim().slice(0, 60);
  const noteBlockH = note ? 54 : 0;

  const totalContentH =
    headBlockH +
    scriptBlockH +
    dividerGap +
    panelH +
    metaBlockH +
    noteBlockH;

  const zoneTop = topAnchor + 56;
  const zoneBottom = footerY - 62;
  const availableH = zoneBottom - zoneTop;
  let y = zoneTop + Math.max(12, (availableH - totalContentH) / 2);

  // 4. Draw Turkmen headword (LTR)
  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `700 ${headLayout.size}px ${fontEn}`;
  ctx.fillStyle = theme.inkPrimary;
  if (theme.isDark) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = scale < 1 ? 10 : 24;
    ctx.shadowOffsetY = scale < 1 ? 3 : 6;
  }
  for (const line of headLayout.lines) {
    ctx.fillText(line, cx, y);
    y += headLineH;
  }
  ctx.restore();

  // 5. Perso-Arabic Turkmen script (RTL)
  if (showScript) {
    y += 12;
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${scriptSize}px ${fontFa}`;
    ctx.fillStyle = theme.accentInk;
    const fittedScript = wrapText(ctx, word.ar, contentWidth - 40, 1)[0] ?? word.ar;
    ctx.fillText(fittedScript, cx, y);
    ctx.restore();
    y += scriptSize + 18;
  }

  // 6. Signature Göl Divider
  const divY = y + dividerGap / 2;
  drawGolDividerCanvas(ctx, cx, divY, isSquare ? 190 : 240, theme.accent);
  y += dividerGap;

  // 7. Meaning Showcase Panel
  const panelX = format.sidePad + (isSquare ? 12 : 18);
  const panelW = w - panelX * 2;
  ctx.save();
  ctx.fillStyle = theme.surfaceFill;
  ctx.strokeStyle = theme.surfaceBorder;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(panelX, y, panelW, panelH, 28);
  ctx.fill();
  ctx.stroke();

  // Subtle top highlight hairline inside panel
  ctx.strokeStyle = theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(panelX + 36, y + 1.5);
  ctx.lineTo(panelX + panelW - 36, y + 1.5);
  ctx.stroke();
  ctx.restore();

  let py = y + panelPadY;

  // Primary meaning
  ctx.save();
  ctx.direction = primaryIsRtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `${primaryIsRtl ? 700 : 600} ${primarySize}px ${primaryIsRtl ? fontFa : fontEn}`;
  ctx.fillStyle = theme.inkPrimary;
  for (const line of primaryLines) {
    ctx.fillText(line, cx, py);
    py += primaryLineH;
  }
  ctx.restore();

  // Secondary meaning
  if (secLines.length) {
    py += 16;
    ctx.save();
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 72, py);
    ctx.lineTo(cx + 72, py);
    ctx.stroke();
    ctx.restore();
    py += 20;

    ctx.save();
    ctx.direction = secondaryIsRtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `400 ${secSize}px ${secondaryIsRtl ? fontFa : fontEn}`;
    ctx.fillStyle = theme.inkMuted;
    for (const line of secLines) {
      ctx.fillText(line, cx, py);
      py += secLineH;
    }
    ctx.restore();
  }

  // Extra senses list
  if (senseLinesRendered.length) {
    py += 18;
    ctx.save();
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(panelX + 60, py);
    ctx.lineTo(panelX + panelW - 60, py);
    ctx.stroke();
    ctx.restore();
    py += 16;

    ctx.save();
    ctx.direction = isFa ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `400 ${senseSize}px ${isFa ? fontFa : fontEn}`;
    ctx.fillStyle = theme.inkSecondary;
    for (const line of senseLinesRendered) {
      ctx.fillText(line, cx, py);
      py += senseLineH;
    }
    ctx.restore();
  }

  y += panelH;

  // 8. Metadata pills
  if (metaLabels.length) {
    y += 28;
    y = drawMetadataPills(
      ctx,
      cx,
      y,
      metaLabels,
      contentWidth - 30,
      `600 ${isSquare ? 20 : 22}px ${isFa ? fontFa : fontEn}`,
      theme.pillBg,
      theme.pillBorder,
      theme.pillInk,
      isFa ? 'rtl' : 'ltr',
    );
  }

  // 9. Optional custom signature / handle note
  if (note) {
    y += 26;
    ctx.save();
    const noteIsRtl = /[\u0600-\u06FF]/.test(note);
    ctx.direction = noteIsRtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `500 ${isSquare ? 22 : 24}px ${noteIsRtl ? fontFa : fontEn}`;
    ctx.fillStyle = theme.inkMuted;
    ctx.fillText(note, cx, y);
    ctx.restore();
  }

  // Brand Footer Stamp (Topragh Crest + Name + topragh.ir)
  const crestSize = isSquare ? 44 : 50;
  const brandLabel = isFa ? 'توپراق' : 'Topragh';
  const domainLabel = 'topragh.ir';
  ctx.save();
  const crestGap = 14;
  const sepSideGap = 18;
  ctx.font = `700 ${isSquare ? 25 : 28}px ${isFa ? fontFa : fontEn}`;
  const brandW = ctx.measureText(brandLabel).width;
  ctx.font = `500 ${isSquare ? 22 : 24}px ${fontEn}`;
  const domW = ctx.measureText(domainLabel).width;
  const lockupW = crestSize + crestGap + brandW + sepSideGap * 2 + domW;
  const startX = cx - lockupW / 2;

  drawTopraghCrest(
    ctx,
    startX,
    footerY - crestSize / 2,
    crestSize,
    theme.crestPrimary,
    theme.crestGold,
    theme.crestInner,
  );

  // Brand name (center-anchored so RTL & LTR always align symmetrically)
  const brandCenterX = startX + crestSize + crestGap + brandW / 2;
  ctx.direction = isFa ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${isSquare ? 25 : 28}px ${isFa ? fontFa : fontEn}`;
  ctx.fillStyle = theme.inkPrimary;
  ctx.fillText(brandLabel, brandCenterX, footerY + 1);

  // Subtle diamond separator
  const sepX = startX + crestSize + crestGap + brandW + sepSideGap;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.moveTo(sepX, footerY - 5);
  ctx.lineTo(sepX + 5, footerY);
  ctx.lineTo(sepX, footerY + 5);
  ctx.lineTo(sepX - 5, footerY);
  ctx.closePath();
  ctx.fill();

  // Domain (center-anchored for pixel-perfect balance)
  const domCenterX = sepX + sepSideGap + domW / 2;
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.font = `500 ${isSquare ? 22 : 24}px ${fontEn}`;
  ctx.fillStyle = theme.inkMuted;
  ctx.fillText(domainLabel, domCenterX, footerY + 1);
  ctx.restore();
  ctx.restore();
}

export async function exportWordCardBlob(
  word: ShareWordPayload,
  options: CardOptions,
): Promise<Blob> {
  await ensureCardFonts();
  const canvas = document.createElement('canvas');
  renderWordCard(canvas, word, options);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not export card image'));
      },
      'image/png',
      1,
    );
  });
}

export function getCanonicalWordUrl(word: ShareWordPayload, locale: 'fa' | 'en'): string {
  if (word.url) return word.url;
  const prefix = locale === 'en' ? '/en' : '';
  return `https://topragh.ir${prefix}/w/${encodeURIComponent(word.id)}/`;
}

export function buildShareCaption(word: ShareWordPayload, locale: 'fa' | 'en'): string {
  const url = getCanonicalWordUrl(word, locale);
  if (locale === 'fa') {
    const lines = [`${word.tk}${word.ar ? ` (${word.ar})` : ''}`];
    if (word.fa) lines.push(`معنی فارسی: ${word.fa}`);
    if (word.en) lines.push(`English: ${word.en}`);
    lines.push('');
    lines.push(url);
    lines.push('#زبان_ترکمنی #فرهنگ_ترکمنی #توپراق');
    return lines.join('\n');
  }
  const lines = [`${word.tk}${word.ar ? ` (${word.ar})` : ''}`];
  if (word.en) lines.push(`Meaning: ${word.en}`);
  if (word.fa) lines.push(`فارسی: ${word.fa}`);
  lines.push('');
  lines.push(url);
  lines.push('#Turkmen #TurkmenLanguage #Topragh');
  return lines.join('\n');
}
