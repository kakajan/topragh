<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { showToast } from '../lib/clientStore';
import {
  buildFilename,
  buildShareCaption,
  canCopyImageToClipboard,
  canNativeShareFiles,
  CARD_FORMAT_LIST,
  CARD_FORMATS,
  CARD_PATTERN_LIST,
  CARD_THEME_LIST,
  CARD_THEMES,
  copyImageToClipboard,
  downloadBlob,
  ensureCardFonts,
  exportWordCardBlob,
  getCanonicalWordUrl,
  getSocialUrls,
  loadSharePrefs,
  renderWordCard,
  saveSharePrefs,
  shareImageNatively,
  type CardFormatId,
  type CardOptions,
  type CardPatternId,
  type CardThemeId,
  type ShareWordPayload,
} from '../lib/shareCard';

const props = defineProps<{
  locale: 'fa' | 'en';
  word: ShareWordPayload | null;
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const isFa = computed(() => props.locale === 'fa');
const prefs = loadSharePrefs();

const format = ref<CardFormatId>(prefs.format);
const theme = ref<CardThemeId>(prefs.theme);
const pattern = ref<CardPatternId>(prefs.pattern);
const showScript = ref(prefs.showScript);
const showSecondaryLang = ref(prefs.showSecondaryLang);
const showMeta = ref(prefs.showMeta);
const showExtraSenses = ref(prefs.showExtraSenses);
const customNote = ref(prefs.customNote);
const showSafeGuide = ref(false);
const showNoteInput = ref(Boolean(prefs.customNote));

type MobileTabId = 'theme' | 'format' | 'pattern' | 'content';
const mobileTab = ref<MobileTabId>('theme');

const canvasRef = ref<HTMLCanvasElement | null>(null);
const closeBtnRef = ref<HTMLButtonElement | null>(null);
const fontsReady = ref(false);
const busy = ref<'share' | 'download' | 'copy' | null>(null);
const nativeShareSupported = ref(false);
const clipboardImageSupported = ref(false);

let rafId: number | null = null;

const activeFormat = computed(() => CARD_FORMATS[format.value]);
const activeTheme = computed(() => CARD_THEMES[theme.value]);
const hasScript = computed(() => Boolean(props.word?.ar?.trim()));
const hasSecondary = computed(() => Boolean(props.word?.fa && props.word?.en));
const hasMeta = computed(() =>
  Boolean(
    (props.word?.posFa && props.word.posFa !== 'واژه / اسم یا صفت') ||
      (props.word?.posEn && props.word.posEn !== 'Lexical entry') ||
      props.word?.domainFa ||
      props.word?.domainEn ||
      props.word?.syllables,
  ),
);
const hasExtraSenses = computed(() => Boolean(props.word?.senses && props.word.senses.length > 1));

const cardOptions = computed<CardOptions>(() => ({
  locale: props.locale,
  format: format.value,
  theme: theme.value,
  pattern: pattern.value,
  showScript: showScript.value,
  showSecondaryLang: showSecondaryLang.value,
  showMeta: showMeta.value,
  showExtraSenses: showExtraSenses.value,
  customNote: customNote.value,
}));

const resolutionLabel = computed(() => {
  const { width, height } = activeFormat.value;
  return `${width} × ${height} · PNG`;
});

const mobileTabs = computed<{ id: MobileTabId; label: string }[]>(() =>
  isFa.value
    ? [
        { id: 'theme', label: 'طرح' },
        { id: 'format', label: 'قالب' },
        { id: 'pattern', label: 'نقش' },
        { id: 'content', label: 'محتوا' },
      ]
    : [
        { id: 'theme', label: 'Theme' },
        { id: 'format', label: 'Format' },
        { id: 'pattern', label: 'Pattern' },
        { id: 'content', label: 'Content' },
      ],
);

const socialUrls = computed(() =>
  props.word
    ? getSocialUrls(props.word, props.locale)
    : { telegram: '#', whatsapp: '#', x: '#' },
);

const labels = computed(() =>
  isFa.value
    ? {
        title: 'اشتراک واژه',
        close: 'بستن',
        safeGuide: 'کادر امن استوری',
        format: 'قالب خروجی',
        theme: 'پس‌زمینه و طرح',
        pattern: 'الگوی نقش',
        content: 'جزئیات',
        script: 'خط فارسی-عربی',
        secondary: 'معادل انگلیسی',
        meta: 'نقش و هجا',
        senses: 'معانی بیشتر',
        noteToggle: 'افزودن امضا یا یادداشت',
        notePlaceholder: 'مثلاً \u2066@your_page\u2069 یا یک یادداشت کوتاه',
        sharePrimary: 'اشتراک‌گذاری تصویر',
        download: 'دانلود PNG',
        copyImage: 'کپی تصویر',
        copyCaption: 'کپشن',
        copyLink: 'لینک',
        preparing: 'در حال آماده‌سازی…',
        downloaded: 'تصویر با کیفیت بالا دانلود شد',
        imageCopied: 'تصویر در کلیپ‌بورد کپی شد',
        captionCopied: 'کپشن آماده اشتراک کپی شد',
        linkCopied: 'لینک واژه کپی شد',
        shared: 'کارت آماده و به اشتراک گذاشته شد',
        errExport: 'ساخت تصویر با مشکل مواجه شد، دوباره تلاش کنید',
        errCopy: 'کپی تصویر در این مرورگر پشتیبانی نمی‌شود',
        quickShare: 'اشتراک سریع در شبکه‌ها',
      }
    : {
        title: 'Share Word',
        close: 'Close',
        safeGuide: 'Story safe area',
        format: 'Format',
        theme: 'Theme',
        pattern: 'Pattern',
        content: 'Details',
        script: 'Perso-Arabic script',
        secondary: 'Persian gloss',
        meta: 'POS & syllables',
        senses: 'Extra senses',
        noteToggle: 'Add signature or note',
        notePlaceholder: 'e.g. @your_handle or a short note',
        sharePrimary: 'Share image',
        download: 'Download PNG',
        copyImage: 'Copy image',
        copyCaption: 'Caption',
        copyLink: 'Link',
        preparing: 'Rendering…',
        downloaded: 'High-resolution PNG downloaded',
        imageCopied: 'Image copied to clipboard',
        captionCopied: 'Ready-to-post caption copied',
        linkCopied: 'Word link copied',
        shared: 'Card shared',
        errExport: 'Could not render image, please retry',
        errCopy: 'Image copy is unavailable in this browser',
        quickShare: 'Quick share',
      },
);

function selectTheme(id: CardThemeId) {
  theme.value = id;
  pattern.value = CARD_THEMES[id].defaultPattern;
}

function persistPrefs() {
  saveSharePrefs({
    format: format.value,
    theme: theme.value,
    pattern: pattern.value,
    showScript: showScript.value,
    showSecondaryLang: showSecondaryLang.value,
    showMeta: showMeta.value,
    showExtraSenses: showExtraSenses.value,
    customNote: customNote.value,
  });
}

function renderNow() {
  if (!props.open || !props.word || !canvasRef.value) return;
  renderWordCard(canvasRef.value, props.word, cardOptions.value, 0.5);
}

function scheduleRender() {
  if (!props.open || !props.word || !canvasRef.value) return;
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(() => {
    rafId = null;
    renderNow();
  });
}

async function onNativeShare() {
  if (!props.word || busy.value) return;
  busy.value = 'share';
  try {
    const blob = await exportWordCardBlob(props.word, cardOptions.value);
    const filename = buildFilename(props.word.tk, format.value, theme.value);
    const result = await shareImageNatively(blob, filename, props.word, props.locale);
    if (result === 'shared') {
      showToast(labels.value.shared);
    } else if (result === 'unsupported') {
      downloadBlob(blob, filename);
      showToast(labels.value.downloaded);
    }
  } catch {
    showToast(labels.value.errExport);
  } finally {
    busy.value = null;
  }
}

async function onDownload() {
  if (!props.word || busy.value) return;
  busy.value = 'download';
  try {
    const blob = await exportWordCardBlob(props.word, cardOptions.value);
    const filename = buildFilename(props.word.tk, format.value, theme.value);
    downloadBlob(blob, filename);
    showToast(labels.value.downloaded);
  } catch {
    showToast(labels.value.errExport);
  } finally {
    busy.value = null;
  }
}

async function onCopyImage() {
  if (!props.word || busy.value) return;
  busy.value = 'copy';
  try {
    const blob = await exportWordCardBlob(props.word, cardOptions.value);
    await copyImageToClipboard(blob);
    showToast(labels.value.imageCopied);
  } catch {
    showToast(labels.value.errCopy);
  } finally {
    busy.value = null;
  }
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function onCopyCaption() {
  if (!props.word) return;
  void copyTextWithFallback(buildShareCaption(props.word, props.locale)).then((ok) => {
    if (ok) showToast(labels.value.captionCopied);
  });
}

function onCopyLink() {
  if (!props.word) return;
  void copyTextWithFallback(getCanonicalWordUrl(props.word, props.locale)).then((ok) => {
    if (ok) showToast(labels.value.linkCopied);
  });
}

function onKeydown(e: KeyboardEvent) {
  if (props.open && e.key === 'Escape') {
    e.preventDefault();
    emit('close');
  }
}

watch(
  [format, theme, pattern, showScript, showSecondaryLang, showMeta, showExtraSenses, customNote],
  () => {
    persistPrefs();
    scheduleRender();
  },
);

watch(
  () => [props.open, props.word],
  async ([isOpen]) => {
    if (!isOpen) return;
    if (format.value !== 'story') showSafeGuide.value = false;
    await nextTick();
    renderNow();
    if (!fontsReady.value) {
      await ensureCardFonts();
      fontsReady.value = true;
      renderNow();
    }
    closeBtnRef.value?.focus();
  },
  { immediate: true },
);

onMounted(() => {
  nativeShareSupported.value = canNativeShareFiles();
  clipboardImageSupported.value = canCopyImageToClipboard();
  window.addEventListener('keydown', onKeydown);
  ensureCardFonts().then(() => {
    fontsReady.value = true;
    scheduleRender();
  });
});

onUnmounted(() => {
  if (rafId !== null) cancelAnimationFrame(rafId);
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div v-if="open && word" class="sc-backdrop" @click.self="emit('close')">
      <div
        class="sc-dialog"
        role="dialog"
        aria-modal="true"
        :aria-label="`${labels.title} — ${word.tk}`"
      >
        <!-- Mobile handle indicator -->
        <span class="sc-handle" aria-hidden="true" />

        <!-- Preview Stage -->
        <section class="sc-stage" :class="{ 'is-story': format === 'story' }">
          <div class="sc-stage__bar">
            <span class="sc-res-chip tnum" dir="ltr">{{ resolutionLabel }}</span>
            <button
              v-if="format === 'story'"
              type="button"
              class="sc-guide-btn"
              :class="{ 'is-active': showSafeGuide }"
              :aria-pressed="showSafeGuide"
              @click="showSafeGuide = !showSafeGuide"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="6" y="2" width="12" height="20" rx="2.5" />
                <path d="M9 6h6M9 18h6" />
              </svg>
              <span>{{ labels.safeGuide }}</span>
            </button>
          </div>

          <div class="sc-canvas-wrap">
            <div
              class="sc-frame"
              :class="`sc-frame--${format}`"
              :style="{ aspectRatio: `${activeFormat.width} / ${activeFormat.height}` }"
            >
              <canvas ref="canvasRef" class="sc-canvas" />
              <div v-if="!fontsReady" class="sc-canvas-shimmer" aria-hidden="true" />
              <div v-if="showSafeGuide && format === 'story'" class="sc-safe-overlay" aria-hidden="true">
                <div class="sc-safe-band sc-safe-band--top">
                  <span>{{ isFa ? 'ناحیه هدر استوری' : 'Story header zone' }}</span>
                </div>
                <div class="sc-safe-band sc-safe-band--bottom">
                  <span>{{ isFa ? 'ناحیه پیام و دکمه‌ها' : 'Reply & controls zone' }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Controls Panel -->
        <aside class="sc-panel">
          <header class="sc-panel__head">
            <div class="sc-panel__title">
              <h2>{{ labels.title }}</h2>
              <span class="sc-word-chip" dir="ltr" lang="tk">{{ word.tk }}</span>
            </div>
            <div class="sc-head-actions">
              <div class="sc-head-meta">
                <span class="sc-head-ratio tnum" dir="ltr">{{ activeFormat.ratio }}</span>
                <button
                  v-if="format === 'story'"
                  type="button"
                  class="sc-head-guide"
                  :class="{ 'is-active': showSafeGuide }"
                  :aria-pressed="showSafeGuide"
                  :aria-label="labels.safeGuide"
                  :title="labels.safeGuide"
                  @click="showSafeGuide = !showSafeGuide"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="6" y="2" width="12" height="20" rx="2.5" />
                    <path d="M9 6h6M9 18h6" />
                  </svg>
                </button>
              </div>
              <button
                ref="closeBtnRef"
                type="button"
                class="sc-close"
                :aria-label="labels.close"
                @click="emit('close')"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </header>

          <!-- Mobile-only segmented tool tabs -->
          <div class="sc-mobile-tabs" role="tablist" :aria-label="labels.title">
            <button
              v-for="tab in mobileTabs"
              :key="tab.id"
              type="button"
              role="tab"
              class="sc-mtab"
              :class="{ 'is-active': mobileTab === tab.id }"
              :aria-selected="mobileTab === tab.id"
              :data-tab="tab.id"
              @click="mobileTab = tab.id"
            >
              <svg v-if="tab.id === 'theme'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
                <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
              </svg>
              <svg v-else-if="tab.id === 'format'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="2.5" />
                <path d="M4 9h16M10 9v12" />
              </svg>
              <svg v-else-if="tab.id === 'pattern'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 2L22 12L12 22L2 12L12 2Z" />
                <path d="M12 7L17 12L12 17L7 12L12 7Z" />
              </svg>
              <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="12" x2="14" y2="12" />
                <line x1="4" y1="18" x2="17" y2="18" />
              </svg>
              <span>{{ tab.label }}</span>
            </button>
          </div>

          <div class="sc-panel__body">
            <!-- 1. Format Picker -->
            <div class="sc-group sc-group--format" :class="{ 'is-mobile-active': mobileTab === 'format' }">
              <span class="sc-label">{{ labels.format }}</span>
              <div class="sc-formats" role="radiogroup" :aria-label="labels.format">
                <button
                  v-for="spec in CARD_FORMAT_LIST"
                  :key="spec.id"
                  type="button"
                  role="radio"
                  class="sc-format-card"
                  :class="{ 'is-active': format === spec.id }"
                  :aria-checked="format === spec.id"
                  @click="format = spec.id"
                >
                  <span class="sc-format-icon" :class="`sc-format-icon--${spec.id}`" aria-hidden="true" />
                  <strong>{{ isFa ? spec.labelFa : spec.labelEn }}</strong>
                  <small class="tnum" dir="ltr">{{ spec.ratio }}</small>
                </button>
              </div>
            </div>

            <!-- 2. Theme Swatches -->
            <div class="sc-group sc-group--theme" :class="{ 'is-mobile-active': mobileTab === 'theme' }">
              <span class="sc-label">{{ labels.theme }}</span>
              <div class="sc-themes" role="radiogroup" :aria-label="labels.theme">
                <button
                  v-for="t in CARD_THEME_LIST"
                  :key="t.id"
                  type="button"
                  role="radio"
                  class="sc-theme-card"
                  :class="{ 'is-active': theme === t.id }"
                  :aria-checked="theme === t.id"
                  @click="selectTheme(t.id)"
                >
                  <span class="sc-theme-swatch" :style="{ background: t.swatchPreview }">
                    <svg class="sc-theme-gol" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M12 2L22 12L12 22L2 12L12 2Z" :stroke="t.accent" stroke-width="1.5" opacity="0.85" />
                      <path d="M12 7L17 12L12 17L7 12L12 7Z" :fill="t.accent" opacity="0.5" />
                    </svg>
                    <span class="sc-theme-dot" :style="{ background: t.inkPrimary }" />
                  </span>
                  <span class="sc-theme-name">{{ isFa ? t.nameFa : t.nameEn }}</span>
                </button>
              </div>
            </div>

            <!-- 3. Pattern Selector -->
            <div class="sc-group sc-group--pattern" :class="{ 'is-mobile-active': mobileTab === 'pattern' }">
              <span class="sc-label">{{ labels.pattern }}</span>
              <div class="sc-pills sc-pills--scroll" role="radiogroup" :aria-label="labels.pattern">
                <button
                  v-for="p in CARD_PATTERN_LIST"
                  :key="p.id"
                  type="button"
                  role="radio"
                  class="sc-pill"
                  :class="{ 'is-active': pattern === p.id }"
                  :aria-checked="pattern === p.id"
                  @click="pattern = p.id"
                >
                  {{ isFa ? p.labelFa : p.labelEn }}
                </button>
              </div>
            </div>

            <!-- 4. Content Toggles -->
            <div class="sc-group sc-group--content" :class="{ 'is-mobile-active': mobileTab === 'content' }">
              <span class="sc-label">{{ labels.content }}</span>
              <div class="sc-pills sc-pills--scroll">
                <button
                  v-if="hasScript"
                  type="button"
                  class="sc-pill sc-pill--toggle"
                  :class="{ 'is-active': showScript }"
                  :aria-pressed="showScript"
                  @click="showScript = !showScript"
                >
                  <svg v-if="showScript" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                  <span>{{ labels.script }}</span>
                </button>
                <button
                  v-if="hasSecondary"
                  type="button"
                  class="sc-pill sc-pill--toggle"
                  :class="{ 'is-active': showSecondaryLang }"
                  :aria-pressed="showSecondaryLang"
                  @click="showSecondaryLang = !showSecondaryLang"
                >
                  <svg v-if="showSecondaryLang" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                  <span>{{ labels.secondary }}</span>
                </button>
                <button
                  v-if="hasMeta"
                  type="button"
                  class="sc-pill sc-pill--toggle"
                  :class="{ 'is-active': showMeta }"
                  :aria-pressed="showMeta"
                  @click="showMeta = !showMeta"
                >
                  <svg v-if="showMeta" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                  <span>{{ labels.meta }}</span>
                </button>
                <button
                  v-if="hasExtraSenses"
                  type="button"
                  class="sc-pill sc-pill--toggle"
                  :class="{ 'is-active': showExtraSenses }"
                  :aria-pressed="showExtraSenses"
                  @click="showExtraSenses = !showExtraSenses"
                >
                  <svg v-if="showExtraSenses" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                  <span>{{ labels.senses }}</span>
                </button>
              </div>

              <!-- Optional signature note -->
              <div class="sc-note">
                <button
                  v-if="!showNoteInput && !customNote"
                  type="button"
                  class="sc-note-trigger"
                  @click="showNoteInput = true"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                  <span>{{ labels.noteToggle }}</span>
                </button>
                <div class="sc-note-field" :class="{ 'is-desktop-collapsed': !showNoteInput && !customNote }">
                  <input
                    v-model="customNote"
                    type="text"
                    dir="auto"
                    maxlength="60"
                    :placeholder="labels.notePlaceholder"
                    :aria-label="labels.noteToggle"
                  />
                  <button
                    v-if="customNote"
                    type="button"
                    class="sc-note-clear"
                    :aria-label="labels.close"
                    @click="customNote = ''"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Sticky Action Dock -->
          <footer class="sc-dock">
            <div class="sc-dock__primary">
              <button
                v-if="nativeShareSupported"
                type="button"
                class="sc-btn sc-btn--primary"
                :disabled="busy !== null"
                @click="onNativeShare"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" y1="2" x2="12" y2="15" />
                </svg>
                <span>{{ busy === 'share' ? labels.preparing : labels.sharePrimary }}</span>
              </button>

              <button
                type="button"
                class="sc-btn"
                :class="nativeShareSupported ? 'sc-btn--secondary' : 'sc-btn--primary'"
                :disabled="busy !== null"
                @click="onDownload"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>{{ busy === 'download' ? labels.preparing : labels.download }}</span>
              </button>

              <button
                v-if="!nativeShareSupported && clipboardImageSupported"
                type="button"
                class="sc-btn sc-btn--secondary"
                :disabled="busy !== null"
                @click="onCopyImage"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="9" y="9" width="13" height="13" rx="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>{{ busy === 'copy' ? labels.preparing : labels.copyImage }}</span>
              </button>
            </div>

            <div class="sc-dock__social" :aria-label="labels.quickShare">
              <a
                class="sc-soc"
                :href="socialUrls.telegram"
                target="_blank"
                rel="noopener noreferrer"
                title="Telegram"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M21.9 4.4c.3-.9-.5-1.7-1.4-1.3L2.7 10.1c-.9.3-.8 1.6.1 1.9l4.5 1.4 1.7 5.3c.3.8 1.3 1 1.9.4l2.7-2.6 4.4 3.2c.8.6 1.9.1 2.1-.8l1.8-14.5zm-4.1 3.7-7.7 7-.3 3.2-1.2-3.8 9.2-6.4z" />
                </svg>
                <span>{{ isFa ? 'تلگرام' : 'Telegram' }}</span>
              </a>
              <a
                class="sc-soc"
                :href="socialUrls.whatsapp"
                target="_blank"
                rel="noopener noreferrer"
                title="WhatsApp"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2zm5.6 14.1c-.2.6-1.3 1.2-1.8 1.3-.5.1-1.1.1-1.8-.1-2-.7-3.4-2.1-4.5-3.7-.7-1-1.2-2.2-1.2-3.2 0-.9.5-1.5.9-1.8.3-.2.6-.3.9-.3h.5c.2 0 .4 0 .6.4l.8 1.9c.1.2.1.4 0 .6l-.4.6-.3.3c-.1.1-.2.3-.1.5.4.8 1.1 1.5 1.9 2.1.3.2.5.1.6-.1l.6-.7c.2-.2.4-.2.7-.1l1.8.9c.2.1.4.2.4.4.1.2.1.7-.1 1.1z" />
                </svg>
                <span>{{ isFa ? 'واتساپ' : 'WhatsApp' }}</span>
              </a>
              <a
                class="sc-soc"
                :href="socialUrls.x"
                target="_blank"
                rel="noopener noreferrer"
                title="X"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.2 2H21l-6.1 7L22 22h-5.6l-4.4-5.7L7 22H4.2l6.5-7.5L2 2h5.7l4 5.2L18.2 2zm-1 18h1.6L6.9 3.9H5.2L17.2 20z" />
                </svg>
                <span dir="ltr">X</span>
              </a>
              <button type="button" class="sc-soc" @click="onCopyCaption">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6M8 13h8M8 17h5" />
                </svg>
                <span>{{ labels.copyCaption }}</span>
              </button>
              <button type="button" class="sc-soc" @click="onCopyLink">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
                <span>{{ labels.copyLink }}</span>
              </button>
            </div>
          </footer>
        </aside>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
@keyframes sc-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes sc-pop {
  from { opacity: 0; transform: translateY(14px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.sc-backdrop {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgb(12 20 18 / 0.64);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  animation: sc-fade 160ms var(--ease-out) both;
}

.sc-dialog {
  display: grid;
  grid-template-columns: minmax(0, 1.18fr) minmax(21rem, 0.92fr);
  width: min(95vw, 66rem);
  height: min(90dvh, 47rem);
  overflow: hidden;
  border-radius: 24px;
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  box-shadow: var(--shadow-float), var(--surface-specular);
  animation: sc-pop 220ms var(--ease-out) both;
}

.sc-handle { display: none; }

/* Preview Stage */
.sc-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 1rem 1.25rem 1.25rem;
  background-color: var(--surface-well);
  background-image: radial-gradient(color-mix(in srgb, var(--color-border-strong) 55%, transparent) 1px, transparent 1px);
  background-size: 18px 18px;
  border-inline-end: 1px solid var(--color-border);
}

.sc-stage__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
  min-height: 1.9rem;
}

.sc-res-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.24rem 0.65rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-bg-elevated);
  color: var(--color-text-muted);
  font-family: var(--font-en);
  font-size: 0.74rem;
  font-weight: 600;
}

.sc-guide-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 1.9rem;
  padding: 0.2rem 0.65rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-bg-elevated);
  color: var(--color-text-muted);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease, background-color 150ms ease;
}
.sc-guide-btn.is-active {
  border-color: var(--color-gold);
  background: var(--color-gold-soft);
  color: var(--color-gold-deep);
}

.sc-canvas-wrap {
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  padding: 0.25rem;
}

.sc-frame {
  position: relative;
  height: 100%;
  max-height: 100%;
  max-width: 100%;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 18px 46px rgb(12 24 20 / 0.28), 0 2px 8px rgb(12 24 20 / 0.14);
  transition: aspect-ratio 240ms var(--ease-out);
}
.sc-frame--square,
.sc-frame--post {
  height: auto;
  width: min(100%, 30rem);
  max-height: 100%;
}

.sc-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.sc-canvas-shimmer {
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 20%, rgb(255 255 255 / 0.12) 50%, transparent 80%);
  animation: sc-fade 400ms ease infinite alternate;
  pointer-events: none;
}

.sc-safe-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.sc-safe-band {
  display: grid;
  place-items: center;
  font-size: 0.68rem;
  font-weight: 700;
  color: #fff;
  background: rgb(22 35 31 / 0.45);
  backdrop-filter: blur(2px);
}
.sc-safe-band--top {
  height: 12%;
  border-bottom: 1.5px dashed rgb(255 255 255 / 0.72);
}
.sc-safe-band--bottom {
  height: 13.5%;
  border-top: 1.5px dashed rgb(255 255 255 / 0.72);
}

/* Controls Panel */
.sc-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--color-bg-elevated);
}

