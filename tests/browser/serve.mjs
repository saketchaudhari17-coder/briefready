// Local stand-in for the Vercel deployment, for browser security tests:
//  - serves site/ with the headers from vercel.json (CSP can be switched from Report-Only to enforcing),
//  - mounts the real API (server/src/app.js) at /api in the same process,
//  - /brief/ and /answer/ map to their index.html like Vercel does,
//  - optional overrides (e.g. firebase-config.js) for tests.
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = join(ROOT, 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm' };

function vercelHeaders(path, { enforceCsp }) {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
  const out = {};
  for (const rule of cfg.headers || []) {
    const re = new RegExp('^' + rule.source.replace(/\(\.\*\)/g, '(.*)') + '$');
    if (!re.test(path)) continue;
    for (const h of rule.headers) {
      let key = h.key;
      let value = h.value;
      if (enforceCsp && key === 'Content-Security-Policy-Report-Only') {
        key = 'Content-Security-Policy';
        // Test-only: plain-http 127.0.0.1 cannot be upgraded to https.
        value = value.replace(/;\s*upgrade-insecure-requests/, '');
      }
      out[key] = value;
    }
  }
  return out;
}

export async function startServer({ port = 0, enforceCsp = false, overrides = {} } = {}) {
  process.env.NODE_ENV = process.env.NODE_ENV || 'test';
  const { createApp } = await import(new URL('../../server/src/app.js', import.meta.url));
  const api = createApp({ accessLog: false });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return api(req, res);
    const hdrs = vercelHeaders(url.pathname, { enforceCsp });
    if (overrides[url.pathname] != null) {
      res.writeHead(200, { ...hdrs, 'Content-Type': TYPES[extname(url.pathname)] || 'text/plain' });
      return res.end(overrides[url.pathname]);
    }
    let p = normalize(join(SITE, decodeURIComponent(url.pathname)));
    if (!p.startsWith(SITE)) { res.writeHead(403); return res.end(); }
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!existsSync(p)) { res.writeHead(404, hdrs); return res.end('not found'); }
    res.writeHead(200, { ...hdrs, 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const s = await startServer({ port: Number(process.argv[2] || 5199), enforceCsp: process.argv.includes('--enforce') });
  console.log(`serving ${SITE} at ${s.url}`);
}
