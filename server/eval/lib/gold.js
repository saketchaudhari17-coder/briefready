import { readFile } from 'node:fs/promises';
import { DECISION_FIELDS, CATEGORIES } from '../../src/ai/schemas.js';
import { createEvidenceIndex, locateQuote } from '../../src/validate/evidence.js';
import { spanOverlap, MATCH_THRESHOLD } from './match.js';

/**
 * Gold-label format (authored JSONL, one request per line):
 * {
 *   id, domain, traits[], request,
 *   confirmed:      [{ cat, title, q: [verbatim quotes] }],
 *   unclear:        [{ cat, title, q: [...], clarify }],
 *   missing:        [{ field, why }],            // field from DECISION_FIELDS
 *   contradictions: [{ a, b, why }],              // verbatim quotes
 *   mustNotConfirm: [phrases],                    // assumption traps: must never appear as confirmed
 *   risks: [..], questions: [..]                  // reference material (not scored automatically)
 * }
 */

export const DOMAINS = [
  'ecommerce',
  'business',
  'portfolio',
  'mobile',
  'saas',
  'management',
  'education',
  'booking',
  'ai',
  'freelance',
];

export const TRAITS = [
  'vague',
  'moderate',
  'detailed',
  'contradictory',
  'incomplete_deadline',
  'unclear_responsibilities',
  'ambiguous_features',
  'misleading_assumptions',
  'injection',
  'context_probe',
];

export async function readJsonl(path) {
  const text = await readFile(path, 'utf8');
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l, i) => {
      try {
        return JSON.parse(l);
      } catch (e) {
        throw new Error(`${path}:${i + 1}: invalid JSON (${e.message})`);
      }
    });
}

/** Validate one record; returns a list of problems (empty = valid). Adds resolved spans in place. */
export function validateGold(rec) {
  const p = [];
  const need = (cond, msg) => { if (!cond) p.push(msg); };
  need(typeof rec.id === 'string' && rec.id, 'missing id');
  need(DOMAINS.includes(rec.domain), `unknown domain "${rec.domain}"`);
  need(Array.isArray(rec.traits) && rec.traits.length > 0, 'traits required');
  for (const t of rec.traits ?? []) need(TRAITS.includes(t), `unknown trait "${t}"`);
  need(typeof rec.request === 'string' && rec.request.length >= 20, 'request too short');
  if (p.length) return p;

  const index = createEvidenceIndex(rec.request);
  const resolve = (q, where) => {
    const r = locateQuote(index, q);
    if (!r.found) p.push(`${where}: quote not found verbatim: "${q}"`);
    return r.found ? r.spans : [];
  };

  for (const [kind, list] of [['confirmed', rec.confirmed ?? []], ['unclear', rec.unclear ?? []]]) {
    list.forEach((it, i) => {
      need(CATEGORIES.includes(it.cat), `${kind}[${i}] unknown category "${it.cat}"`);
      need(it.title, `${kind}[${i}] missing title`);
      need(Array.isArray(it.q) && it.q.length > 0, `${kind}[${i}] needs at least one quote`);
      it.spans = (it.q ?? []).flatMap((q) => resolve(q, `${kind}[${i}]`));
      if (kind === 'unclear') need(it.clarify, `unclear[${i}] missing clarify`);
    });
  }
  (rec.missing ?? []).forEach((m, i) => {
    need(DECISION_FIELDS.includes(m.field) && !['none', 'other'].includes(m.field), `missing[${i}] bad field "${m.field}"`);
    need(m.why, `missing[${i}] missing why`);
    need(!m.q, `missing[${i}] must not carry evidence`);
  });
  // A span cannot be both confirmed and unclear: the matcher could not tell them apart.
  for (const [i, c] of (rec.confirmed ?? []).entries()) {
    for (const [j, u] of (rec.unclear ?? []).entries()) {
      if (c.spans?.length && u.spans?.length && spanOverlap(c.spans, u.spans) >= MATCH_THRESHOLD) {
        p.push(`confirmed[${i}] and unclear[${j}] quote overlapping text`);
      }
    }
  }
  const fields = (rec.missing ?? []).map((m) => m.field);
  need(new Set(fields).size === fields.length, 'duplicate missing fields');
  (rec.contradictions ?? []).forEach((c, i) => {
    c.aSpans = resolve(c.a, `contradictions[${i}].a`);
    c.bSpans = resolve(c.b, `contradictions[${i}].b`);
    need(c.why, `contradictions[${i}] missing why`);
  });
  need(Array.isArray(rec.questions) && rec.questions.length > 0, 'reference questions required');
  return p;
}
