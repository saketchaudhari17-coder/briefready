// Browser security tests (Playwright + installed Chrome), against a local copy of the site served with the
// vercel.json headers and the real API in the same process. Run: cd tests/browser && npm test
//
//  1. CSP: with the policy ENFORCED, the main flows run with zero violations
//  2. storage encryption: no plaintext request text in localStorage, sessionStorage or IndexedDB
//  3. migration: plaintext history from before encryption is kept, readable, and encrypted at rest
//  4. sessionStorage: the landing handoff never stays in sessionStorage
//  5. wipe everything leaves nothing behind
//  6. XSS corpus through request text, results, share links, answer links, .eml import and file names
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const NO_SERVICES = 'window.BRIEFREADY_FIREBASE = null; window.BRIEFREADY_FIRESTORE = null; window.BRIEFREADY_GMAIL = { clientId: "" };';
const SECRET_TEXT = 'Zanzibar Bakehouse needs a modern site quickly, write to owner@zanzibar.test or call +91 91234 56789';
let browser;
let srv;

before(async () => {
  delete process.env.GEMINI_API_KEY; // rules-only analysis: no external AI calls from tests
  srv = await startServer({ enforceCsp: true, overrides: { '/firebase-config.js': NO_SERVICES } });
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
});
after(async () => { await browser?.close(); await srv?.close(); });

async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const page = await ctx.newPage();
  const violations = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text().slice(0, 300)); });
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const dialogs = [];
  page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
  return { ctx, page, violations, dialogs };
}

async function analyse(page, text) {
  await page.goto(srv.url + '/');
  const box = page.getByPlaceholder(/Paste any client request here/);
  await box.fill(text);
  await page.getByRole('button', { name: 'Review request' }).click();
  const guest = page.getByRole('button', { name: 'Continue without signing in' });
  if (await guest.isVisible({ timeout: 1500 }).catch(() => false)) await guest.click();
  await page.getByText(/Readiness/).first().waitFor({ timeout: 30000 });
  await page.evaluate(() => window.__brStore.flush());
}

/** Raw stored values, read around the storage shim (property access does not go through getItem). */
const rawStorage = (page) => page.evaluate(async () => {
  const ls = Object.keys(localStorage).map((k) => [k, String(window.localStorage[k])]);
  const ss = Object.keys(sessionStorage).map((k) => [k, String(window.sessionStorage[k])]);
  const idb = [];
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((r, j) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
    for (const store of db.objectStoreNames) {
      const all = await new Promise((r) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => r(q.result); q.onerror = () => r([]); });
      for (const v of all) idb.push(v instanceof CryptoKey ? `CryptoKey(extractable=${v.extractable})` : JSON.stringify(v));
    }
    db.close();
  }
  return { ls, ss, idb };
});

