#!/usr/bin/env node
/**
 * Topragh fast incremental / partial deploy (Windows-friendly, zero local rsync).
 *
 * Modes:
 *   node deploy/deploy-fast.mjs --hubs [--dry-run]     Build hub/tool pages only (~3s) & upload ONLY changed files.
 *   node deploy/deploy-fast.mjs --delta [--dry-run]    Diff full dist/ against server SHA-1 & upload ONLY changed files.
 *   node deploy/deploy-fast.mjs --paths p1,p2 [--dir dist-fast] [--dry-run]  Upload explicit files (+ .gz siblings).
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');

function loadConfig() {
  const envPath = path.join(__dirname, '.deploy.env');
  const env = {};
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i !== -1) env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
    }
  }
  return {
    sshTarget: env.SSH_HOST ? `${env.SSH_USERNAME || 'root'}@${env.SSH_HOST}` : 'aile',
    port: env.SSH_PORT || '',
    key: env.SSH_PRIVATE_KEY_PATH || '',
    remotePath: env.REMOTE_PUBLIC_HTML_PATH || '/home/topragh/public_html',
    owner: env.REMOTE_OWNER || 'topragh:topragh',
    siteUrl: env.SITE_URL || 'https://topragh.ir',
  };
}

function getArg(name) {
  const idx = process.argv.indexOf(name);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

function runChecked(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

function sha1File(full) {
  return crypto.createHash('sha1').update(fs.readFileSync(full)).digest('hex');
}

function walkFiles(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, base, out);
    else if (ent.isFile()) out.push(path.relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

function fetchRemoteHashes(cfg, relFiles) {
  const py = [
    'import sys,json,os,hashlib',
    `root=${JSON.stringify(cfg.remotePath)}`,
    'out={}',
    'for rel in json.load(sys.stdin):',
    '  p=os.path.join(root,rel)',
    '  if os.path.isfile(p):',
    '    h=hashlib.sha1()',
    '    with open(p,"rb") as f:',
    '      for c in iter(lambda:f.read(65536),b""): h.update(c)',
    '    out[rel]=h.hexdigest()',
    'print(json.dumps(out))',
  ].join('\n');
  const pyB64 = Buffer.from(py, 'utf8').toString('base64');
  const sshArgs = ['-o', 'BatchMode=yes'];
  if (cfg.port) sshArgs.push('-p', cfg.port);
  if (cfg.key) sshArgs.push('-i', cfg.key);
  sshArgs.push(cfg.sshTarget, `python3 -c "import base64;exec(base64.b64decode('${pyB64}').decode())"`);
  const res = spawnSync('ssh', sshArgs, {
    input: JSON.stringify(relFiles),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) {
    console.error(res.stderr || 'Remote hash check failed');
    process.exit(res.status ?? 1);
  }
  return JSON.parse(res.stdout);
}

function main() {
  const args = process.argv.slice(2);
  const hubs = args.includes('--hubs');
  const dryRun = args.includes('--dry-run');
  const pathsArg = getArg('--paths');
  const cfg = loadConfig();
  const outDirName = getArg('--dir') || (hubs ? 'dist-fast' : 'dist');
  const targetDir = path.resolve(webRoot, outDirName);

  if (hubs) {
    const t0 = Date.now();
    console.log(`> Fast hub build -> ${outDirName}/ (skipping word & browse pages)`);
    const astroEnv = { ...process.env, TOPRAGH_SKIP_WORDS: '1' };
    const astroBin = path.join(webRoot, 'node_modules', 'astro', 'bin', 'astro.mjs');
    runChecked(process.execPath, [astroBin, 'build', '--outDir', outDirName], { cwd: webRoot, env: astroEnv });
    console.log(`> Astro build done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    const t1 = Date.now();
    runChecked(process.execPath, ['scripts/precompress.mjs', targetDir], { cwd: webRoot });
    console.log(`> Precompress done in ${((Date.now() - t1) / 1000).toFixed(1)}s`);
  }

  if (!fs.existsSync(targetDir)) throw new Error(`Missing directory: ${targetDir}`);

  // Compare only non-.gz source files so gzip header/level differences never trigger false uploads.
  let sourceCandidates;
  if (pathsArg) {
    sourceCandidates = pathsArg
      .split(',')
      .map((s) => s.trim().replace(/\\/g, '/'))
      .filter((rel) => rel && !rel.endsWith('.gz') && fs.existsSync(path.join(targetDir, rel)));
  } else {
    sourceCandidates = walkFiles(targetDir).filter((rel) => !rel.endsWith('.gz'));
  }

  const tHash = Date.now();
  console.log(`> Comparing ${sourceCandidates.length} local files against ${cfg.sshTarget}:${cfg.remotePath}...`);
  const remoteHashes = fetchRemoteHashes(cfg, sourceCandidates);
  const changedSources = sourceCandidates.filter((rel) => remoteHashes[rel] !== sha1File(path.join(targetDir, rel)));
  console.log(`> Hash diff done in ${((Date.now() - tHash) / 1000).toFixed(1)}s`);

  const changed = [];
  for (const rel of changedSources) {
    changed.push(rel);
    if (fs.existsSync(path.join(targetDir, `${rel}.gz`))) changed.push(`${rel}.gz`);
  }

  if (!changed.length) {
    console.log('Nothing changed — server is already up to date.');
    return;
  }

  const totalBytes = changed.reduce((sum, rel) => sum + fs.statSync(path.join(targetDir, rel)).size, 0);
  console.log(`> Changed/new files: ${changed.length} (${(totalBytes / 1024).toFixed(1)} KB uncompressed)`);
  for (const rel of changed.slice(0, 30)) console.log(`  + ${rel}`);
  if (changed.length > 30) console.log(`  ... and ${changed.length - 30} more`);
  if (dryRun) return;

  const stamp = Date.now();
  const listFile = path.join(os.tmpdir(), `topragh-delta-${stamp}.txt`);
  const tarName = `topragh-delta-${stamp}.tar.gz`;
  const localTar = path.join(os.tmpdir(), tarName);
  fs.writeFileSync(listFile, `${changed.join('\n')}\n`, 'utf8');

  runChecked('tar', ['-czf', localTar, '-C', targetDir, '-T', listFile]);
  const tarKB = (fs.statSync(localTar).size / 1024).toFixed(1);
  console.log(`> Uploading ${tarName} (${tarKB} KB)...`);

  const scpArgs = [];
  if (cfg.port) scpArgs.push('-P', cfg.port);
  if (cfg.key) scpArgs.push('-i', cfg.key);
  scpArgs.push(localTar, `${cfg.sshTarget}:/tmp/${tarName}`);
  runChecked('scp', scpArgs);

  const sshArgs = ['-o', 'BatchMode=yes'];
  if (cfg.port) sshArgs.push('-p', cfg.port);
  if (cfg.key) sshArgs.push('-i', cfg.key);
  const remoteCmd = `tar --no-same-permissions -xzf /tmp/${tarName} -C ${cfg.remotePath} && (cd ${cfg.remotePath} && tar -tzf /tmp/${tarName} | xargs -d '\\n' -r sh -c 'chown ${cfg.owner} "$@" && chmod 644 "$@"' _) && rm -f /tmp/${tarName}`;
  sshArgs.push(cfg.sshTarget, remoteCmd);
  runChecked('ssh', sshArgs);

  fs.rmSync(listFile, { force: true });
  fs.rmSync(localTar, { force: true });
  console.log(`DONE: Deployed ${changed.length} file(s) (${tarKB} KB tarball). Verify: ${cfg.siteUrl}`);
}

main();
