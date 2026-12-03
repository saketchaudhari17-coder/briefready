import { timingSafeEqual } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { AppError } from './errors.js';
import { apiRouter } from './routes/analyze.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    cors({
      origin(origin, cb) {
        // Allow same-origin / non-browser requests (no Origin header) and listed origins.
        if (!origin || config.clientOrigins.includes(origin)) return cb(null, true);
        return cb(new Error('Origin not allowed by CORS'));
      },
      allowedHeaders: ['Content-Type', 'x-api-key'],
    }),
  );
  // Room for a request (20k chars) or a baseline analysis plus a new message; rejects anything larger.
  app.use(express.json({ limit: '512kb' }));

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

  // Optional engine access key (ENGINE_API_KEY). /health stays open for uptime checks.
  if (config.engineApiKey) {
    const expected = Buffer.from(config.engineApiKey);
    app.use((req, res, next) => {
      if (req.method === 'OPTIONS' || req.path === '/health' || req.path === '/api/health') return next();
      const given = Buffer.from(String(req.get('x-api-key') ?? ''));
      if (given.length === expected.length && timingSafeEqual(given, expected)) return next();
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Missing or invalid x-api-key header.' } });
    });
  }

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
