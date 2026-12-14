/**
 * Vendor trade points (Offline Vendor Mode): when a request is a vendor order (a tailor, a caterer, a cake...),
 * the trade's must-ask decisions and unit problems are added to the analysis as open points.
 *
 * These checks only ADD Missing or Unclear points. They never confirm anything, never change an existing point,
 * never invent a measurement, material, date or quantity, and never quote words the client did not write:
 * a Missing point has no evidence; an Unclear point quotes the client's exact words with their position.
 *
 * Trade points are added only when the trade is clear (not ambiguous), the request is not a software project
 * ("a website for our bakery" is a website, not a cake order), and the user has not picked a digital project
 * type. Otherwise the trade checks stay as suggestions in the vendor panel, as before.
 */
import { computeImpact } from './impact.js';
import { findMissingTerms } from './riskFlags.js';
import { findVagueTerms } from './vague.js';
import { clauseAround, detectTrades, requestLanguage, tradeDecisions, undecidedMentions, unitIssues } from './trades.js';

const SOFTWARE = /(?<![\p{L}])(?:website|web ?site|webpage|web page|landing page|web ?app|mobile app|android app|ios app|app|application|software|e-?commerce|online store|shopify|wordpress|portal|dashboard|saas|crm|erp)(?![\p{L}])/iu;
const DIGITAL_LENSES = new Set(['web_dev', 'creator', 'video_editor', 'designer']);
const STOP = new Set(['what', 'when', 'with', 'from', 'that', 'this', 'only', 'and', 'the', 'for', 'who', 'how', 'many', 'much']);

const nextId = (requirements) => `R${Math.max(0, ...requirements.map((r) => Number(/^R(\d+)$/.exec(r.id)?.[1] ?? 0))) + 1}`;
const words = (s) => (s.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).filter((w) => !STOP.has(w)).map((w) => w.replace(/s$/, ''));
const isDateLabel = (label) => /date|time|ready|delivery|when|back/i.test(label);

/** Which controlled decision field a trade decision belongs to. */
function fieldFor(d) {
  if (d.blocks === 'date' && isDateLabel(d.label)) return 'deadline';
  if (/supplies|supply|who makes|material supply/i.test(d.label) || /_supply$|^fabric$|^design$/.test(d.id)) return 'responsibilities';
  if (/size|quantity|measure|weight|number of|headcount|portion|coverage|what to make|frequency/i.test(d.label)) return 'scope_size';
  if (/budget/i.test(d.label)) return 'budget';
  return 'feature_details';
}
const categoryFor = (field) => (field === 'deadline' ? 'timeline' : field === 'budget' ? 'budget' : field === 'responsibilities' ? 'client_responsibility' : 'deliverable');
const WHY = {
  price: 'This changes the price of the order.',
  date: 'This changes when the order can be ready.',
  risk: 'Settling this now avoids a dispute later.',
  other: 'Needed to complete the order as the customer expects.',
};
const factorsFor = (d) => ({ functional: d.weight >= 2 ? 2 : 1, dependency: 1, rework: d.weight >= 3 ? 2 : 1, deliveryRisk: d.blocks === 'date' ? 2 : 1 });

/** Whether trade points may be added to this analysis (see the module note). */
export function vendorPointsApply(text, trades, { domain = null } = {}) {
  if (domain && DIGITAL_LENSES.has(domain)) return { apply: false, reason: 'digital_project_type', detection: null };
  const detection = detectTrades(text, trades);
  if (!detection.trades.length) return { apply: false, reason: 'no_trade', detection };
  if (detection.ambiguous) return { apply: false, reason: 'ambiguous', detection };
  if (SOFTWARE.test(text)) return { apply: false, reason: 'software_request', detection };
  return { apply: true, reason: null, detection };
}

/**
 * Adds the trade's open decisions and unit problems to the requirements (returns a new array; existing points
 * are not changed). A decision already covered by any point (same field, or the same key words in its title or
 * question) is not added again, and no two trade points ask the same thing.
 */
