<script setup lang="ts">
import type MiniSearch from "minisearch";
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import type { ShareWordPayload } from "../lib/shareCard/types";
import type { ContributeMode, ContributeOpenDetail, ContributeTargetWord } from "../lib/contribute";
import {
  addRecentSearch,
  clearRecentSearches,
  formatLocaleNumber,
  getRecentSearches,
  getSavedWords,
  loadSearchIndex,
  setSavedWords,
  TURKMEN_SPECIAL_KEYS,
  type SavedWord,
  type SearchHit,
} from "../lib/clientStore";
import { detectQueryLang, foldTurkmen } from "../lib/normalize";
import { latinToPersoArabic } from "../lib/turkmenScript";

const props = defineProps<{
  locale: "fa" | "en";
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
  keyboardLabel: string;
  starterLabel: string;
  clearSearchLabel: string;
  retryLabel: string;
  resultsCountLabel: string;
}>();

const KEY_HINTS: Record<(typeof TURKMEN_SPECIAL_KEYS)[number], { fa: string; en: string }> = {
  ä: { fa: "آ کشیده", en: "open a (/æː/)" },
  ç: { fa: "چ", en: "ch (/tʃ/)" },
  ň: { fa: "نگ", en: "ng (/ŋ/)" },
  ö: { fa: "اُ پیشین", en: "front o (/ø/)" },
  ş: { fa: "ش", en: "sh (/ʃ/)" },
  ü: { fa: "او پیشین", en: "front u (/y/)" },
  ý: { fa: "ی", en: "consonant y (/j/)" },
  ž: { fa: "ژ", en: "zh (/ʒ/)" },
};

const STARTERS: Array<{ term: string; lang: "tk" | "fa" | "en"; dir: "ltr" | "rtl" }> = [
  { term: "toprak", lang: "tk", dir: "ltr" },
  { term: "salam", lang: "tk", dir: "ltr" },
  { term: "deňiz", lang: "tk", dir: "ltr" },
  { term: "چای", lang: "fa", dir: "rtl" },
  { term: "کتاب", lang: "fa", dir: "rtl" },
  { term: "water", lang: "en", dir: "ltr" },
];

let studioLoadPromise: Promise<typeof import("./ShareCardStudio.vue")> | null = null;
const shareChunkReady = ref(false);
function prefetchShareStudio() {
  if (!studioLoadPromise) {
    studioLoadPromise = import("./ShareCardStudio.vue").then((m) => {
      shareChunkReady.value = true;
      return m;
    });
  }
  return studioLoadPromise;
}
const ShareCardStudio = defineAsyncComponent(() => prefetchShareStudio());
const ContributeModal = defineAsyncComponent(() => import("./ContributeModal.vue"));
const ARABIC_RE = /[\u0600-\u06FF]/;
const prefix = computed(() => (props.locale === "en" ? "/en" : ""));
const mounted = ref(false);
const searchOpen = ref(false);
const savedOpen = ref(false);
const shareOpen = ref(false);
const shareLoaded = ref(false);
const shareWord = ref<ShareWordPayload | null>(null);
const contributeOpen = ref(false);
const contributeLoaded = ref(false);
const contributeMode = ref<ContributeMode>("new_word");
const contributeWord = ref<ContributeTargetWord | null>(null);
const contributeQuery = ref("");
let sharePushedHistory = false;
const query = ref("");
const loading = ref(false);
const loadErr = ref("");
const hits = ref<SearchHit[]>([]);
const activeIndex = ref(-1);
const recent = ref<string[]>([]);
const saved = ref<SavedWord[]>([]);
const toastMsg = ref("");
const copiedAll = ref(false);
const inputRef = ref<HTMLInputElement | null>(null);
const resultsRef = ref<HTMLUListElement | null>(null);
let mini: MiniSearch<SearchHit> | null = null;
let lastFocus: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let searchTimer: ReturnType<typeof setTimeout> | undefined;

function chipDir(text: string): "rtl" | "ltr" {
  return ARABIC_RE.test(text) ? "rtl" : "ltr";
}

function keyAriaLabel(ch: (typeof TURKMEN_SPECIAL_KEYS)[number]): string {
  const hint = KEY_HINTS[ch];
  return props.locale === "fa"
    ? `درج حرف ${ch} (${hint.fa})`
    : `Insert ${ch} (${hint.en})`;
}

