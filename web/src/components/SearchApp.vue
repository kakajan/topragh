<script setup lang="ts">
import type MiniSearch from 'minisearch';
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import {
  addRecentSearch,
  clearRecentSearches,
  formatLocaleNumber,
  getRecentSearches,
  getSavedWords,
  loadSearchIndex,
  showToast,
  toggleSavedWord,
  TURKMEN_SPECIAL_KEYS,
  type SearchHit,
} from '../lib/clientStore';
import { detectQueryLang, foldTurkmen } from '../lib/normalize';
import { openShareCardStudio } from '../lib/shareCard';
import { latinToPersoArabic } from '../lib/turkmenScript';

const props = defineProps<{
  locale: 'fa' | 'en';
  placeholder: string;
  hintLabel: string;
  emptyLabel: string;
  loadingLabel: string;
  draftLabel: string;
  verifiedLabel: string;
  filterAllLabel: string;
  filterReviewedLabel: string;
  filterStartsLabel: string;
  keyboardLabel: string;
  resultsCountLabel: string;
  retryLabel: string;
  tryConverterLabel: string;
  clearLabel: string;
  recentLabel: string;
  clearRecentLabel: string;
  starterLabel: string;
}>();

const query = ref('');
const loading = ref(true);
const error = ref('');
const rawHits = ref<SearchHit[]>([]);
const activeIndex = ref(-1);
const filterMode = ref<'all' | 'reviewed' | 'starts'>('all');
const recent = ref<string[]>([]);
const savedIds = ref<Set<string>>(new Set());
const inputRef = ref<HTMLInputElement | null>(null);
let mini: MiniSearch<SearchHit> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const prefix = computed(() => (props.locale === 'en' ? '/en' : ''));
const inputId = useId();
const listId = 'topragh-search-results';
const starters = ['toprak', 'salam', 'deňiz', 'çörek', 'چای', 'کتاب'];

const hits = computed(() => {
  const qFold = foldTurkmen(query.value);
  if (filterMode.value === 'reviewed') return rawHits.value.filter((h) => h.rv === 1);
  if (filterMode.value === 'starts' && qFold) {
    return rawHits.value.filter((h) => foldTurkmen(h.tk).startsWith(qFold) || h.fa.startsWith(query.value.trim()));
  }
  return rawHits.value;
});

async function fetchIndex() {
  loading.value = true;
  error.value = '';
  try {
    mini = await loadSearchIndex();
    if (query.value.trim()) runSearch(query.value);
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'index error';
  } finally {
    loading.value = false;
  }
}

