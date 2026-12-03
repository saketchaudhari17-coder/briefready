import { compareImpact } from './impact.js';

export const TBC = 'TO BE CONFIRMED';

/**
 * Brief sections and which requirement categories feed them.
 * Only CONFIRMED requirements become section items. Unresolved items in the
 * same categories are attached as `pending` so the section can show exactly
 * what is still TO BE CONFIRMED.
 */
export const BRIEF_SECTIONS = [
  { key: 'objectives', title: 'Project objectives', categories: ['objective'] },
  { key: 'functional', title: 'Functional requirements', categories: ['feature', 'page'] },
  { key: 'design', title: 'Design requirements', categories: ['design', 'content'] },
  { key: 'technical', title: 'Technical requirements', categories: ['technical', 'dependency'] },
  { key: 'deliverables', title: 'Deliverables', categories: ['deliverable', 'page'] },
  { key: 'constraints', title: 'Constraints', categories: ['constraint', 'budget', 'exclusion'] },
  { key: 'timeline', title: 'Timeline', categories: ['timeline'] },
  { key: 'clientResponsibilities', title: 'Client responsibilities', categories: ['client_responsibility'] },
  { key: 'developerResponsibilities', title: 'Developer responsibilities', categories: ['developer_responsibility'] },
  { key: 'definitionOfDone', title: 'Definition of done', categories: ['acceptance'] },
];

const CHECKLIST_CATEGORIES = new Set(['feature', 'page', 'deliverable']);

function toItem(r) {
  return {
    id: `${r.id}`,
    text: r.title,
    detail: r.detail,
    sourceIds: [r.id],
  };
}

export function buildBrief({ projectTitle, overview, requirements, contradictions, assumptions }) {
  const confirmed = requirements.filter((r) => r.status === 'confirmed');
  const unresolved = requirements.filter((r) => r.status !== 'confirmed');

  const sections = BRIEF_SECTIONS.map((s) => {
    const items = confirmed.filter((r) => s.categories.includes(r.category)).map(toItem);
    const pending = unresolved.filter((r) => s.categories.includes(r.category)).map((r) => r.id);
    return {
      key: s.key,
      title: s.title,
      items,
      pending,
      status: items.length > 0 ? 'has_confirmed' : 'to_be_confirmed',
      placeholder: items.length > 0 ? null : TBC,
    };
  });

  const openContradictions = contradictions.filter((c) => !c.resolved);
  const unresolvedDecisions = [
    ...openContradictions.map((c) => ({ id: c.id, kind: 'contradiction', impact: c.impact })),
    ...unresolved.map((r) => ({ id: r.id, kind: r.status, impact: r.impact })),
  ]
    .sort((a, b) => compareImpact(a.impact, b.impact))
    .map(({ id, kind }) => ({ id, kind }));

  return {
    title: { value: projectTitle, isWorkingTitle: true },
    overview: overview?.trim() ? overview.trim() : TBC,
    confirmedRequirements: confirmed.map(toItem),
    sections,
    unresolvedDecisions,
    assumptions,
  };
}

/** Checklist: only confirmed feature/page/deliverable items. Never unresolved items. */
export function buildChecklist(requirements) {
  return requirements
    .filter((r) => r.status === 'confirmed' && CHECKLIST_CATEGORIES.has(r.category))
    .map((r, i) => ({
      id: `T${i + 1}`,
      description: r.title,
      detail: r.detail,
      sourceId: r.id,
      sourceQuote: r.evidence[0]?.quote ?? '',
      status: 'not_started',
      priority: 'medium',
    }));
}
