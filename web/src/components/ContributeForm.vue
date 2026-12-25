<script setup lang="ts">
import type MiniSearch from 'minisearch';
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import {
  loadSearchIndex,
  showToast,
  TURKMEN_SPECIAL_KEYS,
  type SearchHit,
} from '../lib/clientStore';
import {
  buildGitHubFallbackUrl,
  classifyPrefillQuery,
  fetchContributeChallenge,
  mapApiError,
  NEW_WORD_POS_OPTIONS,
  postContribution,
  REPORT_REASONS,
  validateNewWordDraft,
  validateReportDraft,
  type ContributeMode,
  type ContributeResult,
  type ContributeTargetWord,
  type NewWordDraft,
  type ReportDraft,
  type ReportReason,
} from '../lib/contribute';
import { detectQueryLang, foldTurkmen } from '../lib/normalize';
import { latinToPersoArabic, persoArabicToLatin } from '../lib/turkmenScript';

const props = withDefaults(
  defineProps<{
    locale: 'fa' | 'en';
    initialMode?: ContributeMode;
    initialWord?: ContributeTargetWord | null;
    initialQuery?: string;
    compact?: boolean;
    syncUrl?: boolean;
  }>(),
  {
    initialMode: 'new_word',
    initialWord: null,
    initialQuery: '',
    compact: false,
    syncUrl: false,
  },
);

const emit = defineEmits<{
  (e: 'submitted', result: ContributeResult): void;
  (e: 'close'): void;
}>();

const isFa = computed(() => props.locale === 'fa');
const prefix = computed(() => (props.locale === 'en' ? '/en' : ''));
const ARABIC_RE = /[\u0600-\u06FF]/;

const mode = ref<ContributeMode>(props.initialWord ? 'report' : props.initialMode);
const selectedWord = ref<ContributeTargetWord | null>(props.initialWord ?? null);
const showMoreOptions = ref(false);
const honeypot = ref('');

const challengeToken = ref('');
const challengeIssuedAt = ref(0);
const challengeMinDelay = ref(2500);
const submitting = ref(false);
const errorMsg = ref('');
const errorCode = ref('');
const duplicateIssueUrl = ref('');
const submittedResult = ref<ContributeResult | null>(null);

const report = reactive<ReportDraft>({
  wordId: '',
  tk: '',
  ar: '',
  currentFa: '',
  currentEn: '',
  reason: 'fa_meaning',
  suggestedTk: '',
  suggestedAr: '',
  suggestedFa: '',
  suggestedEn: '',
  note: '',
  source: '',
  contributor: '',
});

const newWord = reactive<NewWordDraft>({
  tk: '',
  ar: '',
  fa: '',
  en: '',
  pos: '',
  example: '',
  dialect: '',
  note: '',
  source: '',
  contributor: '',
});

// Live search picker (report mode) & duplicate detector (new_word mode)
let mini: MiniSearch<SearchHit> | null = null;
const pickerQuery = ref('');
const pickerLoading = ref(false);
const pickerHits = ref<SearchHit[]>([]);
const dupMatches = ref<SearchHit[]>([]);
const newTkInputRef = ref<HTMLInputElement | null>(null);
const pickerInputRef = ref<HTMLInputElement | null>(null);
let pickerTimer: ReturnType<typeof setTimeout> | undefined;
let dupTimer: ReturnType<typeof setTimeout> | undefined;

const newWordIsPersoArabic = computed(() => ARABIC_RE.test(newWord.tk.trim()));
const computedNewLatin = computed(() => {
  const raw = newWord.tk.trim();
  if (!raw) return '';
  return newWordIsPersoArabic.value ? persoArabicToLatin(raw) : raw;
});
const computedNewArabic = computed(() => {
  const raw = newWord.tk.trim();
  if (!raw) return '';
  return newWordIsPersoArabic.value ? raw : latinToPersoArabic(raw);
});

const fallbackGithubUrl = computed(() => {
  if (mode.value === 'report') return buildGitHubFallbackUrl('report', report);
  return buildGitHubFallbackUrl('new_word', {
    ...newWord,
    tk: computedNewLatin.value || newWord.tk,
    ar: newWord.ar.trim() || computedNewArabic.value,
  });
});

const showFallbackBtn = computed(() =>
  ['service_unconfigured', 'github_error', 'rate_limited', 'global_limit', 'network_error'].includes(errorCode.value),
);

function applyTargetWord(word: ContributeTargetWord | null) {
  selectedWord.value = word;
  report.wordId = word?.id ?? '';
  report.tk = word?.tk ?? '';
  report.ar = word?.ar || (word?.tk ? latinToPersoArabic(word.tk) : '');
  report.currentFa = word?.fa ?? '';
  report.currentEn = word?.en ?? '';
  report.suggestedTk = '';
  report.suggestedAr = '';
  report.suggestedFa = '';
  report.suggestedEn = '';
  report.note = '';
  errorMsg.value = '';
  errorCode.value = '';
}

function applyInitialQuery(q: string) {
  const trimmed = q.trim();
  if (!trimmed) return;
  const parts = classifyPrefillQuery(trimmed);
  if (parts.tk) newWord.tk = parts.tk;
  if (parts.fa) newWord.fa = parts.fa;
  if (parts.en) newWord.en = parts.en;
}

async function ensureSearchIndex(): Promise<MiniSearch<SearchHit> | null> {
  if (mini) return mini;
  pickerLoading.value = true;
  try {
    mini = await loadSearchIndex();
    return mini;
  } catch {
    return null;
  } finally {
    pickerLoading.value = false;
  }
}

