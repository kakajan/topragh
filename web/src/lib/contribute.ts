import { detectQueryLang } from './normalize.ts';
import { SITE } from './site.ts';

export type ContributeMode = 'report' | 'new_word';

export type ReportReason =
  | 'fa_meaning'
  | 'en_meaning'
  | 'tk_spelling'
  | 'ar_script'
  | 'missing_sense'
  | 'other';

export interface ContributeTargetWord {
  id: string;
  tk: string;
  ar?: string;
  fa?: string;
  en?: string;
  reviewed?: boolean;
}

export interface ContributeOpenDetail {
  mode: ContributeMode;
  word?: ContributeTargetWord | null;
  initialQuery?: string;
}

export interface ChallengeResponse {
  ok: boolean;
  token?: string;
  issuedAt?: number;
  minDelayMs?: number;
  code?: string;
}

export interface ReportDraft {
  wordId: string;
  tk: string;
  ar: string;
  currentFa: string;
  currentEn: string;
  reason: ReportReason;
  suggestedTk: string;
  suggestedAr: string;
  suggestedFa: string;
  suggestedEn: string;
  note: string;
  source: string;
  contributor: string;
}

export interface NewWordDraft {
  tk: string;
  ar: string;
  fa: string;
  en: string;
  pos: string;
  example: string;
  dialect: string;
  note: string;
  source: string;
  contributor: string;
}

export interface ContributeResult {
  ok: boolean;
  issueNumber?: number;
  issueUrl?: string;
  dryRun?: boolean;
  code?: string;
  retryAfter?: number;
}

export const CONTRIBUTE_API_URL = '/api/contribute.php';

export const REPORT_REASONS: Array<{ id: ReportReason; fa: string; en: string }> = [
  { id: 'fa_meaning', fa: 'ترجمهٔ فارسی نادقیق', en: 'Inaccurate Persian gloss' },
  { id: 'en_meaning', fa: 'معنی انگلیسی اشتباه', en: 'Wrong English gloss' },
  { id: 'tk_spelling', fa: 'غلط املایی ترکمنی', en: 'Turkmen spelling typo' },
  { id: 'ar_script', fa: 'نگارش فارسی-عربی', en: 'Perso-Arabic script' },
  { id: 'missing_sense', fa: 'معنی جاافتاده / گویش', en: 'Missing sense / dialect' },
  { id: 'other', fa: 'مورد دیگر', en: 'Other' },
];

export const NEW_WORD_POS_OPTIONS: Array<{ value: string; fa: string; en: string }> = [
  { value: '', fa: 'انتخاب نشده (اختیاری)', en: 'Unspecified (optional)' },
  { value: 'noun', fa: 'اسم', en: 'Noun' },
  { value: 'verb', fa: 'فعل', en: 'Verb' },
  { value: 'adjective', fa: 'صفت', en: 'Adjective' },
  { value: 'adverb', fa: 'قید', en: 'Adverb' },
  { value: 'phrase', fa: 'اصطلاح / عبارت', en: 'Phrase / Idiom' },
  { value: 'interjection', fa: 'حرف ندا / صوت', en: 'Interjection' },
  { value: 'pronoun', fa: 'ضمیر', en: 'Pronoun' },
  { value: 'numeral', fa: 'عدد', en: 'Numeral' },
];

const ARABIC_RE = /[\u0600-\u06FF]/;
const TURKMEN_SPECIAL_RE = /[äçňöşüýžÄÇŇÖŞÜÝŽ]/;

/** Decide whether an unmatched search query fits Turkmen, Persian, or English in New Word mode. */
export function classifyPrefillQuery(raw: string): { tk: string; fa: string; en: string } {
  const q = raw.trim();
  if (!q) return { tk: '', fa: '', en: '' };
  if (TURKMEN_SPECIAL_RE.test(q)) return { tk: q, fa: '', en: '' };
  const lang = detectQueryLang(q);
  if (lang === 'fa' || ARABIC_RE.test(q)) {
    return { tk: '', fa: q, en: '' };
  }
  return { tk: q, fa: '', en: '' };
}

export function validateReportDraft(draft: ReportDraft, locale: 'fa' | 'en'): string | null {
  if (!draft.tk.trim()) {
    return locale === 'fa'
      ? 'لطفاً ابتدا واژه‌ای که قصد گزارش آن را دارید انتخاب کنید.'
      : 'Please select the word you want to report first.';
  }
  const hasChange = Boolean(
    draft.suggestedFa.trim() ||
      draft.suggestedEn.trim() ||
      draft.suggestedTk.trim() ||
      draft.suggestedAr.trim() ||
      draft.note.trim(),
  );
  if (!hasChange) {
    return locale === 'fa'
      ? 'لطفاً حداقل یک اصلاح پیشنهادی یا توضیح کوتاه بنویسید.'
      : 'Please provide at least one suggested change or a short explanation.';
  }
  return null;
}

export function validateNewWordDraft(draft: NewWordDraft, locale: 'fa' | 'en'): string | null {
  if (!draft.tk.trim() && !draft.ar.trim()) {
    return locale === 'fa'
      ? 'لطفاً سرواژهٔ ترکمنی (به خط لاتین یا فارسی-عربی) را وارد کنید.'
      : 'Please enter the Turkmen word (in Latin or Perso-Arabic script).';
  }
  if (!draft.fa.trim() && !draft.en.trim()) {
    return locale === 'fa'
      ? 'لطفاً حداقل معنی فارسی یا معنی انگلیسی واژه را وارد کنید.'
      : 'Please enter at least a Persian or English meaning.';
  }
  return null;
}

