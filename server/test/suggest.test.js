import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestFeatures } from '../src/ai/suggest.js';
import { createApp } from '../src/app.js';

const baseline = {
  analysis: {
    requirements: [
      { id: 'R1', title: 'Product catalogue', status: 'confirmed', category: 'feature' },
      { id: 'R2', title: 'Online ordering for pickup', status: 'confirmed', category: 'feature' },
      { id: 'R3', title: 'Mobile-friendly experience', status: 'confirmed', category: 'technical' },
    ],
  },
};

function providerReturning(payload) {
  return { name: 'test', model: 'test-model', async generateJson() { return { text: JSON.stringify(payload), usage: {} }; } };
}
const s = (o) => ({ reason: 'Common for this kind of site.', effort: 'small', timelineBudgetImpact: 'possible', coveredByIds: [], ...o });

test('suggestions are optional, never confirmed, and skip anything already in scope', async () => {
  const provider = providerReturning({
    projectType: 'E-commerce website',
    suggestions: [
      s({ title: 'Order confirmation emails' }),
      s({ title: 'Mobile friendly experience' }), // duplicates R3 by wording
      s({ title: 'Responsive layout', coveredByIds: ['R3'] }), // model says R3 covers it
      s({ title: 'Customer reviews', timelineBudgetImpact: 'likely', effort: 'medium' }),
      s({ title: 'Order Confirmation Emails' }), // repeated suggestion
      s({ title: 'Privacy policy page' }),
      s({ title: 'Analytics dashboard' }),
      s({ title: 'Gift cards' }), // over the cap of 4
    ],
  });
  const out = await suggestFeatures({ baseline, projectTitle: 'Bakery site' }, { provider });
  assert.equal(out.projectType, 'E-commerce website');
  assert.deepEqual(out.suggestions.map((x) => x.title), ['Order confirmation emails', 'Customer reviews', 'Privacy policy page', 'Analytics dashboard']);
  for (const x of out.suggestions) {
    assert.equal(x.kind, 'optional_recommendation');
    assert.equal(x.status, 'suggested');
  }
  assert.equal(out.droppedAsAlreadyCovered, 3);
  assert.match(out.notice, /never added to scope/);
});

test('POST /suggest refuses to fake suggestions without an AI key', async () => {
  const app = createApp();
  const server = app.listen(0);
  try {
    const { port } = server.address();
    const r = await fetch(`http://127.0.0.1:${port}/api/suggest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseline }),
    });
    const body = await r.json();
    if (process.env.GEMINI_API_KEY) return; // live environment: not this test's concern
    assert.equal(r.status, 503);
    assert.equal(body.error.code, 'AI_NOT_CONFIGURED');
  } finally {
    server.close();
  }
});

test('POST /suggest rejects an empty baseline', async () => {
  const app = createApp();
  const server = app.listen(0);
  try {
    const { port } = server.address();
    const r = await fetch(`http://127.0.0.1:${port}/api/suggest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseline: { requirements: [] } }),
    });
    assert.equal(r.status, 400);
  } finally {
    server.close();
  }
});
