/* BriefReady workflow panels (companion script; the app bundle has no source in this repo).
 *
 * Adds three panels to the report view, all computed in the browser from the saved session:
 *  1. Dates to confirm   (Stage 2): festival and relative dates found by the server's date checker
 *                        (result.dateHints). Each is a question with a suggested date, never a fact.
 *  2. Request timeline   (Stage 3, before "Client's reply"): the first request and every client reply
 *                        pasted after it, oldest first, with what each one changed.
 *  3. Build prompt       (Stage 4, after the project brief): a copyable prompt for a builder or an AI
 *                        coding tool. It is rebuilt from the latest accepted state every time a reply
 *                        is accepted or rejected, so it stays in step with the requirements.
 *
 * Nothing here calls the AI or changes the saved session. The panels are read-only views.
 */
(() => {
  'use strict';

  const SESSION_KEY = /^briefready:v1:.+:session:(.+)$/;
  const STATUS_OPEN = new Set(['unclear', 'missing', 'needs_review']);

  // ---------- session on screen ----------
  function currentSessionId() {
    const ref = [...document.querySelectorAll('.readout')].map((n) => n.textContent.trim()).find((t) => /^Ref [0-9A-F]{6,}$/i.test(t));
    return ref ? ref.slice(4).toLowerCase() : null;
  }

  function loadSession() {
    const prefix = currentSessionId();
    if (!prefix) return null;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        const m = key && key.match(SESSION_KEY);
        if (m && m[1].toLowerCase().startsWith(prefix)) {
          const s = JSON.parse(localStorage.getItem(key));
          if (s && s.result) return s;
        }
      }
    } catch { /* storage blocked */ }
    return null;
  }

  // ---------- revised requirements (same rules as the app: accepted reply changes, oldest first) ----------
  function decided(scopeChecks) {
    const out = [];
    [...(scopeChecks || [])].reverse().forEach((check) => {
      for (const change of check.response?.changes || []) {
        const d = check.decisions?.[change.id];
        // A client non-answer is never applied, even if it was accepted (same rule as the app bundle).
        if ((d === 'accepted' && change.answerQuality !== 'unusable') || d === 'rejected') out.push({ check, change, decision: d, key: `${check.response.id}:${change.id}` });
      }
    });
    return out;
  }

  function revise(session) {
    const result = session.result;
    const reqs = (result.analysis?.requirements || []).map((r) => ({ ...r, evidence: [...(r.evidence || [])], fromReply: false }));
    const byId = new Map(reqs.map((r) => [r.id, r]));
    const removed = new Set();
    const rejected = [];
    for (const { check, change, decision, key } of decided(session.scopeChecks)) {
      const ev = (change.evidence || []).map((e) => ({ ...e, fromReply: true, replyAt: check.response.createdAt }));
      if (decision === 'rejected') { rejected.push(change); continue; }
      if (change.type === 'new') {
        const r = { id: `N:${key}`, title: change.title, detail: change.detail, status: 'confirmed', evidence: ev, fromReply: true, expands: change.scopeEffect === 'expands' };
        reqs.push(r); byId.set(r.id, r);
      } else if (change.type === 'removed') {
        (change.baselineIds || []).forEach((id) => removed.add(id));
      } else if (change.type === 'modified' || change.type === 'resolves') {
        for (const id of change.baselineIds || []) {
          const r = byId.get(id);
          if (!r) continue;
          r.status = 'confirmed';
          r.detail = change.detail || change.title;
          r.evidence = [...r.evidence, ...ev];
          r.clarificationNeeded = '';
          r.fromReply = true;
        }
      }
    }
    const extras = [];
    const sug = session.suggestions;
    for (const s of sug?.response?.suggestions || []) {
      const d = sug.decisions?.[s.id];
      if (d?.status === 'added') extras.push({ title: s.title, reason: s.reason, adjust: !!d.adjust });
    }
    return { requirements: reqs.filter((r) => !removed.has(r.id)), removed: reqs.filter((r) => removed.has(r.id)), rejected, extras };
  }

  // ---------- helpers ----------
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmtDate = (iso, withTime) => {
    if (!iso) return '';
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso);
    if (isNaN(d)) return iso;
    const o = { day: 'numeric', month: 'short', year: 'numeric' };
    if (withTime) Object.assign(o, { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleString(undefined, o);
  };
  const fmtDay = (iso) => {
    const d = new Date(`${iso}T00:00:00`);
    return isNaN(d) ? iso : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const quoteOf = (r) => (r.evidence || []).map((e) => e.quote).filter(Boolean);

  function copyButton(getText, label = 'Copy') {
    const b = el('button', 'brw-btn', label);
    b.type = 'button';
    b.addEventListener('click', async () => {
      const text = getText();
      try { await navigator.clipboard.writeText(text); }
      catch {
        const t = el('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch {} t.remove();
      }
      b.textContent = 'Copied'; setTimeout(() => { b.textContent = label; }, 1600);
    });
    return b;
  }

  function panel(id, kicker, title, intro) {
    const sec = el('section', 'brw-panel');
    sec.id = id;
    sec.setAttribute('aria-labelledby', `${id}-h`);
    const head = el('div', 'brw-head');
    head.appendChild(el('p', 'brw-kicker', kicker));
    const h = el('h3', 'brw-title', title); h.id = `${id}-h`;
    head.appendChild(h);
    if (intro) head.appendChild(el('p', 'brw-intro', intro));
    sec.appendChild(head);
    return sec;
  }

  // ---------- 1. Dates to confirm ----------
  // A date hint is answered once every requirement it points at was confirmed from a client reply.
  function answeredBy(h, rev) {
    const ids = h.relatedIds || [];
    if (!ids.length) return null;
    const reqs = ids.map((id) => rev.requirements.find((r) => r.id === id));
    if (!reqs.every((r) => r && r.status === 'confirmed' && r.fromReply)) return null;
    const ev = reqs.flatMap((r) => r.evidence || []).filter((e) => e.fromReply);
    return ev.length ? ev[ev.length - 1].quote : '';
  }

  function datesText(hints) {
    return hints.map((h, i) => `${i + 1}. ${h.question}`).join('\n\n');
  }

  function buildDates(session) {
    const hints = session.result.dateHints || [];
    if (!hints.length) return null;
    const rev = revise(session);
    const sec = panel('brw-dates', 'Dates to confirm', 'Festival and relative dates in this request',
      'Worked out from the request and a published holiday list. These are suggestions to check with the client, not confirmed dates.');
    const list = el('ol', 'brw-list');
    for (const h of hints) {
      const li = el('li', 'brw-date');
      const top = el('div', 'brw-row');
      top.appendChild(el('q', 'brw-quote', h.quote));
      if (h.suggestedDate) {
        const tag = el('span', 'brw-tag', `suggested ${fmtDay(h.suggestedDate)}`);
        if (h.inPast) tag.classList.add('is-warn');
        top.appendChild(tag);
      }
      li.appendChild(top);
      const answer = answeredBy(h, rev);
      if (answer != null) {
        li.classList.add('is-answered');
        li.appendChild(el('p', 'brw-answered', answer ? `Answered in a client reply: “${clip(answer, 160)}”` : 'Answered in a client reply.'));
      }
      li.appendChild(el('p', 'brw-q', h.question));
      const meta = [];
      if (h.reference?.name && h.reference?.date) meta.push(`${h.reference.name}: ${fmtDay(h.reference.date)}${h.reference.list ? ` (${h.reference.list} holiday list)` : ''}`);
      if (typeof h.workingDaysFromToday === 'number' && !h.inPast) meta.push(`about ${h.workingDaysFromToday} working days from today (Mon to Fri, listed holidays excluded)`);
      if (h.inPast) meta.push('This date has already passed.');
      if (meta.length) li.appendChild(el('p', 'brw-meta', meta.join(' · ')));
      for (const n of h.notes || []) li.appendChild(el('p', 'brw-note', n));
      li.appendChild(copyButton(() => h.question, 'Copy question'));
      list.appendChild(li);
    }
    sec.appendChild(list);
    const foot = el('div', 'brw-foot');
    const open = hints.filter((h) => answeredBy(h, rev) == null);
    if (open.length) foot.appendChild(copyButton(() => datesText(open), open.length === hints.length ? 'Copy all date questions' : 'Copy open date questions'));
    sec.appendChild(foot);
    return sec;
  }

  // ---------- 2. Request timeline ----------
  function buildTimeline(session) {
    const checks = [...(session.scopeChecks || [])].reverse(); // oldest first
    const sec = panel('brw-timeline', 'Request timeline', 'How the requirements changed',
      checks.length
        ? 'The first request, then every client reply pasted below, oldest first.'
        : 'Paste the client’s reply below. Each reply you check is added here, so you can see how the request changed over time.');
    const list = el('ol', 'brw-tl');
    const first = el('li', 'brw-tl-item');
    first.appendChild(el('p', 'brw-tl-when', `${fmtDate(session.createdAt || session.result.createdAt, true)} · First request`));
    first.appendChild(el('p', 'brw-tl-text', clip(session.analysedText || session.requestText || session.result.originalText, 220)));
    const r0 = session.result.readiness;
    const reqs = session.result.analysis?.requirements || [];
    const open = reqs.filter((r) => STATUS_OPEN.has(r.status)).length;
    first.appendChild(el('p', 'brw-tl-meta', `${reqs.length - open} confirmed, ${open} to be confirmed${r0 && typeof r0.score === 'number' ? ` · readiness ${r0.score}%` : ''}`));
    list.appendChild(first);

    checks.forEach((c, i) => {
      const li = el('li', 'brw-tl-item');
      const changes = c.response?.changes || [];
      const count = (t) => changes.filter((x) => x.type === t).length;
      const dec = (s) => changes.filter((x) => (c.decisions?.[x.id] || 'pending') === s).length;
      li.appendChild(el('p', 'brw-tl-when', `${fmtDate(c.response?.createdAt, true)} · Client reply ${i + 1}`));
      li.appendChild(el('p', 'brw-tl-text', clip(c.message || c.response?.newText, 220)));
      const bits = [];
      if (count('resolves')) bits.push(`${count('resolves')} answered`);
      if (count('new')) bits.push(`${count('new')} new`);
      if (count('modified')) bits.push(`${count('modified')} changed`);
      if (count('removed')) bits.push(`${count('removed')} removed`);
      if (!changes.length) bits.push('no requirement changes found');
      const d = [`${dec('accepted')} accepted`, `${dec('rejected')} rejected`];
      if (dec('pending')) d.push(`${dec('pending')} waiting for your decision`);
      li.appendChild(el('p', 'brw-tl-meta', `${bits.join(', ')}${changes.length ? ` · ${d.join(', ')}` : ''}`));

      // Scope tag per change (added / removed / moved / clarified) and the reply's conflicts, as small tags.
      // tagOf comes from reply-review.js, so the timeline and the change summary always agree.
      const tagOf = window.__brReplyReview?.tagOf;
      const tagCounts = { added: 0, removed: 0, moved: 0, clarified: 0 };
      for (const ch of changes) {
        const tg = tagOf ? tagOf(ch) : ch.scopeTag;
        if (tg in tagCounts) tagCounts[tg]++;
      }
      const confCount = (c.response?.contradictions || []).length;
      const tagWords = { added: 'added', removed: 'removed', moved: 'moved', clarified: 'clarified' };
      if (Object.values(tagCounts).some(Boolean) || confCount) {
        const pills = el('p', 'brw-tl-pills');
        for (const [t, n] of Object.entries(tagCounts)) if (n) pills.appendChild(el('span', `brw-tag brr-tag brr-tag-${t}`, `${n} ${tagWords[t]}`));
        if (confCount) pills.appendChild(el('span', 'brw-tag brr-tag brr-tag-removed', `${confCount} conflict${confCount > 1 ? 's' : ''} with earlier messages`));
        li.appendChild(pills);
      }

      if (c.response?.summary?.scopeExpansion) li.appendChild(el('p', 'brw-note', 'This reply adds to the agreed scope.'));
      list.appendChild(li);
    });
    sec.appendChild(list);
    return sec;
  }

  // ---------- 3. Build prompt ----------
  function promptText(session) {
    const res = session.result;
    const rev = revise(session);
    const replies = (session.scopeChecks || []).length;
    const confirmed = rev.requirements.filter((r) => r.status === 'confirmed');
    const open = rev.requirements.filter((r) => r.status !== 'confirmed');
    const L = [];
    L.push(`Project: ${res.analysis?.projectTitle || 'Untitled project'}`);
    L.push(`Brief state: ${fmtDate(new Date().toISOString())}, from the first request${replies ? ` and ${replies} client repl${replies === 1 ? 'y' : 'ies'}` : ''}.`);
    L.push('');
    L.push('How to use this brief');
    L.push('- Build only what is listed under Confirmed. Each point quotes the client’s own words.');
    L.push('- Do not decide anything listed under To be confirmed. Leave a clear placeholder and list it as an open question.');
    L.push('- Do not add pages, features, content or dates that are not written here.');
    L.push('');
    L.push(`Confirmed (${confirmed.length})`);
    if (!confirmed.length) L.push('- None yet.');
    confirmed.forEach((r, i) => {
      const detail = r.detail && r.detail !== r.title ? `: ${r.detail}` : '';
      const q = quoteOf(r).slice(0, 2).map((x) => `"${clip(x, 160)}"`).join('; ');
      L.push(`${i + 1}. ${r.title}${detail}${q ? `\n   Client said: ${q}` : ''}${r.fromReply ? '\n   Source: a later client reply' : ''}${r.expands ? '\n   Note: this adds to the original scope.' : ''}`);
    });
    L.push('');
    L.push(`To be confirmed: do not assume (${open.length})`);
    if (!open.length) L.push('- Nothing open.');
    open.forEach((r, i) => {
      const ask = r.clarificationNeeded ? ` Ask: ${r.clarificationNeeded}` : '';
      const q = quoteOf(r)[0];
      L.push(`${i + 1}. ${r.title} [${r.status === 'missing' ? 'missing' : 'unclear'}]${q ? ` ("${clip(q, 120)}")` : ''}.${ask}`);
    });
    const contradictions = res.analysis?.contradictions || [];
    if (contradictions.length) {
      L.push('');
      L.push('Statements that may conflict (from the first request; check whether a reply settled them)');
      contradictions.forEach((c, i) => L.push(`${i + 1}. "${clip(c.statementA?.quote, 120)}" and "${clip(c.statementB?.quote, 120)}". ${c.clarificationNeeded || c.reason || ''}`.trim()));
    }
    const replyConflicts = window.__brReplyReview?.conflicts(session) || [];
    const openRc = replyConflicts.filter((c) => c.decision === 'open' || c.decision === 'asked');
    const settledRc = replyConflicts.filter((c) => c.decision === 'earlier' || c.decision === 'new');
    if (openRc.length) {
      L.push('');
      L.push('Conflicts between client messages: do not assume either side');
      openRc.forEach((c, i) => L.push(`${i + 1}. Earlier: "${clip(c.earlier.quote, 120)}". Later reply: "${clip(c.now.quote, 120)}". Not agreed yet.`));
    }
    if (settledRc.length) {
      L.push('');
      L.push('Conflicts the team has settled');
      settledRc.forEach((c, i) => L.push(`${i + 1}. Go with "${clip(c.decision === 'earlier' ? c.earlier.quote : c.now.quote, 120)}" (not "${clip(c.decision === 'earlier' ? c.now.quote : c.earlier.quote, 120)}").`));
    }
    const hints = (res.dateHints || []).filter((h) => answeredBy(h, rev) == null);
    if (hints.length) {
      L.push('');
      L.push('Dates to confirm (suggestions only, not agreed dates)');
      hints.forEach((h, i) => L.push(`${i + 1}. "${h.quote}"${h.suggestedDate ? ` → suggested ${h.suggestedDate}` : ''}. ${h.question}`));
    }
    if (rev.extras.length) {
      L.push('');
      L.push('Added by the team (the client has not asked for these; confirm before building)');
      rev.extras.forEach((x, i) => L.push(`${i + 1}. ${x.title}${x.reason ? `: ${x.reason}` : ''}${x.adjust ? ' (may change timeline or budget)' : ''}`));
    }
    if (rev.removed.length || rev.rejected.length) {
      L.push('');
      L.push('Do not build');
      rev.removed.forEach((r) => L.push(`- ${r.title} (removed by the client in a later reply)`));
      rev.rejected.forEach((c) => L.push(`- ${c.title} (asked for in a reply, not accepted by the team)`));
    }
    return L.join('\n');
  }

  function buildPrompt(session) {
    const replies = (session.scopeChecks || []).length;
    const sec = panel('brw-prompt', 'Build prompt', 'Prompt for the builder or an AI coding tool',
      `Rebuilt from the latest brief every time you accept or reject a client reply${replies ? ` (now includes ${replies} repl${replies === 1 ? 'y' : 'ies'})` : ''}. Open points stay marked as to be confirmed.`);
    const text = promptText(session);
    const pre = el('pre', 'brw-pre', text);
    pre.tabIndex = 0;
    pre.setAttribute('aria-label', 'Build prompt text');
    sec.appendChild(pre);
    const foot = el('div', 'brw-foot');
    foot.appendChild(copyButton(() => promptText(loadSession() || session), 'Copy prompt'));
    sec.appendChild(foot);
    return sec;
  }

  // ---------- mount ----------
  let lastSig = '';
  function place(node, id, anchor, where) {
    const old = document.getElementById(id);
    if (!node) { old?.remove(); return; }
    if (!anchor) return;
    if (old) old.replaceWith(node);
    if (where === 'before') { if (anchor.previousElementSibling !== node) anchor.before(node); }
    else if (anchor.nextElementSibling !== node) anchor.after(node);
  }

  function render(force) {
    const session = loadSession();
    if (!session) { ['brw-dates', 'brw-timeline', 'brw-prompt'].forEach((id) => document.getElementById(id)?.remove()); lastSig = ''; return; }
    const sig = JSON.stringify([session.result.id, session.updatedAt, session.scopeChecks?.map((c) => [c.response?.id, c.decisions]), session.suggestions?.decisions]);
    const present = ['brw-timeline', 'brw-prompt'].every((id) => document.getElementById(id));
    const replyPlate = document.getElementById('plate-g');
    const briefPlate = document.getElementById('plate-f');
    const datesAnchor = document.getElementById('plate-missing') || document.getElementById('plate-unclear') || document.getElementById('plate-c');
    // Re-insert when React moved things, rebuild when the session changed.
    const misplaced = (replyPlate && document.getElementById('brw-timeline')?.nextElementSibling !== replyPlate)
      || (briefPlate && document.getElementById('brw-prompt')?.previousElementSibling !== briefPlate);
    if (!force && sig === lastSig && present && !misplaced) return;
    lastSig = sig;
    place(replyPlate ? buildTimeline(session) : null, 'brw-timeline', replyPlate, 'before');
    place(briefPlate ? buildPrompt(session) : null, 'brw-prompt', briefPlate, 'after');
    const dates = datesAnchor ? buildDates(session) : null;
    if (dates || document.getElementById('brw-dates')) place(dates, 'brw-dates', datesAnchor, 'after');
  }

  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { render(false); } catch (e) { console.warn('[workflow]', e); } }); };
  const start = () => {
    new MutationObserver((muts) => {
      if (muts.every((m) => m.target.closest?.('.brw-panel'))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('storage', schedule);
    window.addEventListener('br:result', schedule);
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (k, v) { setItem.call(this, k, v); if (this === window.localStorage && SESSION_KEY.test(k)) setTimeout(schedule, 0); };
    schedule();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // For tests and the console.
  window.__brWorkflow = { promptText, revise, loadSession };
})();