export function addVendorPoints(requirements, text, trades, { domain = null } = {}) {
  const gate = vendorPointsApply(text, trades, { domain });
  if (!gate.apply) return { requirements, added: 0, covered: [], reason: gate.reason, trades: gate.detection?.trades.map((t) => t.id) ?? [] };
  const chosen = gate.detection.trades.map((d) => trades.find((t) => t.id === d.id));
  const lang = requestLanguage(text);
  const out = [...requirements];
  const before = out.length;
  // Whether point r already asks decision d. One trade's must-asks are distinct by design, so a point from the
  // same trade covers only the same decision; a point from the AI or another trade covers it when it has the same
  // field (deadline, budget), or the same key word in its title ("Event date" and "Date and serving time").
  // A point from the AI or the quick check stands in for at most one trade decision (a generic "deadline" is not
  // also the shoot date AND the delivery date); its question is then asked in the trade's words (see covered).
  const used = new Map();
  const covered = [];
  const covers = (r, d, field) => {
    if (r.tradeCheck?.trade === d.trade) return r.tradeCheck.id === d.id;
    if (!r.tradeCheck && used.has(r.id)) return false;
    if (r.field === field && !['feature_details', 'scope_size', 'responsibilities'].includes(field)) return true;
    if (field === 'deadline' && (r.field === 'deadline' || r.category === 'timeline') && r.status !== 'confirmed') return true;
    return words(d.label).some((w) => words(r.title).includes(w));
  };
  // Open points on the same words. A unit problem and an undecided detail are different questions, so trade
  // points are compared only with points of the same kind.
  const overlaps = (spans, kind) => out.some((r) => r.status !== 'confirmed' && (!r.tradeCheck || r.tradeCheck.id.startsWith('unit_') === (kind === 'unit')) && r.evidence.some((e) => (e.spans ?? []).some((s) => spans.some((x) => x.start < s.end && s.start < x.end))));
  const base = (d, t) => ({ rejectedEvidence: [], tradeCheck: { trade: t.id, id: d.id }, flags: [`Added by BriefReady’s ${t.name.toLowerCase()} checks.`] });

  for (const t of chosen) {
    const { mentioned, open } = tradeDecisions(text, t);
    for (const d of open) {
      const field = fieldFor(d);
      const by = out.find((r) => covers(r, d, field));
      if (by) {
        if (!by.tradeCheck && by.status !== 'confirmed') {
          used.set(by.id, d.id);
          covered.push({ pointId: by.id, trade: t.id, id: d.id, text: d.question[lang], options: d.question.options ?? [] });
        } else if (!by.tradeCheck) used.set(by.id, d.id);
        continue;
      }
      out.push({
        id: nextId(out),
        category: categoryFor(field),
        status: 'missing',
        claimedStatus: 'missing',
        title: d.label,
        detail: `The request does not say: ${d.label.toLowerCase()}.`,
        evidence: [],
        clarificationNeeded: d.question[lang],
        // The usual answers, kept apart so the question stays one short sentence.
        answerOptions: d.question.options ?? [],
        field,
        whyItMatters: WHY[d.blocks],
        impact: { ...computeImpact(factorsFor(d)), rationale: WHY[d.blocks] },
        ...base(d, t),
      });
    }
    // Mentioned but still open: undecided wording, only asked, not settled, or an always-vague word in its clause
    // ("simple design", "kuch acha sa").
    const undecided = undecidedMentions(text, mentioned, t);
    for (const m of mentioned) {
      if (undecided.some((u) => u.id === m.id)) continue;
      const c = clauseAround(text, m.spans[0].start, m.spans[0].end);
      if (findVagueTerms(text.slice(c.start, c.end)).some((h) => h.guard)) undecided.push({ ...m, quote: text.slice(c.start, c.end), spans: [c] });
    }
    for (const m of undecided) {
      const d = t.must_ask.find((x) => x.id === m.id);
      if (overlaps(m.spans, 'decision') || out.some((r) => r.tradeCheck?.id === d.id && r.tradeCheck?.trade === t.id)) continue;
      const field = fieldFor(d);
      out.push({
        id: nextId(out),
        category: categoryFor(field),
        status: 'unclear',
        claimedStatus: 'unclear',
        title: `${d.label}: not decided yet`,
        detail: `The request mentions this but leaves it open: “${m.quote}”.`,
        evidence: [{ found: true, quote: m.quote, spans: m.spans, matchedText: m.quote }],
        clarificationNeeded: d.question[lang],
        // The usual answers, kept apart so the question stays one short sentence.
        answerOptions: d.question.options ?? [],
        field,
        whyItMatters: WHY[d.blocks],
        impact: { ...computeImpact(factorsFor(d)), rationale: WHY[d.blocks] },
        ...base(d, t),
      });
    }
  }

  for (const u of unitIssues(text, chosen)) {
    if (overlaps(u.spans, 'unit')) continue;
    const t = trades.find((x) => x.id === u.trade);
    const lengths = (t.local_units ?? []).filter((x) => x.kind === 'length').map((x) => x.name).slice(0, 2).join(lang === 'en' ? ' or ' : ' ya ');
    const ask = {
      no_number: { en: `Exactly how many ${u.unitName}? (“${u.quote}”)`, hinglish: `“${u.quote}”: exact kitne ${u.unitName}?` },
      no_unit: { en: `In “${u.quote}”, what does the number mean: how many pieces, or a size${lengths ? ` in ${lengths}` : ''}?`, hinglish: `“${u.quote}” mein number kya hai: kitne piece, ya size${lengths ? ` (${lengths})` : ''}?` },
      range: { en: `“${u.quote}” is a range or estimate. What exact quantity should I go by?`, hinglish: `“${u.quote}”: exact kitna lena hai?` },
    }[u.kind];
    const title = { no_number: `Quantity not given for ${u.unitName}`, no_unit: `Number without a unit: “${u.quote}”`, range: `Quantity is a range: “${u.quote}”` }[u.kind];
    out.push({
      id: nextId(out),
      category: 'deliverable',
      status: 'unclear',
      claimedStatus: 'unclear',
      title,
      detail: `The request says “${u.quote}”, which does not settle the exact quantity. BriefReady does not convert or assume it.`,
      evidence: [{ found: true, quote: u.quote, spans: u.spans, matchedText: u.quote }],
      clarificationNeeded: ask[lang],
      field: 'scope_size',
      whyItMatters: WHY.price,
      impact: { ...computeImpact({ functional: 2, dependency: 1, rework: 2, deliveryRisk: 1 }), rationale: WHY.price },
      rejectedEvidence: [],
      tradeCheck: { trade: u.trade, id: `unit_${u.kind}` },
      flags: [`Added by BriefReady’s ${t.name.toLowerCase()} unit check.`],
    });
  }
  // Order terms the request leaves out (the advance): a Missing point with no quote, asked once.
  for (const m of findMissingTerms(text, { vendorOrder: true })) {
    if (out.some((r) => r.tradeCheck?.id === m.id || /advance|payment terms/i.test(r.title))) continue;
    out.push({
      id: nextId(out),
      category: 'budget',
      status: 'missing',
      claimedStatus: 'missing',
      title: 'Advance and payment terms',
      detail: m.found,
      evidence: [],
      clarificationNeeded: m.suggestedReply,
      field: 'other',
      whyItMatters: m.why,
      impact: { ...computeImpact({ functional: 1, dependency: 1, rework: 1, deliveryRisk: 2 }), rationale: m.why },
      rejectedEvidence: [],
      tradeCheck: { trade: chosen[0].id, id: m.id },
      flags: ['Added by BriefReady’s order-terms check: no advance or payment term was found in the request.'],
    });
  }
  return { requirements: out, added: out.length - before, covered, reason: null, trades: chosen.map((t) => t.id) };
}