.sc-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid var(--color-border);
}
.sc-panel__title {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}
.sc-panel__title h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
}
.sc-word-chip {
  padding: 0.14rem 0.55rem;
  border-radius: var(--radius-pill);
  background: var(--color-brand-soft);
  color: var(--color-brand-deep);
  font-family: var(--font-en);
  font-size: 0.78rem;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sc-close {
  flex: none;
  width: 2.15rem;
  height: 2.15rem;
  display: inline-grid;
  place-items: center;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-muted);
  cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease, background-color 150ms ease;
}
@media (hover: hover) {
  .sc-close:hover {
    border-color: var(--color-brand);
    color: var(--color-brand-deep);
    background: var(--color-brand-soft);
  }
}

.sc-panel__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.85rem 1.2rem;
  display: grid;
  align-content: start;
  gap: 0.92rem;
}

.sc-group {
  display: grid;
  gap: 0.5rem;
}
.sc-label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--color-text-muted);
}

/* Format Cards */
.sc-formats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}
.sc-format-card {
  display: grid;
  justify-items: center;
  gap: 0.25rem;
  padding: 0.65rem 0.45rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-text);
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, transform 120ms var(--ease-out);
}
.sc-format-card:active { transform: scale(0.97); }
.sc-format-card strong { font-size: 0.8rem; font-weight: 700; line-height: 1.25; }
.sc-format-card small { font-family: var(--font-en); font-size: 0.68rem; color: var(--color-text-muted); }
.sc-format-card.is-active {
  border-color: var(--color-brand);
  background: var(--color-brand-soft);
  color: var(--color-brand-deep);
  box-shadow: inset 0 0 0 1px var(--color-brand);
}
.sc-format-icon {
  display: block;
  border: 1.8px solid currentColor;
  border-radius: 3px;
  opacity: 0.82;
}
.sc-format-icon--story { width: 13px; height: 22px; }
.sc-format-icon--post { width: 16px; height: 20px; }
.sc-format-icon--square { width: 18px; height: 18px; }

