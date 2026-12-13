// Live Council Arena server. Local only (127.0.0.1), plain Node, no dependencies. Not deployed (.vercelignore).
// Usage: node council/arena/server.mjs [port]      default 5192
//   GET  /                 the dashboard
//   GET  /events           Server-Sent Events: every line of council/state/events.jsonl, then new lines as written
//   GET  /state/<name>     squads.json, gates.json, budget.json, leaderboard.json, findings (all finding records)
//   GET  /evidence?p=...   a file under docs/evidence/ or council/state/ (read-only, text)
//   POST /control          { token, change } → updates council/control.json and logs control_applied
// The control token is random per start and printed only in this terminal.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, STATE, event } from '../lib/log.mjs';

const port = Number(process.argv[2]) || 5192;
const here = (f) => path.join(ROOT, 'council', 'arena', f);
const TOKEN = crypto.randomBytes(12).toString('hex');
const CONTROL = path.join(ROOT, 'council', 'control.json');
const EVENTS = path.join(STATE, 'events.jsonl');
if (!fs.existsSync(CONTROL)) fs.writeFileSync(CONTROL, `${JSON.stringify({ paused: false, skip_squads: [], priority_squads: [], budget_cap: null, require_approval_for: ['deploy', 'push', 'tag'] }, null, 2)}\n`);

const json = (res, v, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(v)); };
const ASSETS = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
const SAFE_ROOTS = [path.join(ROOT, 'docs', 'evidence'), STATE];

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const headers = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

  if (url.pathname === '/events') {
    res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    let sent = 0;
    const push = () => {
      let lines = [];
      try { lines = fs.readFileSync(EVENTS, 'utf8').split('\n').filter(Boolean); } catch { return; }
      for (const l of lines.slice(sent)) res.write(`data: ${l}\n\n`);
      sent = lines.length;
    };
    push();
    const t = setInterval(push, 700);
    req.on('close', () => clearInterval(t));
    return;
  }
  if (url.pathname.startsWith('/state/')) {
    const name = url.pathname.slice(7);
    if (name === 'findings') {
      const dir = path.join(STATE, 'findings');
      const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : [];
      return json(res, list);
    }
    if (name === 'control') return json(res, JSON.parse(fs.readFileSync(CONTROL, 'utf8')));
    if (!/^(squads|gates|budget|leaderboard)\.json$/.test(name)) return json(res, { error: 'unknown' }, 404);
    try { return json(res, JSON.parse(fs.readFileSync(path.join(STATE, name), 'utf8'))); } catch { return json(res, null); }
  }
  if (url.pathname === '/evidence') {
    const abs = path.resolve(ROOT, url.searchParams.get('p') ?? '');
    if (!SAFE_ROOTS.some((r) => abs.startsWith(r + path.sep)) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return json(res, { error: 'not found' }, 404);
    const ext = path.extname(abs).toLowerCase();
    const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf' }[ext] ?? 'text/plain; charset=utf-8';
    res.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'Cache-Control': 'no-store' });
    return fs.createReadStream(abs).pipe(res);
  }
  if (url.pathname === '/control' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 10_000) req.destroy(); });
    req.on('end', () => {
      let msg;
      try { msg = JSON.parse(body); } catch { return json(res, { error: 'bad json' }, 400); }
      if (!msg.token || !crypto.timingSafeEqual(Buffer.from(String(msg.token).padEnd(24).slice(0, 24)), Buffer.from(TOKEN))) return json(res, { error: 'wrong token' }, 403);
      const c = JSON.parse(fs.readFileSync(CONTROL, 'utf8'));
      const { action, squad } = msg.change ?? {};
      const valid = /^S-\d{3}$/.test(squad ?? '');
      if (action === 'pause') c.paused = true;
      else if (action === 'resume') c.paused = false;
      else if (action === 'prioritise' && valid) c.priority_squads = [...new Set([...c.priority_squads, squad])];
      else if (action === 'skip' && valid) c.skip_squads = [...new Set([...c.skip_squads, squad])];
      else if (action === 'unskip' && valid) c.skip_squads = c.skip_squads.filter((s) => s !== squad);
      else return json(res, { error: 'unknown change' }, 400);
      fs.writeFileSync(CONTROL, `${JSON.stringify(c, null, 2)}\n`);
      event({ phase: '-', actor: 'USER', type: 'control_applied', summary: `Control: ${action}${squad ? ` ${squad}` : ''}`, details: { control: c } });
      return json(res, { ok: true, control: c });
    });
    return;
  }
  const a = ASSETS[url.pathname];
  if (a) {
    res.writeHead(200, { ...headers, 'Content-Type': `${a[1]}; charset=utf-8`, 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'" });
    return fs.createReadStream(here(a[0])).pipe(res);
  }
  res.writeHead(404, headers).end();
}).listen(port, '127.0.0.1', () => {
  console.log(`Council Arena: http://127.0.0.1:${port}`);
  console.log(`Control token (for Pause / Resume / Prioritise / Skip): ${TOKEN}`);
});