async function ensureIndex() {
  if (mini) return;
  loading.value = true;
  loadErr.value = "";
  try {
    mini = await loadSearchIndex();
    if (query.value.trim()) runSearch(query.value);
  } catch (e) {
    loadErr.value = e instanceof Error ? e.message : "Load error";
  } finally {
    loading.value = false;
  }
}

function retryLoad() {
  mini = null;
  loadErr.value = "";
  ensureIndex();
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
    lang === "fa"
      ? (["fa", "tkArab", "tk", "tkFold"] as const)
      : (["tk", "tkFold", "tkArab", "en", "fa"] as const);
  const res = mini.search(folded || q, {
    fields: [...fields],
    prefix: true,
    fuzzy: 0.2,
    boost: { tk: 5, tkFold: 4, tkArab: 4, fa: 3, en: 2 },
  });
  hits.value = res.slice(0, 12).map((r) => ({
    id: String(r.id),
    tk: String(r.tk ?? ""),
    en: String(r.en ?? ""),
    fa: String(r.fa ?? ""),
    letter: String(r.letter ?? ""),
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

function clearQuery() {
  query.value = "";
  hits.value = [];
  activeIndex.value = -1;
  nextTick(() => inputRef.value?.focus());
}

function selectQuery(term: string) {
  query.value = term;
  nextTick(() => inputRef.value?.focus());
}

function scrollActiveIntoView() {
  nextTick(() => {
    const row = resultsRef.value?.children[activeIndex.value] as HTMLElement | undefined;
    row?.scrollIntoView({ block: "nearest" });
  });
}

function openSearch() {
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  savedOpen.value = false;
  searchOpen.value = true;
  recent.value = getRecentSearches();
  document.body.style.overflow = "hidden";
  ensureIndex();
  nextTick(() => inputRef.value?.focus());
}

function closeSearch() {
  searchOpen.value = false;
  document.body.style.overflow = "";
  lastFocus?.focus();
}

function openSaved() {
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  searchOpen.value = false;
  shareOpen.value = false;
  saved.value = getSavedWords();
  savedOpen.value = true;
  document.body.style.overflow = "hidden";
}

function closeSaved() {
  savedOpen.value = false;
  document.body.style.overflow = "";
  lastFocus?.focus();
}

function openShareWord(payload: ShareWordPayload) {
  if (!payload || !payload.tk) return;
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  searchOpen.value = false;
  savedOpen.value = false;
  window.dispatchEvent(new CustomEvent("topragh:share-opened"));
  if (!sharePushedHistory) {
    try {
      history.pushState({ ...(history.state || {}), __topraghShare: true }, "");
      sharePushedHistory = true;
    } catch {}
  }
  shareWord.value = payload;
  shareLoaded.value = true;
  shareOpen.value = true;
  document.body.style.overflow = "hidden";
  void prefetchShareStudio();
}

function closeShareWord(fromPopState = false) {
  if (!shareOpen.value) return;
  shareOpen.value = false;
  document.body.style.overflow = "";
  lastFocus?.focus();
  if (fromPopState) {
    sharePushedHistory = false;
  } else if (sharePushedHistory) {
    sharePushedHistory = false;
    try {
      history.back();
    } catch {}
  }
}

function onPopState() {
  if (shareOpen.value) {
    closeShareWord(true);
  }
}

function onOpenShareCard(e: Event) {
  const detail = (e as CustomEvent<ShareWordPayload>).detail;
  if (detail) openShareWord(detail);
}

function openContribute(detail: ContributeOpenDetail) {
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  searchOpen.value = false;
  savedOpen.value = false;
  shareOpen.value = false;
  contributeMode.value = detail.word ? "report" : (detail.mode || "new_word");
  contributeWord.value = detail.word ?? null;
  contributeQuery.value = detail.initialQuery ?? "";
  contributeLoaded.value = true;
  contributeOpen.value = true;
  document.body.style.overflow = "hidden";
}

function closeContribute() {
  if (!contributeOpen.value) return;
  contributeOpen.value = false;
  document.body.style.overflow = "";
  lastFocus?.focus();
}

function onOpenContribute(e: Event) {
  const detail = (e as CustomEvent<ContributeOpenDetail>).detail;
  openContribute(detail || { mode: "new_word" });
}

function suggestFromQuickSearch() {
  const q = query.value.trim();
  closeSearch();
  openContribute({ mode: "new_word", initialQuery: q });
}

function shareSavedItem(item: SavedWord) {
  openShareWord({
    id: item.id,
    tk: item.tk,
    ar: item.ar || latinToPersoArabic(item.tk),
    fa: item.fa || undefined,
    en: item.en || undefined,
  });
}

function onSearchKey(e: KeyboardEvent) {
  if (e.key === "Escape") {
    e.preventDefault();
    closeSearch();
    return;
  }
  if (!hits.value.length) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    activeIndex.value = (activeIndex.value + 1) % hits.value.length;
    scrollActiveIntoView();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    activeIndex.value = activeIndex.value <= 0 ? hits.value.length - 1 : activeIndex.value - 1;
    scrollActiveIntoView();
  } else if (e.key === "Enter" && activeIndex.value >= 0) {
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
    await navigator.clipboard.writeText(lines.join("\n"));
    copiedAll.value = true;
    setTimeout(() => (copiedAll.value = false), 1800);
  } catch {}
}

function onGlobalToast(e: Event) {
  const msg = (e as CustomEvent<{ message?: string }>).detail?.message;
  if (!msg) return;
  toastMsg.value = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastMsg.value = ""), 2400);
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
  if (e.key === "Escape") {
    if (contributeOpen.value) closeContribute();
    else if (shareOpen.value) closeShareWord();
    else if (searchOpen.value) closeSearch();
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
  window.addEventListener("topragh:open-search", openSearch);
  window.addEventListener("topragh:open-saved", openSaved);
  window.addEventListener("topragh:open-share-card", onOpenShareCard);
  window.addEventListener("topragh:open-contribute", onOpenContribute);
  window.addEventListener("topragh:prefetch-share", prefetchShareStudio);
  window.addEventListener("topragh:toast", onGlobalToast);
  window.addEventListener("topragh:saved-changed", onSavedChanged);
  window.addEventListener("topragh:recent-changed", onRecentChanged);
  window.addEventListener("keydown", onWindowKey);
  window.addEventListener("popstate", onPopState);

  const win = window as Window & {
    __topraghShareReady?: boolean;
    __topraghPendingShare?: ShareWordPayload | null;
    __topraghContributeReady?: boolean;
    __topraghPendingContribute?: ContributeOpenDetail | null;
  };
  win.__topraghShareReady = true;
  win.__topraghContributeReady = true;
  if (win.__topraghPendingShare) {
    const queued = win.__topraghPendingShare;
    win.__topraghPendingShare = null;
    openShareWord(queued);
  }
  if (win.__topraghPendingContribute) {
    const queuedC = win.__topraghPendingContribute;
    win.__topraghPendingContribute = null;
    openContribute(queuedC);
  }
  if (document.querySelector("[data-share-card]")) {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) ric(() => void prefetchShareStudio());
    else setTimeout(() => void prefetchShareStudio(), 900);
  }
});

