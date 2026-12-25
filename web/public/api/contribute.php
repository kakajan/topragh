<?php
declare(strict_types=1);

/**
 * Topragh Community Contribution Endpoint
 * Creates structured GitHub Issues on kakajan/topragh for word corrections & new word proposals
 * without requiring visitors to have a GitHub account.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');

function topragh_json(int $status, array $payload): never {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function topragh_load_env(): array {
    $defaults = [
        'GITHUB_TOKEN' => '',
        'GITHUB_REPO' => 'kakajan/topragh',
        'GITHUB_API_BASE' => 'https://api.github.com',
        'CONTRIBUTE_HMAC_SECRET' => '',
        'CONTRIBUTE_STATE_DIR' => '/home/topragh/private/contribute-state',
        'CONTRIBUTE_ALLOWED_ORIGINS' => 'https://topragh.ir,https://www.topragh.ir,http://localhost:4321,http://127.0.0.1:4321',
        'CONTRIBUTE_MIN_DELAY_MS' => '2500',
        'CONTRIBUTE_MAX_IP_HOURLY' => '5',
        'CONTRIBUTE_MAX_IP_DAILY' => '15',
        'CONTRIBUTE_MAX_GLOBAL_DAILY' => '60',
        'CONTRIBUTE_DRY_RUN' => '0',
    ];

    $envFile = getenv('CONTRIBUTE_ENV_FILE') ?: '/home/topragh/private/contribute.env';
    $fileVars = [];
    if (is_file($envFile) && is_readable($envFile)) {
        $lines = @file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (is_array($lines)) {
            foreach ($lines as $line) {
                $t = trim($line);
                if ($t === '' || str_starts_with($t, '#')) continue;
                $eq = strpos($t, '=');
                if ($eq === false) continue;
                $k = trim(substr($t, 0, $eq));
                $v = trim(substr($t, $eq + 1));
                if (
                    (str_starts_with($v, '"') && str_ends_with($v, '"')) ||
                    (str_starts_with($v, "'") && str_ends_with($v, "'"))
                ) {
                    $v = substr($v, 1, -1);
                }
                $fileVars[$k] = $v;
            }
        }
    }

    $cfg = [];
    foreach ($defaults as $k => $def) {
        $ev = getenv($k);
        if ($ev !== false && $ev !== '') {
            $cfg[$k] = $ev;
        } elseif (isset($fileVars[$k]) && $fileVars[$k] !== '') {
            $cfg[$k] = $fileVars[$k];
        } else {
            $cfg[$k] = $def;
        }
    }
    return $cfg;
}

function topragh_client_ip(): string {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
    return filter_var($ip, FILTER_VALIDATE_IP) ? $ip : '0.0.0.0';
}

function topragh_ip_subnet_hash(string $ip, string $secret): string {
    if (str_contains($ip, ':')) {
        $parts = explode(':', $ip);
        $prefix = implode(':', array_slice($parts, 0, 4));
    } else {
        $parts = explode('.', $ip);
        $prefix = implode('.', array_slice($parts, 0, 3));
    }
    return substr(hash_hmac('sha256', $prefix, $secret), 0, 16);
}

function topragh_b64url_encode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function topragh_b64url_decode(string $data): string|false {
    $pad = strlen($data) % 4;
    if ($pad > 0) $data .= str_repeat('=', 4 - $pad);
    return base64_decode(strtr($data, '-_', '+/'), true);
}

function topragh_clean_text(mixed $val, int $maxLen, bool $multiline = false): string {
    if (!is_string($val)) return '';
    $s = str_replace("\0", '', $val);
    $s = strip_tags($s);
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s) ?? '';
    if ($multiline) {
        $s = str_replace(["\r\n", "\r"], "\n", $s);
        $s = preg_replace("/\n{3,}/", "\n\n", $s) ?? $s;
    } else {
        $s = preg_replace('/\s+/u', ' ', $s) ?? $s;
    }
    $s = trim($s);
    if (function_exists('mb_substr')) {
        return mb_substr($s, 0, $maxLen, 'UTF-8');
    }
    return substr($s, 0, $maxLen);
}

function topragh_safe_md(string $s): string {
    // Neutralize GitHub @mentions and fenced code escapes
    $s = preg_replace('/(?<![A-Za-z0-9._%+-])@([A-Za-z0-9-]{1,39})/', "@\u{200B}$1", $s) ?? $s;
    $s = str_replace('```', 'ʼʼʼ', $s);
    return $s;
}

function topragh_md_cell(string $s): string {
    $s = topragh_safe_md($s);
    $s = str_replace(['|', "\n"], ['\\|', ' '], $s);
    return $s === '' ? '—' : $s;
}

function topragh_ensure_state_dir(string $dir): string {
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    if (!is_dir($dir) || !is_writable($dir)) {
        $fallback = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'topragh-contribute-state';
        if (!is_dir($fallback)) @mkdir($fallback, 0700, true);
        return $fallback;
    }
    return $dir;
}

/**
 * Atomic file-locked anti-spam state check (replay nonce, rate limits, 24h dedup).
 * Returns ['ok' => true] or ['ok' => false, 'status' => int, 'code' => string, ...].
 */