export function mapApiError(code: string | undefined, locale: 'fa' | 'en'): string {
  const isFa = locale === 'fa';
  switch (code) {
    case 'too_fast':
      return isFa
        ? 'خیلی سریع ارسال شد؛ لطفاً ۲ ثانیه صبر کنید و دوباره دکمهٔ ارسال را بزنید.'
        : 'Submitted too quickly — please wait 2 seconds and try again.';
    case 'token_expired':
    case 'token_reused':
    case 'invalid_token':
    case 'token_mismatch':
      return isFa
        ? 'نشست فرم منقضی شد. دکمهٔ ارسال را دوباره بزنید تا خودکار تازه شود.'
        : 'Form token expired. Please press submit again to refresh automatically.';
    case 'rate_limited':
    case 'global_limit':
      return isFa
        ? 'تعداد ارسال‌های اخیر به حد مجاز رسیده است. لطفاً کمی بعد دوباره تلاش کنید یا مستقیم از گیت‌هاب بفرستید.'
        : 'Submission limit reached for now. Please try again later or submit directly on GitHub.';
    case 'duplicate_submission':
      return isFa
        ? 'این پیشنهاد قبلاً ثبت شده و در صف بررسی است. سپاس از دقت شما!'
        : 'This exact suggestion was already submitted and is queued for review. Thank you!';
    case 'too_many_links':
      return isFa
        ? 'لطفاً حداکثر ۲ لینک در متن گزارش وارد کنید.'
        : 'Please include at most 2 links in your submission.';
    case 'missing_fields':
      return isFa
        ? 'برخی فیلدهای ضروری ناقص هستند. لطفاً فرم را بررسی کنید.'
        : 'Some required fields are missing. Please check the form.';
    case 'service_unconfigured':
    case 'github_error':
      return isFa
        ? 'اتصال به سامانهٔ ثبت خودکار موقتاً در دسترس نیست. می‌توانید با دکمهٔ زیر همین متن آماده را مستقیم در گیت‌هاب ثبت کنید.'
        : 'Automatic GitHub submission is temporarily unavailable. You can use the button below to submit the prefilled issue directly on GitHub.';
    default:
      return isFa
        ? 'ارسال با خطا روبه‌رو شد. لطفاً دوباره تلاش کنید.'
        : 'Submission failed. Please try again.';
  }
}

export function buildGitHubFallbackUrl(
  mode: ContributeMode,
  draft: ReportDraft | NewWordDraft,
): string {
  const base = `${SITE.githubRepo}/issues/new`;
  const params = new URLSearchParams();
  if (mode === 'report') {
    const d = draft as ReportDraft;
    const reasonObj = REPORT_REASONS.find((r) => r.id === d.reason);
    params.set('labels', 'community-submission,word-correction');
    params.set('title', `[اصلاح واژه] ${d.tk.trim()} — ${reasonObj?.fa || d.reason}`);
    const lines = [
      '## گزارش اصلاح واژه',
      `- واژه: \`${d.tk.trim()}\`${d.ar.trim() ? ` (${d.ar.trim()})` : ''}`,
      d.wordId ? `- لینک: ${SITE.url}/w/${encodeURIComponent(d.wordId)}/` : '',
      d.suggestedTk.trim() ? `- املای ترکمنی پیشنهادی: ${d.suggestedTk.trim()}` : '',
      d.suggestedFa.trim() ? `- معنی فارسی پیشنهادی: ${d.suggestedFa.trim()}` : '',
      d.suggestedEn.trim() ? `- معنی انگلیسی پیشنهادی: ${d.suggestedEn.trim()}` : '',
      d.note.trim() ? `\n### توضیحات\n${d.note.trim()}` : '',
      d.source.trim() ? `- منبع: ${d.source.trim()}` : '',
      d.contributor.trim() ? `- ارسال‌کننده: ${d.contributor.trim()}` : '',
    ].filter(Boolean);
    params.set('body', lines.join('\n'));
  } else {
    const d = draft as NewWordDraft;
    const preview = (d.fa.trim() || d.en.trim()).slice(0, 48);
    params.set('labels', 'community-submission,new-word');
    params.set('title', `[واژه جدید] ${d.tk.trim() || d.ar.trim()} — ${preview}`);
    const lines = [
      '## پیشنهاد واژه جدید',
      d.tk.trim() ? `- سرواژه ترکمنی (لاتین): \`${d.tk.trim()}\`` : '',
      d.ar.trim() ? `- نگارش فارسی-عربی: ${d.ar.trim()}` : '',
      d.fa.trim() ? `- معنی فارسی: ${d.fa.trim()}` : '',
      d.en.trim() ? `- معنی انگلیسی: ${d.en.trim()}` : '',
      d.pos.trim() ? `- نقش دستوری: ${d.pos.trim()}` : '',
      d.dialect.trim() ? `- گویش / منطقه: ${d.dialect.trim()}` : '',
      d.example.trim() ? `- مثال: ${d.example.trim()}` : '',
      d.note.trim() ? `- توضیحات: ${d.note.trim()}` : '',
      d.source.trim() ? `- منبع: ${d.source.trim()}` : '',
      d.contributor.trim() ? `- ارسال‌کننده: ${d.contributor.trim()}` : '',
    ].filter(Boolean);
    params.set('body', lines.join('\n'));
  }
  return `${base}?${params.toString()}`;
}

export async function fetchContributeChallenge(): Promise<ChallengeResponse> {
  const res = await fetch(`${CONTRIBUTE_API_URL}?action=challenge`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  return (await res.json()) as ChallengeResponse;
}

export async function postContribution(payload: Record<string, unknown>): Promise<ContributeResult> {
  const res = await fetch(CONTRIBUTE_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({ ok: false, code: 'network_error' }))) as ContributeResult;
  return data;
}