onUnmounted(() => {
  clearTimeout(toastTimer);
  clearTimeout(searchTimer);
  window.removeEventListener("topragh:open-search", openSearch);
  window.removeEventListener("topragh:open-saved", openSaved);
  window.removeEventListener("topragh:open-share-card", onOpenShareCard);
  window.removeEventListener("topragh:open-contribute", onOpenContribute);
  window.removeEventListener("topragh:prefetch-share", prefetchShareStudio);
  window.removeEventListener("topragh:toast", onGlobalToast);
  window.removeEventListener("topragh:saved-changed", onSavedChanged);
  window.removeEventListener("topragh:recent-changed", onRecentChanged);
  window.removeEventListener("keydown", onWindowKey);
  window.removeEventListener("popstate", onPopState);
});
</script>

<template>
  <!-- Quick Search Command Modal -->
  <Teleport v-if="mounted" to="body">
    <div v-if="searchOpen" class="gt-backdrop" @click.self="closeSearch">
      <div class="gt-modal" role="dialog" aria-modal="true" :aria-label="searchPlaceholder">
        <!-- Input Bar -->
        <div class="gt-modal__head">
          <span class="gt-search-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </span>
          <input
            ref="inputRef"
            v-model="query"
            class="gt-modal__input"
            type="search"
            enterkeyhint="search"
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
            :placeholder="searchPlaceholder"
            @keydown="onSearchKey"
          />
          <button
            v-if="query"
            type="button"
            class="gt-clear"
            :aria-label="clearSearchLabel"
            @click="clearQuery"
          >
            <svg class="icon-dir" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 5H9l-6 7 6 7h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z" />
              <path d="m17 9.5-5 5M12 9.5l5 5" />
            </svg>
          </button>
          <span v-if="query" class="gt-head-sep" aria-hidden="true" />
          <button type="button" class="gt-close" :aria-label="closeLabel" @click="closeSearch">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Ergonomic Tactile Turkmen Special Keys Strip -->
        <div class="gt-keys" role="group" :aria-label="keyboardLabel">
          <span class="gt-keys__label">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="2.5" />
              <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
            </svg>
            <span>{{ locale === "fa" ? "حروف ویژه ترکمنی" : "Turkmen letters" }}</span>
          </span>
          <div class="gt-keys__grid" dir="ltr">
            <button
              v-for="ch in TURKMEN_SPECIAL_KEYS"
              :key="ch"
              type="button"
              class="gt-key"
              lang="tk"
              :title="keyAriaLabel(ch)"
              :aria-label="keyAriaLabel(ch)"
              @mousedown.prevent
              @click="insertKey(ch)"
            >
              {{ ch }}
            </button>
          </div>
        </div>

        <!-- Discovery & Results Body -->
        <div class="gt-modal__body">
          <div v-if="loading && query.trim()" class="gt-skeleton" aria-live="polite">
            <span class="sr-only">{{ loadingLabel }}</span>
            <div v-for="n in 3" :key="n" class="skeleton gt-skeleton__row" />
          </div>

          <div v-else-if="loadErr" class="gt-state gt-state--err" role="alert">
            <p>{{ loadErr }}</p>
            <button type="button" class="gt-action-btn" @click="retryLoad">{{ retryLabel }}</button>
          </div>

          <template v-else-if="!query.trim()">
            <section v-if="recent.length" class="gt-section">
              <div class="gt-section__head">
                <span class="gt-section__title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  {{ recentLabel }}
                </span>
                <button type="button" class="gt-link-btn" @click="clearRecentSearches()">{{ clearRecentLabel }}</button>
              </div>
              <div class="gt-chips">
                <button
                  v-for="r in recent"
                  :key="r"
                  type="button"
                  class="gt-chip gt-chip--recent"
                  :dir="chipDir(r)"
                  @click="selectQuery(r)"
                >
                  <span class="gt-chip__text">{{ r }}</span>
                </button>
              </div>
            </section>

            <section class="gt-section">
              <div class="gt-section__head">
                <span class="gt-section__title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
                  </svg>
                  {{ starterLabel }}
                </span>
              </div>
              <div class="gt-chips">
                <button
                  v-for="item in STARTERS"
                  :key="item.term"
                  type="button"
                  class="gt-chip"
                  :class="item.dir === 'ltr' ? 'gt-chip--latin' : 'gt-chip--fa'"
                  :dir="item.dir"
                  :lang="item.lang"
                  @click="selectQuery(item.term)"
                >
                  <span class="gt-chip__text">{{ item.term }}</span>
                </button>
              </div>
            </section>
          </template>

          <div v-else-if="!hits.length" class="gt-state" aria-live="polite">
            <p>{{ noResultsLabel }}</p>
            <div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 0.5rem;">
              <button type="button" class="gt-action-btn gt-action-btn--brand" @click="suggestFromQuickSearch">
                {{ locale === "fa" ? "پیشنهاد افزودن این واژه" : "Suggest this word" }}
              </button>
              <button type="button" class="gt-action-btn" @click="clearQuery">{{ clearSearchLabel }}</button>
            </div>
          </div>

          <template v-else>
            <div class="gt-section__head gt-section__head--results">
              <span class="gt-section__title tnum">{{ formatLocaleNumber(hits.length, locale) }} {{ resultsCountLabel }}</span>
            </div>
            <ul ref="resultsRef" class="gt-results">
              <li v-for="(hit, idx) in hits" :key="hit.id" :class="{ 'is-active': idx === activeIndex }">
                <a :href="`${prefix}/w/${encodeURIComponent(hit.id)}/`" @click="onPick()">
                  <div class="gt-row-main">
                    <div class="gt-row-top">
                      <div class="gt-row-head">
                        <strong dir="ltr" lang="tk">{{ hit.tk }}</strong>
                        <span class="gt-row-ar" dir="rtl" lang="fa-Arab">{{ latinToPersoArabic(hit.tk) }}</span>
                      </div>
                      <span v-if="hit.rv === 1" class="gt-badge gt-badge--ok">{{ verifiedLabel }}</span>
                      <span v-else class="gt-badge">{{ draftLabel }}</span>
                    </div>
                    <span class="gt-row-gloss">{{ locale === "fa" ? (hit.fa || hit.en) : (hit.en || hit.fa) }}</span>
                  </div>
                  <svg class="gt-row-arrow icon-dir" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </a>
              </li>
            </ul>
          </template>
        </div>

        <!-- Desktop Command Palette Footer -->
        <div class="gt-modal__foot" aria-hidden="true">
          <span class="gt-hint">
            <kbd>↑</kbd><kbd>↓</kbd>
            <span>{{ locale === "fa" ? "جابه‌جایی" : "Navigate" }}</span>
          </span>
          <span class="gt-hint">
            <kbd>↵</kbd>
            <span>{{ locale === "fa" ? "باز کردن" : "Open" }}</span>
          </span>
          <span class="gt-hint gt-hint--end">
            <kbd>Esc</kbd>
            <span>{{ closeLabel }}</span>
          </span>
        </div>
      </div>
    </div>

    <!-- Saved Words Notebook Drawer -->
    <div v-if="savedOpen" class="gt-backdrop gt-backdrop--drawer" @click.self="closeSaved">
      <aside class="gt-drawer" role="dialog" aria-modal="true" :aria-label="notebookTitle">
        <div class="gt-drawer__head">
          <h2>{{ notebookTitle }} <span v-if="saved.length" class="gt-count tnum">({{ saved.length }})</span></h2>
          <button type="button" class="gt-close" :aria-label="closeLabel" @click="closeSaved">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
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
                <span class="gt-row-gloss">{{ locale === "fa" ? (item.fa || item.en) : (item.en || item.fa) }}</span>
              </a>
              <button
                type="button"
                class="gt-saved-share"
                :aria-label="locale === 'fa' ? `اشتراک‌گذاری ${item.tk}` : `Share ${item.tk}`"
                :title="locale === 'fa' ? 'اشتراک‌گذاری' : 'Share'"
                @click="shareSavedItem(item)"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
                </svg>
              </button>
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

    <!-- Instant 0ms Optimistic Loading Backdrop while ShareChunk downloads -->
    <div v-if="shareOpen && !shareChunkReady" class="gt-share-loading" @click.self="closeShareWord()">
      <div class="gt-share-loading__pill" role="status" aria-live="polite">
        <span class="gt-share-spinner" aria-hidden="true" />
        <span>{{ locale === "fa" ? "در حال آماده‌سازی…" : "Preparing…" }}</span>
      </div>
    </div>

    <!-- Lazy-Loaded Word Share Studio -->
    <ShareCardStudio
      v-if="shareLoaded"
      :locale="locale"
      :word="shareWord"
      :open="shareOpen"
      @close="closeShareWord()"
    />

    <!-- Lazy-Loaded Community Contribution Modal -->
    <ContributeModal
      v-if="contributeLoaded"
      :locale="locale"
      :open="contributeOpen"
      :mode="contributeMode"
      :word="contributeWord"
      :initial-query="contributeQuery"
      @close="closeContribute()"
    />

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
@keyframes gt-backdrop-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes gt-palette-in {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.gt-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: start center;
  padding: clamp(0.75rem, 8vh, 4.5rem) 0.85rem 1rem;
  background: rgb(15 22 20 / 0.54);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  animation: gt-backdrop-in 150ms var(--ease-out) both;
}

