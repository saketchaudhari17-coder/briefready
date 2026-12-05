// Review-council fixes for the pre-built BriefReady app, applied next to the bundle (see tools/council).
//
// 1. Sign-in dialog: focus moves into the dialog, Tab stays inside it, Escape closes it, and focus
//    returns to the button that opened it.
// 2. Questions: "WhatsApp" and "Plain list" copy buttons next to Copy Questions (that button copies an email).
// 3. Terms guard: a Stage 2 card listing risky wording in the request (unlimited revisions, pay after
//    launch, rush...) with the exact quote and a suggested reply. Data: result.riskFlags from the engine.
// 4. Stage 4 "Export PDF" prints the brief only; brief fields print in full (textareas clip in print).
// 5. Impact details under each point are folded behind a "Show impact details" toggle.
// 6. Request box: a hint while the text is under 20 characters (the engine's minimum).
// 7. History panel: "Clear history on this browser".
// 8. Small fixes: header "Guest" shown as plain text, hero bullets marked for the mobile layout.
(() => {
  'use strict';

  const MIN_CHARS = 20;
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const el = (tag, attrs = {}, text) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs ?? {})) { // null as well as undefined: el('strong', null, text)
      if (k === 'class') n.className = v;
      else n.setAttribute(k, v);
    }
    if (text != null) n.textContent = text;
    return n;
  };

  // ---------------------------------------------------------------- 1. Sign-in dialog focus
  let signInDialog = null;
  let signInOpener = null;
  const focusables = (root) =>
    $$('button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root).filter(
      (n) => n.offsetParent !== null,
    );

  function watchSignIn() {
    const d = document.querySelector('div[role="dialog"][aria-label="Sign in"]');
    if (d && d !== signInDialog) {
      signInDialog = d;
      signInOpener = document.activeElement instanceof HTMLElement && !d.contains(document.activeElement) ? document.activeElement : null;
      const first = d.querySelector('[data-br-guest]') || focusables(d).find((n) => n.getAttribute('aria-label') !== 'Close');
      if (first) setTimeout(() => first.focus(), 30);
    } else if (!d && signInDialog) {
      signInDialog = null;
      if (signInOpener && signInOpener.isConnected) signInOpener.focus();
      signInOpener = null;
    }
  }
  document.addEventListener('keydown', (e) => {
    if (!signInDialog || !signInDialog.isConnected) return;
    if (e.key === 'Escape') {
      const close = signInDialog.querySelector('button[aria-label="Close"]');
      if (close) {
        e.preventDefault();
        close.click();
      }
      return;
    }
    if (e.key !== 'Tab') return;
    const list = focusables(signInDialog);
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (!signInDialog.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  // ---------------------------------------------------------------- 2. Copy formats for the questions
  function copyAs(format, copyButton, own) {
    window.__brCopyFormat = format;
    try {
      copyButton.click(); // the app builds the text (Sn) and copies it inside this click
    } finally {
      setTimeout(() => {
        window.__brCopyFormat = undefined;
      }, 0);
    }
    const label = own.textContent;
    own.textContent = 'Copied';
    setTimeout(() => (own.textContent = label), 1600);
  }

  function addCopyFormats() {
    for (const b of $$('button')) {
      if (b.textContent.trim() !== 'Copy Questions' || b.dataset.brFormats) continue;
      b.dataset.brFormats = '1';
      b.title = 'Copies the selected questions as an email';
      const wa = el('button', { type: 'button', class: 'btn-quiet no-print br-copy-format', title: 'Copy the selected questions as a WhatsApp message' }, 'WhatsApp');
      const plain = el('button', { type: 'button', class: 'btn-quiet no-print br-copy-format', title: 'Copy the selected questions as a numbered list' }, 'Plain list');
      wa.addEventListener('click', () => copyAs('whatsapp', b, wa));
      plain.addEventListener('click', () => copyAs('plain', b, plain));
      b.after(wa, plain);
    }
  }

  // ---------------------------------------------------------------- 3. Terms guard (Stage 2)
  let shownFlagsKey = null;
  function copyText(text, button) {
    const done = () => {
      const label = button.textContent;
      button.textContent = 'Copied';
      setTimeout(() => (button.textContent = label), 1600);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, done);
  }

  function buildTermsCard(flags) {
    const card = el('div', { class: 'br-terms', role: 'region', 'aria-labelledby': 'br-terms-title' });
    card.append(el('h3', { id: 'br-terms-title', class: 'br-terms-title' }, 'Terms to agree before you start'));
    card.append(
      el('p', { class: 'br-terms-intro' }, 'The request uses wording that often leads to unpaid work or disputes. These are not requirements; agree them with the client first.'),
    );
    const list = el('ul', { class: 'br-terms-list' });
    for (const f of flags) {
      const li = el('li', { class: 'br-terms-item' });
      const head = el('div', { class: 'br-terms-head' });
      head.append(el('strong', null, f.label), el('q', { class: 'br-terms-quote' }, f.quote));
      li.append(head, el('p', { class: 'br-terms-why' }, f.why));
      const reply = el('div', { class: 'br-terms-reply' });
      reply.append(el('span', { class: 'br-terms-reply-label' }, 'Suggested reply: '), el('span', null, f.suggestedReply));
      const copy = el('button', { type: 'button', class: 'btn-quiet no-print br-terms-copy' }, 'Copy reply');
      copy.addEventListener('click', () => copyText(f.suggestedReply, copy));
      reply.append(copy);
      li.append(reply);
      list.append(li);
    }
    card.append(list);
    return card;
  }

  function placeTermsCard() {
    const section = document.querySelector('section[aria-labelledby="stage-2-title"]');
    const old = document.querySelector('.br-terms');
    const flags = window.__brResult?.riskFlags;
    // window.__brResult is the analysis on screen (lens.js follows the session the app saves and opens).
    const valid = section && Array.isArray(flags) && flags.length;
    if (!valid) {
      if (old) old.remove();
      shownFlagsKey = null;
      return;
    }
    const key = JSON.stringify(flags);
    const header = section.querySelector(':scope > header');
    if (old && shownFlagsKey === key && old.isConnected && section.contains(old)) return;
    if (old) old.remove();
    const card = buildTermsCard(flags);
    if (header) header.append(card); // inside the header, so it takes the same side padding as the stage text
    else section.prepend(card);
    shownFlagsKey = key;
  }
  window.addEventListener('br:result', () => schedule());

  // ---------------------------------------------------------------- 4. Print scope and full field text
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest && e.target.closest('button');
      if (!b || !/export pdf/i.test(b.textContent)) return;
      if (b.closest('section[aria-labelledby="stage-4-title"]')) document.documentElement.dataset.printScope = 'brief';
      else delete document.documentElement.dataset.printScope;
    },
    true,
  );
  window.addEventListener('beforeprint', () => {
    // Stage 4 "Export PDF": keep only the path from <body> down to the Stage 4 section; every sibling on
    // that path is taken out of the print layout (display: none), so no blank pages follow the brief.
    const brief = document.documentElement.dataset.printScope === 'brief' && document.querySelector('section[aria-labelledby="stage-4-title"]');
    if (brief) for (let e = brief.parentElement; e && e !== document.documentElement; e = e.parentElement) e.dataset.brKeep = '1';
    for (const t of $$('textarea.field')) {
      const copy = el('div', { class: 'br-print-copy', 'aria-hidden': 'true' }, t.value);
      t.after(copy);
    }
  });
  window.addEventListener('afterprint', () => {
    $$('.br-print-copy').forEach((n) => n.remove());
    $$('[data-br-keep]').forEach((n) => delete n.dataset.brKeep);
    delete document.documentElement.dataset.printScope;
  });

  // ---------------------------------------------------------------- 5. Fold impact details
  function foldImpact() {
    for (const grid of $$('div.mt-3 > div.grid.grid-cols-2')) {
      const box = grid.parentElement;
      if (box.dataset.brImpact) continue;
      if (!/Core functionality|Blocks other work|Rework/i.test(grid.textContent)) continue;
      box.dataset.brImpact = 'folded';
      const id = 'br-impact-' + Math.random().toString(36).slice(2, 8);
      grid.id = id;
      const toggle = el('button', { type: 'button', class: 'br-impact-toggle no-print', 'aria-expanded': 'false', 'aria-controls': id }, 'Show impact details');
      toggle.addEventListener('click', () => {
        const open = box.dataset.brImpact !== 'open';
        box.dataset.brImpact = open ? 'open' : 'folded';
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open ? 'Hide impact details' : 'Show impact details';
      });
      box.prepend(toggle);
    }
  }

  // ---------------------------------------------------------------- 6. Short-request hint
  function shortHint() {
    for (const t of $$('textarea#request')) {
      const box = t.parentElement;
      if (!box) continue;
      let hint = box.nextElementSibling?.classList.contains('br-short-hint') ? box.nextElementSibling : null;
      if (!hint) {
        // Only the message is a live region (announced once when it appears); the running count is not.
        hint = el('p', { class: 'br-short-hint', id: 'br-short-hint' });
        hint.append(el('span', { 'aria-live': 'polite' }), el('span', { 'aria-hidden': 'true', class: 'br-short-count' }));
        box.after(hint);
        t.addEventListener('input', () => updateHint(t, hint));
      }
      updateHint(t, hint);
    }
  }
  function updateHint(t, hint) {
    const n = t.value.trim().length;
    const short = n > 0 && n < MIN_CHARS;
    const [msg, count] = hint.children;
    const text = short ? `Add a little more detail: at least ${MIN_CHARS} characters.` : '';
    if (msg.textContent !== text) msg.textContent = text;
    const c = short ? ` (${n} so far)` : '';
    if (count.textContent !== c) count.textContent = c;
    // The hint stays rendered (never display: none) so its live region exists before the message arrives,
    // which is what lets screen readers announce it; only its spacing collapses while empty.
    hint.classList.toggle('is-on', short);
  }

  // ---------------------------------------------------------------- 7. Clear history
  const HISTORY_KEY = /^briefready:(v1:[^:]+:(index|draft|session:.*)|landing-draft)$/;
  function addClearHistory() {
    const panel = document.querySelector('aside[role="dialog"][aria-label="Previous requests"]');
    if (!panel || panel.querySelector('.br-clear-history')) return;
    const note = [...panel.querySelectorAll('p')].find((p) => /saved in this browser/i.test(p.textContent));
    const b = el('button', { type: 'button', class: 'br-clear-history' }, 'Clear history on this browser');
    b.addEventListener('click', () => {
      const keys = Object.keys(localStorage).filter((k) => HISTORY_KEY.test(k));
      if (!keys.length) {
        b.textContent = 'Nothing saved';
        return;
      }
      if (!window.confirm(`Delete ${keys.length === 1 ? 'the saved request' : 'all saved requests and drafts'} from this browser? This cannot be undone.`)) return;
      keys.forEach((k) => localStorage.removeItem(k));
      location.reload();
    });
    const wrap = el('div', { class: 'br-clear-wrap' });
    wrap.append(b);
    if (note) note.after(wrap);
    else panel.append(wrap);
  }

  // ---------------------------------------------------------------- 8. Small fixes
  function smallFixes() {
    for (const s of $$('header span.plaque')) if (s.textContent.trim() === 'Guest') s.classList.add('br-guest');
    for (const ul of $$('main ul')) {
      if (!ul.dataset.brHero && /questions you can send/i.test(ul.textContent) && /word for word/i.test(ul.textContent)) ul.dataset.brHero = '1';
    }
  }

  // ---------------------------------------------------------------- Run after each app render
  let queued = false;
  function run() {
    if (!queued) return;
    queued = false;
    try {
      watchSignIn();
      addCopyFormats();
      placeTermsCard();
      foldImpact();
      shortHint();
      addClearHistory();
      smallFixes();
    } catch (err) {
      console.warn('[council-fixes]', err);
    }
  }
  function schedule() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(run);
      setTimeout(run, 150); // a background tab does not paint, so animation frames never come
    }
  }

  function boot() {
    new MutationObserver((list) => {
      const room = document.getElementById('engine-room');
      if (room && list.every((m) => room.contains(m.target))) return;
      if (list.every((m) => m.target instanceof Element && m.target.closest('.br-terms, .br-short-hint'))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true });
    schedule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
