import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { SAMPLE_REQUEST, createSampleProvider } from '../src/ai/providers/sample.js';
import { createApp } from '../src/app.js';

test('sample pipeline runs end to end through real validation', async () => {
  const result = await analyzeRequest(SAMPLE_REQUEST, { provider: createSampleProvider(), mode: 'sample' });
  assert.equal(result.mode, 'sample');
  const r10 = result.analysis.requirements.find((r) => r.title === 'Native mobile app');
  assert.equal(r10.status, 'needs_review', 'fabricated quote must be caught');
  assert.equal(result.analysis.contradictions.length, 2);
  assert.ok(result.checklist.every((t) => result.analysis.requirements.find((r) => r.id === t.sourceId).status === 'confirmed'));
  assert.ok(!result.checklist.some((t) => t.description === 'Native mobile app'));
  assert.equal(result.questions.length, 11);
  assert.equal(result.questions[0].group, 'critical');
  assert.ok(result.brief.assumptions.every((a) => a.status === 'requires_approval'));
});

function scriptedProvider(responses) {
  let i = 0;
  return { name: 'test', model: 'test', calls: () => i, async generateJson() { return { text: responses[i++], usage: {} }; } };
}

const validExtraction = JSON.stringify({
  projectTitle: 'Shop',
  summary: 's',
  requirements: [{ ref: 'r1', category: 'feature', status: 'confirmed', title: 'Product listings', detail: 'd', evidence: ['list our products'], clarificationNeeded: '', field: 'none', whyItMatters: '', impact: { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' } }],
  contradictions: [],
  dependencies: [],
  suspiciousInstructions: [],
});
const validComm = JSON.stringify({ overview: 'A shop.', questions: [], assumptions: [] });
const TEXT = 'We need a website to list our products online for customers.';

test('retries once when the model returns invalid JSON', async () => {
  const p = scriptedProvider(['not json', validExtraction, validComm]);
  const result = await analyzeRequest(TEXT, { provider: p });
  assert.equal(result.meta.attempts.extraction, 2);
  assert.equal(result.analysis.requirements[0].status, 'confirmed');
});

test('fails (never fabricates) when the model output is invalid twice', async () => {
  const p = scriptedProvider(['{"foo":1}', '{"bar":2}']);
  await assert.rejects(() => analyzeRequest(TEXT, { provider: p }), (e) => e.code === 'AI_INVALID_OUTPUT' && e.retryable);
});

test('provider errors propagate as-is', async () => {
  const p = { name: 'x', model: 'x', async generateJson() { const e = new Error('boom'); e.code = 'AI_RATE_LIMITED'; throw e; } };
  await assert.rejects(() => analyzeRequest(TEXT, { provider: p }), (e) => e.code === 'AI_RATE_LIMITED');
});

async function withServer(fn) {
  const server = await new Promise((r) => { const s = createApp().listen(0, () => r(s)); });
  try { return await fn(`http://localhost:${server.address().port}`); } finally { server.close(); }
}

test('POST /api/analyze validates input length', async () => {
  await withServer(async (base) => {
    const short = await fetch(`${base}/api/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'hi' }) });
    assert.equal(short.status, 400);
    assert.equal((await short.json()).error.code, 'INPUT_TOO_SHORT');
    const missing = await fetch(`${base}/api/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(missing.status, 400);
    const long = await fetch(`${base}/api/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'x'.repeat(20001) }) });
    assert.equal(long.status, 413);
  });
});

test('POST /api/analyze without an AI key returns a labelled quick check of the user’s own text', { skip: !!process.env.GEMINI_API_KEY }, async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Build me an online store with a blog and login.' }) });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.mode, 'rules');
    assert.match(body.notice, /Quick check without the AI/);
    assert.equal(body.originalText, 'Build me an online store with a blog and login.', 'the quick check reviews the user’s own text');
    assert.equal(body.analysis.requirements.filter((r) => r.status === 'confirmed').length, 0, 'the quick check never confirms anything');
  });
});
