import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { detectDomainByKeywords, lensPromptBlock } from '../src/ai/lenses.js';
import { createApp } from '../src/app.js';

const TEXT = 'Loved your feed! Can you post 2 aesthetic reels for our skincare launch next week? We will send free products.';

function recordingProvider(extraction) {
  const calls = [];
  const comm = JSON.stringify({ overview: 'Two reels for a skincare launch.', questions: [], assumptions: [] });
  return {
    name: 'test',
    model: 'test',
    calls,
    async generateJson(args) {
      calls.push(args);
      return { text: calls.length === 1 ? JSON.stringify(extraction) : comm, usage: {} };
    },
  };
}

const zero = { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' };
const baseExtraction = {
  projectTitle: 'Skincare reels',
  summary: 's',
  requirements: [
    { ref: 'r1', category: 'deliverable', status: 'confirmed', title: 'Two reels', detail: 'd', evidence: ['post 2 aesthetic reels'], clarificationNeeded: '', field: 'none', whyItMatters: '', impact: zero },
    { ref: 'r2', category: 'other', status: 'missing', title: 'Usage rights', detail: 'Usage rights are not stated.', evidence: [], clarificationNeeded: 'Organic only or paid ads?', field: 'compliance', whyItMatters: 'Paid usage changes the fee.', impact: { ...zero, rework: 2, rationale: 'r' } },
  ],
  contradictions: [],
  dependencies: [],
  suspiciousInstructions: [],
};

test('no lens: prompt and output are the evaluated configuration', async () => {
  const p = recordingProvider(baseExtraction);
  const result = await analyzeRequest(TEXT, { provider: p });
  assert.equal(result.lens, null);
  assert.ok(!p.calls[0].system.includes('DOMAIN LENS'));
  assert.ok(!('detectedDomain' in p.calls[0].jsonSchema.properties));
  assert.ok(!('lens' in result.meta.engine));
});

test('auto lens: the model names the domain in the same call', async () => {
  const p = recordingProvider({ ...baseExtraction, detectedDomain: 'creator' });
  const result = await analyzeRequest(TEXT, { provider: p, domain: 'auto' });
  assert.equal(p.calls.length, 2, 'no extra model call');
  assert.ok(p.calls[0].system.includes('DOMAIN LENS (AUTO-DETECT)'));
  assert.ok(p.calls[0].jsonSchema.required.includes('detectedDomain'));
  assert.deepEqual(result.lens, {
    requested: 'auto',
    id: 'creator',
    label: 'Creator & Influencer Sponsorship',
    briefTitle: 'Sponsorship deliverables brief',
    detectedBy: 'ai',
  });
});

test('selected lens: its checks are in the prompt and the guarantees still hold', async () => {
  const p = recordingProvider(baseExtraction);
  const result = await analyzeRequest(TEXT, { provider: p, domain: 'video_editor' });
  assert.ok(p.calls[0].system.includes('DOMAIN LENS: VIDEO EDITING & POST-PRODUCTION'));
  assert.ok(p.calls[0].system.includes('Aspect ratio'));
  assert.ok(p.calls[0].system.includes('never confirmed on the strength of industry norms'));
  assert.equal(result.lens.id, 'video_editor');
  assert.equal(result.lens.detectedBy, 'selected');
  const missing = result.analysis.requirements.find((r) => r.status === 'missing');
  assert.deepEqual(missing.evidence, []);
});

test('lens block is empty without a domain', () => {
  assert.equal(lensPromptBlock(null), '');
  assert.equal(lensPromptBlock(undefined), '');
});

test('keyword fallback classifies the sample requests', () => {
  assert.equal(detectDomainByKeywords(TEXT), 'creator');
  assert.equal(detectDomainByKeywords('Need a dynamic hype recap video from 4 hours of conference footage ASAP.'), 'video_editor');
  assert.equal(detectDomainByKeywords('Hey, can you edit a hype reel from our event ASAP?'), 'video_editor');
  assert.equal(detectDomainByKeywords('We need a clean, luxury logo and pitch deck for our startup.'), 'designer');
  assert.equal(detectDomainByKeywords('Build a modern website quickly with 200k budget'), 'web_dev');
  assert.equal(detectDomainByKeywords('Organise our annual retreat for 50 people.'), 'general');
});

test('POST /api/analyze rejects an unknown domain', async () => {
  const server = await new Promise((r) => { const s = createApp().listen(0, () => r(s)); });
  try {
    const res = await fetch(`http://localhost:${server.address().port}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: TEXT, domain: 'plumbing' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(JSON.stringify(body), /domain/);
  } finally {
    server.close();
  }
});
