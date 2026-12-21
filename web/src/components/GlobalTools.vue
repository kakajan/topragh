<script setup lang="ts">
import type MiniSearch from 'minisearch';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  getSavedWords,
  loadSearchIndex,
  setSavedWords,
  TURKMEN_SPECIAL_KEYS,
  type SavedWord,
  type SearchHit,
} from '../lib/clientStore';
import { detectQueryLang, foldTurkmen } from '../lib/normalize';
import { latinToPersoArabic } from '../lib/turkmenScript';

const props = defineProps<{
  locale: 'fa' | 'en';
  searchPlaceholder: string;
  recentLabel: string;
  clearRecentLabel: string;
  closeLabel: string;
  noResultsLabel: string;
  notebookTitle: string;
  notebookEmpty: string;
  notebookEmptyHint: string;
  notebookRemove: string;
  notebookCopyAll: string;
  notebookCopiedAll: string;
  verifiedLabel: string;
  draftLabel: string;
  loadingLabel: string;
}>();

const prefix = computed(() => (props.locale === 'en' ? '/en' : ''));
const mounted = ref(false);
const searchOpen = ref(false);
const savedOpen = ref(false);
const query = ref('');
const loading = ref(false);
const loadErr = ref('');
const hits = ref<SearchHit[]>([]);
const activeIndex = ref(-1);
const recent = ref<string[]>([]);
const saved = ref<SavedWord[]>([]);
const toastMsg = ref('');
const copiedAll = ref(false);
const inputRef = ref<HTMLInputElement | null>(null);
let mini: MiniSearch<SearchHit> | null = null;
let lastFocus: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let searchTimer: ReturnType<typeof setTimeout> | undefined;

async function ensureIndex() {
  if (mini) return;
  loading.value = true;
  loadErr.value = '';
  try {
    mini = await loadSearchIndex();
    if (query.value.trim()) runSearch(query.value);
  } catch (e) {
    loadErr.value = e instanceof Error ? e.message : 'Load error';
  } finally {
    loading.value = false;
  }
}

function runSearch(q: string) {
  activeIndex.value = -1;
  if (!mini || !q.trim()) {
    hits.value = [];
    return;
  }
  const lang = detectQueryLang(q);
  const folded = foldTurkmen(q);
  const fields =
    lang === 'fa'
      ? (['fa', 'tkArab', 'tk', 'tkFold'] as const)
      : (['tk', 'tkFold', 'tkArab', 'en', 'fa'] as const);
  const res = mini.search(folded || q, {
    fields: [...fields],
    prefix: true,
    fuzzy: 0.2,
    boost: { tk: 5, tkFold: 4, tkArab: 4, fa: 3, en: 2 },
  });
  hits.value = res.slice(0, 12).map((r) => ({
    id: String(r.id),
    tk: String(r.tk ?? ''),
    en: String(r.en ?? ''),
    fa: String(r.fa ?? ''),
    letter: String(r.letter ?? ''),
    rv: Number(r.rv ?? 0),
  }));
}

function insertKey(ch: string) {
  const el = inputRef.value;
  if (!el) {
    query.value += ch;
    return;
  }
  const start = el.selectionStart ?? query.value.length;
  const end = el.selectionEnd ?? query.value.length;
  query.value = query.value.slice(0, start) + ch + query.value.slice(end);
  nextTick(() => {
    el.focus();
    el.setSelectionRange(start + ch.length, start + ch.length);
  });
}

function openSearch() {
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  savedOpen.value = false;
  searchOpen.value = true;
  recent.value = getRecentSearches();
  document.body.style.overflow = 'hidden';
  ensureIndex();
  nextTick(() => inputRef.value?.focus());
}

function closeSearch() {
  searchOpen.value = false;
  document.body.style.overflow = '';
  lastFocus?.focus();
}

function openSaved() {
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  searchOpen.value = false;
  saved.value = getSavedWords();
  savedOpen.value = true;
  document.body.style.overflow = 'hidden';
}

function closeSaved() {
  savedOpen.value = false;
  document.body.style.overflow = '';
  lastFocus?.focus();
}

function onSearchKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault();
    closeSearch();
    return;
  }
  if (!hits.value.length) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    activeIndex.value = (activeIndex.value + 1) % hits.value.length;
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    activeIndex.value = activeIndex.value <= 0 ? hits.value.length - 1 : activeIndex.value - 1;
  } else if (e.key === 'Enter' && activeIndex.value >= 0) {
    const item = hits.value[activeIndex.value];
    if (item) {
      e.preventDefault();
      addRecentSearch(query.value);
      window.location.href = `${prefix.value}/w/${encodeURIComponent(item.id)}/`;
    }
  }
}

function onPick(term?: string) {
  addRecentSearch(term ?? query.value);
}

function removeSaved(id: string) {
  const next = saved.value.filter((w) => w.id !== id);
  saved.value = next;
  setSavedWords(next);
}

async function copyAllSaved() {
  const lines = saved.value.map((w) => `${w.tk} (${w.ar}) — ${w.fa || w.en}`);
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    copiedAll.value = true;
    setTimeout(() => (copiedAll.value = false), 1800);
  } catch {}
}

function onGlobalToast(e: Event) {
  const msg = (e as CustomEvent<{ message?: string }>).detail?.message;
  if (!msg) return;
  toastMsg.value = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastMsg.value = ''), 2400);
}

function onSavedChanged(e: Event) {
  const detail = (e as CustomEvent<{ list?: SavedWord[] }>).detail;
  saved.value = detail?.list ?? getSavedWords();
}

function onRecentChanged(e: Event) {
  const detail = (e as CustomEvent<{ list?: string[] }>).detail;
  recent.value = detail?.list ?? getRecentSearches();
}

function onWindowKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (searchOpen.value) closeSearch();
    else if (savedOpen.value) closeSaved();
  }
}

watch(query, (q) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => runSearch(q), 110);
});

onMounted(() => {
  mounted.value = true;
  saved.value = getSavedWords();
  recent.value = getRecentSearches();
  window.addEventListener('topragh:open-search', openSearch);
  window.addEventListener('topragh:open-saved', openSaved);
  window.addEventListener('topragh:toast', onGlobalToast);
  window.addEventListener('topragh:saved-changed', onSavedChanged);
  window.addEventListener('topragh:recent-changed', onRecentChanged);
  window.addEventListener('keydown', onWindowKey);
});

onUnmounted(() => {
  window.removeEventListener('topragh:open-search', openSearch);
  window.removeEventListener('topragh:open-saved', openSaved);
  window.removeEventListener('topragh:toast', onGlobalToast);
  window.removeEventListener('topragh:saved-changed', onSavedChanged);
  window.removeEventListener('topragh:recent-changed', onRecentChanged);
  window.removeEventListener('keydown', onWindowKey);
});
</script>

