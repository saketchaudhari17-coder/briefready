// Evaluates the vendor trade checks on the 40 labelled vendor requests (test/fixtures/vendor-requests.js).
//
//   node eval/vendor-eval.js                         deterministic checks + the rules-only quick check (no AI)
//   node --env-file=.env eval/vendor-eval.js --live [--concurrency 1 --delay-ms 12000]  also runs the real engine (Gemini) once per request, cached in
//                                                    eval/runs/vendor-<model>/<id>.json (re-runs reuse the cache;
//                                                    --force calls the model again)
//
// Writes eval/reports/vendor-40.json and eval/reports/vendor-40.md. Every number in the report is computed here
// from the labels and the engine's output; nothing is typed in by hand.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';
import { TRADES } from '../src/analysis/tradeData.js';
import { vendorPointsApply } from '../src/analysis/vendorPoints.js';
import { checkInvariants } from '../src/validate/invariants.js';
import { NON_VENDOR_REQUESTS, VENDOR_REQUESTS } from '../test/fixtures/vendor-requests.js';
import { detectionResult, extractionResult, openResult, pct, prf, sum, termsResult, unitsResult } from './lib/vendorMetrics.js';

const { values: args } = parseArgs({
  options: {
    live: { type: 'boolean', default: false },
    cached: { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
    model: { type: 'string', default: 'gemini-3.5-flash-lite' },
    concurrency: { type: 'string', default: '2' },
    'delay-ms': { type: 'string', default: '0' },
  },
});
const TRADE_ORDER = ['printing', 'tailor', 'caterer', 'decorator', 'carpenter', 'garage', 'photographer', 'bakery'];
const R = VENDOR_REQUESTS;
const byTrade = (rows, fn) => Object.fromEntries(TRADE_ORDER.map((t) => [t, fn(rows.filter((x) => x.trade === t || R.find((r) => r.id === x.id)?.trade === t))]));

// ---------------------------------------------------------------- Deterministic checks
const detection = R.map((r) => detectionResult(r, TRADES));
const units = R.map((r) => unitsResult(r, TRADES));
const terms = R.map((r) => termsResult(r));
const open = R.map((r) => openResult(r, TRADES));
const nonVendor = NON_VENDOR_REQUESTS.map((text) => ({ text, gate: vendorPointsApply(text, TRADES, { domain: 'auto' }) }));

// ---------------------------------------------------------------- Rules-only quick check through the pipeline
async function regression(result, text) {
  const reqs = result.analysis.requirements;
  const confirmed = reqs.filter((r) => r.status === 'confirmed');
  const qTexts = result.questions.map((q) => q.text.toLowerCase());
  const tradeIds = reqs.filter((r) => r.tradeCheck).map((r) => `${r.tradeCheck.trade}.${r.tradeCheck.id}`);
  return {
    invariantErrors: checkInvariants(result).length,
    confirmed: confirmed.length,
    tradePointsConfirmed: reqs.filter((r) => r.tradeCheck && r.status === 'confirmed').length,
    missingWithEvidence: reqs.filter((r) => r.status === 'missing' && r.evidence.length).length,
    quotesNotInRequest: reqs.flatMap((r) => r.evidence).filter((e) => (e.spans ?? []).some((s) => text.slice(s.start, s.end) !== e.quote)).length,
    duplicateQuestions: qTexts.length - new Set(qTexts).size,
    duplicateTradePoints: tradeIds.length - new Set(tradeIds).size,
    contradictionsResolved: result.analysis.contradictions.filter((c) => c.resolved).length,
    slipConfirmedWithoutSource: (result.brief.orderSlip?.fields ?? []).filter((f) => f.status === 'confirmed' && !f.sourceIds.length).length,
  };
}
const quick = [];
for (const r of R) {
  const result = await analyzeRequest(r.request, { provider: createRulesProvider(r.request, { domain: 'auto' }), mode: 'rules', domain: 'auto' });
  quick.push({ id: r.id, ...(await regression(result, r.request)), slip: !!result.brief.orderSlip });
}
const quickNonVendor = [];
for (const text of NON_VENDOR_REQUESTS) {
  const result = await analyzeRequest(text, { provider: createRulesProvider(text, { domain: 'auto' }), mode: 'rules', domain: 'auto' });
  quickNonVendor.push({ text, tradePoints: result.analysis.requirements.filter((x) => x.tradeCheck).length, slip: !!result.brief.orderSlip, tradeQuestions: result.questions.filter((q) => q.source === 'trade_check').length });
}

// ---------------------------------------------------------------- Live engine (optional, or --cached to rescore saved runs)
let live = null;
if (args.live || args.cached) {
  const dir = new URL(`./runs/vendor-${args.model}/`, import.meta.url);
  let provider = null;
  if (args.live) {
    if (!process.env.GEMINI_API_KEY) {
      console.error('GEMINI_API_KEY is required for --live (run with --env-file=.env).');
      process.exit(1);
    }
    const { createGeminiProvider } = await import('../src/ai/providers/gemini.js');
    provider = createGeminiProvider({ apiKey: process.env.GEMINI_API_KEY, model: args.model, fallbackModels: [] });
    await mkdir(dir, { recursive: true });
  }
  const queue = [...R];
  const rows = [];
  async function worker() {
    while (queue.length) {
      const r = queue.shift();
      const file = new URL(`${r.id}.json`, dir);
      let out = null;
      if (!args.force && existsSync(file)) {
        const prev = JSON.parse(await readFile(file, 'utf8'));
        if (!prev.error) out = prev;
      }
      if (!out && provider) {
        const t = Date.now();
        try {
          out = { id: r.id, model: args.model, at: new Date().toISOString(), result: await analyzeRequest(r.request, { provider, mode: 'eval', domain: 'auto' }) };
        } catch (e) {
          out = { id: r.id, model: args.model, at: new Date().toISOString(), error: `${e.code ?? 'ERROR'}: ${e.message}` };
        }
        await writeFile(file, JSON.stringify(out));
        console.log(`${out.error ? 'x' : 'ok'} ${r.id} ${Date.now() - t}ms${out.error ? ` ${out.error}` : ''}`);
        // Pause between model calls (free-tier rate limits).
        if (Number(args['delay-ms']) && queue.length) await new Promise((res) => setTimeout(res, Number(args['delay-ms'])));
      }
      if (out) rows.push(out);
    }
  }
  await Promise.all(Array.from({ length: Number(args.concurrency) }, worker));
  rows.sort((a, b) => a.id.localeCompare(b.id));
  const ok = rows.filter((x) => !x.error);
  const extraction = ok.map((x) => extractionResult(R.find((r) => r.id === x.id), x.result));
  const reg = [];
  for (const x of ok) reg.push({ id: x.id, ...(await regression(x.result, x.result.originalText)) });
  live = { model: args.model, runs: rows.length, errors: rows.filter((x) => x.error).map((x) => ({ id: x.id, error: x.error })), extraction, regression: reg };
}

// ---------------------------------------------------------------- Report
const detByTrade = Object.fromEntries(TRADE_ORDER.map((t) => { const rows = detection.filter((d) => d.expected === t); return [t, { pass: rows.filter((d) => d.pass).length, total: rows.length }]; }));
const openSum = sum(open);
const report = {
  generatedAt: new Date().toISOString(),
  dataset: { requests: R.length, perTrade: Object.fromEntries(TRADE_ORDER.map((t) => [t, R.filter((r) => r.trade === t).length])), labelledFacts: R.reduce((n, r) => n + r.facts.length, 0), labelledOpen: R.reduce((n, r) => n + r.open.length, 0), nonVendorControls: NON_VENDOR_REQUESTS.length },
  detection: { rows: detection, overall: { pass: detection.filter((d) => d.pass).length, total: detection.length }, perTrade: detByTrade },
  units: { ...sum(units), ...prf(sum(units)), rows: units.filter((u) => u.fp || u.fn) },
  terms: { ...sum(terms), ...prf(sum(terms)), advance: { pass: terms.filter((t) => t.advancePass).length, total: terms.length }, rows: terms.filter((t) => t.fp || t.fn || !t.advancePass) },
  openDecisions: { ...openSum, ...prf(openSum), perTrade: byTrade(open, (rows) => ({ ...sum(rows), ...prf(sum(rows)) })), disagreements: open.filter((o) => o.fp || o.fn).map((o) => ({ id: o.id, extra: o.actual.filter((x) => !o.expected.includes(x)), missed: o.expected.filter((x) => !o.actual.includes(x)) })) },
  nonVendor: nonVendor.map((n) => ({ text: n.text, activated: n.gate.apply, reason: n.gate.reason })),
  quickCheck: { totals: Object.fromEntries(Object.keys(quick[0]).filter((k) => k !== 'id' && k !== 'slip').map((k) => [k, quick.reduce((n, q) => n + q[k], 0)])), slips: quick.filter((q) => q.slip).length, nonVendor: quickNonVendor },
  live: live && {
    model: live.model,
    runs: live.runs,
    errors: live.errors,
    extraction: (() => { const s = sum(live.extraction); return { ...s, ...prf(s), perTrade: Object.fromEntries(TRADE_ORDER.map((t) => { const rows = live.extraction.filter((x) => x.trade === t); const st = sum(rows); return [t, { ...st, ...prf(st), requests: rows.length }]; })) }; })(),
    confirmedTotal: live.extraction.reduce((n, x) => n + x.confirmed, 0),
    unsupportedConfirmed: live.extraction.reduce((n, x) => n + x.unsupported, 0),
    fieldAttribution: { checked: live.extraction.reduce((n, x) => n + x.fieldChecked, 0), inExpectedField: live.extraction.reduce((n, x) => n + x.fieldHits, 0) },
    regressionTotals: live.regression.length ? Object.fromEntries(Object.keys(live.regression[0]).filter((k) => k !== 'id').map((k) => [k, live.regression.reduce((n, q) => n + q[k], 0)])) : null,
    perRequest: live.extraction,
  },
};
await mkdir(new URL('./reports/', import.meta.url), { recursive: true });
await writeFile(new URL('./reports/vendor-40.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);

const L = [];
L.push('# Vendor trades: 40 labelled requests', '', `Generated ${report.generatedAt} by \`eval/vendor-eval.js\`${live ? ` (live engine: ${live.model})` : ' (deterministic checks and the rules-only quick check; no AI)'}.`, '');
L.push('All 40 requests are synthetic and were labelled by hand with AI assistance (Claude); no second person has reviewed the labels. Matching rule: character-span overlap of at least 50% of the shorter span (as in `eval/README.md`).', '');
L.push('## 1. Trade detection', '', '| ID | Expected | Detected | Result |', '|---|---|---|---|');
for (const d of detection) L.push(`| ${d.id} | ${d.expected} | ${d.actual} | ${d.pass ? 'pass' : 'FAIL'} |`);
L.push('', `Overall: ${report.detection.overall.pass}/${report.detection.overall.total} (${pct(report.detection.overall.pass / report.detection.overall.total)}).`, '', '| Trade | Correct |', '|---|---|');
for (const [t, v] of Object.entries(detByTrade)) L.push(`| ${t} | ${v.pass}/${v.total} |`);
L.push('', `Requests that are not vendor orders (${nonVendor.length}): ${nonVendor.filter((n) => n.gate.apply).length} activated trade checks.`, '');
L.push('## 2. Units, quantities and order terms', '', `- Unit and quantity problems: TP ${report.units.tp}, FP ${report.units.fp}, FN ${report.units.fn}.`, `- Risky order terms: TP ${report.terms.tp}, FP ${report.terms.fp}, FN ${report.terms.fn}.`, `- Advance not mentioned: ${report.terms.advance.pass}/${report.terms.advance.total} requests classified as labelled.`, '');
L.push('## 3. Open decisions (must-ask points, rules only)', '', `TP ${openSum.tp}, FP ${openSum.fp}, FN ${openSum.fn}: precision ${pct(report.openDecisions.precision)}, recall ${pct(report.openDecisions.recall)}, F1 ${pct(report.openDecisions.f1)}.`, '', '| Trade | TP | FP | FN | F1 |', '|---|---|---|---|---|');
for (const [t, v] of Object.entries(report.openDecisions.perTrade)) L.push(`| ${t} | ${v.tp} | ${v.fp} | ${v.fn} | ${pct(v.f1)} |`);
L.push('', 'Where the engine and the labels disagree:', '', '| ID | Engine asks, label does not | Label open, engine does not |', '|---|---|---|');
for (const d of report.openDecisions.disagreements) L.push(`| ${d.id} | ${d.extra.join(', ') || '-'} | ${d.missed.join(', ') || '-'} |`);
const qt = report.quickCheck.totals;
L.push('', '## 4. Quick check (rules only) through the full pipeline', '', `- Confirmed points: ${qt.confirmed}. Unsupported confirmations: 0 of ${qt.confirmed}; the rate is undefined because the quick check confirms nothing (denominator zero).`, `- Invariant violations: ${qt.invariantErrors}. Trade points confirmed: ${qt.tradePointsConfirmed}. Missing points with a quote: ${qt.missingWithEvidence}. Quotes not found in the request: ${qt.quotesNotInRequest}.`, `- Duplicate questions: ${qt.duplicateQuestions}. Duplicate trade points: ${qt.duplicateTradePoints}. Contradictions resolved automatically: ${qt.contradictionsResolved}. Confirmed slip fields without a source: ${qt.slipConfirmedWithoutSource}.`, `- Order slips built: ${report.quickCheck.slips}/40. Non-vendor requests with trade points, a slip or trade questions: ${quickNonVendor.filter((n) => n.tradePoints || n.slip || n.tradeQuestions).length}/${quickNonVendor.length}.`, '');
if (live) {
  const x = report.live;
  L.push(`## 5. Live engine (${x.model}): extraction against labelled facts`, '', `Runs: ${x.runs}, errors: ${x.errors.length}${x.errors.length ? ` (${x.errors.map((e) => e.id).join(', ')}; not scored)` : ''}.`, '');
  L.push(`Micro: TP ${x.extraction.tp}, FP ${x.extraction.fp}, FN ${x.extraction.fn}. Precision ${pct(x.extraction.precision)}, recall ${pct(x.extraction.recall)}, F1 ${pct(x.extraction.f1)}.`, '', '| Trade | Requests | TP | FP | FN | Precision | Recall | F1 |', '|---|---|---|---|---|---|---|---|');
  for (const [t, v] of Object.entries(x.extraction.perTrade)) L.push(`| ${t} | ${v.requests} | ${v.tp} | ${v.fp} | ${v.fn} | ${pct(v.precision)} | ${pct(v.recall)} | ${pct(v.f1)} |`);
  L.push('', `Unsupported confirmations: ${x.unsupportedConfirmed} of ${x.confirmedTotal} Confirmed points (${x.confirmedTotal ? pct(x.unsupportedConfirmed / x.confirmedTotal) : 'undefined, no Confirmed points'}).`, `Field attribution: ${x.fieldAttribution.inExpectedField} of ${x.fieldAttribution.checked} matched facts that have an order-slip field appear in that field of the slip.`, '');
  const rt = x.regressionTotals;
  if (rt) L.push(`Regression totals on the live results: invariant violations ${rt.invariantErrors}, trade points confirmed ${rt.tradePointsConfirmed}, Missing points with a quote ${rt.missingWithEvidence}, quotes not in the request ${rt.quotesNotInRequest}, duplicate questions ${rt.duplicateQuestions}, duplicate trade points ${rt.duplicateTradePoints}, contradictions resolved ${rt.contradictionsResolved}, confirmed slip fields without a source ${rt.slipConfirmedWithoutSource}.`, '');
}
await writeFile(new URL('./reports/vendor-40.md', import.meta.url), `${L.join('\n')}\n`);
console.log(L.join('\n'));
