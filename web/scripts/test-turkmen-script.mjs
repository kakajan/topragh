import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMorphology, latinToPersoArabic, persoArabicToLatin } from '../src/lib/turkmenScript.ts';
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

test('analyzeMorphology respects verified POS and avoids false suffix claims', () => {
  const mk = (id, tk, pos, extra = {}) => ({
    id, tk, letter: tk[0], en: '', fa: '', fa_status: 'reviewed', senses: [], tags: [], pos, ...extra,
  });

  const balyk = analyzeMorphology(mk('balyk', 'balyk', 'noun'));
  assert.equal(balyk.posFa, 'اسم');
  assert.ok(!balyk.notesFa.some((n) => n.includes('-lyk')), 'balyk must not claim -lyk abstract suffix');

  const komek = analyzeMorphology(mk('kömek', 'kömek', 'noun'));
  assert.equal(komek.posFa, 'اسم');
  assert.ok(!komek.notesFa.some((n) => n.includes('-mek')), 'kömek must not claim -mek infinitive suffix');

  const damak = analyzeMorphology(mk('damak', 'damak', 'noun'));
  assert.equal(damak.posFa, 'اسم');
  assert.ok(!damak.notesFa.some((n) => n.includes('-mak')), 'damak must not claim -mak infinitive suffix');

  const tokmak = analyzeMorphology(mk('tokmak', 'tokmak', 'noun'));
  assert.equal(tokmak.posFa, 'اسم');
  assert.ok(!tokmak.notesFa.some((n) => n.includes('-mak')), 'tokmak must not claim -mak infinitive suffix');

  const elli = analyzeMorphology(mk('elli', 'elli', 'numeral'));
  assert.equal(elli.posFa, 'عدد');
  assert.ok(!elli.notesFa.some((n) => n.includes('-ly/-li')), 'elli must not claim -ly/-li adjective suffix');

  const yaly = analyzeMorphology(mk('ýaly', 'ýaly', 'postposition'));
  assert.equal(yaly.posFa, 'پسین‌واژه (حرف اضافه پسین)');
  assert.ok(!yaly.notesFa.some((n) => n.includes('-ly/-li')), 'ýaly must not claim -ly/-li adjective suffix');

  const barmak = analyzeMorphology(mk('barmak', 'barmak', 'multi', { pos_list: ['noun', 'verb'] }));
  assert.equal(barmak.posFa, 'اسم / فعل (مصدر)');
  assert.ok(barmak.notesFa.some((n) => n.includes('-mak')), 'barmak has verb sense so -mak note is valid');

  const affiks = analyzeMorphology(mk('affiks', 'affiks', 'noun', {
    tags: ['russian_loanword'], origin: 'russian', usage: 'turkmenistan_standard', domain: 'grammar', native_equivalent: 'goşulma',
  }));
  assert.equal(affiks.posFa, 'اسم');
  assert.equal(affiks.domainFa, 'دستور زبان');
  assert.ok(affiks.isLoanword);
  assert.ok(affiks.notesFa.some((n) => n.includes('ترکمنستان')));

  const bagtly = analyzeMorphology(mk('bagtly', 'bagtly', 'adjective'));
  assert.ok(bagtly.notesFa.some((n) => n.includes('-ly/-li')), 'bagtly should note -ly/-li suffix');

  const sessiz = analyzeMorphology(mk('sessiz', 'sessiz', 'adjective'));
  assert.ok(sessiz.notesFa.some((n) => n.includes('-syz/-siz')), 'sessiz should note -syz/-siz suffix');

  const isci = analyzeMorphology(mk('işçi', 'işçi', 'noun'));
  assert.ok(isci.notesFa.some((n) => n.includes('-çy/-çi')), 'işçi should note -çy/-çi suffix');
});
