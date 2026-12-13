// Privacy controls and disclosures (works with secure-store.js). Calm by default: one small "Privacy"
// button; notices are one line; dialogs appear only when the user acts.
//  - Privacy panel: storage status, passphrase on/off (with export first), auto-lock, private mode, lock now,
//    wipe everything (and turn off answer links you created), which Gemini tier the server uses.
//  - Auto-lock after N idle minutes: device-key mode hides the page until a click; passphrase mode needs
//    the passphrase again.
//  - "Review what is sent to the AI": the request with the same masking the server applies.
//  - Media consent before any image, audio or video goes to the AI; images are re-encoded in the
//    browser first so camera metadata (EXIF, GPS) is dropped.
//  - Voice answers: a note that the browser's speech recognition may send audio to its maker.
(function () {
  'use strict';
  const w = window;
  const d = document;
  const store = w.__brStore;
  const AUTOLOCK_KEY = 'br-autolock-min';

  const el = (tag, attrs = {}, ...kids) => {
    const n = d.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n[k] = v;
      else n.setAttribute(k, v);
    }
    for (const c of kids) if (c != null) n.append(c);
    return n;
  };

  function dialog(titleText, build, { wide } = {}) {
    const dlg = el('dialog', { class: 'br-sec-dialog', 'aria-labelledby': 'br-sec-t' });
    if (wide) dlg.style.width = 'min(720px, calc(100vw - 32px))';
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.append(el('h2', { id: 'br-sec-t', text: titleText }));
    build(dlg, close);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    d.body.appendChild(dlg);
    dlg.showModal();
    return { dlg, close };
  }
  const actions = (...btns) => el('div', { class: 'br-sec-actions' }, ...btns);
  const btn = (text, onclick, cls) => el('button', { type: 'button', class: cls, text, onclick });

  // ---------------------------------------------------------------- lock screen
  let lockEl = null;
  function showLock() {
    if (lockEl) return Promise.resolve();
    return new Promise((resolve) => {
      const passMode = store?.mode === 'passphrase';
      const msg = el('p', { role: 'alert', text: '' });
      const input = passMode ? el('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Passphrase' }) : null;
      const go = async () => {
        if (passMode) {
          msg.textContent = 'Unlocking…';
          if (!(await store.unlock(input.value))) { msg.textContent = 'That passphrase does not unlock this history.'; input.select(); return; }
        }
        lockEl.remove();
        lockEl = null;
        resetIdle();
        resolve();
      };
      const forgot = passMode
        ? el('button', { type: 'button', class: 'br-sec-link', text: 'Forgot it? Wipe history and start fresh', onclick: () => wipeFlow() })
        : null;
      const box = el('div', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'br-lock-t' },
        el('h2', { id: 'br-lock-t', text: passMode ? 'BriefReady is locked' : 'BriefReady is hidden' }),
        el('p', { text: passMode ? 'Your saved history is encrypted with your passphrase. Enter it to continue.' : 'The page was hidden after a while without activity.' }),
        input,
        el('div', { class: 'br-sec-actions', style: 'justify-content:center' }, btn(passMode ? 'Unlock' : 'Continue', go, 'is-primary')),
        msg,
        forgot,
      );
      if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      lockEl = el('div', { class: 'br-sec-lock' }, box);
      (d.body || d.documentElement).appendChild(lockEl);
      (input || box.querySelector('button')).focus();
    });
  }

  function unlockFirst() {
    if (d.readyState === 'loading') return new Promise((r) => d.addEventListener('DOMContentLoaded', () => showLock().then(r)));
    return showLock();
  }

  // ---------------------------------------------------------------- auto-lock
  const autolockMin = () => { const n = Number(localStorage.getItem(AUTOLOCK_KEY)); return Number.isFinite(n) && localStorage.getItem(AUTOLOCK_KEY) !== null ? n : 30; };
  let idleTimer = null;
  function resetIdle() {
    clearTimeout(idleTimer);
    const m = autolockMin();
    if (!m || lockEl) return;
    idleTimer = setTimeout(() => {
      const hasHistory = Object.keys(localStorage).some((k) => store?.isManaged(k));
      if (!hasHistory && store?.mode !== 'passphrase') return resetIdle();
      store?.lockNow();
      showLock();
    }, m * 60000);
  }
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) w.addEventListener(ev, resetIdle, { passive: true, capture: true });

  // ---------------------------------------------------------------- wipe
  async function revokeOwnLinks() {
    const al = w.__brAnswerLink;
    if (!al?.revokeLink) return 0;
    let n = 0;
    for (const k of Object.keys(localStorage)) {
      if (!/^briefready:v1:.*:session:/.test(k)) continue;
      try {
        const link = JSON.parse(localStorage.getItem(k))?.answerLink;
        if (link?.id && link.revokeKey && !link.revoked) { await al.revokeLink(link.id, link.revokeKey, link.storage); n++; }
      } catch { /* skip */ }
    }
    return n;
  }
  function wipeFlow() {
    dialog('Wipe everything in this browser?', (dlg, close) => {
      const links = el('input', { type: 'checkbox', checked: '' });
      const status = el('p', { class: 'br-sec-error', role: 'alert' });
      dlg.append(
        el('p', { text: 'This deletes your saved history, drafts, settings, the encryption key and your sign-in on this browser. It cannot be undone.' }),
        el('label', { class: 'br-sec-row' }, links, ' Also turn off the client answer links you created (clients will no longer be able to open them)'),
        el('p', { class: 'br-sec-hint', text: 'Turned-off links are deleted from the answer store by its automatic clean-up after they expire. Brief share links have no server copy, so there is nothing to delete for them.' }),
        status,
        actions(btn('Cancel', close), btn('Wipe everything', async () => {
          status.textContent = 'Wiping…';
          try {
            if (links.checked && store?.state === 'ready') await revokeOwnLinks();
          } catch { /* continue with the local wipe */ }
          await store?.wipeEverything();
          location.replace('/');
        }, 'is-danger')),
      );
    });
  }

  // ---------------------------------------------------------------- export
  function exportFile() {
    const blob = new Blob([store.exportHistory()], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `briefready-history-${new Date().toISOString().slice(0, 10)}.json` });
    d.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---------------------------------------------------------------- passphrase
  function passphraseFlow() {
    dialog('Lock history with a passphrase', (dlg, close) => {
      const p1 = el('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'New passphrase', placeholder: 'Passphrase (at least 10 characters)' });
      const p2 = el('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'Repeat passphrase', placeholder: 'Repeat passphrase' });
      const ack = el('input', { type: 'checkbox' });
      const status = el('p', { class: 'br-sec-error', role: 'alert' });
      dlg.append(
        el('p', { text: 'Recommended on shared or work computers. Your saved history will be unreadable without this passphrase, even to someone with a copy of this browser\'s files.' }),
        el('p', { class: 'br-sec-hint', text: 'There is no recovery. If you forget the passphrase, the history cannot be opened again. Export a copy first if you want one.' }),
        actions(btn('Export history first', exportFile)),
        p1, el('div', { style: 'height:8px' }), p2,
        el('label', { class: 'br-sec-row' }, ack, ' I understand a forgotten passphrase cannot be recovered'),
        status,
        actions(btn('Cancel', close), btn('Turn on', async () => {
          if (p1.value.length < 10) { status.textContent = 'Use at least 10 characters.'; return; }
          if (p1.value !== p2.value) { status.textContent = 'The two passphrases differ.'; return; }
          if (!ack.checked) { status.textContent = 'Please confirm you understand there is no recovery.'; return; }
          status.textContent = 'Encrypting…';
          try { await store.setPassphrase(p1.value); close(); openPanel(); } catch (e) { status.textContent = e?.message || 'Could not turn it on.'; }
        }, 'is-primary')),
      );
      p1.focus();
    });
  }

  // ---------------------------------------------------------------- panel
  let tier = null;
  fetch('/api/health', { cache: 'no-store' }).then((r) => r.json()).then((h) => { tier = h?.dataUse?.tier || null; }).catch(() => {});

  function statusText() {
    switch (store?.state) {
      case 'private': return 'Private mode is on: nothing is saved in this browser. History disappears when you close the tab.';
      case 'memory': return 'This browser cannot save history securely here, so nothing new is saved.';
      case 'locked': return 'Saved history is locked with your passphrase.';
      default: return store?.mode === 'passphrase'
        ? 'Saved history is encrypted with your passphrase (AES-256).'
        : 'Saved history is encrypted on this device with a key the page cannot export (AES-256).';
    }
  }
  function tierText() {
    if (tier === 'paid') return 'Requests are analysed by Google Gemini on a paid plan: Google does not use them to improve its products. Emails, phone numbers, ID, bank and card numbers and keys are masked first.';
    if (tier === 'free') return 'Requests are analysed by Google Gemini on the free plan: Google may use them to improve its products and human reviewers may read them. Emails, phone numbers, ID, bank and card numbers and keys are masked first, but avoid pasting confidential client material.';
    return 'Requests are analysed by Google Gemini. Emails, phone numbers, ID, bank and card numbers and keys are masked first.';
  }

  function openPanel() {
    dialog('Privacy and your data', (dlg, close) => {
      const auto = el('select', { 'aria-label': 'Auto-lock' });
      for (const [v, t] of [['0', 'never'], ['5', 'after 5 minutes'], ['15', 'after 15 minutes'], ['30', 'after 30 minutes'], ['60', 'after 1 hour']]) auto.append(el('option', { value: v, text: t }));
      auto.value = String(autolockMin());
      auto.onchange = () => { localStorage.setItem(AUTOLOCK_KEY, auto.value); resetIdle(); };
      const priv = el('input', { type: 'checkbox' });
      priv.checked = Boolean(store?.privateMode);
      const privNote = el('p', { class: 'br-sec-hint', text: '' });
      priv.onchange = () => { store.setPrivateMode(priv.checked); privNote.textContent = 'Reload the page to apply. Saved history stays encrypted on this device but is not shown or added to while private mode is on.'; };

      const passBtn = store?.mode === 'passphrase'
        ? btn('Remove passphrase', async () => { try { await store.removePassphrase(); close(); openPanel(); } catch (e) { alert(e?.message); } })
        : btn('Lock with a passphrase…', () => { close(); passphraseFlow(); });
      if (store?.state !== 'ready') passBtn.disabled = true;

      dlg.append(
        el('p', { text: statusText() }),
        el('h3', { text: 'Saved history' }),
        actions(passBtn, btn('Export history', exportFile), btn('Lock now', () => { close(); store.lockNow(); showLock(); })),
        el('label', { class: 'br-sec-row' }, 'Hide the page ', auto),
        el('label', { class: 'br-sec-row' }, priv, ' Private mode: save nothing in this browser'),
        privNote,
        el('h3', { text: 'What leaves your browser' }),
        el('p', { class: 'br-sec-hint', text: tierText() }),
        el('p', { class: 'br-sec-hint', text: 'PDF, Word, PowerPoint and text files are read in your browser. Images, audio and video are sent to the AI as they are, after you agree each time.' }),
        el('p', { class: 'br-sec-hint', text: 'Brief and answer links: anyone with the link can read it.' }),
        el('p', { class: 'br-sec-hint', text: 'Encryption here protects saved files and copies of this browser profile. It cannot protect against a harmful browser extension or someone using this browser while it is unlocked.' }),
        actions(
          el('a', { class: 'br-sec-btn', href: '/privacy/', style: 'display:inline-flex;align-items:center;text-decoration:none' , text: 'Full privacy notice' }),
          btn('Wipe everything…', () => { close(); wipeFlow(); }, 'is-danger'),
          btn('Close', close, 'is-primary'),
        ),
      );
    });
  }

  function addFab() {
    if (d.querySelector('.br-sec-fab')) return;
    const b = el('button', { type: 'button', class: 'br-sec-fab', 'aria-label': 'Privacy and your data', onclick: openPanel });
    const NS = 'http://www.w3.org/2000/svg';
    const svg = d.createElementNS(NS, 'svg');
    for (const [k, v] of [['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'], ['aria-hidden', 'true']]) svg.setAttribute(k, v);
    const rect = d.createElementNS(NS, 'rect');
    for (const [k, v] of [['x', '4'], ['y', '10'], ['width', '16'], ['height', '11'], ['rx', '2']]) rect.setAttribute(k, v);
    const path = d.createElementNS(NS, 'path');
    path.setAttribute('d', 'M8 10V7a4 4 0 0 1 8 0v3');
    svg.append(rect, path);
    b.append(svg);
    b.append(el('span', { text: 'Privacy' }));
    d.body.appendChild(b);
  }

  // ---------------------------------------------------------------- what is sent to the AI
  function previewFlow(text) {
    const pii = w.BRPii ? w.BRPii.findPii(text) : [];
    const masked = w.BRPii ? w.BRPii.maskText(text, pii) : text;
    dialog('What is sent to the AI', (dlg, close) => {
      const area = el('textarea', { readonly: '', 'aria-label': 'Text sent to the AI' });
      area.value = masked;
      dlg.append(
        el('p', { text: pii.length ? `${pii.length} value${pii.length === 1 ? ' is' : 's are'} replaced by placeholders like EMAIL_1 before the AI sees the request. Your own screen keeps the real values.` : 'Nothing in this request matched the masking rules (emails, phone numbers, Aadhaar, PAN, GSTIN, UPI, bank and card numbers, keys and passwords).' }),
        area,
        el('p', { class: 'br-sec-hint', text: 'Names, addresses and unusual formats are not masked. ' + tierText() }),
        actions(btn('Close', close, 'is-primary')),
      );
    }, { wide: true });
  }
  function addPreviewLink() {
    const ta = d.getElementById('request');
    if (!ta || ta.dataset.brPreview) return;
    ta.dataset.brPreview = '1';
    const note = el('p', { class: 'br-sec-note' },
      el('button', { type: 'button', class: 'br-sec-link', text: 'Review what is sent to the AI', onclick: () => previewFlow(ta.value || '') }),
      ' · personal details are masked first');
    (ta.parentElement || ta).insertAdjacentElement('afterend', note);
  }

  // ---------------------------------------------------------------- voice note
  function addVoiceNote() {
    for (const label of ['Answer client questions by voice', 'Dictate the request']) {
      const b = d.querySelector(`button[aria-label="${label}"]`);
      if (!b || b.dataset.brVoice) continue;
      b.dataset.brVoice = '1';
      b.title = 'Uses your browser\'s speech recognition. In Chrome and Edge, audio is sent to Google or Microsoft to turn it into text.';
      b.insertAdjacentElement('afterend', el('span', { class: 'br-sec-note', style: 'display:block;flex-basis:100%', text: 'Voice uses your browser\'s speech service; in Chrome and Edge audio goes to Google or Microsoft.' }));
    }
  }

  // ---------------------------------------------------------------- media consent + EXIF strip
  function askMediaConsent(name, kind) {
    return new Promise((resolve) => {
      dialog('Send this file to the AI?', (dlg, close) => {
        const done = (v) => { close(); resolve(v); };
        dlg.append(
          el('p', { text: `"${name}" (${kind}) will be sent to Google Gemini to read its words.` }),
          el('p', { class: 'br-sec-hint', text: kind === 'image'
            ? 'Faces, names and anything visible in the image cannot be masked. Location and camera details are removed first.'
            : 'Voices, names and anything said or shown cannot be masked. The original recording is sent.' }),
          el('p', { class: 'br-sec-hint', text: tierText() }),
          actions(btn('Don\'t send', () => done(false)), btn('Send file', () => done(true), 'is-primary')),
        );
        dlg.addEventListener('close', () => resolve(false), { once: true });
      });
    });
  }
  async function reencodeImage(mime, b64) {
    try {
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(new Blob([u8], { type: mime }));
      const c = d.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      const out = await new Promise((r) => c.toBlob(r, mime, 0.92));
      if (!out || out.size > 3 * 1024 * 1024) return b64; // the server strips metadata too
      const buf = new Uint8Array(await out.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return btoa(s);
    } catch {
      return b64;
    }
  }
  const origFetch = w.fetch.bind(w);
  w.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (init?.method === 'POST' && /\/api\/extract$/.test(new URL(url, location.href).pathname) && typeof init.body === 'string') {
      let body;
      try { body = JSON.parse(init.body); } catch { return origFetch(input, init); }
      const kind = /^image\//.test(body.mimeType) ? 'image' : /^video\//.test(body.mimeType) ? 'video' : 'audio';
      if (!(await askMediaConsent(String(body.fileName || 'file').slice(0, 80), kind))) {
        return new Response(JSON.stringify({ error: { code: 'CANCELLED', message: 'You chose not to send this file to the AI.', retryable: false } }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      if (kind === 'image') body.data = await reencodeImage(body.mimeType, body.data);
      return origFetch(input, { ...init, body: JSON.stringify(body) });
    }
    return origFetch(input, init);
  };

  // ---------------------------------------------------------------- start
  function scan() { addPreviewLink(); addVoiceNote(); }
  function start() {
    addFab();
    scan();
    new MutationObserver(scan).observe(d.body, { childList: true, subtree: true });
    resetIdle();
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();

  w.__brPrivacyUI = { unlockFirst, showLock, openPanel, previewFlow, wipeFlow };
})();
