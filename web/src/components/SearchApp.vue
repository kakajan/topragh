<script setup lang="ts">
import MiniSearch from 'minisearch';
import { computed, onMounted, ref, watch } from 'vue';
import { detectQueryLang, foldTurkmen } from '../lib/normalize';

type Hit = {
  id: string;
  tk: string;
  en: string;
  fa: string;
  letter: string;
};

const props = defineProps<{
  locale: 'fa' | 'en';
  placeholder: string;
  hintLabel: string;
  emptyLabel: string;
  loadingLabel: string;
  draftLabel: string;
  bothLabel: string;
}>();

const query = ref('');
const loading = ref(true);
const error = ref('');
const hits = ref<Hit[]>([]);
const activeIndex = ref(-1);
let mini: MiniSearch<Hit> | null = null;

const prefix = computed(() => (props.locale === 'en' ? '/en' : ''));
const listId = 'topragh-search-results';

async function loadIndex() {
  loading.value = true;
  error.value = '';
  try {
    const res = await fetch('/data/search-index.json?v=20261221-2');
    if (!res.ok) throw new Error(`index ${res.status}`);
    const json = await res.json();
    mini = MiniSearch.loadJS(json, {
      fields: ['tk', 'tkFold', 'tkArab', 'en', 'fa'],
      storeFields: ['tk', 'en', 'fa', 'letter'],
    });
    if (query.value.trim()) {
      runSearch(query.value);
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'index error';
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
  const results = mini.search(folded || q, {
    fields: [...fields],
    prefix: true,
    fuzzy: 0.2,
    boost: { tk: 5, tkFold: 4, tkArab: 4, fa: 3, en: 2 },
  });
  hits.value = results.slice(0, 40).map((r) => ({
    id: String(r.id),
    tk: String(r.tk ?? ''),
    en: String(r.en ?? ''),
    fa: String(r.fa ?? ''),
    letter: String(r.letter ?? ''),
  }));
}

function clearQuery() {
  query.value = '';
  hits.value = [];
  activeIndex.value = -1;
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (query.value) {
      e.preventDefault();
      clearQuery();
    }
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
      window.location.href = `${prefix.value}/w/${encodeURIComponent(chosen.id)}/`;
    }
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
watch(query, (q) => {
  clearTimeout(timer);
  timer = setTimeout(() => runSearch(q), 140);
});

onMounted(() => {
  try {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get('q');
    if (initial && initial.trim()) {
      query.value = initial.trim();
    }
  } catch {}
  loadIndex();
});
</script>

<template>
  <div class="search-app">
    <label class="search-label">
      <span class="sr-only">{{ placeholder }}</span>
      <div class="search-input-wrap">
        <input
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
          :disabled="loading"
          @keydown="onKeydown"
        />
        <button
          v-if="query && !loading"
          type="button"
          class="search-clear"
          :aria-label="props.locale === 'fa' ? 'پاک کردن جست‌وجو' : 'Clear search'"
          @click="clearQuery"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </label>
    <p v-if="loading" class="search-hint" aria-live="polite">{{ loadingLabel }}</p>
    <p v-else-if="error" class="search-hint search-hint--error" role="alert">{{ error }}</p>
    <p v-else-if="!query" class="search-hint">{{ hintLabel }}</p>
    <p v-else-if="!hits.length" class="search-hint" aria-live="polite">{{ emptyLabel }}</p>

    <ul v-if="hits.length" :id="listId" class="result-list" role="listbox">
      <li
        v-for="(hit, i) in hits"
        :id="`${listId}-opt-${i}`"
        :key="hit.id"
        class="result-row"
        :class="{ 'is-active': i === activeIndex }"
        role="option"
        :aria-selected="i === activeIndex"
        :style="{ '--i': i }"
      >
        <a class="result-row__link" :href="`${prefix}/w/${encodeURIComponent(hit.id)}/`">
          <div class="result-row__head">
            <span class="result-row__tk" dir="ltr" lang="tk">{{ hit.tk }}</span>
            <span class="result-row__meta">{{ bothLabel }}</span>
          </div>
          <div v-if="hit.fa" class="result-row__fa" dir="rtl" lang="fa">
            {{ hit.fa }}
            <span class="draft-mark">{{ draftLabel }}</span>
          </div>
          <div class="result-row__en" dir="ltr" lang="en">{{ hit.en }}</div>
        </a>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.search-app {
  display: grid;
  gap: 0.65rem;
}

.search-label {
  display: block;
}

.search-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.search-field {
  width: 100%;
  min-width: 0;
  min-height: 3.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  font: inherit;
  font-size: 1.125rem;
  padding-block: 0.9rem;
  padding-inline: 1.15rem 3rem;
  box-shadow: var(--shadow-soft);
  transition:
    box-shadow 0.22s ease-out,
    border-color 0.15s ease,
    background 0.15s ease;
}

.search-clear {
  position: absolute;
  inset-inline-end: 0.65rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.1rem;
  height: 2.1rem;
  flex-shrink: 0;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 1.35rem;
  line-height: 1;
  cursor: pointer;
}

@media (hover: hover) {
  .search-clear:hover {
    background: var(--color-surface);
    color: var(--color-text);
  }

  .search-field:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--color-brand) 40%, var(--color-border));
  }

  .result-row__link:hover {
    background: var(--color-accent-soft);
  }
}

.result-row.is-active .result-row__link {
  background: color-mix(in srgb, var(--color-brand) 18%, var(--color-bg-elevated));
  border-inline-start: 4px solid var(--color-brand);
  outline: 1px solid color-mix(in srgb, var(--color-brand) 55%, transparent);
  outline-offset: -1px;
}

.search-field::-webkit-search-cancel-button {
  display: none;
}

.search-field:focus {
  border-color: var(--color-focus);
  background: var(--color-bg-elevated);
  outline: 2px solid color-mix(in srgb, var(--color-focus) 30%, transparent);
  outline-offset: 2px;
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-focus) 12%, transparent), var(--shadow-soft);
}

.search-hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.92rem;
}

.search-hint--error {
  color: #b33a2f;
}

.result-list {
  list-style: none;
  margin: 0.35rem 0 0;
  padding: 0;
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-soft);
  overflow: hidden;
}

.result-row {
  animation: row-in 0.22s ease-out both;
  animation-delay: calc(var(--i, 0) * 28ms);
  border-bottom: 1px solid color-mix(in srgb, var(--color-border) 75%, transparent);
}

.result-row:last-child {
  border-bottom: none;
}

.result-row__link {
  display: grid;
  gap: 0.2rem;
  padding: 0.9rem 1rem;
  text-decoration: none;
  color: inherit;
  min-width: 0;
}

.result-row__head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  justify-content: space-between;
  min-width: 0;
}

.result-row__tk {
  font-family: var(--font-en);
  font-weight: 600;
  font-size: 1.15rem;
  color: var(--color-brand-deep);
  min-width: 0;
  overflow-wrap: anywhere;
}

.result-row__meta {
  font-size: 0.72rem;
  color: var(--color-text-muted);
  letter-spacing: 0.02em;
}

.result-row__fa {
  font-size: 1rem;
  color: var(--color-text);
}

.result-row__en {
  font-family: var(--font-en);
  font-size: 0.95rem;
  color: var(--color-text-muted);
}

.draft-mark {
  margin-inline-start: 0.45rem;
  font-size: 0.72rem;
  font-weight: 500;
  color: var(--color-text-muted);
  opacity: 0.85;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}

@keyframes row-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .result-row {
    animation: none;
  }

  .search-field {
    transition: none;
  }
}
</style>
