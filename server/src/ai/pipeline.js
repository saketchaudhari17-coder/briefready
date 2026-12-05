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
import { validateExtraction } from '../validate/validateExtraction.js';
import { checkInvariants } from '../validate/invariants.js';
import { compareImpact } from '../analysis/impact.js';
import { buildBrief, buildChecklist } from '../analysis/brief.js';
import { validateAssumptions, validateQuestions } from '../analysis/questions.js';
import { assessReadiness } from '../analysis/readiness.js';
import { LENS_IDS, describeLens, detectDomainByKeywords, lensPromptBlock } from './lenses.js';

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

async function runPipeline(originalText, { provider, mode, signal, fewShotExamples, engine, domain }) {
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
    prompt: buildExtractionPrompt(originalText, { examples: fewShotExamples }),
    schema: domain === 'auto' ? AutoLensExtractionSchema : ExtractionSchema,
    signal,
    stage: 'extraction',
  });
  timings.extractionMs = Date.now() - t;
  let lens = null;
  if (domain) {
    const fromModel = extraction.data.detectedDomain;
    const detected = fromModel ?? detectDomainByKeywords(originalText);
    lens = describeLens(domain, detected, fromModel ? 'ai' : 'keywords');
  }

  // Stages 2 + 3
  const validated = validateExtraction(extraction.data, originalText, { contradictionGuard: opts.contradictionGuard });
  const { requirements, contradictions, refMap } = validated;
  const confirmed = requirements.filter((r) => r.status === 'confirmed');
  const unresolved = requirements.filter((r) => r.status !== 'confirmed').sort((a, b) => compareImpact(a.impact, b.impact));

  // Stage 4
  t = Date.now();
  const communication = await generateStructured(provider, {
    system: COMMUNICATION_SYSTEM,
    prompt: buildCommunicationPrompt({
      projectTitle: validated.projectTitle,
      confirmed,
      unresolved,
      contradictions,
    }),
    schema: CommunicationSchema,
    signal,
    stage: 'communication',
  });
  timings.communicationMs = Date.now() - t;

  // Stage 5
  const ctx = { requirements, contradictions, refMap };
  const { questions, warnings: questionWarnings } = validateQuestions(communication.data.questions, ctx);
  const assumptions = validateAssumptions(communication.data.assumptions, ctx);
  const brief = buildBrief({
    projectTitle: validated.projectTitle,
    overview: communication.data.overview,
    requirements,
    contradictions,
    assumptions,
  });
  brief.dependencies = validated.dependencies.map((d) => ({ id: d.id, from: d.from, to: d.to, basis: d.basis }));
  const checklist = buildChecklist(requirements);
  const readiness = assessReadiness({ requirements, contradictions });
  const usage = [...extraction.usage, ...communication.usage];
  const modelsUsed = [...new Set(usage.map((u) => u.model))];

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
