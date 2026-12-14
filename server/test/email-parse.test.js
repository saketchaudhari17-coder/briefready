// Tests for site/email-parse.js: turning a .eml file or a Gmail API message into the text a person
// would have pasted (quoted history, signatures and forwarding headers removed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { findPii, maskText } from '../src/ai/pii.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const E = require(path.join(root, 'site', 'email-parse.js'));

const utf8 = (s) => Buffer.from(s, 'utf8').toString('binary'); // what FileReader.readAsBinaryString gives
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const b64url = (s) => b64(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

test('plain .eml: headers decoded, Gmail quoted history split off as an earlier message', () => {
  const eml = utf8([
    'From: =?UTF-8?B?' + b64('Priya Sharma') + '?= <priya@example.in>',
    'To: studio@example.in',
    'Subject: =?UTF-8?Q?Re:_Website_for_the_bakery?=',
    'Date: Tue, 8 Dec 2026 11:20:00 +0530',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    'Thanks! 5 pages is fine. Please add a blog too.',
    '',
    'On Mon, 7 Dec 2026 at 10:15 AM, Priya Sharma <priya@example.in>',
    'wrote:',
    '> Hi, we need a website for our bakery with an order form.',
    '> Budget is 60,000 rupees.',
    '',
    '-- ',
    'Priya Sharma | Crumb & Co',
  ].join('\r\n'));
  const m = E.parseEml(eml);
  assert.equal(m.from, 'Priya Sharma <priya@example.in>');
  assert.equal(m.subject, 'Re: Website for the bakery');
  assert.equal(m.text, 'Thanks! 5 pages is fine. Please add a blog too.');
  assert.equal(m.earlier.length, 1);
  assert.equal(m.earlier[0].text, 'Hi, we need a website for our bakery with an order form.\nBudget is 60,000 rupees.');
  assert.match(m.earlier[0].from, /^Priya Sharma/);
  assert.ok(m.earlier[0].dateMs < m.dateMs, 'the quoted date is parsed and earlier');

  const t = E.thread([m]);
  assert.equal(t.length, 2);
  assert.match(t[0].text, /^Hi, we need a website/, 'the quoted original comes first: it is the request');
  assert.match(t[1].text, /^Thanks!/, 'the reply comes second');
});

test('multipart with base64 text and quoted-printable HTML, Hindi preserved, attachment ignored', () => {
  const body = 'नमस्ते, हमें दिवाली से पहले वेबसाइट चाहिए। jaldi please!';
  const eml = utf8([
    'From: client@example.in',
    'Subject: Order',
    'Date: Wed, 9 Dec 2026 09:00:00 +0530',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="mix"',
    '',
    '--mix',
    'Content-Type: multipart/alternative; boundary="alt"',
    '',
    '--alt',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    b64(body),
    '--alt',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '<p>ignored because plain text exists</p>',
    '--alt--',
    '--mix',
    'Content-Type: application/pdf; name="quote.pdf"',
    'Content-Disposition: attachment; filename="quote.pdf"',
    'Content-Transfer-Encoding: base64',
    '',
    b64('%PDF-1.4 fake'),
    '--mix--',
  ].join('\r\n'));
  const m = E.parseEml(eml);
  assert.equal(m.text, body);
  assert.equal(m.earlier.length, 0);
});

test('HTML-only mail: blockquote becomes quoted history, entities decoded', () => {
  const html = '<div>Need 200 plates, <b>half plate</b> paneer &amp; dal.<br>Sunday evening.</div>'
    + '<div class="gmail_quote">On Sat, 5 Dec 2026 at 18:00, Rahul &lt;r@x.in&gt; wrote:<br>'
    + '<blockquote class="gmail_quote"><div>Can you cater a party?</div></blockquote></div>';
  const eml = utf8(['From: a@b.in', 'Date: Sun, 6 Dec 2026 10:00:00 +0530', 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: quoted-printable', '', html.replace(/=/g, '=3D')].join('\r\n'));
  const m = E.parseEml(eml);
  assert.equal(m.text, 'Need 200 plates, half plate paneer & dal.\nSunday evening.');
  assert.equal(m.earlier.length, 1);
  assert.equal(m.earlier[0].text, 'Can you cater a party?');
});

test('Outlook reply separator and device sign-off are removed', () => {
  const c = E.clean([
    'Yes, go ahead with 3 pages.',
    'Sent from my iPhone',
    '',
    'From: Studio <studio@example.in>',
    'Sent: Monday, December 7, 2026 10:00 AM',
    'To: Client',
    'Subject: Quote',
    '',
    'Here is our quote for the website.',
  ].join('\n'));
  assert.equal(c.text, 'Yes, go ahead with 3 pages.');
  assert.equal(c.quoted.text.trim(), 'Here is our quote for the website.');
});

test('forwarded message: the forwarded content is kept, its header block dropped', () => {
  const c = E.clean([
    'FYI, this came in today.',
    '',
    '---------- Forwarded message ---------',
    'From: Client <c@x.in>',
    'Date: Mon, 7 Dec 2026',
    'Subject: New site',
    'To: me@x.in',
    '',
    'Build a modern website quickly with a login.',
  ].join('\n'));
  assert.equal(c.text, 'FYI, this came in today.\n\nBuild a modern website quickly with a login.');
  assert.equal(c.quoted, null);
});

test('a request that merely mentions "from:" or a dash line is not cut', () => {
  const text = 'Delivery from: Pune to Mumbai.\nItems -- 20 chairs.\nOn time please, my friend wrote: thanks';
  assert.equal(E.clean(text).text, text);
});

test('Gmail API message (format=full): base64url body, headers, internalDate fallback', () => {
  const msg = {
    id: 'm1', internalDate: String(Date.UTC(2026, 11, 7, 5, 0)),
    payload: {
      mimeType: 'multipart/alternative',
      headers: [{ name: 'From', value: 'Asha <asha@x.in>' }, { name: 'Subject', value: 'Kurta order' }],
      parts: [
        { mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset="UTF-8"' }], body: { data: b64url('2 kurte, 3 gaz kapda main dunga. Diwali se pehle.\n\nSent from my Android') } },
        { mimeType: 'text/html', body: { data: b64url('<p>html</p>') } },
      ],
    },
  };
  const m = E.fromGmail(msg);
  assert.equal(m.id, 'm1');
  assert.equal(m.from, 'Asha <asha@x.in>');
  assert.equal(m.text, '2 kurte, 3 gaz kapda main dunga. Diwali se pehle.');
  assert.equal(m.dateMs, Date.UTC(2026, 11, 7, 5, 0));
});

test('thread: real messages sorted by date; a quoted copy of a real message is not duplicated', () => {
  const first = { from: 'C', dateMs: 1, text: 'Need a logo and 3 posters.', earlier: [] };
  const reply = { from: 'C', dateMs: 3, text: 'Make it 4 posters.', earlier: [{ text: 'Need a logo and 3 posters.', fromQuote: true }] };
  const mine = { from: 'Me', dateMs: 2, text: 'What colours?', earlier: [] };
  const t = E.thread([reply, first, mine]);
  assert.deepEqual(t.map((m) => m.text), ['Need a logo and 3 posters.', 'What colours?', 'Make it 4 posters.']);
});

test('hard-wrapped plain text is re-joined; lists and short lines are left alone', () => {
  const wrapped = [
    'Hi, we run a small bakery in Pune. We need a website with a menu page,',
    'a gallery of our cakes and an online order form. Make it look modern.',
    'Budget is 60,000 rupees and we want it live before Diwali.',
    '',
    'We need:',
    '- a menu page',
    '- an order form',
  ].join('\n');
  assert.equal(E.clean(wrapped).text, [
    'Hi, we run a small bakery in Pune. We need a website with a menu page, a gallery of our cakes and an online order form. Make it look modern. Budget is 60,000 rupees and we want it live before Diwali.',
    '',
    'We need:',
    '- a menu page',
    '- an order form',
  ].join('\n'));
  const chat = 'Hi\nNeed 2 kurtas\nBy Friday';
  assert.equal(E.clean(chat).text, chat);
});

test('trailing business sign-off and contact signature block are removed without cutting request body', () => {
  const email = [
    'Hi team, we need a modern website quickly for our yoga studio in Pune.',
    'Budget is 1.5 lakh and we want online booking.',
    '',
    'Best regards,',
    'Rohan Kulkarni',
    'Founder, Prana Yoga Studio',
    '+91 98220 11223',
    'https://pranayoga.example.in',
  ].join('\n');
  assert.equal(
    E.clean(email).text,
    'Hi team, we need a modern website quickly for our yoga studio in Pune.\nBudget is 1.5 lakh and we want online booking.',
  );

  // Mid-body "Thanks," followed by actual requirements must NOT be stripped.
  const keepBody = [
    'Hi,',
    'Thanks,',
    'We need 5 pages including a contact form, pricing table, and FAQ page before Diwali.',
    'Budget is 80,000 rupees and we will provide all photos.',
  ].join('\n');
  assert.equal(E.clean(keepBody).text, keepBody);
});

test('paste parity: Gmail API and .eml import match pasting the text on PII masking and quote checks', async () => {
  const cleanRequest = 'Namaste, we need a modern website quickly for our bakery in Pune. Contact me at priya@crumbco.example or +91 98765 43210. Budget is 60,000 rupees.';
  const rawBody = [
    cleanRequest,
    '',
    'Warm regards,',
    'Priya Sharma',
    'Crumb & Co',
    '',
    'Sent from my iPhone',
  ].join('\n');

  const gmailMsg = {
    id: 'msg-parity-1',
    internalDate: String(Date.UTC(2026, 11, 10, 9, 30)),
    payload: {
      mimeType: 'text/plain',
      headers: [
        { name: 'From', value: 'Priya Sharma <priya@crumbco.example>' },
        { name: 'Subject', value: 'Bakery website request' },
      ],
      body: { data: b64url(rawBody) },
    },
  };
  const eml = utf8([
    'From: Priya Sharma <priya@crumbco.example>',
    'Subject: Bakery website request',
    'Date: Thu, 10 Dec 2026 15:00:00 +0530',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    rawBody.replace(/\n/g, '\r\n'),
  ].join('\r\n'));

  const fromGmail = E.thread([E.fromGmail(gmailMsg)])[0].text;
  const fromEml = E.thread([E.parseEml(eml)])[0].text;
  assert.equal(fromGmail, cleanRequest);
  assert.equal(fromEml, cleanRequest);

  const mask = (t) => { const pii = findPii(t); return { masked: maskText(t, pii), count: pii.length }; };
  const pastedMask = mask(cleanRequest);
  const gmailMask = mask(fromGmail);
  const emlMask = mask(fromEml);
  assert.equal(gmailMask.masked, pastedMask.masked);
  assert.equal(emlMask.masked, pastedMask.masked);
  assert.equal(gmailMask.count, pastedMask.count);
  assert.ok(gmailMask.count >= 2, 'email and phone are both masked');
  assert.doesNotMatch(gmailMask.masked, /priya@crumbco\.example|98765/);

  const run = (text) => analyzeRequest(text, { provider: createRulesProvider(text, { domain: 'auto' }), mode: 'rules', domain: 'auto' });
  const pastedRes = await run(cleanRequest);
  const gmailRes = await run(fromGmail);
  const emlRes = await run(fromEml);

  const shape = (res) => ({
    readiness: res.readiness.score,
    reqs: res.analysis.requirements.map((r) => ({ status: r.status, title: r.title, quotes: r.evidence.map((e) => [e.quote, e.spans]) })),
    questions: res.questions.map((q) => q.text),
  });
  assert.deepEqual(shape(gmailRes), shape(pastedRes));
  assert.deepEqual(shape(emlRes), shape(pastedRes));
  for (const e of gmailRes.analysis.requirements.flatMap((r) => r.evidence)) {
    for (const s of e.spans ?? []) assert.equal(fromGmail.slice(s.start, s.end), e.quote);
  }
});

test('email-import.js: two-click Gmail import, read-only scope, token kept in memory and revoked', async () => {
  const src = fs.readFileSync(path.join(root, 'site', 'email-import.js'), 'utf8');
  assert.doesNotMatch(src, /localStorage\.setItem/, 'never writes to localStorage');
  assert.doesNotMatch(src, /document\.cookie/, 'never writes cookies');
  assert.match(src, /https:\/\/www\.googleapis\.com\/auth\/gmail\.readonly/, 'requests read-only Gmail scope only');
  assert.match(src, /addEventListener\(['"]pagehide['"]/, 'revokes token on pagehide');

  // Minimal DOM + GIS harness to verify 2-click Gmail flow: Click 1 (Gmail) -> threads shown; Click 2 (Import) -> #request filled & token revoked.
  class FakeEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.nodeType = 1;
      this.attrs = {};
      this.children = [];
      this.listeners = new Map();
      this.className = '';
      this._text = '';
      this.value = '';
      this.open = false;
      this.disabled = false;
      this.dataset = {};
      this.parentElement = null;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
    dispatchEvent(ev) {
      ev.target = ev.target || this;
      ev.currentTarget = this;
      for (const fn of this.listeners.get(ev.type) || []) fn(ev);
    }
    click() { this.dispatchEvent({ type: 'click', preventDefault() {} }); }
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === 'string') { this._text += n; continue; }
        n.parentElement = this;
        this.children.push(n);
      }
    }
    replaceChildren(...nodes) { this.children = []; this._text = ''; this.append(...nodes); }
    after(n) { n.parentElement = this.parentElement; this.parentElement?.children.push(n); }
    before(n) { n.parentElement = this.parentElement; this.parentElement?.children.push(n); }
    remove() {}
    focus() {}
    scrollIntoView() {}
    showModal() { this.open = true; }
    close() { if (this.open) { this.open = false; this.dispatchEvent({ type: 'close' }); } }
    closest() { return this.parentElement; }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    set textContent(v) { this._text = String(v); this.children = []; }
    set innerHTML(v) { this._html = String(v); }
    findAll(pred, out = []) { if (pred(this)) out.push(this); for (const c of this.children) c.findAll(pred, out); return out; }
    querySelector(sel) {
      if (sel.startsWith('.')) return this.findAll((n) => n.className.split(/\s+/).includes(sel.slice(1)))[0] || null;
      return null;
    }
  }
  const body = new FakeEl('body');
  const head = new FakeEl('head');
  const wrap = new FakeEl('div');
  const reqEl = new FakeEl('textarea');
  reqEl.id = 'request';
  wrap.append(reqEl);
  body.append(wrap);

  const lsWrites = [];
  const ssWrites = [];
  const fetchUrls = [];
  const revoked = [];
  let requestedScope = '';

  class HTMLTextAreaElement {}
  Object.defineProperty(HTMLTextAreaElement.prototype, 'value', {
    get() { return this._v || ''; },
    set(v) { this._v = String(v); this.value = String(v); },
    configurable: true,
  });

  const win = {
    BREmail: E,
    BRIEFREADY_GMAIL: { clientId: 'test-client.apps.googleusercontent.com' },
    HTMLTextAreaElement,
    Event: class { constructor(t) { this.type = t; } },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: (fn) => fn(),
    requestIdleCallback: () => {},
    matchMedia: () => ({ matches: true }),
    innerWidth: 1200,
    setTimeout,
    localStorage: { getItem: () => null, setItem: (k, v) => lsWrites.push([k, v]), removeItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: (k, v) => ssWrites.push([k, v]), removeItem: () => {} },
    addEventListener() {},
    google: {
      accounts: {
        oauth2: {
          initTokenClient: ({ scope, callback }) => {
            requestedScope = scope;
            return { requestAccessToken: () => callback({ access_token: 'MEM_ONLY_TOK_123' }) };
          },
          hasGrantedAllScopes: () => true,
          revoke: (tok, cb) => { revoked.push(tok); cb?.(); },
        },
      },
    },
    fetch: async (url, init) => {
      fetchUrls.push({ url, auth: init?.headers?.Authorization });
      if (url.includes('/threads?')) return { ok: true, status: 200, json: async () => ({ threads: [{ id: 'th-1' }] }) };
      if (url.includes('format=metadata')) {
        return {
          ok: true, status: 200,
          json: async () => ({
            messages: [{ internalDate: String(Date.UTC(2026, 11, 10, 9, 0)), snippet: 'Need a modern site...', payload: { headers: [{ name: 'Subject', value: 'New site' }, { name: 'From', value: 'Priya <p@x.in>' }] } }],
          }),
        };
      }
      return {
        ok: true, status: 200,
        json: async () => ({
          messages: [
            { id: 'm1', internalDate: String(Date.UTC(2026, 11, 10, 9, 0)), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'Priya <p@x.in>' }], body: { data: b64url('We need a bakery website with 5 pages.\n\nBest regards,\nPriya') } } },
            { id: 'm2', internalDate: String(Date.UTC(2026, 11, 10, 10, 0)), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'Priya <p@x.in>' }], body: { data: b64url('Please add a gallery too.\n\nOn Thu, 10 Dec 2026 at 09:00, Priya wrote:\n> We need a bakery website with 5 pages.') } } },
          ],
        }),
      };
    },
    document: {
      head,
      body,
      createElement: (tag) => new FakeEl(tag),
      getElementById: (id) => (id === 'request' ? reqEl : null),
      querySelector: (sel) => body.querySelector(sel),
      querySelectorAll: () => [],
    },
  };
  win.window = win;
  vm.runInNewContext(src, win);

  // Click 1: Gmail button immediately connects and loads threads
  const gmailBtn = body.findAll((n) => n.tagName === 'BUTTON' && n.textContent === 'Gmail')[0];
  assert.ok(gmailBtn, 'Gmail button mounted');
  gmailBtn.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(requestedScope, 'https://www.googleapis.com/auth/gmail.readonly');

  // Click 2: Quick Import button on the thread imports the full thread directly
  const quickImportBtn = body.findAll((n) => n.tagName === 'BUTTON' && n.className.includes('bri-thread-import'))[0];
  assert.ok(quickImportBtn, '2-click Import button rendered on each Gmail thread');
  quickImportBtn.click();
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(reqEl.value, 'We need a bakery website with 5 pages.');
  assert.ok(revoked.includes('MEM_ONLY_TOK_123'), 'OAuth token revoked after single-use import');
  assert.equal(lsWrites.length, 0, 'token never written to localStorage');
  assert.ok(ssWrites.every(([, v]) => !String(v).includes('MEM_ONLY_TOK_123')), 'token never written to sessionStorage');
  assert.ok(fetchUrls.every((f) => f.url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/')), 'token only sent to Gmail API');
});
