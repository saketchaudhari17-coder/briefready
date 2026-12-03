import { READINESS_CONFIG } from './readiness.config.js';

/**
 * Project Readiness Assessment.
 *
 * A transparent, rule-based score (0-100) computed only from the validated
 * analysis. Every criterion returns its value, weight, contribution and a
 * plain-language explanation. It summarises how many decisions are settled;
 * it does not predict project success.
 */

const OPEN_WEIGHT = { high: 1, medium: 0.6, low: 0.3 };
const round2 = (n) => Math.round(n * 100) / 100;

function ratio(confirmed, open) {
  const total = confirmed + open;
  return total === 0 ? null : confirmed / total;
}

export function assessReadiness({ requirements, contradictions }, config = READINESS_CONFIG) {
  const confirmed = requirements.filter((r) => r.status === 'confirmed');
  const open = requirements.filter((r) => r.status !== 'confirmed');
  const openContradictions = contradictions.filter((c) => !c.resolved);
  const inCats = (list, cats) => list.filter((r) => cats.includes(r.category));
  const openFields = (fields) => open.filter((r) => fields.includes(r.field));

  const c = {};

  // Requirement completeness (open items weighted by impact).
  {
    const openWeight = open.reduce((s, r) => s + (OPEN_WEIGHT[r.impact?.level] ?? 0.6), 0);
    const total = confirmed.length + openWeight;
    const value = total === 0 ? 0 : confirmed.length / total;
    c.requirementCompleteness = {
      value,
      explanation: `${confirmed.length} confirmed vs ${open.length} open item(s) (impact-weighted ${round2(openWeight)}).`,
    };
  }

  // Deadline clarity.
  {
    const confirmedTimeline = inCats(confirmed, ['timeline']);
    const openTimeline = [...inCats(open, ['timeline']), ...openFields(['deadline'])];
    const uniqueOpen = [...new Set(openTimeline)];
    const timelineConflict = openContradictions.some((x) =>
      /(day|week|month|deadline|date|asap|launch|by\s)/i.test(`${x.statementA.quote} ${x.statementB.quote}`),
    );
    let value;
    let explanation;
    if (confirmedTimeline.length === 0) {
      value = 0;
      explanation = 'No confirmed deadline or timeline.';
    } else if (uniqueOpen.length > 0 || timelineConflict) {
      value = 0.5;
      explanation = `A timeline is stated but ${uniqueOpen.length} timeline question(s)${timelineConflict ? ' and a conflicting statement' : ''} remain.`;
    } else {
      value = 1;
      explanation = 'Timeline confirmed with no open timeline questions.';
    }
    c.deadlineClarity = { value, explanation };
  }

  // Deliverable clarity.
  {
    const cats = ['feature', 'page', 'deliverable'];
    const conf = inCats(confirmed, cats).length;
    const op = new Set([...inCats(open, cats), ...openFields(['scope_size', 'feature_details'])]).size;
    const value = ratio(conf, op) ?? 0;
    c.deliverableClarity = {
      value,
      explanation: conf + op === 0 ? 'No deliverables identified.' : `${conf} confirmed vs ${op} open deliverable/feature item(s).`,
    };
  }

  // Responsibility clarity.
  {
    const cats = ['client_responsibility', 'developer_responsibility'];
    const conf = inCats(confirmed, cats).length;
    const op = new Set([...inCats(open, cats), ...openFields(['content_owner', 'asset_owner', 'responsibilities'])]).size;
    const value = ratio(conf, op) ?? 0;
    c.responsibilityClarity = {
      value,
      explanation: conf + op === 0 ? 'Nobody is assigned any responsibility in the request.' : `${conf} confirmed vs ${op} open responsibility item(s).`,
    };
  }

  // Technical specification.
  {
    const cats = ['technical', 'dependency'];
    const fields = ['platform', 'tech_stack', 'hosting', 'domain', 'authentication', 'integrations', 'payment_provider', 'data_migration'];
    const conf = inCats(confirmed, cats).length;
    const op = new Set([...inCats(open, cats), ...openFields(fields)]).size;
    const r = ratio(conf, op);
    c.technicalClarity = {
      value: r ?? 0.5,
      explanation: r == null ? 'No technical requirements or decisions identified (neutral 0.5).' : `${conf} confirmed vs ${op} open technical item(s).`,
    };
  }

  const criteria = Object.entries(config.criteria).map(([key, def]) => {
    const value = round2(c[key].value);
    return {
      key,
      label: def.label,
      weight: def.weight,
      value,
      contribution: round2(value * def.weight * 100),
      explanation: c[key].explanation,
      method: def.description,
    };
  });

  const base = criteria.reduce((s, x) => s + x.contribution, 0);
  const penalty = Math.min(
    openContradictions.length * config.penalties.perOpenContradiction,
    config.penalties.maxContradictionPenalty,
  );
  const score = Math.max(0, Math.min(100, Math.round(base - penalty)));
  const band = config.bands.find((b) => score >= b.min);

  return {
    score,
    band: band.key,
    label: band.label,
    criteria,
    penalties: [
      {
        key: 'openContradictions',
        count: openContradictions.length,
        points: -penalty,
        explanation: `${config.penalties.perOpenContradiction} points per open contradiction, capped at ${config.penalties.maxContradictionPenalty}.`,
      },
    ],
    formula: 'score = Σ(criterion value × weight × 100) − contradiction penalty, clamped to 0–100',
    disclaimer: 'Decision support: summarises how many decisions are settled in the request. It does not predict project success.',
  };
}
