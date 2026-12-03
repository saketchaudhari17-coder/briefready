// One command for local use: starts the BriefReady engine AND the website bridge.
//
//   npm run local
//
// Engine  -> http://localhost:8787        (the AI engine, unchanged)
// Bridge  -> http://localhost:8790/api    (what the BriefReady website calls)
// Website -> http://localhost:8790/       (if SITE_HTML points at the website's built HTML file)
//
// Settings come from .env (see .env.example):
//   BRIDGE_PORT  (default 8790)
//   SITE_HTML    full path to the website's built .html file, served at http://localhost:8790/
//   SITE_ORIGINS extra origins allowed to call the bridge, comma-separated (e.g. http://localhost:5173)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';

const ENGINE_PORT = config.port;
const BRIDGE_PORT = Number(process.env.BRIDGE_PORT || 8790);
const ENGINE = `http://127.0.0.1:${ENGINE_PORT}`;
const SITE_HTML = process.env.SITE_HTML?.trim() || '';
const ORIGINS = new Set(
  [`http://localhost:${BRIDGE_PORT}`, `http://127.0.0.1:${BRIDGE_PORT}`, ...(process.env.SITE_ORIGINS ?? '').split(',')]
    .map((s) => s.trim())
    .filter(Boolean),
);
// A website file opened by double-click (file://) sends "Origin: null". Allowed for local use only.
const ALLOW_FILE_ORIGIN = process.env.ALLOW_FILE_ORIGIN !== 'false';

// 1. Start the engine in this process.
createApp().listen(ENGINE_PORT, () => console.log(`Engine  ready on ${ENGINE}  (mode: ${config.mode})`));

// 2. The bridge: forwards the website's calls to the engine and adds the engine key server-side.
function send(res, status, body, origin) {
  const headers = { 'Content-Type': 'application/json' };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers.Vary = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const unreachable = { error: { code: 'ENGINE_UNREACHABLE', message: 'The analysis engine is not running.', retryable: true } };

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 512 * 1024) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${BRIDGE_PORT}`);
    const origin = req.headers.origin;
    const allowed = !origin || ORIGINS.has(origin) || (ALLOW_FILE_ORIGIN && origin === 'null');
    const corsOrigin = origin && allowed ? origin : null;

    if (req.method === 'OPTIONS') {
      res.writeHead(allowed ? 204 : 403, {
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin, Vary: 'Origin' } : {}),
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '600',
      });
      return res.end();
    }
    if (!allowed) return send(res, 403, { error: { code: 'CORS', message: 'Origin not allowed.' } });

    // Serve the website itself, so it runs from http://localhost instead of a file.
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      if (!SITE_HTML) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('BriefReady bridge is running. Set SITE_HTML in .env to serve your website here.');
      }
      try {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(await readFile(SITE_HTML));
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(`Website file not found: ${SITE_HTML}`);
      }
    }

    try {
      if (req.method === 'GET' && url.pathname === '/api/health') {
        const r = await fetch(`${ENGINE}/health`, { signal: AbortSignal.timeout(5000) });
        const h = await r.json();
        return send(res, 200, { status: 'ok', engine: { mode: h.mode, model: h.model, limits: h.limits } }, corsOrigin);
      }
      if (req.method === 'POST' && (url.pathname === '/api/analyse' || url.pathname === '/api/compare-scope')) {
        const body = await readBody(req);
        const r = await fetch(`${ENGINE}${url.pathname.slice(4)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': config.engineApiKey },
          body,
          signal: AbortSignal.timeout(150_000),
        });
        return send(res, r.status, await r.text(), corsOrigin);
      }
      return send(res, 404, { error: { code: 'NOT_FOUND', message: 'Unknown route.' } }, corsOrigin);
    } catch (e) {
      if (e?.status === 413) return send(res, 413, { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } }, corsOrigin);
      return send(res, 503, unreachable, corsOrigin);
    }
  })
  .listen(BRIDGE_PORT, () => {
    console.log(`Bridge  ready on http://localhost:${BRIDGE_PORT}/api`);
    console.log(SITE_HTML ? `Website ready on http://localhost:${BRIDGE_PORT}/` : 'Tip: set SITE_HTML in .env to serve your website at http://localhost:' + BRIDGE_PORT + '/');
  });
