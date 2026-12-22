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

function sshOpts(cfg) {
  const args = ['-o', 'BatchMode=yes', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3'];
  if (cfg.port) args.push('-p', cfg.port);
  if (cfg.key) args.push('-i', cfg.key);
  return args;
}

function getRemoteFileSize(cfg, remoteFile) {
  const res = spawnSync('ssh', [...sshOpts(cfg), cfg.sshTarget, `stat -c %s '${remoteFile}' 2>/dev/null || echo 0`], {
    encoding: 'utf8',
  });
  if (res.status !== 0) return 0;
  const n = Number(res.stdout.trim());
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function uploadFileResumable(cfg, localFile, remoteFile) {
  const totalSize = fs.statSync(localFile).size;
  const fourMB = 4 * 1024 * 1024;
  if (totalSize <= fourMB) {
    const scpArgs = ['-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3'];
    if (cfg.port) scpArgs.push('-P', cfg.port);
    if (cfg.key) scpArgs.push('-i', cfg.key);
    scpArgs.push(localFile, `${cfg.sshTarget}:${remoteFile}`);
    runChecked('scp', scpArgs);
    return;
  }

  const localSha = crypto.createHash('sha256').update(fs.readFileSync(localFile)).digest('hex');
  const chunkSize = 2 * 1024 * 1024;
  const fd = fs.openSync(localFile, 'r');
  try {
    let offset = getRemoteFileSize(cfg, remoteFile);
    if (offset > totalSize) {
      spawnSync('ssh', [...sshOpts(cfg), cfg.sshTarget, `rm -f '${remoteFile}'`]);
      offset = 0;
    }
    const totalMB = (totalSize / 1048576).toFixed(2);
    while (offset < totalSize) {
      const len = Math.min(chunkSize, totalSize - offset);
      const buf = Buffer.allocUnsafe(len);
      fs.readSync(fd, buf, 0, len, offset);

      let ok = false;
      for (let attempt = 1; attempt <= 5; attempt++) {
        const remoteCmd = offset === 0 ? `cat > '${remoteFile}'` : `cat >> '${remoteFile}'`;
        const res = spawnSync('ssh', [...sshOpts(cfg), cfg.sshTarget, remoteCmd], {
          input: buf,
          maxBuffer: 1024 * 1024,
        });
        if (res.status === 0) {
          offset += len;
          console.log(`> Uploaded ${(offset / 1048576).toFixed(2)} / ${totalMB} MB`);
          ok = true;
          break;
        }
        console.warn(`> Chunk at ${offset} failed (attempt ${attempt}/5), re-syncing offset...`);
        const curRemote = getRemoteFileSize(cfg, remoteFile);
        if (curRemote !== offset && curRemote <= totalSize) {
          offset = curRemote;
          ok = true;
          break;
        }
      }
      if (!ok) {
        throw new Error(`Upload failed permanently at offset ${offset}/${totalSize}`);
      }
    }
  } finally {
    fs.closeSync(fd);
  }

  const shaRes = spawnSync('ssh', [...sshOpts(cfg), cfg.sshTarget, `sha256sum '${remoteFile}'`], {
    encoding: 'utf8',
  });
  const remoteSha = (shaRes.stdout || '').trim().split(/\s+/)[0];
  if (shaRes.status !== 0 || remoteSha !== localSha) {
    throw new Error(`SHA-256 mismatch! local=${localSha} remote=${remoteSha}`);
  }
  console.log(`> Upload verified (sha256=${localSha.slice(0, 12)}...)`);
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

  const recompressRemote = changedSources.length > 200;
  const changed = [];
  for (const rel of changedSources) {
    changed.push(rel);
    if (!recompressRemote && fs.existsSync(path.join(targetDir, `${rel}.gz`))) {
      changed.push(`${rel}.gz`);
    }
  }

  if (!changed.length) {
    console.log('Nothing changed — server is already up to date.');
    return;
  }

  const totalBytes = changed.reduce((sum, rel) => sum + fs.statSync(path.join(targetDir, rel)).size, 0);
  const modeNote = recompressRemote ? ' (raw only; remote parallel gzip -9)' : '';
  console.log(`> Changed/new files: ${changed.length} (${(totalBytes / 1024).toFixed(1)} KB uncompressed)${modeNote}`);
  for (const rel of changed.slice(0, 30)) console.log(`  + ${rel}`);
  if (changed.length > 30) console.log(`  ... and ${changed.length - 30} more`);
  if (dryRun) return;

  const stamp = Date.now();
  const listFile = path.join(os.tmpdir(), `topragh-delta-${stamp}.txt`);
  const useXz = recompressRemote;
  const tarExt = useXz ? 'tar.xz' : 'tar.gz';
  const tarName = `topragh-delta-${stamp}.${tarExt}`;
  const localTar = path.join(os.tmpdir(), tarName);
  fs.writeFileSync(listFile, `${changed.join('\n')}\n`, 'utf8');

  const tPack = Date.now();
  const pyBin = process.platform === 'win32' ? 'python' : 'python3';
  const packPy = [
    'import os,sys,tarfile',
    'tar_path,base_dir,list_path,use_xz=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4]=="1"',
    'n=0',
    'mode="w:xz" if use_xz else "w:gz"',
    'kw={"preset":3} if use_xz else {"compresslevel":6}',
    'with open(list_path,"r",encoding="utf-8") as fh, tarfile.open(tar_path,mode,format=tarfile.PAX_FORMAT,**kw) as tf:',
    '    for line in fh:',
    '        rel=line.rstrip("\\r\\n")',
    '        if not rel: continue',
    '        tf.add(os.path.join(base_dir,rel),arcname=rel,recursive=False)',
    '        n+=1',
    'print(f"packed={n}")',
  ].join('\n');
  runChecked(pyBin, ['-c', packPy, localTar, targetDir, listFile, useXz ? '1' : '0']);
  const tarMB = (fs.statSync(localTar).size / 1048576).toFixed(2);
  console.log(`> Packed ${tarName} (${tarMB} MB) in ${((Date.now() - tPack) / 1000).toFixed(1)}s`);

  const remoteTar = `/tmp/${tarName}`;
  uploadFileResumable(cfg, localTar, remoteTar);

  const remotePostPy = [
    'import concurrent.futures,gzip,grp,os,pwd,sys,tarfile',
    'tar_path,root,owner,recomp=sys.argv[1],os.path.abspath(sys.argv[2]),sys.argv[3],sys.argv[4]=="1"',
    'user,group=owner.split(":",1)',
    'uid=pwd.getpwnam(user).pw_uid',
    'gid=grp.getgrnam(group).gr_gid',
    'EXTS={".html",".xml",".json",".js",".css",".svg",".txt"}',
    'files=[]; dirs=set()',
    'with tarfile.open(tar_path,"r:*") as tf:',
    '    for m in tf.getmembers():',
    '        rel=m.name.lstrip("./")',
    '        if not rel: continue',
    '        full=os.path.abspath(os.path.join(root,rel))',
    '        if not full.startswith(root+os.sep): continue',
    '        if m.isdir():',
    '            dirs.add(full)',
    '        elif m.isfile():',
    '            files.append(full)',
    '            p=os.path.dirname(full)',
    '            while p.startswith(root+os.sep):',
    '                if p in dirs: break',
    '                dirs.add(p); p=os.path.dirname(p)',
    'for d in dirs:',
    '    if os.path.isdir(d): os.chown(d,uid,gid); os.chmod(d,0o755)',
    'for f in files:',
    '    if os.path.isfile(f): os.chown(f,uid,gid); os.chmod(f,0o644)',
    'def gz_one(f):',
    '    try:',
    '        raw=open(f,"rb").read()',
    '        if len(raw)<512: return 0',
    '        comp=gzip.compress(raw,compresslevel=9,mtime=0)',
    '        if len(comp)<len(raw):',
    '            g=f+".gz"',
    '            tmp=g+".tmp"',
    '            with open(tmp,"wb") as out: out.write(comp)',
    '            os.chown(tmp,uid,gid); os.chmod(tmp,0o644); os.replace(tmp,g)',
    '            return 1',
    '    except Exception:',
    '        return 0',
    '    return 0',
    'gz_count=0',
    'if recomp:',
    '    targets=[f for f in files if os.path.splitext(f)[1] in EXTS and os.path.isfile(f)]',
    '    with concurrent.futures.ThreadPoolExecutor(max_workers=min(8,os.cpu_count() or 4)) as ex:',
    '        gz_count=sum(ex.map(gz_one,targets))',
    'os.unlink(tar_path)',
    'print(f"remote_ok files={len(files)} dirs={len(dirs)} gz={gz_count}")',
  ].join('\n');
  const postB64 = Buffer.from(remotePostPy, 'utf8').toString('base64');

  const extractFlag = useXz ? '-xJf' : '-xzf';
  const remoteCmd = `tar --no-same-permissions ${extractFlag} '${remoteTar}' -C ${cfg.remotePath} && printf '%s' ${postB64} | base64 -d | python3 - '${remoteTar}' ${cfg.remotePath} ${cfg.owner} ${recompressRemote ? '1' : '0'}`;
  runChecked('ssh', [...sshOpts(cfg), cfg.sshTarget, remoteCmd]);

  fs.rmSync(listFile, { force: true });
  fs.rmSync(localTar, { force: true });
  console.log(`DONE: Deployed ${changed.length} file(s) (${tarMB} MB tarball). Verify: ${cfg.siteUrl}`);
}

main();
