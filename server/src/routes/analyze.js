import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { createAbuseGuard, upstashStore } from '../security/abuse.js';
import { detectInjection, injectionWarning } from '../security/injection.js';
import { scrubPromptEcho } from '../security/outputGuard.js';
import { analyzeRequest } from '../ai/pipeline.js';
import { compareScope, normalizeBaseline } from '../ai/scope.js';
import { suggestFeatures } from '../ai/suggest.js';
import { checkMedia, extractMedia } from '../ai/extract.js';
import { getProvider } from '../ai/providers/index.js';
import { DOMAIN_CHOICES } from '../ai/lenses.js';
import { SAMPLE_REQUEST } from '../ai/providers/sample.js';
import { RULES_NOTICE, createRulesProvider } from '../ai/providers/rules.js';

// AI errors after which the user's own text still gets the rules-only quick check (never someone else's sample).
const QUICK_CHECK_CODES = new Set(['AI_NOT_CONFIGURED', 'AI_RATE_LIMITED', 'AI_UNAVAILABLE', 'AI_TIMEOUT', 'AI_ERROR', 'AI_EMPTY', 'AI_BLOCKED', 'AI_TRUNCATED', 'AI_INVALID_OUTPUT', 'AI_MODEL', 'AI_AUTH']);

const AnalyzeBody = z.object({
  text: z.string({ error: (iss) => (iss.input === undefined ? 'Field "text" is required.' : 'Field "text" must be a string.') }),
  // Optional industry lens: auto (the model detects the domain) or a fixed one. Omit for no lens.
  domain: z.enum(DOMAIN_CHOICES, { error: `Field "domain" must be one of: ${DOMAIN_CHOICES.join(', ')}.` }).optional(),
});

const SuggestBody = z.object({
  baseline: z.looseObject({}, { error: 'Field "baseline" must be an object (a previous /analyse result or { requirements: [...] }).' }),
  projectTitle: z.string().optional(),
  summary: z.string().optional(),
});

const ExtractBody = z.object({
  fileName: z.string({ error: 'Field "fileName" is required.' }).max(200),
  mimeType: z.string({ error: 'Field "mimeType" is required.' }),
  data: z.string({ error: 'Field "data" (the file as base64) is required.' }),
});

const CompareBody = z.object({
  baseline: z.looseObject({}, { error: 'Field "baseline" must be an object (a previous /analyse result or { requirements: [...] }).' }),
  text: z.string({ error: 'Field "text" (the new client message) is required.' }),
  // The client's earlier messages, oldest first (first request, then earlier replies). Optional.
  priorText: z.union([z.string().max(60_000), z.array(z.string().max(60_000)).max(20)]).optional(),
});

// Strip control characters other than tab/newline; keep everything else exactly as written.
const sanitize = (s) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

/** Earlier client messages: same clean-up as the main text, empty ones dropped. */
function priorTexts(p) {
  return (Array.isArray(p) ? p : p ? [p] : []).map((t) => sanitize(t).trim()).filter(Boolean);
}

function checkedText(raw, label = 'client request') {
  const text = sanitize(raw);
  if (text.trim().length < config.minRequestChars) {
    throw new AppError('INPUT_TOO_SHORT', `Please paste at least ${config.minRequestChars} characters of the ${label}.`, {
      status: 400,
    });
  }
  if (text.length > config.maxRequestChars) {
    throw new AppError(
      'INPUT_TOO_LONG',
      `The ${label} is ${text.length.toLocaleString()} characters; the limit is ${config.maxRequestChars.toLocaleString()}.`,
      { status: 413 },
    );
  }
  return text;
}

/** Abort the model call if the HTTP client disconnects. */
function abortOnClose(res) {
  const ctrl = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) ctrl.abort();
  });
  return ctrl.signal;
}

export const apiRouter = Router();

