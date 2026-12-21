import fs from 'node:fs';
import path from 'node:path';
import { analyzeMorphology, latinToPersoArabic } from './turkmenScript';
import type { DictEntry, WordDiscoveryItem } from './types';

let cachedEntries: DictEntry[] | null = null;
let cachedStats: DictStats | null = null;
let cachedByLetter: Map<string, DictEntry[]> | null = null;
let cachedIndexById: Map<string, number> | null = null;

export interface DictStats {
  totalEntries: number;
  lettersCount: number;
  letterCounts: Record<string, number>;
  loanwordCount: number;
  multiSenseCount: number;
  reviewedCount?: number;
  nativeEquivalentCount?: number;
  enIndexableCount: number;
  updatedAt: string;
}

export const POPULAR_IDS = new Set([
  'jem', 'sessiz', 'gury', 'meslik', 'mele', 'bes', 'tüm', 'ata',
  'dert', 'jahan', 'ses', 'kert', 'nal', 'ýaýratmak', 'sersag',
  'ýadadýan', 'delil', 'ýanynda', 'parta', 'sapak', 'ýeňlemek',
  'salam', 'sag-bol-aýtmak', 'suw', 'çörek', 'öý', 'kitap', 'mekdep', 'watan',
  'ene', 'gün', 'aý', 'ýyldyz', 'toprak', 'dost', 'söýgi', 'bagt',
]);

function canonDir(): string {
  return path.join(path.resolve(process.cwd(), '..'), 'data/canonical');
}

export function loadCanonicalEntries(): DictEntry[] {
  if (cachedEntries) return cachedEntries;
  const dir = canonDir();
  const full = path.join(dir, 'entries.json');
  const enOnly = path.join(dir, 'entries.en.json');
  const file = fs.existsSync(full) ? full : enOnly;
  cachedEntries = JSON.parse(fs.readFileSync(file, 'utf8')) as DictEntry[];
  cachedIndexById = new Map(cachedEntries.map((e, i) => [e.id, i]));
  return cachedEntries;
}

export function getEntryById(id: string | undefined | null): DictEntry | null {
  if (!id) return null;
  const entries = loadCanonicalEntries();
  const idx = cachedIndexById?.get(id);
  return idx !== undefined ? (entries[idx] ?? null) : null;
}

export function loadStats(): DictStats {
  if (cachedStats) return cachedStats;
  const file = path.join(canonDir(), 'stats.json');
  if (fs.existsSync(file)) {
    cachedStats = JSON.parse(fs.readFileSync(file, 'utf8')) as DictStats;
    return cachedStats;
  }
  const entries = loadCanonicalEntries();
  const counts: Record<string, number> = {};
  for (const e of entries) counts[e.letter] = (counts[e.letter] || 0) + 1;
  cachedStats = {
    totalEntries: entries.length,
    lettersCount: Object.keys(counts).length,
    letterCounts: counts,
    loanwordCount: entries.filter((e) => e.tags?.includes('russian_loanword')).length,
    multiSenseCount: entries.filter((e) => (e.senses?.length || 0) >= 2).length,
    enIndexableCount: entries.filter(isEnIndexable).length,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  return cachedStats;
}

export function isEnIndexable(e: DictEntry): boolean {
  if (POPULAR_IDS.has(e.id)) return true;
  if ((e.senses?.length || 0) >= 2) return true;
  const enWords = (e.en || '').trim().split(/\s+/).filter(Boolean).length;
  return enWords >= 3;
}

export function getEntriesByLetter(): Map<string, DictEntry[]> {
  if (cachedByLetter) return cachedByLetter;
  const map = new Map<string, DictEntry[]>();
  for (const e of loadCanonicalEntries()) {
    const l = (e.letter || '?').normalize('NFC');
    if (!map.has(l)) map.set(l, []);
    map.get(l)!.push(e);
  }
  cachedByLetter = map;
  return map;
}

export function getSortedLetters(): { letter: string; count: number; entries: DictEntry[] }[] {
  const byLetter = getEntriesByLetter();
  return [...byLetter.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'tr'))
    .map(([letter, entries]) => ({ letter, count: entries.length, entries }));
}

export function getPrevNext(entry: DictEntry): { prev: DictEntry | null; next: DictEntry | null } {
  const entries = loadCanonicalEntries();
  const idx = cachedIndexById?.get(entry.id) ?? -1;
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? (entries[idx - 1] ?? null) : null,
    next: idx < entries.length - 1 ? (entries[idx + 1] ?? null) : null,
  };
}

export function getRelatedEntries(entry: DictEntry, limit = 8): DictEntry[] {
  const sameLetter = getEntriesByLetter().get((entry.letter || '?').normalize('NFC')) || [];
  const root = entry.tk.toLowerCase().replace(/\s+.*$/, '');
  const prefixLen = Math.min(4, Math.max(3, root.length - 1));
  const stem = root.slice(0, prefixLen);
  const exactPrefix: DictEntry[] = [];
  const loosePrefix: DictEntry[] = [];
  const shortStem = root.slice(0, Math.min(3, root.length));

  for (const cand of sameLetter) {
    if (cand.id === entry.id) continue;
    const cl = cand.tk.toLowerCase();
    if (root.length >= 3 && (cl.startsWith(root) || root.startsWith(cl.replace(/\s+.*$/, '')))) {
      exactPrefix.push(cand);
    } else if (cl.startsWith(stem)) {
      loosePrefix.push(cand);
    } else if (cl.startsWith(shortStem) && loosePrefix.length < limit * 2) {
      loosePrefix.push(cand);
    }
    if (exactPrefix.length >= limit) break;
  }

  const out: DictEntry[] = [];
  const seen = new Set<string>([entry.id]);
  for (const item of [...exactPrefix, ...loosePrefix]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

export function getDiscoveryPool(limit = 36): WordDiscoveryItem[] {
  const entries = loadCanonicalEntries();
  const chosen: DictEntry[] = [];
  const seen = new Set<string>();
  const push = (e: DictEntry) => {
    if (seen.has(e.id) || !e.fa || !e.en) return;
    seen.add(e.id);
    chosen.push(e);
  };
  for (const e of entries) {
    if (POPULAR_IDS.has(e.id)) push(e);
    if (chosen.length >= limit) break;
  }
  if (chosen.length < limit) {
    for (const e of entries) {
      if (e.fa_status === 'reviewed' && (e.senses?.length || 0) >= 2) push(e);
      if (chosen.length >= limit) break;
    }
  }
  return chosen.map((e) => {
    const morph = analyzeMorphology(e);
    return {
      id: e.id,
      tk: e.tk,
      fa: e.fa || '',
      en: e.en,
      persoArabic: latinToPersoArabic(e.tk),
      posFa: morph.posFa,
      posEn: morph.posEn,
      syllableCount: morph.syllableCount,
    };
  });
}

export function truncateWord(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[،,؛;:\-–]+$/, '') + '…';
}