function topragh_state_guard(
    string $stateDir,
    string $ipHash,
    string $nonce,
    string $dedupHash,
    int $maxIpHourly,
    int $maxIpDaily,
    int $maxGlobalDaily,
    bool $commit = false,
    ?array $issueMeta = null
): array {
    $dir = topragh_ensure_state_dir($stateDir);
    $file = $dir . DIRECTORY_SEPARATOR . 'guard.json';
    $fp = @fopen($file, 'c+');
    if (!$fp) {
        return ['ok' => true];
    }
    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        return ['ok' => true];
    }

    $now = time();
    $raw = stream_get_contents($fp);
    $data = is_string($raw) && $raw !== '' ? json_decode($raw, true) : null;
    if (!is_array($data)) {
        $data = ['nonces' => [], 'ips' => [], 'global' => [], 'dedup' => []];
    }

    // Prune stale records
    foreach (($data['nonces'] ?? []) as $n => $ts) {
        if ($now - (int)$ts > 3600) unset($data['nonces'][$n]);
    }
    $data['global'] = array_values(array_filter(
        $data['global'] ?? [],
        static fn($ts): bool => $now - (int)$ts < 86400
    ));
    foreach (($data['ips'] ?? []) as $k => $list) {
        $kept = array_values(array_filter((array)$list, static fn($ts): bool => $now - (int)$ts < 86400));
        if ($kept === []) unset($data['ips'][$k]);
        else $data['ips'][$k] = $kept;
    }
    foreach (($data['dedup'] ?? []) as $h => $entry) {
        $ts = is_array($entry) ? (int)($entry['ts'] ?? 0) : (int)$entry;
        if ($now - $ts > 86400) unset($data['dedup'][$h]);
    }

    $result = ['ok' => true];

    if (!$commit) {
        if (isset($data['nonces'][$nonce])) {
            $result = ['ok' => false, 'status' => 400, 'code' => 'token_reused'];
        } elseif (count($data['global']) >= $maxGlobalDaily) {
            $result = ['ok' => false, 'status' => 429, 'code' => 'global_limit', 'retryAfter' => 3600];
        } else {
            $ipList = $data['ips'][$ipHash] ?? [];
            $hourly = count(array_filter($ipList, static fn($ts): bool => $now - (int)$ts < 3600));
            if ($hourly >= $maxIpHourly) {
                $result = ['ok' => false, 'status' => 429, 'code' => 'rate_limited', 'retryAfter' => 1800];
            } elseif (count($ipList) >= $maxIpDaily) {
                $result = ['ok' => false, 'status' => 429, 'code' => 'rate_limited', 'retryAfter' => 3600];
            } elseif (isset($data['dedup'][$dedupHash])) {
                $prev = $data['dedup'][$dedupHash];
                $result = [
                    'ok' => false,
                    'status' => 409,
                    'code' => 'duplicate_submission',
                    'issueNumber' => is_array($prev) ? ($prev['issueNumber'] ?? null) : null,
                    'issueUrl' => is_array($prev) ? ($prev['issueUrl'] ?? null) : null,
                ];
            }
        }
    } else {
        $data['nonces'][$nonce] = $now;
        $data['global'][] = $now;
        $data['ips'][$ipHash][] = $now;
        $data['dedup'][$dedupHash] = [
            'ts' => $now,
            'issueNumber' => $issueMeta['issueNumber'] ?? null,
            'issueUrl' => $issueMeta['issueUrl'] ?? null,
        ];
        rewind($fp);
        ftruncate($fp, 0);
        fwrite($fp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        fflush($fp);
    }

    flock($fp, LOCK_UN);
    fclose($fp);
    return $result;
}