// Shared per-caller limits plus a global daily AI budget (security/abuse.js).
const aiLimiter = createAbuseGuard({
  store: config.rateStore ? upstashStore(config.rateStore) : null,
  perIp10Min: config.rateLimitPer10Min,
  perUser10Min: config.userRateLimitPer10Min,
  globalDaily: config.globalDailyAiCalls,
  ...(config.rateLimitSalt ? { salt: config.rateLimitSalt } : {}),
});

/** Add deterministic prompt-injection flags (with exact spans) to an analysis result. */
export function flagInjection(result, text) {
  scrubPromptEcho(result, text);
  const { hits } = detectInjection(text);
  if (!hits.length || !result?.analysis) return result;
  const list = result.analysis.suspiciousInstructions ?? [];
  for (const h of hits) {
    const s = h.spans[0];
    if (!list.some((x) => x.spans?.some((p) => p.start < s.end && p.end > s.start))) list.push({ quote: h.quote, spans: h.spans, detectedBy: 'rules', kind: h.kind });
  }
  result.analysis.suspiciousInstructions = list;
  result.validation?.warnings?.push(injectionWarning(hits));
  return result;
}

apiRouter.get('/health', (_req, res) => {
  const model = config.mode === 'live' ? config.geminiModel : null;
  const limits = { minRequestChars: config.minRequestChars, maxRequestChars: config.maxRequestChars };
  res.json({
    status: 'ok',
    mode: config.mode,
    provider: config.provider,
    model,
    fallbackModels: config.mode === 'live' ? config.geminiFallbackModels : [],
    limits,
    // Same facts in the shape the BriefReady website reads ({ engine: { mode, model, limits } }).
    engine: { mode: config.mode, model, limits },
    endpoints: ['POST /analyse', 'POST /compare-scope', 'POST /suggest', 'POST /extract', 'GET /health'],
    // What the AI provider's terms allow for this key (shown in the website's privacy note).
    dataUse: { provider: 'google-gemini', tier: config.geminiTier, usedToImproveProducts: config.geminiTier === 'free' },
  });
});

// Content-Security-Policy violation reports (browser-sent). Only the directive and the blocked origin are
// logged: never the page URL with its #fragment, never sample text.
apiRouter.post('/csp-report', (req, res) => {
  const reports = Array.isArray(req.body) ? req.body : [req.body?.['csp-report'] ?? req.body?.body ?? req.body];
  for (const r of reports.slice(0, 5)) {
    const dir = String(r?.['violated-directive'] ?? r?.effectiveDirective ?? r?.['effective-directive'] ?? '?').slice(0, 60);
    let blocked = String(r?.['blocked-uri'] ?? r?.blockedURL ?? '?');
    try { blocked = /^https?:/.test(blocked) ? new URL(blocked).origin : blocked.slice(0, 20); } catch { blocked = '?'; }
    console.warn(`[csp] ${dir} blocked=${blocked}`);
  }
  res.status(204).end();
});

