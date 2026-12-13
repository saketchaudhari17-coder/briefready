// Tests for site/reply-review.js (scope changes across replies): conflicts with earlier messages, scope tags and the change
// summary for the client, plus how the build prompt (site/workflow.js) treats open and settled conflicts.
// Both scripts run in a small stub of the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(root, 'site', f), 'utf8');

function load() {
  const store = new Map();
  class Storage {
    getItem(k) { return store.has(k) ? store.get(k) : null; }
    setItem(k, v) { store.set(k, String(v)); }
    removeItem(k) { store.delete(k); }
    key(i) { return [...store.keys()][i] ?? null; }
    get length() { return store.size; }
  }
  const localStorage = new Storage();
  const window = { addEventListener() {}, removeEventListener() {}, localStorage };
  const ctx = {
    window, Storage, localStorage, console, JSON, Date,
    document: { readyState: 'complete', body: {}, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: () => 0,
    setTimeout: () => 0,
    navigator: {},
  };
  vm.createContext(ctx);
  vm.runInContext(read('workflow.js'), ctx);
  vm.runInContext(read('reply-review.js'), ctx);
  return { rr: window.__brReplyReview, wf: window.__brWorkflow, localStorage };
}

const quote = (q) => [{ quote: q, spans: [] }];
function session() {
  return {
    id: 's1',
    analysedText: 'We need 3 pages. Budget is fixed at ₹50,000.',
    result: {
      id: 's1',
      analysis: {
        projectTitle: 'Bakery site',
        requirements: [
          { id: 'R1', title: '3 pages', status: 'confirmed', category: 'page', evidence: quote('We need 3 pages') },
          { id: 'R2', title: 'Budget', status: 'confirmed', category: 'budget', evidence: quote('Budget is fixed at ₹50,000') },
          { id: 'R3', title: 'Launch date', status: 'missing', category: 'timeline', evidence: [] },
        ],
        contradictions: [],
      },
    },
    // newest first, like the app
    scopeChecks: [
      {
        message: 'Drop the blog. Can we launch on 5 Jan?',
        response: {
          id: 'c2', createdAt: '2026-12-10T10:00:00Z',
          changes: [
            { id: 'S1', type: 'removed', scopeEffect: 'reduces', title: 'Blog', evidence: quote('Drop the blog'), baselineIds: ['N1'] },
            { id: 'S2', type: 'resolves', scopeEffect: 'neutral', title: 'Launch 5 Jan', evidence: quote('launch on 5 Jan'), baselineIds: ['R3'] },
          ],
          contradictions: [],
        },
        decisions: { S1: 'accepted', S2: 'pending' },
      },
      {
        message: 'Add a blog page. We can only spend ₹30,000.',
        response: {
          id: 'c1', createdAt: '2026-12-09T10:00:00Z',
          changes: [
            { id: 'S1', type: 'new', scopeEffect: 'expands', scopeTag: 'added', title: 'Blog page', evidence: quote('Add a blog page'), baselineIds: [] },
            { id: 'S2', type: 'modified', scopeEffect: 'neutral', title: 'Budget ₹30,000', evidence: quote('We can only spend ₹30,000'), baselineIds: ['R2'] },
          ],
          contradictions: [
            { id: 'RC1', status: 'open', earlier: { quote: 'Budget is fixed at ₹50,000', messageIndex: 0, source: 'client' }, now: { quote: 'We can only spend ₹30,000' }, reason: 'Two budgets.', clarificationNeeded: 'Earlier you said “Budget is fixed at ₹50,000”, and now “We can only spend ₹30,000”. Which one should we go with?', flags: [] },
          ],
        },
        decisions: { S1: 'accepted', S2: 'rejected' },
      },
    ],
  };
}

test('tags: stored tag wins, older replies get the same rule as the server', () => {
  const { rr } = load();
  assert.equal(rr.tagOf({ scopeTag: 'moved', type: 'new' }), 'moved');
  assert.equal(rr.tagOf({ type: 'removed' }), 'removed');
  assert.equal(rr.tagOf({ type: 'modified', scopeEffect: 'neutral' }), 'moved');
  assert.equal(rr.tagOf({ type: 'resolves' }), 'clarified');
});

test('only accepted changes reach the summary; pending ones are counted, rejected ones left out', () => {
  const { rr } = load();
  const { groups, pending } = rr.acceptedByTag(session());
  assert.equal(groups.added.map((c) => c.title).join('|'), 'Blog page');
  assert.equal(groups.removed.map((c) => c.title).join('|'), 'Blog');
  assert.equal(groups.moved.length, 0, 'the rejected budget change is not in the summary');
  assert.equal(pending, 1);
  assert.equal(groups.added[0].reply, 1, 'oldest reply is reply 1');
});

test('the summary for the client quotes their words and lists open conflicts as still to agree', () => {
  const { rr } = load();
  const email = rr.summaryText(session(), 'email');
  assert.match(email, /Added scope\n1\. Blog page \(you wrote: "Add a blog page"\)/);
  assert.match(email, /Removed scope\n2\. Blog \(you wrote: "Drop the blog"\)/);
  assert.match(email, /Still to agree\n1\. Earlier: "Budget is fixed at ₹50,000"\. Now: "We can only spend ₹30,000"/);
  assert.ok(!email.includes('Launch 5 Jan'), 'pending change not in the summary');
  const wa = rr.summaryText(session(), 'whatsapp');
  assert.match(wa, /\*Added scope\*/);
  assert.match(wa, /reply \*OK\*/);
});

test('a conflict stays open until the user records a decision, and the build prompt follows it', () => {
  const { rr, wf, localStorage } = load();
  const s = session();
  assert.equal(rr.conflicts(s)[0].decision, 'open');
  let prompt = wf.promptText(s);
  assert.match(prompt, /Conflicts between client messages: do not assume either side\n1\. Earlier: "Budget is fixed at ₹50,000"\. Later reply: "We can only spend ₹30,000"\. Not agreed yet\./);

  localStorage.setItem('briefready:v1:rc:s1', JSON.stringify({ 'c1:RC1': { decision: 'new', at: '2026-12-11T00:00:00Z' } }));
  assert.equal(rr.conflicts(s)[0].decision, 'new');
  prompt = wf.promptText(s);
  assert.ok(!prompt.includes('do not assume either side'));
  assert.match(prompt, /Conflicts the team has settled\n1\. Go with "We can only spend ₹30,000" \(not "Budget is fixed at ₹50,000"\)\./);
  assert.ok(!rr.summaryText(s).includes('Still to agree'), 'a settled conflict is not asked again');
});

test('the conflict decision key is under briefready:v1: so secure-store encrypts it at rest', () => {
  const managed = /^briefready:(?:v1:|local-answer-links:|landing-draft$)/;
  assert.ok(managed.test('briefready:v1:rc:s1'));
  assert.match(read('secure-store.js'), /briefready:\(\?:v1:/);
});

test('the bundle sends the earlier client messages with each reply', () => {
  const bundle = fs.readFileSync(path.join(root, 'site', 'assets', 'index-Dt7X07D1.js'), 'utf8');
  assert.ok(bundle.includes('text:t,priorText:o}'));
  assert.ok(bundle.includes('priorText:[e.analysedText??e.requestText,...[...g].reverse().map(c=>c.message)]'));
  assert.ok(read('index.html').includes('<script src="/reply-review.js" defer></script>'));
});