/* Theme Swatches */
.sc-themes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}
.sc-theme-card {
  display: grid;
  gap: 0.34rem;
  padding: 0.34rem;
  border-radius: 12px;
  border: 1.5px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-text);
  cursor: pointer;
  transition: border-color 150ms ease, transform 120ms var(--ease-out), box-shadow 150ms ease;
}
.sc-theme-card:active { transform: scale(0.97); }
.sc-theme-card.is-active {
  border-color: var(--color-brand);
  box-shadow: 0 0 0 1px var(--color-brand), var(--shadow-xs);
}
.sc-theme-swatch {
  position: relative;
  height: 2.5rem;
  border-radius: 8px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid rgb(0 0 0 / 0.08);
}
.sc-theme-dot {
  position: absolute;
  inset-block-end: 6px;
  inset-inline-end: 6px;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  opacity: 0.9;
}
.sc-theme-name {
  font-size: 0.72rem;
  font-weight: 700;
  text-align: center;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Pills */
.sc-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.sc-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 2rem;
  padding: 0.25rem 0.72rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-text-muted);
  font-size: 0.77rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
}
.sc-pill.is-active {
  border-color: var(--color-brand);
  background: var(--color-brand-soft);
  color: var(--color-brand-deep);
}

/* Optional Note */
.sc-note { margin-top: 0.25rem; }
.sc-note-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem 0.1rem;
  border: none;
  background: transparent;
  color: var(--color-brand);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}
