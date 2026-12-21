import test from 'node:test';
import assert from 'node:assert/strict';
import { latinToPersoArabic, persoArabicToLatin } from '../src/lib/turkmenScript.ts';
import { foldTurkmen, normalizePersoArabic } from '../src/lib/normalize.ts';

const CASES = [
  ['jem', 'جِم', 'jem'],
  ['mekdep', 'مِکدِپ', 'mekdep'],
  ['çörek', 'چؤرِک', 'çörek'],
  ['ene', 'اِنه', 'ene'],
  ['mele', 'مِله', 'mele'],
  ['ses', 'سِس', 'ses'],
  ['sessiz', 'سِسسیز', 'sessiz'],
  ['dert', 'دِرت', 'dert'],
  ['kert', 'کِرت', 'kert'],
  ['bes', 'بِس', 'bes'],
  ['delil', 'دِلیل', 'delil'],
  ['deňiz', 'دِنگیز', 'deňiz'],
  ['meniň', 'مِنینگ', 'meniň'],
  ['daň', 'دانگ', 'daň'],
  ['reňk', 'رِنگک', 'reňk'],
  ['ata', 'آتا', 'ata'],
  ['alma', 'آلما', 'alma'],
  ['baba', 'بابا', 'baba'],
  ['bäş', 'بأش', 'bäş'],
  ['şäher', 'شأحِر', 'şäher'],
  ['ätik', 'أتیک', 'ätik'],
  ['salam', 'سالام', 'salam'],
  ['sag', 'ساغ', 'sag'],
  ['toprak', 'توْپراق', 'toprak'],
  ['gowy', 'غوْوی', 'gowi'],
  ['gök', 'گؤک', 'gök'],
  ['gün', 'گوٚن', 'gün'],
  ['göz', 'گؤز', 'göz'],
  ['öý', 'اؤی', 'öý'],
  ['üzüm', 'اوٚزوٚم', 'üzüm'],
  ['ugur', 'اوغور', 'ugur'],
  ['suw', 'سوو', 'suw'],
  ['watan', 'واتان', 'watan'],
  ['kitap', 'کیتاپ', 'kitap'],
  ['dost', 'دوْست', 'dost'],
  ['söýgi', 'سؤیگی', 'söýgi'],
  ['bagt', 'باغت', 'bagt'],
  ['ýyldyz', 'ییلدیز', 'ýildiz'],
  ['ýanynda', 'یانیندا', 'ýaninda'],
  ['žurnal', 'ژورنال', 'žurnal'],
];

test('latinToPersoArabic converts medial e to kasra (never long ی)', () => {
  for (const [lat, expected] of CASES) {
    assert.equal(latinToPersoArabic(lat), expected, `latinToPersoArabic(${lat})`);
  }
  assert.ok(!latinToPersoArabic('jem').includes('ی'), 'jem must not contain ی');
  assert.ok(!latinToPersoArabic('mekdep').includes('ی'), 'mekdep must not contain ی');
  assert.ok(!latinToPersoArabic('çörek').includes('ی'), 'çörek must not contain ی');
  assert.ok(!latinToPersoArabic('ene').includes('ی'), 'ene must not contain ی');
});

test('persoArabicToLatin round-trips 35+ Turkmen words accurately', () => {
  const exact = CASES.filter(([lat]) => !['gowy', 'ýyldyz', 'ýanynda'].includes(lat));
  for (const [lat, arab, round] of exact) {
    assert.equal(persoArabicToLatin(arab), round, `persoArabicToLatin(${arab}) from ${lat}`);
  }
  // Check Arabic variants (ي/ك/ة) and ZWNJ
  assert.equal(persoArabicToLatin('دنگيز'), 'dňiz');
  assert.equal(persoArabicToLatin('كيتاپ'), 'kitap');
  assert.equal(persoArabicToLatin('مِنینگ'), 'meniň');
  assert.equal(persoArabicToLatin('اِنه'), 'ene');
  assert.equal(persoArabicToLatin('توْپراق'), 'toprak');
  assert.equal(persoArabicToLatin('چؤرِک'), 'çörek');
  assert.equal(persoArabicToLatin('بأش'), 'bäş');
});

test('foldTurkmen folds ň and ý properly and normalizePersoArabic strips diacritics/ZWNJ', () => {
  assert.equal(foldTurkmen('deňiz'), 'deniz');
  assert.equal(foldTurkmen('ýanynda'), 'yanynda');
  assert.equal(foldTurkmen('çörek'), 'corek');
  assert.equal(normalizePersoArabic('توْپراق'), 'توپراق');
  assert.equal(normalizePersoArabic('چؤرِک'), 'چورک');
  assert.equal(normalizePersoArabic('كِتاب\u200cها'), 'کتاب ها');
  assert.equal(normalizePersoArabic('ي\u0650ك'), 'یک');
  assert.equal(latinToPersoArabic('Salam, meniň adym Toprak; nähili?'), 'سالام، مِنینگ آدیم توْپراق؛ نأحیلی؟');
  assert.equal(persoArabicToLatin('سالام، مِنینگ آدیم توْپراق؛ نأحیلی؟'), 'salam, meniň adim toprak; nähili?');
});
