import { createRemoteJWKSet, jwtVerify } from 'jose';
import { AppError } from '../errors.js';

/**
 * Firebase ID token verification (server side).
 *
 * - No Authorization header  -> guest (guest limits apply).
 * - "Authorization: Bearer <token>" -> the token MUST verify: RS256 signature against Google's published
 *   Firebase keys, issuer https://securetoken.google.com/<project>, audience <project>, not expired, issued
 *   in the past, non-empty subject. Any failure is a 401: a bad token never silently becomes a guest.
 * - Identity (uid) comes only from the verified token, never from the request body.
 *
 * Not checked: token revocation (needs the Firebase Admin SDK with a service account). A revoked token
 * stays usable until it expires (at most 1 hour). Signing in only raises the caller's rate limit; it does
 * not unlock any data on the server, because the server stores none.
 */
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let keyResolver = null;

/** Tests inject a local key resolver; production uses Google's JWKS (cached by jose). */
export function setKeyResolver(resolver) {
  keyResolver = resolver;
}
function resolver() {
  if (!keyResolver) keyResolver = createRemoteJWKSet(new URL(JWKS_URL), { cooldownDuration: 30_000, cacheMaxAge: 6 * 3600_000 });
  return keyResolver;
}

const unauthorized = () =>
  new AppError('UNAUTHORIZED', 'Your sign-in could not be verified. Sign in again, or sign out to continue as a guest.', { status: 401 });

export async function verifyIdToken(token, projectId) {
  if (!projectId) throw new AppError('AUTH_NOT_CONFIGURED', 'Sign-in is not configured on this server.', { status: 503 });
  let payload;
  try {
    ({ payload } = await jwtVerify(token, resolver(), {
      algorithms: ['RS256'],
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      clockTolerance: 30,
      requiredClaims: ['exp', 'iat', 'sub'],
    }));
  } catch (err) {
    // Key fetch failures are a server-side problem, not a bad token.
    if (err?.code === 'ERR_JWKS_TIMEOUT' || /fetch|network|ENOTFOUND|ECONN/i.test(String(err?.message))) {
      throw new AppError('AUTH_UNAVAILABLE', 'Sign-in could not be checked right now. Please retry.', { status: 503, retryable: true });
    }
    throw unauthorized();
  }
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw unauthorized();
  if (typeof payload.iat === 'number' && payload.iat > now + 30) throw unauthorized();
  if (typeof payload.auth_time === 'number' && payload.auth_time > now + 30) throw unauthorized();
  return { uid: payload.sub, provider: payload.firebase?.sign_in_provider ?? null };
}

/** Express middleware: sets req.auth = { kind: 'guest' } or { kind: 'user', uid }. */
export function authenticate({ projectId }) {
  return async (req, _res, next) => {
    const header = req.get('authorization');
    if (header === undefined) {
      req.auth = { kind: 'guest' };
      return next();
    }
    const m = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header);
    if (!m || header.length > 4096) return next(unauthorized());
    try {
      const { uid } = await verifyIdToken(m[1], projectId);
      req.auth = { kind: 'user', uid };
      next();
    } catch (err) {
      next(err);
    }
  };
}
