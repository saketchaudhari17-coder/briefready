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
  { key: 'design', title: 'Design requirements', categories: ['design'] },
  // Content (text, photos, logo, menu, footage) is its own section: it was listed under Design, where a
  // "client sends the photos" item read as a design requirement.
  { key: 'content', title: 'Content and assets', categories: ['content'] },
  { key: 'technical', title: 'Technical requirements', categories: ['technical', 'dependency'] },
  { key: 'deliverables', title: 'Deliverables', categories: ['deliverable', 'page'] },
  { key: 'constraints', title: 'Constraints', categories: ['constraint', 'budget'] },
  // What the client said they do NOT want: kept apart so it is never read as a requirement.
  { key: 'outOfScope', title: 'Out of scope', categories: ['exclusion'] },
  { key: 'timeline', title: 'Timeline', categories: ['timeline'] },
  { key: 'clientResponsibilities', title: 'Client responsibilities', categories: ['client_responsibility'] },
  { key: 'developerResponsibilities', title: 'Developer responsibilities', categories: ['developer_responsibility'] },
  { key: 'definitionOfDone', title: 'Definition of done', categories: ['acceptance'] },
];

// The confirmed objective ("Build a website") is the core deliverable, so it is on the checklist too.
const CHECKLIST_CATEGORIES = new Set(['objective', 'feature', 'page', 'deliverable']);

function toItem(r) {
  return {
    id: `${r.id}`,
    text: r.title,
    detail: r.detail,
    sourceIds: [r.id],
  };
}

// "Our marketing team will write all page content", "We'll send the photos", "hum denge": content the client
// says they supply is also a client responsibility, so it is listed in both sections.
const CLIENT_SUPPLIES = /\b(?:we|we'll|we will|our|ours|i|i'll|i will|my|us)\b(?:(?!\byou\b|\byour\b|\baap\b)[^.!?]){0,60}\b(?:provide|write|send|give|supply|share|create|shoot|deliver|handle|arrange|bring)s?\b|\bfrom (?:our|my|us)\b|\b(?:hum|main|hamari|meri) [^.!?]{0,30}\b(?:denge|dunga|dungi|bhejenge|bhej dunga|bhej denge|karenge)\b/i;
const clientSupplies = (r) => r.category === 'content' && r.evidence.some((e) => CLIENT_SUPPLIES.test(e.quote));
const inSection = (s, r) => s.categories.includes(r.category) || (s.key === 'clientResponsibilities' && clientSupplies(r));

export function buildBrief({ projectTitle, overview, requirements, contradictions, assumptions }) {
  const confirmed = requirements.filter((r) => r.status === 'confirmed');
  const unresolved = requirements.filter((r) => r.status !== 'confirmed');

  const sections = BRIEF_SECTIONS.map((s) => {
    const items = confirmed.filter((r) => inSection(s, r)).map(toItem);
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

/** Checklist: only confirmed objective/feature/page/deliverable items. Never unresolved items. */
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