function topragh_github_create_issue(array $cfg, string $title, string $body, array $labels): array {
    $repo = trim($cfg['GITHUB_REPO']);
    $apiBase = rtrim($cfg['GITHUB_API_BASE'], '/');
    $url = "{$apiBase}/repos/{$repo}/issues";
    $payload = json_encode([
        'title' => $title,
        'body' => $body,
        'labels' => array_values($labels),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    $headers = [
        'Accept: application/vnd.github+json',
        'Authorization: Bearer ' . $cfg['GITHUB_TOKEN'],
        'Content-Type: application/json',
        'User-Agent: Topragh-Contribute/1.0 (+https://topragh.ir)',
        'X-GitHub-Api-Version: 2022-11-28',
    ];

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_TIMEOUT => 12,
        ]);
        $respBody = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        return ['status' => $status, 'body' => is_string($respBody) ? $respBody : '', 'error' => $err];
    }

    $ctx = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => implode("\r\n", $headers) . "\r\n",
            'content' => $payload,
            'timeout' => 12,
            'ignore_errors' => true,
        ],
    ]);
    $respBody = @file_get_contents($url, false, $ctx);
    $status = 0;
    if (isset($http_response_header) && is_array($http_response_header)) {
        foreach ($http_response_header as $h) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) {
                $status = (int)$m[1];
                break;
            }
        }
    }
    return ['status' => $status, 'body' => is_string($respBody) ? $respBody : '', 'error' => $respBody === false ? 'stream_error' : ''];
}

// --- Main Request Handler ---
$cfg = topragh_load_env();
$secret = $cfg['CONTRIBUTE_HMAC_SECRET'];
if ($secret === '' || str_starts_with($secret, 'REPLACE_')) {
    $secret = hash('sha256', __FILE__ . '|' . php_uname('n') . '|topragh-fallback');
}
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$clientIp = topragh_client_ip();
$ipHash = hash_hmac('sha256', $clientIp, $secret);
$subnetHash = topragh_ip_subnet_hash($clientIp, $secret);
$minDelayMs = max(0, (int)$cfg['CONTRIBUTE_MIN_DELAY_MS']);

if ($method === 'GET') {
    $action = $_GET['action'] ?? '';
    if ($action !== 'challenge') {
        topragh_json(400, ['ok' => false, 'code' => 'invalid_action']);
    }
    $issuedMs = (int)round(microtime(true) * 1000);
    $nonce = bin2hex(random_bytes(12));
    $body = topragh_b64url_encode(json_encode([
        'ts' => $issuedMs,
        'n' => $nonce,
        'ip' => $subnetHash,
    ], JSON_UNESCAPED_SLASHES));
    $sig = topragh_b64url_encode(hash_hmac('sha256', $body, $secret, true));
    topragh_json(200, [
        'ok' => true,
        'token' => $body . '.' . $sig,
        'issuedAt' => $issuedMs,
        'minDelayMs' => $minDelayMs,
    ]);
}

if ($method !== 'POST') {
    header('Allow: GET, POST');
    topragh_json(405, ['ok' => false, 'code' => 'method_not_allowed']);
}

// Same-origin verification when Origin header is present
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    $allowed = array_filter(array_map('trim', explode(',', $cfg['CONTRIBUTE_ALLOWED_ORIGINS'])));
    if ($allowed !== [] && !in_array($origin, $allowed, true)) {
        topragh_json(403, ['ok' => false, 'code' => 'forbidden_origin']);
    }
}

$rawBody = file_get_contents('php://input', false, null, 0, 16385);
if (!is_string($rawBody) || $rawBody === '' || strlen($rawBody) > 16384) {
    topragh_json(400, ['ok' => false, 'code' => 'invalid_payload']);
}
$input = json_decode($rawBody, true);
if (!is_array($input)) {
    topragh_json(400, ['ok' => false, 'code' => 'invalid_json']);
}

// 1. Honeypot check
$hp1 = topragh_clean_text($input['website'] ?? '', 100);
$hp2 = topragh_clean_text($input['company'] ?? '', 100);
if ($hp1 !== '' || $hp2 !== '') {
    topragh_json(400, ['ok' => false, 'code' => 'spam_detected']);
}

