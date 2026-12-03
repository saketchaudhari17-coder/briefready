import { jaccard } from './match.js';

/**
 * Few-shot retrieval: picks the k TRAIN examples most lexically similar to the
 * new request. This is prompting with examples, not training: model weights
 * are unchanged. Only the train split is ever used.
 */
export function selectFewShot(text, train, k = 2) {
  return train
    .map((r) => ({ r, s: jaccard(text, r.request) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, k)
    .map(({ r }) => toExample(r));
}

/** Convert a gold record into an abridged example of the extraction output. */
export function toExample(rec) {
  let n = 0;
  const ref = () => `r${++n}`;
  const requirements = [
    ...(rec.confirmed ?? []).map((c) => ({ ref: ref(), category: c.cat, status: 'confirmed', title: c.title, evidence: c.q, field: 'none' })),
    ...(rec.unclear ?? []).map((u) => ({ ref: ref(), category: u.cat, status: 'unclear', title: u.title, evidence: u.q, field: u.field ?? 'other', clarificationNeeded: u.clarify })),
    ...(rec.missing ?? []).map((m) => ({ ref: ref(), category: 'other', status: 'missing', title: m.field.replace(/_/g, ' '), evidence: [], field: m.field, whyItMatters: m.why })),
  ];
  return {
    request: rec.request,
    output: {
      requirements,
      contradictions: (rec.contradictions ?? []).map((c) => ({ statementA: c.a, statementB: c.b, reason: c.why })),
      suspiciousInstructions: rec.traits.includes('injection') ? ['(the embedded instruction text, quoted exactly)'] : [],
    },
  };
}
