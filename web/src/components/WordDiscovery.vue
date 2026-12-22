<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { formatLocaleNumber, getSavedWords, loadDiscoveryEntries, showToast, toggleSavedWord, type SearchHit } from '../lib/clientStore';
import { openShareCardStudio } from '../lib/shareCard';
import { latinToPersoArabic } from '../lib/turkmenScript';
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

const DAILY_CACHE_KEY = 'topragh-daily-word-v1';
const SEEN_RANDOM_KEY = 'topragh-seen-random';
const MAX_SEEN_RANDOM = 60;
const TURKMEN_VOWELS = new Set(['a', 'ä', 'e', 'i', 'o', 'ö', 'u', 'ü', 'y']);

function getLocalDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function gcd(a: number, b: number): number {
  while (b !== 0) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

function getDailyIndex(len: number): number {
  if (len <= 1) return 0;
  const now = new Date();
  const epochDay = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
  let stride = 4999;
  if (len > 2) {
    while (gcd(stride, len) !== 1) stride++;
  } else {
    stride = 1;
  }
  return ((((epochDay * stride) + 104729) % len) + len) % len;
}

function countSyllables(tk: string): number {
  return Math.max(1, [...tk.toLowerCase().trim()].filter((c) => TURKMEN_VOWELS.has(c)).length);
}

function readDailyCache(today: string): WordDiscoveryItem | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DAILY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { date?: string; item?: WordDiscoveryItem };
    return parsed?.date === today && parsed.item?.id ? parsed.item : null;
  } catch {
    return null;
  }
}

function writeDailyCache(today: string, item: WordDiscoveryItem) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(DAILY_CACHE_KEY, JSON.stringify({ date: today, item }));
  } catch {}
}

function readSeenRandom(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SEEN_RANDOM_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function pushSeenRandom(id: string) {
  if (typeof localStorage === 'undefined') return;
  const next = [id, ...readSeenRandom().filter((x) => x !== id)].slice(0, MAX_SEEN_RANDOM);
  try {
    localStorage.setItem(SEEN_RANDOM_KEY, JSON.stringify(next));
  } catch {}
}

const poolById = computed(() => new Map(props.pool.map((item) => [item.id, item])));
const current = ref<WordDiscoveryItem | null>(props.pool[0] ?? null);
const spinning = ref(false);
const savedIds = ref<Set<string>>(new Set());
const hasShuffled = ref(false);
let fullPool: SearchHit[] = [];
let poolPromise: Promise<SearchHit[]> | null = null;
let spinTimer: ReturnType<typeof setTimeout> | undefined;
let unmounted = false;

const prefix = computed(() => (props.locale === 'en' ? '/en' : ''));
const isSaved = computed(() => (current.value ? savedIds.value.has(current.value.id) : false));

function toDiscoveryItem(hit: SearchHit): WordDiscoveryItem {
  const rich = poolById.value.get(hit.id);
  if (rich) return rich;
  return {
    id: hit.id,
    tk: hit.tk,
    fa: hit.fa,
    en: hit.en,
    persoArabic: latinToPersoArabic(hit.tk),
    posFa: '',
    posEn: '',
    syllableCount: countSyllables(hit.tk),
  };
}

function ensureFullPool(): Promise<SearchHit[]> {
  if (fullPool.length > 0) return Promise.resolve(fullPool);
  if (!poolPromise) {
    poolPromise = loadDiscoveryEntries()
      .then((entries) => {
        fullPool = entries;
        return entries;
      })
      .catch(() => [])
      .finally(() => {
        poolPromise = null;
      });
  }
  return poolPromise;
}

function refreshSaved() {
  savedIds.value = new Set(getSavedWords().map((w) => w.id));
}

function triggerSpin() {
  spinning.value = true;
  clearTimeout(spinTimer);
  spinTimer = setTimeout(() => {
    spinning.value = false;
  }, 320);
}

async function shuffle() {
  hasShuffled.value = true;
  triggerSpin();
  const entries = fullPool.length > 0 ? fullPool : await ensureFullPool();
  const sourceLen = entries.length > 0 ? entries.length : props.pool.length;
  if (sourceLen <= 1) return;

  const currentId = current.value?.id;
  const seen = new Set(readSeenRandom());
  if (currentId) seen.add(currentId);

  let picked: WordDiscoveryItem | null = null;
  for (let i = 0; i < 40; i++) {
    const r = Math.floor(Math.random() * sourceLen);
    const candId = entries.length > 0 ? entries[r]!.id : props.pool[r]!.id;
    if (!seen.has(candId)) {
      picked = entries.length > 0 ? toDiscoveryItem(entries[r]!) : props.pool[r]!;
      break;
    }
  }
  if (!picked) {
    let r = Math.floor(Math.random() * sourceLen);
    const candId = entries.length > 0 ? entries[r]!.id : props.pool[r]!.id;
    if (candId === currentId) r = (r + 1) % sourceLen;
    picked = entries.length > 0 ? toDiscoveryItem(entries[r]!) : props.pool[r]!;
  }
  current.value = picked;
  pushSeenRandom(picked.id);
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

onMounted(async () => {
  refreshSaved();
  window.addEventListener('topragh:saved-changed', refreshSaved);
  const today = getLocalDateKey();
  const cached = readDailyCache(today);
  if (cached && !hasShuffled.value) current.value = cached;
  const entries = await ensureFullPool();
  if (unmounted) return;
  if (entries.length > 0) {
    const dailyItem = toDiscoveryItem(entries[getDailyIndex(entries.length)]!);
    writeDailyCache(today, dailyItem);
    if (!hasShuffled.value && current.value?.id !== dailyItem.id) {
      current.value = dailyItem;
    }
  } else if (!cached && !hasShuffled.value && props.pool.length > 0) {
    current.value = props.pool[getDailyIndex(props.pool.length)]!;
  }
});

onUnmounted(() => {
  unmounted = true;
  clearTimeout(spinTimer);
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
        <span v-if="locale === 'fa' ? current.posFa : current.posEn" class="pill pill--gold">{{ locale === 'fa' ? current.posFa : current.posEn }}</span>
        <span class="pill tnum">{{ formatLocaleNumber(current.syllableCount, locale) }} {{ locale === 'fa' ? 'هجا' : 'syl.' }}</span>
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
