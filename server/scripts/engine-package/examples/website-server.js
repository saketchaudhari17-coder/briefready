// Example bridge for YOUR WEBSITE'S SERVER (Node 18+, Express).
// The browser calls these routes; this server adds the secret key and forwards to the engine.
//
// Environment variables on your website server (NOT in browser code):
//   BRIEFREADY_ENGINE_URL = https://your-engine-host   (e.g. http://localhost:8787 in development)
//   BRIEFREADY_ENGINE_KEY = the same value as ENGINE_API_KEY in the engine's .env
import express from 'express';

const ENGINE_URL = process.env.BRIEFREADY_ENGINE_URL ?? 'http://localhost:8787';
const ENGINE_KEY = process.env.BRIEFREADY_ENGINE_KEY ?? '';

async function forward(path, body, res) {
  try {
    const r = await fetch(`${ENGINE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': ENGINE_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000), // analyses take ~15-45 s
    });
    res.status(r.status).type('application/json').send(await r.text());
  } catch {
    res.status(504).json({ error: { code: 'ENGINE_UNREACHABLE', message: 'The analysis service did not respond.', retryable: true } });
  }
}

export const briefready = express.Router();
briefready.use(express.json({ limit: '512kb' }));

// Add your own login/session check here before forwarding, if your site has accounts.
briefready.post('/analyse', (req, res) => forward('/analyse', { text: req.body?.text }, res));
briefready.post('/compare-scope', (req, res) =>
  forward('/compare-scope', { baseline: req.body?.baseline, text: req.body?.text }, res),
);

// Usage in your app:
//   import { briefready } from './website-server.js';
//   app.use('/api/briefready', briefready);
