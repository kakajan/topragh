<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { getSavedWords, showToast, toggleSavedWord } from '../lib/clientStore';
import { openShareCardStudio } from '../lib/shareCard';
import type { WordDiscoveryItem } from '../lib/types';

const props = defineProps<{
  locale: 'fa' | 'en';
  pool: WordDiscoveryItem[];
  eyebrow: string;
  shuffleLabel: string;
  openEntryLabel: string;
  copyLabel: string;
  saveLabel: string;
  savedLabel: string;
  copiedLabel: string;
}>();

function getDailyIndex(len: number): number {
  if (len <= 1) return 0;
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const day = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return Math.abs(day) % len;
}

const idx = ref(getDailyIndex(props.pool.length));
const spinning = ref(false);
const savedIds = ref<Set<string>>(new Set());

const current = computed(() => props.pool[idx.value] ?? props.pool[0]);
const prefix = computed(() => (props.locale === 'en' ? '/en' : ''));
const isSaved = computed(() => (current.value ? savedIds.value.has(current.value.id) : false));

function refreshSaved() {
  savedIds.value = new Set(getSavedWords().map((w) => w.id));
}

function shuffle() {
  if (props.pool.length <= 1) return;
  let next = idx.value;
  while (next === idx.value) next = Math.floor(Math.random() * props.pool.length);
  idx.value = next;
  spinning.value = true;
  setTimeout(() => (spinning.value = false), 320);
}

function onSave() {
  const item = current.value;
  if (!item) return;
  const added = toggleSavedWord({
    id: item.id,
    tk: item.tk,
    fa: item.fa,
    en: item.en,
    ar: item.persoArabic,
  });
  showToast(
    added
      ? props.locale === 'fa' ? 'به دفترچه واژگان اضافه شد' : 'Saved to notebook'
      : props.locale === 'fa' ? 'از دفترچه واژگان حذف شد' : 'Removed from notebook',
  );
}

async function onCopy() {
  const item = current.value;
  if (!item) return;
  try {
    await navigator.clipboard.writeText(`${item.tk} (${item.persoArabic}): ${item.fa} | ${item.en}`);
    showToast(props.copiedLabel);
  } catch {}
}

function onShareCard() {
  const item = current.value;
  if (!item) return;
  openShareCardStudio({
    id: item.id,
    tk: item.tk,
    ar: item.persoArabic,
    fa: item.fa || undefined,
    en: item.en || undefined,
    posFa: item.posFa || undefined,
    posEn: item.posEn || undefined,
    syllables: item.syllableCount,
    url: `https://topragh.ir${prefix.value}/w/${encodeURIComponent(item.id)}/`,
  });
}

onMounted(() => {
  refreshSaved();
  window.addEventListener('topragh:saved-changed', refreshSaved);
});

onUnmounted(() => {
  window.removeEventListener('topragh:saved-changed', refreshSaved);
});
</script>

<template>
  <article v-if="current" class="wod-card">
    <div class="wod-head">
      <span class="wod-eyebrow">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6L12 2z" /></svg>
        {{ eyebrow }}
      </span>
      <div class="wod-tools">
        <button type="button" class="action-btn action-btn--compact" :class="{ 'is-saved': isSaved }" @click="onSave">
          <svg width="14" height="14" viewBox="0 0 24 24" :fill="isSaved ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
          <span>{{ isSaved ? savedLabel : saveLabel }}</span>
        </button>
        <button type="button" class="action-btn action-btn--compact action-btn--share" @click="onShareCard">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="18" cy="5" r="3" />
            <circle cx="6" cy="12" r="3" />
            <circle cx="18" cy="19" r="3" />
            <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
          </svg>
          <span>{{ locale === 'fa' ? 'اشتراک' : 'Share' }}</span>
        </button>
        <button type="button" class="action-btn action-btn--compact" @click="onCopy">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
          <span>{{ copyLabel }}</span>
        </button>
        <button type="button" class="action-btn action-btn--compact" @click="shuffle">
          <svg :class="{ 'is-spin': spinning }" class="wod-shuffle-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 2v6h-6" /><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M3 22v-6h6" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" /></svg>
          <span>{{ shuffleLabel }}</span>
        </button>
      </div>
    </div>

    <div class="wod-body">
      <div class="wod-word">
        <strong class="wod-tk" dir="ltr" lang="tk">{{ current.tk }}</strong>
        <span class="wod-ar" dir="rtl" lang="fa-Arab">{{ current.persoArabic }}</span>
        <span class="pill pill--gold">{{ locale === 'fa' ? current.posFa : current.posEn }}</span>
        <span class="pill tnum">{{ locale === 'fa' ? current.syllableCount.toLocaleString('fa-IR') : current.syllableCount }} {{ locale === 'fa' ? 'هجا' : 'syl.' }}</span>
      </div>
      <div class="wod-gloss">
        <p class="wod-primary">{{ locale === 'fa' ? current.fa : current.en }}</p>
        <p class="wod-secondary"><bdi :dir="locale === 'fa' ? 'ltr' : 'rtl'">{{ locale === 'fa' ? current.en : current.fa }}</bdi></p>
      </div>
    </div>

    <a class="wod-link" :href="`${prefix}/w/${encodeURIComponent(current.id)}/`">
      <span>{{ openEntryLabel }}</span>
      <svg class="icon-dir" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
    </a>
  </article>
</template>

<style scoped>
.wod-card {
  display: grid;
  gap: 1rem;
  padding: clamp(1.2rem, 3vw, 1.65rem);
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  border-inline-start: 4px solid var(--color-gold);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
}
.wod-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}
.wod-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--color-gold-deep);
}
.wod-tools { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.wod-shuffle-icon { transition: transform 320ms var(--ease-out); }
.wod-shuffle-icon.is-spin { transform: rotate(180deg); }
.wod-body { display: grid; gap: 0.65rem; }
.wod-word { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.55rem 0.9rem; }
.wod-tk { font-family: var(--font-en); font-size: clamp(1.65rem, 3.8vw, 2.25rem); color: var(--color-brand-deep); line-height: 1.15; }
.wod-ar { font-size: clamp(1.2rem, 2.6vw, 1.45rem); color: var(--color-gold-deep); font-weight: 600; }
.wod-gloss { display: grid; gap: 0.15rem; }
.wod-primary { margin: 0; font-size: 1.1rem; font-weight: 700; color: var(--color-text); }
.wod-secondary { margin: 0; font-size: 0.92rem; color: var(--color-text-muted); }
.wod-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  justify-self: start;
  font-size: 0.9rem;
  font-weight: 700;
  text-decoration: none;
  color: var(--color-brand);
}
</style>
