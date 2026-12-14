/* BriefReady trade checks (companion script; the app bundle has no source in this repo).
 *
 * For orders that shops and local businesses take (printing, tailoring, catering, decoration, ...), Stage 2 gets:
 *  - a chip "Detected: Tailor · change", with the words that triggered it. Changing it re-runs the trade checks in
 *    the browser instantly (site/trades-browser.js, the same code as the server), with no AI call;
 *  - the decisions that block the price or the date, as one-decision questions with easy reply options,
 *    ready to copy for WhatsApp in English or Hinglish;
 *  - notes on local units, order terms and rush seasons, each with the client's exact words;
 *  - a one-page order slip to print, with every open field marked TO BE CONFIRMED.
 *
 * Everything here is a suggestion. Nothing is added to the brief, the checklist or the readiness score.
 * The only thing written is the user's trade choice for this request (briefready:v1:trade:<session id>,
 * encrypted at rest by secure-store.js). No network calls.
 */
(() => {
  'use strict';

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const button = (label, onClick, cls = 'brw-btn') => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => onClick(b)); return b; };
  const loadSession = () => window.__brWorkflow?.loadSession?.() || null;
  const T = () => window.BRTrades;

  const keyFor = (s) => `briefready:v1:trade:${s.id || s.result?.id}`;
  function readChoice(s) { try { return JSON.parse(localStorage.getItem(keyFor(s)) || 'null'); } catch { return null; } }
  function writeChoice(s, ids) {
    try { if (ids) localStorage.setItem(keyFor(s), JSON.stringify(ids)); else localStorage.removeItem(keyFor(s)); } catch { /* blocked: choice kept for this view */ }
  }

  /** The vendor view for a session: the server's result, or a fresh browser run when the user picked a trade. */
  function vendorFor(session) {
    const text = session.analysedText || session.requestText || session.result?.originalText || '';
    const choice = readChoice(session);
    const t = T();
    if (!t) return session.result?.vendor || null;
    const dates = (session.result?.dateHints || []).map((h) => h.suggestedDate).filter(Boolean);
    const today = new Date().toISOString().slice(0, 10);
    if (choice) return choice.length ? t.analyseVendor(text, t.TRADES, { forcedTrades: choice, dates, today, festivalDates: t.FESTIVAL_DATES }) : null;
    return session.result?.vendor ?? t.analyseVendor(text, t.TRADES, { dates, today, festivalDates: t.FESTIVAL_DATES });
  }

  async function copy(text, btn, label) {
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; }
    catch {
      const a = el('textarea'); a.value = text; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = '0';
      document.body.append(a); a.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { /* blocked */ }
      a.remove();
      btn.textContent = ok ? 'Copied' : 'Copy blocked: select the text instead';
    }
    setTimeout(() => { btn.textContent = label; }, 1800);
  }

  function questionsText(v, lang, limit) {
    const list = v.openDecisions.slice(0, limit);
    const head = lang === 'hinglish' ? 'Namaste! Order confirm karne ke liye kuch sawaal:' : 'Hi! A few quick questions to confirm your order:';
    return [head, '', ...list.map((d, i) => `${i + 1}. ${lang === 'hinglish' ? d.textHinglish : d.text}`), '', lang === 'hinglish' ? 'Har sawaal ka jawab A, B ya C mein bhej dijiye.' : 'You can just reply with A, B or C for each.'].join('\n');
  }

  function hinglishConfirmation(session, v) {
    const serverSlip = session.result?.brief?.orderSlip;
    if (v?.chosenBy !== 'user' && serverSlip?.hinglishConfirmation) return serverSlip.hinglishConfirmation;
    const rows = slipRows(session, v);
    const confirmed = rows.filter((r) => r.value !== 'TO BE CONFIRMED');
    const pending = rows.filter((r) => r.value === 'TO BE CONFIRMED');
    const lines = [`Namaste! Aapke ${v.trades.map((t) => t.name).join(' + ')} order ka short confirmation:`];
    lines.push('', 'Confirm hui details (aapke words ke hisaab se):');
    if (confirmed.length) {
      for (const r of confirmed) lines.push(`- ${r.field}: ${r.value}`);
    } else {
      lines.push('- Abhi koi detail confirm nahi hui hai.');
    }
    if (pending.length) {
      lines.push('', 'Confirm karna baaki (TO BE CONFIRMED):');
      lines.push(`- ${pending.slice(0, 6).map((r) => r.field).join(', ')}${pending.length > 6 ? ` (+${pending.length - 6} aur)` : ''}`);
    }
    lines.push('', 'Sab theek ho aur baaki points clear karke "OK / Confirm" reply kar dijiye. Bina aapke confirmation ke kuch final nahi hai.');
    return lines.join('\n');
  }

  // ---------- panel ----------
  function chip(session, v) {
    const wrap = el('div', 'brt-chip-row');
    const t = T();
    const names = v ? v.trades.map((x) => x.name).join(' + ') : 'none';
    const chipEl = el('p', 'brt-chip');
    chipEl.append(el('span', 'brt-chip-k', v?.chosenBy === 'user' ? 'Trade (your choice): ' : v?.ambiguous ? 'Looks like: ' : 'Detected: '), el('strong', null, names));
    wrap.append(chipEl);
    if (t) {
      const label = el('label', 'brt-change');
      label.append(el('span', 'brt-sr', 'Change the trade'));
      const sel = el('select', 'brt-select');
      sel.setAttribute('aria-label', 'Change the trade for these checks');
      sel.append(new Option('Change…', ''));
      for (const tr of t.TRADES) sel.append(new Option(tr.name, tr.id));
      sel.append(new Option('Not a shop order (hide)', '__none'));
      if (readChoice(session)) sel.append(new Option('Back to automatic detection', '__auto'));
      sel.addEventListener('change', () => {
        const val = sel.value;
        if (!val) return;
        writeChoice(session, val === '__auto' ? null : val === '__none' ? [] : [val]);
        render(true);
        document.querySelector('#brt-panel .brt-select')?.focus();
      });
      label.append(sel);
      wrap.append(label);
    }
    return wrap;
  }

  function buildPanel(session) {
    const v = vendorFor(session);
    const choice = readChoice(session);
    if (!v && !(choice && choice.length === 0)) return null; // nothing detected and nothing chosen: stay quiet
    const sec = el('section', 'brw-panel brt-panel');
    sec.id = 'brt-panel';
    sec.setAttribute('aria-labelledby', 'brt-h');
    const head = el('div', 'brw-head');
    head.append(el('p', 'brw-kicker', 'Trade checks'));
    const h = el('h3', 'brw-title', v ? 'What this kind of order usually needs' : 'Trade checks are hidden for this request'); h.id = 'brt-h';
    head.append(h);
    head.append(el('p', 'brw-intro', v ? 'Suggestions from BriefReady’s trade checks, based on the words below. Nothing here is confirmed by the client or added to the brief.' : 'You marked this as not a shop order. Pick a trade to show the checks again.'));
    sec.append(head, chip(session, v));
    if (!v) return sec;

    const why = v.detected.filter((d) => v.trades.some((x) => x.id === d.id)).flatMap((d) => d.triggers.map((x) => `“${x.quote}”`));
    if (v.chosenBy !== 'user' && why.length) sec.append(el('p', 'brw-meta', `Found from: ${[...new Set(why)].slice(0, 6).join(', ')}`));

    // next best action
    const top = v.openDecisions.filter((d) => d.blocks === 'price' || d.blocks === 'date');
    sec.append(el('p', 'brt-next', top.length
      ? `Next: ask ${Math.min(top.length, 3)} question${Math.min(top.length, 3) === 1 ? '' : 's'} that block the price or the date.`
      : 'The request mentions everything this trade usually needs for a price and a date. Check the brief for the exact words.'));

    if (v.openDecisions.length) {
      const ol = el('ol', 'brw-list brt-qs');
      v.openDecisions.forEach((d, i) => {
        const li = el('li', `brt-q${i >= 3 ? ' is-more' : ''}`);
        li.append(el('span', `brw-tag${d.blocks === 'price' || d.blocks === 'date' ? ' is-warn' : ''}`, d.blocks === 'price' ? 'blocks price' : d.blocks === 'date' ? 'blocks date' : d.blocks === 'risk' ? 'risk' : 'detail'));
        li.append(el('span', 'brt-q-label', ` ${d.label}: `), el('span', 'brt-q-text', d.text));
        ol.append(li);
      });
      sec.append(ol);
      if (v.openDecisions.length > 3) {
        const more = button(`Show ${v.openDecisions.length - 3} more`, (b) => { sec.classList.toggle('show-more'); b.textContent = sec.classList.contains('show-more') ? 'Show fewer' : `Show ${v.openDecisions.length - 3} more`; });
        more.setAttribute('aria-expanded', 'false');
        more.addEventListener('click', () => more.setAttribute('aria-expanded', String(sec.classList.contains('show-more'))));
        sec.append(more);
      }
    }
    if (v.mentioned.length) {
      sec.append(el('p', 'brw-meta', `Already mentioned in the request: ${v.mentioned.map((m) => `${m.label} (“${m.quote}”)`).join('; ')}.`));
    }
    const notes = [
      ...v.units.filter((u) => u.status !== 'stated').map((u) => u.note),
      ...v.units.filter((u) => u.status === 'stated' && u.hint).map((u) => `“${u.quote}”: ${u.hint} (a hint only, not written into the brief).`),
      ...v.terms.map((t) => `${t.label} (“${t.quote}”): ${t.why} A reply you could send: ${t.suggestedReply}`),
      ...v.season.map((s) => (s.fromRequest ? `Date in the request (${s.date}) falls in ${s.note}` : `Right now: ${s.note}`)),
    ];
    if (notes.length) {
      const ul = el('ul', 'brw-list brt-notes');
      notes.forEach((n) => ul.append(el('li', 'brw-note', n)));
      sec.append(el('h4', 'brr-group', 'Units, terms and season'), ul);
    }
    const foot = el('div', 'brw-foot');
    if (v.openDecisions.length) {
      foot.append(
        button('Copy questions (WhatsApp)', (b) => copy(questionsText(v, 'en', 5), b, 'Copy questions (WhatsApp)')),
        button('Copy in Hinglish', (b) => copy(questionsText(v, 'hinglish', 5), b, 'Copy in Hinglish')),
      );
    }
    const confirmMsg = hinglishConfirmation(session, v);
    foot.append(button('Copy Hinglish confirmation', (b) => copy(confirmMsg, b, 'Copy Hinglish confirmation')));
    const waLink = el('a', 'brw-btn', 'WhatsApp confirmation');
    waLink.href = `https://wa.me/?text=${encodeURIComponent(confirmMsg)}`;
    waLink.target = '_blank';
    waLink.rel = 'noopener noreferrer';
    foot.append(waLink);
    foot.append(button('Print order slip', () => printSlip(session, v)));
    sec.append(foot);
    return sec;
  }

  // ---------- order slip: open fields stay TO BE CONFIRMED ----------
  function slipRows(session, v) {
    const confirmed = (session.result?.analysis?.requirements || []).filter((r) => r.status === 'confirmed');
    return v.orderSlip.map((field) => {
      const words = field.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
      const hit = confirmed.find((r) => words.some((w) => `${r.title} ${r.category}`.toLowerCase().includes(w)));
      return { field, value: hit ? `${hit.title}${hit.evidence?.[0]?.quote ? ` (“${hit.evidence[0].quote}”)` : ''}` : 'TO BE CONFIRMED' };
    });
  }

  function printSlip(session, v) {
    document.getElementById('brt-print')?.remove();
    const sheet = el('div', 'brr-print brt-slip');
    sheet.id = 'brt-print';
    sheet.append(el('h1', null, `Order slip: ${v.trades.map((t) => t.name).join(' + ')}`));
    sheet.append(el('p', 'brr-print-date', `${session.result?.analysis?.projectTitle || ''} · ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`));
    const table = el('table', 'brt-slip-table');
    for (const r of slipRows(session, v)) {
      const tr = el('tr');
      tr.append(el('th', null, r.field), el('td', r.value === 'TO BE CONFIRMED' ? 'brt-tbc' : null, r.value));
      table.append(tr);
    }
    sheet.append(table);
    sheet.append(el('h2', null, 'What is not included'));
    const ul = el('ul');
    v.willNotDo.forEach((w) => ul.append(el('li', null, w)));
    sheet.append(ul);
    sheet.append(el('p', 'brr-print-sign', 'Customer: ______________________    Shop: ______________________'));
    document.body.append(sheet);
    document.body.classList.add('brr-printing');
    const done = () => { document.body.classList.remove('brr-printing'); sheet.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(() => { if (!matchMedia('print').matches) done(); }, 1000);
  }

  // ---------- mount ----------
  let lastSig = '';
  function render(force) {
    const session = loadSession();
    const anchor = document.getElementById('brw-dates') || document.getElementById('plate-missing') || document.getElementById('plate-unclear') || document.getElementById('plate-c');
    if (!session || !anchor) { document.getElementById('brt-panel')?.remove(); lastSig = ''; return; }
    const sig = JSON.stringify([session.result?.id, session.updatedAt, readChoice(session)]);
    const cur = document.getElementById('brt-panel');
    if (!force && sig === lastSig && (!cur || cur.previousElementSibling === anchor)) return;
    lastSig = sig;
    const node = buildPanel(session);
    if (!node) { cur?.remove(); return; }
    if (cur) cur.replaceWith(node);
    if (anchor.nextElementSibling !== node) anchor.after(node);
  }
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { render(false); } catch (e) { console.warn('[trades]', e); } }); };
  const start = () => {
    new MutationObserver((muts) => { if (muts.every((m) => m.target.closest?.('.brt-panel, .brr-print'))) return; schedule(); })
      .observe(document.body, { childList: true, subtree: true });
    window.addEventListener('storage', schedule);
    schedule();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.__brTradesUI = { vendorFor, questionsText, hinglishConfirmation, slipRows };
})();
