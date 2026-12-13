import { createHash, createHmac, randomBytes } from 'node:crypto';
import { AppError } from '../errors.js';

/**
 * Shared rate limiting and a global daily AI budget.
 *
 * Store: Upstash Redis over its REST API when UPSTASH_REDIS_REST_URL/TOKEN (or the Vercel Marketplace
 * names KV_REST_API_URL/TOKEN) are set, so every serverless instance shares one counter. Otherwise, and
 * whenever the shared store fails, an in-memory counter with HALF the normal limit is used (per instance;
 * never unlimited), and the event is logged.
 *
 * Keys never contain a raw IP or uid: IPs are HMAC-SHA-256 hashed with a secret salt that also rotates
 * daily (the date is part of the HMAC input); uids are SHA-256 hashed.
 */

// ---- Stores --------------------------------------------------------------------------------------
export function memoryStore() {
  const hits = new Map();
  return {
    kind: 'memory',
    async incr(key, windowMs) {
      const now = Date.now();
      let e = hits.get(key);
      if (!e || e.reset <= now) {
        e = { count: 0, reset: now + windowMs };
        hits.set(key, e);
        if (hits.size > 50_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
      }
      e.count++;
      return { count: e.count, resetMs: e.reset - now };
    },
  };
}

export function upstashStore({ url, token, fetchImpl = fetch, timeoutMs = 1500 }) {
  return {
    kind: 'upstash',
    async incr(key, windowMs) {
      // INCR is atomic; PEXPIRE NX sets the window only on the first hit; PTTL tells the caller when it resets.
      const res = await fetchImpl(`${url.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([['INCR', key], ['PEXPIRE', key, String(windowMs), 'NX'], ['PTTL', key]]),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`rate store HTTP ${res.status}`);
      const out = await res.json();
      const count = Number(out?.[0]?.result);
      const ttl = Number(out?.[2]?.result);
      if (!Number.isFinite(count)) throw new Error('rate store bad reply');
      return { count, resetMs: ttl > 0 ? ttl : windowMs };
    },
  };
}

// ---- Client identity -----------------------------------------------------------------------------
/**
 * The caller's IP. On Vercel, only Vercel-set headers are trusted (x-vercel-forwarded-for, then x-real-ip);
 * a client-supplied X-Forwarded-For is ignored. Elsewhere the socket address is used.
 */
export function clientIp(req, { onVercel = Boolean(process.env.VERCEL) } = {}) {
  if (onVercel) {
    const v = req.get('x-vercel-forwarded-for') || req.get('x-real-ip');
    if (v) return v.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

const today = () => new Date().toISOString().slice(0, 10);
export function hashIp(ip, salt) {
  return createHmac('sha256', salt).update(`${today()}|${ip}`).digest('base64url').slice(0, 22);
}
const hashUid = (uid) => createHash('sha256').update(`uid|${uid}`).digest('base64url').slice(0, 22);

// ---- Policy --------------------------------------------------------------------------------------
export function createAbuseGuard({
  store,
  perIp10Min = 30,
  perUser10Min = 60,
  globalDaily = 2000,
  salt = randomBytes(32).toString('hex'),
  log = (m) => console.warn(m),
  onVercel,
} = {}) {
  const fallback = memoryStore();
  const shared = store || fallback;
  let warned = false;

  async function count(key, windowMs, max) {
    if (shared !== fallback) {
      try {
        return { ...(await shared.incr(key, windowMs)), max };
      } catch (err) {
        if (!warned) log(`[ratelimit] shared store unreachable (${String(err?.message).slice(0, 80)}); using per-instance limits`);
        warned = true;
      }
    } else if (!warned && process.env.VERCEL) {
      log('[ratelimit] no shared store configured; using per-instance limits');
      warned = true;
    }
    // Per-instance: half the limit, so many instances together stay near the intended rate.
    return { ...(await fallback.incr(key, windowMs)), max: Math.max(1, Math.ceil(max / 2)) };
  }

  /** Count one AI call. Throws 429 (caller over limit) or 503 (daily budget spent), with Retry-After. */
  async function consume(req, res) {
    const auth = req.auth?.kind === 'user' ? req.auth : null;
    const key = auth ? `rl:u:${hashUid(auth.uid)}` : `rl:ip:${hashIp(clientIp(req, { onVercel }), salt)}`;
    const per = await count(key, 10 * 60_000, auth ? perUser10Min : perIp10Min);
    if (per.count > per.max) {
      const secs = Math.max(1, Math.ceil(per.resetMs / 1000));
      res?.set?.('Retry-After', String(secs));
      throw new AppError('RATE_LIMITED', `Too many analyses. Please wait ${secs}s and try again.`, { status: 429, retryable: true });
    }
    const g = await count(`rl:g:${today()}`, 26 * 3600_000, globalDaily);
    if (g.count > g.max) {
      const midnight = new Date();
      midnight.setUTCHours(24, 0, 0, 0);
      const secs = Math.max(1, Math.ceil((midnight - Date.now()) / 1000));
      res?.set?.('Retry-After', String(secs));
      throw new AppError('DAILY_BUDGET', 'BriefReady has reached its AI limit for today. Please try again tomorrow.', { status: 503, retryable: true });
    }
  }

  const middleware = (req, res, next) => consume(req, res).then(() => next(), next);
  middleware.consume = consume;
  middleware.storeKind = shared.kind;
  return middleware;
}
