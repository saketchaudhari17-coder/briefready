// Council round 2 checks (Playwright + installed Chrome/Edge), local site with the real API in-process, no AI key
// (labelled quick check), synthetic requests only. Usage: node council-round2.mjs <out-dir>
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';
const AXE = fs.readFileSync(new URL('./node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

const out = path.resolve(process.argv[2] ?? 'council-round2-out');
fs.mkdirSync(out, { recursive: true });
delete process.env.GEMINI_API_KEY;
const results = [];
const check = (id, squad, rubric, name, pass, note = '') => { results.push({ id, squad, rubric, name, pass, note: String(note).slice(0, 400) }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} [${squad}] ${name}${note ? ` (${String(note).slice(0, 200)})` : ''}`); };
const REQ = 'Namaste, shaadi ke liye catering chahiye, around 150 log, veg only. Rate baad mein batana. Diwali se pehle confirm karna hai.';
const srv = await startServer({ enforceCsp: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function ctx(opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1366, height: 820 }, ...opts });
  const p = await c.newPage();
  const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  p.on('pageerror', (e) => errors.push(`pageerror ${e.message.slice(0, 200)}`));
  return { c, p, errors };
}
const box = (p) => p.getByPlaceholder(/Paste any client request here/);
async function start(p, text = REQ) {
  await p.goto(srv.url + '/');
  await box(p).fill(text);
  await p.getByRole('button', { name: /Review request/ }).click();
  const g = p.getByRole('button', { name: 'Continue without signing in' });
  if (await g.isVisible({ timeout: 2500 }).catch(() => false)) await g.click();
}
const ready = (p, ms = 45000) => p.getByText(/Readiness/).first().waitFor({ timeout: ms });
const visibleText = (p) => p.evaluate(() => document.body.innerText);
const safe = async (id, squad, rubric, name, fn) => { try { await fn(); } catch (e) { check(id, squad, rubric, name, false, `script error: ${e.message.split('\n')[0]}`); } };

// ---------------------------------------------------------------- R4 environment
await safe('R2.motion', 'S-078', 'R4', 'Reduced motion: landing loads without errors and Review still works', async () => {
  const { c, p, errors } = await ctx({ reducedMotion: 'reduce' });
  await start(p);
  await ready(p);
  const canvases = await p.locator('canvas').count();
  check('R2.motion', 'S-078', 'R4', 'Reduced motion: landing loads without errors and Review still works', errors.length === 0, `console errors ${errors.length}; canvases ${canvases}`);
  await c.close();
});
for (const [id, vp, label] of [['R2.zoom200', { width: 683, height: 410 }, '1366×820 at 200 % zoom (683 CSS px)'], ['R2.4k', { width: 3840, height: 2160 }, '4K 3840×2160']]) {
  await safe(id, 'S-074', 'R4', label, async () => {
    const { c, p } = await ctx({ viewport: vp });
    await start(p);
    await ready(p);
    const ox = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await p.screenshot({ path: path.join(out, `${id}.png`) });
    check(id, 'S-074', 'R4', `${label}: workspace has no sideways scroll`, ox <= 0, `overflow ${ox} px`);
    await c.close();
  });
}

// ---------------------------------------------------------------- R3 failures and repeats
await safe('R2.offline', 'S-055', 'R3', 'Offline at Review: honest error, no endless spinner', async () => {
  const { c, p } = await ctx();
  await p.goto(srv.url + '/');
  await box(p).fill(REQ);
  await c.setOffline(true);
  await p.getByRole('button', { name: /Review request/ }).click();
  const g = p.getByRole('button', { name: 'Continue without signing in' });
  if (await g.isVisible({ timeout: 2500 }).catch(() => false)) await g.click();
  await p.waitForTimeout(8000);
  const t = await visibleText(p);
  const msg = t.match(/[^\n]*(offline|network|connection|could not reach|internet|try again)[^\n]*/i)?.[0] ?? '';
  const stuck = /Reviewing the request/.test(t) && !msg;
  await p.screenshot({ path: path.join(out, 'R2.offline.png') });
  check('R2.offline', 'S-055', 'R3', 'Offline at Review: an honest message within 8 s, not an endless spinner', !!msg && !stuck, msg || 'no message found');
  await c.setOffline(false);
  await c.close();
});
await safe('R2.api503', 'S-052', 'R3', 'API error then retry', async () => {
  const { c, p } = await ctx();
  let fail = true;
  await p.route('**/api/analy*e', (r) => (fail ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'AI_UNAVAILABLE', message: 'Simulated outage for the council test.' } }) }) : r.continue()));
  await start(p);
  await p.waitForTimeout(4000);
  const t = await visibleText(p);
  const msg = t.match(/[^\n]*(unavailable|try again|could not|error|busy)[^\n]*/i)?.[0] ?? '';
  check('R2.api503', 'S-052', 'R3', 'Simulated 503 from the API: a clear message is shown', !!msg, msg || 'no message');
  fail = false;
  const retry = p.getByRole('button', { name: /try again|retry|review request/i }).first();
  await retry.click({ timeout: 5000 }).catch(() => {});
  const g = p.getByRole('button', { name: 'Continue without signing in' });
  if (await g.isVisible({ timeout: 2000 }).catch(() => false)) await g.click();
  const ok = await ready(p, 30000).then(() => true).catch(() => false);
  check('R2.retry', 'S-049', 'R3', 'After the outage, trying again succeeds without reloading', ok);
  await c.close();
});
await safe('R2.refresh', 'S-050', 'R3', 'Refresh during analysis', async () => {
  const { c, p, errors } = await ctx();
  await p.route('**/api/analy*e', async (r) => { await new Promise((res) => setTimeout(res, 6000)); await r.continue().catch(() => {}); });
  await start(p);
  await p.waitForTimeout(1500);
  await p.reload();
  await p.waitForTimeout(3000);
  const t = await visibleText(p);
  const usable = (await box(p).count()) > 0 || /Readiness|New request/.test(t);
  check('R2.refresh', 'S-050', 'R3', 'Refresh while the review runs: the page comes back usable, no crash', usable && !errors.some((e) => /pageerror/.test(e)), `errors ${errors.length}`);
  await c.close();
});
await safe('R2.twotabs', 'S-059', 'R3', 'Two tabs', async () => {
  const c = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const [a, b] = [await c.newPage(), await c.newPage()];
  await start(a, `${REQ} Tab A.`);
  await start(b, 'Need a 3 page website for a bakery with a contact form, budget 40,000, by 20 January. Tab B.');
  await Promise.all([ready(a), ready(b)]);
  await a.reload(); await a.waitForTimeout(1500);
  await a.getByRole('button', { name: /History/ }).first().click();
  await a.waitForTimeout(800);
  const t = await visibleText(a);
  check('R2.twotabs', 'S-059', 'R3', 'Two tabs analysing at once: both projects are in History afterwards', /Tab A/.test(t) && /Tab B/.test(t), `A ${/Tab A/.test(t)}, B ${/Tab B/.test(t)}`);
  await c.close();
});

// ---------------------------------------------------------------- R1 features
await safe('R2.empty', 'S-051', 'R1', 'Empty history', async () => {
  const { c, p } = await ctx();
  await p.goto(srv.url + '/');
  await p.getByRole('button', { name: /Open workspace/ }).click();
  const g = p.getByRole('button', { name: 'Continue without signing in' });
  if (await g.isVisible({ timeout: 2500 }).catch(() => false)) await g.click();
  await p.waitForTimeout(800);
  await p.getByRole('button', { name: /History/ }).first().click();
  await p.waitForTimeout(800);
  const t = await p.locator('aside[role=dialog]').innerText().catch(() => '');
  check('R2.empty', 'S-051', 'R1', 'History with nothing saved shows an explanation, not a blank panel', /no (saved |previous )?requests|nothing|empty|appear here/i.test(t), t.replace(/\s+/g, ' ').slice(0, 160));
  await c.close();
});
await safe('R2.share', 'S-017', 'R1', 'Share link', async () => {
  const { c, p } = await ctx({ permissions: ['clipboard-read', 'clipboard-write'] });
  // Headless Chrome on Windows reports the system share sheet, which cannot open here; take the copy path.
  await p.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined }); });
  await start(p);
  await ready(p);
  await p.getByRole('button', { name: /^Share/ }).first().click();
  await p.getByRole('dialog').last().getByRole('button', { name: 'Create link' }).click();
  await p.waitForTimeout(1500);
  let link = await p.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  if (!/\/brief\/#/.test(link)) link = (await p.evaluate(() => [...document.querySelectorAll('input,a,code')].map((e) => e.value || e.href || e.textContent).find((v) => /\/brief\/#/.test(v || '')) || document.body.innerText.match(/https?:\/\/\S+\/brief\/#\S+/)?.[0] || '')) || link;
  let ok = false; let note = `link ${link ? link.slice(0, 60) : 'not found'}`;
  if (/\/brief\/#/.test(link)) {
    const fresh = await browser.newContext();
    const q = await fresh.newPage();
    await q.goto(link.replace(/^https?:\/\/[^/]+/, srv.url));
    await q.waitForTimeout(2000);
    const t = await q.evaluate(() => document.body.innerText);
    ok = /catering|TO BE CONFIRMED|To be confirmed/i.test(t) && !(await q.getByRole('textbox').count());
    note += `; opened in a fresh browser: ${ok ? 'brief readable, no edit fields' : t.slice(0, 120)}`;
    await fresh.close();
  }
  check('R2.share', 'S-017', 'R1', 'Share link opens the brief read-only in a browser with no history', ok, note);
  await c.close();
});
await safe('R2.print', 'S-019', 'R1', 'Stage 4 Export PDF prints the brief only', async () => {
  const { c, p } = await ctx();
  await p.addInitScript(() => { window.__printed = 0; window.print = () => { window.__printed++; window.dispatchEvent(new Event('beforeprint')); }; });
  await start(p);
  await ready(p);
  await p.getByRole('button', { name: /Final brief/ }).first().click();
  await p.waitForTimeout(600);
  await p.locator('section[aria-labelledby="stage-4-title"]').getByRole('button', { name: /Export PDF/ }).first().click();
  await p.waitForTimeout(600);
  const scope = await p.evaluate(() => [window.__printed, document.documentElement.dataset.printScope]);
  await p.emulateMedia({ media: 'print' });
  const r = await p.evaluate(() => {
    const shown = (sel) => [...document.querySelectorAll(sel)].some((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden');
    return { header: [...document.querySelectorAll('header')].some((e) => !e.closest('section[aria-labelledby="stage-4-title"]') && e.getClientRects().length && getComputedStyle(e).display !== 'none'), stage1: shown('section[aria-labelledby="stage-1-title"]'), brief: shown('section[aria-labelledby="stage-4-title"]'), controls: [...document.querySelectorAll('.no-print')].filter((e) => e.getClientRects().length).length };
  });
  await p.pdf({ path: path.join(out, 'R2.print.pdf') }).catch(() => {});
  check('R2.print', 'S-019', 'R1', 'Stage 4 Export PDF prints the brief only: no header, no other stages, no controls', scope[0] === 1 && scope[1] === 'brief' && r.brief && !r.header && !r.stage1 && r.controls === 0, `print called ${scope[0]}, scope ${scope[1]}; header ${r.header}; stage 1 ${r.stage1}; brief ${r.brief}; controls ${r.controls}`);
  await c.close();
});
await safe('R2.files', 'S-010', 'R4', 'Corrupt and spoofed files', async () => {
  const { c, p, errors } = await ctx();
  await p.goto(srv.url + '/');
  const input = p.locator('input[type=file]').first();
  const junk = Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 37) % 256));
  const cases = [['broken.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', junk], ['fake.pdf', 'application/pdf', Buffer.from('this is not a pdf at all')], ['notes.txt', 'text/plain', Buffer.from('Synthetic note: need a logo and 2 posters for a bakery by Friday.')]];
  const notes = [];
  for (const [name, mimeType, buffer] of cases) {
    await input.setInputFiles({ name, mimeType, buffer });
    await p.waitForTimeout(2500);
    const t = await visibleText(p);
    notes.push(`${name}: ${(t.match(new RegExp(`[^\\n]*(${name.replace('.', '\\.')}|could not|cannot|unsupported|not a valid|failed)[^\\n]*`, 'i'))?.[0] ?? 'no message').slice(0, 90)}`);
  }
  const all = await visibleText(p);
  const txtIn = /notes\.txt[\s\S]{0,40}1 part/.test(all);
  const raw = /central directory|jszip|Invalid PDF structure/i.test(all);
  const plain = (all.match(/could not be read/g) || []).length >= 2;
  check('R2.files', 'S-010', 'R4', 'Damaged DOCX and fake PDF: a plain message (no library text); a text file is read; no page error (F-0011)', !errors.some((e) => /pageerror/.test(e)) && txtIn && !raw && plain, `text file read ${txtIn}; library text shown ${raw}; plain messages ${plain}`);
  await c.close();
});
await safe('R2.nokey', 'S-053', 'R1', 'No-key wording matches behaviour', async () => {
  const { c, p } = await ctx();
  await p.goto(srv.url + '/');
  await p.getByRole('button', { name: /Open workspace/ }).click();
  const g = p.getByRole('button', { name: 'Continue without signing in' });
  if (await g.isVisible({ timeout: 2500 }).catch(() => false)) await g.click();
  await p.waitForTimeout(1500);
  const t = await visibleText(p);
  check('R2.nokey', 'S-053', 'R1', 'Without an AI key the page says every review is a quick check, not a built-in sample (F-0010)', /quick check of your own text/.test(t) && /Quick check only/i.test(t) && !/sample analysis|sample mode/i.test(t), (t.match(/[^\n]*no AI key[^\n]*/i)?.[0] ?? 'banner not found').slice(0, 200));
  await c.close();
});
await safe('R2.dark', 'S-077', 'R4', 'Dark mode axe', async () => {
  const { c, p } = await ctx({ colorScheme: 'dark' });
  const axeRun = async () => { await p.evaluate(AXE); return p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}×${v.nodes.length}`)); };
  await p.goto(srv.url + '/');
  const theme = await p.evaluate(() => document.documentElement.dataset.theme);
  const found = { landing: await axeRun() };
  await box(p).fill(REQ);
  await p.getByRole('button', { name: /Review request/ }).click();
  const g = p.getByRole('button', { name: 'Continue without signing in' });
  if (await g.isVisible({ timeout: 2500 }).catch(() => false)) await g.click();
  await ready(p);
  for (const [k, re] of [['stage1', /Understood/], ['stage2', /Clarify/], ['stage3', /Scope/], ['stage4', /Final brief/]]) {
    await p.getByRole('button', { name: re }).first().click({ timeout: 5000 });
    await p.waitForTimeout(500);
    found[k] = await axeRun();
  }
  const bad = Object.entries(found).filter(([, v]) => v.length);
  fs.writeFileSync(path.join(out, 'axe-dark.json'), JSON.stringify(found, null, 2));
  check('R2.dark', 'S-077', 'R4', 'Dark mode: no serious or critical axe violations on the landing page and the four stages', theme === 'dark' && !bad.length, `theme ${theme}; ${bad.length ? bad.map(([k, v]) => `${k}: ${v.join(', ')}`).join('; ') : 'none'}`);
  await c.close();
});
await safe('R2.mic', 'S-012', 'R1', 'Dictation without microphone permission', async () => {
  const { c, p, errors } = await ctx({ permissions: [] });
  await p.goto(srv.url + '/');
  await p.getByRole('button', { name: /Dictate the request/i }).first().click();
  await p.waitForTimeout(2500);
  const t = await visibleText(p);
  const msg = t.match(/[^\n]*(microphone|mic|permission|not supported|speech)[^\n]*/i)?.[0] ?? '';
  check('R2.mic', 'S-012', 'R1', 'Dictation with the microphone blocked: a clear message, no page error', !!msg && !errors.some((e) => /pageerror/.test(e)), msg || 'no message');
  await c.close();
});

await browser.close();

// ---------------------------------------------------------------- Edge
try {
  const edge = await chromium.launch({ channel: 'msedge', headless: true });
  const c = await edge.newContext({ viewport: { width: 1366, height: 820 } });
  const p = await c.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await start(p);
  const ok = await ready(p).then(() => true).catch(() => false);
  check('R2.edge', 'S-063', 'R3', 'Microsoft Edge: full review in the workspace, no page errors', ok && !errors.length, `errors ${errors.length}`);
  await edge.close();
} catch (e) { check('R2.edge', 'S-063', 'R3', 'Microsoft Edge available for the check', false, e.message.split('\n')[0]); }

await srv.close();
fs.writeFileSync(path.join(out, 'round2.json'), JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2));
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exitCode = failed ? 1 : 0;
