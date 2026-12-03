import { createEvidenceIndex, locateQuote } from './evidence.js';
import { computeImpact } from '../analysis/impact.js';

const MAX_REQUIREMENTS = 80;
const MAX_CONTRADICTIONS = 20;

const clean = (s) => String(s ?? '').trim();
const key = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function verifyAll(index, quotes) {
  const verified = [];
  const rejected = [];
  const seen = new Set();
  for (const q of quotes ?? []) {
    const r = locateQuote(index, q);
    if (r.found) {
      const sig = r.spans.map((s) => `${s.start}-${s.end}`).join(',');
      if (seen.has(sig)) continue;
      seen.add(sig);
      verified.push({ quote: r.matchedText, spans: r.spans });
    } else if (clean(q)) {
      rejected.push({ quote: clean(q), reason: r.reason });
    }
  }
  return { verified, rejected };
}

/**
 * Deterministic validation of the model's extraction against the original text.
 *
 * Guarantees:
 *  - every confirmed/unclear item carries at least one quote that exists verbatim
 *    (modulo case/whitespace/typography) in the request; otherwise it is
 *    downgraded to `needs_review` and never shown as confirmed;
 *  - missing items carry no evidence and are never represented as client decisions;
 *  - duplicates are merged;
 *  - contradictions keep both statements (never resolved), and are flagged if
 *    either statement cannot be located;
 *  - suspicious embedded instructions are reported only if they really exist.
 */