async function refreshChallenge() {
  try {
    const res = await fetchContributeChallenge();
    if (res.ok && res.token) {
      challengeToken.value = res.token;
      challengeIssuedAt.value = Date.now();
      challengeMinDelay.value = res.minDelayMs ?? 2500;
    }
  } catch {
    // Will retry transparently on submit
  }
}

async function searchForPicker(q: string) {
  const trimmed = q.trim();
  if (!trimmed) {
    pickerHits.value = [];
    return;
  }
  const idx = await ensureSearchIndex();
  if (!idx) return;
  const lang = detectQueryLang(trimmed);
  const folded = foldTurkmen(trimmed);
  const fields =
    lang === 'fa' ? (['fa', 'tkArab', 'tk', 'tkFold'] as const) : (['tk', 'tkFold', 'tkArab', 'en', 'fa'] as const);
  const res = idx.search(folded || trimmed, {
    fields: [...fields],
    prefix: true,
    fuzzy: 0.2,
    boost: { tk: 5, tkFold: 4, tkArab: 4, fa: 3, en: 2 },
  });
  pickerHits.value = res.slice(0, 8).map((r) => ({
    id: String(r.id),
    tk: String(r.tk ?? ''),
    en: String(r.en ?? ''),
    fa: String(r.fa ?? ''),
    letter: String(r.letter ?? ''),
    rv: Number(r.rv ?? 0),
  }));
}

async function checkDuplicates(rawTk: string) {
  const candidate = (ARABIC_RE.test(rawTk) ? persoArabicToLatin(rawTk) : rawTk).trim();
  if (candidate.length < 2) {
    dupMatches.value = [];
    return;
  }
  const idx = await ensureSearchIndex();
  if (!idx) return;
  const folded = foldTurkmen(candidate);
  const res = idx.search(folded || candidate, {
    fields: ['tk', 'tkFold', 'tkArab'],
    prefix: true,
    fuzzy: 0.15,
    boost: { tk: 6, tkFold: 4 },
  });
  const normCandidate = folded.toLowerCase();
  dupMatches.value = res
    .filter((r) => {
      const tkFold = foldTurkmen(String(r.tk ?? '')).toLowerCase();
      return tkFold === normCandidate || tkFold.startsWith(normCandidate) || normCandidate.startsWith(tkFold);
    })
    .slice(0, 3)
    .map((r) => ({
      id: String(r.id),
      tk: String(r.tk ?? ''),
      en: String(r.en ?? ''),
      fa: String(r.fa ?? ''),
      letter: String(r.letter ?? ''),
      rv: Number(r.rv ?? 0),
    }));
}

function pickExistingWord(hit: SearchHit) {
  applyTargetWord({
    id: hit.id,
    tk: hit.tk,
    ar: latinToPersoArabic(hit.tk),
    fa: hit.fa,
    en: hit.en,
    reviewed: hit.rv === 1,
  });
  pickerQuery.value = '';
  pickerHits.value = [];
}

function switchToReportFromDup(hit: SearchHit) {
  mode.value = 'report';
  pickExistingWord(hit);
}

