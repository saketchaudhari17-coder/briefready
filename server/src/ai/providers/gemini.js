import { GoogleGenAI } from '@google/genai';
import { AppError } from '../../errors.js';

const REQUEST_TIMEOUT_MS = 90_000;
const COOLDOWN_MS = 60_000;

/**
 * Gemini provider. Implements the provider interface used by the pipeline:
 *   generateJson({ system, prompt, jsonSchema, temperature, signal }) -> { text, usage }
 * Returns raw text; parsing and validation happen in the pipeline so every
 * provider gets the same checks.
 */
const TRANSIENT = new Set(['AI_UNAVAILABLE', 'AI_RATE_LIMITED', 'AI_TIMEOUT']);
const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    });
  });

export function createGeminiProvider({ apiKey, model, fallbackModels = [] }) {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: REQUEST_TIMEOUT_MS } });
  const models = [model, ...fallbackModels.filter((m) => m && m !== model)];
  const cooldownUntil = new Map(); // model -> timestamp until which it is skipped

  async function callModel(m, { system, prompt, jsonSchema, temperature, signal }) {
    try {
      return await ai.models.generateContent({
        model: m,
        contents: prompt,
        config: {
          systemInstruction: system,
          temperature,
          responseMimeType: 'application/json',
          responseJsonSchema: jsonSchema,
          abortSignal: signal,
        },
      });
    } catch (err) {
      throw mapGeminiError(err);
    }
  }

  return {
    name: 'gemini',
    model,
    models,
    /**
     * Tries the primary model (with one backoff retry on transient errors),
     * then each fallback model. Returns which model actually answered.
     */
    async generateJson({ system, prompt, jsonSchema, temperature = 0.2, signal }) {
      let response;
      let usedModel;
      let lastErr;
      const now = Date.now();
      // Skip models that were overloaded very recently (unless that would leave nothing to try).
      let candidates = models.filter((m) => !(cooldownUntil.get(m) > now));
      if (candidates.length === 0) candidates = models;
      outer: for (const m of candidates) {
        const isLast = m === candidates[candidates.length - 1];
        for (let attempt = 1; attempt <= (isLast ? 2 : 1); attempt++) {
          try {
            response = await callModel(m, { system, prompt, jsonSchema, temperature, signal });
            usedModel = m;
            break outer;
          } catch (err) {
            lastErr = err;
            if (signal?.aborted) throw err;
            if (err.code === 'AI_MODEL') break; // try next model
            if (!TRANSIENT.has(err.code)) throw err;
            if (err.code === 'AI_UNAVAILABLE' || err.code === 'AI_RATE_LIMITED') {
              cooldownUntil.set(m, Date.now() + COOLDOWN_MS);
            }
            if (isLast && attempt === 1) await sleep(1500, signal);
          }
        }
        console.warn(`[gemini] ${m} unavailable (${lastErr?.code}); trying next model if configured.`);
      }
      if (!response) throw lastErr;

      const candidate = response.candidates?.[0];
      const finish = candidate?.finishReason;
      if (response.promptFeedback?.blockReason) {
        throw new AppError('AI_BLOCKED', 'The AI provider declined to process this request.', { status: 422 });
      }
      if (finish === 'MAX_TOKENS') {
        throw new AppError('AI_TRUNCATED', 'The AI response was cut off. Try a shorter request.', {
          status: 502,
          retryable: true,
        });
      }
      if (finish && !['STOP', 'FINISH_REASON_UNSPECIFIED'].includes(finish)) {
        throw new AppError('AI_BLOCKED', `The AI provider stopped early (${finish}).`, { status: 502, retryable: true });
      }

      const text = response.text;
      if (!text) {
        throw new AppError('AI_EMPTY', 'The AI provider returned an empty response.', { status: 502, retryable: true });
      }
      return {
        text,
        model: usedModel,
        usage: {
          inputTokens: response.usageMetadata?.promptTokenCount ?? null,
          outputTokens: response.usageMetadata?.candidatesTokenCount ?? null,
        },
      };
    },
  };
}

function mapGeminiError(err) {
  if (err?.name === 'AbortError') {
    return new AppError('AI_TIMEOUT', 'The AI provider took too long to respond.', { status: 504, retryable: true });
  }
  const status = Number(err?.status ?? err?.code);
  // Server-side log only (never sent to the browser) so upstream failures can be diagnosed.
  console.error(`[gemini] status=${status || 'n/a'}: ${String(err?.message ?? err).slice(0, 500)}`);
  if (status === 400 && /api key/i.test(err?.message || '')) {
    return new AppError('AI_AUTH', 'The Gemini API key was rejected. Check GEMINI_API_KEY on the server.', { status: 502 });
  }
  if (status === 401 || status === 403) {
    return new AppError('AI_AUTH', 'The Gemini API key was rejected. Check GEMINI_API_KEY on the server.', { status: 502 });
  }
  if (status === 404) {
    return new AppError('AI_MODEL', 'The configured Gemini model was not found. Check GEMINI_MODEL.', { status: 502 });
  }
  if (status === 429) {
    return new AppError('AI_RATE_LIMITED', 'The AI provider is rate limiting requests. Wait a moment and retry.', {
      status: 429,
      retryable: true,
    });
  }
  if (status >= 500) {
    return new AppError('AI_UNAVAILABLE', 'The AI provider is temporarily unavailable. Please retry.', {
      status: 503,
      retryable: true,
    });
  }
  if (/timed? ?out|timeout/i.test(err?.message || '')) {
    return new AppError('AI_TIMEOUT', 'The AI provider took too long to respond.', { status: 504, retryable: true });
  }
  console.error('Unexpected AI provider error:', err);
  return new AppError('AI_ERROR', 'The AI provider returned an unexpected error.', { status: 502, retryable: true });
}
