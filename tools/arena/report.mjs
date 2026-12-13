// Writes docs/evidence/arena/arena-report.html: a single static page that replays the Arena from its event
// log (synthetic data only). Opening it needs nothing else. Publishing it anywhere needs the owner's approval.
// Usage: node tools/arena/report.mjs
import fs from 'node:fs';

const here = (p) => new URL(p, import.meta.url);
const dir = new URL('../../docs/evidence/arena/', import.meta.url);
const events = fs.readFileSync(new URL('events.jsonl', dir), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  // Attack events carry an input preview; the replay keeps them (synthetic) but drops nothing else.
  ;
const css = fs.readFileSync(here('./style.css'), 'utf8');
const view = fs.readFileSync(here('./view.js'), 'utf8');
const safeJson = JSON.stringify(events).replace(/</g, '\\u003c');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>BriefReady Engine Arena: replay</title><style>${css}</style></head>
<body><h1>Engine Arena: replay</h1>
<p class="note">Generated ${new Date().toISOString()} from docs/evidence/arena/events.jsonl. Simulated testers (scripted, seeded generators; synthetic data only), scored by a code referee against BriefReady's real engine code, locally. Not real users, not independent AI agents, and not run against the live site. Per-round inputs, verdicts and fixes are in docs/evidence/arena/round-NN/ and regressions.json.</p>
<main id="arena"></main>
<script>${view}</script>
<script>window.ArenaView.render(document.getElementById('arena'), ${safeJson});</script>
</body></html>
`;
fs.writeFileSync(new URL('arena-report.html', dir), html);
console.log(`wrote docs/evidence/arena/arena-report.html (${events.length} events, ${Math.round(html.length / 1024)} KB)`);
