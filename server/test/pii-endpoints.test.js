// Emails and phone numbers must never reach the AI provider from any endpoint, not only /analyse.
// The fake provider records every prompt it receives; quotes must still verify against the real text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareScope } from '../src/ai/scope.js';
import { suggestFeatures } from '../src/ai/suggest.js';
import { findPiiIn, maskDeep, unmaskDeep } from '../src/ai/pii.js';

function recordingProvider(reply) {
  const prompts = [];
  return {
    prompts,
    provider: { name: 'test', model: 'test', async generateJson({ system, prompt }) { prompts.push(`${system}\n${prompt}`); return { text: JSON.stringify(reply(prompt)), usage: {} }; } },
  };
}
const zero = { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' };
const baseline = { requirements: [
  { id: 'R1', title: 'Contact form sends to info@crumb.in', status: 'confirmed', category: 'feature' },
  { id: 'R2', title: 'Launch date', status: 'missing', category: 'timeline' },
] };

test('compare-scope: reply and baseline are masked for the AI, restored before quote checks', async () => {
  const reply = 'Send orders to priya@crumb.in or WhatsApp +91 98765 43210. Launch on 1 March. Budget ₹60,000.';
  const { prompts, provider } = recordingProvider((prompt) => {
    // The model only ever sees tokens, and quotes them back.
    assert.match(prompt, /EMAIL_\d/);
    assert.match(prompt, /PHONE_\d/);
    return {
      changes: [
        { type: 'new', title: 'Orders by email', detail: 'Send orders to EMAIL_1', evidence: ['Send orders to EMAIL_1 or WhatsApp PHONE_1'], baselineIds: [], affectedIds: [], scopeEffect: 'expands', clarificationNeeded: '', impact: zero },
        { type: 'resolves', title: 'Launch date', detail: '1 March', evidence: ['Launch on 1 March'], baselineIds: ['R2'], affectedIds: [], scopeEffect: 'neutral', clarificationNeeded: '', impact: zero },
      ],
      suspiciousInstructions: [],
    };
  });
  const r = await compareScope({ baseline, newText: reply }, { provider });
  for (const p of prompts) {
    assert.ok(!p.includes('priya@crumb.in') && !p.includes('info@crumb.in'), 'no email address reaches the AI');
    assert.ok(!/98765\s?43210/.test(p), 'no phone number reaches the AI');
    assert.ok(p.includes('₹60,000'), 'money is not mistaken for a phone number');
  }
  const orders = r.changes.find((c) => c.title === 'Orders by email');
  assert.equal(orders.status, 'pending', 'the restored quote verifies against the real reply');
  assert.match(orders.detail, /priya@crumb\.in/, 'the user sees the real address');
  assert.match(orders.evidence[0].quote, /priya@crumb\.in or WhatsApp \+91 98765 43210/);
  assert.ok(r.warnings.some((w) => /masked before the AI call/.test(w)));
});

test('suggest: baseline, title and summary are masked for the AI and restored in the answer', async () => {
  const { prompts, provider } = recordingProvider(() => ({
    projectType: 'Bakery website',
    suggestions: [{ title: 'Auto-reply from EMAIL_1', reason: 'Confirms orders sent to EMAIL_1', effort: 'small', timelineBudgetImpact: 'possible', coveredByIds: [] }],
  }));
  const r = await suggestFeatures({ baseline, projectTitle: 'Site for info@crumb.in', summary: 'Call 98765 43210 for details.' }, { provider });
  for (const p of prompts) {
    assert.ok(!p.includes('info@crumb.in'));
    assert.ok(!/98765\s?43210/.test(p));
  }
  assert.equal(r.suggestions[0].reason, 'Confirms orders sent to info@crumb.in');
});

test('findPiiIn and maskDeep: one token per value across all texts; round trip is lossless', () => {
  const pii = findPiiIn('a@b.in', [['call 98765 43210', 'again a@b.in']]);
  assert.deepEqual(pii.map((p) => p.token).sort(), ['EMAIL_1', 'PHONE_1']);
  const obj = { list: [{ t: 'mail a@b.in' }, 'ring 98765 43210'], n: 3 };
  const masked = maskDeep(obj, pii);
  assert.equal(JSON.stringify(masked).includes('a@b.in'), false);
  assert.deepEqual(unmaskDeep(masked, pii), obj);
});
