import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { AppError } from './errors.js';
import { analyzeRouter } from './routes/analyze.js';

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
    }),
  );
  // Generous enough for the max request length plus JSON overhead; rejects anything larger.
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: config.mode,
      provider: config.provider,
      model: config.mode === 'live' ? config.geminiModel : null,
      limits: { minRequestChars: config.minRequestChars, maxRequestChars: config.maxRequestChars },
    });
  });

  app.use('/api', analyzeRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown API route.' } });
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
