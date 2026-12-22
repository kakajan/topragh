<script setup lang="ts">
import { useVirtualizer } from '@tanstack/vue-virtual';
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type ComponentPublicInstance } from 'vue';
import { latinToPersoArabic } from '../lib/turkmenScript';

type Row = {
  id: string;
  tk: string;
  en: string;
  fa: string | null;
  fa_status?: string;
};

type LetterInfo = { letter: string; count: number };

const props = defineProps<{
  locale: 'fa' | 'en';
  initialLetter?: string;
  loadingLabel: string;
  emptyLabel: string;
}>();

const letters = ref<LetterInfo[]>([]);
const active = ref(props.initialLetter || 'a');
const rows = ref<Row[]>([]);
const filterQuery = ref('');
const loading = ref(true);
const parentRef = ref<HTMLElement | null>(null);
let unmounted = false;
let letterCtrl: AbortController | null = null;

const prefix = computed(() => (props.locale === 'en' ? '/en' : ''));

const filteredRows = computed(() => {
  const q = filterQuery.value.trim().toLowerCase();
  if (!q) return rows.value;
  return rows.value.filter(
    (r) =>
      r.tk.toLowerCase().includes(q) ||
      (r.fa && r.fa.toLowerCase().includes(q)) ||
      (r.en && r.en.toLowerCase().includes(q)),
  );
});

const virtualizer = useVirtualizer(
  computed(() => ({
    count: filteredRows.value.length,
    getScrollElement: () => parentRef.value,
    estimateSize: () => 98,
    overscan: 10,
  })),
);

async function loadLetters() {
  try {
    const res = await fetch('/data/letters.json');
    if (unmounted || !res.ok) return;
    letters.value = await res.json();
    if (!props.initialLetter && letters.value.length) {
      active.value = letters.value[0]!.letter;
    }
  } catch {}
}

