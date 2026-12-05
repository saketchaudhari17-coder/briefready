import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { AppError } from './errors.js';
import { apiRouter } from './routes/analyze.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // On Vercel the request arrives through Vercel's proxy: take the user's IP from X-Forwarded-For so the
  // rate limit counts each user separately. Locally only loopback proxies are trusted (no spoofing).
  app.set('trust proxy', process.env.VERCEL ? true : 'loopback');
  app.use(
    cors((req, cb) => {
      const origin = req.get('origin');
      // Allow non-browser requests (no Origin), this server's own page, and listed origins.
      if (!origin || isSameOrigin(req) || config.clientOrigins.includes(origin)) {
        return cb(null, { origin: true, allowedHeaders: ['Content-Type', 'x-api-key', 'Authorization'] });
      }
      return cb(new Error('Origin not allowed by CORS'));
    }),
  );
  // Room for a request (20k chars) or a baseline analysis plus a new message; rejects anything larger.
  // Only /extract (one media file as base64, max 3 MB decoded) gets a larger limit.
  const jsonSmall = express.json({ limit: '512kb' });
  const jsonMedia = express.json({ limit: '4.5mb' });
  app.use((req, res, next) => (/\/extract$/.test(req.path) ? jsonMedia : jsonSmall)(req, res, next));

  // Privacy-preserving access log: method, path, status, timing and body SIZE only.
  // Client request text is never logged or stored by the server.
  if (config.nodeEnv !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    app.use((req, res, next) => {
      const t = Date.now();
      res.on('finish', () => {
        const size = req.headers['content-length'] ?? 0;
        console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - t}ms body=${size}B`);
      });
      next();
    });
  }

  // Built-in web page (public/index.html), served before the key check so it can load.
  if (config.serveWebApp) {
    app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url)), { index: 'index.html', maxAge: '1h' }));
  }

  // Optional engine access key (ENGINE_API_KEY). /health stays open for uptime checks.
  if (config.engineApiKey) {
    const expected = Buffer.from(config.engineApiKey);
    app.use((req, res, next) => {
      if (req.method === 'OPTIONS' || req.path === '/health' || req.path === '/api/health') return next();
      // The built-in page calls /app/* from this same server and cannot hold a secret.
      // Same-origin browser calls are allowed without the key. A non-browser client can forge
      // Origin, so a public page means public (rate-limited) use. For key-only access, set
      // SERVE_WEB_APP=false.
      if (config.serveWebApp && req.path.startsWith('/app/') && isSameOrigin(req)) return next();
      const given = Buffer.from(String(req.get('x-api-key') ?? ''));
      if (given.length === expected.length && timingSafeEqual(given, expected)) return next();
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Missing or invalid x-api-key header.' } });
    });
  }

  if (config.serveWebApp) app.use('/app', apiRouter);

  // The engine is usable both at the root (/analyse, /compare-scope, /health) and under /api.
  app.use('/api', apiRouter);
  app.use('/', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown route.' } });
  });

  // Central error handler: consistent JSON errors, no stack traces leaked to clients.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (res.headersSent) return;
    if (err instanceof AppError) {
      if (err.status >= 500) console.error(`[${err.code}] ${err.message}`, err.details ?? '');
      return res
        .status(err.status)
        .json({ error: { code: err.code, message: err.message, retryable: err.retryable } });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' } });
    }
    if (err?.message === 'Origin not allowed by CORS') {
      return res.status(403).json({ error: { code: 'CORS', message: err.message } });
    }
    console.error(err);
    return res.status(500).json({ error: { code: 'INTERNAL', message: 'Unexpected server error.' } });
  });

  return app;
}

/** True when the request's Origin (or, for GETs, Referer) is this server itself. */
function isSameOrigin(req) {
  const src = req.get('origin') || (req.method === 'GET' ? req.get('referer') : '');
  if (!src) return false;
  try {
    return new URL(src).host === req.get('host');
  } catch {
    return false;
  }
}
