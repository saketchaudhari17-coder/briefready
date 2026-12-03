import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spanOverlap, matchItems, prf, jaccard } from '../eval/lib/match.js';
import { validateGold } from '../eval/lib/gold.js';
import { scoreExample } from '../eval/lib/metrics.js';
import { selectFewShot } from '../eval/lib/fewshot.js';

const sp = (start, end) => ({ start, end });

test('spanOverlap is relative to the shorter span', () => {
  assert.equal(spanOverlap([sp(0, 10)], [sp(5, 10)]), 1);
  assert.equal(spanOverlap([sp(0, 10)], [sp(10, 20)]), 0);
  assert.equal(spanOverlap([sp(0, 10)], [sp(5, 25)]), 0.5);
});

test('matchItems is one-to-one and prefers the same status', () => {
  const gold = [
    { status: 'confirmed', spans: [sp(0, 10)] },
    { status: 'unclear', spans: [sp(0, 10)] },
  ];
  const pred = [{ status: 'unclear', spans: [sp(0, 10)] }];
  const m = matchItems(pred, gold);
  assert.equal(m.pairs.length, 1);
  assert.equal(m.pairs[0].gold.status, 'unclear');
  assert.equal(m.unmatchedGold.length, 1);
  assert.equal(m.goldCoveredLenient, 2);
});

test('prf handles empty denominators', () => {
  assert.deepEqual(prf(0, 0, 0), { tp: 0, fp: 0, fn: 0, precision: null, recall: null, f1: null });
  const r = prf(3, 1, 1);
  assert.equal(r.precision, 0.75);
  assert.equal(r.recall, 0.75);
  assert.equal(r.f1, 0.75);
});

test('jaccard on word tokens', () => {
  assert.equal(jaccard('Online shop', 'online SHOP'), 1);
  assert.equal(jaccard('a b', 'c d'), 0);
});

const REQUEST = 'Build a shop with a login system. No GUI please. Launch by 1 May.';
const gold = () => ({
  id: 't-1',
  domain: 'ecommerce',
  traits: ['moderate'],
  request: REQUEST,
  confirmed: [
    { cat: 'objective', title: 'Shop', q: ['Build a shop'] },
    { cat: 'feature', title: 'Login', q: ['login system'] },
    { cat: 'timeline', title: '1 May', q: ['Launch by 1 May'] },
  ],
  unclear: [],
  missing: [{ field: 'budget', why: 'none' }, { field: 'payment_provider', why: 'shop' }],
  contradictions: [],
  mustNotConfirm: ['gui', 'stripe'],
  questions: ['What budget?'],
});

test('validateGold rejects non-verbatim quotes and confirmed/unclear overlap', () => {
  assert.deepEqual(validateGold(gold()), []);
  const bad = gold();
  bad.confirmed[0].q = ['Build a store'];
  bad.unclear = [{ cat: 'feature', title: 'Login method', q: ['login system'], clarify: 'Which?' }];
  const problems = validateGold(bad);
  assert.ok(problems.some((p) => p.includes('not found verbatim')));
  assert.ok(problems.some((p) => p.includes('overlapping')));
});

function item(id, status, category, start, end, title = id) {
  return { id, status, category, title, detail: '', evidence: status === 'missing' ? [] : [{ quote: REQUEST.slice(start, end), spans: [sp(start, end)] }], field: null };
}

test('scoreExample: matching, missing fields, traps (exclusions not counted)', () => {
  const g = gold();
  validateGold(g);
  const reqs = [
    item('R1', 'confirmed', 'objective', 0, 12),
    item('R2', 'confirmed', 'feature', 20, 32),
    item('R3', 'confirmed', 'exclusion', 34, 40, 'No GUI'), // names a trap phrase, but is an exclusion
    item('R4', 'confirmed', 'technical', 34, 40, 'Stripe payments'), // trap hit + unsupported
    { ...item('R5', 'missing', 'budget', 0, 0), field: 'budget' },
    { ...item('R6', 'missing', 'technical', 0, 0), field: 'hosting' },
  ];
  const run = {
    result: {
      analysis: { requirements: reqs, contradictions: [], suspiciousInstructions: [] },
      questions: [],
      readiness: { score: 50 },
      meta: { durationMs: 1, attempts: { extraction: 1, communication: 1 }, usage: [] },
    },
  };
  const s = scoreExample(g, run);
  assert.deepEqual(s.trapHits, ['stripe']);
  assert.equal(s.missing.tp, 1);
  assert.equal(s.missing.fp, 1);
  assert.equal(s.missing.fn, 1);
});

test('few-shot retrieval returns the most similar training records', () => {
  const train = [
    { id: 'a', traits: [], request: 'online shop selling shoes with card payments' },
    { id: 'b', traits: [], request: 'mobile app for dog walkers' },
    { id: 'c', traits: [], request: 'portfolio website for a photographer' },
  ];
  const picked = selectFewShot('shop for shoes, card payments needed', train, 1);
  assert.equal(picked.length, 1);
  assert.match(JSON.stringify(picked[0]), /shoes/);
});