// 2. Signed challenge token + human fill time check
$token = is_string($input['challengeToken'] ?? null) ? trim($input['challengeToken']) : '';
$parts = explode('.', $token);
if (count($parts) !== 2) {
    topragh_json(400, ['ok' => false, 'code' => 'invalid_token']);
}
$expectedSig = topragh_b64url_encode(hash_hmac('sha256', $parts[0], $secret, true));
if (!hash_equals($expectedSig, $parts[1])) {
    topragh_json(400, ['ok' => false, 'code' => 'invalid_token']);
}
$tokJson = topragh_b64url_decode($parts[0]);
$tokData = is_string($tokJson) ? json_decode($tokJson, true) : null;
if (!is_array($tokData) || !isset($tokData['ts'], $tokData['n'], $tokData['ip'])) {
    topragh_json(400, ['ok' => false, 'code' => 'invalid_token']);
}
if (!hash_equals((string)$tokData['ip'], $subnetHash)) {
    topragh_json(400, ['ok' => false, 'code' => 'token_mismatch']);
}
$nowMs = (int)round(microtime(true) * 1000);
$elapsedMs = $nowMs - (int)$tokData['ts'];
if ($elapsedMs < $minDelayMs) {
    topragh_json(400, ['ok' => false, 'code' => 'too_fast']);
}
if ($elapsedMs > 1800000) {
    topragh_json(400, ['ok' => false, 'code' => 'token_expired']);
}
$nonce = (string)$tokData['n'];

// 3. Validate fields by submission type
$type = topragh_clean_text($input['type'] ?? '', 24);
$locale = ($input['locale'] ?? 'fa') === 'en' ? 'en' : 'fa';
$contributor = topragh_clean_text($input['contributor'] ?? '', 80);
$source = topragh_clean_text($input['source'] ?? '', 240);

$allTextConcat = '';
$title = '';
$bodyMd = '';
$labels = ['community-submission'];
$dedupSeed = '';

$REASON_LABELS = [
    'fa_meaning' => 'اصلاح معنی فارسی',
    'en_meaning' => 'اصلاح معنی انگلیسی',
    'tk_spelling' => 'غلط املایی ترکمنی',
    'ar_script' => 'نگارش فارسی-عربی',
    'missing_sense' => 'معنی جاافتاده / نکته گویشی',
    'other' => 'گزارش دیگر',
];