function insertSpecialKey(ch: string, target: 'new_tk' | 'picker') {
  const el = target === 'new_tk' ? newTkInputRef.value : pickerInputRef.value;
  if (target === 'new_tk') {
    if (!el) {
      newWord.tk += ch;
      return;
    }
    const start = el.selectionStart ?? newWord.tk.length;
    const end = el.selectionEnd ?? newWord.tk.length;
    newWord.tk = newWord.tk.slice(0, start) + ch + newWord.tk.slice(end);
    nextTick(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  } else {
    if (!el) {
      pickerQuery.value += ch;
      return;
    }
    const start = el.selectionStart ?? pickerQuery.value.length;
    const end = el.selectionEnd ?? pickerQuery.value.length;
    pickerQuery.value = pickerQuery.value.slice(0, start) + ch + pickerQuery.value.slice(end);
    nextTick(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  }
}

function setMode(next: ContributeMode) {
  mode.value = next;
  errorMsg.value = '';
  errorCode.value = '';
  duplicateIssueUrl.value = '';
}

function resetAfterSuccess() {
  submittedResult.value = null;
  errorMsg.value = '';
  errorCode.value = '';
  duplicateIssueUrl.value = '';
  if (mode.value === 'report') {
    report.suggestedTk = '';
    report.suggestedAr = '';
    report.suggestedFa = '';
    report.suggestedEn = '';
    report.note = '';
    report.source = '';
  } else {
    newWord.tk = '';
    newWord.ar = '';
    newWord.fa = '';
    newWord.en = '';
    newWord.pos = '';
    newWord.example = '';
    newWord.dialect = '';
    newWord.note = '';
    newWord.source = '';
    dupMatches.value = [];
  }
  void refreshChallenge();
}

async function onSubmit() {
  if (submitting.value) return;
  errorMsg.value = '';
  errorCode.value = '';
  duplicateIssueUrl.value = '';

  const validationErr =
    mode.value === 'report'
      ? validateReportDraft(report, props.locale)
      : validateNewWordDraft(
          {
            ...newWord,
            tk: computedNewLatin.value || newWord.tk,
            ar: newWord.ar.trim() || computedNewArabic.value,
          },
          props.locale,
        );
  if (validationErr) {
    errorMsg.value = validationErr;
    return;
  }

  submitting.value = true;
  try {
    if (!challengeToken.value) {
      await refreshChallenge();
    }
    // Wait gently if human completed form faster than server minDelayMs
    const elapsed = Date.now() - challengeIssuedAt.value;
    if (challengeToken.value && elapsed < challengeMinDelay.value + 120) {
      const waitMs = Math.min(3000, challengeMinDelay.value + 150 - elapsed);
      if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
    }

    const body: Record<string, unknown> =
      mode.value === 'report'
        ? {
            type: 'report',
            locale: props.locale,
            challengeToken: challengeToken.value,
            website: honeypot.value,
            wordId: report.wordId,
            tk: report.tk,
            ar: report.ar,
            currentFa: report.currentFa,
            currentEn: report.currentEn,
            reason: report.reason,
            suggestedTk: report.suggestedTk,
            suggestedAr: report.suggestedAr,
            suggestedFa: report.suggestedFa,
            suggestedEn: report.suggestedEn,
            note: report.note,
            source: report.source,
            contributor: report.contributor,
          }
        : {
            type: 'new_word',
            locale: props.locale,
            challengeToken: challengeToken.value,
            website: honeypot.value,
            tk: computedNewLatin.value || newWord.tk.trim(),
            ar: newWord.ar.trim() || computedNewArabic.value,
            fa: newWord.fa.trim(),
            en: newWord.en.trim(),
            pos: newWord.pos,
            example: newWord.example.trim(),
            dialect: newWord.dialect.trim(),
            note: newWord.note.trim(),
            source: newWord.source.trim(),
            contributor: newWord.contributor.trim(),
          };

    const res = await postContribution(body);
    if (res.ok) {
      submittedResult.value = res;
      challengeToken.value = '';
      showToast(isFa.value ? 'پیشنهاد شما با موفقیت ثبت شد' : 'Submission recorded on GitHub');
      emit('submitted', res);
      return;
    }

    errorCode.value = res.code || 'unknown';
    errorMsg.value = mapApiError(res.code, props.locale);
    if (res.code === 'duplicate_submission' && res.issueUrl) {
      duplicateIssueUrl.value = res.issueUrl;
    }
    if (['token_expired', 'token_reused', 'invalid_token', 'token_mismatch'].includes(res.code || '')) {
      challengeToken.value = '';
      void refreshChallenge();
    }
  } catch {
    errorCode.value = 'network_error';
    errorMsg.value = mapApiError('github_error', props.locale);
  } finally {
    submitting.value = false;
  }
}

watch(pickerQuery, (q) => {
  clearTimeout(pickerTimer);
  pickerTimer = setTimeout(() => void searchForPicker(q), 140);
});

watch(
  () => newWord.tk,
  (val) => {
    clearTimeout(dupTimer);
    dupTimer = setTimeout(() => void checkDuplicates(val), 200);
  },
);

watch(
  () => props.initialWord,
  (w) => {
    if (w) {
      mode.value = 'report';
      applyTargetWord(w);
      submittedResult.value = null;
    }
  },
);

watch(
  () => props.initialMode,
  (m) => {
    if (!props.initialWord) mode.value = m;
  },
);

watch(
  () => props.initialQuery,
  (q) => {
    if (q) {
      applyInitialQuery(q);
      submittedResult.value = null;
    }
  },
);

onMounted(async () => {
  if (props.initialWord) {
    applyTargetWord(props.initialWord);
  } else if (props.initialQuery) {
    applyInitialQuery(props.initialQuery);
  }

  if (props.syncUrl) {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    const urlId = params.get('id');
    const urlTk = params.get('tk');
    const urlQ = params.get('q');
    if (urlMode === 'report' || urlId) {
      mode.value = 'report';
      if (urlId || urlTk) {
        const idx = await ensureSearchIndex();
        const found = idx && (urlTk || urlId)
          ? idx.search(urlTk || urlId || '', { fields: ['tk', 'tkFold'], prefix: false }).find((r) => r.id === urlId || r.tk === urlTk)
          : null;
        if (found) {
          pickExistingWord({
            id: String(found.id),
            tk: String(found.tk ?? ''),
            fa: String(found.fa ?? ''),
            en: String(found.en ?? ''),
            letter: String(found.letter ?? ''),
            rv: Number(found.rv ?? 0),
          });
        } else if (urlTk) {
          applyTargetWord({ id: urlId || '', tk: urlTk });
        }
      }
    } else if (urlMode === 'new' || urlQ) {
      mode.value = 'new_word';
      if (urlQ) applyInitialQuery(urlQ);
    }
  }

  void refreshChallenge();
});
</script>

<template>
  <div class="contrib-card" :class="{ 'contrib-card--compact': compact }">
    <!-- Success Confirmation State -->
    <div v-if="submittedResult" class="contrib-success" role="status" aria-live="polite">
      <div class="contrib-success__icon" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </div>
      <h3 class="contrib-success__title">
        {{ isFa ? 'پیشنهاد شما با موفقیت ثبت شد!' : 'Thank you! Your contribution is live for review.' }}
      </h3>
      <p class="contrib-success__desc">
        {{
          isFa
            ? 'گزارش شما به‌صورت خودکار در صف بازبینی گیت‌هاب توپراق ثبت شد و پس از بررسی در فرهنگ اعمال می‌شود.'
            : 'Your submission was automatically filed on Topragh’s GitHub repository for editorial review.'
        }}
      </p>
      <div v-if="submittedResult.issueNumber" class="contrib-success__badge">
        <span>{{ isFa ? 'شماره پیگیری:' : 'Tracking issue:' }}</span>
        <strong dir="ltr">#{{ submittedResult.issueNumber }}</strong>
      </div>
      <div class="contrib-success__actions">
        <a
          v-if="submittedResult.issueUrl"
          class="contrib-btn contrib-btn--primary"
          :href="submittedResult.issueUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>{{ isFa ? 'مشاهده در گیت‌هاب' : 'View on GitHub' }}</span>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" />
          </svg>
        </a>
        <button type="button" class="contrib-btn contrib-btn--ghost" @click="resetAfterSuccess">
          {{ isFa ? 'ثبت مورد بعدی' : 'Submit another' }}
        </button>
        <button v-if="compact" type="button" class="contrib-btn contrib-btn--ghost" @click="emit('close')">
          {{ isFa ? 'بستن' : 'Close' }}
        </button>
      </div>
    </div>

    <!-- Active Form State -->
    <form v-else class="contrib-form" novalidate @submit.prevent="onSubmit">
      <!-- Mode Tabs -->
      <div class="contrib-tabs" role="tablist" :aria-label="isFa ? 'نوع مشارکت' : 'Contribution type'">
        <button
          type="button"
          role="tab"
          class="contrib-tab"
          :class="{ 'is-active': mode === 'new_word' }"
          :aria-selected="mode === 'new_word'"
          @click="setMode('new_word')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>{{ isFa ? 'پیشنهاد واژه جدید' : 'Suggest new word' }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="contrib-tab"
          :class="{ 'is-active': mode === 'report' }"
          :aria-selected="mode === 'report'"
          @click="setMode('report')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
          <span>{{ isFa ? 'گزارش / اصلاح واژه' : 'Report / Edit word' }}</span>
        </button>
      </div>

      <!-- Invisible honeypot trap -->
      <div class="contrib-hp" aria-hidden="true">
        <label>
          Website
          <input v-model="honeypot" type="text" name="website" tabindex="-1" autocomplete="off" />
        </label>
      </div>

      <!-- ==================== REPORT EXISTING WORD ==================== -->
      <template v-if="mode === 'report'">
        <!-- Selected word summary OR live picker -->
        <div v-if="selectedWord" class="target-preview">
          <div class="target-preview__head">
            <div class="target-preview__terms">
              <strong class="target-preview__tk" dir="ltr" lang="tk">{{ selectedWord.tk }}</strong>
              <span v-if="report.ar" class="target-preview__ar" dir="rtl" lang="fa-Arab">{{ report.ar }}</span>
            </div>
            <button
              type="button"
              class="target-preview__change"
              @click="applyTargetWord(null)"
            >
              {{ isFa ? 'تغییر واژه' : 'Change word' }}
            </button>
          </div>
          <div class="target-preview__glosses">
            <div v-if="selectedWord.fa" class="target-preview__line">
              <span class="target-preview__tag">{{ isFa ? 'فارسی فعلی:' : 'Current Persian:' }}</span>
              <span dir="rtl" lang="fa">{{ selectedWord.fa }}</span>
            </div>
            <div v-if="selectedWord.en" class="target-preview__line">
              <span class="target-preview__tag">{{ isFa ? 'انگلیسی فعلی:' : 'Current English:' }}</span>
              <span dir="ltr" lang="en">{{ selectedWord.en }}</span>
            </div>
          </div>
        </div>

        <div v-else class="field-group">
          <label class="field-label" for="contrib-word-picker">
            {{ isFa ? 'کدام واژه را گزارش می‌کنید؟' : 'Which existing word are you reporting?' }}
            <span class="field-req">*</span>
          </label>
          <input
            id="contrib-word-picker"
            ref="pickerInputRef"
            v-model="pickerQuery"
            type="search"
            class="field-input"
            :placeholder="isFa ? 'واژه ترکمنی، فارسی یا انگلیسی را جستجو کنید…' : 'Search Turkmen, Persian, or English…'"
            autocomplete="off"
          />
          <div class="tk-mini-keys" dir="ltr" role="group" :aria-label="isFa ? 'حروف خاص ترکمنی' : 'Turkmen letters'">
            <button
              v-for="ch in TURKMEN_SPECIAL_KEYS"
              :key="ch"
              type="button"
              class="tk-mini-key"
              @click="insertSpecialKey(ch, 'picker')"
            >
              {{ ch }}
            </button>
          </div>
          <p v-if="pickerLoading" class="field-hint">
            {{ isFa ? 'در حال بارگذاری فهرست واژگان…' : 'Loading dictionary index…' }}
          </p>
          <ul v-if="pickerHits.length" class="picker-results" role="listbox">
            <li v-for="hit in pickerHits" :key="hit.id">
              <button type="button" class="picker-item" @click="pickExistingWord(hit)">
                <span class="picker-item__head">
                  <strong dir="ltr" lang="tk">{{ hit.tk }}</strong>
                  <span class="picker-item__ar" dir="rtl" lang="fa-Arab">{{ latinToPersoArabic(hit.tk) }}</span>
                </span>
                <span class="picker-item__sub">
                  <span v-if="hit.fa" dir="rtl" lang="fa">{{ hit.fa }}</span>
                  <span v-if="hit.fa && hit.en" aria-hidden="true"> · </span>
                  <span v-if="hit.en" dir="ltr" lang="en">{{ hit.en }}</span>
                </span>
              </button>
            </li>
          </ul>
        </div>

        <!-- Reason Pills -->
        <div class="field-group">
          <span class="field-label">{{ isFa ? 'نوع خطا یا پیشنهاد' : 'What needs improvement?' }}</span>
          <div class="reason-pills" role="radiogroup">
            <button
              v-for="r in REPORT_REASONS"
              :key="r.id"
              type="button"
              role="radio"
              class="reason-pill"
              :class="{ 'is-active': report.reason === r.id }"
              :aria-checked="report.reason === r.id"
              @click="report.reason = r.id as ReportReason"
            >
              {{ isFa ? r.fa : r.en }}
            </button>
          </div>
        </div>

        <!-- Contextual suggested inputs -->
        <div class="field-grid">
          <div v-if="report.reason === 'tk_spelling'" class="field-group field-group--full">
            <label class="field-label" for="rep-tk">{{ isFa ? 'املای صحیح ترکمنی (لاتین)' : 'Correct Turkmen spelling (Latin)' }}</label>
            <input id="rep-tk" v-model="report.suggestedTk" type="text" dir="ltr" lang="tk" class="field-input" :placeholder="selectedWord?.tk || 'deňiz'" maxlength="120" />
          </div>
          <div v-if="report.reason === 'ar_script'" class="field-group field-group--full">
            <label class="field-label" for="rep-ar">{{ isFa ? 'نگارش صحیح فارسی-عربی ترکمنی' : 'Correct Perso-Arabic spelling' }}</label>
            <input id="rep-ar" v-model="report.suggestedAr" type="text" dir="rtl" lang="fa-Arab" class="field-input" :placeholder="report.ar || 'دِنگ‌یز'" maxlength="140" />
          </div>
          <div class="field-group">
            <label class="field-label" for="rep-fa">{{ isFa ? 'معنی فارسی پیشنهادی' : 'Suggested Persian gloss' }}</label>
            <input id="rep-fa" v-model="report.suggestedFa" type="text" dir="rtl" lang="fa" class="field-input" :placeholder="isFa ? 'مثلاً: دریا، اقیانوس' : 'e.g. دریا، اقیانوس'" maxlength="300" />
          </div>
          <div class="field-group">
            <label class="field-label" for="rep-en">{{ isFa ? 'معادل انگلیسی پیشنهادی' : 'Suggested English gloss' }}</label>
            <input id="rep-en" v-model="report.suggestedEn" type="text" dir="ltr" lang="en" class="field-input" placeholder="e.g. sea, ocean" maxlength="300" />
          </div>
        </div>

        <div class="field-group">
          <label class="field-label" for="rep-note">{{ isFa ? 'توضیح کوتاه یا دلیل اصلاح' : 'Short explanation or context' }}</label>
          <textarea
            id="rep-note"
            v-model="report.note"
            class="field-textarea"
            rows="3"
            maxlength="1200"
            :placeholder="isFa ? 'مثلاً در گویش ترکمن‌صحرا این واژه بیشتر به این معنا به‌کار می‌رود…' : 'Explain why this change is more accurate, or share an example sentence…'"
          />
        </div>
      </template>

      <!-- ==================== SUGGEST NEW WORD ==================== -->
      <template v-else>
        <div class="field-group">
          <label class="field-label" for="new-tk">
            {{ isFa ? 'واژه ترکمنی (لاتین یا فارسی-عربی)' : 'Turkmen word (Latin or Perso-Arabic)' }}
            <span class="field-req">*</span>
          </label>
          <input
            id="new-tk"
            ref="newTkInputRef"
            v-model="newWord.tk"
            type="text"
            :dir="newWordIsPersoArabic ? 'rtl' : 'ltr'"
            class="field-input field-input--lead"
            :placeholder="isFa ? 'مثلاً: gökçe یا گؤکچه' : 'e.g. gökçe or گؤکچه'"
            maxlength="120"
            autocomplete="off"
          />
          <div class="tk-mini-keys" dir="ltr" role="group" :aria-label="isFa ? 'درج حروف خاص ترکمنی' : 'Insert Turkmen letters'">
            <button
              v-for="ch in TURKMEN_SPECIAL_KEYS"
              :key="ch"
              type="button"
              class="tk-mini-key"
              @click="insertSpecialKey(ch, 'new_tk')"
            >
              {{ ch }}
            </button>
          </div>
          <!-- Live dual-script preview -->
          <div v-if="newWord.tk.trim()" class="script-preview">
            <span class="script-preview__item">
              <small>{{ isFa ? 'لاتین:' : 'Latin:' }}</small>
              <strong dir="ltr" lang="tk">{{ computedNewLatin }}</strong>
            </span>
            <span class="script-preview__sep" aria-hidden="true">↔</span>
            <span class="script-preview__item">
              <small>{{ isFa ? 'فارسی-عربی:' : 'Perso-Arabic:' }}</small>
              <strong dir="rtl" lang="fa-Arab">{{ computedNewArabic }}</strong>
            </span>
          </div>
        </div>

        <!-- Live Duplicate Warning -->
        <div v-if="dupMatches.length" class="dup-alert" role="note">
          <div class="dup-alert__head">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" />
            </svg>
            <span>{{ isFa ? 'واژه‌های مشابهی از قبل در توپراق وجود دارند:' : 'Similar entries already exist in Topragh:' }}</span>
          </div>
          <ul class="dup-alert__list">
            <li v-for="m in dupMatches" :key="m.id" class="dup-alert__row">
              <a class="dup-alert__link" :href="`${prefix}/w/${encodeURIComponent(m.id)}/`" target="_blank" rel="noopener">
                <strong dir="ltr" lang="tk">{{ m.tk }}</strong>
                <span>— {{ m.fa || m.en }}</span>
              </a>
              <button type="button" class="dup-alert__switch" @click="switchToReportFromDup(m)">
                {{ isFa ? 'گزارش اصلاح' : 'Report edit' }}
              </button>
            </li>
          </ul>
        </div>

        <div class="field-grid">
          <div class="field-group">
            <label class="field-label" for="new-fa">
              {{ isFa ? 'معنی فارسی' : 'Persian meaning' }}
              <span class="field-hint-inline">{{ isFa ? '(حداقل فارسی یا انگلیسی)' : '(FA or EN required)' }}</span>
            </label>
            <input id="new-fa" v-model="newWord.fa" type="text" dir="rtl" lang="fa" class="field-input" :placeholder="isFa ? 'معنی فارسی واژه…' : 'مثلاً: خاک، سرزمین'" maxlength="300" />
          </div>
          <div class="field-group">
            <label class="field-label" for="new-en">
              {{ isFa ? 'معنی انگلیسی' : 'English meaning' }}
            </label>
            <input id="new-en" v-model="newWord.en" type="text" dir="ltr" lang="en" class="field-input" placeholder="English meaning…" maxlength="300" />
          </div>
        </div>
      </template>

      <!-- Collapsible optional details -->
      <details class="more-details" :open="showMoreOptions" @toggle="showMoreOptions = ($event.target as HTMLDetailsElement).open">
        <summary class="more-details__summary">
          <span>{{ isFa ? 'جزئیات بیشتر (اختیاری: مثال، گویش، منبع، نام شما)' : 'More details (optional: POS, example, dialect, source, your name)' }}</span>
          <svg class="more-details__chev" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <div class="more-details__body">
          <template v-if="mode === 'new_word'">
            <div class="field-grid">
              <div class="field-group">
                <label class="field-label" for="new-pos">{{ isFa ? 'نقش دستوری' : 'Part of speech' }}</label>
                <select id="new-pos" v-model="newWord.pos" class="field-input">
                  <option v-for="opt in NEW_WORD_POS_OPTIONS" :key="opt.value" :value="opt.value">
                    {{ isFa ? opt.fa : opt.en }}
                  </option>
                </select>
              </div>
              <div class="field-group">
                <label class="field-label" for="new-dialect">{{ isFa ? 'گویش یا منطقه' : 'Dialect / Region' }}</label>
                <input id="new-dialect" v-model="newWord.dialect" type="text" class="field-input" :placeholder="isFa ? 'مثلاً: ترکمن‌صحرا، یموت، گؤکلن، ترکمنستان' : 'e.g. Turkmen Sahra, Yomut, Turkmenistan'" maxlength="120" />
              </div>
            </div>
            <div class="field-group">
              <label class="field-label" for="new-example">{{ isFa ? 'جملهٔ مثال' : 'Usage example' }}</label>
              <input id="new-example" v-model="newWord.example" type="text" class="field-input" :placeholder="isFa ? 'مثلاً یک جملهٔ کوتاه با این واژه…' : 'Short example sentence using this word…'" maxlength="500" />
            </div>
            <div class="field-group">
              <label class="field-label" for="new-note">{{ isFa ? 'توضیح تکمیلی' : 'Additional note' }}</label>
              <textarea id="new-note" v-model="newWord.note" class="field-textarea" rows="2" maxlength="800" />
            </div>
          </template>
          <div class="field-grid">
            <div class="field-group">
              <label class="field-label" for="meta-source">{{ isFa ? 'منبع (کتاب، فرهنگ یا تجربهٔ گویشی)' : 'Source or reference' }}</label>
              <input
                v-if="mode === 'report'"
                id="meta-source"
                v-model="report.source"
                type="text"
                class="field-input"
                maxlength="240"
              />
              <input
                v-else
                id="meta-source"
                v-model="newWord.source"
                type="text"
                class="field-input"
                maxlength="240"
              />
            </div>
            <div class="field-group">
              <label class="field-label" for="meta-contrib">{{ isFa ? 'نام شما (برای ثبت در اعتبارنامه)' : 'Your name (optional credit)' }}</label>
              <input
                v-if="mode === 'report'"
                id="meta-contrib"
                v-model="report.contributor"
                type="text"
                class="field-input"
                maxlength="80"
                :placeholder="isFa ? 'اختیاری' : 'Optional'"
              />
              <input
                v-else
                id="meta-contrib"
                v-model="newWord.contributor"
                type="text"
                class="field-input"
                maxlength="80"
                :placeholder="isFa ? 'اختیاری' : 'Optional'"
              />
            </div>
          </div>
        </div>
      </details>

      <!-- Error Alert + GitHub Prefilled Fallback -->
      <div v-if="errorMsg" class="contrib-error" role="alert">
        <p>{{ errorMsg }}</p>
        <div v-if="duplicateIssueUrl" class="contrib-error__actions">
          <a class="contrib-btn contrib-btn--ghost" :href="duplicateIssueUrl" target="_blank" rel="noopener noreferrer">
            {{ isFa ? 'مشاهدهٔ گزارش قبلی در گیت‌هاب' : 'View existing GitHub issue' }}
          </a>
        </div>
        <div v-else-if="showFallbackBtn" class="contrib-error__actions">
          <a class="contrib-btn contrib-btn--ghost" :href="fallbackGithubUrl" target="_blank" rel="noopener noreferrer">
            {{ isFa ? 'ارسال مستقیم با متن آماده در گیت‌هاب' : 'Submit prefilled issue on GitHub' }}
          </a>
        </div>
      </div>

      <!-- Submit Footer -->
      <div class="contrib-submit-bar">
        <button type="submit" class="contrib-btn contrib-btn--primary" :disabled="submitting">
          <span v-if="submitting" class="contrib-spinner" aria-hidden="true" />
          <span>
            {{
              submitting
                ? (isFa ? 'در حال ثبت خودکار در گیت‌هاب…' : 'Submitting to GitHub…')
                : mode === 'report'
                  ? (isFa ? 'ثبت گزارش برای بازبینی' : 'Submit report for review')
                  : (isFa ? 'ارسال واژه برای بازبینی' : 'Submit word for review')
            }}
          </span>
        </button>
        <p class="contrib-trust-note">
          {{
            isFa
              ? 'بدون نیاز به اکانت گیت‌هاب — به‌صورت خودکار برای بررسی ثبت می‌شود.'
              : 'No GitHub account needed — filed automatically for editorial review.'
          }}
        </p>
      </div>
    </form>
  </div>
</template>

<style scoped>
.contrib-card {
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: clamp(1.1rem, 2.6vw, 1.75rem);
  box-shadow: var(--shadow-sm);
}

.contrib-card--compact {
  background: transparent;
  border: 0;
  border-radius: 0;
  padding: 0;
  box-shadow: none;
}

.contrib-form {
  display: grid;
  gap: 1.05rem;
}

.contrib-hp {
  position: absolute;
  inset-inline-start: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}

.contrib-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
  padding: 0.3rem;
  border-radius: var(--radius-md);
  background: var(--surface-well);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-well-inset);
}

