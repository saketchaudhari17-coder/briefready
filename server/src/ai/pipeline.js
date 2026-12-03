import { randomUUID } from 'node:crypto';
import { AppError } from '../errors.js';
import { CommunicationSchema, ExtractionSchema } from './schemas.js';
import {
  COMMUNICATION_SYSTEM,
  EXTRACTION_SYSTEM,
  buildCommunicationPrompt,
  buildExtractionPrompt,
} from './prompts.js';
import { generateStructured } from './structured.js';
import { validateExtraction } from '../validate/validateExtraction.js';
import { checkInvariants } from '../validate/invariants.js';
import { compareImpact } from '../analysis/impact.js';
import { buildBrief, buildChecklist } from '../analysis/brief.js';
import { validateAssumptions, validateQuestions } from '../analysis/questions.js';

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
export async function analyzeRequest(originalText, { provider, mode = 'live', signal } = {}) {
  const started = Date.now();
  const timings = {};

  // Stage 1
  let t = Date.now();
  const extraction = await generateStructured(provider, {
    system: EXTRACTION_SYSTEM,
    prompt: buildExtractionPrompt(originalText),
    schema: ExtractionSchema,
    signal,
    stage: 'extraction',
  });
  timings.extractionMs = Date.now() - t;

  // Stages 2 + 3
  const validated = validateExtraction(extraction.data, originalText);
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
  const checklist = buildChecklist(requirements);
  const usage = [...extraction.usage, ...communication.usage];
  const modelsUsed = [...new Set(usage.map((u) => u.model))];

  const result = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    mode,
    provider: provider.name,
    model: modelsUsed.join(', '),
    originalText,
    analysis: {
      projectTitle: validated.projectTitle,
      summary: validated.summary,
      requirements,
      contradictions,
      suspiciousInstructions: validated.suspiciousInstructions,
    },
    brief,
    checklist,
    questions,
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
