// Vendor trades, Step 5: the 40 labelled vendor requests (test/fixtures/vendor-requests.js), checked offline.
// The live-engine extraction scores (precision, recall, F1 against the labelled facts) come from
// eval/vendor-eval.js --live, not from this file: the test suite never calls the AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRADES } from '../src/analysis/tradeData.js';
import { vendorPointsApply } from '../src/analysis/vendorPoints.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';
import { checkInvariants } from '../src/validate/invariants.js';
import { NON_VENDOR_REQUESTS, VENDOR_REQUESTS } from './fixtures/vendor-requests.js';
import { detectionResult, openResult, prf, sum, termsResult, unitsResult } from '../eval/lib/vendorMetrics.js';

const TRADE_IDS = ['printing', 'tailor', 'caterer', 'decorator', 'carpenter', 'garage', 'photographer', 'bakery'];

test('the dataset: exactly 40 requests, 5 per trade, unique ids, and every labelled quote occurs once in its request', () => {
  assert.equal(VENDOR_REQUESTS.length, 40);
  assert.equal(new Set(VENDOR_REQUESTS.map((r) => r.id)).size, 40);
  for (const t of TRADE_IDS) assert.equal(VENDOR_REQUESTS.filter((r) => r.trade === t).length, 5, t);
  for (const r of VENDOR_REQUESTS) {
    for (const [, q] of [...r.facts, ...r.units]) {
      const i = r.request.indexOf(q);
      assert.ok(i >= 0 && i === r.request.lastIndexOf(q), `${r.id}: "${q}" occurs exactly once`);
    }
    const asks = TRADES.find((t) => t.id === r.trade).must_ask.map((d) => d.id);
    for (const o of r.open) assert.ok(asks.includes(o), `${r.id}: open label "${o}" is a must-ask of ${r.trade}`);
    for (const q of r.contradiction ?? []) assert.ok(r.request.includes(q), `${r.id}: contradiction quote`);
    assert.doesNotMatch(r.request, /@|\b\d{10}\b|\b\d{5}\s\d{5}\b/, `${r.id}: no email address or phone number`);
  }
});

test('trade detection: each of the 40 requests is detected as its labelled trade', () => {
  for (const r of VENDOR_REQUESTS) {
    const d = detectionResult(r, TRADES);
    assert.ok(d.pass, `${r.id}: expected ${d.expected}, got ${d.actual}`);
  }
});

test('no trade checks activate on requests that are not vendor orders', () => {
  for (const text of NON_VENDOR_REQUESTS) assert.equal(vendorPointsApply(text, TRADES, { domain: 'auto' }).apply, false, text);
});

test('units and quantities: every labelled problem is found, and nothing else', () => {
  for (const r of VENDOR_REQUESTS) {
    const u = unitsResult(r, TRADES);
    assert.deepEqual([u.fp, u.fn], [0, 0], `${r.id}: expected ${JSON.stringify(u.expected)}, got ${JSON.stringify(u.actual)}`);
  }
});

test('order terms: every labelled risky term and advance absence is found, and nothing else', () => {
  for (const r of VENDOR_REQUESTS) {
    const t = termsResult(r);
    assert.deepEqual([t.fp, t.fn], [0, 0], `${r.id}: expected ${t.expected}, got ${t.actual}`);
    assert.ok(t.advancePass, `${r.id}: advance missing expected ${t.advanceExpected}, got ${t.advanceActual}`);
  }
});

test('open decisions: precision and recall stay at or above the level measured when the set was added (0.85)', () => {
  const s = sum(VENDOR_REQUESTS.map((r) => openResult(r, TRADES)));
  const { precision, recall } = prf(s);
  assert.ok(precision >= 0.85, `precision ${precision}`);
  assert.ok(recall >= 0.85, `recall ${recall}`);
});

test('through the pipeline (rules only): nothing confirmed, no invented quotes, no duplicates, invariants hold', async () => {
  for (const r of VENDOR_REQUESTS) {
    const res = await analyzeRequest(r.request, { provider: createRulesProvider(r.request, { domain: 'auto' }), mode: 'rules', domain: 'auto' });
    const reqs = res.analysis.requirements;
    assert.deepEqual(checkInvariants(res), [], `${r.id}: invariants`);
    assert.equal(reqs.filter((x) => x.status === 'confirmed').length, 0, `${r.id}: the quick check confirms nothing`);
    assert.equal(reqs.filter((x) => x.status === 'missing' && x.evidence.length).length, 0, `${r.id}: a Missing point has no quote`);
    for (const e of reqs.flatMap((x) => x.evidence)) for (const s of e.spans) assert.equal(r.request.slice(s.start, s.end), e.quote, `${r.id}: quote at its position`);
    const q = res.questions.map((x) => x.text.toLowerCase());
    assert.equal(new Set(q).size, q.length, `${r.id}: no duplicate questions`);
    const ids = reqs.filter((x) => x.tradeCheck).map((x) => `${x.tradeCheck.trade}.${x.tradeCheck.id}`);
    assert.equal(new Set(ids).size, ids.length, `${r.id}: no duplicate trade points`);
    assert.equal(res.analysis.contradictions.filter((c) => c.resolved).length, 0, `${r.id}: no contradiction resolved`);
    assert.ok(res.brief.orderSlip, `${r.id}: order slip`);
    assert.ok(res.brief.orderSlip.fields.every((f) => f.status === 'to_be_confirmed' && f.value === 'TO BE CONFIRMED'), `${r.id}: nothing confirmed, so every slip field is open`);
  }
});

test('requests that are not vendor orders: no trade points, no order slip, no trade questions', async () => {
  for (const text of NON_VENDOR_REQUESTS) {
    const res = await analyzeRequest(text, { provider: createRulesProvider(text, { domain: 'auto' }), mode: 'rules', domain: 'auto' });
    assert.equal(res.analysis.requirements.filter((x) => x.tradeCheck).length, 0, text);
    assert.equal(res.brief.orderSlip, undefined, text);
    assert.equal(res.questions.filter((q) => q.source === 'trade_check').length, 0, text);
    assert.deepEqual(res.termsMissing, [], text);
  }
});