if ($type === 'report') {
    $wordId = topragh_clean_text($input['wordId'] ?? '', 120);
    $tk = topragh_clean_text($input['tk'] ?? '', 120);
    $ar = topragh_clean_text($input['ar'] ?? '', 140);
    $currentFa = topragh_clean_text($input['currentFa'] ?? '', 300);
    $currentEn = topragh_clean_text($input['currentEn'] ?? '', 300);
    $reason = topragh_clean_text($input['reason'] ?? 'fa_meaning', 40);
    if (!isset($REASON_LABELS[$reason])) $reason = 'other';

    $suggestedTk = topragh_clean_text($input['suggestedTk'] ?? '', 120);
    $suggestedAr = topragh_clean_text($input['suggestedAr'] ?? '', 140);
    $suggestedFa = topragh_clean_text($input['suggestedFa'] ?? '', 300);
    $suggestedEn = topragh_clean_text($input['suggestedEn'] ?? '', 300);
    $note = topragh_clean_text($input['note'] ?? '', 1200, true);

    if ($tk === '' || ($suggestedTk === '' && $suggestedAr === '' && $suggestedFa === '' && $suggestedEn === '' && $note === '')) {
        topragh_json(422, ['ok' => false, 'code' => 'missing_fields']);
    }

    $allTextConcat = implode(' ', [$tk, $suggestedTk, $suggestedAr, $suggestedFa, $suggestedEn, $note, $source, $contributor]);
    $reasonFa = $REASON_LABELS[$reason];
    $labels[] = 'word-correction';
    $title = sprintf('[اصلاح واژه] %s — %s', $tk, $reasonFa);
    $wordUrl = $wordId !== '' ? 'https://topragh.ir/w/' . rawurlencode($wordId) . '/' : 'https://topragh.ir/';

    $structured = array_filter([
        'schema' => 'topragh.contribution.v1',
        'type' => 'report',
        'word_id' => $wordId,
        'tk' => $tk,
        'ar' => $ar,
        'reason' => $reason,
        'current' => ['fa' => $currentFa, 'en' => $currentEn],
        'suggested' => array_filter([
            'tk' => $suggestedTk,
            'ar' => $suggestedAr,
            'fa' => $suggestedFa,
            'en' => $suggestedEn,
        ], static fn($v): bool => $v !== ''),
        'note' => $note,
        'source' => $source,
        'contributor' => $contributor,
        'locale' => $locale,
        'submitted_at' => gmdate('c'),
    ], static fn($v): bool => $v !== '' && $v !== []);

    $jsonBlock = topragh_safe_md(json_encode($structured, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    $bodyMd = "## گزارش اصلاح واژه\n\n"
        . "- **واژه (ترکمنی):** `" . topragh_safe_md($tk) . "`" . ($ar !== '' ? " (" . topragh_safe_md($ar) . ")" : '') . "\n"
        . ($wordId !== '' ? "- **صفحه در توپراق:** {$wordUrl}\n" : '')
        . "- **نوع گزارش:** {$reasonFa} (`{$reason}`)\n"
        . ($contributor !== '' ? "- **ارسال‌کننده:** " . topragh_safe_md($contributor) . "\n" : '')
        . ($source !== '' ? "- **منبع / شاهد:** " . topragh_safe_md($source) . "\n" : '')
        . "\n### مقایسهٔ مقدار فعلی و پیشنهادی\n\n"
        . "| فیلد | مقدار فعلی | پیشنهاد کاربر |\n"
        . "| --- | --- | --- |\n"
        . "| سرواژه ترکمنی | " . topragh_md_cell($tk) . " | " . topragh_md_cell($suggestedTk) . " |\n"
        . "| خط فارسی-عربی | " . topragh_md_cell($ar) . " | " . topragh_md_cell($suggestedAr) . " |\n"
        . "| معنی فارسی | " . topragh_md_cell($currentFa) . " | " . topragh_md_cell($suggestedFa) . " |\n"
        . "| معنی انگلیسی | " . topragh_md_cell($currentEn) . " | " . topragh_md_cell($suggestedEn) . " |\n"
        . ($note !== '' ? "\n### توضیحات تکمیلی\n\n" . topragh_safe_md($note) . "\n" : '')
        . "\n<details>\n<summary>دادهٔ ساختاریافته (JSON)</summary>\n\n```json\n{$jsonBlock}\n```\n</details>\n";

    $dedupSeed = strtolower(implode('|', ['report', $wordId, $tk, $reason, $suggestedTk, $suggestedFa, $suggestedEn, $note]));
} elseif ($type === 'new_word') {
    $tk = topragh_clean_text($input['tk'] ?? '', 120);
    $ar = topragh_clean_text($input['ar'] ?? '', 140);
    $fa = topragh_clean_text($input['fa'] ?? '', 300);
    $en = topragh_clean_text($input['en'] ?? '', 300);
    $pos = topragh_clean_text($input['pos'] ?? '', 40);
    $example = topragh_clean_text($input['example'] ?? '', 500, true);
    $dialect = topragh_clean_text($input['dialect'] ?? '', 120);
    $note = topragh_clean_text($input['note'] ?? '', 800, true);

    if ($tk === '' || ($fa === '' && $en === '')) {
        topragh_json(422, ['ok' => false, 'code' => 'missing_fields']);
    }

    $allTextConcat = implode(' ', [$tk, $ar, $fa, $en, $example, $dialect, $note, $source, $contributor]);
    $labels[] = 'new-word';
    $glossPreview = $fa !== '' ? $fa : $en;
    if (function_exists('mb_substr')) $glossPreview = mb_substr($glossPreview, 0, 48, 'UTF-8');
    $title = sprintf('[واژه جدید] %s — %s', $tk, $glossPreview);

    $structured = array_filter([
        'schema' => 'topragh.contribution.v1',
        'type' => 'new_word',
        'tk' => $tk,
        'ar' => $ar,
        'fa' => $fa,
        'en' => $en,
        'pos' => $pos,
        'example' => $example,
        'dialect' => $dialect,
        'note' => $note,
        'source' => $source,
        'contributor' => $contributor,
        'locale' => $locale,
        'submitted_at' => gmdate('c'),
    ], static fn($v): bool => $v !== '');

    $jsonBlock = topragh_safe_md(json_encode($structured, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    $bodyMd = "## پیشنهاد واژهٔ جدید\n\n"
        . "| فیلد | مقدار |\n"
        . "| --- | --- |\n"
        . "| سرواژه ترکمنی (لاتین) | `" . topragh_md_cell($tk) . "` |\n"
        . "| نگارش فارسی-عربی | " . topragh_md_cell($ar) . " |\n"
        . "| معنی فارسی | " . topragh_md_cell($fa) . " |\n"
        . "| معنی انگلیسی | " . topragh_md_cell($en) . " |\n"
        . ($pos !== '' ? "| نقش دستوری | " . topragh_md_cell($pos) . " |\n" : '')
        . ($dialect !== '' ? "| گویش / منطقه | " . topragh_md_cell($dialect) . " |\n" : '')
        . ($example !== '' ? "| جملهٔ مثال | " . topragh_md_cell($example) . " |\n" : '')
        . ($source !== '' ? "| منبع | " . topragh_md_cell($source) . " |\n" : '')
        . ($contributor !== '' ? "| ارسال‌کننده | " . topragh_md_cell($contributor) . " |\n" : '')
        . ($note !== '' ? "\n### توضیحات تکمیلی\n\n" . topragh_safe_md($note) . "\n" : '')
        . "\n<details>\n<summary>دادهٔ ساختاریافته (JSON)</summary>\n\n```json\n{$jsonBlock}\n```\n</details>\n";

    $dedupSeed = strtolower(implode('|', ['new_word', $tk, $fa, $en]));
} else {
    topragh_json(422, ['ok' => false, 'code' => 'invalid_type']);
}

// Block obvious link-spam payloads (> 2 URLs across all fields)
if (preg_match_all('#https?://#i', $allTextConcat) > 2) {
    topragh_json(422, ['ok' => false, 'code' => 'too_many_links']);
}

$dedupHash = hash('sha256', $dedupSeed);
$guard = topragh_state_guard(
    $cfg['CONTRIBUTE_STATE_DIR'],
    $ipHash,
    $nonce,
    $dedupHash,
    max(1, (int)$cfg['CONTRIBUTE_MAX_IP_HOURLY']),
    max(1, (int)$cfg['CONTRIBUTE_MAX_IP_DAILY']),
    max(1, (int)$cfg['CONTRIBUTE_MAX_GLOBAL_DAILY']),
    false
);
if (!$guard['ok']) {
    if (isset($guard['retryAfter'])) header('Retry-After: ' . (int)$guard['retryAfter']);
    topragh_json((int)$guard['status'], $guard);
}

if ($cfg['CONTRIBUTE_DRY_RUN'] === '1') {
    $fakeNum = random_int(9000, 9999);
    $fakeUrl = 'https://github.com/' . $cfg['GITHUB_REPO'] . '/issues/' . $fakeNum;
    topragh_state_guard($cfg['CONTRIBUTE_STATE_DIR'], $ipHash, $nonce, $dedupHash, 999, 999, 999, true, [
        'issueNumber' => $fakeNum,
        'issueUrl' => $fakeUrl,
    ]);
    topragh_json(201, ['ok' => true, 'issueNumber' => $fakeNum, 'issueUrl' => $fakeUrl, 'dryRun' => true]);
}

if ($cfg['GITHUB_TOKEN'] === '' || str_starts_with($cfg['GITHUB_TOKEN'], 'github_pat_REPLACE')) {
    topragh_json(503, ['ok' => false, 'code' => 'service_unconfigured']);
}

$gh = topragh_github_create_issue($cfg, $title, $bodyMd, $labels);
if ($gh['status'] < 200 || $gh['status'] >= 300) {
    error_log('[topragh-contribute] GitHub API error HTTP ' . $gh['status'] . ' ' . $gh['error']);
    topragh_json(502, ['ok' => false, 'code' => 'github_error']);
}

$ghData = json_decode($gh['body'], true);
$issueNumber = is_array($ghData) ? (int)($ghData['number'] ?? 0) : 0;
$issueUrl = is_array($ghData) ? (string)($ghData['html_url'] ?? '') : '';

topragh_state_guard(
    $cfg['CONTRIBUTE_STATE_DIR'],
    $ipHash,
    $nonce,
    $dedupHash,
    max(1, (int)$cfg['CONTRIBUTE_MAX_IP_HOURLY']),
    max(1, (int)$cfg['CONTRIBUTE_MAX_IP_DAILY']),
    max(1, (int)$cfg['CONTRIBUTE_MAX_GLOBAL_DAILY']),
    true,
    ['issueNumber' => $issueNumber, 'issueUrl' => $issueUrl]
);

topragh_json(201, [
    'ok' => true,
    'issueNumber' => $issueNumber,
    'issueUrl' => $issueUrl,
]);
