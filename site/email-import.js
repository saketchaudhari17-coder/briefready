/* BriefReady email import (Round 3, improvement 2).
 *
 * Two ways in, next to the request box:
 *   - "Gmail": Google's own pop-up asks for read-only Gmail access (gmail.readonly). The browser
 *     talks to the Gmail API directly; the access token stays in this page's memory, is never sent
 *     to our server, and is revoked when the dialog closes. Needs window.BRIEFREADY_GMAIL.clientId
 *     (site/firebase-config.js) and, while the Google app is in testing mode, an account on its
 *     test-user list.
 *   - "Email file (.eml)": a message downloaded from Gmail ("Download message"), Outlook or any
 *     mail app. No sign-in, works for everyone.
 *
 * Both go through BREmail (email-parse.js): quoted history, signatures and forwarding headers are
 * removed and the thread is ordered oldest first. The user reviews and can edit every message.
 * The first included message fills the request box; the rest wait in the "Client's reply" step,
 * where each one is put in the reply box only when the user clicks. Nothing is analysed or
 * stored until the user presses the site's own buttons. */
(() => {
  'use strict';
  const E = window.BREmail;
  if (!E) return;

  const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
  const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
  const REPLIES_KEY = 'br-email-replies';
  const clientId = () => (window.BRIEFREADY_GMAIL && window.BRIEFREADY_GMAIL.clientId) || '';

  // ---------------------------------------------------------------- small helpers
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (typeof attrs === 'string') n.className = attrs;
    else if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : String(k));
    return n;
  }
  const ICON_MAIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/></svg>';
  const ICON_FILE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5"/></svg>';
  function iconButton(icon, label, cls, onclick) {
    const b = el('button', { type: 'button', class: cls, onclick });
    b.innerHTML = icon;
    b.append(el('span', null, label));
    return b;
  }
  function fmtDate(m) {
    if (m.dateMs) return new Date(m.dateMs).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    return m.date || '';
  }
  function shortFrom(s) { return String(s || '').replace(/\s*<[^>]*>\s*/, '').replace(/^"|"$/g, '').trim() || String(s || ''); }

  // React keeps the textarea's value in state: set it the way a keystroke would.
  function setReactValue(ta, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, value);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---------------------------------------------------------------- pending replies (session only)
  function loadReplies() { try { return JSON.parse(sessionStorage.getItem(REPLIES_KEY)) || null; } catch { return null; } }
  function saveReplies(v) { try { v ? sessionStorage.setItem(REPLIES_KEY, JSON.stringify(v)) : sessionStorage.removeItem(REPLIES_KEY); } catch { /* private mode */ } }

  // ---------------------------------------------------------------- Gmail (Google Identity Services token client)
  let gisPromise = null;
  function loadGis() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    if (!gisPromise) gisPromise = new Promise((resolve, reject) => {
      const s = el('script', { src: 'https://accounts.google.com/gsi/client', async: true });
      s.onload = () => resolve(); s.onerror = () => { gisPromise = null; reject(new Error('Could not reach Google sign-in. Check your connection and try again.')); };
      document.head.append(s);
    });
    return gisPromise;
  }
  let token = null;
  // Must run inside the click handler so the browser allows Google's pop-up.
  function requestToken() {
    return new Promise((resolve, reject) => {
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: clientId(), scope: SCOPE,
        callback: (r) => {
          if (r.error) return reject(new Error(r.error === 'access_denied' ? 'Gmail access was not allowed.' : `Google said: ${r.error_description || r.error}`));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return reject(new Error('Gmail read access was not ticked in the Google window. Try again and allow it.'));
          token = r.access_token; resolve(token);
        },
        error_callback: (e) => reject(new Error(e?.type === 'popup_closed' ? 'The Google window was closed before access was given.' : e?.type === 'popup_failed_to_open' ? 'Your browser blocked the Google window. Allow pop-ups for this site and try again.' : 'Google sign-in did not finish.')),
      });
      tc.requestAccessToken();
    });
  }
  function revoke() {
    if (token && window.google?.accounts?.oauth2) { try { google.accounts.oauth2.revoke(token, () => {}); } catch { /* ignore */ } }
    token = null;
  }
  window.addEventListener('pagehide', revoke);
  async function gmail(path) {
    const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) { token = null; throw new Error('Gmail access has expired. Press Search to sign in again.'); }
    if (res.status === 403) throw new Error('Gmail refused access. While BriefReady\'s Gmail import is in testing, only accounts on its test list can use it. Use "Email file (.eml)" instead.');
    if (res.status === 429) throw new Error('Gmail is busy. Wait a moment and try again.');
    if (!res.ok) throw new Error(`Gmail answered with an error (${res.status}). Try again.`);
    return res.json();
  }
  async function searchThreads(q) {
    const list = await gmail(`/threads?maxResults=12&q=${encodeURIComponent(q || 'in:inbox')}`);
    const ids = (list.threads || []).map((t) => t.id);
    return Promise.all(ids.map(async (id) => {
      const t = await gmail(`/threads/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`);
      const first = t.messages?.[0]; const last = t.messages?.[t.messages.length - 1];
      const hdr = (m, n) => m?.payload?.headers?.find((h) => h.name.toLowerCase() === n)?.value || '';
      return { id, subject: E.decodeWords(hdr(first, 'subject')) || '(no subject)', from: E.decodeWords(hdr(first, 'from')), count: t.messages?.length || 0, dateMs: Number(last?.internalDate) || null, snippet: E.htmlToText(last?.snippet || '') };
    }));
  }
  async function loadThread(id) {
    const t = await gmail(`/threads/${id}?format=full`);
    revoke(); // single-use read-only access: drop token as soon as the picked thread is read
    return E.thread((t.messages || []).map(E.fromGmail));
  }

  function applyImported(items, source) {
    const clean = items.filter((r) => r.text && r.text.trim());
    if (!clean.length) return false;
    const req = document.getElementById('request');
    if (!req) { say('Open the request box first (Open workspace or New request), then import again.', 'error'); return false; }
    const replies = clean.slice(1).map((r) => ({ from: r.from || '', when: r.when || '', text: r.text.trim(), used: false }));
    saveReplies(replies.length ? { at: Date.now(), source, items: replies } : null);
    setReactValue(req, clean[0].text.trim());
    dlg.close();
    req.focus();
    req.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    notice(replies.length
      ? `Request imported. After the review, ${replies.length === 1 ? 'the reply waits' : `the ${replies.length} replies wait`} in the "Client's reply" step.`
      : 'Request imported. Check it, then review it.');
    return true;
  }

  // ---------------------------------------------------------------- dialog
  let dlg, body, status, opener;
  function say(msg, tone) {
    status.textContent = msg || '';
    status.className = `bri-status${tone ? ' is-' + tone : ''}`;
  }
  function ensureDialog() {
    if (dlg) return;
    status = el('p', { class: 'bri-status', role: 'status', 'aria-live': 'polite' });
    body = el('div', 'bri-body');
    const close = el('button', { type: 'button', class: 'bri-x', 'aria-label': 'Close', onclick: () => dlg.close() }, '×');
    dlg = el('dialog', { class: 'bri-dlg', 'aria-labelledby': 'bri-title' },
      el('div', 'bri-head', el('h2', { id: 'bri-title' }, 'Import an email'), close),
      body, status);
    dlg.addEventListener('close', () => { revoke(); body.replaceChildren(); say(''); opener?.focus?.(); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // click on the backdrop
    document.body.append(dlg);
  }
  function open(fromButton) {
    ensureDialog();
    opener = fromButton;
    if (!dlg.open) dlg.showModal();
  }

  // Gmail search view
  function showGmail(fromButton) {
    open(fromButton);
    if (!clientId()) {
      body.replaceChildren(
        el('p', 'bri-lead', 'Gmail import is not switched on for this copy of BriefReady yet.'),
        el('p', 'bri-note', 'You can still import any email: in Gmail open the message, choose More (⋮) > Download message, then use "Email file (.eml)".'),
        el('div', 'bri-actions', fileButton('bri-btn is-primary')));
      return;
    }
    const input = el('input', { id: 'bri-q', type: 'search', class: 'bri-input', placeholder: 'e.g. website, from:client@example.com', autocomplete: 'off' });
    const list = el('ul', { class: 'bri-threads', 'aria-label': 'Email threads' });
    const btnSubmit = el('button', { type: 'submit', class: 'bri-btn is-primary' }, token ? 'Search' : 'Connect and search');
    const form = el('form', { class: 'bri-search', role: 'search' },
      el('label', { for: 'bri-q', class: 'bri-label' }, 'Search your Gmail'),
      el('div', 'bri-searchrow', input, btnSubmit));
    async function runSearch(query) {
      btnSubmit.disabled = true; say('Searching…');
      try {
        const threads = await searchThreads(query);
        list.replaceChildren(...threads.map((t) => el('li', 'bri-thread-row',
          el('button', { type: 'button', class: 'bri-thread', onclick: () => pickThread(t) },
            el('span', 'bri-thread-subj', t.subject),
            el('span', 'bri-thread-meta', `${shortFrom(t.from)} · ${t.count} message${t.count === 1 ? '' : 's'}${t.dateMs ? ' · ' + new Date(t.dateMs).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}`),
            t.snippet ? el('span', 'bri-thread-snip', t.snippet) : null),
          el('button', { type: 'button', class: 'bri-btn is-primary bri-thread-import', 'aria-label': `Import ${t.subject}`, onclick: () => quickImportThread(t) }, 'Import'))));
        say(threads.length ? `${threads.length} thread${threads.length === 1 ? '' : 's'} found. Press Import for 2-click import, or click a thread to review first.` : 'No threads found. Try other words, or the client\'s email address.');
      } catch (err) { say(err.message, 'error'); }
      finally { btnSubmit.disabled = false; }
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        if (!token) {
          if (!window.google?.accounts?.oauth2) { say('Loading Google sign-in…'); await loadGis(); say('Google sign-in is ready. Press the button again to connect.'); return; }
          say('Waiting for the Google window…');
          await requestToken();
          btnSubmit.textContent = 'Search';
        }
        await runSearch(input.value.trim());
      } catch (err) { say(err.message, 'error'); }
    });
    body.replaceChildren(
      el('p', 'bri-note', 'Read-only, used once. BriefReady reads only the thread you pick, here in your browser. The token stays in memory, nothing is stored, and access is revoked right after import.'),
      form, list,
      el('p', 'bri-alt', 'No Gmail access? ', fileButton('bri-link')));
    if (token) {
      runSearch('');
    } else if (window.google?.accounts?.oauth2) {
      // Two-click flow: connect immediately inside the Gmail button click gesture and list inbox threads.
      say('Waiting for the Google window…');
      requestToken().then(() => { btnSubmit.textContent = 'Search'; return runSearch(''); }).catch((err) => say(err.message, 'error'));
    } else {
      loadGis().catch(() => {}); // warm up so the Google window opens on the next press
    }
    input.focus();
  }
  async function pickThread(t) {
    try { say('Opening the thread…'); showReview(await loadThread(t.id), 'Gmail'); }
    catch (err) { say(err.message, 'error'); }
  }
  async function quickImportThread(t) {
    try {
      say('Importing the thread…');
      const thread = await loadThread(t.id);
      if (!thread.length) { say('This email has no readable text. Copy and paste it instead.', 'error'); return; }
      applyImported(thread.map((m) => ({ from: shortFrom(m.from), when: fmtDate(m), text: m.text })), 'Gmail');
    } catch (err) { say(err.message, 'error'); }
  }

  // .eml files
  let fileInput;
  function fileButton(cls) {
    return el('button', { type: 'button', class: cls, onclick: (e) => pickFiles(e.currentTarget) }, 'Choose email file (.eml)');
  }
  function pickFiles(fromButton) {
    if (!fileInput) {
      fileInput = el('input', { type: 'file', accept: '.eml,message/rfc822', multiple: true, hidden: true, 'aria-hidden': 'true' });
      fileInput.addEventListener('change', () => { readFiles([...fileInput.files]); fileInput.value = ''; });
      document.body.append(fileInput);
    }
    opener = fromButton;
    fileInput.click();
  }
  function readBinary(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result); r.onerror = () => reject(r.error);
      r.readAsBinaryString(file);
    });
  }
  async function readFiles(files) {
    if (!files.length) return;
    const keep = opener;
    open(keep);
    const bad = files.filter((f) => !/\.eml$/i.test(f.name) && f.type !== 'message/rfc822');
    if (bad.length === files.length) {
      body.replaceChildren(el('p', 'bri-lead', 'That is not an email file.'), el('p', 'bri-note', 'Choose a file ending in .eml. In Gmail: open the message, More (⋮) > Download message. In Outlook: drag the message to your desktop, or File > Save as.'), el('div', 'bri-actions', fileButton('bri-btn is-primary')));
      return;
    }
    if (files.some((f) => f.size > 15 * 1024 * 1024)) { body.replaceChildren(el('p', 'bri-lead', 'That email is larger than 15 MB, usually because of attachments. Forward just the text to yourself and download that message instead.')); return; }
    try {
      const msgs = (await Promise.all(files.filter((f) => !bad.includes(f)).map(readBinary))).map(E.parseEml);
      showReview(E.thread(msgs), 'file');
    } catch { body.replaceChildren(el('p', 'bri-lead', 'This email could not be read. Try downloading it again, or copy and paste its text.')); }
  }

  // Review view: every message, oldest first, editable; the first included one is the request.
  function showReview(thread, source) {
    if (!thread.length) { body.replaceChildren(el('p', 'bri-lead', 'This email has no readable text. Copy and paste it instead.')); say(''); return; }
    const rows = thread.map((m, i) => {
      const box = el('input', { type: 'checkbox', id: `bri-inc-${i}`, checked: true });
      const ta = el('textarea', { class: 'bri-text', id: `bri-text-${i}`, rows: Math.min(9, Math.max(3, m.text.split('\n').length + Math.ceil(m.text.length / (innerWidth < 640 ? 34 : 70)))), 'aria-label': `Text of message ${i + 1}` });
      ta.value = m.text;
      const role = el('span', 'bri-role');
      const card = el('li', 'bri-msg',
        el('div', 'bri-msg-head',
          el('label', { for: `bri-inc-${i}`, class: 'bri-inc' }, box, el('span', null, 'Include')),
          role,
          el('span', 'bri-msg-meta', [shortFrom(m.from), fmtDate(m)].filter(Boolean).join(' · '))),
        m.fromQuote ? el('p', 'bri-msg-note', 'Found in the quoted history of a later message.') : null,
        ta);
      return { m, box, ta, role, card };
    });
    const submit = el('button', { type: 'button', class: 'bri-btn is-primary' });
    function refresh() {
      const inc = rows.filter((r) => r.box.checked);
      rows.forEach((r) => {
        const k = inc.indexOf(r);
        r.card.classList.toggle('is-off', k === -1);
        r.ta.disabled = k === -1;
        r.role.textContent = k === -1 ? 'Left out' : k === 0 ? 'Request' : `Reply ${k}`;
        r.role.className = `bri-role${k === 0 ? ' is-request' : ''}`;
      });
      submit.disabled = !inc.length;
      submit.textContent = inc.length > 1 ? `Use as request + ${inc.length - 1} repl${inc.length === 2 ? 'y' : 'ies'}` : 'Use as request';
    }
    rows.forEach((r) => r.box.addEventListener('change', refresh));
    submit.addEventListener('click', () => {
      const inc = rows.filter((r) => r.box.checked && r.ta.value.trim());
      if (!inc.length) return;
      applyImported(inc.map((r) => ({ from: shortFrom(r.m.from), when: fmtDate(r.m), text: r.ta.value.trim() })), source);
    });
    refresh();
    body.replaceChildren(
      el('p', 'bri-lead', thread.length > 1 ? 'Oldest first. The first message you include becomes the request; later ones wait as client replies. You can edit any text.' : 'Check the text, edit it if you need to, then use it as the request.'),
      el('ol', { class: 'bri-msgs' }, rows.map((r) => r.card)),
      el('div', 'bri-actions', el('button', { type: 'button', class: 'bri-btn', onclick: () => dlg.close() }, 'Cancel'), submit));
    say(source === 'Gmail' ? 'Quoted history and signatures were removed. Emails and phone numbers are masked before the AI sees the text.' : 'Quoted history and signatures were removed.');
    rows[0].ta.focus();
  }

  // A short message under the import row.
  function notice(text) {
    const row = document.querySelector('.bri-row');
    if (!row) return;
    let n = row.querySelector('.bri-notice');
    if (!n) { n = el('p', { class: 'bri-notice', role: 'status' }); row.append(n); }
    n.textContent = text;
  }

  // ---------------------------------------------------------------- placement
  function placeRow() {
    const req = document.getElementById('request');
    if (!req || document.querySelector('.bri-row')) return;
    // Put the row just above "Add files", the other way of bringing a request in.
    const drop = [...document.querySelectorAll('p')].find((p) => /^Add files: drag and drop/.test(p.textContent.trim()));
    const dropBox = drop && drop.closest('label, [role=button], div[class*="border-dashed"]');
    const row = el('div', { class: 'bri-row no-print', role: 'group', 'aria-label': 'Import an email' },
      el('span', 'bri-row-label', 'Import an email'),
      iconButton(ICON_MAIL, 'Gmail', 'bri-chip', (e) => showGmail(e.currentTarget)),
      iconButton(ICON_FILE, 'Email file (.eml)', 'bri-chip', (e) => pickFiles(e.currentTarget)));
    if (dropBox && dropBox.parentElement) dropBox.parentElement.insertBefore(row, dropBox);
    else req.closest('div')?.after(row);
    if (clientId()) (window.requestIdleCallback || setTimeout)(() => loadGis().catch(() => {}));
  }

  // Waiting replies, shown in the "Client's reply" step.
  function placeReplies() {
    const ta = document.querySelector('textarea[aria-label="Client reply"]');
    const store = loadReplies();
    const old = document.querySelector('.bri-replies');
    if (!ta || !store || !store.items.some((r) => !r.used)) { old?.remove(); return; }
    const box = ta.closest('.no-print') || ta.parentElement;
    if (old && old.nextElementSibling === box && old.dataset.v === String(store.at) + store.items.map((r) => +r.used).join('')) return;
    old?.remove();
    const panel = el('section', { class: 'bri-replies no-print', 'aria-label': 'Replies from the imported email' },
      el('div', 'bri-replies-head',
        el('h4', null, 'From the imported email'),
        el('button', { type: 'button', class: 'bri-link', onclick: () => { saveReplies(null); placeReplies(); } }, 'Dismiss')),
      el('ol', null, store.items.map((r, i) => r.used ? null : el('li', null,
        el('p', 'bri-msg-meta', [`Reply ${i + 1}`, r.from, r.when].filter(Boolean).join(' · ')),
        el('p', 'bri-replies-text', r.text.length > 220 ? r.text.slice(0, 220) + '…' : r.text),
        el('button', { type: 'button', class: 'bri-btn', onclick: () => {
          setReactValue(ta, r.text);
          store.items[i].used = true; saveReplies(store);
          ta.focus();
          placeReplies();
        } }, 'Put in the reply box')))));
    panel.dataset.v = String(store.at) + store.items.map((r) => +r.used).join('');
    box.before(panel);
  }

  let queued = false;
  function tick() { queued = false; placeRow(); placeReplies(); }
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(tick); } })
    .observe(document.body, { childList: true, subtree: true });
  tick();

  window.BREmailImport = { readFiles, showReview }; // used by tests
})();
