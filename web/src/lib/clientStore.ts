import MiniSearch from 'minisearch';

export type SavedWord = {
  id: string;
  tk: string;
  fa: string;
  en: string;
  ar: string;
  savedAt: number;
};

export type SearchHit = {
  id: string;
  tk: string;
  en: string;
  fa: string;
  letter: string;
  rv: number;
};

export const SEARCH_INDEX_URL = '/data/search-index.json?v=20261221-3';
export const TURKMEN_SPECIAL_KEYS = ['ä', 'ç', 'ň', 'ö', 'ş', 'ü', 'ý', 'ž'] as const;
const SAVED_KEY = 'topragh-saved';
const RECENT_KEY = 'topragh-recent';

declare global {
  interface Window {
    __topraghIndexPromise?: Promise<MiniSearch<SearchHit>>;
    __topraghDiscoveryEntries?: SearchHit[];
  }
}

type SerializedMiniSearch = {
  documentIds?: Record<string, string | number>;
  storedFields?: Record<string, Partial<SearchHit>>;
};

function extractReviewedEntries(json: SerializedMiniSearch): SearchHit[] {
  const docIds = json?.documentIds;
  const stored = json?.storedFields;
  if (!docIds || !stored) return [];
  const out: SearchHit[] = [];
  for (const key of Object.keys(stored)) {
    const f = stored[key];
    const id = docIds[key];
    if (!f || id === undefined || f.rv !== 1) continue;
    const tk = String(f.tk ?? '').trim();
    const fa = String(f.fa ?? '').trim();
    const en = String(f.en ?? '').trim();
    if (!tk || !fa || !en) continue;
    out.push({ id: String(id), tk, fa, en, letter: String(f.letter ?? ''), rv: 1 });
  }
  out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out;
}

export function loadSearchIndex(): Promise<MiniSearch<SearchHit>> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Client only'));
  }
  if (!window.__topraghIndexPromise) {
    window.__topraghIndexPromise = fetch(SEARCH_INDEX_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        window.__topraghDiscoveryEntries = extractReviewedEntries(json as SerializedMiniSearch);
        return MiniSearch.loadJS(json, {
          fields: ['tk', 'tkFold', 'tkArab', 'en', 'fa'],
          storeFields: ['tk', 'en', 'fa', 'letter', 'rv'],
        }) as MiniSearch<SearchHit>;
      })
      .catch((err) => {
        delete window.__topraghIndexPromise;
        delete window.__topraghDiscoveryEntries;
        throw err;
      });
  }
  return window.__topraghIndexPromise;
}

export async function loadDiscoveryEntries(): Promise<SearchHit[]> {
  await loadSearchIndex();
  return window.__topraghDiscoveryEntries ?? [];
}

export function getSavedWords(): SavedWord[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setSavedWords(list: SavedWord[]) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  } catch {}
  window.dispatchEvent(new CustomEvent('topragh:saved-changed', { detail: { count: list.length, list } }));
}

export function isWordSaved(id: string): boolean {
  return getSavedWords().some((w) => w.id === id);
}

export function toggleSavedWord(word: Omit<SavedWord, 'savedAt'>): boolean {
  const list = getSavedWords();
  const idx = list.findIndex((w) => w.id === word.id);
  let saved = false;
  if (idx >= 0) {
    list.splice(idx, 1);
  } else {
    list.unshift({ ...word, savedAt: Date.now() });
    saved = true;
  }
  setSavedWords(list);
  return saved;
}

export function getRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function addRecentSearch(q: string) {
  const clean = q.trim();
  if (clean.length < 2) return;
  const list = [clean, ...getRecentSearches().filter((item) => item !== clean)].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {}
  window.dispatchEvent(new CustomEvent('topragh:recent-changed', { detail: { list } }));
}

export function clearRecentSearches() {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {}
  window.dispatchEvent(new CustomEvent('topragh:recent-changed', { detail: { list: [] } }));
}

export function showToast(message: string) {
  window.dispatchEvent(new CustomEvent('topragh:toast', { detail: { message } }));
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

export function formatLocaleNumber(value: number, locale: 'fa' | 'en'): string {
  const str = Math.trunc(value).toString();
  const withSep = str.replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'fa' ? '٬' : ',');
  if (locale !== 'fa') return withSep;
  return withSep.replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}
