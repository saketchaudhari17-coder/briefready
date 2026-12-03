import { AppError } from './errors.js';

/**
 * Minimal fixed-window, per-IP rate limiter for AI endpoints, protecting the
 * API key's quota. In-memory, so it resets on restart; fine for one instance.
 */
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, windowMs).unref();

  return (req, _res, next) => {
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
      return next(
        new AppError('RATE_LIMITED', `Too many analyses. Please wait ${secs}s and try again.`, {
          status: 429,
          retryable: true,
        }),
      );
    }
    next();
  };
}
