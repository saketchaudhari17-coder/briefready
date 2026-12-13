import { chromium } from 'file:///C:/BriefreadyAI/tests/browser/node_modules/playwright-core/index.mjs';
import fs from 'node:fs'; import path from 'node:path';
const [outName, ...picks] = process.argv.slice(2); // picks: clip:index
const html = `<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(4,480px);gap:4px">${picks.map((pk) => { const [c, i] = pk.split(':'); const files = fs.readdirSync(`raw/${c}`).filter((f) => f.endsWith('.jpg')).sort(); const f = files[Math.min(files.length - 1, Math.round((+i / 100) * (files.length - 1)))]; return `<div style="position:relative"><img src="file:///${path.resolve('raw', c, f).replace(/\\/g, '/')}" style="width:480px;display:block"><span style="position:absolute;left:3px;top:3px;background:#000;color:#fff;font:13px monospace;padding:1px 4px">${pk}</span></div>`; }).join('')}</body>`;
fs.mkdirSync('out', { recursive: true }); fs.writeFileSync('out/rs.html', html);
const b = await chromium.launch({ channel: 'chrome', headless: true }); const p = await b.newPage({ viewport: { width: 1932, height: 600 } });
await p.goto('file:///' + path.resolve('out/rs.html').replace(/\\/g, '/')); await p.waitForLoadState('load');
await p.screenshot({ path: `out/${outName}.png`, fullPage: true }); await b.close();
