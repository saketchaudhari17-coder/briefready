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
  GEMINI_MODEL: z.string().default('gemini-3.5-flash'),
  // Comma-separated models tried in order if the primary is overloaded/unavailable.
  GEMINI_FALLBACK_MODELS: z.string().default('gemini-3.5-flash-lite'),
  // Upper bound on pasted request length (characters).
  MAX_REQUEST_CHARS: z.coerce.number().int().positive().default(20000),
  MIN_REQUEST_CHARS: z.coerce.number().int().positive().default(20),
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
  // Without an API key the server runs in clearly labelled development mode
  // and only ever returns sample data marked as such.
  mode: apiKey ? 'live' : 'development',
});
