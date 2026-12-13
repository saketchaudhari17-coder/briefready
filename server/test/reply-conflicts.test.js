import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareScope } from '../src/ai/scope.js';
import { joinPrior, numericReplyConflicts, scopeTagFor } from '../src/analysis/replyConflicts.js';

const zero = { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' };
const change = (o) => ({ title: 't', detail: 'd', evidence: [], baselineIds: [], affectedIds: [], scopeEffect: 'neutral', clarificationNeeded: '', impact: zero, ...o });
const providerReturning = (payload) => ({ name: 'test', model: 'test', async generateJson() { return { text: JSON.stringify(payload), usage: {} }; } });

const baseline = {
  requirements: [
    { id: 'R1', title: 'Website with 3 pages', status: 'confirmed', category: 'page' },
    { id: 'R2', title: 'Budget', status: 'confirmed', category: 'budget', detail: 'Fixed at ₹50,000' },
    { id: 'R3', title: 'Deadline', status: 'missing', category: 'timeline' },
  ],
};
const FIRST = 'We need a simple website with 3 pages: home, menu, contact. Budget is fixed at ₹50,000.';

test('scope tags are computed from type and scope effect, never taken from the model', () => {
  assert.equal(scopeTagFor({ type: 'new', scopeEffect: 'expands' }), 'added');
  assert.equal(scopeTagFor({ type: 'new', scopeEffect: 'neutral' }), 'clarified', 'a start date or a name adds no work');
  assert.equal(scopeTagFor({ type: 'new', scopeEffect: 'unclear' }), 'added');
  assert.equal(scopeTagFor({ type: 'removed', scopeEffect: 'reduces' }), 'removed');
  assert.equal(scopeTagFor({ type: 'modified', scopeEffect: 'expands' }), 'added');
  assert.equal(scopeTagFor({ type: 'modified', scopeEffect: 'reduces' }), 'removed');
  assert.equal(scopeTagFor({ type: 'modified', scopeEffect: 'neutral' }), 'moved');
  assert.equal(scopeTagFor({ type: 'modified', scopeEffect: 'unclear' }), 'moved');
  assert.equal(scopeTagFor({ type: 'resolves', scopeEffect: 'neutral' }), 'clarified');
  assert.equal(scopeTagFor({ type: 'already_included', scopeEffect: 'neutral' }), 'clarified');
});

test('joinPrior keeps the first request and the latest replies when there are too many', () => {
  const p = joinPrior(['first', ...Array.from({ length: 14 }, (_, i) => `reply ${i + 1}`)]);
  assert.equal(p.messages.length, 10);
  assert.equal(p.messages[0], 'first');
  assert.equal(p.messages.at(-1), 'reply 14');
  assert.equal(p.text.slice(p.bounds[1].start, p.bounds[1].end), p.messages[1]);
  assert.equal(p.bounds[1].index, 6, 'the second kept message is client reply 6 (replies 1-5 were left out)');
  const hits = numericReplyConflicts(joinPrior(['Site, 3 pages.', ...Array.from({ length: 12 }, (_, i) => `Reply ${i + 1}: ok.`), 'Reply 13: 7 pages.']), 'So 9 pages then?');
  assert.equal(hits[0].earlier.messageIndex, 13, 'points at reply 13 in the conversation, not at its position in the kept list');
  assert.deepEqual(joinPrior(undefined).messages, []);
  assert.equal(joinPrior('only one').messages.length, 1);
});

test('number check: same thing, different number, no change wording -> open contradiction', () => {
  const prior = joinPrior([FIRST]);
  const hits = numericReplyConflicts(prior, 'Great. So the 5 pages will be ready by Friday?');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].earlier.quote, '3 pages');
  assert.equal(hits[0].now.quote, '5 pages');
  assert.equal(hits[0].earlier.messageIndex, 0);
});

test('number check: an explicit change, a range or the same number is not a contradiction', () => {
  const prior = joinPrior([FIRST]);
  assert.equal(numericReplyConflicts(prior, 'Please make it 5 pages instead.').length, 0);
  assert.equal(numericReplyConflicts(prior, 'Add 2 more pages for the gallery.').length, 0);
  assert.equal(numericReplyConflicts(prior, 'Maybe 4-5 pages in total.').length, 0);
  assert.equal(numericReplyConflicts(prior, 'Yes, the 3 pages are fine.').length, 0);
  assert.equal(numericReplyConflicts(joinPrior([]), 'We need 5 pages.').length, 0, 'nothing earlier to conflict with');
});

test('number check: the same counted word on both sides, but not units or money', () => {
  assert.equal(numericReplyConflicts(joinPrior(['Product shoot for 20 kurtas.']), 'We have 35 kurtas ready.').length, 1);
  assert.equal(numericReplyConflicts(joinPrior(['Product shoot for 20 kurtas.']), 'We have 35 sarees ready.').length, 0, 'a different thing');
  assert.equal(numericReplyConflicts(joinPrior(['Shoot takes 3 hours.']), 'It takes 5 hours.').length, 0, 'hours are not a deliverable count');
});