.contrib-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 2.7rem;
  padding: 0.5rem 0.85rem;
  border: 1px solid transparent;
  border-radius: calc(var(--radius-md) - 4px);
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.93rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, box-shadow 150ms ease, border-color 150ms ease;
}

.contrib-tab.is-active {
  background: var(--color-bg-elevated);
  color: var(--color-brand-deep);
  border-color: var(--color-border);
  box-shadow: var(--shadow-xs), var(--surface-specular);
}

.contrib-tab:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.target-preview {
  display: grid;
  gap: 0.55rem;
  padding: 0.95rem 1.05rem;
  border-radius: var(--radius-md);
  background: var(--color-brand-soft);
  border: 1px solid color-mix(in srgb, var(--color-brand) 26%, var(--color-border));
}

.target-preview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.target-preview__terms {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.target-preview__tk {
  font-size: 1.2rem;
  color: var(--color-brand-deep);
}

.target-preview__ar {
  font-size: 1rem;
  color: var(--color-text-muted);
}

.target-preview__change {
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  border-radius: var(--radius-pill);
  padding: 0.25rem 0.72rem;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.target-preview__glosses {
  display: grid;
  gap: 0.2rem;
  font-size: 0.92rem;
}

.target-preview__line {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.target-preview__tag {
  color: var(--color-text-muted);
  font-weight: 600;
  font-size: 0.84rem;
}

.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
}

.field-group {
  display: grid;
  gap: 0.4rem;
  align-content: start;
}

.field-group--full {
  grid-column: 1 / -1;
}

.field-label {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--color-text);
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.field-req {
  color: var(--color-danger);
}

.field-hint-inline {
  font-size: 0.76rem;
  font-weight: 500;
  color: var(--color-text-muted);
}

.field-hint {
  margin: 0;
  font-size: 0.82rem;
  color: var(--color-text-muted);
}

.field-input,
.field-textarea {
  width: 100%;
  min-width: 0;
  border: 1.5px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-bg);
  color: var(--color-text);
  font: inherit;
  font-size: 0.96rem;
  padding: 0.65rem 0.85rem;
  transition: border-color 140ms ease, box-shadow 140ms ease, background-color 140ms ease;
}

.field-input--lead {
  font-size: 1.08rem;
  font-weight: 600;
  padding-block: 0.78rem;
}

.field-input:focus,
.field-textarea:focus {
  outline: none;
  border-color: var(--color-brand);
  background: var(--color-bg-elevated);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-brand) 15%, transparent);
}

