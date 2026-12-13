import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareScope, normalizeBaseline, classifyScopeTag } from '../src/ai/scope.js';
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
    contradictions: [],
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
  assert.equal(byTitle('Live delivery tracking').scopeTag, 'added');
  assert.equal(byTitle('Blog').scopeTag, 'removed');
  assert.equal(byTitle('Launch date').scopeTag, 'clarified');
  assert.equal(r.summary.added, 2);
  assert.equal(r.summary.removed, 1);
  assert.equal(r.summary.moved, 0);
  assert.equal(r.summary.contradictions, 0);
  assert.deepEqual(r.unchanged, []);
});

test('compareScope masks PII before calling AI, verifies contradictions, and computes moved scopeTag', async () => {
  const baseWithDeadline = {
    analysis: {
      requirements: [
        { id: 'R1', title: '3 pages max', status: 'confirmed', category: 'page', detail: 'Home, About, Contact (3 pages)' },
        { id: 'R2', title: 'Launch date', status: 'confirmed', category: 'timeline', detail: 'Launch on 10 Jan' },
        { id: 'R3', title: 'Logo files', status: 'missing', category: 'content', detail: '' },
      ],
    },
  };
  const replyWithPii = 'Please move launch to 25 Jan and add a blog plus 4 extra pages. Reach me at priya@bakery.in or +91 98765 43210.';
  let seenPrompt = '';
  const provider = {
    name: 'test',
    model: 'test',
    async generateJson({ prompt }) {
      seenPrompt = prompt;
      return {
        text: JSON.stringify({
          changes: [
            change({ type: 'modified', title: 'Launch date moved', detail: 'Push launch to 25 Jan', evidence: ['move launch to 25 Jan'], baselineIds: ['R2'], scopeEffect: 'neutral' }),
            change({ type: 'new', title: 'Blog + 4 extra pages', detail: 'Contact EMAIL_1 for blog copy', evidence: ['add a blog plus 4 extra pages', 'Reach me at EMAIL_1 or PHONE_1'], scopeEffect: 'expands' }),
          ],
          contradictions: [
            { baselineId: 'R1', baselineQuote: '3 pages', replyQuote: 'add a blog plus 4 extra pages', reason: 'Exceeds agreed 3-page limit.', clarificationNeeded: 'Earlier we agreed on 3 pages — should we expand the budget for the blog and 4 extra pages?' },
            { baselineId: 'R1', baselineQuote: '3 pages', replyQuote: 'non-existent fabricated quote', reason: 'Should be dropped', clarificationNeeded: 'Drop me' },
            { baselineId: 'R3', baselineQuote: 'Logo', replyQuote: 'move launch to 25 Jan', reason: 'R3 is missing, not confirmed', clarificationNeeded: 'Drop me' },
          ],
          suspiciousInstructions: [],
        }),
        usage: {},
      };
    },
  };

  const r = await compareScope({ baseline: baseWithDeadline, newText: replyWithPii }, { provider });
  assert.ok(!seenPrompt.includes('priya@bakery.in'), 'email must be masked before sending to AI');
  assert.ok(!seenPrompt.includes('98765 43210'), 'phone must be masked before sending to AI');
  assert.ok(seenPrompt.includes('EMAIL_1') && seenPrompt.includes('PHONE_1'), 'mask tokens sent to AI');
  assert.equal(r.meta.piiMasked, 2);

  // Restored PII matches original text in evidence
  const blogChange = r.changes.find((c) => c.title === 'Blog + 4 extra pages');
  assert.equal(blogChange.scopeTag, 'added');
  assert.ok(blogChange.detail.includes('priya@bakery.in'), 'tokens restored in detail');
  assert.equal(blogChange.evidence.length, 2, 'restored PII quote located in original newText');

  const movedChange = r.changes.find((c) => c.title === 'Launch date moved');
  assert.equal(movedChange.scopeTag, 'moved');
  assert.equal(r.summary.moved, 1);
  assert.equal(r.summary.added, 1);
  assert.equal(r.summary.contradictions, 1, 'only the 1 verified confirmed-baseline contradiction survives');
  assert.equal(r.contradictions[0].baselineId, 'R1');
  assert.equal(r.contradictions[0].replyQuote, 'add a blog plus 4 extra pages');
  assert.ok(r.contradictions[0].spans.length > 0);
});

test('classifyScopeTag handles added, removed, moved and clarified deterministically', () => {
  assert.equal(classifyScopeTag({ type: 'removed' }, []), 'removed');
  assert.equal(classifyScopeTag({ type: 'new', title: 'Blog', detail: 'Add a blog', scopeEffect: 'expands' }, []), 'added');
  assert.equal(classifyScopeTag({ type: 'modified', title: 'Deadline', detail: 'Shift to next month', scopeEffect: 'neutral' }, [{ category: 'timeline' }]), 'moved');
  assert.equal(classifyScopeTag({ type: 'modified', title: 'Phase 2', detail: 'Defer checkout to Phase 2', scopeEffect: 'neutral' }, [{ category: 'feature' }]), 'moved');
  assert.equal(classifyScopeTag({ type: 'resolves', title: 'Budget', detail: '₹50,000', scopeEffect: 'neutral' }, [{ category: 'budget' }]), 'clarified');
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
    assert.equal(body.mode, 'rules');
    assert.ok(body.readiness.score >= 0 && body.readiness.criteria.length === 5);
  } finally {
    server.close();
  }
});
