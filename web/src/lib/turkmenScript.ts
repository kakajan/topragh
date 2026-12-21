/**
 * Turkmen Latin <-> Iranian Turkmen Perso-Arabic script converter,
 * pronunciation hints, and lightweight morphological analyzer.
 */
import type { DictEntry } from './types';

const BACK_VOWELS = new Set(['a', 'o', 'u', 'y']);
const VOWELS = new Set(['a', 'ä', 'e', 'i', 'o', 'ö', 'u', 'ü', 'y']);

/** Nearest vowel harmony context for g/k (prefers following vowel, then preceding). */
function isBackContext(word: string, idx: number): boolean {
  for (let j = idx + 1; j < word.length; j++) {
    const c = word[j] ?? '';
    if (VOWELS.has(c)) return BACK_VOWELS.has(c);
  }
  for (let j = idx - 1; j >= 0; j--) {
    const c = word[j] ?? '';
    if (VOWELS.has(c)) return BACK_VOWELS.has(c);
  }
  return false;
}

function convertWordToArabic(word: string): string {
  const w = word.normalize('NFC').toLowerCase();
  if (!w) return '';
  let out = '';
  for (let i = 0; i < w.length; i++) {
    const ch = w[i] ?? '';
    const prev = i > 0 ? (w[i - 1] ?? '') : '';
    const isStart = i === 0;
    const isEnd = i === w.length - 1;
    const isBack = isBackContext(w, i);
    const prevIsVowel = VOWELS.has(prev);

    switch (ch) {
      case 'a':
        out += isStart ? 'آ' : 'ا';
        break;
      case 'ä':
        // Iranian Turkmen orthography: أ keeps /æː/ distinct from a (آ/ا) and e (اِ/ِ/ه)
        out += 'أ';
        break;
      case 'e':
        // Short front vowel /e/: initial اِ, final ه, medial kasra ِ (never long ی!)
        if (isStart) out += 'اِ';
        else if (isEnd) out += 'ه';
        else if (prevIsVowel) out += 'ئِ';
        else out += '\u0650';
        break;
      case 'i':
      case 'y':
        out += isStart ? 'ای' : 'ی';
        break;
      case 'o':
        out += isStart ? 'اوْ' : 'وْ';
        break;
      case 'ö':
        out += isStart ? 'اؤ' : 'ؤ';
        break;
      case 'u':
        out += isStart ? 'او' : 'و';
        break;
      case 'ü':
        out += isStart ? 'اوٚ' : 'وٚ';
        break;
      case 'b': out += 'ب'; break;
      case 'ç': out += 'چ'; break;
      case 'd': out += 'د'; break;
      case 'f': out += 'ف'; break;
      case 'g': out += isBack ? 'غ' : 'گ'; break;
      case 'h': out += 'ح'; break;
      case 'j': out += 'ج'; break;
      case 'ž': out += 'ژ'; break;
      case 'k': out += isBack ? 'ق' : 'ک'; break;
      case 'l': out += 'ل'; break;
      case 'm': out += 'م'; break;
      case 'n': out += 'ن'; break;
      case 'ň': out += 'نگ'; break;
      case 'p': out += 'پ'; break;
      case 'r': out += 'ر'; break;
      case 's': out += 'س'; break;
      case 'ş': out += 'ش'; break;
      case 't': out += 'ت'; break;
      case 'w': out += 'و'; break;
      case 'ý': out += 'ی'; break;
      case 'z': out += 'ز'; break;
      case 'c': out += 'س'; break;
      case 'v': out += 'و'; break;
      case 'q': out += 'ق'; break;
      case 'x': out += 'کس'; break;
      default: out += ch;
    }
  }
  return out;
}

