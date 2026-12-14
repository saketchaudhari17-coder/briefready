import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { CommunicationSchema, ExtractionSchema } from './schemas.js';
import {
  COMMUNICATION_SYSTEM,
  EXTRACTION_PROMPTS,
  buildCommunicationPrompt,
  buildExtractionPrompt,
} from './prompts.js';
import { generateStructured } from './structured.js';
import { applyContradictionGuard, validateExtraction } from '../validate/validateExtraction.js';
import { checkInvariants } from '../validate/invariants.js';
import { compareImpact } from '../analysis/impact.js';
import { buildBrief, buildChecklist } from '../analysis/brief.js';
import { validateAssumptions, validateQuestions } from '../analysis/questions.js';
import { assessReadiness } from '../analysis/readiness.js';
import { LENS_IDS, describeLens, detectDomainByKeywords, lensPromptBlock } from './lenses.js';
import { describeMasked, findPii, maskText, unmaskDeep } from './pii.js';
import { applyHonesty } from '../analysis/honesty.js';
import { findMissingTerms, findRiskFlags } from '../analysis/riskFlags.js';
import { findDateHints, istToday } from '../analysis/dates.js';
import { analyseVendor } from '../analysis/trades.js';
import { addVendorPoints } from '../analysis/vendorPoints.js';
import { buildOrderSlip, vendorQuestions } from '../analysis/orderSlip.js';
import { FESTIVAL_DATES, TRADES } from '../analysis/tradeData.js';
import { addBudgetConflict, addCurrencyQuestion, addMissingDecisions, addVagueWordGuard, asQuestions } from '../analysis/completeness.js';

// With the auto-detect lens the model also names the project's domain (same call, no extra latency).
const AutoLensExtractionSchema = ExtractionSchema.extend({
  detectedDomain: z
    .enum([...LENS_IDS, 'general'])
    .describe('Which kind of professional this request is for, judged only from the request itself'),
});

/**
 * BriefReady analysis pipeline.
 *
 *  Stage 1 (LLM)  extraction + classification + contradictions + impact factors
 *  Stage 2 (code) evidence verification, duplicate merge, rule enforcement
 *  Stage 3 (code) impact scoring and prioritisation
 *  Stage 4 (LLM)  overview, client questions, assumptions (validated data only)
 *  Stage 5 (code) brief, checklist, question validation
 *  Stage 6 (code) invariant checks
 *
 * Two model calls in total, so latency and cost stay low.
 */
/**
 * Engine options. Defaults are the configuration selected by evaluation on the
 * validation split (see eval/reports); evaluation configs override them explicitly.
 */
export const ENGINE_DEFAULTS = { promptVersion: 'v3', contradictionGuard: true };

export async function analyzeRequest(
  originalText,
  { provider, mode = 'live', signal: clientSignal, fewShotExamples = [], engine = {}, deadlineMs, domain = null } = {},
) {
  // Optional hard time budget for the whole analysis (both model calls). The website passes 60 s.
  const deadline = deadlineMs ? AbortSignal.timeout(deadlineMs) : null;
  const signal = deadline ? (clientSignal ? AbortSignal.any([clientSignal, deadline]) : deadline) : clientSignal;
  try {
    return await runPipeline(originalText, { provider, mode, signal, fewShotExamples, engine, domain });
  } catch (err) {
    if (deadline?.aborted && !clientSignal?.aborted) {
      throw new AppError(
        'AI_TIMEOUT',
        `The analysis took longer than ${Math.round(deadlineMs / 1000)} seconds because the AI service is busy. Please try again.`,
        { status: 504, retryable: true },
      );
    }
    throw err;
  }
}

