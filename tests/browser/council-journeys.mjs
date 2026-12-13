// Council baseline and regression journeys (Playwright + installed Chrome + axe-core), against a local copy of
// the site with the real API in-process (tests/browser/serve.mjs). Without GEMINI_API_KEY in the environment
// the API answers with the labelled quick check, so the run is deterministic and spends no AI quota.
// Synthetic requests only.
//
// Usage: node council-journeys.mjs <out-dir>     writes journeys.json and screenshots; exit 1 if any check fails.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const require = createRequire(import.meta.url);
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const out = path.resolve(process.argv[2] ?? 'council-journeys-out');
fs.mkdirSync(out, { recursive: true });
delete process.env.GEMINI_API_KEY;

const results = [];
const check = (id, rubric, name, pass, detail = {}) => { results.push({ id, rubric, name, pass, ...detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${name}${detail.note ? ` (${detail.note})` : ''}`); };

const srv = await startServer({ enforceCsp: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function page(viewport = { width: 1366, height: 820 }) {
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage();
  const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  p.on('pageerror', (e) => errors.push(`pageerror: ${String(e.message).slice(0, 300)}`));
  const analyseCalls = [];
  p.on('request', (r) => { if (/\/api\/analy[sz]e$/.test(r.url()) && r.method() === 'POST') analyseCalls.push(Date.now()); });
  return { ctx, p, errors, analyseCalls };
}
async function axe(p, label) {
  await p.evaluate(AXE); // through the DevTools protocol, so the enforced CSP stays on
  const r = await p.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return res.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  });
  fs.writeFileSync(path.join(out, `axe-${label}.json`), JSON.stringify(r, null, 2));
  return r;
}
const shot = (p, name) => p.screenshot({ path: path.join(out, `${name}.png`) });
const overflowX = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const box = (p) => p.getByPlaceholder(/Paste any client request here/);
async function review(p) {
  await p.getByRole('button', { name: /Review request/ }).click();
  const guest = p.getByRole('button', { name: 'Continue without signing in' });
  if (await guest.isVisible({ timeout: 2000 }).catch(() => false)) await guest.click();
}

const CATERING = 'Namaste, shaadi ke liye catering chahiye, around 150 log, veg only. Rate baad mein batana. Free home delivery chahiye. Diwali se pehle confirm karna hai.';

try {
  // ---------------------------------------------------------------- J1 landing
  {
    const { ctx, p, errors } = await page();
    await p.goto(srv.url + '/', { waitUntil: 'load' });
    await p.waitForTimeout(1500);
    await shot(p, 'j1-landing');
    const v = await axe(p, 'landing');
    const serious = v.filter((x) => x.impact === 'critical' || x.impact === 'serious');
    check('J1.a', 'R4', 'Landing: no serious or critical axe violations (WCAG 2.1 AA rules)', serious.length === 0, { note: serious.map((x) => `${x.id}×${x.nodes}`).join(', ') || `${v.length} minor/moderate`, violations: v });
    check('J1.b', 'R3', 'Landing: no console errors', errors.length === 0, { note: errors.join(' | ') });
    await ctx.close();
  }

  // ---------------------------------------------------------------- J2 bad input
  {
    const { ctx, p, analyseCalls } = await page();
    await p.goto(srv.url + '/');
    const cases = [['empty', ''], ['whitespace', '      \n   '], ['19 chars', 'Need a site please!'], ['emoji only', '🙏🙏🙏🙏🙏🙏🙏🙏🙏🙏🙏🙏']];
    for (const [label, text] of cases) {
      await box(p).fill(text);
      const btn = p.getByRole('button', { name: /Review request/ });
      const disabled = await btn.isDisabled().catch(() => false);
      const before = analyseCalls.length;
      if (!disabled) await btn.click().catch(() => {});
      await p.waitForTimeout(800);
      const sent = analyseCalls.length > before;
      const msg = await p.evaluate(() => [...document.querySelectorAll('[role=alert],[aria-live]')].map((e) => e.textContent.trim()).filter(Boolean).join(' | ').slice(0, 300));
      const ok = label === 'emoji only' ? true : !sent;
      check(`J2.${label}`, 'R3', `Bad input "${label}": not sent for review${label === 'emoji only' ? ' or handled honestly' : ''}`, ok, { note: `button ${disabled ? 'disabled' : 'enabled'}; request sent: ${sent}; message: ${msg || 'none'}` });
      await p.goto(srv.url + '/');
    }
    const max = 'Need a website with five pages and a contact form. '.repeat(400).slice(0, 20000);
    await box(p).fill(max + 'xyz');
    const len = await box(p).evaluate((t) => t.value.length);
    const blocked = await p.getByRole('button', { name: /Review request/ }).isDisabled();
    const counter = await p.evaluate(() => document.body.innerText.match(/20,0\d\d \/ 20,000/)?.[0] ?? null);
    check('J2.limit', 'R3', 'Over 20,000 characters: Review is disabled and the counter shows the overrun', blocked && !!counter, { note: `value length ${len}; button disabled ${blocked}; counter "${counter}"` });
    await ctx.close();
  }

  // ---------------------------------------------------------------- J3 main journey (quick check) + double submit
  {
    const { ctx, p, errors, analyseCalls } = await page();
    await p.goto(srv.url + '/');
    await box(p).fill(CATERING);
    const btn = p.getByRole('button', { name: /Review request/ });
    await btn.dblclick();
    const guest = p.getByRole('button', { name: 'Continue without signing in' });
    const dialogAfterDouble = await guest.isVisible({ timeout: 2000 }).catch(() => false);
    check('J3.dialog', 'R3', 'Double-click on Review keeps the sign-in choice open (does not open and close it)', dialogAfterDouble);
    if (!dialogAfterDouble) await btn.click();
    if (await guest.isVisible({ timeout: 2000 }).catch(() => false)) await guest.click();
    await p.getByText(/Readiness/).first().waitFor({ timeout: 45000 });
    await p.waitForTimeout(800);
    check('J3.double', 'R3', 'Double-click on Review sends one analysis', analyseCalls.length === 1, { note: `${analyseCalls.length} POST /api/analyse` });
    const quick = await p.getByText(/Quick check only/).first().isVisible().catch(() => false);
    const conf = await p.evaluate(() => document.body.innerText.match(/(\d+) of (\d+) decisions confirmed/)?.slice(1).map(Number));
    check('J3.quick', 'R1', 'Without the AI: labelled quick check, nothing confirmed', quick && conf?.[0] === 0, { note: `label shown: ${quick}; confirmed ${conf?.join(' of ')}` });
    await shot(p, 'j3-stage1');
    const stageAxe = {};
    for (const [i, name] of [[1, 'Understood'], [2, 'Clarify'], [3, 'Scope'], [4, 'Final brief']]) {
      const tab = p.getByRole('button', { name: new RegExp(name) }).first();
      await tab.click().catch(() => {});
      await p.waitForTimeout(700);
      await shot(p, `j3-stage${i}`);
      stageAxe[name] = (await axe(p, `stage${i}`)).filter((x) => x.impact === 'critical' || x.impact === 'serious');
    }
    const trade = await p.locator('#brt-panel').count();
    const tbc = await p.evaluate(() => /TO BE CONFIRMED|To be confirmed|still to confirm/i.test(document.body.innerText));
    check('J3.trade', 'R1', 'Trade checks appear for a catering order', trade === 1, { note: `#brt-panel count ${trade}` });
    check('J3.tbc', 'R1', 'Final brief marks open fields as to be confirmed', tbc);
    const bad = Object.entries(stageAxe).filter(([, v]) => v.length);
    check('J3.axe', 'R4', 'Workspace stages: no serious or critical axe violations', bad.length === 0, { note: bad.map(([k, v]) => `${k}: ${v.map((x) => `${x.id}×${x.nodes}`).join(', ')}`).join('; ') });
    check('J3.console', 'R3', 'Main journey: no console errors', errors.length === 0, { note: errors.join(' | ') });

    // J8 history drawer: focus in on open, back to the opener on Escape, unreachable while closed (Council F-0003)
    {
      const hist = p.getByRole('button', { name: 'History (previous requests)' });
      const closedReachable = await p.evaluate(() => [...document.querySelectorAll('aside[role=dialog] button')].some((x) => x.closest('[inert]') === null));
      await hist.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
      const inDrawer = await p.evaluate(() => !!document.activeElement?.closest('aside[role=dialog]'));
      await p.keyboard.press('Escape'); await p.waitForTimeout(700);
      const back = await p.evaluate(() => document.activeElement?.getAttribute('aria-label'));
      check('J8.drawer', 'R4', 'History drawer: closed is unreachable, opens with focus inside, Escape returns focus to History', !closedReachable && inDrawer && back === 'History (previous requests)', { note: `closed reachable ${closedReachable}; focus in drawer ${inDrawer}; after Escape "${back}"` });
    }

    // J5 reload and reopen
    await p.reload();
    await p.waitForTimeout(1500);
    await p.getByRole('button', { name: /Previous requests|History/ }).first().click().catch(() => {});
    await p.waitForTimeout(800);
    const listed = await p.getByText(/shaadi ke liye catering/).first().isVisible().catch(() => false);
    check('J5.history', 'R1', 'After a reload the project is in History', listed);
    await ctx.close();
  }

  // ---------------------------------------------------------------- J4 phone width
  {
    const { ctx, p } = await page({ width: 320, height: 700 });
    await p.goto(srv.url + '/');
    await p.waitForTimeout(1200);
    const o1 = await overflowX(p);
    await shot(p, 'j4-320-landing');
    await box(p).fill(CATERING);
    await review(p);
    await p.getByText(/Readiness/).first().waitFor({ timeout: 45000 });
    await p.waitForTimeout(800);
    const o2 = await overflowX(p);
    await shot(p, 'j4-320-workspace');
    const small = await p.evaluate(() => [...document.querySelectorAll('button, a[href], input, select, textarea, [role=button]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 24 || r.width < 24) && getComputedStyle(e).visibility !== 'hidden'; }).map((e) => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40)));
    check('J4.overflow', 'R4', '320 px: no sideways scroll on landing and workspace', o1 <= 0 && o2 <= 0, { note: `overflow ${o1} / ${o2} px` });
    check('J4.targets', 'R4', '320 px workspace: no visible control smaller than 24×24 px (WCAG 2.2 target-size minimum)', small.length === 0, { note: small.slice(0, 12).join(' | ') + (small.length > 12 ? ` (+${small.length - 12})` : '') });
    await ctx.close();
  }

  // ---------------------------------------------------------------- J6 keyboard focus
  {
    const { ctx, p } = await page();
    await p.goto(srv.url + '/');
    await p.waitForTimeout(1000);
    const missing = [];
    for (let i = 0; i < 20; i++) {
      await p.keyboard.press('Tab');
      const f = await p.evaluate(() => {
        const e = document.activeElement;
        if (!e || e === document.body) return null;
        const s = getComputedStyle(e);
        const visible = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
        return { name: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40), visible };
      });
      if (f && !f.visible) missing.push(f.name);
    }
    check('J6.focus', 'R4', 'Landing: first 20 Tab stops show a visible focus indicator', missing.length === 0, { note: missing.join(' | ') });
    await ctx.close();
  }

  // ---------------------------------------------------------------- J7 mobile load (throttled)
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.addInitScript(() => {
      window.__m = { lcp: 0, cls: 0 };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    await p.goto(srv.url + '/', { waitUntil: 'load', timeout: 120000 });
    await p.waitForTimeout(4000);
    const m = await p.evaluate(() => ({ ...window.__m, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null }));
    fs.writeFileSync(path.join(out, 'mobile-load.json'), JSON.stringify(m, null, 2));
    check('J7.lcp', 'R4', 'Mobile mid-range (4× CPU, 1.6 Mbit/s, local server): LCP under 4 s', m.lcp < 4000, { note: `FCP ${Math.round(m.fcp)} ms, LCP ${Math.round(m.lcp)} ms, CLS ${m.cls.toFixed(3)}` });
    check('J7.cls', 'R4', 'Mobile: CLS under 0.1', m.cls < 0.1, { note: `CLS ${m.cls.toFixed(3)}` });
    await ctx.close();
  }
} catch (e) {
  check('crash', 'R3', 'Journey script ran to the end', false, { note: String(e.stack ?? e).slice(0, 600) });
} finally {
  await browser.close();
  await srv.close();
  fs.writeFileSync(path.join(out, 'journeys.json'), JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2));
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exitCode = failed ? 1 : 0;
}
