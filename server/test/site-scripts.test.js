// Smoke tests for the scripts injected next to the pre-built site bundle (review council finding F6):
// lens.js hooks window.fetch and Storage, so a mistake there would break every analysis.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const site = (f) => path.join(root, 'site', f);

/** A minimal browser stand-in: enough for lens.js to load and install its hooks (the DOM part never boots). */
function loadLens({ lens } = {}) {
  const calls = [];
  const events = [];
  class Storage {
    constructor() { this.m = new Map(); }
    getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
    setItem(k, v) { this.m.set(k, String(v)); }
  }
  class HTMLTextAreaElement {}
  Object.defineProperty(HTMLTextAreaElement.prototype, 'value', { get() { return ''; }, set() {}, configurable: true });
  const localStorage = new Storage();
  if (lens) localStorage.setItem('briefready:lens', lens);
  const win = {
    Storage,
    HTMLTextAreaElement,
    localStorage,
    URL,
    Event: class { constructor(t) { this.type = t; } },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
    document: { readyState: 'loading', addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] },
    requestAnimationFrame: () => 0,
    setTimeout: () => 0,
    dispatchEvent: (e) => events.push(e),
    addEventListener() {},
    fetch: (input, init) => { calls.push({ input, init }); return Promise.resolve({ ok: true }); },
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(site('lens.js'), 'utf8'), win);
  return { win, calls, events, localStorage };
}

test('lens.js adds the chosen project type to analysis requests, and only to them', async () => {
  const { win, calls } = loadLens({ lens: 'web_dev' });
  await win.fetch('/api/analyse', { method: 'POST', body: JSON.stringify({ text: 'Build a site' }) });
  assert.deepEqual(JSON.parse(calls[0].init.body), { text: 'Build a site', domain: 'web_dev' });

  await win.fetch('/api/analyze', { method: 'POST', body: JSON.stringify({ text: 'x', domain: 'creator' }) });
  assert.equal(JSON.parse(calls[1].init.body).domain, 'creator', 'a domain the app already set is kept');

  const other = { method: 'POST', body: JSON.stringify({ text: 'x' }) };
  await win.fetch('/api/compare-scope', other);
  assert.equal(calls[2].init, other, 'other endpoints are untouched');

  const broken = { method: 'POST', body: 'not json' };
  await win.fetch('/api/analyse', broken);
  assert.equal(calls[3].init, broken, 'a body it cannot read is sent exactly as the app built it');
});

test('lens.js defaults to Auto-detect and ignores an unknown saved value', async () => {
  const { win, calls } = loadLens({ lens: 'nonsense' });
  await win.fetch('/api/analyse', { method: 'POST', body: JSON.stringify({ text: 'Build a site' }) });
  assert.equal(JSON.parse(calls[0].init.body).domain, 'auto');
});

test('lens.js shares the analysis on screen (for the terms guard card) and still stores it', () => {
  const { win, events, localStorage } = loadLens();
  const session = JSON.stringify({ result: { riskFlags: [{ id: 'pay_after' }], lens: { id: 'web_dev' } } });
  localStorage.setItem('briefready:v1:local-preview:session:abc', session);
  assert.equal(localStorage.getItem('briefready:v1:local-preview:session:abc'), session);
  assert.equal(win.__brResult.riskFlags[0].id, 'pay_after');
  assert.equal(events.filter((e) => e.type === 'br:result').length, 1);
  localStorage.getItem('briefready:v1:local-preview:session:abc');
  assert.equal(events.filter((e) => e.type === 'br:result').length, 1, 'reading the same analysis again does not re-announce it');
});

test('the shipped bundle already carries every council patch (patch script finds nothing left to apply)', () => {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'br-bundle-')), 'bundle.js');
  fs.copyFileSync(site('assets/index-Dt7X07D1.js'), tmp);
  const out = execFileSync(process.execPath, [path.join(root, 'tools', 'council-patches.cjs'), tmp], { encoding: 'utf8' });
  assert.match(out, /^0 council patches applied/);
  assert.equal(fs.readFileSync(tmp, 'utf8'), fs.readFileSync(site('assets/index-Dt7X07D1.js'), 'utf8'));
});

test('the injected site scripts parse', () => {
  for (const f of ['lens.js', 'engine-scroll.js', 'workspace-fixes.js', 'council-fixes.js', 'brief-link.js', 'brief/view.js', 'answer-link.js', 'answer/view.js', 'scope-summary.js']) {
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(site(f), 'utf8'), { filename: f }), f);
  }
});

