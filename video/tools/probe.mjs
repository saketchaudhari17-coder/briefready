import { chromium } from 'file:///C:/BriefreadyAI/tests/browser/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
await p.goto('https://briefready-gamma.vercel.app/', { waitUntil: 'networkidle' });
await p.waitForTimeout(2000);
console.log(await p.evaluate(() => ({ h: document.documentElement.scrollHeight, secs: [...document.querySelectorAll('section,[id]')].filter((e) => e.id || e.getAttribute('aria-labelledby')).slice(0, 30).map((e) => `${e.tagName}#${e.id || e.getAttribute('aria-labelledby')}@${Math.round(e.getBoundingClientRect().top + scrollY)}`), canv: document.querySelectorAll('canvas').length, lenis: !!window.lenis || !!document.querySelector('.lenis'), gsap: !!window.gsap })));
await b.close();
