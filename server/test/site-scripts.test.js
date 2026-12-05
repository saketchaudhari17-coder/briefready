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
  for (const f of ['lens.js', 'engine-scroll.js', 'workspace-fixes.js', 'council-fixes.js']) {
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(site(f), 'utf8'), { filename: f }), f);
  }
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
