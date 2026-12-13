#!/usr/bin/env python3
"""Build a standalone, offline HTML file with the calendar and the client-answer check.

Usage: python3 tools/build-calendar-demo.py [output.html]
Default output: dist/briefready-calendar-demo.html

The file inlines the real site files (theme tokens, calendar.css, answer-quality.js, calendar-core.js,
calendar.js), so it always matches the app. It needs no server and no internet: open it by double-clicking.
Data is kept in that browser's localStorage (unencrypted here, since the demo has no secure-store).
"""
import html
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = os.path.join(ROOT, 'site')
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'dist', 'briefready-calendar-demo.html')

def read(name):
    with open(os.path.join(SITE, name), encoding='utf-8') as f:
        return f.read()

theme = read('theme.css')
tokens = theme[theme.index(':root, html[data-theme="light"] {'):theme.index('/* The bundle')]
cal_css = read('calendar.css')
scripts = [read(n) for n in ('answer-quality.js', 'calendar-core.js', 'calendar.js')]
for s in scripts:
    assert '</script' not in s.lower(), 'a script contains </script>'

EXAMPLES = [
    ('idk', 'page'), ('pata nahi yaar', 'page'), ('माहित नाही', 'page'), ('you decide', 'page'), ('I d k', 'page'),
    ('asdf', 'page'), ('ASAP', 'timeline'), ('jaldi se jaldi', 'timeline'), ('20 Dec', 'timeline'), ('Before Diwali', 'timeline'),
    ('flexible', 'budget'), ('₹50,000', 'budget'), ('5 pages: Home, About, Menu', 'page'), ('No', 'page'), ('Ji', 'page'),
]
chips = ''.join(
    f'<button type="button" data-a="{html.escape(a, quote=True)}" data-c="{c}">{html.escape(a)}</button>' for a, c in EXAMPLES)

SEED = r"""
function seedSample() {
  var C = window.__brCalendarCore, U = C.util;
  var d = C.emptyData();
  var reel = C.addWorkstream(d, { name: 'Brand reel – Chai Co.' });
  var web = C.addWorkstream(d, { name: 'Bakery website' });
  var t = U.dayKey(new Date());
  var at = function (n, hm) { return U.addDays(t, n) + 'T' + hm; };
  C.addTask(d, { title: 'Script and shot list', workstreamId: reel.id, due: at(-2, '12:00'), status: 'completed' });
  C.addTask(d, { title: 'Shoot day', workstreamId: reel.id, start: at(1, '09:00'), due: at(1, '13:00'), status: 'ongoing' });
  C.addTask(d, { title: 'Client approval of first cut', workstreamId: reel.id, due: at(4, '18:00'), status: 'waiting' });
  C.addTask(d, { title: 'Daily story post', workstreamId: reel.id, due: at(0, '19:00'), recur: { freq: 'daily', until: U.addDays(t, 6) } });
  C.addTask(d, { title: 'Home page design', workstreamId: web.id, due: at(1, '11:00'), status: 'ongoing' });
  C.addTask(d, { title: 'Menu page', workstreamId: web.id, due: at(4, '20:00') });
  C.addTask(d, { title: 'Payment gateway keys', workstreamId: web.id, due: at(-1, '10:00'), status: 'blocked' });
  C.addTask(d, { title: 'Logo files from client', workstreamId: web.id, due: at(-1, '18:00') });
  C.addTask(d, { title: 'Weekly client call', workstreamId: web.id, start: at(2, '15:30'), due: at(2, '16:00'), recur: { freq: 'weekly' } });
  C.addTask(d, { title: 'Collect testimonials', workstreamId: web.id });
  localStorage.setItem('briefready:v1:calendar', JSON.stringify(d));
  location.reload();
}
(function () {
  var d = document;
  d.getElementById('open').addEventListener('click', function () { window.__brCalendar.open(); });
  d.getElementById('seed').addEventListener('click', seedSample);
  d.getElementById('clear').addEventListener('click', function () {
    if (confirm('Remove every workstream and task from this demo calendar?')) { localStorage.removeItem('briefready:v1:calendar'); location.reload(); }
  });
  d.getElementById('theme').addEventListener('click', function () {
    var t = d.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    d.documentElement.dataset.theme = t;
    try { localStorage.setItem('br-theme', t); } catch (e) { /* ignore */ }
  });
  var inp = d.getElementById('qa-in'), cat = d.getElementById('qa-cat'), out = d.getElementById('qa-out');
  function run() {
    if (!inp.value.trim()) { out.hidden = true; return; }
    var r = window.__brAnswerQuality.assessAnswer(inp.value, { category: cat.value });
    out.hidden = false;
    out.className = r.ok ? 'ok' : 'bad';
    out.textContent = r.ok
      ? 'Counts as an answer: the freelancer can accept it, and it can confirm the point.'
      : 'Doesn’t answer the question. ' + r.reason + ' It can’t confirm the point or change the readiness score; the freelancer can only ask again.';
  }
  inp.addEventListener('input', run);
  cat.addEventListener('change', run);
  d.querySelectorAll('.chips button').forEach(function (b) {
    b.addEventListener('click', function () { inp.value = b.dataset.a; cat.value = b.dataset.c; run(); inp.focus(); });
  });
})();
"""

page = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BriefReady: calendar and answer check</title>
<script>(function(){{var t;try{{t=localStorage.getItem("br-theme")}}catch(e){{}}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t;}})();</script>
<style>
{tokens}
body {{ margin:0; background:var(--t-bg); color:var(--t-ink); font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif; }}
header {{ border-bottom:3px solid var(--t-ink); background:var(--t-paper); }}
header .mx-auto {{ max-width:1100px; margin:0 auto; padding:12px 20px; display:flex; align-items:center; gap:12px; flex-wrap:wrap; }}
.brand {{ font:600 22px/1 Georgia,serif; margin-right:auto; }}
.hbtn {{ min-height:36px; padding:6px 12px; border-radius:999px; border:1px solid var(--t-line); background:var(--t-paper); color:var(--t-ink); font:inherit; cursor:pointer; }}
main.demo {{ max-width:1100px; margin:0 auto; padding:24px 20px 60px; display:grid; gap:24px; }}
.card {{ background:var(--t-paper); border:1px solid var(--t-line); border-radius:14px; padding:20px 22px; box-shadow:var(--t-shadow); }}
.card h1 {{ font:600 30px/1.2 Georgia,serif; margin:0 0 8px; }}
.card h2 {{ font:600 21px/1.25 Georgia,serif; margin:0 0 6px; }}
.card p {{ margin:6px 0; color:var(--t-muted); max-width:72ch; }}
.card ul {{ margin:8px 0 0 18px; padding:0; color:var(--t-muted); }}
.row {{ display:flex; gap:10px; flex-wrap:wrap; align-items:flex-end; margin-top:12px; }}
.btn {{ min-height:40px; padding:8px 16px; border-radius:10px; border:1px solid var(--t-line); background:var(--t-paper); color:var(--t-ink); font:inherit; cursor:pointer; }}
.btn.primary {{ background:var(--t-btn-bg); color:var(--t-btn-fg); border-color:transparent; font-weight:600; }}
.card label {{ display:grid; gap:4px; font-weight:600; font-size:14px; }}
.card input, .card select {{ font:inherit; padding:8px 10px; border-radius:8px; border:1px solid var(--t-line); background:var(--t-bg); color:var(--t-ink); min-height:40px; }}
.card input {{ width:min(420px,80vw); }}
#qa-out {{ margin-top:12px; padding:12px 14px; border-radius:10px; font-weight:600; }}
#qa-out.ok {{ background:var(--t-ok-bg); color:var(--t-ok); }}
#qa-out.bad {{ background:var(--t-conf-bg); color:var(--t-conf); }}
.chips {{ display:flex; gap:6px; flex-wrap:wrap; margin-top:10px; }}
.chips button {{ border:1px solid var(--t-line); background:var(--t-bg); color:var(--t-ink); border-radius:999px; padding:4px 10px; cursor:pointer; font:inherit; font-size:13px; min-height:32px; }}
:focus-visible {{ outline:2px solid var(--t-accent); outline-offset:2px; }}
{cal_css}
</style>
</head>
<body>
<header><div class="mx-auto"><span class="brand">BriefReady</span>
<button class="hbtn" type="button" id="theme">Light / dark</button></div></header>
<main class="demo">
  <section class="card">
    <h1>Calendar for parallel work</h1>
    <p>Deadlines for every client in one place. Use the <b>Calendar</b> button at the top, or the buttons below. Everything stays in this browser; nothing is sent anywhere.</p>
    <ul>
      <li>Workstreams with colours, tasks with deadlines and six statuses (Pending, Ongoing, Waiting on client, On hold, Completed, Cancelled).</li>
      <li>Month, week, day and agenda views. Drag a task to reschedule it; Undo or Ctrl+Z puts it back.</li>
      <li>Repeating tasks, reminders, a status update to send the client, and export to Google Calendar or .ics.</li>
      <li>Keyboard: in the month grid, arrow keys move between days and N adds a task. Esc closes the innermost window.</li>
    </ul>
    <div class="row">
      <button class="btn primary" type="button" id="open">Open the calendar</button>
      <button class="btn" type="button" id="seed">Load sample data (a brand reel and a bakery website)</button>
      <button class="btn" type="button" id="clear">Clear the calendar</button>
    </div>
  </section>
  <section class="card" aria-labelledby="qa-h">
    <h2 id="qa-h">Answer check (the Q&amp;A fix)</h2>
    <p>When a client answers through the answer link, a non-answer can no longer confirm a point or raise the readiness score. Type an answer, or pick an example, to see what the freelancer would get.</p>
    <div class="row">
      <label>The question is about
        <select id="qa-cat"><option value="page">Pages or features</option><option value="timeline">A date</option><option value="budget">The budget</option></select></label>
      <label>The client's answer <input id="qa-in" type="text" autocomplete="off" placeholder="e.g. idk, baad mein bataunga, 20 Dec, ₹50,000"></label>
    </div>
    <div class="chips" role="group" aria-label="Example answers">{chips}</div>
    <div id="qa-out" role="status" aria-live="polite" hidden></div>
  </section>
</main>
{''.join(f'<script>{s}</script>' + chr(10) for s in scripts)}<script>{SEED}</script>
</body>
</html>
"""

os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'w', encoding='utf-8') as f:
    f.write(page)
print(f'wrote {out} ({len(page.encode("utf-8")):,} bytes)')