.field-textarea {
  resize: vertical;
  min-height: 4.5rem;
  line-height: 1.65;
}

.tk-mini-keys {
  display: flex;
  flex-wrap: wrap;
  gap: 0.32rem;
  justify-content: flex-start;
}

.tk-mini-key {
  min-width: 2.05rem;
  min-height: 2rem;
  padding: 0.15rem 0.5rem;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-xs);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  font-family: var(--font-en);
  font-size: 0.92rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--shadow-keycap);
  transition: transform 90ms ease, border-color 120ms ease, background-color 120ms ease;
}

.tk-mini-key:hover {
  border-color: var(--color-brand);
  background: var(--color-brand-soft);
}

.tk-mini-key:active {
  transform: translateY(1px);
}

.script-preview {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.65rem;
  padding: 0.5rem 0.8rem;
  border-radius: var(--radius-sm);
  background: var(--surface-well);
  border: 1px solid var(--color-border);
  font-size: 0.9rem;
}

.script-preview__item {
  display: inline-flex;
  align-items: baseline;
  gap: 0.35rem;
}

.script-preview__item small {
  color: var(--color-text-muted);
  font-size: 0.78rem;
}

.script-preview__sep {
  color: var(--color-text-muted);
}

.picker-results {
  list-style: none;
  margin: 0.25rem 0 0;
  padding: 0.3rem;
  border-radius: var(--radius-md);
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border-strong);
  box-shadow: var(--shadow-sm);
  display: grid;
  gap: 0.2rem;
  max-height: 14rem;
  overflow-y: auto;
}

