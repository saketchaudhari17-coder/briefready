import { z } from 'zod';

/**
 * Central, validated configuration. Everything comes from environment
 * variables so secrets never live in source code or reach the browser.
 */
const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8787),
  NODE_ENV: z.string().default('development'),
  // Comma-separated list of origins allowed to call the API.
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  AI_PROVIDER: z.enum(['gemini']).default('gemini'),
  GEMINI_API_KEY: z.string().optional(),
  // Evaluated configuration (see eval/README.md): flash-lite primary, flash as fallback.
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  // Comma-separated models tried in order if the primary is overloaded/unavailable.
  GEMINI_FALLBACK_MODELS: z.string().default('gemini-3.5-flash'),
  // Optional shared secret. When set, every call except /health must send it in the
  // x-api-key header. This is the bridge between your website's server and the engine.
  ENGINE_API_KEY: z.string().optional(),
  // Analysis calls allowed per caller IP per 10 minutes. Raise it when one website
  // server calls the engine on behalf of all its users.
  // Serve the built-in BriefReady web page at / (set to false for API-only deployments).
  SERVE_WEB_APP: z.enum(['true', 'false']).default('true'),
  RATE_LIMIT_PER_10MIN: z.coerce.number().int().positive().default(30),
  // Signed-in users (verified Firebase ID token) get their own, higher limit.
  USER_RATE_LIMIT_PER_10MIN: z.coerce.number().int().positive().default(60),
  // All AI calls per UTC day across every caller, so bots cannot spend the whole Gemini quota.
  GLOBAL_DAILY_AI_CALLS: z.coerce.number().int().positive().default(2000),
  // Secret used to HMAC-hash client IPs in rate-limit keys (a random one per process if unset).
  RATE_LIMIT_SALT: z.string().optional(),
  // Shared rate-limit store (Upstash Redis REST). Vercel Marketplace names are accepted too.
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  KV_REST_API_URL: z.string().optional(),
  KV_REST_API_TOKEN: z.string().optional(),
  // Firebase project whose ID tokens this API accepts (Google sign-in on the website).
  FIREBASE_PROJECT_ID: z.string().default('briefreadyai-10ab9'),
  // Which Gemini API tier the key uses. "free": Google may use prompts to improve its products and
  // human reviewers may read them. "paid": not used to improve products (see docs/security/audit-report.md).
  GEMINI_TIER: z.enum(['free', 'paid']).default('free'),
  // Upper bound on pasted request length (characters).
  MAX_REQUEST_CHARS: z.coerce.number().int().positive().default(20000),
  MIN_REQUEST_CHARS: z.coerce.number().int().positive().default(20),
  // Hard time budget for one analysis or scope comparison, in seconds.
  ANALYSIS_DEADLINE_SECONDS: z.coerce.number().int().positive().default(58),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

const env = parsed.data;
const apiKey = env.GEMINI_API_KEY?.trim() || '';

export const config = Object.freeze({
  port: env.PORT,
  nodeEnv: env.NODE_ENV,
  clientOrigins: env.CLIENT_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
  provider: env.AI_PROVIDER,
  geminiApiKey: apiKey,
  geminiModel: env.GEMINI_MODEL,
  geminiFallbackModels: env.GEMINI_FALLBACK_MODELS.split(',').map((m) => m.trim()).filter(Boolean),
  maxRequestChars: env.MAX_REQUEST_CHARS,
  minRequestChars: env.MIN_REQUEST_CHARS,
  engineApiKey: env.ENGINE_API_KEY?.trim() || '',
  rateLimitPer10Min: env.RATE_LIMIT_PER_10MIN,
  userRateLimitPer10Min: env.USER_RATE_LIMIT_PER_10MIN,
  globalDailyAiCalls: env.GLOBAL_DAILY_AI_CALLS,
  rateLimitSalt: env.RATE_LIMIT_SALT?.trim() || '',
  rateStore: (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL) && (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN)
    ? { url: (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL).trim(), token: (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN).trim() }
    : null,
  firebaseProjectId: env.FIREBASE_PROJECT_ID.trim(),
  geminiTier: env.GEMINI_TIER,
  serveWebApp: env.SERVE_WEB_APP === 'true',
  analysisDeadlineMs: env.ANALYSIS_DEADLINE_SECONDS * 1000,
  // Without an API key the server runs in clearly labelled development mode
  // and only ever returns sample data marked as such.
  mode: apiKey ? 'live' : 'development',
});