/** brief-link.js in a stand-in window that has the browser APIs it uses (Node provides them all). */
function loadBriefLink(nav = {}) {
  const win = {
    location: { origin: 'https://briefready.example' },
    navigator: nav,
    document: null,
    setTimeout,
    btoa, atob, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream,
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(site('brief-link.js'), 'utf8'), win);
  return win;
}

const sampleBrief = {
  title: 'Acme Bakery website',
  overview: 'A new five-page site with online cake orders.',
  sections: [
    { title: 'Pages', rows: [{ text: 'Home' }, { text: '' }, { text: '  ' }, { text: 'Menu “seasonal” <b>cakes</b>' }], pending: [] },
    { title: 'Timeline', rows: [], pending: [{ label: 'Launch date', value: 'TO BE CONFIRMED' }] },
    { title: '', rows: [], pending: [] },
  ],
  openDecisions: ['Who writes the copy?'],
  assumptions: [],
};

test('brief-link.js: a shared link opens the same brief, with empty rows dropped', async () => {
  const win = loadBriefLink();
  const url = await win.__brBriefLink.buildUrl(sampleBrief, { readiness: { score: 42.4, label: 'Needs answers' } });
  assert.match(url, /^https:\/\/briefready\.example\/brief\/#b1\.[A-Za-z0-9_-]+$/);
  const b = JSON.parse(JSON.stringify(await win.__brBriefLink.decode(url.split('#')[1]))); // out of the vm realm
  assert.equal(b.title, 'Acme Bakery website');
  assert.deepEqual(b.sections.map((s) => s.title), ['Pages', 'Timeline'], 'a section with nothing in it is left out');
  assert.deepEqual(b.sections[0].rows, ['Home', 'Menu “seasonal” <b>cakes</b>'], 'blank rows are dropped, text is kept as written');
  assert.deepEqual(b.sections[1].pending, [['Launch date', 'TO BE CONFIRMED']]);
  assert.deepEqual(b.readiness, { score: 42, label: 'Needs answers' });
  assert.deepEqual(b.openDecisions, ['Who writes the copy?']);
});

test('brief-link.js: damaged or foreign links are refused', async () => {
  const { __brBriefLink: L } = loadBriefLink();
  await assert.rejects(L.decode(''), /Not a BriefReady/);
  await assert.rejects(L.decode('hello'), /Not a BriefReady/);
  await assert.rejects(L.decode('b1.AAAA'));
  const plain = Buffer.from(JSON.stringify({ v: 99, sections: [] })).toString('base64url');
  await assert.rejects(L.decode(`b0.${plain}`), /Unsupported/);
});

test('brief-link.js: Share copies the link, and reports false so the app can fall back when it cannot', async () => {
  const copied = [];
  const win = loadBriefLink({ clipboard: { writeText: async (t) => { copied.push(t); } } });
  assert.equal(await win.__brShareBrief(sampleBrief, {}), true);
  assert.match(copied[0], /\/brief\/#b1\./);

  const blocked = loadBriefLink({ clipboard: { writeText: async () => { throw new Error('denied'); } } });
  assert.equal(await blocked.__brShareBrief(sampleBrief, {}), false);

  const shared = [];
  const phone = loadBriefLink({ share: async (d) => { shared.push(d); } });
  assert.equal(await phone.__brShareBrief(sampleBrief, {}), true);
  assert.equal(shared[0].title, 'Acme Bakery website');
  assert.match(shared[0].url, /\/brief\/#b1\./);
});

test('the Share button in the bundle hands the brief to brief-link.js first', () => {
  const s = fs.readFileSync(site('assets/index-Dt7X07D1.js'), 'utf8');
  assert.ok(s.includes('async function me(){if(window.__brShareBrief)'), 'share patch applied');
  assert.match(fs.readFileSync(site('index.html'), 'utf8'), /<script src="\/brief-link\.js"/);
});

/** answer-link.js in a stand-in window with configurable fetch and hostname. */
function loadAnswerLink({ hostname = 'briefready-gamma.vercel.app', fetchImpl } = {}) {
  const store = new Map();
  const win = {
    location: { origin: `https://${hostname}`, hostname },
    BRIEFREADY_FIREBASE: { projectId: 'briefreadyai-10ab9', apiKey: 'test-key' },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    fetch: fetchImpl || (async () => ({ ok: false, status: 404, json: async () => ({}) })),
    URLSearchParams,
    TextEncoder,
    crypto: globalThis.crypto,
    btoa,
    setTimeout,
    setInterval,
    clearInterval,
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(site('answer-link.js'), 'utf8'), win);
  return { win, store };
}

test('answer-link.js: creates, fetches and submits via Firestore REST API', async () => {
  const docs = new Map();
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    if (init.method === 'POST' && u.pathname.endsWith(':commit')) {
      // documents:commit with one write (create with exists:false, or a masked update), plus server timestamps.
      const [wr] = JSON.parse(init.body).writes;
      const id = wr.update.name.split('/').pop();
      const now = { timestampValue: new Date().toISOString() };
      const stamps = Object.fromEntries((wr.updateTransforms || []).map((t) => [t.fieldPath, now]));
      if (wr.currentDocument?.exists === false) {
        if (docs.has(id)) return { ok: false, status: 409, json: async () => ({}) };
        docs.set(id, { fields: { ...wr.update.fields, ...stamps } });
      } else {
        if (!docs.has(id)) return { ok: false, status: 404, json: async () => ({}) };
        docs.set(id, { fields: { ...docs.get(id).fields, ...wr.update.fields, ...stamps } });
      }
      return { ok: true, status: 200, json: async () => ({}) };
    }
    const id = u.pathname.split('/').pop();
    if (init.method === 'GET') {
      if (!docs.has(id)) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => docs.get(id) };
    }
    if (init.method === 'PATCH') {
      const existing = docs.get(id);
      const patch = JSON.parse(init.body);
      docs.set(id, { fields: { ...existing.fields, ...patch.fields } });
      return { ok: true, status: 200, json: async () => docs.get(id) };
    }
    return { ok: false, status: 400, json: async () => ({}) };
  };

  const { win } = loadAnswerLink({ fetchImpl });
  const L = win.__brAnswerLink;
  const created = await L.createLink({
    projectTitle: 'Acme Bakery',
    questions: [{ id: 'Q1', text: 'How many pages do you need?', relatedIds: ['R1'], fieldTitle: 'Page count' }],
  });
  assert.equal(created.storage, 'firestore');
  assert.match(created.url, /^https:\/\/briefready-gamma\.vercel\.app\/answer\/#[A-Za-z0-9_-]{22}$/);

  const opened = JSON.parse(JSON.stringify(await L.fetchLink(created.id)));
  assert.equal(opened.status, 'open');
  assert.equal(opened.questions.length, 1);
  assert.equal(opened.questions[0].text, 'How many pages do you need?');

  await L.submitAnswers(created.id, {
    answers: [{ questionId: 'Q1', questionText: 'How many pages do you need?', fieldTitle: 'Page count', relatedIds: ['R1'], text: '5 pages total' }],
    clientName: 'Priya',
    storage: 'firestore',
  });

  const submitted = JSON.parse(JSON.stringify(await L.fetchLink(created.id)));
  assert.equal(submitted.status, 'submitted');
  assert.equal(submitted.clientName, 'Priya');
  assert.equal(submitted.answers[0].text, '5 pages total');

  const sc = JSON.parse(JSON.stringify(L.buildScopeCheck(submitted, {
    analysis: { requirements: [{ id: 'R1', title: 'Number of pages' }] },
  })));
  assert.equal(sc.response.changes.length, 1);
  assert.equal(sc.response.changes[0].type, 'resolves');
  assert.deepEqual(sc.response.changes[0].baselineIds, ['R1']);
  assert.equal(sc.response.changes[0].detail, '5 pages total');
  assert.deepEqual(sc.response.changes[0].flags, [], 'Ad() calls change.flags.map()');
  assert.deepEqual(sc.response.changes[0].evidence[0].spans, [], 'evidence cards read e.spans[0]?.start');
  assert.equal(sc.decisions['AL-1'], 'pending');
});

test('answer-link.js: falls back to localStorage on localhost when Firestore is not set up yet', async () => {
  const { win } = loadAnswerLink({ hostname: 'localhost' });
  const L = win.__brAnswerLink;
  const created = await L.createLink({
    projectTitle: 'Local Demo',
    questions: [{ id: 'Q1', text: 'Target launch date?', relatedIds: [], fieldTitle: 'Deadline' }],
  });
  assert.equal(created.storage, 'local');
  const opened = JSON.parse(JSON.stringify(await L.fetchLink(created.id)));
  assert.equal(opened.status, 'open');
  assert.equal(opened.storage, 'local');

  await L.submitAnswers(created.id, {
    answers: [{ questionId: 'Q1', questionText: 'Target launch date?', fieldTitle: 'Deadline', relatedIds: [], text: '15 January' }],
    storage: 'local',
  });
  const after = JSON.parse(JSON.stringify(await L.fetchLink(created.id)));
  assert.equal(after.status, 'submitted');
  assert.equal(after.answers[0].text, '15 January');

  const rejected = JSON.parse(JSON.stringify(L.getRejectedItems({
    session: {
      scopeChecks: [{
        response: { id: 'AL:abc', changes: [{ id: 'AL-1', title: 'Deadline', detail: 'maybe soon', baselineIds: ['R2'], evidence: [{ quote: 'maybe soon', spans: [] }] }] },
        decisions: { 'AL-1': 'rejected' },
      }],
    },
    result: { analysis: { requirements: [{ id: 'R2', title: 'Target launch date', category: 'timeline' }] } },
  })));
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].fieldTitle, 'Target launch date');
  assert.equal(rejected[0].previousAnswer, 'maybe soon');
  assert.match(rejected[0].defaultText, /maybe soon/);
  assert.match(rejected[0].defaultText, /\(1\).*\(2\).*\(3\)/, 'detailed multi-part follow-up');

  assert.equal(L.cleanBriefLabel('“quickly” needs a definition', 'timeline'), 'Target timeline');
  assert.equal(L.cleanBriefLabel('“soon” needs a clear meaning', 'timeline'), 'Target timeline');
  assert.equal(L.cleanBriefLabel('“modern” needs examples', 'design'), 'Design direction');
  assert.equal(L.cleanBriefLabel('Number of pages', 'page'), 'Number of pages');
});