.picker-item {
  width: 100%;
  display: grid;
  gap: 0.15rem;
  text-align: start;
  padding: 0.55rem 0.7rem;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text);
  font: inherit;
  cursor: pointer;
}

.picker-item:hover {
  background: var(--color-surface);
}

.picker-item__head {
  display: flex;
  align-items: baseline;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.picker-item__ar {
  font-size: 0.88rem;
  color: var(--color-brand-deep);
}

.picker-item__sub {
  font-size: 0.84rem;
  color: var(--color-text-muted);
}

.reason-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.42rem;
}

.reason-pill {
  padding: 0.42rem 0.78rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border-strong);
  background: var(--color-bg);
  color: var(--color-text-muted);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
}

.reason-pill.is-active {
  background: var(--color-brand);
  border-color: var(--color-brand);
  color: var(--color-on-brand);
}

.dup-alert {
  display: grid;
  gap: 0.5rem;
  padding: 0.8rem 0.95rem;
  border-radius: var(--radius-md);
  background: var(--color-gold-soft);
  border: 1px solid color-mix(in srgb, var(--color-gold) 35%, var(--color-border));
}

.dup-alert__head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--color-gold-deep);
}

.dup-alert__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}

.dup-alert__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
  font-size: 0.88rem;
}

.dup-alert__link {
  color: var(--color-text);
  text-decoration: none;
  display: inline-flex;
  align-items: baseline;
  gap: 0.35rem;
}