function runSearch(q: string) {
  activeIndex.value = -1;
  if (!mini || !q.trim()) {
    rawHits.value = [];
    return;
  }
  const lang = detectQueryLang(q);
  const folded = foldTurkmen(q);
  const fields =
    lang === 'fa'
      ? (['fa', 'tkArab', 'tk', 'tkFold'] as const)
      : (['tk', 'tkFold', 'tkArab', 'en', 'fa'] as const);
  const results = mini.search(folded || q, {
    fields: [...fields],
    prefix: true,
    fuzzy: 0.2,
    boost: { tk: 5, tkFold: 4, tkArab: 4, fa: 3, en: 2 },
  });
  rawHits.value = results.slice(0, 60).map((r) => ({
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

function clearQuery() {
  query.value = '';
  rawHits.value = [];
  activeIndex.value = -1;
  inputRef.value?.focus();
}

function onSave(hit: SearchHit, e: Event) {
  e.preventDefault();
  e.stopPropagation();
  const added = toggleSavedWord({
    id: hit.id,
    tk: hit.tk,
    fa: hit.fa,
    en: hit.en,
    ar: latinToPersoArabic(hit.tk),
  });
  showToast(
    added
      ? props.locale === 'fa' ? 'به دفترچه واژگان اضافه شد' : 'Saved to notebook'
      : props.locale === 'fa' ? 'از دفترچه واژگان حذف شد' : 'Removed from notebook',
  );
}

function onShare(hit: SearchHit, e: Event) {
  e.preventDefault();
  e.stopPropagation();
  openShareCardStudio({
    id: hit.id,
    tk: hit.tk,
    ar: latinToPersoArabic(hit.tk),
    fa: hit.fa || undefined,
    en: hit.en || undefined,
    url: `https://topragh.ir${prefix.value}/w/${encodeURIComponent(hit.id)}/`,
  });
}

function onPickResult() {
  addRecentSearch(query.value);
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && query.value) {
    e.preventDefault();
    clearQuery();
    return;
  }
  if (!hits.value.length) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    activeIndex.value = (activeIndex.value + 1) % hits.value.length;
    document.getElementById(`${listId}-opt-${activeIndex.value}`)?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    activeIndex.value = activeIndex.value <= 0 ? hits.value.length - 1 : activeIndex.value - 1;
    document.getElementById(`${listId}-opt-${activeIndex.value}`)?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && activeIndex.value >= 0) {
    const chosen = hits.value[activeIndex.value];
    if (chosen) {
      e.preventDefault();
      addRecentSearch(query.value);
      window.location.href = `${prefix.value}/w/${encodeURIComponent(chosen.id)}/`;
    }
  }
}

function refreshSaved() {
  savedIds.value = new Set(getSavedWords().map((w) => w.id));
}

function refreshRecent() {
  recent.value = getRecentSearches();
}

function openSuggestModal(term: string) {
  window.dispatchEvent(
    new CustomEvent('topragh:open-contribute', {
      detail: { mode: 'new_word', initialQuery: term.trim() },
    }),
  );
}

watch(query, (q) => {
  clearTimeout(timer);
  timer = setTimeout(() => runSearch(q), 120);
});

onMounted(() => {
  refreshSaved();
  refreshRecent();
  window.addEventListener('topragh:saved-changed', refreshSaved);
  window.addEventListener('topragh:recent-changed', refreshRecent);
  try {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get('q');
    if (initial && initial.trim()) {
      query.value = initial.trim();
    } else if (inputRef.value?.value?.trim()) {
      query.value = inputRef.value.value;
    }
  } catch {}
  fetchIndex();
});

onUnmounted(() => {
  clearTimeout(timer);
  window.removeEventListener('topragh:saved-changed', refreshSaved);
  window.removeEventListener('topragh:recent-changed', refreshRecent);
});
</script>

<template>
  <div class="search-console">
    <div class="search-label">
      <label class="sr-only" :for="inputId">{{ placeholder }}</label>
      <div class="search-input-wrap">
        <span class="search-lead-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        </span>
        <input
          :id="inputId"
          ref="inputRef"
          v-model="query"
          class="search-field"
          type="search"
          role="combobox"
          enterkeyhint="search"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          :aria-expanded="hits.length > 0"
          :aria-controls="listId"
          aria-autocomplete="list"
          :aria-activedescendant="activeIndex >= 0 ? `${listId}-opt-${activeIndex}` : undefined"
          :placeholder="placeholder"
          @keydown="onKeydown"
        />
        <button v-if="query" type="button" class="search-clear" :aria-label="clearLabel" @click="clearQuery">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      </div>
    </div>

    <!-- Turkmen Special Letter Quick-Insert Bar -->
    <div class="search-toolbar">
      <div class="tk-keys" role="group" :aria-label="keyboardLabel">
        <button v-for="ch in TURKMEN_SPECIAL_KEYS" :key="ch" type="button" class="tk-key" @click="insertKey(ch)">
          {{ ch }}
        </button>
      </div>
      <div v-if="query.trim() && !loading && rawHits.length" class="search-filters">
        <button type="button" class="filter-chip" :class="{ 'is-active': filterMode === 'all' }" @click="filterMode = 'all'">{{ filterAllLabel }}</button>
        <button type="button" class="filter-chip" :class="{ 'is-active': filterMode === 'reviewed' }" @click="filterMode = 'reviewed'">{{ filterReviewedLabel }}</button>
        <button type="button" class="filter-chip" :class="{ 'is-active': filterMode === 'starts' }" @click="filterMode = 'starts'">{{ filterStartsLabel }}</button>
      </div>
    </div>

    <!-- Loading Skeleton -->
    <div v-if="loading && query.trim()" class="search-skeleton" aria-live="polite">
      <span class="sr-only">{{ loadingLabel }}</span>
      <div v-for="n in 3" :key="n" class="skeleton" style="height: 4.5rem;" />
    </div>

    <!-- Error State -->
    <div v-else-if="error" class="search-state search-state--error" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="action-btn action-btn--compact" @click="fetchIndex">{{ retryLabel }}</button>
    </div>

    <!-- Empty Query: Recent + Starters -->
    <div v-else-if="!query.trim()" class="search-suggestions">
      <p v-if="loading" class="search-hint">{{ loadingLabel }}</p>
      <div v-if="recent.length" class="sugg-row">
        <span class="sugg-label">{{ recentLabel }}:</span>
        <button v-for="item in recent" :key="item" type="button" class="sugg-chip" @click="query = item">{{ item }}</button>
        <button type="button" class="sugg-clear" @click="clearRecentSearches()">{{ clearRecentLabel }}</button>
      </div>
      <div class="sugg-row">
        <span class="sugg-label">{{ starterLabel }}:</span>
        <button v-for="item in starters" :key="item" type="button" class="sugg-chip" @click="query = item">{{ item }}</button>
      </div>
    </div>

    <!-- No Matches -->
    <div v-else-if="!hits.length" class="search-state" aria-live="polite">
      <p>{{ emptyLabel }}</p>
      <div class="search-state__actions">
        <button
          type="button"
          class="action-btn action-btn--compact action-btn--brand"
          @click="openSuggestModal(query)"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          <span>{{ locale === 'fa' ? 'پیشنهاد افزودن این واژه' : 'Suggest this word' }}</span>
        </button>
        <button type="button" class="action-btn action-btn--compact" @click="filterMode = 'all'; clearQuery()">{{ clearLabel }}</button>
        <a class="action-btn action-btn--compact" :href="`${prefix}/converter/?text=${encodeURIComponent(query)}`">{{ tryConverterLabel }}</a>
      </div>
    </div>

    <!-- Results -->
    <template v-else>
      <p class="search-count tnum" aria-live="polite">
        {{ formatLocaleNumber(hits.length, locale) }} {{ resultsCountLabel }}
      </p>
      <ul :id="listId" class="result-list" role="listbox">
        <li
          v-for="(hit, i) in hits"
          :id="`${listId}-opt-${i}`"
          :key="hit.id"
          class="result-row"
          :class="{ 'is-active': i === activeIndex }"
          role="option"
          :aria-selected="i === activeIndex"
        >
          <a class="result-row__link" :href="`${prefix}/w/${encodeURIComponent(hit.id)}/`" @click="onPickResult">
            <div class="result-row__head">
              <span class="result-row__tk" dir="ltr" lang="tk">{{ hit.tk }}</span>
              <span class="result-row__ar" dir="rtl" lang="fa-Arab">{{ latinToPersoArabic(hit.tk) }}</span>
              <span v-if="hit.rv === 1" class="result-badge result-badge--ok">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                {{ verifiedLabel }}
              </span>
              <span v-else class="result-badge">{{ draftLabel }}</span>
            </div>
            <div v-if="hit.fa" class="result-row__fa" dir="rtl" lang="fa">{{ hit.fa }}</div>
            <div class="result-row__en" dir="ltr" lang="en">{{ hit.en }}</div>
          </a>
          <div class="result-row__actions">
            <button
              type="button"
              class="result-share-btn"
              :aria-label="locale === 'fa' ? `اشتراک‌گذاری ${hit.tk}` : `Share ${hit.tk}`"
              :title="locale === 'fa' ? 'اشتراک‌گذاری' : 'Share'"
              @click="onShare(hit, $event)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
              </svg>
            </button>
            <button
              type="button"
              class="result-save-btn"
              :class="{ 'is-saved': savedIds.has(hit.id) }"
              :aria-label="locale === 'fa' ? 'ذخیره واژه' : 'Save word'"
              @click="onSave(hit, $event)"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" :fill="savedIds.has(hit.id) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
            </button>
          </div>
        </li>
      </ul>
      <div class="search-suggest-foot">
        <span>{{ locale === 'fa' ? 'واژهٔ مورد نظرتان را پیدا نکردید؟' : 'Didn’t find the word you’re looking for?' }}</span>
        <button type="button" class="search-suggest-link" @click="openSuggestModal(query)">
          {{ locale === 'fa' ? 'پیشنهاد دهید تا اضافه شود' : 'Suggest a new word' }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.search-console { display: grid; gap: 0.75rem; }
.search-label { display: block; }
.search-input-wrap { position: relative; display: flex; align-items: center; }
.search-lead-icon {
  position: absolute;
  inset-inline-start: 1.05rem;
  color: var(--color-brand);
  display: inline-flex;
  pointer-events: none;
}
.search-field {
  width: 100%;
  min-width: 0;
  min-height: 3.75rem;
  border: 1.5px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  font-size: 1.08rem;
  padding-block: 0.9rem;
  padding-inline: 3rem 3rem;
  box-shadow: var(--shadow-sm);
  transition: border-color 160ms ease, box-shadow 180ms var(--ease-out);
}
.search-field::-webkit-search-cancel-button { display: none; }
.search-field:focus {
  border-color: var(--color-brand);
  outline: none;
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-brand) 14%, transparent), var(--shadow-md);
}
.search-clear {
  position: absolute;
  inset-inline-end: 0.65rem;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: var(--radius-pill);
  border: none;
  background: var(--color-surface);
  color: var(--color-text-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.search-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}
.search-filters { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.search-filters .filter-chip { min-height: 2rem; padding: 0.2rem 0.65rem; font-size: 0.78rem; }
.search-suggestions { display: grid; gap: 0.5rem; }
.search-hint { margin: 0; font-size: 0.85rem; color: var(--color-text-muted); }
.sugg-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
.sugg-label { font-size: 0.82rem; color: var(--color-text-muted); font-weight: 500; }
.sugg-chip {
  min-height: 2.25rem;
  padding: 0.25rem 0.78rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  font-size: 0.84rem;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease;
}
@media (max-width: 640px) {
  .sugg-chip { min-height: 2.55rem; }
}
@media (hover: hover) {
  .sugg-chip:hover { border-color: var(--color-brand); background: var(--color-brand-soft); color: var(--color-brand-deep); }
}
.sugg-clear { border: none; background: transparent; color: var(--color-text-muted); font-size: 0.78rem; cursor: pointer; text-decoration: underline; }
.search-skeleton { display: grid; gap: 0.5rem; }
.search-state {
  display: grid;
  gap: 0.75rem;
  justify-items: center;
  text-align: center;
  padding: 1.5rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-bg-elevated);
  color: var(--color-text-muted);
}
.search-state p { margin: 0; }
.search-state--error { border-color: var(--color-danger); color: var(--color-danger); }
.search-state__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.search-count { margin: 0; font-size: 0.82rem; color: var(--color-text-muted); font-weight: 600; }
.result-list {
  list-style: none;
  margin: 0;
  padding: 0;
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
  max-height: min(62vh, 32rem);
  overflow-y: auto;
}
.result-row {
  position: relative;
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--color-border);
}
.result-row:last-child { border-bottom: none; }
.result-row__link {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 0.16rem;
  padding: 0.85rem 1rem;
  text-decoration: none;
  color: inherit;
  transition: background-color 140ms ease;
}
@media (hover: hover) {
  .result-row__link:hover { background: var(--color-brand-soft); }
}
.result-row.is-active .result-row__link {
  background: var(--color-brand-soft);
  box-shadow: inset 3px 0 0 var(--color-brand);
}
[dir='rtl'] .result-row.is-active .result-row__link {
  box-shadow: inset -3px 0 0 var(--color-brand);
}
.result-row__head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.45rem 0.65rem; }
.result-row__tk { font-family: var(--font-en); font-size: 1.08rem; font-weight: 700; color: var(--color-brand-deep); }
.result-row__ar { font-size: 0.96rem; color: var(--color-gold-deep); font-weight: 500; }
.result-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.1rem 0.5rem;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-text-muted);
}
.result-badge--ok { background: var(--color-gold-soft); color: var(--color-gold-deep); }
.result-row__fa { font-size: 0.95rem; font-weight: 600; color: var(--color-text); }
.result-row__en { font-size: 0.84rem; color: var(--color-text-muted); font-family: var(--font-en); }
.result-row__actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 0.15rem;
  margin-inline-end: 0.5rem;
}
.result-share-btn,
.result-save-btn {
  width: 2.2rem;
  height: 2.2rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.result-save-btn.is-saved { color: var(--color-gold-deep); background: var(--color-gold-soft); }
@media (hover: hover) {
  .result-share-btn:hover { border-color: color-mix(in srgb, var(--color-brand) 38%, transparent); background: var(--color-brand-soft); color: var(--color-brand-deep); }
  .result-save-btn:hover { border-color: var(--color-border); background: var(--color-surface); }
}
.action-btn--brand {
  background: var(--color-brand);
  border-color: var(--color-brand);
  color: var(--color-on-brand);
}
@media (hover: hover) {
  .action-btn--brand:hover {
    background: var(--color-brand-deep);
    border-color: var(--color-brand-deep);
    color: var(--color-on-brand);
  }
}
.search-suggest-foot {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.45rem 0.75rem;
  font-size: 0.86rem;
  color: var(--color-text-muted);
}
.search-suggest-link {
  border: 0;
  background: transparent;
  padding: 0.15rem 0.25rem;
  font: inherit;
  font-weight: 700;
  color: var(--color-brand-deep);
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
}
</style>