test('the Stage 2 answer-link patch is present in the bundle and site/index.html loads answer-link.js', () => {
  const s = fs.readFileSync(site('assets/index-Dt7X07D1.js'), 'utf8');
  assert.ok(s.includes('window.__brCreateAnswerLink'), 'Create answer link button patched');
  assert.ok(s.includes('window.__brAnswerCtx='), 'Answer link context hook patched');
  assert.match(fs.readFileSync(site('index.html'), 'utf8'), /<script src="\/answer-link\.js"/);
});

test('scope-summary.js: infers scope tags and builds the one-page client approval summary', () => {
  const win = { document: null, addEventListener() {} };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(site('scope-summary.js'), 'utf8'), win);
  const S = win.__brScopeSummary;
  const reqMap = new Map([['R1', { id: 'R1', category: 'timeline' }]]);
  assert.equal(S.inferScopeTag({ type: 'new', title: 'Blog', detail: 'Add blog', scopeEffect: 'expands' }, reqMap), 'added');
  assert.equal(S.inferScopeTag({ type: 'removed', title: 'Chat' }, reqMap), 'removed');
  assert.equal(S.inferScopeTag({ type: 'modified', title: 'Launch', detail: 'Move launch', baselineIds: ['R1'] }, reqMap), 'moved');
  assert.equal(S.inferScopeTag({ type: 'resolves', title: 'Budget', detail: '₹40,000', scopeEffect: 'neutral' }, reqMap), 'clarified');

  const data = S.collectSummaryData({
    result: { analysis: { projectTitle: 'Acme Bakery', requirements: [{ id: 'R1', category: 'timeline' }] } },
    scopeChecks: [{
      decisions: { S1: 'accepted', S2: 'accepted' },
      response: {
        id: 'sc1',
        createdAt: '2026-12-12T10:00:00Z',
        changes: [
          { id: 'S1', type: 'new', scopeTag: 'added', title: 'Blog', detail: 'Add a blog', evidence: [{ quote: 'add a blog' }] },
          { id: 'S2', type: 'modified', scopeTag: 'moved', title: 'Launch date', detail: 'Shift to 25 Jan', evidence: [{ quote: 'move launch to 25 Jan' }] },
        ],
        contradictions: [
          { id: 'SC1', baselineId: 'R1', baselineTitle: '3 pages', baselineQuote: '3 pages', replyQuote: 'add a blog', reason: 'Exceeds 3 pages', clarificationNeeded: 'Should we expand budget?' },
        ],
      },
    }],
  });
  assert.equal(data.accepted.added.length, 1);
  assert.equal(data.accepted.moved.length, 1);
  assert.equal(data.conflicts.length, 1);
  const wa = S.formatChangeSummaryText(data, 'whatsapp');
  assert.match(wa, /Added Scope/);
  assert.match(wa, /Moved Scope/);
  assert.match(wa, /Open conflicts needing sign-off/);
  assert.match(wa, /Please reply 'Approved' to lock these changes/);
});

test('council-fixes.js: the element helper accepts null attributes (the terms card calls el(tag, null, text))', () => {
  const src = fs.readFileSync(site('council-fixes.js'), 'utf8');
  const def = /const el = \(tag, attrs = \{\}, text\) => \{[\s\S]*?\n  \};/.exec(src);
  assert.ok(def, 'el helper found');
  const made = [];
  const document = { createElement: (tag) => { const n = { tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }; made.push(n); return n; } };
  const el = vm.runInNewContext(`${def[0]}; el`, { document });
  assert.doesNotThrow(() => el('strong', null, 'No fee, only exposure'));
  assert.equal(made.at(-1).textContent, 'No fee, only exposure');
});