.gt-backdrop--drawer {
  padding: 0;
  place-items: stretch;
  justify-content: end;
}

.gt-modal {
  width: min(100%, 39rem);
  max-height: min(82dvh, 40rem);
  display: flex;
  flex-direction: column;
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border-strong);
  border-radius: 20px;
  box-shadow: var(--shadow-float), var(--surface-specular);
  overflow: hidden;
  animation: gt-palette-in 180ms var(--ease-out) both;
}

.gt-modal__head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.72rem 0.9rem;
  background: var(--color-bg-elevated);
  border-bottom: 1px solid var(--color-border);
}

.gt-modal__head::after {
  content: "";
  position: absolute;
  inset-inline: 0;
  inset-block-end: -1px;
  height: 2px;
  background: var(--color-brand);
  transform: scaleX(0);
  transform-origin: center;
  transition: transform 220ms var(--ease-out);
  pointer-events: none;
}

.gt-modal__head:focus-within::after {
  transform: scaleX(1);
}

.gt-search-icon {
  width: 2.1rem;
  height: 2.1rem;
  display: grid;
  place-items: center;
  color: var(--color-brand);
  flex-shrink: 0;
}

.gt-modal__input {
  flex: 1;
  min-width: 0;
  min-height: 2.65rem;
  padding-block: 0.25rem;
  border: none;
  background: transparent;
  font-size: 1.04rem;
  font-weight: 500;
  line-height: 1.45;
  color: var(--color-text);
  outline: none;
}

