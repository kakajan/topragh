#!/usr/bin/env node
/**
 * Pre-compress static assets (.html, .xml, .json, .js, .css, .svg) in dist/
 * with gzip level 9 so Nginx can serve them with zero CPU via gzip_static on.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliArgs = process.argv.slice(2);
const force = cliArgs.includes('--force');
const dirArg = cliArgs.find((a) => !a.startsWith('--'));
const distDir = dirArg ? path.resolve(process.cwd(), dirArg) : path.resolve(__dirname, '../dist');
const EXTS = new Set(['.html', '.xml', '.json', '.js', '.css', '.svg', '.txt']);

let count = 0;
let skipped = 0;
let rawTotal = 0;
let gzTotal = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile() && EXTS.has(path.extname(entry.name))) {
      const gzPath = `${full}.gz`;
      if (!force && fs.existsSync(gzPath)) {
        const srcStat = fs.statSync(full);
        const gzStat = fs.statSync(gzPath);
        if (gzStat.mtimeMs >= srcStat.mtimeMs) {
          skipped++;
          continue;
        }
      }
      const data = fs.readFileSync(full);
      if (data.length < 512) continue;
      const gz = zlib.gzipSync(data, { level: 9 });
      if (gz.length < data.length) {
        fs.writeFileSync(gzPath, gz);
        count++;
        rawTotal += data.length;
        gzTotal += gz.length;
      }
    }
  }
}

walk(distDir);
console.log(
  JSON.stringify({
    compressedFiles: count,
    skippedFresh: skipped,
    rawMB: +(rawTotal / 1048576).toFixed(2),
    gzMB: +(gzTotal / 1048576).toFixed(2),
    ratioPct: rawTotal ? +((1 - gzTotal / rawTotal) * 100).toFixed(1) : 0,
  }),
);
