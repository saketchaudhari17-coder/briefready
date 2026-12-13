// Council Arena dashboard. Renders only what is in the event log and state files; never invents progress.
// All text goes in with textContent.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const events = [];
  let squads = [], gates = [], budget = null, findings = [], control = null;
  const STATUSES = ['filed', 'reproduced', 'challenged', 'accepted', 'fix in progress', 'fixed', 'cross-examined', 'verified closed', 'rejected', 'unreproducible', 'reverted'];
  const SQUAD_STATES = ['not started', 'investigating', 'reporting', 'done', 'stopped early', 'eliminated', 'finalist'];

  const evLink = (p) => { const b = el('button', 'ev-link', p); b.type = 'button'; b.addEventListener('click', () => openEvidence(p)); return b; };
  async function openEvidence(p) {
    $('ev-path').textContent = p;
    try {
      const r = await fetch(`/evidence?p=${encodeURIComponent(p)}`);
      $('ev-body').textContent = r.ok ? (await r.text()).slice(0, 200_000) : 'Not found.';
    } catch { $('ev-body').textContent = 'Could not load.'; }
    $('ev-body').focus();
  }
  const time = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  function eventItem(e) {
    const li = el('li');
    li.append(el('span', 't', time(e.ts)), el('span', 'a', e.actor), el('span', 'ty', e.type + (e.rubric ? ` · ${e.rubric}` : '')));
    const code = e.details?.exit_code;
    li.append(el('span', code != null && code !== 0 ? 'bad' : code === 0 ? 'good' : '', e.summary));
    for (const p of e.evidence ?? []) { li.append(' '); li.append(evLink(p)); }
    return li;
  }

  function renderFeed() {
    const a = $('f-actor').value.trim().toUpperCase(), r = $('f-rubric').value, t = $('f-type').value;
    const list = $('events');
    list.textContent = '';
    const shown = events.filter((e) => (!a || String(e.actor).toUpperCase().includes(a)) && (!r || e.rubric === r) && (!t || e.type === t));
    for (const e of shown.slice(-400).reverse()) list.append(eventItem(e));
    const types = [...new Set(events.map((e) => e.type))].sort();
    const sel = $('f-type');
    if (sel.options.length - 1 !== types.length) { const cur = sel.value; sel.length = 1; for (const ty of types) sel.append(new Option(ty, ty)); sel.value = cur; }
    const fill = (id, pred) => { const l = $(id); l.textContent = ''; for (const e of events.filter(pred).slice(-150).reverse()) l.append(eventItem(e)); if (!l.children.length) l.append(el('li', 'note', 'Nothing yet.')); };
    fill('decisions', (e) => e.type === 'decision');
    fill('debate', (e) => ['challenge_raised', 'rebuttal', 'verdict'].includes(e.type));
    fill('fixes', (e) => ['fix_started', 'fix_committed', 'test_result', 'regression', 'revert'].includes(e.type) || (e.type === 'command_run' && /test|build|lint|check/i.test(e.summary)));
  }

  function renderHeader() {
    const last = [...events].reverse();
    const ph = last.find((e) => e.type === 'phase_started');
    $('m-phase').textContent = ph ? ph.summary : 'not started';
    $('m-round').textContent = String(Math.max(0, ...events.map((e) => Number(e.round) || 0)));
    $('m-events').textContent = String(events.length);
    if (events.length) {
      const ms = Date.now() - new Date(events[0].ts).getTime();
      $('m-elapsed').textContent = `${Math.floor(ms / 3.6e6)} h ${Math.floor(ms / 6e4) % 60} min`;
    }
    const pass = gates.filter((g) => g.status === 'pass').length;
    $('m-gates').textContent = gates.length ? `${pass} of ${gates.length} green` : '-';
    $('m-budget').textContent = budget ? `${budget.model_calls} external AI calls${budget.cap_usd ? ` · cap $${budget.cap_usd}` : ''}` : '-';
  }

  function renderRubric() {
    const box = $('rubric');
    box.textContent = '';
    for (const r of ['R1', 'R2', 'R3', 'R4', 'R5']) {
      const fs = findings.filter((f) => f.rubric === r);
      const open = (sev) => fs.filter((f) => f.severity === sev && !['verified closed', 'fixed', 'rejected', 'unreproducible', 'reverted'].includes(f.status)).length;
      const fixed = fs.filter((f) => ['fixed', 'verified closed', 'cross-examined'].includes(f.status)).length;
      const d = el('div', 'rub');
      d.append(el('b', null, r), el('small', null, `Open: ${open('blocker')} blocker, ${open('major')} major, ${open('minor')} minor`), el('small', null, `Fixed: ${fixed}`));
      const est = [...events].reverse().find((e) => e.type === 'note' && e.details?.estimate && e.rubric === r);
      d.append(el('small', null, est ? `Estimate: ${est.details.estimate} (${est.details.reason})` : 'Estimate: not made yet'));
      box.append(d);
    }
  }

  function renderGates() {
    const ul = $('gates');
    ul.textContent = '';
    for (const g of gates) {
      const li = el('li');
      li.append(el('span', `st st-${g.status}`, g.status === 'pass' ? 'PASS ' : g.status === 'fail' ? 'FAIL ' : 'OPEN '), el('span', null, `${g.label}. ${g.note ?? ''} `));
      for (const p of g.evidence ?? []) li.append(evLink(p));
      ul.append(li);
    }
  }

  function renderSquads() {
    const root = $('squads');
    root.textContent = '';
    const counts = Object.fromEntries(SQUAD_STATES.map((s) => [s, squads.filter((q) => q.status === s).length]));
    $('squad-legend').textContent = SQUAD_STATES.map((s) => `${s}: ${counts[s]}`).join(' · ');
    for (const r of ['R1', 'R2', 'R3', 'R4', 'R5']) {
      const div = el('div', 'division');
      const list = squads.filter((s) => s.rubric === r);
      div.append(el('h3', null, `${r} (${list.length} squads)`));
      const grid = el('div', 'grid');
      for (const s of list) {
        const b = el('button', `tile s-${s.status.replace(/\s+/g, '-')}`);
        b.type = 'button';
        b.append(el('b', null, s.id), el('span', null, `${s.status} · ${s.score} pts · ${s.filed} filed`));
        b.title = s.lens;
        b.setAttribute('aria-label', `${s.id}, ${s.lens}, ${s.status}, ${s.score} points, ${s.filed} findings`);
        b.addEventListener('click', () => showSquad(s));
        grid.append(b);
      }
      div.append(grid);
      root.append(div);
    }
  }
  function showSquad(s) {
    const d = $('squad-detail');
    d.hidden = false;
    d.textContent = '';
    d.append(el('h3', null, `${s.id} · ${s.rubric} · ${s.lens}`), el('p', null, `Status ${s.status}, score ${s.score}, findings filed ${s.filed}, verified ${s.verified}.`));
    const ol = el('ol', 'events');
    for (const e of events.filter((x) => x.actor === s.id || x.actor === `FINALIST-${s.id}`).slice(-60).reverse()) ol.append(eventItem(e));
    if (!ol.children.length) ol.append(el('li', 'note', 'No events from this squad yet.'));
    d.append(ol);
  }

  function renderBoard() {
    const b = $('board');
    b.textContent = '';
    for (const st of STATUSES) {
      const col = el('div', 'col');
      const list = findings.filter((f) => f.status === st);
      col.append(el('h3', null, `${st} (${list.length})`));
      for (const f of list) {
        const c = el('button', `fcard sev-${f.severity}`, `${f.id} ${f.rubric} · ${f.title}`);
        c.type = 'button';
        c.addEventListener('click', () => showFinding(f));
        col.append(c);
      }
      b.append(col);
    }
  }
  function showFinding(f) {
    const d = $('finding-detail');
    d.hidden = false;
    d.textContent = '';
    d.append(el('h3', null, `${f.id} · ${f.severity} · ${f.rubric} · ${f.status}`), el('p', null, f.title));
    const rows = [['Squad', f.squad], ['Component', f.component], ['Location', f.location], ['Expected', f.expected], ['Actual', f.actual], ['Root cause', f.rootCause], ['Fix', f.fix], ['Regression test', f.regressionTest], ['Commit', f.commit]];
    const dl = el('dl');
    for (const [k, v] of rows) if (v) dl.append(el('dt', null, k), el('dd', null, String(v)));
    d.append(dl);
    if (f.steps?.length) { const ol = el('ol'); for (const s of f.steps) ol.append(el('li', null, s)); d.append(el('p', null, 'Steps to reproduce'), ol); }
    for (const p of f.evidence ?? []) { d.append(evLink(p), ' '); }
    const h = el('ol', 'events');
    for (const x of f.history ?? []) h.append(el('li', null, `${time(x.ts)} ${x.actor}: ${x.status}${x.note ? ` (${x.note})` : ''}`));
    d.append(el('p', null, 'History'), h);
  }

  function renderLeader() {
    const ol = $('leader');
    ol.textContent = '';
    const ranked = [...squads].filter((s) => s.score !== 0 || s.filed).sort((a, b) => b.score - a.score || b.verified - a.verified);
    for (const s of ranked.slice(0, 20)) ol.append(el('li', null, `${s.id} ${s.lens.slice(0, 50)}: ${s.score} pts (${s.verified}/${s.filed} verified)${s.status === 'eliminated' ? ' · eliminated' : s.status === 'finalist' ? ' · finalist' : ''}`));
    if (!ol.children.length) ol.append(el('li', 'note', 'No scores yet.'));
  }

  function renderRisks() {
    const ul = $('risks');
    ul.textContent = '';
    const open = findings.filter((f) => !['verified closed', 'fixed', 'rejected', 'unreproducible', 'reverted', 'cross-examined'].includes(f.status));
    for (const f of open) ul.append(el('li', null, `${f.id} (${f.severity}, ${f.rubric}): ${f.title}`));
    for (const e of events.filter((x) => x.type === 'note' && x.details?.limitation)) ul.append(el('li', null, `Known limitation: ${e.summary}`));
    if (!ul.children.length) ul.append(el('li', 'note', 'None recorded.'));
  }

  async function refreshState() {
    const get = async (n) => { try { const r = await fetch(`/state/${n}`); return r.ok ? r.json() : null; } catch { return null; } };
    [squads, gates, budget, findings, control] = await Promise.all([get('squads.json'), get('gates.json'), get('budget.json'), get('findings'), get('control')]);
    squads ||= []; gates ||= []; findings ||= [];
    $('c-state').textContent = control ? `Paused: ${control.paused ? 'yes' : 'no'}. Prioritised: ${control.priority_squads.join(', ') || 'none'}. Skipped: ${control.skip_squads.join(', ') || 'none'}.` : '';
    render();
  }

  // ---------------------------------------------------------------- the council floor
  const FLOOR_TYPES = ['statement', 'challenge_raised', 'rebuttal', 'verdict', 'decision', 'finding_filed', 'phase_started'];
  const ROLE_VOICE = { 'Lead Investigator': [1, 0], Reproducer: [0.9, 1], 'Domain Expert': [0.85, 2], 'Rubric Judge': [0.8, 3], 'First-Time User (simulated)': [1.25, 4], Adversary: [0.7, 5], Skeptic: [0.95, 6], 'Accessibility & Device Checker': [1.1, 7], 'Honesty Auditor': [1.05, 8], Scribe: [1.15, 9], 'Engineering Lead': [0.9, 0], Referee: [0.75, 1] };
  const initials = (e) => (e.details?.role ? e.details.role.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join('').slice(0, 2) : String(e.actor).slice(0, 2));
  let floorSeen = 0;
  let speakOn = false, cuesOn = false;
  const speakQueue = [];
  function sayLine(e, isNew) {
    const row = el('div', `say k-${e.type}${isNew ? ' new' : ''}`);
    row.dataset.id = e.id;
    row.append(el('div', 'av', initials(e)));
    const b = el('div', 'bubble');
    const who = el('span', 'who');
    who.append(el('b', null, e.actor), document.createTextNode(` · ${e.details?.role ?? ({ finding_filed: 'Scribe', phase_started: 'Engineering Lead', decision: 'Engineering Lead' }[e.type] ?? '')} · ${e.type.replace('_raised', '').replace('_', ' ')}${e.rubric ? ` · ${e.rubric}` : ''} · ${time(e.ts)}`));
    b.append(who, el('span', null, e.details?.says ?? e.summary));
    for (const p of e.evidence ?? []) { b.append(' '); b.append(evLink(p)); }
    row.append(b);
    return row;
  }
  function renderFloor() {
    const box = $('floor');
    const lines = events.filter((e) => FLOOR_TYPES.includes(e.type));
    if (floorSeen > lines.length) { floorSeen = 0; box.textContent = ''; }
    const fresh = lines.slice(floorSeen);
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    for (const e of fresh) {
      const thread = e.details?.thread;
      let host = box;
      if (thread) {
        host = box.querySelector(`.thread[data-thread="${CSS.escape(thread)}"]`);
        if (!host) { host = el('div', 'thread'); host.dataset.thread = thread; host.append(el('span', 'tt', `Debate: ${thread}`)); box.append(host); }
      }
      host.append(sayLine(e, floorSeen > 0));
      if (floorSeen > 0) { cue(e); if (speakOn) speakQueue.push(e); }
    }
    floorSeen = lines.length;
    if (nearBottom || fresh.length) box.scrollTop = box.scrollHeight;
    pumpSpeech();
  }
  let speaking = false;
  function pumpSpeech() {
    if (!speakOn || speaking || !speakQueue.length || !('speechSynthesis' in window)) return;
    const e = speakQueue.shift();
    const voices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
    const [pitch, vi] = ROLE_VOICE[e.details?.role] ?? [1, 0];
    const u = new SpeechSynthesisUtterance(`${e.actor}, ${e.details?.role ?? e.type.replace('_', ' ')}: ${e.details?.says ?? e.summary}`);
    u.pitch = pitch; u.rate = Number($('rate').value) || 1.25;
    if (voices.length) u.voice = voices[vi % voices.length];
    const row = document.querySelector(`.say[data-id="${CSS.escape(e.id)}"]`);
    row?.classList.add('speaking');
    speaking = true;
    u.onend = u.onerror = () => { row?.classList.remove('speaking'); speaking = false; pumpSpeech(); };
    speechSynthesis.speak(u);
  }
  let actx = null;
  function cue(e) {
    if (!cuesOn) return;
    const tone = { finding_filed: [520, 0.12], challenge_raised: [300, 0.18], rebuttal: [440, 0.1], verdict: [660, 0.16], decision: [590, 0.1], phase_started: [780, 0.2] }[e.type];
    const code = e.details?.exit_code;
    const t = tone ?? (e.type === 'command_run' ? (code === 0 ? [880, 0.08] : [180, 0.25]) : null);
    if (!t) return;
    actx ||= new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = t[0]; g.gain.setValueAtTime(0.06, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t[1]);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + t[1]);
  }
  $('speak').addEventListener('click', (ev) => {
    speakOn = !speakOn;
    ev.currentTarget.setAttribute('aria-pressed', String(speakOn));
    ev.currentTarget.textContent = `Read aloud: ${speakOn ? 'on' : 'off'}`;
    if (!speakOn && 'speechSynthesis' in window) { speakQueue.length = 0; speechSynthesis.cancel(); speaking = false; }
    else { const last = events.filter((e) => FLOOR_TYPES.includes(e.type)).slice(-3); speakQueue.push(...last); pumpSpeech(); }
  });
  $('cues').addEventListener('click', (ev) => {
    cuesOn = !cuesOn;
    ev.currentTarget.setAttribute('aria-pressed', String(cuesOn));
    ev.currentTarget.textContent = `Sound cues: ${cuesOn ? 'on' : 'off'}`;
  });

  let queued = false;
  function render() {
    renderFloor(); renderHeader(); renderRubric(); renderGates(); renderSquads(); renderBoard(); renderFeed(); renderLeader(); renderRisks();
  }
  function schedule() { if (queued) return; queued = true; setTimeout(() => { queued = false; refreshState(); }, 400); }

  const es = new EventSource('/events');
  let streamStarted = false;
  setTimeout(() => { streamStarted = true; }, 1500);
  es.onmessage = (m) => { try { const e = JSON.parse(m.data); events.push(e); if (streamStarted && e.type === 'command_run') cue(e); schedule(); } catch { /* skip a broken line */ } };
  for (const id of ['f-actor', 'f-rubric', 'f-type']) $(id).addEventListener('input', renderFeed);
  $('control').addEventListener('click', async (ev) => {
    const a = ev.target?.dataset?.a;
    if (!a) return;
    const r = await fetch('/control', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: $('c-token').value, change: { action: a, squad: $('c-squad').value.trim().toUpperCase() } }) });
    const j = await r.json().catch(() => ({}));
    $('c-msg').textContent = r.ok ? `Applied: ${a}` : `Not applied: ${j.error ?? r.status}`;
    schedule();
  });
  setInterval(refreshState, 5000);
  refreshState();
})();