.sc-note-field {
  position: relative;
  display: flex;
  align-items: center;
}
.sc-note-field input {
  width: 100%;
  min-height: 2.35rem;
  padding: 0.4rem 0.75rem;
  padding-inline-end: 2.2rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg);
  font-size: 0.82rem;
}
.sc-note-clear {
  position: absolute;
  inset-inline-end: 0.35rem;
  width: 1.75rem;
  height: 1.75rem;
  display: inline-grid;
  place-items: center;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

/* Sticky Action Dock */
.sc-dock {
  display: grid;
  gap: 0.6rem;
  padding: 0.85rem 1.25rem 1rem;
  border-top: 1px solid var(--color-border);
  background: var(--color-bg-elevated);
}
.sc-dock__primary {
  display: flex;
  gap: 0.5rem;
}
.sc-btn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 2.75rem;
  padding-inline: 0.9rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 120ms var(--ease-out), background-color 150ms ease, border-color 150ms ease;
}
.sc-btn:active { transform: scale(0.98); }
.sc-btn:disabled { opacity: 0.65; cursor: progress; }
.sc-btn--primary {
  background: var(--color-brand);
  border-color: var(--color-brand);
  color: var(--color-on-brand);
}
@media (hover: hover) {
  .sc-btn--primary:hover:not(:disabled) {
    background: var(--color-brand-deep);
    border-color: var(--color-brand-deep);
  }
}
.sc-btn--secondary {
  flex: 0.82;
  background: var(--color-surface);
  border-color: var(--color-border-strong);
  color: var(--color-text);
}
@media (hover: hover) {
  .sc-btn--secondary:hover:not(:disabled) {
    border-color: var(--color-brand);
    background: var(--color-brand-soft);
    color: var(--color-brand-deep);
  }
}

