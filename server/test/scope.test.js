import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareScope, normalizeBaseline } from '../src/ai/scope.js';
import { createApp } from '../src/app.js';

const baseline = {
  analysis: {
    requirements: [
      { id: 'R1', title: 'Product listings', status: 'confirmed', category: 'feature' },
      { id: 'R2', title: 'User login', status: 'confirmed', category: 'feature' },
      { id: 'R3', title: 'Launch date', status: 'missing', category: 'timeline' },
      { id: 'R4', title: 'Blog', status: 'confirmed', category: 'feature' },
    ],
  },
};
const NEW_TEXT = 'Can you also add live delivery tracking? We want to launch on 1 March. Please drop the blog for now. Login stays as planned.';

const zero = { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' };
const change = (o) => ({ title: 't', detail: 'd', evidence: [], baselineIds: [], affectedIds: [], scopeEffect: 'neutral', clarificationNeeded: '', impact: zero, ...o });

function providerReturning(payload) {
  return { name: 'test', model: 'test', async generateJson() { return { text: JSON.stringify(payload), usage: {} }; } };
}

test('normalizeBaseline accepts an /analyse result or a plain list', () => {
  assert.equal(normalizeBaseline(baseline).length, 4);
  assert.equal(normalizeBaseline({ requirements: [{ id: 'X1', title: 'A' }] })[0].status, 'confirmed');
  assert.equal(normalizeBaseline({}).length, 0);
});

test('scope changes are verified, never auto-approved, and unchanged items are computed', async () => {
  const provider = providerReturning({
    changes: [
      change({ type: 'new', title: 'Live delivery tracking', evidence: ['add live delivery tracking'], affectedIds: ['R1'], scopeEffect: 'expands', impact: { functional: 3, dependency: 2, rework: 1, deliveryRisk: 3, rationale: 'r' } }),
      change({ type: 'resolves', title: 'Launch date', evidence: ['launch on 1 March'], baselineIds: ['R3'] }),
      change({ type: 'removed', title: 'Blog', evidence: ['drop the blog for now'], baselineIds: ['R4'], scopeEffect: 'reduces' }),
      change({ type: 'already_included', title: 'Login', evidence: ['Login stays as planned'], baselineIds: ['R2'] }),
      change({ type: 'new', title: 'Mobile app', evidence: ['build an iOS app'] }), // fabricated
      change({ type: 'modified', title: 'Ghost', evidence: ['Can you also add'], baselineIds: ['R99'] }), // unknown baseline id
      change({ type: 'resolves', title: 'Listings', evidence: ['Login stays as planned'], baselineIds: ['R1'] }), // R1 already confirmed
    ],
    suspiciousInstructions: [],
  });
  const r = await compareScope({ baseline, newText: NEW_TEXT }, { provider });
  assert.ok(r.changes.every((c) => c.decision === 'pending'));
  assert.equal(r.summary.scopeExpansion, true);
  assert.equal(r.changes[0].title, 'Live delivery tracking', 'highest impact first');
  const byTitle = (t) => r.changes.find((c) => c.title === t);
  assert.equal(byTitle('Mobile app').status, 'needs_review');
  assert.equal(byTitle('Ghost').status, 'needs_review');
  assert.equal(byTitle('Listings').type, 'modified', 'cannot "resolve" an already-confirmed item');
  assert.equal(byTitle('Blog').status, 'pending');
  assert.deepEqual(r.unchanged, []);
});

test('POST /compare-scope validates input and refuses to fake results without a key', { skip: !!process.env.GEMINI_API_KEY }, async () => {
  const server = await new Promise((resolve) => { const s = createApp().listen(0, () => resolve(s)); });
  const base = `http://localhost:${server.address().port}`;
  try {
    const bad = await fetch(`${base}/compare-scope`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseline: {}, text: NEW_TEXT }) });
    assert.equal(bad.status, 400);
    const noKey = await fetch(`${base}/compare-scope`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseline, text: NEW_TEXT }) });
    assert.equal(noKey.status, 503);
    assert.equal((await noKey.json()).error.code, 'AI_NOT_CONFIGURED');
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const analyse = await fetch(`${base}/analyse`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Build an online shop with a blog and login.' }) });
    const body = await analyse.json();
    assert.equal(body.mode, 'sample');
    assert.ok(body.readiness.score >= 0 && body.readiness.criteria.length === 5);
  } finally {
    server.close();
  }
});
