import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGitHubFallbackUrl,
  classifyPrefillQuery,
  mapApiError,
  validateNewWordDraft,
  validateReportDraft,
} from '../src/lib/contribute.ts';

test('classifyPrefillQuery routes Turkmen, Persian, and Latin queries cleanly', () => {
  assert.deepEqual(classifyPrefillQuery('deňiz'), { tk: 'deňiz', fa: '', en: '' });
  assert.deepEqual(classifyPrefillQuery('دریا'), { tk: '', fa: 'دریا', en: '' });
  assert.deepEqual(classifyPrefillQuery('toprak'), { tk: 'toprak', fa: '', en: '' });
  assert.deepEqual(classifyPrefillQuery('   '), { tk: '', fa: '', en: '' });
});

test('validateNewWordDraft requires Turkmen headword and at least Persian or English meaning', () => {
  const base = { tk: '', ar: '', fa: '', en: '', pos: '', example: '', dialect: '', note: '', source: '', contributor: '' };
  assert.ok(validateNewWordDraft(base, 'fa'));
  assert.ok(validateNewWordDraft({ ...base, tk: 'gökçe' }, 'fa'));
  assert.equal(validateNewWordDraft({ ...base, tk: 'gökçe', fa: 'سبزآبی' }, 'fa'), null);
  assert.equal(validateNewWordDraft({ ...base, tk: 'gökçe', en: 'turquoise' }, 'en'), null);
  assert.equal(validateNewWordDraft({ ...base, ar: 'گؤکچه', fa: 'سبزآبی' }, 'fa'), null);
});

test('validateReportDraft requires target word and at least one change or note', () => {
  const base = {
    wordId: 'deniz',
    tk: 'deňiz',
    ar: 'دِنگیز',
    currentFa: 'دریا',
    currentEn: 'sea',
    reason: 'fa_meaning',
    suggestedTk: '',
    suggestedAr: '',
    suggestedFa: '',
    suggestedEn: '',
    note: '',
    source: '',
    contributor: '',
  };
  assert.ok(validateReportDraft({ ...base, tk: '' }, 'fa'));
  assert.ok(validateReportDraft(base, 'fa'));
  assert.equal(validateReportDraft({ ...base, suggestedFa: 'دریا، اقیانوس' }, 'fa'), null);
  assert.equal(validateReportDraft({ ...base, note: 'نکته گویشی' }, 'en'), null);
});

test('buildGitHubFallbackUrl generates properly labeled GitHub issue URLs', () => {
  const repUrl = buildGitHubFallbackUrl('report', {
    wordId: 'deniz',
    tk: 'deňiz',
    ar: 'دِنگیز',
    currentFa: 'دریا',
    currentEn: 'sea',
    reason: 'fa_meaning',
    suggestedTk: '',
    suggestedAr: '',
    suggestedFa: 'دریا، اقیانوس',
    suggestedEn: '',
    note: 'معنی دقیق‌تر',
    source: '',
    contributor: 'آمان',
  });
  assert.ok(repUrl.startsWith('https://github.com/kakajan/topragh/issues/new?'));
  const repParams = new URL(repUrl).searchParams;
  assert.equal(repParams.get('labels'), 'community-submission,word-correction');
  assert.match(repParams.get('title') || '', /deňiz/);
  assert.match(repParams.get('body') || '', /https:\/\/topragh\.ir\/w\/deniz\//);

  const newUrl = buildGitHubFallbackUrl('new_word', {
    tk: 'gökçe',
    ar: 'گؤکچه',
    fa: 'سبزآبی',
    en: 'turquoise',
    pos: 'adjective',
    example: '',
    dialect: 'ترکمن‌صحرا',
    note: '',
    source: '',
    contributor: '',
  });
  const newParams = new URL(newUrl).searchParams;
  assert.equal(newParams.get('labels'), 'community-submission,new-word');
  assert.match(newParams.get('title') || '', /gökçe/);
  assert.match(newParams.get('body') || '', /سبزآبی/);
});

test('mapApiError returns localized human-friendly messages', () => {
  assert.match(mapApiError('rate_limited', 'fa'), /حد مجاز/);
  assert.match(mapApiError('rate_limited', 'en'), /limit reached/i);
  assert.match(mapApiError('duplicate_submission', 'fa'), /قبلاً ثبت شده/);
  assert.match(mapApiError('service_unconfigured', 'en'), /GitHub/i);
});