async function analyseHandler(req, res, next) {
  try {
    const body = AnalyzeBody.safeParse(req.body);
    if (!body.success) throw new AppError('INVALID_INPUT', body.error.issues[0].message, { status: 400 });
    const text = checkedText(body.data.text);

    const domain = body.data.domain ?? null;
    // Count only requests that reach the AI (invalid input above does not use up the caller's quota).
    await aiLimiter.consume(req, res);

    const quickCheck = async (reason) => {
      const result = await analyzeRequest(text, { provider: createRulesProvider(text, { domain }), mode: 'rules', domain });
      return res.json(flagInjection({ ...result, notice: RULES_NOTICE, fallbackReason: reason }, text));
    };
    const provider = getProvider();
    if (!provider) return await quickCheck('AI_NOT_CONFIGURED');
    const signal = abortOnClose(res);
    try {
      const result = await analyzeRequest(text, { provider, mode: 'live', signal, deadlineMs: config.analysisDeadlineMs, domain });
      return res.json(flagInjection(result, text));
    } catch (err) {
      // The AI is busy, down or too slow: review the user's own text with fixed rules instead of failing.
      if (!signal.aborted && QUICK_CHECK_CODES.has(err?.code)) return await quickCheck(err.code);
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

// British spelling per the engine spec; American spelling kept for existing clients.
apiRouter.post('/analyse', analyseHandler);
apiRouter.post('/analyze', analyseHandler);

apiRouter.post('/compare-scope', aiLimiter, async (req, res, next) => {
  try {
    const body = CompareBody.safeParse(req.body);
    if (!body.success) throw new AppError('INVALID_INPUT', body.error.issues[0].message, { status: 400 });
    const text = checkedText(body.data.text, 'new client message');
    if (normalizeBaseline(body.data.baseline).length === 0) {
      throw new AppError('INVALID_INPUT', 'The baseline contains no requirements (expected analysis.requirements or requirements with id and title).', {
        status: 400,
      });
    }
    const provider = getProvider();
    if (!provider) {
      // No sample fallback here: a scope comparison of the user's own data cannot be faked.
      throw new AppError('AI_NOT_CONFIGURED', 'Scope comparison needs a configured AI key (GEMINI_API_KEY).', { status: 503 });
    }
    const result = await compareScope(
      { baseline: body.data.baseline, newText: text, priorText: priorTexts(body.data.priorText) },
      { provider, signal: AbortSignal.any([abortOnClose(res), AbortSignal.timeout(config.analysisDeadlineMs)]) },
    );
    scrubPromptEcho(result, `${text}\n${JSON.stringify(body.data.baseline)}\n${priorTexts(body.data.priorText).join('\n')}`);
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

// Optional feature ideas the client may have missed. Kept apart from the analysis:
// suggestions are labelled optional and are never merged into requirements here.
apiRouter.post('/suggest', aiLimiter, async (req, res, next) => {
  try {
    const body = SuggestBody.safeParse(req.body);
    if (!body.success) throw new AppError('INVALID_INPUT', body.error.issues[0].message, { status: 400 });
    if (normalizeBaseline(body.data.baseline).length === 0) {
      throw new AppError('INVALID_INPUT', 'The baseline contains no requirements (expected analysis.requirements or requirements with id and title).', {
        status: 400,
      });
    }
    const provider = getProvider();
    if (!provider) {
      // No sample fallback: suggestions for the user's own project cannot be faked.
      throw new AppError('AI_NOT_CONFIGURED', 'Feature suggestions need a configured AI key (GEMINI_API_KEY).', { status: 503 });
    }
    const result = await suggestFeatures(body.data, { provider, signal: AbortSignal.any([abortOnClose(res), AbortSignal.timeout(config.analysisDeadlineMs)]) });
    scrubPromptEcho(result, JSON.stringify(body.data));
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

// Text from client media (image OCR, audio/video transcripts). Verbatim words only; visual
// observations are returned separately. Documents are read in the browser instead.
apiRouter.post('/extract', aiLimiter, async (req, res, next) => {
  try {
    const body = ExtractBody.safeParse(req.body);
    if (!body.success) throw new AppError('INVALID_INPUT', body.error.issues[0].message, { status: 400 });
    checkMedia(body.data);
    const provider = getProvider();
    if (!provider) {
      // No sample fallback: a transcript of the user's own file cannot be faked.
      throw new AppError('AI_NOT_CONFIGURED', 'Reading images, audio and video needs a configured AI key (GEMINI_API_KEY).', { status: 503 });
    }
    // Same budget as an analysis: the hosting platform stops every request at 60 s, so a longer limit
    // would only end in the platform's own error instead of a clear, retryable message.
    const result = await extractMedia(body.data, { provider, signal: AbortSignal.any([abortOnClose(res), AbortSignal.timeout(config.analysisDeadlineMs)]) });
    return res.json(result);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/sample-request', (_req, res) => {
  res.json({ text: SAMPLE_REQUEST });
});
