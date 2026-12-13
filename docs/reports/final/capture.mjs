// Screenshots of the live site for the final PDF. Synthetic request only; continues without signing in.
// Usage: node docs/reports/final/capture.mjs [url]
import { chromium } from '../../../tests/browser/node_modules/playwright-core/index.mjs';
const URL0 = process.argv[2] || 'https://briefready-gamma.vercel.app';
const OUT = new URL('./shots/', import.meta.url);
const REQ = `Hi, I run a small bakery in Pune (Sweet Crumbs). Need a modern website asap, 3-4 pages: home, menu, about, contact. Customers should be able to order cakes online. Budget around 40k. My nephew will send the photos. Please make it like the Theobroma site. Launch before Diwali if possible.`;
const b = await chromium.launch({ channel: 'chrome', headless: true });
const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
const p = await c.newPage();
const shot = (n, opts = {}) => p.screenshot({ path: new URL(`${n}.png`, OUT).pathname.replace(/^\/([A-Z]:)/, '$1'), ...opts });
await p.goto(URL0 + '/', { waitUntil: 'networkidle' });
await p.waitForTimeout(2500);
await shot('01-landing');
await p.getByPlaceholder(/Paste any client request here/).fill(REQ);
await p.getByRole('button', { name: /Review request/ }).click();
const g = p.getByRole('button', { name: 'Continue without signing in' });
if (await g.isVisible({ timeout: 3000 }).catch(() => false)) await g.click();
await p.getByText(/Readiness/).first().waitFor({ timeout: 90000 });
await p.waitForTimeout(1500);
console.log('mode', await p.evaluate(() => document.body.innerText.match(/Quick check only|Analysed [^\n]*/)?.[0]));
await shot('02-stage1');
await shot('02-stage1-full', { fullPage: true });
for (const [n, re] of [['03-stage2', /Clarify/], ['04-stage3', /Scope/], ['05-stage4', /Final brief/]]) {
  await p.getByRole('button', { name: re }).first().click();
  await p.waitForTimeout(1200);
  await p.evaluate(() => scrollTo(0, 0));
  await shot(n);
  await shot(`${n}-full`, { fullPage: true });
}
await b.close();