.gt-modal__input::placeholder {
  color: var(--color-text-muted);
  opacity: 0.82;
  font-weight: 400;
}

.gt-modal__input::-webkit-search-cancel-button {
  display: none;
}

.gt-clear {
  width: 2.15rem;
  height: 2.15rem;
  flex-shrink: 0;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-text-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 140ms ease, color 140ms ease, transform 110ms var(--ease-out);
}

.gt-clear:active {
  transform: scale(0.92);
}

.gt-head-sep {
  width: 1px;
  height: 1.35rem;
  background: var(--color-border);
  flex-shrink: 0;
}

.gt-close {
  width: 2.45rem;
  height: 2.45rem;
  flex-shrink: 0;
  border-radius: 11px;
  border: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-surface) 75%, var(--color-bg-elevated));
  color: var(--color-text-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease, transform 110ms var(--ease-out);
}

.gt-close:active {
  transform: scale(0.94);
}

@media (hover: hover) {
  .gt-clear:hover {
    background: var(--color-surface-hover);
    color: var(--color-text);
  }
  .gt-close:hover {
    background: var(--color-surface-hover);
    border-color: var(--color-border-strong);
    color: var(--color-text);
  }
}

.gt-keys {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.62rem 1rem 0.72rem;
  background: var(--surface-well);
  border-bottom: 1px solid var(--color-border);
  box-shadow: var(--shadow-well-inset);
}

