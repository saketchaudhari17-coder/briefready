import { randomUUID } from 'node:crypto';
import { ScopeComparisonSchema } from './schemas.js';
import { SCOPE_SYSTEM, buildScopePrompt } from './prompts.js';
import { generateStructured } from './structured.js';
import { createEvidenceIndex, locateQuote } from '../validate/evidence.js';
import { computeImpact, compareImpact } from '../analysis/impact.js';
import { describeMasked, findPiiIn, maskText, maskDeep, unmaskDeep } from './pii.js';

const clean = (s) => String(s ?? '').trim();
const UNRESOLVED = new Set(['unclear', 'missing', 'needs_review']);

const MOVE_RE = /\b(move[ds]?|moving|shift(?:ed|ing)?|push(?:ed|ing)?|postpone[ds]?|defer(?:red|ring)?|delay(?:ed|ing)?|reschedul(?:e[ds]?|ing)|phase\s*2|v2|next\s+phase|later\s+phase|priorit(?:y|ise|ize)|earlier|instead\s+of|swap(?:ped|ping)?|replac(?:e[ds]?|ing)|pull(?:ed|ing)?\s+(?:forward|earlier))\b/i;

/**
 * Deterministic scope tag for every reply change:
 *  - removed:   client drops a baseline item
 *  - moved:     deadline/schedule/phase/priority shift, or swapping one deliverable for another
 *  - added:     new item or an expanding modification to an existing item
 *  - clarified: resolves an open unclear/missing item (or confirms existing scope) without expanding
 */
export function classifyScopeTag(change, baselineItems = []) {
  const type = change?.type;
  if (type === 'removed') return 'removed';

  const text = `${change?.title ?? ''} ${change?.detail ?? ''} ${(change?.evidence ?? []).map((e) => (typeof e === 'string' ? e : e?.quote ?? '')).join(' ')}`;
  const touchesTimeline = baselineItems.some((b) => String(b?.category).toLowerCase() === 'timeline');

  if (type === 'modified') {
    if (touchesTimeline || MOVE_RE.test(text)) return 'moved';
    if (change?.scopeEffect === 'reduces') return 'removed';
    if (change?.scopeEffect === 'expands') return 'added';
    return 'clarified';
  }
  if (type === 'new') {
    if (/\b(?:instead\s+of|swap(?:ped|ping)?\s+for|replac(?:e[ds]?|ing))\b/i.test(text) && (change?.baselineIds?.length || change?.affectedIds?.length)) {
      return 'moved';
    }
    return 'added';
  }
  if (type === 'resolves' || type === 'already_included') {
    if (change?.scopeEffect === 'expands') return 'added';
    return 'clarified';
  }
  return 'clarified';
}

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
 * baseline. Masks personal data (emails/phones) before calling the AI provider,
 * restores tokens before quote verification, flags verified contradictions
 * against confirmed baseline items, and tags every change deterministically as
 * added / removed / moved / clarified. Nothing is ever auto-approved.
 */
