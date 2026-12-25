import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '../public');

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

async function waitForPort(url, timeoutMs = 5000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test('PHP contribute.php end-to-end: challenge, anti-spam guards, sanitization, GitHub issue creation & dedup', async () => {
  const captured = [];
  let nextNum = 101;
  const mockGithub = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    captured.push({
      method: req.method,
      url: req.url,
      auth: req.headers.authorization,
      body: JSON.parse(raw || '{}'),
    });
    const num = nextNum++;
    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ number: num, html_url: `https://github.com/kakajan/topragh/issues/${num}` }));
  });
  const ghPort = await listen(mockGithub);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'topragh-contrib-test-'));
  const envFile = path.join(tmpDir, 'contribute.env');
  const stateDir = path.join(tmpDir, 'state');
  fs.writeFileSync(
    envFile,
    [
      'GITHUB_TOKEN=test_pat_12345',
      'GITHUB_REPO=kakajan/topragh',
      `GITHUB_API_BASE=http://127.0.0.1:${ghPort}`,
      'CONTRIBUTE_HMAC_SECRET=0123456789abcdef0123456789abcdef',
      `CONTRIBUTE_STATE_DIR=${stateDir}`,
      'CONTRIBUTE_ALLOWED_ORIGINS=https://topragh.ir,http://127.0.0.1',
      'CONTRIBUTE_MIN_DELAY_MS=250',
      'CONTRIBUTE_MAX_IP_HOURLY=3',
      'CONTRIBUTE_MAX_IP_DAILY=10',
      'CONTRIBUTE_MAX_GLOBAL_DAILY=20',
    ].join('\n'),
  );

  // Pick a free port for PHP built-in server
  const probe = http.createServer();
  const phpPort = await listen(probe);
  probe.close();

  const phpProc = spawn('php', ['-S', `127.0.0.1:${phpPort}`, '-t', publicDir], {
    env: { ...process.env, CONTRIBUTE_ENV_FILE: envFile },
    stdio: 'ignore',
  });

  const apiBase = `http://127.0.0.1:${phpPort}/api/contribute.php`;
  const getChallenge = async () => {
    const r = await fetch(`${apiBase}?action=challenge`);
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.ok(j.token);
    return j.token;
  };
  const post = (payload, headers = {}) =>
    fetch(apiBase, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://topragh.ir', ...headers },
      body: JSON.stringify(payload),
    });

  try {
    await waitForPort(`${apiBase}?action=challenge`);

    // 1. Reject disallowed Origin
    const badOrigin = await post({ type: 'new_word' }, { Origin: 'https://evil.example' });
    assert.equal(badOrigin.status, 403);

    // 2. Reject honeypot
    const tokHp = await getChallenge();
    const hpRes = await post({ type: 'new_word', challengeToken: tokHp, website: 'http://spam.bot', tk: 'test', fa: 'تست' });
    assert.equal(hpRes.status, 400);
    assert.equal((await hpRes.json()).code, 'spam_detected');

    // 3. Reject too-fast submission (< 250ms)
    const tokFast = await getChallenge();
    const fastRes = await post({ type: 'new_word', challengeToken: tokFast, tk: 'alma', fa: 'سیب' });
    assert.equal(fastRes.status, 400);
    assert.equal((await fastRes.json()).code, 'too_fast');

    // 4. Valid new_word submission (after delay) + mention & HTML sanitization
    const tok1 = await getChallenge();
    await new Promise((r) => setTimeout(r, 320));
    const okNew = await post({
      type: 'new_word',
      locale: 'fa',
      challengeToken: tok1,
      tk: 'gökçe',
      ar: 'گؤکچه',
      fa: 'سبزآبی <b>خوش‌رنگ</b> @kakajan',
      en: 'turquoise',
      pos: 'adjective',
      dialect: 'ترکمن‌صحرا',
      contributor: 'آمان',
    });
    assert.equal(okNew.status, 201);
    const okNewJson = await okNew.json();
    assert.equal(okNewJson.ok, true);
    assert.equal(okNewJson.issueNumber, 101);
    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, '/repos/kakajan/topragh/issues');
    assert.equal(captured[0].auth, 'Bearer test_pat_12345');
    assert.deepEqual(captured[0].body.labels, ['community-submission', 'new-word']);
    assert.match(captured[0].body.title, /\[واژه جدید\] gökçe/);
    assert.ok(!captured[0].body.body.includes('<b>'));
    assert.ok(!captured[0].body.body.includes('@kakajan'));
    assert.ok(captured[0].body.body.includes('@\u200Bkakajan'));

    // 5. Reject nonce replay
    const replayRes = await post({
      type: 'new_word',
      challengeToken: tok1,
      tk: 'başga',
      fa: 'دیگر',
    });
    assert.equal(replayRes.status, 400);
    assert.equal((await replayRes.json()).code, 'token_reused');

    // 6. Reject 24h duplicate submission and return original issue link
    const tokDup = await getChallenge();
    await new Promise((r) => setTimeout(r, 320));
    const dupRes = await post({
      type: 'new_word',
      challengeToken: tokDup,
      tk: 'gökçe',
      fa: 'سبزآبی <b>خوش‌رنگ</b> @kakajan',
      en: 'turquoise',
    });
    assert.equal(dupRes.status, 409);
    const dupJson = await dupRes.json();
    assert.equal(dupJson.code, 'duplicate_submission');
    assert.equal(dupJson.issueNumber, 101);

    // 7. Valid report submission on existing word
    const tok2 = await getChallenge();
    await new Promise((r) => setTimeout(r, 320));
    const okRep = await post({
      type: 'report',
      locale: 'fa',
      challengeToken: tok2,
      wordId: 'deniz',
      tk: 'deňiz',
      ar: 'دِنگیز',
      currentFa: 'دریا',
      currentEn: 'sea',
      reason: 'fa_meaning',
      suggestedFa: 'دریا، اقیانوس',
      note: 'در شعر کلاسیک به معنای اقیانوس هم آمده است.',
    });
    assert.equal(okRep.status, 201);
    assert.equal((await okRep.json()).issueNumber, 102);
    assert.equal(captured.length, 2);
    assert.deepEqual(captured[1].body.labels, ['community-submission', 'word-correction']);
    assert.ok(captured[1].body.body.includes('https://topragh.ir/w/deniz/'));
    assert.ok(captured[1].body.body.includes('"schema": "topragh.contribution.v1"'));

    // 8. Validate missing_fields & too_many_links
    const tok3 = await getChallenge();
    await new Promise((r) => setTimeout(r, 320));
    const missingRes = await post({ type: 'new_word', challengeToken: tok3, tk: 'söz' });
    assert.equal(missingRes.status, 422);
    assert.equal((await missingRes.json()).code, 'missing_fields');

    const linkSpam = await post({
      type: 'new_word',
      challengeToken: tok3,
      tk: 'spam',
      fa: 'https://a.test https://b.test https://c.test',
    });
    assert.equal(linkSpam.status, 422);
    assert.equal((await linkSpam.json()).code, 'too_many_links');

    // 9. Rate limit enforcement (CONTRIBUTE_MAX_IP_HOURLY=3; 2 succeeded, 3rd succeeds, 4th gets 429)
    const tok4 = await getChallenge();
    await new Promise((r) => setTimeout(r, 320));
    const ok3 = await post({ type: 'new_word', challengeToken: tok4, tk: 'ýagşy', fa: 'خوب' });
    assert.equal(ok3.status, 201);

    const tok5 = await getChallenge();
    await new Promise((r) => setTimeout(r, 320));
    const rl = await post({ type: 'new_word', challengeToken: tok5, tk: 'täze', fa: 'تازه' });
    assert.equal(rl.status, 429);
    assert.equal((await rl.json()).code, 'rate_limited');
  } finally {
    phpProc.kill();
    mockGithub.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
