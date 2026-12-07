// Tests for site/workflow.js: the build prompt is rebuilt from the latest accepted state.
// The script runs in a small stub of the browser (no DOM rendering needed for these checks).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const code = fs.readFileSync(path.join(root, 'site', 'workflow.js'), 'utf8');

function load() {
  class Storage { getItem() { return null; } setItem() {} key() { return null; } get length() { return 0; } }
  const window = {
    addEventListener() {},
    localStorage: new Storage(),
  };
  const ctx = {
    window, Storage, localStorage: window.localStorage, console,
    document: { readyState: 'complete', body: {}, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: () => 0,
    setTimeout: () => 0,
    navigator: {},
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return window.__brWorkflow;
}

const req = (id, title, status, extra = {}) => ({ id, title, status, detail: `${title} detail`, evidence: status === 'missing' ? [] : [{ quote: title.toLowerCase() }], ...extra });

function session() {
  return {
    createdAt: '2026-12-07T10:00:00Z',
    result: {
      id: 'r1',
      analysis: {
        projectTitle: 'Sweet shop site',
        requirements: [
          req('R1', 'Home page', 'confirmed'),
          req('R2', 'Launch date', 'unclear', { clarificationNeeded: 'Which date?' }),
          req('R3', 'Design style', 'unclear', { clarificationNeeded: 'Examples?' }),
        ],
        contradictions: [],
      },
      dateHints: [{ quote: 'Diwali ke 10 din pehle', suggestedDate: '2027-10-19', question: 'Is 19 October 2027 the date?', relatedIds: ['R2'] }],
    },
    scopeChecks: [],
  };
}

const reply = (id, createdAt, changes, decisions) => ({ message: 'reply', response: { id, createdAt, changes }, decisions });

test('build prompt lists confirmed points with quotes and keeps open points as do-not-assume', () => {
  const w = load();
  const text = w.promptText(session());
  assert.match(text, /Confirmed \(1\)\n1\. Home page/);
  assert.match(text, /Client said: "home page"/);
  assert.match(text, /To be confirmed: do not assume \(2\)/);
  assert.match(text, /Launch date \[unclear\].*Ask: Which date\?/);
  assert.match(text, /Dates to confirm.*\n1\. "Diwali ke 10 din pehle" → suggested 2027-10-19/);
});

test('accepted replies update the prompt; rejected and pending ones do not', () => {
  const w = load();
  const s = session();
  s.scopeChecks = [
    // newest first, as the app stores them
    reply('B', '2026-12-07T12:00:00Z', [
      { id: 'S1', type: 'removed', title: 'Drop gallery', baselineIds: ['N:A:S2'], evidence: [{ quote: 'gallery ki jagah slider' }] },
      { id: 'S2', type: 'new', title: 'Blog', detail: 'A blog', baselineIds: [], evidence: [{ quote: 'blog bhi' }] },
      { id: 'S3', type: 'new', title: 'Shop app', detail: 'An app', baselineIds: [], evidence: [{ quote: 'app bhi' }] },
    ], { S1: 'accepted', S2: 'rejected' }),
    reply('A', '2026-12-07T11:00:00Z', [
      { id: 'S1', type: 'resolves', title: 'Launch date', detail: 'Launch on 19 October 2027', baselineIds: ['R2'], evidence: [{ quote: 'launch 19 October 2027 theek hai' }] },
      { id: 'S2', type: 'new', title: 'Gallery page', detail: 'A gallery page', baselineIds: [], evidence: [{ quote: 'gallery page bhi' }] },
    ], { S1: 'accepted', S2: 'accepted' }),
  ];
  const rev = w.revise(s);
  assert.deepEqual(rev.requirements.map((r) => r.id), ['R1', 'R2', 'R3']);
  assert.equal(rev.requirements.find((r) => r.id === 'R2').status, 'confirmed');
  assert.deepEqual(rev.removed.map((r) => r.title), ['Gallery page']);

  const text = w.promptText(s);
  assert.match(text, /from the first request and 2 client replies/);
  assert.match(text, /Launch date: Launch on 19 October 2027/);
  assert.match(text, /To be confirmed: do not assume \(1\)/);
  assert.match(text, /Gallery page \(removed by the client in a later reply\)/);
  assert.match(text, /Blog \(asked for in a reply, not accepted by the team\)/);
  assert.doesNotMatch(text, /Shop app/, 'a pending change must not reach the prompt');
  assert.doesNotMatch(text, /Dates to confirm/, 'a date answered in an accepted reply leaves the open list');
});
