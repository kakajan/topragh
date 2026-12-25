#!/usr/bin/env node
/**
 * Build MiniSearch JSON index, by-letter chunks, and RFC 3986 percent-encoded sitemaps.
 * Prioritizes hubs & richest entries; excludes noindex EN stubs from sitemaps and hreflang.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MiniSearch from 'minisearch';
import { latinToPersoArabic } from '../src/lib/turkmenScript.ts';
import { normalizePersoArabic } from '../src/lib/normalize.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const webRoot = path.resolve(__dirname, '..');
const canonDir = path.join(root, 'data/canonical');
const publicDir = path.join(webRoot, 'public');
const outDir = path.join(publicDir, 'data');
const lettersDir = path.join(outDir, 'letters');

const FOLD = { ä: 'a', ç: 'c', ň: 'n', ñ: 'n', ö: 'o', ş: 's', ü: 'u', ý: 'y', ÿ: 'y', ž: 'z' };
const POPULAR_IDS = new Set([
  'jem', 'sessiz', 'gury', 'meslik', 'mele', 'bes', 'tüm', 'ata',
  'dert', 'jahan', 'ses', 'kert', 'nal', 'ýaýratmak', 'sersag',
  'ýadadýan', 'delil', 'ýanynda', 'parta', 'sapak', 'ýeňlemek',
  'salam', 'sag-bol-aýtmak', 'suw', 'çörek', 'öý', 'kitap', 'mekdep', 'watan',
  'ene', 'gün', 'aý', 'ýyldyz', 'toprak', 'dost', 'söýgi', 'bagt',
]);

function foldTurkmen(input) {
  const nfc = input.normalize('NFC').toLowerCase().trim();
  let out = '';
  for (const ch of nfc) out += FOLD[ch] ?? ch;
  return out.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function isEnIndexable(e) {
  if (POPULAR_IDS.has(e.id)) return true;
  if ((e.senses?.length || 0) >= 2) return true;
  return (e.en || '').trim().split(/\s+/).filter(Boolean).length >= 3;
}

function richnessScore(e) {
  let score = 0;
  if (POPULAR_IDS.has(e.id)) score += 1000;
  score += (e.senses?.length || 0) * 20;
  score += Math.min(20, (e.en || '').trim().split(/\s+/).length * 2);
  score += Math.min(20, (e.fa || '').trim().split(/\s+/).length * 2);
  if (e.fa_status === 'reviewed') score += 50;
  return score;
}

// Clean stale letters & sitemaps
if (fs.existsSync(lettersDir)) fs.rmSync(lettersDir, { recursive: true, force: true });
fs.mkdirSync(lettersDir, { recursive: true });
for (const f of fs.readdirSync(publicDir)) {
  if (/^sitemap-.*\.xml$/.test(f)) fs.unlinkSync(path.join(publicDir, f));
}
const staleLite = path.join(outDir, 'entries-lite.json');
if (fs.existsSync(staleLite)) fs.unlinkSync(staleLite);

const entriesPath = fs.existsSync(path.join(canonDir, 'entries.json'))
  ? path.join(canonDir, 'entries.json')
  : path.join(canonDir, 'entries.en.json');
const entries = JSON.parse(fs.readFileSync(entriesPath, 'utf8'));
console.log(`source=${entriesPath} count=${entries.length}`);

// Search index — indexes normalized Perso-Arabic script (tkArab) and normalized fa while storing originals!
const mini = new MiniSearch({
  fields: ['tk', 'tkFold', 'tkArab', 'en', 'fa'],
  storeFields: ['tk', 'en', 'fa', 'letter', 'rv'],
  searchOptions: { boost: { tk: 4, tkFold: 3, tkArab: 3, fa: 2, en: 2 }, prefix: true, fuzzy: 0.15 },
});
const indexDocs = entries.map((e) => ({
  id: e.id,
  tk: e.tk,
  tkFold: foldTurkmen(e.tk),
  tkArab: normalizePersoArabic(latinToPersoArabic(e.tk)),
  en: e.en || '',
  fa: normalizePersoArabic(e.fa || ''),
  letter: e.letter,
  rv: e.fa_status === 'reviewed' ? 1 : 0,
}));
const storeById = new Map(entries.map((e) => [e.id, e]));
mini.addAll(indexDocs);
// Restore original display Persian text inside stored fields (not tokenized text)
for (const [shortId, raw] of mini._storedFields.entries()) {
  const docId = mini._documentIds.get(shortId);
  const orig = docId ? storeById.get(docId) : undefined;
  if (orig) raw.fa = orig.fa || '';
}
fs.writeFileSync(path.join(outDir, 'search-index.json'), JSON.stringify(mini), 'utf8');

// Letter chunks
const byLetter = new Map();
for (const e of entries) {
  const L = (e.letter || '?').normalize('NFC');
  if (!byLetter.has(L)) byLetter.set(L, []);
  byLetter.get(L).push({ id: e.id, tk: e.tk, en: e.en, fa: e.fa, fa_status: e.fa_status });
}
const letterIndex = [...byLetter.entries()]
  .sort((a, b) => a[0].localeCompare(b[0], 'tr'))
  .map(([letter, items]) => ({ letter, count: items.length }));
fs.writeFileSync(path.join(outDir, 'letters.json'), JSON.stringify(letterIndex), 'utf8');
for (const [letter, items] of byLetter) {
  fs.writeFileSync(path.join(lettersDir, `${letter}.json`), JSON.stringify(items), 'utf8');
}

// Sitemaps — RFC 3986 percent-encoded to match canonical & hreflang 100%
const site = 'https://topragh.ir';
const lastmod = new Date().toISOString().slice(0, 10);
const encUrl = (p) => new URL(p, site).toString();
const xmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function urlBlock(loc, faUrl = null, enUrl = null) {
  const links =
    faUrl && enUrl
      ? `\n    <xhtml:link rel="alternate" hreflang="fa" href="${xmlEsc(faUrl)}"/>\n    <xhtml:link rel="alternate" hreflang="en" href="${xmlEsc(enUrl)}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEsc(faUrl)}"/>`
      : '';
  return `  <url>\n    <loc>${xmlEsc(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>${links}\n  </url>`;
}
const urlset = (blocks) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${blocks.join('\n')}\n</urlset>\n`;

// 1. sitemap-hubs.xml
const staticPairs = [
  ['/', '/en/'],
  ['/browse/', '/en/browse/'],
  ['/alphabet/', '/en/alphabet/'],
  ['/converter/', '/en/converter/'],
  ['/phrases/', '/en/phrases/'],
  ['/loanwords/', '/en/loanwords/'],
  ['/about/', '/en/about/'],
  ['/app/', '/en/app/'],
  ['/contribute/', '/en/contribute/'],
  ['/privacy/', '/en/privacy/'],
];
const hubBlocks = [];
for (const [faP, enP] of staticPairs) {
  const faU = encUrl(faP);
  const enU = encUrl(enP);
  hubBlocks.push(urlBlock(faU, faU, enU), urlBlock(enU, faU, enU));
}
const PAGE_SIZE = 120;
for (const { letter, count } of letterIndex) {
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  for (let p = 1; p <= totalPages; p++) {
    const suffix = p === 1 ? '' : `${p}/`;
    const faU = encUrl(`/browse/${letter}/${suffix}`);
    const enU = encUrl(`/en/browse/${letter}/${suffix}`);
    hubBlocks.push(urlBlock(faU, faU, enU), urlBlock(enU, faU, enU));
  }
}
fs.writeFileSync(path.join(publicDir, 'sitemap-hubs.xml'), urlset(hubBlocks), 'utf8');

// 2. Prioritized FA entries
const sortedFa = [...entries].sort((a, b) => richnessScore(b) - richnessScore(a));
const chunkSize = 4000;
const sitemapFiles = ['sitemap-hubs.xml'];
for (let i = 0; i < sortedFa.length; i += chunkSize) {
  const n = Math.floor(i / chunkSize) + 1;
  const name = `sitemap-entries-fa-${n}.xml`;
  const blocks = sortedFa.slice(i, i + chunkSize).map((e) => {
    const faU = encUrl(`/w/${e.id}/`);
    const enU = isEnIndexable(e) ? encUrl(`/en/w/${e.id}/`) : null;
    return urlBlock(faU, enU ? faU : null, enU);
  });
  fs.writeFileSync(path.join(publicDir, name), urlset(blocks), 'utf8');
  sitemapFiles.push(name);
}

// 3. Indexable enriched EN entries only
const sortedEn = sortedFa.filter(isEnIndexable);
for (let i = 0; i < sortedEn.length; i += chunkSize) {
  const n = Math.floor(i / chunkSize) + 1;
  const name = `sitemap-entries-en-${n}.xml`;
  const blocks = sortedEn.slice(i, i + chunkSize).map((e) => {
    const faU = encUrl(`/w/${e.id}/`);
    const enU = encUrl(`/en/w/${e.id}/`);
    return urlBlock(enU, faU, enU);
  });
  fs.writeFileSync(path.join(publicDir, name), urlset(blocks), 'utf8');
  sitemapFiles.push(name);
}

const indexXml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapFiles
  .map((f) => `  <sitemap><loc>${site}/${f}</loc><lastmod>${lastmod}</lastmod></sitemap>`)
  .join('\n')}\n</sitemapindex>\n`;
fs.writeFileSync(path.join(publicDir, 'sitemap-index.xml'), indexXml, 'utf8');

console.log(
  JSON.stringify({
    entries: entries.length,
    enIndexable: sortedEn.length,
    hubUrls: hubBlocks.length,
    letters: letterIndex.length,
    indexBytes: fs.statSync(path.join(outDir, 'search-index.json')).size,
    sitemaps: sitemapFiles,
  }),
);
