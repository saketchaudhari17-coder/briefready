import { randomUUID } from 'node:crypto';
import { ScopeComparisonSchema } from './schemas.js';
import { SCOPE_SYSTEM, buildScopePrompt } from './prompts.js';
import { generateStructured } from './structured.js';
import { createEvidenceIndex, locateQuote } from '../validate/evidence.js';
import { computeImpact, compareImpact } from '../analysis/impact.js';
import { describeMasked, findPiiIn, maskText, maskDeep, unmaskDeep } from './pii.js';
import { finishReplyContradictions, joinPrior, numericReplyConflicts, scopeTagFor, verifyReplyContradictions } from '../analysis/replyConflicts.js';

const clean = (s) => String(s ?? '').trim();
const UNRESOLVED = new Set(['unclear', 'missing', 'needs_review']);

/**
 * Normalise a baseline: accepts a full /analyse result, or { requirements: [...] }.
 * Only id/title/status/category/detail are used.
 */
export function normalizeBaseline(input) {
  const list = input?.analysis?.requirements ?? input?.requirements ?? [];
  return list
    .filter((r) => r && r.id && r.title)
    .slice(0, 150)
    .map((r) => ({
      id: clean(r.id),
      title: clean(r.title).slice(0, 200),
      status: ['confirmed', 'unclear', 'missing', 'needs_review'].includes(r.status) ? r.status : 'confirmed',
      category: clean(r.category) || 'other',
      detail: clean(r.detail).slice(0, 400),
    }));
}

/**
 * Scope Change Intelligence: compare a new client message with an existing
 * baseline. Every change is evidence-checked against the NEW message and
 * returned with decision "pending": nothing is ever auto-approved.
 */
export async function compareScope({ baseline, newText, priorText }, { provider, signal } = {}) {
  const started = Date.now();
  const base = normalizeBaseline(baseline);
  const byId = new Map(base.map((r) => [r.id, r]));
  // The client's earlier messages (first request, then earlier replies): used only to quote contradictions.
  const prior = joinPrior(priorText);

  // Personal data and secrets never reach the AI provider: masked here, restored before verification
  // (the same rule as the main analysis, ai/pipeline.js).
  const pii = findPiiIn(newText, prior.text, base.map((r) => [r.title, r.detail]));
  const out = await generateStructured(provider, {
    system: SCOPE_SYSTEM,
    prompt: buildScopePrompt({ baseline: maskDeep(base, pii), newText: maskText(newText, pii), priorText: maskText(prior.text, pii) }),
    schema: ScopeComparisonSchema,
    signal,
    stage: 'scope comparison',
  });
  out.data = unmaskDeep(out.data, pii);

  const index = createEvidenceIndex(newText);
  const warnings = [];
  if (pii.length) warnings.push(describeMasked(pii));
  const changes = [];

  for (const raw of out.data.changes.slice(0, 60)) {
    const flags = [];
    const evidence = [];
    for (const q of raw.evidence ?? []) {
      const r = locateQuote(index, q);
      if (r.found) evidence.push({ quote: r.matchedText, spans: r.spans });
    }
    const baselineIds = (raw.baselineIds ?? []).map(clean).filter((id) => byId.has(id));
    const affectedIds = (raw.affectedIds ?? []).map(clean).filter((id) => byId.has(id) && !baselineIds.includes(id));
    let type = raw.type;
    let status = 'pending';

    if (evidence.length === 0) {
      status = 'needs_review';
      flags.push('No exact quote from the new message supports this change.');
    }
    if (['modified', 'removed', 'already_included', 'resolves'].includes(type) && baselineIds.length === 0) {
      status = 'needs_review';
      flags.push(`Marked "${type}" but it does not reference a valid baseline item.`);
    }
    if (type === 'resolves' && baselineIds.length > 0 && !baselineIds.some((id) => UNRESOLVED.has(byId.get(id).status))) {
      flags.push('Marked as resolving an open question, but the referenced baseline items were already confirmed; treated as a modification.');
      type = 'modified';
    }
    if (type === 'already_included' && baselineIds.some((id) => byId.get(id).status !== 'confirmed')) {
      flags.push('The referenced baseline item is not confirmed yet, so this is not fully "already included".');
    }

    changes.push({
      id: `S${changes.length + 1}`,
      type,
      status,
      decision: 'pending',
      title: clean(raw.title),
      detail: clean(raw.detail),
      evidence,
      baselineIds,
      affectedIds,
      scopeEffect: raw.scopeEffect,
      scopeTag: scopeTagFor({ type, scopeEffect: raw.scopeEffect }),
      clarificationNeeded: clean(raw.clarificationNeeded),
      impact: computeImpact(raw.impact),
      flags,
    });
  }

  changes.sort((a, b) => compareImpact(a.impact, b.impact));

  // Contradictions with what the client said earlier: quoted on both sides or dropped, plus the number check.
  const verified = verifyReplyContradictions(out.data.contradictions, { prior, newIndex: index, baseline: base, baselineIds: new Set(byId.keys()) });
  if (verified.dropped) warnings.push(`${verified.dropped} possible conflict(s) with earlier messages were left out because they could not be quoted exactly on both sides.`);
  const contradictions = finishReplyContradictions({ verified: verified.contradictions, numeric: numericReplyConflicts(prior, newText), changes });

  // Unchanged = baseline items the new message does not touch (computed, not asked of the model).
  const touched = new Set(changes.flatMap((c) => [...c.baselineIds, ...c.affectedIds]));
  const unchanged = base.filter((r) => !touched.has(r.id)).map((r) => r.id);

  const suspiciousInstructions = [];
  for (const q of out.data.suspiciousInstructions ?? []) {
    const r = locateQuote(index, q);
    if (r.found) suspiciousInstructions.push({ quote: r.matchedText, spans: r.spans });
  }

  const count = (t) => changes.filter((c) => c.type === t).length;
  const scopeExpansion = changes.some((c) => ['new', 'modified'].includes(c.type) && c.scopeEffect === 'expands');
  if (changes.some((c) => c.status === 'needs_review')) {
    warnings.push('Some changes could not be verified against the new message and are marked "needs review".');
  }

  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    provider: provider.name,
    model: [...new Set(out.usage.map((u) => u.model))].join(', '),
    newText,
    summary: {
      new: count('new'),
      modified: count('modified'),
      removed: count('removed'),
      alreadyIncluded: count('already_included'),
      resolves: count('resolves'),
      unchanged: unchanged.length,
      scopeExpansion,
      contradictions: contradictions.length,
      tags: Object.fromEntries(['added', 'removed', 'moved', 'clarified'].map((t) => [t, changes.filter((c) => c.scopeTag === t).length])),
      verdict: contradictions.length
        ? 'This message conflicts with something the client said earlier. Agree which one holds before accepting.'
        : scopeExpansion
        ? 'This message expands the agreed scope. Agree cost and timeline before accepting.'
        : changes.length === 0
          ? 'No requirement-relevant changes found.'
          : 'No scope expansion detected; review the listed changes.',
    },
    changes,
    contradictions,
    priorMessages: prior.messages.length,
    unchanged,
    suspiciousInstructions,
    warnings,
    note: 'No change is applied automatically. Each change stays "pending" until the user accepts or rejects it.',
    meta: { durationMs: Date.now() - started, attempts: out.attempts, usage: out.usage },
  };
}
