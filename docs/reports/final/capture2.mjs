// Section crops of each workspace stage on the live site (synthetic request, guest).
import { chromium } from '../../../tests/browser/node_modules/playwright-core/index.mjs';
const URL0 = process.argv[2] || 'https://briefready-gamma.vercel.app';
const dir = new URL('./shots/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const REQ = `Hi, I run a small bakery in Pune (Sweet Crumbs). Need a modern website asap, 3-4 pages: home, menu, about, contact. Customers should be able to order cakes online. Budget around 40k. My nephew will send the photos. Please make it like the Theobroma site. Launch before Diwali if possible.`;
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
await p.goto(URL0 + '/', { waitUntil: 'networkidle' });
await p.getByPlaceholder(/Paste any client request here/).fill(REQ);
await p.getByRole('button', { name: /Review request/ }).click();
const g = p.getByRole('button', { name: 'Continue without signing in' });
if (await g.isVisible({ timeout: 3000 }).catch(() => false)) await g.click();
await p.getByText(/Readiness/).first().waitFor({ timeout: 90000 });
await p.waitForTimeout(1500);
await p.addStyleTag({ content: '.br-privacy-fab,[aria-label="Privacy"]{display:none!important}' }).catch(() => {});
const crop = async (name, sel, maxH = 1500) => {
  const el = p.locator(sel).first();
  await el.scrollIntoViewIfNeeded();
  const bb = await el.boundingBox();
  if (!bb) { console.log('missing', name, sel); return; }
  await p.screenshot({ path: `${dir}${name}.png`, fullPage: true, clip: { x: bb.x - 8, y: bb.y + (await p.evaluate(() => scrollY)) - 8, width: bb.width + 16, height: Math.min(bb.height + 16, maxH) } });
  console.log(name, Math.round(bb.width), Math.round(bb.height));
};
await crop('s1', 'section[aria-labelledby="stage-1-title"]', 1700);
for (const [n, re, k] of [['s2', /Clarify/, 2], ['s3', /Scope/, 3], ['s4', /Final brief/, 4]]) {
  await p.getByRole('button', { name: re }).first().click();
  await p.waitForTimeout(1200);
  await crop(n, `section[aria-labelledby="stage-${k}-title"]`, 1700);
}
await b.close();
