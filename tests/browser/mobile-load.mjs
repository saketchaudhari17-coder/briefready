// Throttled mobile load of a URL (390×844 DPR 3, 4× CPU, 150 ms, 1.6 Mbit/s, cache off), 3 runs, medians.
// Usage: node mobile-load.mjs [url] [out.json]
import fs from 'node:fs';
import { chromium } from 'playwright-core';
const url = process.argv[2] || 'https://briefready-gamma.vercel.app/';
const runs = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (let i = 0; i < 3; i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let bytes = 0; const big = [];
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  cdp.on('Network.responseReceived', (e) => { big.push({ url: e.response.url.replace(/^https?:\/\/[^/]+/, ''), type: e.type }); });
  await p.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, lcpEl: '' };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__m.lcp = e.startTime; window.__m.lcpEl = (e.element?.tagName || '') + '.' + String(e.element?.className || '').slice(0, 40) + ' ' + (e.url || '').slice(-50); } }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  await p.goto(url, { waitUntil: 'load', timeout: 180000 });
  await p.waitForTimeout(5000);
  const m = await p.evaluate(() => ({ ...window.__m, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null }));
  runs.push({ ...m, kb: Math.round(bytes / 1024), requests: big.length });
  await ctx.close();
}
await browser.close();
const med = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[1];
const out = { url, profile: '390x844 DPR3, 4x CPU, 150 ms, 1.6 Mbit/s, cache off', runs, median: { fcp: Math.round(med('fcp')), lcp: Math.round(med('lcp')), cls: +med('cls').toFixed(3), kb: med('kb') } };
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 2));
console.log(JSON.stringify(out.median), runs.map((r) => r.lcpEl).join(' | '));
