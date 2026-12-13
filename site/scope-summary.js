/* Round 3 · Improvement 3: Scope Changes Across Replies UI
 *
 * 1. Reply Contradiction Cards (Stage 2, inside #plate-g):
 *    High-visibility rust-accented "New conflicts with agreed scope" panel showing
 *    Earlier agreed vs. New reply + one-click Copy clarifying question. Never auto-resolves.
 * 2. One-Page Change Summary for Client Approval (accessible in Stage 2 & Stage 4 once >= 1 reply exists):
 *    Lists project title & date, accepted changes grouped under Added Scope / Removed Scope / Moved Scope
 *    (with exact client quotes), open conflicts still needing client sign-off, and the
 *    "Please reply 'Approved' to lock these changes" footer — with Copy for WhatsApp / Email and
 *    Print / Save 1-Page PDF (scoped @media print CSS for 1 A4 page).
 */
(() => {
  'use strict';
  const w = typeof window !== 'undefined' ? window : globalThis;

  const MOVE_RE = /\b(move[ds]?|moving|shift(?:ed|ing)?|push(?:ed|ing)?|postpone[ds]?|defer(?:red|ring)?|delay(?:ed|ing)?|reschedul(?:e[ds]?|ing)|phase\s*2|v2|next\s+phase|later\s+phase|priorit(?:y|ise|ize)|earlier|instead\s+of|swap(?:ped|ping)?|replac(?:e[ds]?|ing)|pull(?:ed|ing)?\s+(?:forward|earlier))\b/i;

  const TAG_META = {
    added: { label: 'Added scope', cls: 'is-added' },
    removed: { label: 'Removed scope', cls: 'is-removed' },
    moved: { label: 'Moved scope', cls: 'is-moved' },
    clarified: { label: 'Clarified', cls: 'is-clarified' },
  };

  /** Deterministic fallback when a saved change predates server-side scopeTag. */
  function inferScopeTag(change, reqMap) {
    if (change?.scopeTag && TAG_META[change.scopeTag]) return change.scopeTag;
    const type = change?.type;
    if (type === 'removed') return 'removed';
    const text = `${change?.title || ''} ${change?.detail || ''} ${(change?.evidence || []).map((e) => e?.quote || '').join(' ')}`;
    const baseItems = (change?.baselineIds || []).map((id) => reqMap?.get(id)).filter(Boolean);
    const touchesTimeline = baseItems.some((b) => String(b?.category).toLowerCase() === 'timeline');
    if (type === 'modified') {
      if (touchesTimeline || MOVE_RE.test(text)) return 'moved';
      if (change?.scopeEffect === 'reduces') return 'removed';
      if (change?.scopeEffect === 'expands') return 'added';
      return 'clarified';
    }
    if (type === 'new') return 'added';
    return change?.scopeEffect === 'expands' ? 'added' : 'clarified';
  }

  const el = (tag, cls, text) => {
    const n = w.document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function copyBtn(getText, label) {
    const b = el('button', 'brs-btn', label);
    b.type = 'button';
    b.addEventListener('click', async () => {
      const text = getText();
      try { await w.navigator.clipboard.writeText(text); }
      catch {
        const t = el('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
        w.document.body.appendChild(t); t.select(); try { w.document.execCommand('copy'); } catch {} t.remove();
      }
      b.textContent = 'Copied';
      setTimeout(() => { b.textContent = label; }, 1600);
    });
    return b;
  }

  function collectSummaryData(session) {
    const checks = [...(session?.scopeChecks || [])].reverse(); // oldest first
    const reqMap = new Map((session?.result?.analysis?.requirements || []).map((r) => [r.id, r]));
    const accepted = { added: [], removed: [], moved: [], clarified: [] };
    const conflicts = [];
    let totalChanges = 0;

    for (const sc of checks) {
      const changes = sc?.response?.changes || [];
      totalChanges += changes.length;
      for (const ch of changes) {
        if (sc.decisions?.[ch.id] !== 'accepted') continue;
        const tag = inferScopeTag(ch, reqMap);
        accepted[tag].push({
          title: ch.title,
          detail: ch.detail,
          quote: ch.evidence?.[0]?.quote || '',
          tag,
          at: sc.response?.createdAt || '',
        });
      }
      for (const c of sc?.response?.contradictions || []) {
        conflicts.push(c);
      }
    }

    return {
      projectTitle: session?.result?.analysis?.projectTitle || 'Project brief',
      dateStr: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }),
      totalChanges,
      replyCount: checks.length,
      accepted,
      conflicts,
      latestConflicts: session?.scopeChecks?.[0]?.response?.contradictions || [],
    };
  }

  function formatChangeSummaryText(data, format = 'email') {
    const L = [];
    if (format === 'whatsapp') {
      L.push(`*Scope Change Summary — ${data.projectTitle}*`);
      L.push(`Date: ${data.dateStr}`);
      L.push('');
    } else {
      L.push(`Subject: Scope change summary for approval — ${data.projectTitle}`);
      L.push('');
      L.push(`Hi,`);
      L.push('');
      L.push(`Here is a one-page summary of the scope changes from our recent replies (${data.dateStr}):`);
      L.push('');
    }

    const pushGroup = (heading, items) => {
      if (!items.length) return;
      L.push(format === 'whatsapp' ? `*${heading} (${items.length})*` : `${heading} (${items.length})`);
      for (const it of items) {
        const detail = it.detail && it.detail !== it.title ? `: ${it.detail}` : '';
        const quote = it.quote ? ` — “${it.quote}”` : '';
        L.push(`• ${it.title}${detail}${quote}`);
      }
      L.push('');
    };

    pushGroup('Added Scope', data.accepted.added);
    pushGroup('Removed Scope', data.accepted.removed);
    pushGroup('Moved Scope', data.accepted.moved);
    pushGroup('Clarified Decisions', data.accepted.clarified);

    const anyAccepted = data.accepted.added.length + data.accepted.removed.length + data.accepted.moved.length + data.accepted.clarified.length;
    if (!anyAccepted) {
      L.push('No changes accepted yet (pending review).');
      L.push('');
    }

    if (data.conflicts.length) {
      L.push(format === 'whatsapp' ? `*Open conflicts needing sign-off (${data.conflicts.length})*` : `Open conflicts needing sign-off (${data.conflicts.length})`);
      for (const c of data.conflicts) {
        L.push(`• Earlier agreed: “${c.baselineQuote}” vs. New reply: “${c.replyQuote}” — ${c.clarificationNeeded}`);
      }
      L.push('');
    }

    L.push("Please reply 'Approved' to lock these changes.");
    return L.join('\n').trim();
  }

  /** High-visibility rust-accented conflict panel inside #plate-g. */
  function buildConflictsPanel(conflicts) {
    if (!conflicts.length) return null;
    const sec = el('section', 'brs-conflicts no-print');
    sec.id = 'brs-conflicts';
    sec.setAttribute('role', 'region');
    sec.setAttribute('aria-label', 'New conflicts with agreed scope');

    const head = el('div', 'brs-c-head');
    const titleWrap = el('div');
    titleWrap.append(
      el('span', 'brs-c-badge', `${conflicts.length} ${conflicts.length === 1 ? 'conflict' : 'conflicts'}`),
      el('strong', 'brs-c-title', 'New conflicts with agreed scope'),
    );
    head.appendChild(titleWrap);
    head.appendChild(el('p', 'brs-c-sub', 'These statements conflict with what was already confirmed. Never auto-resolved — confirm with the client before accepting.'));
    sec.appendChild(head);

    const ul = el('ul', 'brs-c-list');
    for (const c of conflicts) {
      const li = el('li', 'brs-c-item');
      const grid = el('div', 'brs-c-grid');

      const earlier = el('div', 'brs-c-box');
      earlier.append(el('span', 'brs-c-kicker', `Earlier agreed · ${c.baselineTitle || c.baselineId}`), el('p', 'brs-c-quote', `“${c.baselineQuote}”`));

      const newer = el('div', 'brs-c-box is-new');
      newer.append(el('span', 'brs-c-kicker', 'New reply'), el('p', 'brs-c-quote', `“${c.replyQuote}”`));

      grid.append(earlier, newer);
      li.appendChild(grid);
      if (c.reason) li.appendChild(el('p', 'brs-c-reason', c.reason));

      const qRow = el('div', 'brs-c-qrow');
      qRow.appendChild(el('p', 'brs-c-q', `Ask client: ${c.clarificationNeeded}`));
      qRow.appendChild(copyBtn(() => c.clarificationNeeded, 'Copy question'));
      li.appendChild(qRow);

      ul.appendChild(li);
    }
    sec.appendChild(ul);
    return sec;
  }

  /** Dedicated One-Page Change Summary for Client Approval (Stage 2 & Stage 4). */
  function buildChangeSummary(data) {
    if (data.totalChanges === 0 && data.conflicts.length === 0) return null;
    const sec = el('section', 'brs-summary');
    sec.id = 'brs-change-summary';
    sec.setAttribute('aria-labelledby', 'brs-summary-h');

    const head = el('div', 'brs-s-head');
    head.appendChild(el('p', 'brs-s-kicker', 'One-page change summary · client approval'));
    const h = el('h3', 'brs-s-title', `${data.projectTitle} — Scope Change Summary`);
    h.id = 'brs-summary-h';
    head.appendChild(h);
    head.appendChild(el('p', 'brs-s-meta', `Date: ${data.dateStr} · Based on ${data.replyCount} client ${data.replyCount === 1 ? 'reply' : 'replies'}`));
    sec.appendChild(head);

    const groups = [
      ['Added Scope', 'added', data.accepted.added],
      ['Removed Scope', 'removed', data.accepted.removed],
      ['Moved Scope', 'moved', data.accepted.moved],
      ['Clarified Decisions', 'clarified', data.accepted.clarified],
    ];
    let anyAccepted = false;

    for (const [label, key, items] of groups) {
      if (!items.length) continue;
      anyAccepted = true;
      const box = el('div', 'brs-s-group');
      const gh = el('div', 'brs-s-ghead');
      gh.append(el('span', `brs-pill ${TAG_META[key].cls}`, label), el('span', 'brs-s-count', `${items.length}`));
      box.appendChild(gh);
      const ul = el('ul', 'brs-s-list');
      for (const it of items) {
        const li = el('li');
        const main = el('span', 'brs-s-item-title', it.detail && it.detail !== it.title ? `${it.title}: ${it.detail}` : it.title);
        li.appendChild(main);
        if (it.quote && it.quote.trim().toLowerCase() !== (it.detail || '').trim().toLowerCase()) {
          li.appendChild(el('span', 'brs-s-item-quote', ` “${it.quote}”`));
        }
        ul.appendChild(li);
      }
      box.appendChild(ul);
      sec.appendChild(box);
    }

    if (!anyAccepted) {
      sec.appendChild(el('p', 'brs-s-empty', 'Accept one or more pending reply changes above to include them in the client approval summary.'));
    }

    if (data.conflicts.length) {
      const cbox = el('div', 'brs-s-group is-conflict');
      const gh = el('div', 'brs-s-ghead');
      gh.append(el('span', 'brs-pill is-conflict', 'Open conflicts needing sign-off'), el('span', 'brs-s-count', `${data.conflicts.length}`));
      cbox.appendChild(gh);
      const ul = el('ul', 'brs-s-list');
      for (const c of data.conflicts) {
        const li = el('li');
        li.appendChild(el('span', 'brs-s-item-title', `Earlier “${c.baselineQuote}” vs. New “${c.replyQuote}” — ${c.clarificationNeeded}`));
        ul.appendChild(li);
      }
      cbox.appendChild(ul);
      sec.appendChild(cbox);
    }

    sec.appendChild(el('p', 'brs-s-signoff', "Please reply 'Approved' to lock these changes."));

    const actions = el('div', 'brs-s-actions no-print');
    actions.appendChild(copyBtn(() => formatChangeSummaryText(data, 'whatsapp'), 'Copy for WhatsApp'));
    actions.appendChild(copyBtn(() => formatChangeSummaryText(data, 'email'), 'Copy for Email'));
    const printBtn = el('button', 'brs-btn is-primary', 'Print / Save 1-Page PDF');
    printBtn.type = 'button';
    printBtn.addEventListener('click', () => {
      const prevTitle = w.document.title;
      w.document.title = `${data.projectTitle} - Scope Change Summary`;
      w.document.documentElement.classList.add('brs-printing-summary');
      const cleanup = () => {
        w.document.documentElement.classList.remove('brs-printing-summary');
        w.document.title = prevTitle;
      };
      w.addEventListener('afterprint', cleanup, { once: true });
      setTimeout(() => { w.print(); setTimeout(cleanup, 600); }, 60);
    });
    actions.appendChild(printBtn);
    sec.appendChild(actions);

    return sec;
  }

  let lastSig = '';
  function render() {
    const d = w.document;
    if (!d) return;
    const session = w.__brWorkflow?.loadSession?.() || w.__brAnswerCtx?.session;
    if (!session?.result) {
      d.getElementById('brs-conflicts')?.remove();
      d.getElementById('brs-change-summary')?.remove();
      lastSig = '';
      return;
    }

    const data = collectSummaryData(session);
    const replyPlate = d.getElementById('plate-g');
    const briefPlate = d.getElementById('plate-f');
    const anchor = replyPlate || briefPlate;
    const sig = JSON.stringify([
      session.result.id,
      Boolean(replyPlate),
      Boolean(briefPlate),
      session.scopeChecks?.map((c) => [c.response?.id, c.decisions, c.response?.contradictions?.length]),
    ]);
    if (sig === lastSig && (!anchor || d.getElementById('brs-change-summary') || (data.totalChanges === 0 && data.conflicts.length === 0))) {
      return;
    }
    lastSig = sig;

    // 1. Mount Reply Contradiction Cards inside #plate-g
    const oldConf = d.getElementById('brs-conflicts');
    const confPanel = replyPlate ? buildConflictsPanel(data.latestConflicts) : null;
    if (!confPanel) oldConf?.remove();
    else if (oldConf) oldConf.replaceWith(confPanel);
    else replyPlate.appendChild(confPanel);

    // 2. Mount One-Page Change Summary right after #plate-g (Stage 2) or #plate-f (Stage 4)
    const oldSum = d.getElementById('brs-change-summary');
    const sumPanel = anchor ? buildChangeSummary(data) : null;
    if (!sumPanel) oldSum?.remove();
    else if (oldSum) {
      oldSum.replaceWith(sumPanel);
      if (anchor.nextElementSibling !== sumPanel) anchor.after(sumPanel);
    } else anchor.after(sumPanel);
  }

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    w.requestAnimationFrame?.(() => { queued = false; try { render(); } catch (e) { console.warn('[scope-summary]', e); } });
  };

  if (w.document) {
    const start = () => {
      new MutationObserver((muts) => {
        if (muts.every((m) => m.target.closest?.('#brs-conflicts, #brs-change-summary'))) return;
        schedule();
      }).observe(w.document.body, { childList: true, subtree: true });
      w.addEventListener('storage', schedule);
      w.addEventListener('br:answer-ctx', schedule);
      w.addEventListener('br:result', schedule);
      schedule();
    };
    if (w.document.readyState === 'loading') w.document.addEventListener('DOMContentLoaded', start);
    else start();
  }

  w.__brScopeSummary = { inferScopeTag, collectSummaryData, formatChangeSummaryText, TAG_META };
})();
