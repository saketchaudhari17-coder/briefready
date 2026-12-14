/**
 * Metrics for the 40 labelled vendor requests (test/fixtures/vendor-requests.js). Used by the offline test
 * (test/vendor-dataset.test.js) and by eval/vendor-eval.js (which can also run the live AI engine).
 *
 * Matching rule (the same as eval/README.md): a predicted point matches a labelled fact when their character
 * spans in the request overlap by at least 50% of the shorter span. Matching is one-to-one.
 * Quotes are compared after the verifier's normalisation (case, whitespace, curly/straight quotes and dashes).
 */
import { detectTrades, tradeDecisions, undecidedMentions, unitIssues } from '../../src/analysis/trades.js';
import { findMissingTerms, findRiskFlags } from '../../src/analysis/riskFlags.js';
import { addVendorPoints } from '../../src/analysis/vendorPoints.js';

export const norm = (s) => String(s).toLowerCase().replace(/[“”"]/g, '"').replace(/[‘’']/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();

/** Span of a labelled quote in the request (labels are written so each quote occurs once). */
export function spanOf(request, quote) {
  const i = request.indexOf(quote);
  return i < 0 ? null : { start: i, end: i + quote.length };
}

const overlapShare = (a, b) => {
  const inter = Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
  return inter / Math.min(a.end - a.start, b.end - b.start);
};
export const spansMatch = (a, b) => overlapShare(a, b) >= 0.5;

/** Detection: the top detected trade, or 'none' / 'ambiguous'. */
export function detectionResult(record, trades) {
  const d = detectTrades(record.request, trades);
  const actual = !d.trades.length ? 'none' : d.ambiguous ? `ambiguous:${d.trades.map((t) => t.id).join('+')}` : d.trades[0].id;
  return { id: record.id, expected: record.trade, actual, pass: actual === record.trade };
}

/** Unit issues found for the expected trade, as [kind, quote] pairs, compared with the labels. */
export function unitsResult(record, trades) {
  const t = trades.find((x) => x.id === record.trade);
  const got = unitIssues(record.request, [t]).map((u) => [u.kind, u.quote]);
  const key = ([k, q]) => `${k}|${norm(q)}`;
  const want = new Set(record.units.map(key));
  const have = new Set(got.map(key));
  return { id: record.id, expected: record.units, actual: got, tp: [...have].filter((x) => want.has(x)).length, fp: [...have].filter((x) => !want.has(x)).length, fn: [...want].filter((x) => !have.has(x)).length };
}

/** Risky terms (vendor rules) and the advance absence, compared with the labels. */
export function termsResult(record) {
  const flags = findRiskFlags(record.request, { vendorOrder: true }).map((f) => f.id);
  const advanceMissing = findMissingTerms(record.request, { vendorOrder: true }).length > 0;
  const want = new Set(record.terms);
  const have = new Set(flags);
  return {
    id: record.id, expected: record.terms, actual: flags, advanceExpected: record.advanceMissing, advanceActual: advanceMissing,
    tp: [...have].filter((x) => want.has(x)).length, fp: [...have].filter((x) => !want.has(x)).length, fn: [...want].filter((x) => !have.has(x)).length,
    advancePass: advanceMissing === record.advanceMissing,
  };
}

/** Open must-ask decisions (Missing or Unclear trade points) compared with the labelled open decisions. */
export function openResult(record, trades) {
  const points = addVendorPoints([], record.request, trades, { domain: 'auto' }).requirements;
  const t = trades.find((x) => x.id === record.trade);
  const ids = points.filter((r) => r.tradeCheck && !r.tradeCheck.id.startsWith('unit_') && r.tradeCheck.id !== 'advance_missing').map((r) => r.tradeCheck.id);
  // A unit point ("approx 5-6 kg") holds open the decision whose words it quotes (the weight).
  for (const u of points.filter((r) => r.tradeCheck?.id.startsWith('unit_'))) for (const d of t?.must_ask ?? []) if (new RegExp(d.detect, 'iu').test(u.evidence[0].quote)) ids.push(d.id);
  const got = [...new Set(ids)];
  const want = new Set(record.open);
  return { id: record.id, expected: record.open, actual: got, tp: got.filter((x) => want.has(x)).length, fp: got.filter((x) => !want.has(x)).length, fn: [...want].filter((x) => !got.includes(x)).length };
}

/**
 * Extraction against the labelled facts. Only Confirmed points count as extracted client facts (rule-generated
 * Missing questions never do). TP: a Confirmed point matching a labelled fact by span. FP: a Confirmed point that
 * matches no labelled fact (an extra, wrong or wrongly attributed fact). FN: a labelled fact no Confirmed point
 * matches. Unsupported: a Confirmed point whose quote is not found at its position in the request.
 * fieldHits: of the matched facts with an order-slip field, how many the order slip shows in that field.
 */
export function extractionResult(record, result) {
  const req = record.request;
  const facts = record.facts.map(([field, quote]) => ({ field, quote, span: spanOf(req, quote) }));
  const confirmed = result.analysis.requirements.filter((r) => r.status === 'confirmed');
  const unsupported = confirmed.filter((r) => !r.evidence.length || r.evidence.some((e) => !(e.spans ?? []).length || e.spans.some((s) => norm(req.slice(s.start, s.end)) !== norm(e.quote))));
  const used = new Set();
  let tp = 0;
  const matched = [];
  for (const f of facts) {
    const hit = confirmed.find((r) => !used.has(r.id) && r.evidence.some((e) => (e.spans ?? []).some((s) => spansMatch(s, f.span))));
    if (hit) { used.add(hit.id); tp++; matched.push(f); }
  }
  const fp = confirmed.filter((r) => !used.has(r.id)).length;
  const fn = facts.length - tp;
  const slip = result.brief?.orderSlip;
  const slipFields = new Map((slip?.fields ?? []).map((x) => [x.key.split('.').pop(), x]));
  const withField = matched.filter((f) => slipFields.has(f.field));
  const fieldHits = withField.filter((f) => slipFields.get(f.field).quotes.some((q) => q.spans.some((s) => spansMatch(s, f.span)))).length;
  return { id: record.id, trade: record.trade, confirmed: confirmed.length, tp, fp, fn, unsupported: unsupported.length, fieldChecked: withField.length, fieldHits };
}

export const prf = ({ tp, fp, fn }) => {
  const p = tp + fp ? tp / (tp + fp) : null;
  const r = tp + fn ? tp / (tp + fn) : null;
  const f1 = p != null && r != null && p + r ? (2 * p * r) / (p + r) : p === 0 || r === 0 ? 0 : null;
  return { precision: p, recall: r, f1 };
};
export const sum = (rows) => rows.reduce((a, x) => ({ tp: a.tp + x.tp, fp: a.fp + x.fp, fn: a.fn + x.fn }), { tp: 0, fp: 0, fn: 0 });
export const pct = (x) => (x == null ? 'undefined' : `${(x * 100).toFixed(1)}%`);