export function latinToPersoArabic(input: string): string {
  return input
    .normalize('NFC')
    .split(/(\s+|-|[.,;:!?«»()"])/)
    .map((part) => {
      if (part === ',') return '،';
      if (part === ';') return '؛';
      if (part === '?') return '؟';
      return /^[\s\-.,;:!?«»()"]+$/.test(part) ? part : convertWordToArabic(part);
    })
    .join('')
    .replace(/\u200c+/g, '\u200c');
}

const ARABIC_VOWEL_OUT = new Set(['a', 'ä', 'e', 'i', 'o', 'ö', 'u', 'ü', 'y']);

function convertArabicWordToLatin(raw: string): string {
  // Normalize Arabic variants first while keeping Turkmen vowel marks (\u0652 o, \u065A ü, \u0650 e)
  const w = raw
    .normalize('NFC')
    .replace(/\u200c/g, '')
    .replace(/ي|ى/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه');

  let out = '';
  let i = 0;
  while (i < w.length) {
    const ch = w[i] ?? '';
    const next = w[i + 1] ?? '';
    const next2 = w[i + 2] ?? '';
    const isStart = i === 0;
    const isEnd = i === w.length - 1;
    const prevOut = out[out.length - 1] ?? '';
    const prevIsVowel = ARABIC_VOWEL_OUT.has(prevOut);

    // Multi-char sequences first
    if (ch === 'ن' && next === 'گ') {
      out += 'ň';
      i += 2;
      continue;
    }
    if (isStart && ch === 'ا' && next === 'و' && next2 === '\u0652') {
      out += 'o';
      i += 3;
      continue;
    }
    if (isStart && ch === 'ا' && next === 'و' && next2 === '\u065A') {
      out += 'ü';
      i += 3;
      continue;
    }
    if (isStart && ch === 'ا' && next === 'ؤ') {
      out += 'ö';
      i += 2;
      continue;
    }
    if (isStart && ch === 'ا' && next === 'و') {
      out += 'u';
      i += 2;
      continue;
    }
    if (isStart && ch === 'ا' && next === 'ی') {
      out += 'i';
      i += 2;
      continue;
    }
    if (isStart && ch === 'ا' && next === '\u0650') {
      out += 'e';
      i += 2;
      continue;
    }
    if (ch === 'ئ' && next === '\u0650') {
      out += 'e';
      i += 2;
      continue;
    }
    if (ch === 'و' && next === '\u0652') {
      out += 'o';
      i += 2;
      continue;
    }
    if (ch === 'و' && next === '\u065A') {
      out += 'ü';
      i += 2;
      continue;
    }

    switch (ch) {
      case 'آ':
      case 'ا':
        out += 'a';
        break;
      case 'أ':
      case 'إ':
        out += 'ä';
        break;
      case '\u0650':
        out += 'e';
        break;
      case '\u064E':
        out += 'ä';
        break;
      case '\u064F':
        out += 'u';
        break;
      case 'ب': out += 'b'; break;
      case 'پ': out += 'p'; break;
      case 'ت':
      case 'ط': out += 't'; break;
      case 'ث':
      case 'س':
      case 'ص': out += 's'; break;
      case 'ج': out += 'j'; break;
      case 'چ': out += 'ç'; break;
      case 'ح':
      case 'خ': out += 'h'; break;
      case 'ه':
        // Word-final ه represents /e/; initial/medial ه represents /h/
        out += !isStart && isEnd ? 'e' : 'h';
        break;
      case 'د': out += 'd'; break;
      case 'ذ':
      case 'ز':
      case 'ض':
      case 'ظ': out += 'z'; break;
      case 'ر': out += 'r'; break;
      case 'ژ': out += 'ž'; break;
      case 'ش': out += 'ş'; break;
      case 'غ': out += 'g'; break;
      case 'ق': out += 'k'; break;
      case 'ف': out += 'f'; break;
      case 'ک': out += 'k'; break;
      case 'گ': out += 'g'; break;
      case 'ل': out += 'l'; break;
      case 'م': out += 'm'; break;
      case 'ن': out += 'n'; break;
      case 'ؤ': out += 'ö'; break;
      case 'و': {
        // Context-aware: vowel u after consonant before consonant/end, consonant w otherwise
        const nextIsVowelMark = next === 'ا' || next === 'أ' || next === 'ؤ' || next === '\u0650' || next === '\u064E';
        out += !isStart && !prevIsVowel && !nextIsVowelMark ? 'u' : 'w';
        break;
      }
      case 'ی': {
        // Context-aware: consonant ý at start before vowel mark or after a vowel, vowel i otherwise
        const nextIsVowelLetter = next === 'ا' || next === 'أ' || next === 'ؤ' || next === 'و' || next === '\u0650' || next === '\u064E' || next === 'ی';
        if (isStart && (nextIsVowelLetter || next === 'ه')) out += 'ý';
        else if (prevIsVowel) out += 'ý';
        else out += 'i';
        break;
      }
      case 'ئ':
        out += 'e';
        break;
      default:
        out += ch;
    }
    i++;
  }
  return out;
}

export function persoArabicToLatin(input: string): string {
  return input
    .normalize('NFC')
    .split(/(\s+|-|[.,;:!?،؛؟«»()"])/)
    .map((part) => {
      if (part === '،') return ',';
      if (part === '؛') return ';';
      if (part === '؟') return '?';
      return /^[\s\-.,;:!?،؛؟«»()"]+$/.test(part) ? part : convertArabicWordToLatin(part);
    })
    .join('');
}

export function getVowelHarmony(tk: string): 'back' | 'front' | 'mixed' {
  const lower = tk.toLowerCase();
  let hasBack = false;
  let hasFront = false;
  for (const ch of lower) {
    if (!VOWELS.has(ch)) continue;
    if (BACK_VOWELS.has(ch)) hasBack = true;
    else hasFront = true;
  }
  if (hasBack && hasFront) return 'mixed';
  if (hasBack) return 'back';
  return 'front';
}

export const POS_LABELS_FA: Record<string, string> = {
  noun: 'اسم',
  verb: 'فعل (مصدر)',
  adjective: 'صفت',
  adverb: 'قید',
  pronoun: 'ضمیر',
  numeral: 'عدد',
  postposition: 'پسین‌واژه (حرف اضافه پسین)',
  conjunction: 'حرف ربط',
  particle: 'ادات',
  interjection: 'شبهِ‌جمله (صوت)',
  phrase: 'عبارت / اصطلاح',
  multi: 'چندنقشی',
};

export const POS_LABELS_EN: Record<string, string> = {
  noun: 'Noun',
  verb: 'Verb (infinitive)',
  adjective: 'Adjective',
  adverb: 'Adverb',
  pronoun: 'Pronoun',
  numeral: 'Numeral',
  postposition: 'Postposition',
  conjunction: 'Conjunction',
  particle: 'Particle',
  interjection: 'Interjection',
  phrase: 'Phrase / idiom',
  multi: 'Multiple parts of speech',
};

export const DOMAIN_LABELS_FA: Record<string, string> = {
  grammar: 'دستور زبان',
  anatomy: 'آناتومی',
  botany: 'گیاه‌شناسی',
  zoology: 'جانورشناسی',
  medicine: 'پزشکی',
  carpet: 'قالی‌بافی',
  music: 'موسیقی',
  equestrian: 'اسب‌داری و سوارکاری',
  law: 'حقوق',
  math: 'ریاضیات',
  geography: 'جغرافیا',
  kinship: 'خویشاوندی',
  religion: 'دین و آیین',
  military: 'نظامی',
  economics: 'اقتصاد',
  computing: 'رایانه و فناوری',
  colloquial: 'محاوره‌ای',
  archaic: 'کهن / آرکائیک',
  figurative: 'مجازی',
};

export const DOMAIN_LABELS_EN: Record<string, string> = {
  grammar: 'Grammar',
  anatomy: 'Anatomy',
  botany: 'Botany',
  zoology: 'Zoology',
  medicine: 'Medicine',
  carpet: 'Carpet-weaving',
  music: 'Music',
  equestrian: 'Equestrian',
  law: 'Law',
  math: 'Mathematics',
  geography: 'Geography',
  kinship: 'Kinship',
  religion: 'Religion',
  military: 'Military',
  economics: 'Economics',
  computing: 'Computing',
  colloquial: 'Colloquial',
  archaic: 'Archaic',
  figurative: 'Figurative',
};

const NON_DERIVED_LYK_NOUNS = new Set([
  'balyk', 'salyk', 'çalyk', 'ýalyk', 'galyk', 'bölük', 'sülük', 'çilik',
  'ýilik', 'kilik', 'tüýlük', 'gülük', 'dölük', 'döwük', 'göwük', 'öwük',
]);

export interface MorphologyInfo {
  posFa: string;
  posEn: string;
  domainFa: string | null;
  domainEn: string | null;
  origin: 'native' | 'russian' | 'international';
  usage: 'general' | 'turkmenistan_standard';
  notesFa: string[];
  notesEn: string[];
  isLoanword: boolean;
  isCompound: boolean;
  syllableCount: number;
}

export function analyzeMorphology(entry: DictEntry): MorphologyInfo {
  const tk = entry.tk.toLowerCase().trim();
  const tags = entry.tags || [];
  const origin = entry.origin || (tags.includes('russian_loanword') ? 'russian' : 'native');
  const usage = entry.usage || 'general';
  const isLoanword = origin === 'russian' || origin === 'international' || tags.includes('russian_loanword');
  const isCompound = tk.includes(' ') || tk.includes('-');
  const syllableCount = Math.max(1, [...tk].filter((c) => VOWELS.has(c)).length);
  const notesFa: string[] = [];
  const notesEn: string[] = [];

  const pos = entry.pos;
  const posList = entry.pos_list || [];
  const isVerb = pos === 'verb' || posList.includes('verb') || (!pos && tags.includes('verb'));
  const isNoun = pos === 'noun' || posList.includes('noun') || (!pos && tags.includes('noun'));
  const isAdj = pos === 'adjective' || posList.includes('adjective') || (!pos && tags.includes('adjective'));
  const isAdv = pos === 'adverb' || posList.includes('adverb') || (!pos && tags.includes('adverb'));

  let posFa = 'واژه / اسم یا صفت';
  let posEn = 'Lexical entry';

  if (pos === 'multi' && posList.length > 0) {
    posFa = posList.map((p) => POS_LABELS_FA[p] || p).join(' / ');
    posEn = posList.map((p) => POS_LABELS_EN[p] || p).join(' / ');
  } else if (pos && POS_LABELS_FA[pos]) {
    posFa = POS_LABELS_FA[pos]!;
    posEn = POS_LABELS_EN[pos]!;
  } else if (tags.includes('verb')) {
    posFa = POS_LABELS_FA.verb!;
    posEn = POS_LABELS_EN.verb!;
  } else if (tags.includes('adjective')) {
    posFa = POS_LABELS_FA.adjective!;
    posEn = POS_LABELS_EN.adjective!;
  } else if (tags.includes('noun')) {
    posFa = POS_LABELS_FA.noun!;
    posEn = POS_LABELS_EN.noun!;
  } else if (tags.includes('adverb')) {
    posFa = POS_LABELS_FA.adverb!;
    posEn = POS_LABELS_EN.adverb!;
  }

  // Guard every derivational suffix rule strictly with verified POS so nouns/numerals/postpositions are never mislabeled
  if (isVerb && /(mak|mek)$/.test(tk)) {
    if (tk.endsWith('mak')) {
      notesFa.push('با پسوند مصدری «-mak» ساخته شده است (آهنگ واکه‌های پسین/ستبر).');
      notesEn.push('Ends with the back-vowel infinitive suffix “-mak”.');
    } else {
      notesFa.push('با پسوند مصدری «-mek» ساخته شده است (آهنگ واکه‌های پیشین/نازک).');
      notesEn.push('Ends with the front-vowel infinitive suffix “-mek”.');
    }
  }
  if (isNoun && !isCompound && tk.length >= 6 && !NON_DERIVED_LYK_NOUNS.has(tk) && /(lyk|lik|luk|lük)$/.test(tk)) {
    notesFa.push('پسوند «-lyk/-lik/-luk/-lük» در ترکمنی معمولاً اسم معنی یا ویژگی می‌سازد.');
    notesEn.push('The suffix “-lyk/-lik/-luk/-lük” typically forms abstract nouns in Turkmen.');
  }
  if ((isAdj || isAdv) && !isCompound && tk.length >= 5 && /(syz|siz|suz|süz)$/.test(tk)) {
    notesFa.push('پسوند «-syz/-siz» معادل پیشوند «بی‌/نا» در فارسی است.');
    notesEn.push('The suffix “-syz/-siz/-suz/-süz” corresponds to English “-less” or “un-”.');
  }
  if (isAdj && !isCompound && tk.length >= 5 && /(ly|li|lu|lü)$/.test(tk)) {
    notesFa.push('پسوند «-ly/-li» صفت دارندگی و نسبت می‌سازد.');
    notesEn.push('The suffix “-ly/-li/-lu/-lü” forms possessive/attributive adjectives.');
  }
  if (isNoun && !isCompound && tk.length >= 4 && /(çy|çi|jy|ji)$/.test(tk)) {
    notesFa.push('پسوند «-çy/-çi» (مانند «-چی» در فارسی) نام پیشه یا کنشگر می‌سازد.');
    notesEn.push('The suffix “-çy/-çi/-jy/-ji” denotes a practitioner or agent.');
  }

  const domainKey = (entry.domain || '').toLowerCase().trim();
  const domainFa = domainKey ? (DOMAIN_LABELS_FA[domainKey] || null) : null;
  const domainEn = domainKey ? (DOMAIN_LABELS_EN[domainKey] || null) : null;
  if (domainFa && domainEn) {
    notesFa.push(`حوزهٔ کاربرد: ${domainFa}.`);
    notesEn.push(`Domain: ${domainEn}.`);
  }

  if (isLoanword && usage === 'turkmenistan_standard') {
    notesFa.push('وام‌واژه روسی/بین‌المللی — عمدتاً در ترکمنیِ رسمی و متون علمی ترکمنستان به کار می‌رود و در ترکمنیِ ایران کاربرد کمی دارد.');
    notesEn.push('Russian/international loanword — primarily used in official Turkmenistan literary/academic Turkmen, less common in Iranian Turkmen.');
  } else if (isLoanword) {
    notesFa.push('این واژه به‌عنوان وام‌واژه روسی یا بین‌المللی در فرهنگ ترکمنی ثبت شده است.');
    notesEn.push('Marked as a Russian or international loanword used in modern Turkmen.');
  }

  if (isCompound) {
    notesFa.push('یک ترکیب یا عبارت چندبخشی در زبان ترکمنی است.');
    notesEn.push('A multi-word compound expression in Turkmen.');
  }

  const harmony = getVowelHarmony(tk);
  if (harmony === 'back') {
    notesFa.push('هماهنگی واکه‌ها: پسین (a, o, u, y).');
    notesEn.push('Vowel harmony: back vowels (a, o, u, y).');
  } else if (harmony === 'front') {
    notesFa.push('هماهنگی واکه‌ها: پیشین (ä, e, i, ö, ü).');
    notesEn.push('Vowel harmony: front vowels (ä, e, i, ö, ü).');
  } else {
    notesFa.push('هماهنگی واکه‌ها: ترکیبی (در واژه‌های مرکب یا وام‌واژه‌ها رایج است).');
    notesEn.push('Vowel harmony: mixed (typical of compounds or loanwords).');
  }

  return { posFa, posEn, domainFa, domainEn, origin, usage, notesFa, notesEn, isLoanword, isCompound, syllableCount };
}

export const TURKMEN_ALPHABET = [
  { letter: 'a', upper: 'A', fa: 'آ / ا', ipa: '/ɑː, ɑ/', example: 'ata' },
  { letter: 'b', upper: 'B', fa: 'ب', ipa: '/b/', example: 'bagt' },
  { letter: 'ç', upper: 'Ç', fa: 'چ', ipa: '/tʃ/', example: 'çörek' },
  { letter: 'd', upper: 'D', fa: 'د', ipa: '/d/', example: 'dert' },
  { letter: 'e', upper: 'E', fa: 'اِ / ه', ipa: '/e/', example: 'ene' },
  { letter: 'ä', upper: 'Ä', fa: 'أ / ـَ', ipa: '/æː/', example: 'ätik' },
  { letter: 'f', upper: 'F', fa: 'ف', ipa: '/f/', example: 'fursat' },
  { letter: 'g', upper: 'G', fa: 'گ / غ', ipa: '/ɡ, ʁ/', example: 'gury' },
  { letter: 'h', upper: 'H', fa: 'ح / ه', ipa: '/h, x/', example: 'hakykat' },
  { letter: 'i', upper: 'I', fa: 'ای / ی', ipa: '/i/', example: 'iş' },
  { letter: 'j', upper: 'J', fa: 'ج', ipa: '/dʒ/', example: 'jem' },
  { letter: 'ž', upper: 'Ž', fa: 'ژ', ipa: '/ʒ/', example: 'žurnal' },
  { letter: 'k', upper: 'K', fa: 'ک / ق', ipa: '/k, q/', example: 'kitap' },
  { letter: 'l', upper: 'L', fa: 'ل', ipa: '/l/', example: 'laçyn' },
  { letter: 'm', upper: 'M', fa: 'م', ipa: '/m/', example: 'mele' },
  { letter: 'n', upper: 'N', fa: 'ن', ipa: '/n/', example: 'nal' },
  { letter: 'ň', upper: 'Ň', fa: 'نگ', ipa: '/ŋ/', example: 'deňiz' },
  { letter: 'o', upper: 'O', fa: 'اوْ / وْ', ipa: '/o/', example: 'ot' },
  { letter: 'ö', upper: 'Ö', fa: 'اؤ / ؤ', ipa: '/ø/', example: 'öý' },
  { letter: 'p', upper: 'P', fa: 'پ', ipa: '/p/', example: 'parta' },
  { letter: 'r', upper: 'R', fa: 'ر', ipa: '/r/', example: 'reňk' },
  { letter: 's', upper: 'S', fa: 'س', ipa: '/θ/', example: 'ses' },
  { letter: 'ş', upper: 'Ş', fa: 'ش', ipa: '/ʃ/', example: 'şäher' },
  { letter: 't', upper: 'T', fa: 'ت', ipa: '/t/', example: 'toprak' },
  { letter: 'u', upper: 'U', fa: 'او / و', ipa: '/u/', example: 'ugur' },
  { letter: 'ü', upper: 'Ü', fa: 'اوٚ / وٚ', ipa: '/y/', example: 'üzüm' },
  { letter: 'w', upper: 'W', fa: 'و', ipa: '/β, w/', example: 'watan' },
  { letter: 'y', upper: 'Y', fa: 'ای / ی (ستبر)', ipa: '/ɯ/', example: 'yşyk' },
  { letter: 'ý', upper: 'Ý', fa: 'ی', ipa: '/j/', example: 'ýanynda' },
  { letter: 'z', upper: 'Z', fa: 'ز', ipa: '/ð/', example: 'zähmet' },
] as const;