async function loadLetter(letter: string) {
  letterCtrl?.abort();
  const ctrl = new AbortController();
  letterCtrl = ctrl;
  loading.value = true;
  active.value = letter;
  filterQuery.value = '';
  rows.value = [];
  try {
    const file = encodeURIComponent(letter.normalize('NFC'));
    const res = await fetch(`/data/letters/${file}.json`, { signal: ctrl.signal });
    if (unmounted || ctrl.signal.aborted) return;
    rows.value = res.ok ? await res.json() : [];
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (!unmounted && !ctrl.signal.aborted) rows.value = [];
  } finally {
    if (!unmounted && !ctrl.signal.aborted) {
      loading.value = false;
      await nextTick();
      if (!unmounted) {
        virtualizer.value.scrollToOffset(0);
        document.querySelector('.letter-chip.is-active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      }
    }
  }
}

onMounted(async () => {
  await loadLetters();
  if (unmounted) return;
  await loadLetter(active.value);
});

onUnmounted(() => {
  unmounted = true;
  letterCtrl?.abort();
});

watch(
  () => props.initialLetter,
  (L) => {
    if (L) loadLetter(L);
  },
);

function measureRow(el: Element | ComponentPublicInstance | null) {
  if (el instanceof Element) virtualizer.value.measureElement(el);
}
</script>

<template>
  <div class="browse">
    <div class="letter-rail" role="tablist" aria-label="letters">
      <button
        v-for="item in letters"
        :key="item.letter"
        type="button"
        class="letter-chip"
        role="tab"
        :aria-selected="item.letter === active"
        :class="{ 'is-active': item.letter === active }"
        @click="loadLetter(item.letter)"
      >
        <span dir="ltr">{{ item.letter.toUpperCase() }}</span>
        <small class="tnum">{{ item.count }}</small>
      </button>
    </div>

    <div class="inline-filter-wrap" style="margin-bottom: 0;">
      <span class="inline-filter-icon" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </span>
      <input
        v-model="filterQuery"
        type="search"
        class="inline-filter-input"
        :placeholder="locale === 'fa' ? 'فیلتر سریع در همین حرف…' : 'Filter inside this letter…'"
      />
    </div>

    <div v-if="loading" class="browse-skeleton" aria-live="polite">
      <span class="sr-only">{{ loadingLabel }}</span>
      <div v-for="n in 5" :key="n" class="skeleton" style="height: 4.5rem;" />
    </div>
    <p v-else-if="!filteredRows.length" class="browse-hint">{{ emptyLabel }}</p>

    <div v-show="!loading && filteredRows.length" ref="parentRef" class="virtual-list">
      <div
        class="virtual-list__inner"
        :style="{ height: `${virtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }"
      >
        <a
          v-for="vRow in virtualizer.getVirtualItems()"
          :key="`${active}-${filteredRows[vRow.index]?.id}`"
          :data-index="vRow.index"
          :ref="measureRow"
          class="browse-row"
          :href="`${prefix}/w/${encodeURIComponent(filteredRows[vRow.index]!.id)}/`"
          :style="{
            position: 'absolute',
            insetBlockStart: '0',
            insetInlineStart: '0',
            width: '100%',
            transform: `translateY(${vRow.start}px)`,
          }"
        >
          <div class="browse-row__head">
            <strong class="browse-row__tk" dir="ltr" lang="tk">{{ filteredRows[vRow.index]!.tk }}</strong>
            <span class="browse-row__ar" dir="rtl" lang="fa-Arab">{{ latinToPersoArabic(filteredRows[vRow.index]!.tk) }}</span>
            <span v-if="filteredRows[vRow.index]!.fa_status === 'reviewed'" class="browse-badge">
              {{ locale === 'fa' ? 'بازبینی‌شده' : 'Reviewed' }}
            </span>
          </div>
          <span v-if="filteredRows[vRow.index]!.fa" class="browse-row__fa" dir="rtl" lang="fa">{{ filteredRows[vRow.index]!.fa }}</span>
          <span class="browse-row__en" dir="ltr" lang="en">{{ filteredRows[vRow.index]!.en }}</span>
        </a>
      </div>
    </div>
  </div>
</template>

<style scoped>
.browse { display: grid; gap: 0.9rem; }
.letter-rail { display: flex; gap: 0.38rem; overflow-x: auto; padding-bottom: 0.35rem; scrollbar-width: thin; }
.letter-chip {
  flex: 0 0 auto;
  min-width: 2.75rem;
  min-height: 2.75rem;
  display: grid;
  place-items: center;
  border: 1px solid var(--color-border);
  background: var(--color-bg-elevated);
  color: var(--color-text-muted);
  border-radius: var(--radius-sm);
  font-weight: 600;
  cursor: pointer;
  padding: 0.25rem 0.45rem;
}
.letter-chip small { font-size: 0.65rem; font-weight: 500; }
.letter-chip.is-active { background: var(--color-brand); color: var(--color-on-brand); border-color: var(--color-brand); }
.browse-skeleton { display: grid; gap: 0.45rem; }
.browse-hint { color: var(--color-text-muted); margin: 0; padding: 1rem 0; }
.virtual-list {
  height: min(68vh, 620px);
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-elevated);
}
.browse-row {
  display: grid;
  gap: 0.16rem;
  padding: 0.8rem 1rem;
  text-decoration: none;
  color: inherit;
  border-bottom: 1px solid var(--color-border);
}
@media (hover: hover) {
  .browse-row:hover { background: var(--color-brand-soft); }
}
.browse-row__head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.5rem; }
.browse-row__tk { font-family: var(--font-en); font-size: 1.02rem; font-weight: 700; color: var(--color-brand-deep); }
.browse-row__ar { font-size: 0.92rem; color: var(--color-gold-deep); }
.browse-badge {
  margin-inline-start: auto;
  font-size: 0.7rem;
  font-weight: 600;
  padding: 0.08rem 0.45rem;
  border-radius: var(--radius-pill);
  background: var(--color-gold-soft);
  color: var(--color-gold-deep);
}
.browse-row__fa { font-size: 0.92rem; color: var(--color-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.browse-row__en { font-size: 0.82rem; color: var(--color-text-muted); font-family: var(--font-en); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