.sc-dock__social {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.35rem;
}
.sc-soc {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  min-height: 2.15rem;
  padding: 0.2rem 0.3rem;
  border-radius: var(--radius-xs);
  border: 1px solid var(--color-border);
  background: var(--color-bg);
  color: var(--color-text-muted);
  font-size: 0.72rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 150ms ease, color 150ms ease, background-color 150ms ease;
}
@media (hover: hover) {
  .sc-soc:hover {
    border-color: var(--color-brand);
    color: var(--color-brand-deep);
    background: var(--color-brand-soft);
  }
}

/* Desktop-hidden mobile helpers */
.sc-head-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex: none;
}
.sc-head-meta,
.sc-mobile-tabs,
.sc-note-field.is-desktop-collapsed {
  display: none;
}

/* Focus & reduced-motion polish */
.sc-close:focus-visible,
.sc-guide-btn:focus-visible,
.sc-head-guide:focus-visible,
.sc-mtab:focus-visible,
.sc-format-card:focus-visible,
.sc-theme-card:focus-visible,
.sc-pill:focus-visible,
.sc-note-trigger:focus-visible,
.sc-note-field input:focus-visible,
.sc-note-clear:focus-visible,
.sc-btn:focus-visible,
.sc-soc:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .sc-backdrop,
  .sc-dialog,
  .sc-canvas-shimmer {
    animation: none !important;
  }
  .sc-frame,
  .sc-format-card,
  .sc-theme-card,
  .sc-pill,
  .sc-btn,
  .sc-soc,
  .sc-mtab,
  .sc-close,
  .sc-guide-btn {
    transition: none !important;
  }
}