export async function compareScope({ baseline, newText }, { provider, signal } = {}) {
  const started = Date.now();
  const base = normalizeBaseline(baseline);
  const byId = new Map(base.map((r) => [r.id, r]));

  // Personal data and secrets never reach the AI provider: masked here, restored before verification
  // (the same rule as the main analysis, ai/pipeline.js).
  const pii = findPiiIn(newText, base.map((r) => [r.title, r.detail]));
  const out = await generateStructured(provider, {
    system: SCOPE_SYSTEM,
    prompt: buildScopePrompt({ baseline: maskDeep(base, pii), newText: maskText(newText, pii) }),
    schema: ScopeComparisonSchema,
    signal,
    stage: 'scope comparison',
  });
  const restored = unmaskDeep(out.data, pii);
  const index = createEvidenceIndex(newText);
  const warnings = [];
  if (pii.length) warnings.push(describeMasked(pii));
  const changes = [];

  for (const raw of (restored.changes ?? []).slice(0, 60)) {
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

    const baseItems = baselineIds.map((id) => byId.get(id)).filter(Boolean);
    const scopeTag = classifyScopeTag(
      { type, title: clean(raw.title), detail: clean(raw.detail), evidence, baselineIds, affectedIds, scopeEffect: raw.scopeEffect },
      baseItems,
    );

    changes.push({
      id: `S${changes.length + 1}`,
      type,
      scopeTag,
      status,
      decision: 'pending',
      title: clean(raw.title),
      detail: clean(raw.detail),
      evidence,
      baselineIds,
      affectedIds,
      scopeEffect: raw.scopeEffect,
      clarificationNeeded: clean(raw.clarificationNeeded),
      impact: computeImpact(raw.impact),
      flags,
    });
  }

  changes.sort((a, b) => compareImpact(a.impact, b.impact));

  // Verify reply contradictions against confirmed baseline items and verbatim quotes in newText.
  // Unverified contradictions are dropped so we never accuse the client without exact evidence.
  const contradictions = [];
  const seenConflict = new Set();
  for (const raw of (restored.contradictions ?? []).slice(0, 30)) {
    const baselineId = clean(raw.baselineId);
    const baseItem = byId.get(baselineId);
    if (!baseItem || baseItem.status !== 'confirmed') continue;
    const loc = locateQuote(index, raw.replyQuote);
    if (!loc.found) continue;
    const dedupeKey = `${baselineId}::${loc.matchedText.toLowerCase()}`;
    if (seenConflict.has(dedupeKey)) continue;
    seenConflict.add(dedupeKey);

    const baselineQuote = clean(raw.baselineQuote) || baseItem.detail || baseItem.title;
    contradictions.push({
      id: `SC${contradictions.length + 1}`,
      baselineId,
      baselineTitle: baseItem.title,
      baselineQuote,
      replyQuote: loc.matchedText,
      spans: loc.spans,
      reason: clean(raw.reason) || `Conflicts with earlier agreed "${baseItem.title}".`,
      clarificationNeeded:
        clean(raw.clarificationNeeded) ||
        `Earlier we agreed on "${baselineQuote}" (${baseItem.title}), and your reply says "${loc.matchedText}". Which one should we follow?`,
    });
  }

  // Unchanged = baseline items the new message does not touch (computed, not asked of the model).
  const touched = new Set([
    ...changes.flatMap((c) => [...c.baselineIds, ...c.affectedIds]),
    ...contradictions.map((c) => c.baselineId),
  ]);
  const unchanged = base.filter((r) => !touched.has(r.id)).map((r) => r.id);

  const suspiciousInstructions = [];
  for (const q of restored.suspiciousInstructions ?? []) {
    const r = locateQuote(index, q);
    if (r.found) suspiciousInstructions.push({ quote: r.matchedText, spans: r.spans });
  }

  const countType = (t) => changes.filter((c) => c.type === t).length;
  const countTag = (t) => changes.filter((c) => c.scopeTag === t).length;
  const scopeExpansion =
    changes.some((c) => ['new', 'modified'].includes(c.type) && c.scopeEffect === 'expands') ||
    contradictions.length > 0;

  if (changes.some((c) => c.status === 'needs_review')) {
    warnings.push('Some changes could not be verified against the new message and are marked "needs review".');
  }

  const verdict =
    contradictions.length > 0
      ? `${contradictions.length} new ${contradictions.length === 1 ? 'conflict' : 'conflicts'} with agreed scope detected. Resolve with the client before accepting.`
      : scopeExpansion
        ? 'This message expands the agreed scope. Agree cost and timeline before accepting.'
        : changes.length === 0
          ? 'No requirement-relevant changes found.'
          : 'No scope expansion detected; review the listed changes.';

  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    provider: provider.name,
    model: [...new Set(out.usage.map((u) => u.model))].join(', '),
    newText,
    summary: {
      new: countType('new'),
      modified: countType('modified'),
      removed: countTag('removed'),
      added: countTag('added'),
      moved: countTag('moved'),
      clarified: countTag('clarified'),
      contradictions: contradictions.length,
      alreadyIncluded: countType('already_included'),
      resolves: countType('resolves'),
      unchanged: unchanged.length,
      scopeExpansion,
      verdict,
    },
    changes,
    contradictions,
    unchanged,
    suspiciousInstructions,
    warnings,
    note: 'No change is applied automatically. Each change stays "pending" until the user accepts or rejects it.',
    meta: { durationMs: Date.now() - started, attempts: out.attempts, usage: out.usage, piiMasked: pii.length },
  };
}