export function validateExtraction(extraction, sourceText, { contradictionGuard = true } = {}) {
  const index = createEvidenceIndex(sourceText);
  const warnings = [];
  const stats = {
    received: extraction.requirements?.length ?? 0,
    duplicatesMerged: 0,
    downgradedToReview: 0,
    evidenceRejected: 0,
    contradictionsFlagged: 0,
  };

  // 1. Normalise and merge duplicates (same status + same title).
  const merged = [];
  const byKey = new Map();
  for (const raw of (extraction.requirements ?? []).slice(0, MAX_REQUIREMENTS)) {
    const title = clean(raw.title);
    if (!title) continue;
    const k = `${raw.status}|${key(title)}`;
    if (byKey.has(k)) {
      const existing = byKey.get(k);
      existing.evidence.push(...(raw.evidence ?? []));
      stats.duplicatesMerged++;
      continue;
    }
    const item = { ...raw, title, evidence: [...(raw.evidence ?? [])] };
    byKey.set(k, item);
    merged.push(item);
  }
  if ((extraction.requirements?.length ?? 0) > MAX_REQUIREMENTS) {
    warnings.push(`Only the first ${MAX_REQUIREMENTS} extracted items were kept.`);
  }

  // 2. Verify evidence and enforce classification rules.
  const refMap = new Map(); // model ref -> our id
  const requirements = merged.map((raw, i) => {
    const id = `R${i + 1}`;
    if (raw.ref) refMap.set(clean(raw.ref), id);
    const { verified, rejected } = verifyAll(index, raw.evidence);
    stats.evidenceRejected += rejected.length;
    const flags = [];
    let status = raw.status;

    if (raw.status === 'confirmed' || raw.status === 'unclear') {
      if (verified.length === 0) {
        status = 'needs_review';
        stats.downgradedToReview++;
        flags.push(
          raw.status === 'confirmed'
            ? 'The AI marked this as confirmed, but no exact supporting quote exists in the request. It is NOT confirmed.'
            : 'The AI marked this as unclear, but its quoted wording does not exist in the request.',
        );
      } else if (rejected.length > 0) {
        flags.push(`${rejected.length} quoted phrase(s) could not be found in the request and were discarded.`);
      }
    } else if (raw.status === 'missing') {
      if (verified.length > 0) {
        status = 'needs_review';
        stats.downgradedToReview++;
        flags.push('Marked as missing, but it cites wording from the request. Check whether it was actually mentioned.');
      }
    }

    const evidence = status === 'missing' ? [] : verified;
    const unresolved = status !== 'confirmed';
    return {
      id,
      category: raw.category,
      status,
      claimedStatus: raw.status,
      title: raw.title,
      detail: clean(raw.detail),
      evidence,
      rejectedEvidence: rejected,
      clarificationNeeded: unresolved ? clean(raw.clarificationNeeded) : '',
      field: unresolved ? (raw.field && raw.field !== 'none' ? raw.field : 'other') : null,
      whyItMatters: unresolved ? clean(raw.whyItMatters) : '',
      impact: unresolved ? computeImpact(raw.impact) : null,
      flags,
    };
  });

  // 3. Contradictions: verify both sides, never resolve.
  const contradictions = [];
  for (const raw of (extraction.contradictions ?? []).slice(0, MAX_CONTRADICTIONS)) {
    const a = locateQuote(index, raw.statementA);
    const b = locateQuote(index, raw.statementB);
    if (a.found && b.found && a.spans[0].start === b.spans[0].start && a.spans[0].end === b.spans[0].end) {
      warnings.push('A contradiction comparing a statement with itself was discarded.');
      continue;
    }
    const flags = [];
    let status = 'open';
    if (!a.found || !b.found) {
      status = 'needs_review';
      stats.contradictionsFlagged++;
      flags.push('One or both statements could not be located in the request. Verify before acting on this.');
    }
    const id = `C${contradictions.length + 1}`;
    if (raw.ref) refMap.set(clean(raw.ref), id);
    contradictions.push({
      id,
      status,
      statementA: a.found ? { quote: a.matchedText, spans: a.spans, verified: true } : { quote: clean(raw.statementA), spans: [], verified: false },
      statementB: b.found ? { quote: b.matchedText, spans: b.spans, verified: true } : { quote: clean(raw.statementB), spans: [], verified: false },
      reason: clean(raw.reason),
      clarificationNeeded: clean(raw.clarificationNeeded),
      impact: computeImpact(raw.impact),
      resolved: false,
      resolutionNote: '',
      flags,
    });
  }

  // 3b. Contradiction guard: a statement that a verified contradiction puts in
  //     doubt cannot stay "confirmed". It becomes "unclear" and points at the
  //     contradiction; nothing is resolved or rewritten.
  if (contradictionGuard) {
    stats.heldByContradiction = applyContradictionGuard(requirements, contradictions);
  }

  // 4. Dependencies: both ends must exist; "explicit" requires a verified quote,
  //    otherwise it is downgraded to "inferred" (never claimed as the client's words).
  const dependencies = [];
  const depSeen = new Set();
  for (const raw of (extraction.dependencies ?? []).slice(0, 30)) {
    const from = refMap.get(clean(raw.from));
    const to = refMap.get(clean(raw.to));
    if (!from?.startsWith('R') || !to?.startsWith('R') || from === to) {
      stats.dependenciesDropped = (stats.dependenciesDropped ?? 0) + 1;
      continue;
    }
    const sig = `${from}>${to}`;
    if (depSeen.has(sig)) continue;
    depSeen.add(sig);
    const flags = [];
    let basis = raw.basis === 'explicit' ? 'explicit' : 'inferred';
    let evidence = [];
    if (basis === 'explicit') {
      const { verified } = verifyAll(index, raw.evidence);
      if (verified.length === 0) {
        basis = 'inferred';
        flags.push('Claimed as stated by the client, but no supporting quote was found; shown as inferred.');
      } else {
        evidence = verified;
      }
    }
    dependencies.push({ id: `D${dependencies.length + 1}`, from, to, basis, evidence, explanation: clean(raw.explanation), flags });
  }

  // 5. Suspicious embedded instructions (prompt-injection attempts in the request).
  const suspiciousInstructions = [];
  for (const q of extraction.suspiciousInstructions ?? []) {
    const r = locateQuote(index, q);
    if (r.found) suspiciousInstructions.push({ quote: r.matchedText, spans: r.spans });
  }

  if (stats.downgradedToReview > 0) {
    warnings.push(
      `${stats.downgradedToReview} item(s) could not be backed by exact evidence and were moved to "Needs review".`,
    );
  }

  return {
    projectTitle: clean(extraction.projectTitle) || 'Untitled project',
    summary: clean(extraction.summary),
    requirements,
    contradictions,
    dependencies,
    suspiciousInstructions,
    refMap,
    warnings,
    stats,
  };
}

/** Demote confirmed items whose evidence is one side of an open, verified contradiction. Mutates; returns count. */
export function applyContradictionGuard(requirements, contradictions) {
  let held = 0;
  for (const c of contradictions) {
    if (c.status !== 'open') continue;
    const sides = [...c.statementA.spans, ...c.statementB.spans];
    for (const r of requirements) {
      if (r.status !== 'confirmed') continue;
      const hit = r.evidence.some((e) => (e.spans ?? []).some((sp) => sides.some((cs) => overlapRatio(sp, cs) >= 0.5)));
      if (!hit) continue;
      r.status = 'unclear';
      r.clarificationNeeded = c.clarificationNeeded || `Resolve conflict ${c.id}.`;
      r.field = 'other';
      r.whyItMatters = c.reason;
      r.impact = c.impact;
      r.flags = [...(r.flags ?? []), `Stated by the client, but it conflicts with another statement (${c.id}). Held as unclear until the client resolves the conflict.`];
      held++;
    }
  }
  return held;
}

function overlapRatio(a, b) {
  const inter = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  if (inter <= 0) return 0;
  return inter / Math.min(a.end - a.start, b.end - b.start);
}
