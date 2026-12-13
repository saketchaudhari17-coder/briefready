import { randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { AppError } from './errors.js';
import { apiRouter } from './routes/analyze.js';
import { authenticate } from './security/auth.js';

// Paths that may appear in logs. Anything else is logged as "other", so text placed in a URL never reaches a log.
const KNOWN_PATHS = new Set(['/', '/health', '/analyse', '/analyze', '/compare-scope', '/suggest', '/extract', '/sample-request', '/csp-report']);
const logPath = (p) => {
  const bare = p.replace(/^\/(?:api|app)(?=\/)/, '');
  return KNOWN_PATHS.has(bare) ? p : '/other';
};

/** Headers on every response: never framed, never sniffed, no referrer. */
function baseHeaders(_req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  next();
}
/** API (JSON) responses: never cached, and nothing in them may run as a page. */
function apiHeaders(_req, res, next) {
  res.set({ 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" });
  next();
}

export function createApp({ accessLog = config.nodeEnv !== 'test' && !process.env.NODE_TEST_CONTEXT } = {}) {
  const app = express();

  app.disable('x-powered-by');
  // No proxy header is trusted for req.ip. The rate limiter takes the caller's IP from the header Vercel
  // itself sets (x-vercel-forwarded-for), never from a client-supplied X-Forwarded-For (security/abuse.js).
  app.set('trust proxy', false);
  app.use(baseHeaders);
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
  const jsonSmall = express.json({ limit: '512kb', strict: true });
  const jsonMedia = express.json({ limit: '4.5mb', strict: true });
  const cspReport = express.json({ limit: '16kb', type: ['application/csp-report', 'application/reports+json', 'application/json'] });
  app.use((req, res, next) => {
    if (/\/csp-report$/.test(req.path)) return cspReport(req, res, next);
    // Bodies must be JSON: anything else is refused before parsing (415).
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
      apiHeaders(req, res, () => {});
      return res.status(415).json({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Send the request body as application/json.' } });
    }
    return (/\/extract$/.test(req.path) ? jsonMedia : jsonSmall)(req, res, next);
  });

  // Privacy-preserving access log: method, path, status, timing and body SIZE only.
  // Client request text is never logged or stored by the server.
  if (accessLog) {
    app.use((req, res, next) => {
      const t = Date.now();
      res.on('finish', () => {
        const size = req.headers['content-length'] ?? 0;
        console.log(`${req.method} ${logPath(req.path)} ${res.statusCode} ${Date.now() - t}ms body=${size}B`);
      });
      next();
    });
  }

  // Built-in web page (public/index.html), served before the key check so it can load.
  if (config.serveWebApp) {
    app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url)), { index: 'index.html', maxAge: '1h' }));
  }

  // Everything after the built-in page is API: JSON only, never cached.
  app.use(apiHeaders);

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

  // Firebase ID token check: no header = guest; a header that does not verify = 401 (never guest).
  const auth = authenticate({ projectId: config.firebaseProjectId });
  app.use((req, res, next) => (req.method === 'OPTIONS' ? next() : auth(req, res, next)));

  if (config.serveWebApp) app.use('/app', apiRouter);

  // The engine is usable both at the root (/analyse, /compare-scope, /health) and under /api.
  app.use('/api', apiRouter);
  app.use('/', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown route.' } });
  });

  // Central error handler: consistent JSON errors, no stack traces leaked to clients.
  // eslint-disable-next-line no-unused-vars
  // Server errors get an opaque ID that matches one log line; the log line holds the code only (no
  // request text, no upstream error bodies, no stack).
  app.use((err, req, res, _next) => {
    if (res.headersSent) return;
    apiHeaders(req, res, () => {});
    if (err instanceof AppError) {
      const errorId = err.status >= 500 ? randomUUID().slice(0, 8) : undefined;
      if (errorId) console.error(`[error ${errorId}] ${err.code}`);
      return res
        .status(err.status)
        .json({ error: { code: err.code, message: err.message, retryable: err.retryable, ...(errorId ? { errorId } : {}) } });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' } });
    }
    if (err?.message === 'Origin not allowed by CORS') {
      return res.status(403).json({ error: { code: 'CORS', message: 'This website is not allowed to call the API.' } });
    }
    if (err?.status >= 400 && err.status < 500 && err.expose) {
      return res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: 'The request could not be read.' } });
    }
    const errorId = randomUUID().slice(0, 8);
    console.error(`[error ${errorId}] ${err?.name || 'Error'}`);
    return res.status(500).json({ error: { code: 'INTERNAL', message: 'Unexpected server error.', errorId } });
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
