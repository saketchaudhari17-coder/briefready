// Shared rendering for the Engine Arena live view (index.html, events over SSE) and the static replay
// (docs/evidence/arena/arena-report.html, events embedded). Text only (textContent), no markup from events.
(function () {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  function summarise(events) {
    const rounds = new Map();
    const squads = new Map();
    const failures = new Map();
    const lifecycle = [];
    let points = {};
    for (const e of events) {
      if (!rounds.has(e.round)) rounds.set(e.round, { round: e.round, attacks: 0, failed: 0, newFailures: [], fixed: [], regressions: [], end: null });
      const r = rounds.get(e.round);
      if (e.type === 'attack') {
        r.attacks++;
        if (!e.ok) r.failed++;
        const s = squads.get(e.squad) ?? { squad: e.squad, attacks: 0, failed: 0 };
        s.attacks++; if (!e.ok) s.failed++;
        squads.set(e.squad, s);
      }
      if (e.type === 'failure') { r.newFailures.push(e); failures.set(e.id, { ...e, status: 'open' }); points[e.fighter] = (points[e.fighter] ?? 0) + 1; }
      if (e.type === 'fixed') { r.fixed.push(e); if (failures.has(e.id)) failures.get(e.id).status = 'fixed'; }
      if (e.type === 'invalid') { if (failures.has(e.id)) failures.get(e.id).status = 'invalid'; points[e.fighter] = (points[e.fighter] ?? 0) - 2; }
      if (e.type === 'regression') { r.regressions.push(e); if (failures.has(e.id)) failures.get(e.id).status = 'regressed'; }
      if (e.type === 'retire' || e.type === 'respawn') lifecycle.push(e);
      if (e.type === 'round_end') r.end = e;
    }
    return { rounds: [...rounds.values()], squads: [...squads.values()], failures: [...failures.values()], lifecycle, points };
  }

  function render(root, events, { live = false } = {}) {
    const s = summarise(events);
    root.textContent = '';
    const last = s.rounds.filter((r) => r.end).at(-1)?.end;
    const head = el('section', 'card');
    head.append(el('h2', null, live ? 'Live' : 'Summary'));
    head.append(el('p', null, last
      ? `${s.rounds.length} round(s). Last round ${last.round} at commit ${last.commit}: ${last.attacks} attacks, ${last.newFailures} new failure(s), ${last.open} open. Clean rounds in a row: ${last.cleanRounds}.`
      : 'Waiting for the first round.'));
    const counts = s.failures.reduce((a, f) => ({ ...a, [f.status]: (a[f.status] ?? 0) + 1 }), {});
    head.append(el('p', null, `Failures found: ${s.failures.length} (fixed ${counts.fixed ?? 0}, open ${counts.open ?? 0}, invalid ${counts.invalid ?? 0}, regressed ${counts.regressed ?? 0}). Fighter retirements: ${s.lifecycle.filter((e) => e.type === 'retire').length}.`));
    root.append(head);

    const rt = el('section', 'card');
    rt.append(el('h2', null, 'Rounds'));
    const t = el('table');
    const hr = el('tr');
    ['Round', 'Commit', 'Attacks', 'Failed attacks', 'New failures', 'Fixed', 'Regressions', 'Clean in a row'].forEach((h) => hr.append(el('th', null, h)));
    t.append(hr);
    for (const r of s.rounds) {
      const tr = el('tr');
      [r.round, r.end?.commit ?? '…', r.attacks, r.failed, r.newFailures.map((f) => f.id).join(' ') || '0', r.fixed.map((f) => f.id).join(' ') || '0', r.regressions.length, r.end?.cleanRounds ?? '…'].forEach((v) => tr.append(el('td', null, String(v))));
      t.append(tr);
    }
    rt.append(t);
    root.append(rt);

    const ft = el('section', 'card');
    ft.append(el('h2', null, 'What broke, and what happened to it'));
    if (!s.failures.length) ft.append(el('p', null, 'Nothing yet.'));
    for (const f of s.failures) {
      const d = el('div', `fail is-${f.status}`);
      d.append(el('p', 'fid', `${f.id} · ${f.status} · ${f.check} · found by ${f.fighter} in round ${f.round}`));
      d.append(el('p', null, f.message));
      d.append(el('pre', null, f.preview));
      ft.append(d);
    }
    root.append(ft);

    const sq = el('section', 'card');
    sq.append(el('h2', null, 'Squads'));
    const st = el('table');
    const sh = el('tr'); ['Squad', 'Attacks', 'Failed'].forEach((h) => sh.append(el('th', null, h))); st.append(sh);
    for (const q of s.squads) { const tr = el('tr'); [q.squad, q.attacks, q.failed].forEach((v) => tr.append(el('td', null, String(v)))); st.append(tr); }
    sq.append(st);
    const lb = Object.entries(s.points).filter(([, p]) => p !== 0).sort((a, b) => b[1] - a[1]);
    sq.append(el('p', null, `Leaderboard: ${lb.map(([f, p]) => `${f} ${p}`).join(', ') || 'no points yet'}.`));
    root.append(sq);
  }
  window.ArenaView = { render, summarise };
})();
