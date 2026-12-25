// @ts-check
import { defineConfig } from 'astro/config';
import vue from '@astrojs/vue';

/** Dev-only middleware so /api/contribute.php works cleanly under `astro dev`. */
function devContributeApiPlugin() {
  return {
    name: 'topragh-dev-contribute-api',
    /** @param {import('vite').ViteDevServer} server */
    configureServer(server) {
      server.middlewares.use('/api/contribute.php', async (req, res) => {
        const proxyTarget = process.env.TOPRAGH_PHP_API_URL;
        const sendJson = (/** @type {number} */ code, /** @type {unknown} */ data) => {
          res.statusCode = code;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(data));
        };

        if (proxyTarget) {
          try {
            const url = new URL(req.url || '', 'http://localhost');
            const target = `${proxyTarget.replace(/\/$/, '')}/api/contribute.php${url.search}`;
            const chunks = [];
            for await (const c of req) chunks.push(c);
            const init = {
              method: req.method || 'GET',
              headers: { 'Content-Type': 'application/json' },
              ...(req.method === 'POST' ? { body: Buffer.concat(chunks) } : {}),
            };
            const upstream = await fetch(target, init);
            res.statusCode = upstream.status;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(await upstream.text());
            return;
          } catch {
            sendJson(502, { ok: false, code: 'github_error' });
            return;
          }
        }

        if (req.method === 'GET') {
          sendJson(200, {
            ok: true,
            token: `dev.${Date.now()}`,
            issuedAt: Date.now(),
            minDelayMs: 600,
          });
          return;
        }
        if (req.method === 'POST') {
          const chunks = [];
          for await (const c of req) chunks.push(c);
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (body.website || body.company) {
              sendJson(400, { ok: false, code: 'spam_detected' });
              return;
            }
            const issueNumber = Math.floor(900 + Math.random() * 99);
            sendJson(201, {
              ok: true,
              issueNumber,
              issueUrl: `https://github.com/kakajan/topragh/issues/${issueNumber}`,
              dryRun: true,
            });
          } catch {
            sendJson(400, { ok: false, code: 'invalid_json' });
          }
          return;
        }
        sendJson(405, { ok: false, code: 'method_not_allowed' });
      });
    },
  };
}

// https://astro.build/config
export default defineConfig({
  site: 'https://topragh.ir',
  // The production server redirects directory URLs to this form. Keeping the
  // generated links in the same form prevents slash/non-slash duplicates.
  trailingSlash: 'always',
  output: 'static',
  integrations: [vue()],
  vite: {
    plugins: [devContributeApiPlugin()],
  },
  i18n: {
    defaultLocale: 'fa',
    locales: ['fa', 'en'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
});