// Added to the communication prompt only when a project type is set (the website always sets one).
const CLIENT_WORDING_RULES = `

CLIENT WORDING (questions are sent to the client as written):
- Use plain, everyday words a non-technical client understands. No jargon such as "stack", "CMS", "deliverables", "acceptance criteria" or "scope"; say "which tools", "what counts as finished", "what is included".
- Write the questions in the language the request is written in. For a Hinglish request (Hindi in Latin letters mixed with English), keep the questions in simple English that a Hinglish speaker reads easily.
- One question per decision; keep each question short (one sentence where possible).`;

async function runPipeline(originalText, { provider, mode, signal, fewShotExamples, engine, domain }) {
  // Personal data and secrets never reach the AI provider: masked here, restored before verification.
  const pii = findPii(originalText);
  const aiText = maskText(originalText, pii);
  const opts = { ...ENGINE_DEFAULTS, ...engine };
  const base = EXTRACTION_PROMPTS[opts.promptVersion];
  if (!base) throw new AppError('CONFIG', `Unknown prompt version ${opts.promptVersion}`, { status: 500 });
  // Industry lens (optional): extra domain checks appended to the rules. No lens = evaluated prompt as is.
  const system = base + lensPromptBlock(domain);
  const started = Date.now();
  const timings = {};

  // Stage 1
  let t = Date.now();
  const extraction = await generateStructured(provider, {
    system,
    prompt: buildExtractionPrompt(aiText, { examples: fewShotExamples }),
    schema: domain === 'auto' ? AutoLensExtractionSchema : ExtractionSchema,
    signal,
    stage: 'extraction',
  });
  timings.extractionMs = Date.now() - t;
  extraction.data = unmaskDeep(extraction.data, pii);
  let lens = null;
  if (domain) {
    const fromModel = extraction.data.detectedDomain;
    const detected = fromModel ?? detectDomainByKeywords(originalText);
    lens = describeLens(domain, detected, fromModel ? 'ai' : 'keywords');
  }

  // Stages 2 + 3
  const validated = validateExtraction(extraction.data, originalText, { contradictionGuard: opts.contradictionGuard });
  const { refMap } = validated;
  let { requirements, contradictions } = validated;
  // With a project type (the website): add the decisions the problem statement says requests leave out
  // (e.g. what counts as done, as Missing), show always-vague words as Unclear even when the AI folded them
  // into a Confirmed quote, and show two differing budget figures as a conflict. Nothing is confirmed here.
  if (domain) {
    requirements = addVagueWordGuard(addMissingDecisions(requirements, lens?.id), originalText);
    contradictions = addBudgetConflict(requirements, contradictions, opts.contradictionGuard ? applyContradictionGuard : () => 0);
  }
  // Vendor orders (a tailor, a caterer, a cake...): the trade's must-ask decisions and unit problems become
  // Missing or Unclear points. Only adds open points; skipped for software requests, ambiguous trades and a
  // digital project type the user picked. See analysis/vendorPoints.js.
  const vendorPoints = addVendorPoints(requirements, originalText, TRADES, { domain });
  requirements = vendorPoints.requirements;
  const vendorOrder = vendorPoints.reason === null;
  const confirmed = requirements.filter((r) => r.status === 'confirmed');
  const unresolved = requirements.filter((r) => r.status !== 'confirmed').sort((a, b) => compareImpact(a.impact, b.impact));

  // Stage 4
  t = Date.now();
  const communication = await generateStructured(provider, {
    // With a project type (the website), questions are written for the client: plain words, same language.
    system: domain ? COMMUNICATION_SYSTEM + CLIENT_WORDING_RULES : COMMUNICATION_SYSTEM,
    prompt: maskText(
      buildCommunicationPrompt({
        projectTitle: validated.projectTitle,
        confirmed,
        unresolved,
        contradictions,
      }),
      pii,
    ),
    schema: CommunicationSchema,
    signal,
    stage: 'communication',
  });
  timings.communicationMs = Date.now() - t;
  communication.data = unmaskDeep(communication.data, pii);

  // Stage 5
  const ctx = { requirements, contradictions, refMap };
  const validatedQuestions = validateQuestions(communication.data.questions, ctx);
  const questionWarnings = validatedQuestions.warnings;
  let questions = domain ? asQuestions(addCurrencyQuestion(validatedQuestions.questions, requirements, originalText)) : validatedQuestions.questions;
  // Vendor orders: one short question per open trade point, in the request's language, price and date first.
  if (vendorOrder) questions = vendorQuestions(questions, requirements, TRADES, vendorPoints.covered);
  const assumptions = validateAssumptions(communication.data.assumptions, { ...ctx, originalText });
  const brief = buildBrief({
    projectTitle: validated.projectTitle,
    overview: communication.data.overview,
    requirements,
    contradictions,
    assumptions,
  });
  brief.dependencies = validated.dependencies.map((d) => ({ id: d.id, from: d.from, to: d.to, basis: d.basis }));
  // Vendor orders also get the brief as an order slip (confirmed words only; the rest reads TO BE CONFIRMED).
  // Other requests keep the brief exactly as before.
  const riskFlags = findRiskFlags(originalText, { vendorOrder });
  const termsMissing = findMissingTerms(originalText, { vendorOrder });
  if (vendorOrder) brief.orderSlip = buildOrderSlip({ text: originalText, requirements, riskFlags, termsMissing, tradeIds: vendorPoints.trades, trades: TRADES });
  const checklist = buildChecklist(requirements);
  const readiness = assessReadiness({ requirements, contradictions });
  const usage = [...extraction.usage, ...communication.usage];
  const modelsUsed = [...new Set(usage.map((u) => u.model))];

  const dateHints = findDateHints(originalText, { requirements });
  const result = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    mode,
    provider: provider.name,
    model: modelsUsed.join(', '),
    originalText,
    lens,
    analysis: {
      projectTitle: validated.projectTitle,
      summary: validated.summary,
      requirements,
      contradictions,
      dependencies: validated.dependencies,
      suspiciousInstructions: validated.suspiciousInstructions,
    },
    brief,
    checklist,
    questions,
    readiness,
    // Vendor orders also get the order-terms rules (Hinglish wording, replies for a customer) and absent terms.
    riskFlags,
    termsMissing,
    // Festival and relative dates as questions to confirm (never confirmed dates). Deterministic; prompts unchanged.
    dateHints,
    // Vendor trade checks (deterministic, data-driven): suggestions only, never confirmed items. null when no trade.
    vendor: analyseVendor(originalText, TRADES, {
      dates: dateHints.map((h) => h.suggestedDate).filter(Boolean),
      today: todayIso(),
      festivalDates: FESTIVAL_DATES,
    }),
    validation: {
      warnings: [...validated.warnings, ...questionWarnings],
      stats: {
        ...validated.stats,
        confirmed: confirmed.length,
        unclear: requirements.filter((r) => r.status === 'unclear').length,
        missing: requirements.filter((r) => r.status === 'missing').length,
        needsReview: requirements.filter((r) => r.status === 'needs_review').length,
        contradictions: contradictions.length,
      },
    },
    meta: {
      durationMs: Date.now() - started,
      timings,
      engine: { ...opts, fewShot: fewShotExamples.length, ...(domain ? { lens: domain } : {}) },
      attempts: { extraction: extraction.attempts, communication: communication.attempts },
      usage,
    },
  };

  if (pii.length) result.validation.warnings.push(describeMasked(pii));
  applyHonesty(result);

  // Stage 6
  const violations = checkInvariants(result);
  if (violations.length > 0) {
    console.error('Invariant violations:', violations);
    throw new AppError('VALIDATION_FAILED', 'The analysis failed internal consistency checks and was not returned.', {
      status: 500,
      retryable: true,
    });
  }
  return result;
}

function todayIso() {
  const t = istToday();
  return typeof t === 'string' ? t : new Date(t).toISOString().slice(0, 10);
}