test('CSP enforced: landing, 3D story, workspace, analysis, PDF upload, share and brief page run with no violations', async () => {
  const { ctx, page, violations } = await newPage();
  await page.goto(srv.url + '/');
  for (let y = 0; y < 6; y++) { await page.mouse.wheel(0, 1600); await page.waitForTimeout(250); }
  await page.waitForTimeout(3000); // the 3D desk loads on idle
  await analyse(page, 'We need a website for our cafe with an online menu, table booking and a photo gallery. Launch in March.');
  // PDF read in the browser (pdf.js worker).
  const pdf = makePdf('Please add a contact form and five pages.');
  await page.goto(srv.url + '/');
  const fileInput = page.locator('input[type=file]:not([accept*="eml"])').first();
  await fileInput.setInputFiles({ name: 'brief.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.waitForTimeout(2500);
  // Share link + brief page.
  const url = await page.evaluate(() => window.__brBriefLink.buildUrl({ title: 'T', overview: 'o', sections: [], openDecisions: [], assumptions: [] }, {}, { passcode: 'abcdefgh1' }));
  await page.goto(url);
  await page.getByLabel('Passcode').fill('abcdefgh1');
  await page.getByRole('button', { name: 'Open brief' }).click();
  await page.getByRole('heading', { name: 'T' }).waitFor();
  const inPage = await page.evaluate(() => window.__csp);
  await ctx.close();
  assert.deepEqual([...violations, ...inPage], [], 'CSP violations');
});

test('storage: no plaintext request text in localStorage, sessionStorage or IndexedDB; key is non-extractable', async () => {
  const { ctx, page } = await newPage();
  await analyse(page, SECRET_TEXT);
  const { ls, ss, idb } = await rawStorage(page);
  const all = [...ls.map(([, v]) => v), ...ss.map(([, v]) => v), ...idb].join('\n');
  for (const needle of ['Zanzibar', 'owner@zanzibar.test', '91234', 'modern site']) assert.ok(!all.includes(needle), `plaintext found: ${needle}`);
  assert.ok(ls.some(([k, v]) => /^briefready:v1:.*:session:/.test(k) && v.startsWith('brenc1:')), 'a session was saved, encrypted');
  assert.ok(idb.includes('CryptoKey(extractable=false)'));
  // The app still reads it back.
  const back = await page.evaluate(() => Object.keys(localStorage).filter((k) => /:index$/.test(k)).map((k) => localStorage.getItem(k)).join(''));
  assert.match(back, /Zanzibar/);
  await ctx.close();
});

test('sessionStorage: the landing handoff and email replies never stay in sessionStorage', async () => {
  const { ctx, page } = await newPage();
  await analyse(page, 'Simple portfolio site for a photographer with a gallery and a contact form, 5 pages.');
  const { ss } = await rawStorage(page);
  assert.ok(!ss.some(([k]) => k === 'briefready:pending' || k === 'br-email-replies'), JSON.stringify(ss.map(([k]) => k)));
  await ctx.close();
});

test('migration: plaintext history from before encryption stays readable and is encrypted at rest', async () => {
  const { ctx, page } = await newPage();
  const session = { id: 'legacy-1', requestText: 'Legacy plaintext request about a yoga studio booking app', createdAt: '2026-11-01T00:00:00Z', result: null };
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('briefready:v1:local:session:legacy-1', JSON.stringify(s));
    localStorage.setItem('briefready:v1:local:index', JSON.stringify([{ id: s.id, title: 'Yoga studio app', preview: s.requestText, createdAt: s.createdAt, updatedAt: s.createdAt }]));
  }, session);
  await page.goto(srv.url + '/');
  await page.evaluate(() => window.__brStore.ready);
  const { ls } = await rawStorage(page);
  for (const [k, v] of ls.filter(([k]) => k.startsWith('briefready:v1:'))) assert.ok(v.startsWith('brenc1:'), `${k} still plaintext`);
  const read = await page.evaluate(() => JSON.parse(localStorage.getItem('briefready:v1:local:session:legacy-1')));
  assert.equal(read.requestText, session.requestText, 'nothing lost');
  await ctx.close();
});

test('wipe everything: storage, IndexedDB (key included), caches and service workers are empty', async () => {
  const { ctx, page } = await newPage();
  await analyse(page, 'Online store for handmade candles with payments and shipping, launch before Diwali.');
  await page.getByRole('button', { name: 'Privacy and your data' }).click();
  await page.getByRole('button', { name: 'Wipe everything…' }).click();
  await page.getByRole('button', { name: 'Wipe everything', exact: true }).click();
  await page.waitForURL(srv.url + '/');
  await page.waitForTimeout(1000);
  // After the reload a fresh device key may be created; nothing else may exist.
  const left = await page.evaluate(async () => ({
    // The landing page re-creates an empty draft on load; it must hold nothing from before the wipe.
    draft: localStorage.getItem('briefready:landing-draft') || '',
    ls: Object.keys(localStorage).filter((k) => !/^br-(theme|store)$/.test(k) && k !== 'briefready:landing-draft'),
    ss: Object.keys(sessionStorage),
    caches: (await caches.keys()).length,
    sw: (await navigator.serviceWorker.getRegistrations()).length,
    history: Object.keys(localStorage).filter((k) => k.startsWith('briefready:v1:')).length,
  }));
  assert.ok(!/candles/i.test(left.draft), 'draft from before the wipe survived');
  delete left.draft;
  assert.deepEqual(left, { ls: [], ss: [], caches: 0, sw: 0, history: 0 });
  await ctx.close();
});