test('number check: Hinglish units and days only around a deadline', () => {
  const prior = joinPrior(['Shaadi ke liye 200 log ka khana chahiye, 10 din mein confirm karna hai.']);
  const hits = numericReplyConflicts(prior, 'Total 300 log honge.');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].noun, 'guest');
  assert.equal(numericReplyConflicts(joinPrior(['Deliver within 10 days.']), 'Design review takes 2 days for us.').length, 0);
  assert.equal(numericReplyConflicts(joinPrior(['Deliver within 10 days.']), 'We need it done in 7 days.').length, 1);
});

test('compareScope: contradictions must be quoted on both sides; the number check adds what the model missed', async () => {
  const reply = 'Also add a blog page. We can only spend ₹30,000. The 4 pages should launch on 1 March.';
  const provider = providerReturning({
    changes: [
      change({ type: 'new', title: 'Blog page', evidence: ['add a blog page'], scopeEffect: 'expands' }),
      change({ type: 'resolves', title: 'Launch date', evidence: ['launch on 1 March'], baselineIds: ['R3'] }),
      change({ type: 'modified', title: 'Budget', evidence: ['We can only spend ₹30,000'], baselineIds: ['R2'], scopeEffect: 'neutral' }),
    ],
    contradictions: [
      { earlierQuote: 'Budget is fixed at ₹50,000', newQuote: 'We can only spend ₹30,000', reason: 'Two budgets.', baselineIds: ['R2', 'R99'] },
      { earlierQuote: 'the client wanted 10 pages', newQuote: 'add a blog page', reason: 'fabricated earlier side', baselineIds: [] },
    ],
    suspiciousInstructions: [],
  });
  const r = await compareScope({ baseline, newText: reply, priorText: [FIRST] }, { provider });
  assert.equal(r.contradictions.length, 2, 'one verified from the model, one from the number check');
  const budget = r.contradictions.find((c) => c.earlier.quote === 'Budget is fixed at ₹50,000');
  assert.equal(budget.status, 'open');
  assert.deepEqual(budget.baselineIds, ['R2'], 'unknown baseline ids dropped');
  assert.equal(budget.earlier.messageIndex, 0);
  assert.equal(FIRST.slice(budget.earlier.spans[0].start, budget.earlier.spans[0].end), 'Budget is fixed at ₹50,000');
  const pages = r.contradictions.find((c) => c.now.quote === '4 pages');
  assert.ok(pages.flags[0].includes('number check'));
  assert.ok(r.warnings.some((w) => w.includes('could not be quoted exactly')), 'the fabricated pair is reported, not shown');

  const budgetChange = r.changes.find((c) => c.title === 'Budget');
  assert.deepEqual(budgetChange.contradictionIds, [budget.id]);
  assert.equal(budgetChange.decision, 'pending');
  assert.equal(budgetChange.scopeTag, 'moved');
  assert.equal(r.changes.find((c) => c.title === 'Blog page').scopeTag, 'added');
  assert.equal(r.changes.find((c) => c.title === 'Launch date').scopeTag, 'clarified');
  assert.equal(r.summary.contradictions, 2);
  assert.deepEqual(r.summary.tags, { added: 1, removed: 0, moved: 1, clarified: 1 });
  assert.match(r.summary.verdict, /conflicts with something the client said earlier/);
});

test('compareScope without earlier messages still works; an earlier side from the summary is labelled', async () => {
  const provider = providerReturning({
    changes: [],
    contradictions: [{ earlierQuote: 'Website with 3 pages', newQuote: 'six pages', reason: 'x', baselineIds: ['R1'] }],
    suspiciousInstructions: [],
  });
  const r = await compareScope({ baseline, newText: 'We now think six pages is right.' }, { provider });
  assert.equal(r.priorMessages, 0);
  assert.equal(r.contradictions.length, 1);
  assert.equal(r.contradictions[0].earlier.source, 'brief_summary');
  assert.ok(r.contradictions[0].flags[0].includes('not the client’s own words'));
});

test('earlier messages are masked before the AI call like the reply itself', async () => {
  let prompt = '';
  const provider = { name: 'test', model: 'test', async generateJson(req) { prompt = req.prompt; return { text: JSON.stringify({ changes: [], contradictions: [], suspiciousInstructions: [] }), usage: {} }; } };
  await compareScope({ baseline, newText: 'Call me on the same number please.', priorText: ['Website with 3 pages. Call 98765 43210 or mail asha.k@example.com'] }, { provider });
  assert.ok(prompt.includes('EARLIER CLIENT MESSAGES'));
  assert.ok(!prompt.includes('98765'), 'phone masked');
  assert.ok(!prompt.includes('asha.k@example.com'), 'email masked');
});