/* Mobile Bottom Sheet — Ultra-compact zero-scroll studio */
@media (max-width: 859px) {
  .sc-backdrop {
    padding: 0;
    align-items: end;
    z-index: 200;
  }
  .sc-dialog {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 94dvh;
    max-height: 94dvh;
    border-radius: 22px 22px 0 0;
    border-inline: none;
    border-bottom: none;
    overflow: hidden;
  }
  .sc-handle {
    order: 0;
    flex: none;
    display: block;
    width: 2.35rem;
    height: 4px;
    border-radius: 999px;
    background: var(--color-border-strong);
    margin: 0.45rem auto 0.22rem;
  }
  .sc-panel {
    display: contents;
  }
  .sc-panel__head {
    order: 1;
    flex: none;
    min-height: 2.75rem;
    padding: 0.28rem 0.78rem 0.46rem;
    gap: 0.5rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-bg-elevated);
  }
  .sc-panel__title {
    gap: 0.42rem;
  }
  .sc-panel__title h2 {
    font-size: 0.88rem;
    letter-spacing: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sc-word-chip {
    max-width: 5.8rem;
    padding: 0.1rem 0.46rem;
    font-size: 0.72rem;
    flex: none;
  }
  .sc-head-actions {
    gap: 0.35rem;
  }
  .sc-head-meta {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
  }
  .sc-head-ratio {
    display: inline-flex;
    align-items: center;
    height: 1.85rem;
    padding: 0 0.5rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-text-muted);
    font-family: var(--font-en);
    font-size: 0.69rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .sc-head-guide {
    width: 1.95rem;
    height: 1.95rem;
    display: inline-grid;
    place-items: center;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-text-muted);
    cursor: pointer;
    padding: 0;
  }
  .sc-head-guide.is-active {
    border-color: var(--color-gold);
    background: var(--color-gold-soft);
    color: var(--color-gold-deep);
  }
  .sc-close {
    width: 1.95rem;
    height: 1.95rem;
    border-radius: var(--radius-pill);
  }
  .sc-stage {
    order: 2;
    flex: 1 1 auto;
    min-height: 0;
    padding: 0.58rem 0.85rem 0.62rem;
    border-inline-end: none;
    border-bottom: 1px solid var(--color-border);
  }
  .sc-stage__bar {
    display: none;
  }
  .sc-canvas-wrap {
    padding: 0.1rem;
  }
  .sc-frame--square,
  .sc-frame--post {
    height: 100%;
    width: auto;
  }
  .sc-mobile-tabs {
    order: 3;
    flex: none;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.22rem;
    margin: 0.45rem 0.75rem 0;
    padding: 0.22rem;
    border-radius: 12px;
    border: 1px solid var(--color-border);
    background: var(--surface-well);
  }
  .sc-mtab {
    min-height: 2rem;
    padding: 0 0.22rem;
    border: none;
    border-radius: 9px;
    background: transparent;
    color: var(--color-text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.26rem;
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
  }
  .sc-mtab.is-active {
    background: var(--color-bg-elevated);
    color: var(--color-brand-deep);
    box-shadow: var(--shadow-xs), inset 0 0 0 1px color-mix(in srgb, var(--color-brand) 30%, transparent);
  }
  .sc-panel__body {
    order: 4;
    flex: none;
    height: 5.45rem;
    overflow: hidden;
    padding: 0.45rem 0.75rem 0.35rem;
    display: flex;
    align-items: center;
    background: var(--color-bg-elevated);
  }
  .sc-group {
    display: none;
    width: 100%;
    gap: 0.36rem;
  }
  .sc-group.is-mobile-active {
    display: grid;
    align-content: center;
  }
  .sc-group .sc-label {
    display: none;
  }
  .sc-themes {
    display: flex;
    gap: 0.42rem;
    overflow-x: auto;
    overflow-y: hidden;
    scroll-snap-type: x proximity;
    padding: 2px;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }
  .sc-themes::-webkit-scrollbar {
    display: none;
  }
  .sc-theme-card {
    flex: 0 0 4.75rem;
    scroll-snap-align: start;
    padding: 0.25rem;
    gap: 0.22rem;
    border-radius: 11px;
  }
  .sc-theme-swatch {
    height: 2.3rem;
    border-radius: 7px;
  }
  .sc-theme-name {
    font-size: 0.64rem;
    letter-spacing: 0;
    padding-inline: 0.08rem;
  }
  .sc-formats {
    gap: 0.42rem;
  }
  .sc-format-card {
    gap: 0.14rem;
    padding: 0.4rem 0.28rem;
    min-height: 4.1rem;
  }
  .sc-format-card strong {
    font-size: 0.74rem;
    letter-spacing: 0;
    white-space: nowrap;
  }
  .sc-format-card small {
    font-size: 0.65rem;
  }
  .sc-format-icon--story { width: 11px; height: 18px; }
  .sc-format-icon--post { width: 14px; height: 17px; }
  .sc-format-icon--square { width: 16px; height: 16px; }
  .sc-pills--scroll {
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    gap: 0.36rem;
    padding: 2px;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }
  .sc-pills--scroll::-webkit-scrollbar {
    display: none;
  }
  .sc-pills--scroll .sc-pill {
    flex: 0 0 auto;
    white-space: nowrap;
    letter-spacing: 0;
  }
  .sc-group--pattern .sc-pills--scroll {
    justify-content: safe center;
  }
  .sc-group--pattern .sc-pill {
    min-height: 2.25rem;
    padding: 0.2rem 0.82rem;
    font-size: 0.76rem;
  }
  .sc-group--content {
    gap: 0.34rem;
  }
  .sc-group--content .sc-pill {
    min-height: 1.92rem;
    padding: 0.16rem 0.64rem;
    font-size: 0.72rem;
  }
  .sc-note {
    margin-top: 0;
  }
  .sc-note-trigger {
    display: none;
  }
  .sc-note-field.is-desktop-collapsed {
    display: flex;
  }
  .sc-note-field input {
    height: 2.15rem;
    min-height: 2.15rem;
    padding: 0.24rem 0.68rem;
    padding-inline-end: 2rem;
    font-size: 0.78rem;
    letter-spacing: 0;
    border-color: var(--color-border);
  }
  .sc-dock {
    order: 5;
    flex: none;
    gap: 0.42rem;
    padding: 0.48rem 0.75rem max(0.62rem, env(safe-area-inset-bottom));
    border-top: 1px solid var(--color-border);
    background: var(--color-bg-elevated);
  }
  .sc-btn {
    min-height: 2.55rem;
    padding-inline: 0.72rem;
    font-size: 0.82rem;
    letter-spacing: 0;
  }
  .sc-dock__social {
    gap: 0.3rem;
  }
  .sc-soc {
    min-height: 2rem;
    border-radius: var(--radius-sm);
  }
  .sc-soc span {
    display: none;
  }
}
</style>
