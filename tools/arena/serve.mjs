// Local live view of the Engine Arena. Binds to 127.0.0.1 only; not part of the site build.
// Usage: node tools/arena/serve.mjs [port]   then open http://127.0.0.1:5191
// /events streams docs/evidence/arena/events.jsonl with Server-Sent Events: every past event, then new lines
// as the runner appends them. Events are written only after an attack really ran.
import fs from 'node:fs';
import http from 'node:http';

const port = Number(process.argv[2]) || 5191;
const log = new URL('../../docs/evidence/arena/events.jsonl', import.meta.url);
const page = new URL('./index.html', import.meta.url);

http.createServer((req, res) => {
  if (req.url === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    let sent = 0;
    const push = () => {
      let text = '';
      try { text = fs.readFileSync(log, 'utf8'); } catch { return; }
      const lines = text.split('\n').filter(Boolean);
      for (const l of lines.slice(sent)) res.write(`data: ${l}\n\n`);
      sent = lines.length;
    };
    push();
    const timer = setInterval(push, 1000);
    req.on('close', () => clearInterval(timer));
    return;
  }
  const assets = { '/view.js': 'text/javascript', '/live.js': 'text/javascript', '/style.css': 'text/css' };
  if (assets[req.url]) {
    res.writeHead(200, { 'Content-Type': `${assets[req.url]}; charset=utf-8` });
    return fs.createReadStream(new URL(`.${req.url}`, import.meta.url)).pipe(res);
  }
  if (req.url === '/' || req.url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'" });
    return fs.createReadStream(page).pipe(res);
  }
  res.writeHead(404).end();
}).listen(port, '127.0.0.1', () => console.log(`Engine Arena live view: http://127.0.0.1:${port}`));