.dup-alert__link:hover {
  text-decoration: underline;
}

.dup-alert__switch {
  margin-inline-start: auto;
  border: 1px solid color-mix(in srgb, var(--color-gold) 45%, var(--color-border));
  background: var(--color-bg-elevated);
  color: var(--color-gold-deep);
  border-radius: var(--radius-pill);
  padding: 0.24rem 0.68rem;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.more-details {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--surface-well);
}

.more-details__summary {
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.72rem 0.95rem;
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--color-text-muted);
  cursor: pointer;
}

.more-details__summary::-webkit-details-marker {
  display: none;
}

.more-details[open] .more-details__chev {
  transform: rotate(180deg);
}

.more-details__chev {
  transition: transform 160ms ease;
  flex-shrink: 0;
}

.more-details__body {
  display: grid;
  gap: 0.85rem;
  padding: 0.25rem 0.95rem 0.95rem;
}

.contrib-error {
  display: grid;
  gap: 0.6rem;
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
  border: 1px solid color-mix(in srgb, var(--color-danger) 35%, var(--color-border));
  color: var(--color-danger);
  font-size: 0.9rem;
  font-weight: 600;
}

.contrib-error p {
  margin: 0;
}

.contrib-error__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.contrib-submit-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
  padding-top: 0.25rem;
}