const XSS = [
  '<img src=x onerror="window.__xss=1">',
  '<script>window.__xss=1</script>',
  '"><svg onload="window.__xss=1">',
  '<a href="javascript:window.__xss=1" id="xsslink">click</a>',
  '<iframe srcdoc="<script>parent.__xss=1</script>"></iframe>',
  '<details open ontoggle="window.__xss=1">x</details>',
  '[link](javascript:window.__xss=1)',
  '{{constructor.constructor("window.__xss=1")()}}',
  '<math><mi xlink:href="javascript:window.__xss=1">x</mi></math>',
  '<body onload="window.__xss=1">',
];
const injected = (page) => page.evaluate(() => ({
  xss: window.__xss === 1,
  nodes: document.querySelectorAll('img[src="x"], svg[onload], iframe[srcdoc], details[ontoggle], a[href^="javascript:"], math mi[*|href]').length,
}));

test('XSS corpus: request text and results render as text, never as markup', async () => {
  const { ctx, page, dialogs } = await newPage();
  await analyse(page, `We need a website for our shop. ${XSS.join(' ')} Please launch it soon with a contact form.`);
  assert.deepEqual(await injected(page), { xss: false, nodes: 0 });
  assert.deepEqual(dialogs, []);
  await ctx.close();
});

test('XSS corpus: share links, answer links, .eml import and file names render as text', async () => {
  const { ctx, page, dialogs } = await newPage();
  await page.goto(srv.url + '/');
  // Brief share link carrying payloads in every field.
  const url = await page.evaluate((x) => window.__brBriefLink.buildUrl({ title: x[0], overview: x[1], sections: [{ title: x[2], rows: x.slice(3), pending: [[x[4], x[5]]] }], openDecisions: [x[6]], assumptions: [x[7]] }, { readiness: { score: 1, label: x[8] } }), XSS);
  await page.goto(url);
  await page.getByText('Overview').first().waitFor();
  assert.deepEqual(await injected(page), { xss: false, nodes: 0 }, 'brief page');
  // Answer link (local mode on 127.0.0.1) with payload questions and title.
  await page.goto(srv.url + '/');
  const link = await page.evaluate((x) => window.__brAnswerLink.createLink({ projectTitle: x[0], questions: x.map((t, i) => ({ id: `Q${i}`, text: t })) }), XSS);
  await page.goto(link.url.replace(/^https?:\/\/[^/]+/, srv.url));
  await page.getByRole('heading').first().waitFor();
  assert.deepEqual(await injected(page), { xss: false, nodes: 0 }, 'answer page');
  // .eml import with payloads in subject, body and file name.
  await page.goto(srv.url + '/');
  const eml = `From: "${XSS[0]}" <a@b.test>\r\nTo: me@b.test\r\nSubject: ${XSS[1]}\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>${XSS.join('<br>')}</p><p>Need a site with booking.</p>`;
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Email file/ }).click();
  await (await chooser).setFiles({ name: `${XSS[2]}.eml`, mimeType: 'message/rfc822', buffer: Buffer.from(eml) });
  await page.waitForTimeout(800);
  assert.deepEqual(await injected(page), { xss: false, nodes: 0 }, '.eml import');
  // Attachment with a hostile file name.
  await page.locator('input[type=file]:not([accept*="eml"])').first().setInputFiles({ name: '<img src=x onerror=window.__xss=1>.txt', mimeType: 'text/plain', buffer: Buffer.from('Need five pages') });
  await page.waitForTimeout(800);
  assert.deepEqual(await injected(page), { xss: false, nodes: 0 }, 'file name');
  assert.deepEqual(dialogs, []);
  await ctx.close();
});

/** A minimal one-page PDF with a line of text. */
function makePdf(text) {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 12 Tf 20 100 Td (${text.replace(/[()\\]/g, '')}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
