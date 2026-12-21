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
  }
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
      .then((json) =>
        MiniSearch.loadJS(json, {
          fields: ['tk', 'tkFold', 'tkArab', 'en', 'fa'],
          storeFields: ['tk', 'en', 'fa', 'letter', 'rv'],
        }) as MiniSearch<SearchHit>,
      )
      .catch((err) => {
        delete window.__topraghIndexPromise;
        throw err;
      });
  }
  return window.__topraghIndexPromise;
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