.gt-keys__label {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--color-text-muted);
  white-space: nowrap;
  flex-shrink: 0;
}

.gt-keys__label svg {
  color: var(--color-brand);
  opacity: 0.85;
  flex-shrink: 0;
}

.gt-keys__grid {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 0.36rem;
}

.gt-key {
  min-width: 0;
  height: 2.4rem;
  padding: 0;
  display: grid;
  place-items: center;
  border: 1px solid var(--color-border);
  border-radius: 9px;
  background: var(--color-bg-elevated);
  color: var(--color-brand-deep);
  font-family: var(--font-en);
  font-size: 1.02rem;
  font-weight: 700;
  line-height: 1;
  box-shadow: var(--shadow-keycap);
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    color 140ms ease,
    box-shadow 110ms var(--ease-out),
    transform 110ms var(--ease-out);
}

.gt-key:active {
  transform: translateY(1.5px);
  box-shadow: 0 0 0 var(--color-border-strong);
  background: var(--color-brand-soft);
  border-color: var(--color-brand);
}

@media (hover: hover) {
  .gt-key:hover {
    background: var(--color-brand-soft);
    border-color: var(--color-brand);
    color: var(--color-brand-deep);
    box-shadow: 0 2px 0 color-mix(in srgb, var(--color-brand) 42%, transparent);
  }
}

/* --- Discovery & Results Body --- */
.gt-modal__body {
  flex: 1;
  min-height: 0;
  padding: 0.9rem 1rem 1.05rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: grid;
  gap: 1rem;
  align-content: start;
}

.gt-skeleton {
  display: grid;
  gap: 0.45rem;
}

.gt-skeleton__row {
  height: 3.6rem;
  border-radius: 12px;
}

.gt-state {
  display: grid;
  justify-items: center;
  gap: 0.7rem;
  margin: 0.75rem 0;
  padding: 1.35rem 1rem;
  border-radius: 14px;
  border: 1px dashed var(--color-border-strong);
  background: color-mix(in srgb, var(--color-bg) 75%, var(--color-bg-elevated));
  text-align: center;
  color: var(--color-text-muted);
  font-size: 0.92rem;
}

.gt-state p {
  margin: 0;
}

