/**
 * Turkmen Latin <-> Iranian Turkmen Perso-Arabic script converter,
 * pronunciation hints, and lightweight morphological analyzer.
 */
import type { DictEntry } from './types';

const BACK_VOWELS = new Set(['a', 'o', 'u', 'y']);
const VOWELS = new Set(['a', 'ä', 'e', 'i', 'o', 'ö', 'u', 'ü', 'y']);

function convertWordToArabic(word: string): string {
  const w = word.normalize('NFC').toLowerCase();
  if (!w) return '';
  let out = '';
  for (let i = 0; i < w.length; i++) {
    const ch = w[i] ?? '';
    const prev = i > 0 ? (w[i - 1] ?? '') : '';
    const next = i < w.length - 1 ? (w[i + 1] ?? '') : '';
    const isStart = i === 0;
    const isEnd = i === w.length - 1;
    const isBack = BACK_VOWELS.has(prev) || BACK_VOWELS.has(next);

    switch (ch) {
      case 'a':
        out += isStart ? 'آ' : 'ا';
        break;
      case 'ä':
        out += isStart ? 'أ' : 'ه‌';
        if (!isEnd && out.endsWith('ه‌')) out = out.slice(0, -1);
        break;
      case 'e':
        out += isStart ? 'اِ' : isEnd ? 'ه' : 'ی';
        break;
      case 'i':
        out += isStart ? 'ای' : 'ی';
        break;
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
    .split(/(\s+|-)/)
    .map((part) => (/^[\s-]+$/.test(part) ? part : convertWordToArabic(part)))
    .join('')
    .replace(/\u200c+/g, '\u200c');
}

export function persoArabicToLatin(input: string): string {
  const s = input
    .normalize('NFC')
    .replace(/نگ/g, 'ň')
    .replace(/اوْ/g, 'o')
    .replace(/اؤ/g, 'ö')
    .replace(/اوٚ/g, 'ü')
    .replace(/او/g, 'u')
    .replace(/ای/g, 'i')
    .replace(/اِ/g, 'e')
    .replace(/وْ/g, 'o')
    .replace(/وٚ/g, 'ü')
    .replace(/آ/g, 'a')
    .replace(/أ|إ/g, 'ä')
    .replace(/ا/g, 'a')
    .replace(/ب/g, 'b')
    .replace(/پ/g, 'p')
    .replace(/ت|ط/g, 't')
    .replace(/ث|س|ص/g, 's')
    .replace(/ج/g, 'j')
    .replace(/چ/g, 'ç')
    .replace(/ح|ه|ة/g, 'h')
    .replace(/خ/g, 'h')
    .replace(/د/g, 'd')
    .replace(/ذ|ز|ض|ظ/g, 'z')
    .replace(/ر/g, 'r')
    .replace(/ژ/g, 'ž')
    .replace(/ش/g, 'ş')
    .replace(/غ/g, 'g')
    .replace(/ق/g, 'g')
    .replace(/ف/g, 'f')
    .replace(/ک|ك/g, 'k')
    .replace(/گ/g, 'g')
    .replace(/ل/g, 'l')
    .replace(/م/g, 'm')
    .replace(/ن/g, 'n')
    .replace(/ؤ/g, 'ö')
    .replace(/و/g, 'w')
    .replace(/ی|ي/g, 'ý')
    .replace(/ئ/g, 'e');
  return s;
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

export interface MorphologyInfo {
  posFa: string;
  posEn: string;
  notesFa: string[];
  notesEn: string[];
  isLoanword: boolean;
  isCompound: boolean;
  syllableCount: number;
}

export function analyzeMorphology(entry: DictEntry): MorphologyInfo {
  const tk = entry.tk.toLowerCase().trim();
  const tags = entry.tags || [];
  const isLoanword = tags.includes('russian_loanword');
  const isCompound = tk.includes(' ') || tk.includes('-');
  const syllableCount = Math.max(1, [...tk].filter((c) => VOWELS.has(c)).length);
  const notesFa: string[] = [];
  const notesEn: string[] = [];

  let posFa = 'واژه / اسم یا صفت';
  let posEn = 'Lexical entry';

  if (tags.includes('verb') || /(mak|mek)$/.test(tk)) {
    posFa = 'مصدر فعل';
    posEn = 'Verb (infinitive)';
    if (tk.endsWith('mak')) {
      notesFa.push('با پسوند مصدری «-mak» ساخته شده است (آهنگ واکه‌های پسین/ستبر).');
      notesEn.push('Ends with the back-vowel infinitive suffix “-mak”.');
    } else if (tk.endsWith('mek')) {
      notesFa.push('با پسوند مصدری «-mek» ساخته شده است (آهنگ واکه‌های پیشین/نازک).');
      notesEn.push('Ends with the front-vowel infinitive suffix “-mek”.');
    }
  } else if (/(lyk|lik|luk|lük)$/.test(tk)) {
    posFa = 'اسم مصدر / اسم معنی';
    posEn = 'Abstract noun';
    notesFa.push('پسوند «-lyk/-lik/-luk/-lük» در ترکمنی اسم معنی یا ویژگی می‌سازد.');
    notesEn.push('The suffix “-lyk/-lik/-luk/-lük” forms abstract nouns in Turkmen.');
  } else if (/(syz|siz|suz|süz)$/.test(tk)) {
    posFa = 'صفت منفی (بی‌...)';
    posEn = 'Privative adjective (“without …”)';
    notesFa.push('پسوند «-syz/-siz» معادل پیشوند «بی‌/نا» در فارسی است.');
    notesEn.push('The suffix “-syz/-siz/-suz/-süz” corresponds to English “-less” or “un-”.');
  } else if (/(ly|li|lu|lü)$/.test(tk)) {
    posFa = 'صفت نسبی (با.../دارای...)';
    posEn = 'Adjective (“having / characterized by …”)';
    notesFa.push('پسوند «-ly/-li» صفت دارندگی می‌سازد.');
    notesEn.push('The suffix “-ly/-li/-lu/-lü” forms possessive/attributive adjectives.');
  } else if (/(çy|çi|jy|ji)$/.test(tk)) {
    posFa = 'اسم فاعل / شغل';
    posEn = 'Agent / occupational noun';
    notesFa.push('پسوند «-çy/-çi» (مانند «-چی» در فارسی) نام پیشه یا کنشگر می‌سازد.');
    notesEn.push('The suffix “-çy/-çi/-jy/-ji” denotes a practitioner or agent.');
  } else if (tags.includes('adjective')) {
    posFa = 'صفت';
    posEn = 'Adjective';
  } else if (tags.includes('noun')) {
    posFa = 'اسم';
    posEn = 'Noun';
  } else if (tags.includes('adverb')) {
    posFa = 'قید';
    posEn = 'Adverb';
  }

  if (isLoanword) {
    notesFa.push('این واژه به‌عنوان وام‌واژه روسی در فرهنگ ترکمنی ثبت شده است.');
    notesEn.push('Marked as a Russian loanword used in modern Turkmen.');
  }
  if (isCompound) {
    notesFa.push('یک ترکیب/عبارت چندبخشی در زبان ترکمنی است.');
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

  return { posFa, posEn, notesFa, notesEn, isLoanword, isCompound, syllableCount };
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
