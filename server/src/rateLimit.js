import { AppError } from './errors.js';

/**
 * Minimal fixed-window, per-IP rate limiter for AI endpoints, protecting the
 * API key's quota. In-memory, so it resets on restart; fine for one instance.
 * The caller's IP comes from req.ip (app.js sets "trust proxy" on Vercel so it is the user's, not the proxy's).
 */
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, windowMs).unref();

  /** Count one AI request for this caller; throws RATE_LIMITED (with Retry-After) over the limit. */
  function consume(req, res) {
    const now = Date.now();
    const key = req.ip || 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
    }
    entry.count++;
    if (entry.count > max) {
      const secs = Math.ceil((entry.reset - now) / 1000);
      res?.set?.('Retry-After', String(secs));
      throw new AppError('RATE_LIMITED', `Too many analyses. Please wait ${secs}s and try again.`, { status: 429, retryable: true });
    }
  }

  const middleware = (req, res, next) => {
    try {
      consume(req, res);
      next();
    } catch (err) {
      next(err);
    }
  };
  middleware.consume = consume;
  return middleware;
}
