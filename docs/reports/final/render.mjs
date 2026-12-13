// Renders report.html to BriefReady-Final-Report.pdf with installed Chrome.
import { chromium } from '../../../tests/browser/node_modules/playwright-core/index.mjs';
import { fileURLToPath } from 'node:url';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await b.newPage();
await p.goto('file:///' + here('./report.html').replace(/\\/g, '/'), { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
const over = await p.evaluate(() => [...document.querySelectorAll('.page')].map((pg, i) => { const foot = pg.querySelector('.foot'); const lim = foot ? foot.getBoundingClientRect().top : pg.getBoundingClientRect().bottom; let max = 0; for (const el of pg.querySelectorAll('*')) { if (el.closest('.foot') || el === foot) continue; const r = el.getBoundingClientRect(); if (r.height && r.bottom > max) max = r.bottom; } return { page: i + 1, overflowPx: Math.round(max - lim) }; }).filter((x) => x.overflowPx > -2));
console.log('pages overlapping the footer:', JSON.stringify(over));
await p.pdf({ path: here('./BriefReady-Final-Report.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
await b.close();