.contrib-trust-note {
  margin: 0;
  font-size: 0.82rem;
  color: var(--color-text-muted);
}

.contrib-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  min-height: 2.85rem;
  padding: 0.65rem 1.3rem;
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.95rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 140ms ease, transform 110ms ease, opacity 140ms ease;
}

.contrib-btn:active:not(:disabled) {
  transform: scale(0.985);
}

.contrib-btn:disabled {
  opacity: 0.7;
  cursor: wait;
}

.contrib-btn--primary {
  background: var(--color-brand);
  color: var(--color-on-brand);
  box-shadow: var(--shadow-xs);
}

.contrib-btn--primary:hover:not(:disabled) {
  background: var(--color-brand-deep);
}

.contrib-btn--ghost {
  background: var(--color-bg-elevated);
  border-color: var(--color-border-strong);
  color: var(--color-text);
}

.contrib-btn--ghost:hover {
  background: var(--color-surface);
}

.contrib-spinner {
  width: 1rem;
  height: 1rem;
  border: 2px solid currentColor;
  border-inline-end-color: transparent;
  border-radius: 50%;
  animation: contrib-spin 0.7s linear infinite;
}

@keyframes contrib-spin {
  to {
    transform: rotate(360deg);
  }
}

.contrib-success {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 0.7rem;
  padding: 1.4rem 0.8rem;
}

.contrib-success__icon {
  width: 3.4rem;
  height: 3.4rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--color-brand-soft);
  color: var(--color-brand-deep);
}

.contrib-success__title {
  margin: 0;
  font-size: 1.2rem;
  color: var(--color-text);
}

.contrib-success__desc {
  margin: 0;
  max-width: 34ch;
  color: var(--color-text-muted);
  font-size: 0.95rem;
}

.contrib-success__badge {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.9rem;
  border-radius: var(--radius-pill);
  background: var(--surface-well);
  border: 1px solid var(--color-border);
  font-size: 0.9rem;
}

.contrib-success__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.6rem;
  margin-top: 0.35rem;
}

@media (max-width: 640px) {
  .contrib-tab {
    font-size: 0.82rem;
    padding: 0.45rem 0.5rem;
    gap: 0.32rem;
  }

  .field-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .contrib-submit-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .contrib-btn--primary {
    width: 100%;
  }
}
</style>
