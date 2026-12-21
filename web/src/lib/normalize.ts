const FOLD_MAP: Record<string, string> = {
  ä: 'a',
  ç: 'c',
  ň: 'n',
  ñ: 'n',
  ö: 'o',
  ş: 's',
  ü: 'u',
  ý: 'y',
  ÿ: 'y',
  ž: 'z',
};

/** Normalize Persian/Arabic variants and strip diacritics/ZWNJ for forgiving search. */
export function normalizePersoArabic(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u200c/g, ' ')
    .replace(/[يیى]/g, 'ی')
    .replace(/[كک]/g, 'ک')
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ی')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalize for search matching while preserving display separately. */
export function foldTurkmen(input: string): string {
  if (/[\u0600-\u06FF]/.test(input)) return normalizePersoArabic(input);
  const nfc = input.normalize('NFC').toLowerCase().trim();
  let out = '';
  for (const ch of nfc) {
    out += FOLD_MAP[ch] ?? ch;
  }
  return out.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function detectQueryLang(q: string): 'fa' | 'latin' {
  return /[\u0600-\u06FF]/.test(q) ? 'fa' : 'latin';
}

export const TURKMEN_LETTERS = [
  'a',
  'ä',
  'b',
  'c',
  'ç',
  'd',
  'e',
  'f',
  'g',
  'h',
  'i',
  'j',
  'k',
  'l',
  'm',
  'n',
  'ň',
  'o',
  'ö',
  'p',
  'q',
  'r',
  's',
  'ş',
  't',
  'u',
  'ü',
  'w',
  'y',
  'ý',
  'z',
  'ž',
] as const;
