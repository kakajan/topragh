import assert from 'node:assert/strict';
import test from 'node:test';

// Lightweight Node-native verification of pure logic using TS strip-types (Node 22+)
const { buildFilename, getSocialUrls } = await import('../src/lib/shareCard/shareActions.ts');
const { buildShareCaption, getCanonicalWordUrl, formatNumber } = await import('../src/lib/shareCard/renderer.ts');
const { CARD_FORMATS, CARD_FORMAT_LIST } = await import('../src/lib/shareCard/types.ts');
const { CARD_THEMES, CARD_THEME_LIST, CARD_PATTERN_LIST } = await import('../src/lib/shareCard/themes.ts');

test('buildFilename folds Turkmen diacritics safely into clean PNG filenames', () => {
  assert.equal(buildFilename('toprak', 'story', 'teke'), 'topragh-toprak-story-teke.png');
  assert.equal(buildFilename('deňiz', 'post', 'emerald'), 'topragh-deniz-post-emerald.png');
  assert.equal(buildFilename('Ertiriňiz haýyrly bolsun', 'square', 'sunset'), 'topragh-ertiriniz-hayyrly-bolsun-square-sunset.png');
  assert.equal(buildFilename('çörek / şöhrat', 'story', 'night'), 'topragh-corek-sohrat-story-night.png');
  assert.equal(buildFilename('   ', 'square', 'parchment'), 'topragh-word-square-parchment.png');
});

test('CARD_FORMATS expose standard social dimensions and safe margins', () => {
  assert.equal(CARD_FORMAT_LIST.length, 3);
  assert.equal(CARD_FORMATS.story.width, 1080);
  assert.equal(CARD_FORMATS.story.height, 1920);
  assert.ok(CARD_FORMATS.story.safeTop >= 200);
  assert.ok(CARD_FORMATS.story.safeBottom >= 240);
  assert.equal(CARD_FORMATS.post.width, 1080);
  assert.equal(CARD_FORMATS.post.height, 1350);
  assert.equal(CARD_FORMATS.square.width, 1080);
  assert.equal(CARD_FORMATS.square.height, 1080);
});

test('CARD_THEMES & CARD_PATTERN_LIST are complete and consistent', () => {
  assert.equal(CARD_THEME_LIST.length, 6);
  assert.equal(CARD_PATTERN_LIST.length, 4);
  for (const t of CARD_THEME_LIST) {
    assert.ok(CARD_THEMES[t.id], `Theme ${t.id} missing from map`);
    assert.equal(t.bgStops.length, 3);
    assert.ok(t.nameFa.length > 0 && t.nameEn.length > 0);
  }
});

test('buildShareCaption & getCanonicalWordUrl produce clean bilingual captions', () => {
  const word = {
    id: 'deňiz',
    tk: 'deňiz',
    ar: 'دِنگيز',
    fa: 'دریا',
    en: 'sea, ocean',
  };
  const faUrl = getCanonicalWordUrl(word, 'fa');
  assert.equal(faUrl, 'https://topragh.ir/w/de%C5%88iz/');
  const faCap = buildShareCaption(word, 'fa');
  assert.ok(faCap.includes('deňiz (دِنگيز)'));
  assert.ok(faCap.includes('دریا'));
  assert.ok(faCap.includes(faUrl));
  assert.ok(faCap.includes('#توپراق'));

  const enUrl = getCanonicalWordUrl(word, 'en');
  assert.equal(enUrl, 'https://topragh.ir/en/w/de%C5%88iz/');
  const enCap = buildShareCaption(word, 'en');
  assert.ok(enCap.includes('Meaning: sea, ocean'));
  assert.ok(enCap.includes('#Topragh'));
});

test('getSocialUrls encodes Telegram, WhatsApp, and X share intents safely', () => {
  const word = { id: 'toprak', tk: 'toprak', ar: 'توْپراق', fa: 'خاک', en: 'soil' };
  const urls = getSocialUrls(word, 'fa');
  assert.ok(urls.telegram.startsWith('https://t.me/share/url?url='));
  assert.ok(urls.whatsapp.startsWith('https://wa.me/?text='));
  assert.ok(urls.x.startsWith('https://twitter.com/intent/tweet?text='));
  assert.ok(decodeURIComponent(urls.telegram).includes('https://topragh.ir/w/toprak/'));
});

test('formatNumber uses Persian digits for fa locale', () => {
  assert.equal(formatNumber(2, 'fa'), '۲');
  assert.equal(formatNumber(2, 'en'), '2');
});
