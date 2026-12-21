import { foldTurkmen } from '../normalize.ts';
import { buildShareCaption, getCanonicalWordUrl } from './renderer.ts';
import type { CardFormatId, CardPatternId, CardThemeId, ShareWordPayload } from './types.ts';

export const SHARE_PREFS_KEY = 'topragh-share-prefs';

export type SharePrefs = {
  format: CardFormatId;
  theme: CardThemeId;
  pattern: CardPatternId;
  showScript: boolean;
  showSecondaryLang: boolean;
  showMeta: boolean;
  showExtraSenses: boolean;
  customNote: string;
};

export const DEFAULT_SHARE_PREFS: SharePrefs = {
  format: 'story',
  theme: 'teke',
  pattern: 'gol',
  showScript: true,
  showSecondaryLang: true,
  showMeta: true,
  showExtraSenses: false,
  customNote: '',
};

const VALID_FORMATS = new Set<CardFormatId>(['story', 'post', 'square']);
const VALID_THEMES = new Set<CardThemeId>(['teke', 'emerald', 'parchment', 'sunset', 'night', 'turquoise']);
const VALID_PATTERNS = new Set<CardPatternId>(['gol', 'kilim', 'frame', 'minimal']);

export function buildFilename(tk: string, format: CardFormatId, theme: CardThemeId): string {
  const folded = foldTurkmen(tk || 'word')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const slug = folded || 'word';
  return `topragh-${slug}-${format}-${theme}.png`;
}

export function canNativeShareFiles(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const test = new File(['x'], 'test.png', { type: 'image/png' });
    return navigator.canShare({ files: [test] });
  } catch {
    return false;
  }
}

export function canCopyImageToClipboard(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  );
}

export async function shareImageNatively(
  blob: Blob,
  filename: string,
  word: ShareWordPayload,
  locale: 'fa' | 'en',
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canNativeShareFiles()) return 'unsupported';
  const file = new File([blob], filename, { type: 'image/png' });
  const title = locale === 'fa' ? `${word.tk} — فرهنگ توپراق` : `${word.tk} — Topragh`;
  const text = buildShareCaption(word, locale);
  try {
    await navigator.share({ files: [file], title, text });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    throw err;
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyImageToClipboard(blob: Blob): Promise<void> {
  if (!canCopyImageToClipboard()) {
    throw new Error('Image clipboard unsupported');
  }
  const item = new ClipboardItem({ 'image/png': blob });
  await navigator.clipboard.write([item]);
}

export function getSocialUrls(
  word: ShareWordPayload,
  locale: 'fa' | 'en',
): { telegram: string; whatsapp: string; x: string } {
  const url = getCanonicalWordUrl(word, locale);
  const summary =
    locale === 'fa'
      ? `${word.tk}${word.ar ? ` (${word.ar})` : ''}${word.fa ? ` — ${word.fa}` : ''}`
      : `${word.tk}${word.ar ? ` (${word.ar})` : ''}${word.en ? ` — ${word.en}` : ''}`;
  const fullText = `${summary}\n${url}`;
  return {
    telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(summary)}`,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(fullText)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(summary)}&url=${encodeURIComponent(url)}`,
  };
}

export function loadSharePrefs(): SharePrefs {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_SHARE_PREFS };
  try {
    const raw = localStorage.getItem(SHARE_PREFS_KEY);
    if (!raw) return { ...DEFAULT_SHARE_PREFS };
    const p = JSON.parse(raw) as Partial<SharePrefs>;
    return {
      format: p.format && VALID_FORMATS.has(p.format) ? p.format : DEFAULT_SHARE_PREFS.format,
      theme: p.theme && VALID_THEMES.has(p.theme) ? p.theme : DEFAULT_SHARE_PREFS.theme,
      pattern: p.pattern && VALID_PATTERNS.has(p.pattern) ? p.pattern : DEFAULT_SHARE_PREFS.pattern,
      showScript: typeof p.showScript === 'boolean' ? p.showScript : DEFAULT_SHARE_PREFS.showScript,
      showSecondaryLang:
        typeof p.showSecondaryLang === 'boolean'
          ? p.showSecondaryLang
          : DEFAULT_SHARE_PREFS.showSecondaryLang,
      showMeta: typeof p.showMeta === 'boolean' ? p.showMeta : DEFAULT_SHARE_PREFS.showMeta,
      showExtraSenses:
        typeof p.showExtraSenses === 'boolean'
          ? p.showExtraSenses
          : DEFAULT_SHARE_PREFS.showExtraSenses,
      customNote: typeof p.customNote === 'string' ? p.customNote.slice(0, 60) : '',
    };
  } catch {
    return { ...DEFAULT_SHARE_PREFS };
  }
}

export function saveSharePrefs(prefs: SharePrefs): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SHARE_PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}