.gt-state--err {
  border-color: color-mix(in srgb, var(--color-danger) 45%, transparent);
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.gt-action-btn {
  min-height: 2.35rem;
  padding: 0.35rem 0.95rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
}

@media (hover: hover) {
  .gt-action-btn:hover {
    border-color: var(--color-brand);
    background: var(--color-brand-soft);
    color: var(--color-brand-deep);
  }
}

.gt-action-btn--brand {
  background: var(--color-brand);
  border-color: var(--color-brand);
  color: var(--color-on-brand);
}

@media (hover: hover) {
  .gt-action-btn--brand:hover {
    background: var(--color-brand-deep);
    border-color: var(--color-brand-deep);
    color: var(--color-on-brand);
  }
}

.gt-section {
  display: grid;
  gap: 0.58rem;
}

.gt-section__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.gt-section__head--results {
  margin-bottom: -0.55rem;
  padding-inline: 0.25rem;
}

.gt-section__title {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--color-text-muted);
}

.gt-section__title svg {
  color: var(--color-gold);
  flex-shrink: 0;
}

.gt-link-btn {
  border: none;
  padding: 0.2rem 0.45rem;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--color-brand);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 140ms ease, color 140ms ease;
}

@media (hover: hover) {
  .gt-link-btn:hover {
    background: var(--color-brand-soft);
    color: var(--color-brand-deep);
  }
}

.gt-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.48rem;
}

.gt-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.3rem;
  padding: 0.36rem 0.88rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-text);
  font-size: 0.88rem;
  font-weight: 500;
  line-height: 1.2;
  box-shadow: var(--shadow-xs);
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    color 140ms ease,
    transform 110ms var(--ease-out);
}

.gt-chip--latin {
  font-family: var(--font-en);
  font-size: 0.87rem;
  font-weight: 600;
  color: var(--color-brand-deep);
}

.gt-chip--fa {
  font-family: var(--font-fa);
}

.gt-chip--recent {
  background: color-mix(in srgb, var(--color-surface) 65%, var(--color-bg-elevated));
}

.gt-chip:active {
  transform: scale(0.96);
}

@media (hover: hover) {
  .gt-chip:hover {
    border-color: var(--color-brand);
    background: var(--color-brand-soft);
    color: var(--color-brand-deep);
  }
}

/* --- Results List --- */
.gt-results {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.32rem;
}

.gt-results a {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.68rem 0.85rem;
  border-radius: 12px;
  border: 1px solid transparent;
  text-decoration: none;
  color: var(--color-text);
  transition: background-color 140ms ease, border-color 140ms ease;
}

.gt-results li.is-active a {
  background: var(--color-brand-soft);
  border-color: color-mix(in srgb, var(--color-brand) 38%, transparent);
}

@media (hover: hover) {
  .gt-results a:hover {
    background: var(--color-brand-soft);
    border-color: color-mix(in srgb, var(--color-brand) 30%, transparent);
  }
}

.gt-row-main {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 0.16rem;
}

.gt-row-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.gt-row-head {
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.45rem;
}

.gt-row-head strong {
  font-family: var(--font-en);
  color: var(--color-brand-deep);
  font-size: 1rem;
  font-weight: 700;
}

.gt-row-ar {
  font-size: 0.92rem;
  color: var(--color-gold-deep);
  font-weight: 500;
}

.gt-row-gloss {
  font-size: 0.86rem;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gt-row-arrow {
  color: var(--color-text-muted);
  opacity: 0.45;
  flex-shrink: 0;
  transition: opacity 140ms ease, transform 160ms var(--ease-out), color 140ms ease;
}

.gt-results li.is-active .gt-row-arrow {
  opacity: 1;
  color: var(--color-brand);
}

@media (hover: hover) {
  .gt-results a:hover .gt-row-arrow {
    opacity: 1;
    color: var(--color-brand);
  }
}

.gt-badge {
  flex-shrink: 0;
  margin-top: 0.1rem;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.14rem 0.52rem;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-text-muted);
}

.gt-badge--ok {
  background: var(--color-gold-soft);
  color: var(--color-gold-deep);
}

/* --- Desktop Command Footer --- */
.gt-modal__foot {
  display: none;
  align-items: center;
  gap: 1rem;
  padding: 0.52rem 1rem;
  border-top: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-surface) 55%, var(--color-bg-elevated));
  font-size: 0.74rem;
  color: var(--color-text-muted);
}

@media (min-width: 600px) {
  .gt-modal__foot {
    display: flex;
  }
}

