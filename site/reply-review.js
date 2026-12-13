/* BriefReady reply review (companion script; the app bundle has no source in this repo).
 *
 * Round 3 · extra improvement, "Scope changes across replies". For the client replies checked in Stage 3 it adds:
 *  1. Conflicts with earlier messages: every reply contradiction the server verified, with the client's earlier words
 *     and the new words side by side. Nothing is resolved automatically; the user records what was agreed.
 *  2. Change summary: every accepted change, tagged added / removed / moved / clarified, with the client's words,
 *     plus the conflicts still open. It can be copied (WhatsApp or email) or printed on one page for the client
 *     to approve.
 *
 * It reads the saved session (the same data the app saves). The only thing it writes is the user's own decision
 * on each conflict, under briefready:v1:rc:<session id> (encrypted at rest by secure-store.js like all history).
 * No network calls.
 */
(() => {
  'use strict';

  const TAGS = ['added', 'removed', 'moved', 'clarified'];
  const TAG_LABEL = { added: 'Added scope', removed: 'Removed scope', moved: 'Moved scope', clarified: 'Clarified, no scope change' };
  const TAG_HELP = {
    added: 'adds work to what was agreed',
    removed: 'takes work out of what was agreed',
    moved: 'changes an agreed point without clearly adding or removing work',
    clarified: 'answers an open point, repeats something already agreed, or adds a detail that does not change the work',
  };
  const DECISIONS = { earlier: 'Earlier wording holds', new: 'New wording holds', asked: 'Asked the client' };

  // Same rule as server/src/analysis/replyConflicts.js (for replies checked before tags existed).
  function tagOf(c) {
    if (c.scopeTag) return c.scopeTag;
    if (c.type === 'new') return c.scopeEffect === 'reduces' ? 'removed' : c.scopeEffect === 'neutral' ? 'clarified' : 'added';
    if (c.type === 'removed') return 'removed';
    if (c.type === 'modified') return c.scopeEffect === 'expands' ? 'added' : c.scopeEffect === 'reduces' ? 'removed' : 'moved';
    return 'clarified';
  }

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const loadSession = () => window.__brWorkflow?.loadSession?.() || null;

  // ---------- conflict decisions (the user's own record) ----------
  const keyFor = (session) => `briefready:v1:rc:${session.id || session.result?.id}`;
  function readDecisions(session) {
    try { return JSON.parse(localStorage.getItem(keyFor(session)) || '{}') || {}; } catch { return {}; }
  }
  function writeDecision(session, id, value) {
    const all = readDecisions(session);
    if (value) all[id] = { decision: value, at: new Date().toISOString() }; else delete all[id];
    try { localStorage.setItem(keyFor(session), JSON.stringify(all)); } catch { /* storage blocked: decision kept on screen only */ }
  }

  /** Every reply contradiction, oldest reply first, with the user's decision (or "open"). */
  function conflicts(session) {
    const checks = [...(session.scopeChecks || [])].reverse();
    const dec = readDecisions(session);
    const out = [];
    checks.forEach((c, i) => {
      for (const rc of c.response?.contradictions || []) {
        const id = `${c.response.id}:${rc.id}`;
        out.push({ ...rc, key: id, reply: i + 1, decision: dec[id]?.decision || 'open' });
      }
    });
    return out;
  }

  const sourceLabel = (rc) => (rc.earlier?.source === 'brief_summary'
    ? 'BriefReady’s summary of the brief'
    : rc.earlier?.messageIndex > 0 ? `Client reply ${rc.earlier.messageIndex}` : 'The first request');

  /** Accepted changes across every reply, grouped by tag, oldest first. */
  function acceptedByTag(session) {
    const groups = Object.fromEntries(TAGS.map((t) => [t, []]));
    let pending = 0;
    [...(session.scopeChecks || [])].reverse().forEach((c, i) => {
      for (const ch of c.response?.changes || []) {
        const d = c.decisions?.[ch.id] || 'pending';
        if (d === 'pending') { pending++; continue; }
        if (d !== 'accepted' || ch.answerQuality === 'unusable') continue; // a client's non-answer is never applied
        groups[tagOf(ch)].push({ ...ch, reply: i + 1 });
      }
    });
    return { groups, pending };
  }

  // ---------- text for the client ----------
  function summaryText(session, format = 'email') {
    const title = (session.result?.analysis?.projectTitle || '').trim();
    const { groups } = acceptedByTag(session);
    const open = conflicts(session).filter((c) => c.decision === 'open' || c.decision === 'asked');
    const wa = format === 'whatsapp';
    const b = (s) => (wa ? `*${s}*` : s);
    const L = [];
    L.push(wa ? `Hi! Here is a summary of the changes we agreed${title ? ` for *${title}*` : ''}:` : `Hi,\n\nHere is a summary of the changes we agreed${title ? ` for ${title}` : ''}, based on your messages.`);
    let n = 0;
    for (const t of ['added', 'removed', 'moved', 'clarified']) {
      if (!groups[t].length) continue;
      L.push('', b(TAG_LABEL[t]));
      for (const ch of groups[t]) {
        n++;
        const q = ch.evidence?.[0]?.quote;
        L.push(`${n}. ${ch.title}${q ? ` (you wrote: "${clip(q, 140)}")` : ''}`);
      }
    }
    if (!n) L.push('', 'No changes have been agreed yet.');
    if (open.length) {
      L.push('', b('Still to agree'));
      open.forEach((c, i) => L.push(`${i + 1}. Earlier: "${clip(c.earlier.quote, 120)}". Now: "${clip(c.now.quote, 120)}". Which one should we go with?`));
    }
    L.push('', wa ? 'Could you reply *OK* if this is right, or tell me what to change?' : 'Could you reply to confirm this is right, or tell me what should change?');
    if (!wa) L.push('', 'Thank you,');
    return L.join('\n');
  }

  // ---------- UI ----------
  function panel(id, kicker, title, intro) {
    const sec = el('section', 'brw-panel brr-panel');
    sec.id = id;
    sec.setAttribute('aria-labelledby', `${id}-h`);
    const head = el('div', 'brw-head');
    head.append(el('p', 'brw-kicker', kicker));
    const h = el('h3', 'brw-title', title); h.id = `${id}-h`;
    head.append(h);
    if (intro) head.append(el('p', 'brw-intro', intro));
    sec.append(head);
    return sec;
  }

  async function copy(text, btn, label) {
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; }
    catch {
      const t = el('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.append(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { /* blocked */ }
      t.remove();
      btn.textContent = ok ? 'Copied' : 'Copy blocked: select the text instead';
    }
    setTimeout(() => { btn.textContent = label; }, 1800);
  }
  const button = (label, onClick, cls = 'brw-btn') => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => onClick(b)); return b; };

  function buildConflicts(session) {
    const list = conflicts(session);
    if (!list.length) return null;
    const open = list.filter((c) => c.decision === 'open').length;
    const sec = panel('brr-conflicts', 'Conflicts with earlier messages', open ? `${open} conflict${open === 1 ? '' : 's'} to settle` : 'All conflicts settled',
      'A reply says something that does not fit what the client said before, without saying it is a change. BriefReady does not pick a side: record what was agreed, or ask the client.');
    const ol = el('ol', 'brw-list');
    for (const c of list) {
      const li = el('li', `brw-date brr-conflict${c.decision === 'open' ? '' : ' is-settled'}`);
      const row = el('div', 'brr-pair');
      const a = el('div', 'brr-side');
      a.append(el('p', 'brw-tl-when', sourceLabel(c)), el('p', 'brw-quote', `“${c.earlier.quote}”`));
      const b = el('div', 'brr-side');
      b.append(el('p', 'brw-tl-when', `Client reply ${c.reply}`), el('p', 'brw-quote', `“${c.now.quote}”`));
      row.append(a, b);
      li.append(row);
      if (c.reason) li.append(el('p', 'brw-meta', c.reason));
      for (const f of c.flags || []) li.append(el('p', 'brw-note', f));
      const status = el('p', c.decision === 'open' ? 'brw-tag is-warn brr-status' : 'brw-tag brr-status', c.decision === 'open' ? 'Open' : DECISIONS[c.decision]);
      li.append(status);
      const actions = el('div', 'brr-actions');
      actions.setAttribute('role', 'group');
      actions.setAttribute('aria-label', 'Record what was agreed');
      for (const [k, label] of Object.entries(DECISIONS)) {
        const btn = button(label, () => {
          writeDecision(session, c.key, c.decision === k ? null : k);
          render(true);
          // The panel is rebuilt: put keyboard focus back on the same button.
          document.querySelector(`#brr-conflicts [data-rc="${CSS.escape(c.key)}"][data-d="${k}"]`)?.focus();
        });
        btn.dataset.rc = c.key;
        btn.dataset.d = k;
        btn.setAttribute('aria-pressed', String(c.decision === k));
        actions.append(btn);
      }
      actions.append(button('Copy question', (btn) => copy(c.clarificationNeeded, btn, 'Copy question')));
      li.append(actions);
      ol.append(li);
    }
    sec.append(ol);
    return sec;
  }

  function buildSummary(session) {
    if (!(session.scopeChecks || []).length) return null;
    const { groups, pending } = acceptedByTag(session);
    const open = conflicts(session).filter((c) => c.decision === 'open' || c.decision === 'asked');
    const total = TAGS.reduce((n, t) => n + groups[t].length, 0);
    const sec = panel('brr-summary', 'Change summary', 'Agreed changes, for the client to approve',
      'Every change you accepted from the client’s replies, tagged by what it does to the agreed scope. Copy it or print it on one page and send it to the client to approve.');
    const legend = el('p', 'brw-meta brr-legend');
    legend.textContent = TAGS.map((t) => `${TAG_LABEL[t]}: ${TAG_HELP[t]}`).join('. ') + '.';
    sec.append(legend);
    for (const t of TAGS) {
      if (!groups[t].length) continue;
      const h = el('h4', 'brr-group', `${TAG_LABEL[t]} (${groups[t].length})`);
      h.dataset.tag = t;
      sec.append(h);
      const ul = el('ul', 'brw-list brr-items');
      for (const ch of groups[t]) {
        const li = el('li', 'brr-item');
        li.append(el('span', `brw-tag brr-tag brr-tag-${t}`, t));
        li.append(el('span', 'brr-item-title', ch.title));
        const q = ch.evidence?.[0]?.quote;
        if (q) li.append(el('span', 'brr-item-quote', ` “${clip(q, 160)}”`));
        li.append(el('span', 'brr-item-src', ` · reply ${ch.reply}`));
        ul.append(li);
      }
      sec.append(ul);
    }
    if (!total) sec.append(el('p', 'brw-meta', 'No reply changes accepted yet. Accept or reject the changes above; accepted ones appear here.'));
    if (open.length) sec.append(el('p', 'brw-note', `${open.length} conflict${open.length === 1 ? '' : 's'} with earlier messages ${open.length === 1 ? 'is' : 'are'} still open and listed under “Still to agree”.`));
    if (pending) sec.append(el('p', 'brw-note', `${pending} change${pending === 1 ? '' : 's'} still waiting for your decision ${pending === 1 ? 'is' : 'are'} not in the summary.`));
    const foot = el('div', 'brw-foot');
    foot.append(
      button('Copy for WhatsApp', (b) => copy(summaryText(loadSession() || session, 'whatsapp'), b, 'Copy for WhatsApp')),
      button('Copy for email', (b) => copy(summaryText(loadSession() || session, 'email'), b, 'Copy for email')),
      button('Print one page', () => printSummary(loadSession() || session)),
    );
    sec.append(foot);
    return sec;
  }

  function printSummary(session) {
    document.getElementById('brr-print')?.remove();
    const sheet = el('div', 'brr-print');
    sheet.id = 'brr-print';
    const title = session.result?.analysis?.projectTitle || 'Project';
    sheet.append(el('h1', null, `Change summary: ${title}`));
    sheet.append(el('p', 'brr-print-date', new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })));
    sheet.append(el('pre', null, summaryText(session, 'email')));
    const sign = el('p', 'brr-print-sign', 'Approved by the client: ______________________    Date: ____________');
    sheet.append(sign);
    document.body.append(sheet);
    document.body.classList.add('brr-printing');
    const done = () => { document.body.classList.remove('brr-printing'); sheet.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(() => { if (!matchMedia('print').matches) done(); }, 1000);
  }

  // ---------- mount ----------
  let lastSig = '';
  function place(node, id, anchor) {
    const old = document.getElementById(id);
    if (!node) { old?.remove(); return; }
    if (!anchor) return;
    if (old) old.replaceWith(node);
    if (anchor.nextElementSibling !== node) anchor.after(node);
  }

  function render(force) {
    const session = loadSession();
    const replyPlate = document.getElementById('plate-g');
    if (!session || !replyPlate) { ['brr-conflicts', 'brr-summary'].forEach((id) => document.getElementById(id)?.remove()); lastSig = ''; return; }
    const sig = JSON.stringify([session.result.id, session.updatedAt, session.scopeChecks?.map((c) => [c.response?.id, c.decisions]), readDecisions(session)]);
    const c = document.getElementById('brr-conflicts');
    const s = document.getElementById('brr-summary');
    const misplaced = (c && c.previousElementSibling !== replyPlate) || (s && s.previousElementSibling !== (c || replyPlate));
    if (!force && sig === lastSig && !misplaced && (s || !(session.scopeChecks || []).length)) return;
    lastSig = sig;
    const conflictsNode = buildConflicts(session);
    place(conflictsNode, 'brr-conflicts', replyPlate);
    place(buildSummary(session), 'brr-summary', conflictsNode || replyPlate);
  }

  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { render(false); } catch (e) { console.warn('[reply-review]', e); } }); };
  const start = () => {
    new MutationObserver((muts) => { if (muts.every((m) => m.target.closest?.('.brr-panel, .brr-print'))) return; schedule(); })
      .observe(document.body, { childList: true, subtree: true });
    window.addEventListener('storage', schedule);
    window.addEventListener('br:result', schedule);
    schedule();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // For the build prompt (workflow.js), tests and the console.
  window.__brReplyReview = { conflicts, acceptedByTag, summaryText, tagOf };
})();