<template>
  <!-- Quick Search Command Modal -->
  <Teleport v-if="mounted" to="body">
    <div v-if="searchOpen" class="gt-backdrop" @click.self="closeSearch">
      <div class="gt-modal" role="dialog" aria-modal="true" :aria-label="searchPlaceholder">
        <div class="gt-modal__head">
          <svg class="gt-search-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            ref="inputRef"
            v-model="query"
            class="gt-modal__input"
            type="search"
            autocomplete="off"
            spellcheck="false"
            :placeholder="searchPlaceholder"
            @keydown="onSearchKey"
          />
          <button type="button" class="gt-close" :aria-label="closeLabel" @click="closeSearch">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        <div class="gt-keys">
          <button v-for="ch in TURKMEN_SPECIAL_KEYS" :key="ch" type="button" class="tk-key" @click="insertKey(ch)">
            {{ ch }}
          </button>
        </div>

        <div class="gt-modal__body">
          <p v-if="loading" class="gt-state">{{ loadingLabel }}</p>
          <p v-else-if="loadErr" class="gt-state gt-state--err">{{ loadErr }}</p>
          <template v-else-if="!query.trim()">
            <div v-if="recent.length" class="gt-recent">
              <div class="gt-recent__head">
                <span>{{ recentLabel }}</span>
                <button type="button" class="gt-link-btn" @click="clearRecentSearches()">{{ clearRecentLabel }}</button>
              </div>
              <div class="gt-chips">
                <button v-for="r in recent" :key="r" type="button" class="gt-chip" @click="query = r">{{ r }}</button>
              </div>
            </div>
            <div v-else class="gt-chips" style="padding: 0.75rem 0;">
              <button v-for="s in ['toprak', 'salam', 'deňiz', 'چای', 'کتاب', 'water']" :key="s" type="button" class="gt-chip" @click="query = s">{{ s }}</button>
            </div>
          </template>
          <p v-else-if="!hits.length" class="gt-state">{{ noResultsLabel }}</p>
          <ul v-else class="gt-results">
            <li v-for="(hit, idx) in hits" :key="hit.id" :class="{ 'is-active': idx === activeIndex }">
              <a :href="`${prefix}/w/${encodeURIComponent(hit.id)}/`" @click="onPick()">
                <div class="gt-row-head">
                  <strong dir="ltr" lang="tk">{{ hit.tk }}</strong>
                  <span class="gt-row-ar" dir="rtl" lang="fa-Arab">{{ latinToPersoArabic(hit.tk) }}</span>
                  <span v-if="hit.rv === 1" class="gt-badge gt-badge--ok">{{ verifiedLabel }}</span>
                  <span v-else class="gt-badge">{{ draftLabel }}</span>
                </div>
                <span class="gt-row-gloss">{{ locale === 'fa' ? (hit.fa || hit.en) : (hit.en || hit.fa) }}</span>
              </a>
            </li>
          </ul>
        </div>
      </div>
    </div>

    <!-- Saved Words Notebook Drawer -->
    <div v-if="savedOpen" class="gt-backdrop gt-backdrop--drawer" @click.self="closeSaved">
      <aside class="gt-drawer" role="dialog" aria-modal="true" :aria-label="notebookTitle">
        <div class="gt-drawer__head">
          <h2>{{ notebookTitle }} <span v-if="saved.length" class="gt-count tnum">({{ saved.length }})</span></h2>
          <button type="button" class="gt-close" :aria-label="closeLabel" @click="closeSaved">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        <div class="gt-drawer__body">
          <div v-if="!saved.length" class="gt-empty">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
            <strong>{{ notebookEmpty }}</strong>
            <p>{{ notebookEmptyHint }}</p>
          </div>
          <ul v-else class="gt-saved-list">
            <li v-for="item in saved" :key="item.id">
              <a :href="`${prefix}/w/${encodeURIComponent(item.id)}/`" class="gt-saved-link">
                <div class="gt-row-head">
                  <strong dir="ltr" lang="tk">{{ item.tk }}</strong>
                  <span class="gt-row-ar" dir="rtl" lang="fa-Arab">{{ item.ar }}</span>
                </div>
                <span class="gt-row-gloss">{{ locale === 'fa' ? (item.fa || item.en) : (item.en || item.fa) }}</span>
              </a>
              <button type="button" class="gt-remove" :aria-label="notebookRemove" @click="removeSaved(item.id)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </li>
          </ul>
        </div>

        <div v-if="saved.length" class="gt-drawer__foot">
          <button type="button" class="cta" style="width: 100%;" @click="copyAllSaved">
            {{ copiedAll ? notebookCopiedAll : notebookCopyAll }}
          </button>
        </div>
      </aside>
    </div>

    <!-- Global Toast -->
    <Transition name="gt-toast">
      <div v-if="toastMsg" class="gt-toast" role="status" aria-live="polite">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
        <span>{{ toastMsg }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.gt-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: start center;
  padding: min(10vh, 4.5rem) 1rem 1rem;
  background: rgb(15 22 20 / 0.52);
  backdrop-filter: blur(6px);
}
.gt-backdrop--drawer {
  padding: 0;
  place-items: stretch;
  justify-content: end;
}
.gt-modal {
  width: min(100%, 38rem);
  max-height: 78dvh;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-float);
  overflow: hidden;
  animation: topragh-enter 180ms var(--ease-out) both;
}
.gt-modal__head {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid var(--color-border);
}
.gt-search-icon { color: var(--color-brand); flex-shrink: 0; }
.gt-modal__input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  font-size: 1.05rem;
  color: var(--color-text);
  outline: none;
}
.gt-modal__input::-webkit-search-cancel-button { display: none; }
.gt-close {
  width: 2.2rem;
  height: 2.2rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.gt-keys {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.55rem 1rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
}
.gt-modal__body {
  padding: 0.65rem 1rem 1rem;
  overflow-y: auto;
}
.gt-state { margin: 1.25rem 0; text-align: center; color: var(--color-text-muted); font-size: 0.94rem; }
.gt-state--err { color: var(--color-danger); }
.gt-recent__head { display: flex; justify-content: space-between; align-items: center; font-size: 0.82rem; color: var(--color-text-muted); margin-bottom: 0.55rem; }
.gt-link-btn { border: none; background: transparent; color: var(--color-brand); font-size: 0.8rem; font-weight: 600; cursor: pointer; }
.gt-chips { display: flex; flex-wrap: wrap; gap: 0.45rem; }
.gt-chip {
  padding: 0.3rem 0.78rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  font-size: 0.86rem;
  cursor: pointer;
}
.gt-results { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.3rem; }
.gt-results a {
  display: grid;
  gap: 0.15rem;
  padding: 0.65rem 0.8rem;
  border-radius: var(--radius-sm);
  text-decoration: none;
  color: var(--color-text);
}
.gt-results li.is-active a,
.gt-results a:hover { background: var(--color-brand-soft); }
.gt-row-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.45rem; }
.gt-row-head strong { font-family: var(--font-en); color: var(--color-brand-deep); font-size: 1rem; }
.gt-row-ar { font-size: 0.92rem; color: var(--color-gold-deep); }
.gt-row-gloss { font-size: 0.88rem; color: var(--color-text-muted); }
.gt-badge {
  margin-inline-start: auto;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.12rem 0.5rem;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-text-muted);
}
.gt-badge--ok { background: var(--color-gold-soft); color: var(--color-gold-deep); }
.gt-drawer {
  width: min(92vw, 24rem);
  height: 100dvh;
  background: var(--color-bg-elevated);
  border-inline-start: 1px solid var(--color-border-strong);
  box-shadow: var(--shadow-float);
  display: flex;
  flex-direction: column;
  animation: topragh-enter 220ms var(--ease-drawer) both;
}
.gt-drawer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 1.2rem;
  border-bottom: 1px solid var(--color-border);
}
.gt-drawer__head h2 { margin: 0; font-size: 1.08rem; color: var(--color-brand-deep); }
.gt-count { color: var(--color-gold-deep); font-size: 0.95rem; }
.gt-drawer__body { flex: 1; overflow-y: auto; padding: 1rem 1.2rem; }
.gt-empty { display: grid; gap: 0.5rem; justify-items: center; text-align: center; padding-block: 3rem; color: var(--color-text-muted); }
.gt-empty strong { color: var(--color-text); }
.gt-empty p { margin: 0; font-size: 0.88rem; }
.gt-saved-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.55rem; }
.gt-saved-list li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg);
}
.gt-saved-link { flex: 1; min-width: 0; text-decoration: none; display: grid; gap: 0.12rem; }
.gt-remove {
  width: 2rem;
  height: 2rem;
  border: none;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--color-text-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.gt-drawer__foot { padding: 1rem 1.2rem; border-top: 1px solid var(--color-border); }
.gt-toast {
  position: fixed;
  inset-block-end: 1.5rem;
  inset-inline-start: 50%;
  transform: translateX(-50%);
  z-index: 110;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.6rem 1.1rem;
  border-radius: var(--radius-pill);
  background: var(--color-brand-deep);
  color: #FFFDF9;
  font-size: 0.88rem;
  font-weight: 600;
  box-shadow: var(--shadow-float);
}
[dir='rtl'] .gt-toast { transform: translateX(50%); }
.gt-toast-enter-active, .gt-toast-leave-active { transition: opacity 180ms var(--ease-out), transform 180ms var(--ease-out); }
.gt-toast-enter-from, .gt-toast-leave-to { opacity: 0; }
</style>