.gt-hint {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.gt-hint--end {
  margin-inline-start: auto;
}

.gt-hint kbd {
  display: inline-grid;
  place-items: center;
  min-width: 1.35rem;
  height: 1.35rem;
  padding-inline: 0.32rem;
  border-radius: 5px;
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  box-shadow: 0 1px 0 var(--color-border-strong);
  font-family: var(--font-en);
  font-size: 0.68rem;
  font-weight: 600;
  line-height: 1;
  color: var(--color-text);
}

/* --- Mobile Ergonomics (< 560px) --- */
@media (max-width: 560px) {
  .gt-backdrop {
    padding: 0.65rem 0.65rem 1rem;
  }

  .gt-modal {
    border-radius: 18px;
    max-height: 86dvh;
  }

  .gt-modal__head {
    padding: 0.65rem 0.75rem;
    gap: 0.45rem;
  }

  .gt-close {
    width: 2.75rem;
    height: 2.75rem;
  }

  .gt-clear {
    width: 2.25rem;
    height: 2.25rem;
  }

  .gt-keys {
    flex-direction: column;
    align-items: stretch;
    gap: 0.48rem;
    padding: 0.65rem 0.75rem 0.78rem;
  }

  .gt-keys__grid {
    width: 100%;
    gap: 0.3rem;
  }

  .gt-key {
    height: 2.75rem;
    font-size: 1rem;
    border-radius: 8px;
  }

  .gt-modal__body {
    padding: 0.85rem 0.8rem 1rem;
  }

  .gt-chip {
    min-height: 2.65rem;
    padding: 0.4rem 0.92rem;
  }
}

/* --- Saved Words Notebook Drawer --- */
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

.gt-drawer__head h2 {
  margin: 0;
  font-size: 1.08rem;
  color: var(--color-brand-deep);
}

.gt-count {
  color: var(--color-gold-deep);
  font-size: 0.95rem;
}

.gt-drawer__body {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 1rem 1.2rem;
}

.gt-empty {
  display: grid;
  gap: 0.5rem;
  justify-items: center;
  text-align: center;
  padding-block: 3rem;
  color: var(--color-text-muted);
}

.gt-empty strong { color: var(--color-text); }
.gt-empty p { margin: 0; font-size: 0.88rem; }

.gt-saved-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.55rem;
}

.gt-saved-list li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg);
}

.gt-saved-link {
  flex: 1;
  min-width: 0;
  text-decoration: none;
  display: grid;
  gap: 0.12rem;
}

.gt-saved-share,
.gt-remove {
  flex: none;
  width: 2.15rem;
  height: 2.15rem;
  border: 1px solid transparent;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--color-text-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

@media (hover: hover) {
  .gt-saved-share:hover {
    background: var(--color-brand-soft);
    border-color: color-mix(in srgb, var(--color-brand) 35%, transparent);
    color: var(--color-brand-deep);
  }
  .gt-remove:hover {
    background: var(--color-danger-soft);
    color: var(--color-danger);
  }
}

.gt-drawer__foot {
  padding: 1rem 1.2rem;
  border-top: 1px solid var(--color-border);
}

/* --- Instant Optimistic Share Loading Overlay --- */
@keyframes gt-spin {
  to { transform: rotate(360deg); }
}

.gt-share-loading {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  background: rgb(12 20 18 / 0.56);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.gt-share-loading__pill {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.8rem 1.35rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  font-size: 0.9rem;
  font-weight: 600;
  box-shadow: var(--shadow-float);
}

.gt-share-spinner {
  width: 1rem;
  height: 1rem;
  border-radius: 999px;
  border: 2px solid var(--color-border-strong);
  border-top-color: var(--color-brand);
  animation: gt-spin 650ms linear infinite;
}

/* --- Global Toast --- */
.gt-toast {
  position: fixed;
  inset-block-end: 1.5rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 260;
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

.gt-toast-enter-active,
.gt-toast-leave-active {
  transition: opacity 180ms var(--ease-out), transform 180ms var(--ease-out);
}

.gt-toast-enter-from,
.gt-toast-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .gt-backdrop,
  .gt-modal,
  .gt-drawer {
    animation: none;
  }
  .gt-modal__head::after,
  .gt-key,
  .gt-chip,
  .gt-close,
  .gt-clear,
  .gt-row-arrow {
    transition: none;
  }
}
</style>
