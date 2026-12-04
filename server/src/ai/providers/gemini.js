import { GoogleGenAI } from '@google/genai';
import { AppError } from '../../errors.js';

const REQUEST_TIMEOUT_MS = 60_000;
const COOLDOWN_MS = 60_000;
// If the first model has not answered after this long, the next model is started in parallel
// ("hedging") and whichever answers first is used. Keeps total latency bounded when Gemini is busy.
const HEDGE_AFTER_MS = Number(process.env.GEMINI_HEDGE_AFTER_MS) || 15_000;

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

  function raceModels(candidates, args, signal) {
    return new Promise((resolve, reject) => {
      const controllers = [];
      let next = 0;
      let pending = 0;
      let settled = false;
      let lastErr;
      let hedgeTimer;
      const onAbort = () => finish(reject, mapGeminiError(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(hedgeTimer);
        signal?.removeEventListener('abort', onAbort);
        for (const c of controllers) c.abort();
        fn(value);
      };
      const launch = () => {
        if (settled || next >= candidates.length) return false;
        const m = candidates[next++];
        const ctrl = new AbortController();
        controllers.push(ctrl);
        pending++;
        const s = signal ? AbortSignal.any([signal, ctrl.signal]) : ctrl.signal;
        callModel(m, { ...args, signal: s }).then(
          (response) => finish(resolve, { response, model: m }),
          (err) => {
            pending--;
            if (settled) return;
            lastErr = err;
            if (signal?.aborted) return finish(reject, err);
            if (err.code !== 'AI_MODEL' && !TRANSIENT.has(err.code)) return finish(reject, err);
            if (err.code === 'AI_UNAVAILABLE' || err.code === 'AI_RATE_LIMITED') {
              cooldownUntil.set(m, Date.now() + COOLDOWN_MS);
            }
            console.warn(`[gemini] ${m} unavailable (${err.code}); trying next model if configured.`);
            if (!launch() && pending === 0) finish(reject, lastErr);
          },
        );
        return true;
      };
      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });
      launch();
      if (candidates.length > 1) {
        hedgeTimer = setTimeout(() => {
          if (!settled && next < candidates.length) {
            console.warn(`[gemini] ${candidates[0]} is slow; starting ${candidates[next]} in parallel.`);
            launch();
          }
        }, HEDGE_AFTER_MS);
      }
    });
  }

  return {
    name: 'gemini',
    model,
    models,
    /**
     * Races the models: the primary starts first; a fallback starts as soon as the primary fails
     * with a transient error, or after HEDGE_AFTER_MS if it is still thinking. The first valid
     * answer wins and the others are cancelled. If every model fails fast, one more round is
     * tried after a short pause. The caller's signal (e.g. the 60 s analysis deadline) bounds it all.
     */
    async generateJson({ system, prompt, jsonSchema, temperature = 0.2, signal }) {
      const args = { system, prompt, jsonSchema, temperature };
      let result;
      let lastErr;
      for (let round = 1; round <= 2 && !result; round++) {
        const now = Date.now();
        // Skip models that were overloaded very recently (unless that would leave nothing to try).
        let candidates = models.filter((m) => !(cooldownUntil.get(m) > now));
        if (candidates.length === 0 || round === 2) candidates = models;
        try {
          result = await raceModels(candidates, args, signal);
        } catch (err) {
          lastErr = err;
          if (signal?.aborted || !TRANSIENT.has(err.code)) throw err;
          if (round === 1) await sleep(1000, signal);
        }
      }
      if (!result) throw lastErr;
      const { response, model: usedModel } = result;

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
