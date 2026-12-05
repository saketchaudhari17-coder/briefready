import { QUESTION_GROUPS } from '../ai/schemas.js';
import { maxLevel } from './impact.js';
import { unnamedTools } from './honesty.js';

const LEVEL_ORDER = { high: 0, medium: 1, low: 2 };

const CATEGORY_GROUP = {
  objective: 'functional',
  feature: 'functional',
  page: 'functional',
  deliverable: 'functional',
  technical: 'functional',
  dependency: 'functional',
  exclusion: 'functional',
  other: 'functional',
  design: 'design_content',
  content: 'design_content',
  timeline: 'timeline_responsibilities',
  budget: 'timeline_responsibilities',
  constraint: 'timeline_responsibilities',
  client_responsibility: 'timeline_responsibilities',
  developer_responsibility: 'timeline_responsibilities',
  acceptance: 'timeline_responsibilities',
};
const clean = (s) => String(s ?? '').trim();

function resolveIds(ids, refMap, knownIds) {
  const out = [];
  for (const raw of ids ?? []) {
    const v = clean(raw);
    const id = knownIds.has(v) ? v : refMap.get(v);
    if (id && knownIds.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Keep only questions tied to real unresolved items / contradictions, attach
 * a priority derived from the linked items' impact, and sort.
 */
export function validateQuestions(rawQuestions, { requirements, contradictions, refMap }) {
  const unresolvedById = new Map();
  for (const r of requirements) if (r.status !== 'confirmed') unresolvedById.set(r.id, r);
  for (const c of contradictions) unresolvedById.set(c.id, c);
  const known = new Set(unresolvedById.keys());
  // "Build it quickly" with no date anywhere: the deadline is one of the first things to settle,
  // whatever impact the model gave it. With a confirmed date, the model's rating stands.
  const hasConfirmedDate = requirements.some((r) => r.status === 'confirmed' && r.category === 'timeline');
  const isOpenDeadline = (id) => {
    const r = unresolvedById.get(id);
    return !hasConfirmedDate && r && (r.field === 'deadline' || r.category === 'timeline');
  };

  const warnings = [];
  const seen = new Set();
  const questions = [];
  for (const q of rawQuestions ?? []) {
    const text = clean(q.question);
    if (!text) continue;
    const sig = text.toLowerCase();
    if (seen.has(sig)) continue;
    const relatedIds = resolveIds(q.relatedIds, refMap, known);
    if (relatedIds.length === 0) {
      warnings.push(`Dropped a question not linked to any unresolved item: "${text.slice(0, 80)}"`);
      continue;
    }
    seen.add(sig);
    const priority = relatedIds.some(isOpenDeadline) ? 'high' : maxLevel(relatedIds.map((id) => unresolvedById.get(id)?.impact?.level)) ?? 'low';
    const hasContradiction = relatedIds.some((id) => id.startsWith('C'));
    // Deterministic, explainable grouping: critical = contradiction or high impact;
    // otherwise by the category of the first linked item.
    const group =
      hasContradiction || priority === 'high'
        ? 'critical'
        : CATEGORY_GROUP[unresolvedById.get(relatedIds[0])?.category] ?? (QUESTION_GROUPS.includes(q.group) && q.group !== 'critical' ? q.group : 'functional');
    questions.push({ text, group, relatedIds, priority, hasContradiction });
  }

  // Group order, then contradictions first, then impact. Stable sort keeps model order otherwise.
  questions.sort(
    (a, b) =>
      QUESTION_GROUPS.indexOf(a.group) - QUESTION_GROUPS.indexOf(b.group) ||
      Number(b.hasContradiction) - Number(a.hasContradiction) ||
      LEVEL_ORDER[a.priority] - LEVEL_ORDER[b.priority],
  );
  return {
    questions: questions.map(({ hasContradiction, ...q }, i) => ({ id: `Q${i + 1}`, ...q, selected: true })),
    warnings,
  };
}

export function validateAssumptions(rawAssumptions, { requirements, contradictions, refMap, originalText = null }) {
  const known = new Set([
    ...requirements.filter((r) => r.status !== 'confirmed').map((r) => r.id),
    ...contradictions.map((c) => c.id),
  ]);
  return (rawAssumptions ?? [])
    .map((a) => ({ text: clean(a.text), reason: clean(a.reason), relatedIds: resolveIds(a.relatedIds, refMap, known) }))
    .filter((a) => a.text && a.relatedIds.length > 0)
    // An assumption may propose a decision, but never introduce a platform or tool the client did not name.
    .filter((a) => originalText == null || unnamedTools(`${a.text} ${a.reason}`, originalText).length === 0)
    .slice(0, 8)
    .map((a, i) => ({ id: `A${i + 1}`, ...a, status: 'requires_approval' }));
}
