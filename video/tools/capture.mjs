// Records the live site for the pitch video. Synthetic request only; guest mode; nothing is created on the server
// except the normal analysis calls. Scroll and typing are frame-stepped (one screenshot per video frame) so motion is
// perfectly smooth; the review dialog is recorded in real time with Chrome's screencast.
// Output: raw/<clip>/NNNNN.jpg (+ raw/<clip>/times.json for real-time clips). Encode with tools/encode.mjs.
import { chromium } from 'file:///C:/BriefreadyAI/tests/browser/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';

const URL = 'https://briefready-gamma.vercel.app/';
const REQ = 'Hi, I run a small bakery in Pune (Sweet Crumbs). Need a modern website asap, 3-4 pages: home, menu, about, contact. Customers should be able to order cakes online. Budget around 40k. My nephew will send the photos. Please make it like the Theobroma site. Launch before Diwali if possible. WhatsApp me on 98765 43210.';
const only = process.argv[2];
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, reducedMotion: 'no-preference', colorScheme: 'light' });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);

function dir(name) { const d = `raw/${name}`; fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); return d; }
const settle = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
let n = 0;
async function shot(d) { await p.screenshot({ path: `${d}/${String(n++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 }); }
// Frame-stepped scroll from y0 to y1 over `sec` seconds (ease in-out), plus holds.
async function scroll(name, y0, y1, sec, { holdA = 0.6, holdB = 0.8, wait = 16 } = {}) {
  const d = dir(name); n = 0;
  const N = Math.round(sec * 30);
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  await p.evaluate((y) => window.scrollTo(0, y), y0); await p.waitForTimeout(600);
  for (let i = 0; i < holdA * 30; i++) await shot(d);
  for (let i = 0; i <= N; i++) { await p.evaluate((y) => window.scrollTo(0, y), y0 + (y1 - y0) * ease(i / N)); await settle(); if (wait) await p.waitForTimeout(wait); await shot(d); }
  for (let i = 0; i < holdB * 30; i++) await shot(d);
  console.log(name, n, 'frames');
}
// Real-time recording with the CDP screencast for `ms`, while `action` runs.
async function realtime(name, ms, action) {
  const d = dir(name); const times = []; let k = 0;
  const onFrame = async (e) => { const f = `${d}/${String(k++).padStart(5, '0')}.jpg`; fs.writeFileSync(f, Buffer.from(e.data, 'base64')); times.push(e.metadata.timestamp); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); };
  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  const t0 = Date.now(); await action(); const left = ms - (Date.now() - t0); if (left > 0) await p.waitForTimeout(left);
  await cdp.send('Page.stopScreencast'); cdp.off('Page.screencastFrame', onFrame);
  fs.writeFileSync(`${d}/times.json`, JSON.stringify(times)); console.log(name, k, 'frames realtime');
}
const top = (sel) => p.locator(sel).first().evaluate((el) => Math.round(el.getBoundingClientRect().top + scrollY));
const height = (sel) => p.locator(sel).first().evaluate((el) => Math.round(el.getBoundingClientRect().height));

await p.goto(URL, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
const H = await p.evaluate(() => document.documentElement.scrollHeight);

if (!only || only === 'landing') {
  await scroll('hero', 0, 0, 0.1, { holdA: 2.5, holdB: 0 });
  await scroll('story', 0, H - 1080, 34, { holdA: 0.3, holdB: 1, wait: 30 });
}
// Type the request, frame-stepped.
await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(500);
const box = p.getByPlaceholder(/Paste any client request here/);
{
  const d = dir('type'); n = 0;
  for (let i = 0; i < 15; i++) await shot(d);
  const steps = 150;
  for (let i = 1; i <= steps; i++) { await box.fill(REQ.slice(0, Math.round((REQ.length * i) / steps))); await shot(d); }
  for (let i = 0; i < 30; i++) await shot(d);
  console.log('type', n);
}
// Masking preview, real time.
const prev = p.getByText(/Review what is sent to the AI/).first();
if (await prev.count()) {
  await realtime('mask', 4500, async () => { await p.waitForTimeout(400); await prev.click(); });
  await p.getByRole('button', { name: 'Close' }).first().click();
  await p.waitForTimeout(500);
}
// Review: real time, through the reviewing dialog with the 3D desk.
await p.evaluate(() => window.scrollTo(0, 0));
await realtime('review', 14000, async () => {
  await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Review request/ }).click();
  const g = p.getByRole('button', { name: 'Continue without signing in' });
  if (await g.isVisible({ timeout: 3000 }).catch(() => false)) await g.click();
});
await p.getByText(/Readiness/).first().waitFor({ timeout: 90000 });
await p.waitForTimeout(1500);
await realtime('results', 2500, async () => {});
// Stage scrolls.
const stage = async (i, name, btn) => {
  if (btn) { await p.getByRole('button', { name: btn }).first().click(); await p.waitForTimeout(1200); }
  const sel = `section[aria-labelledby="stage-${i}-title"]`;
  const t = await top(sel), h = await height(sel);
  await scroll(name, Math.max(0, t - 120), Math.max(0, t + h - 1000), Math.min(16, Math.max(5, h / 380)), { wait: 10 });
};
await stage(1, 'stage1');
await stage(2, 'stage2', /Clarify/);
await stage(3, 'stage3', /Scope/);
await stage(4, 'stage4', /Final brief/);
// Dark theme and privacy panel, real time.
await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(500);
await realtime('dark', 3500, async () => { await p.waitForTimeout(500); await p.getByRole('button', { name: 'Dark theme' }).first().click(); });
await realtime('light', 2500, async () => { await p.waitForTimeout(400); await p.getByRole('button', { name: 'Light theme' }).first().click(); });
await realtime('privacy', 4500, async () => { await p.waitForTimeout(400); await p.getByRole('button', { name: /^Privacy/ }).first().click(); });
console.log('done');
await b.close();
