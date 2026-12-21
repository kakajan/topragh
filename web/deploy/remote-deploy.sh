#!/usr/bin/env bash
set -euo pipefail
rm -rf /tmp/topragh-stage /tmp/topragh-seo-20261221.tar.gz /tmp/topragh.md /tmp/topragh-logo.svg /tmp/topragh-cover.png
mkdir -p /tmp/topragh-stage
tar -xzf /tmp/topragh-fast-20261221.tar.gz -C /tmp/topragh-stage

echo "=== Precompressing on server ==="
python3 - <<'PY'
import gzip, os, pathlib
root = pathlib.Path('/tmp/topragh-stage')
exts = {'.html', '.xml', '.json', '.js', '.css', '.svg', '.txt'}
count = raw = gz_total = 0
for dirpath, _, filenames in os.walk(root):
    for fn in filenames:
        if os.path.splitext(fn)[1] not in exts:
            continue
        p = os.path.join(dirpath, fn)
        data = open(p, 'rb').read()
        if len(data) < 512:
            continue
        gz = gzip.compress(data, compresslevel=6)
        if len(gz) < len(data):
            with open(p + '.gz', 'wb') as f:
                f.write(gz)
            count += 1
            raw += len(data)
            gz_total += len(gz)
print(f"compressed={count} rawMB={raw/1048576:.2f} gzMB={gz_total/1048576:.2f}")
PY

echo "=== Syncing to /home/topragh/public_html ==="
rsync -a --delete --exclude='.well-known' /tmp/topragh-stage/ /home/topragh/public_html/
chown -R topragh:topragh /home/topragh/public_html

echo "=== Installing Nginx configs ==="
cp /tmp/topragh-redirects.conf /etc/nginx/conf.d/topragh-redirects.conf
cp /tmp/topragh.ir.conf /etc/nginx/sites-available/topragh.ir.conf

if nginx -t; then
    systemctl reload nginx
    echo "NGINX_RELOAD_OK"
else
    echo "NGINX_TEST_FAILED_ROLLING_BACK"
    cp /root/backups/topragh-seo-20261221/topragh.ir.conf /etc/nginx/sites-available/topragh.ir.conf
    rm -f /etc/nginx/conf.d/topragh-redirects.conf
    nginx -t
    exit 1
fi

rm -rf /tmp/topragh-stage /tmp/topragh-fast-20261221.tar.gz /tmp/topragh-redirects.conf /tmp/topragh.ir.conf /tmp/precompress.mjs /tmp/topragh-deploy.sh
echo "DEPLOY_TOPRAGH_COMPLETE"
