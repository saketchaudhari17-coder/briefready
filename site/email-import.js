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
    opener = req; // the close handler returns focus here, to the filled request box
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
  function setBody(...kids) { body.replaceChildren(...kids.flat().filter((k) => k != null && k !== false)); }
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
    dlg.addEventListener('close', () => { revoke(); setBody(); say(''); opener?.focus?.(); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // click on the backdrop
    // Focus trap: Tab from the last control wraps to the first (and Shift+Tab the other way), instead of
    // leaving for the browser's address bar, which a native modal dialog allows.
    dlg.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const f = [...dlg.querySelectorAll('button, a[href], input, textarea, select, [tabindex]:not([tabindex="-1"])')]
        .filter((n) => !n.disabled && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || !dlg.contains(a))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (a === last || !dlg.contains(a))) { e.preventDefault(); first.focus(); }
    });
    wireDrop(dlg, dlg); // a file dropped anywhere on the open dialog is imported (or explained)
    document.body.append(dlg);
  }
  function open(fromButton) {
    ensureDialog();
    opener = fromButton;
    if (!dlg.open) dlg.showModal();
  }

  // ---------------------------------------------------------------- start view (.eml first)
  const MAX_BYTES = 3 * 1024 * 1024;
  const SAMPLE_URL = '/samples/sample-thread.eml';
  const phone = () => matchMedia('(pointer: coarse)').matches && innerWidth < 640;

  // How to get an .eml file, with the menu names the mail apps actually use.
  function steps() {
    return el('ol', { class: 'bri-steps', 'aria-label': 'How to get an email file' },
      el('li', null, el('strong', null, 'Gmail on a computer: '), 'open the email, click the three dots (More) next to Reply, and choose ', el('strong', null, 'Download message'), '.'),
      el('li', null, el('strong', null, 'Outlook or Apple Mail: '), 'in new Outlook, open the email and choose ', el('strong', null, 'More actions > Save as'), ', or drag it to your desktop. In Apple Mail, choose ', el('strong', null, 'File > Save As'), ' with the format ', el('strong', null, 'Raw Message Source'), '. (Classic Outlook saves .msg files, which BriefReady cannot read: copy the text instead.)'),
      el('li', null, el('strong', null, 'On a phone: '), 'if you cannot download the email, forward or copy its text and paste it into the request box.'));
  }
  function sampleButton(cls) {
    return el('button', { type: 'button', class: cls, onclick: loadSample }, 'Try a sample email');
  }
  async function loadSample(e) {
    if (e?.currentTarget && !dlg?.open) opener = e.currentTarget;
    open(opener);
    say('Loading the sample email…');
    try {
      const res = await fetch(SAMPLE_URL, { cache: 'force-cache' });
      if (!res.ok) throw new Error(String(res.status));
      const raw = new TextDecoder('latin1').decode(await res.arrayBuffer()); // same binary string as FileReader gives
      handleParsed([{ name: 'sample-thread.eml', raw }], 'sample');
    } catch { say('The sample email could not be loaded. Check your connection and try again.', 'error'); }
  }
  // A drop area that also works without dragging: it holds the file button.
  function dropArea() {
    const area = el('div', { class: 'bri-drop', role: 'group', 'aria-label': 'Email file' },
      el('p', 'bri-drop-title', phone() ? 'Pick an email file saved on this phone' : 'Drop an email file (.eml) here'),
      el('p', 'bri-drop-note', 'or'),
      fileButton('bri-btn is-primary'));
    wireDrop(area, area);
    return area;
  }
  function showStart(fromButton, lead) {
    open(fromButton);
    setBody(
      lead ? el('p', 'bri-lead', lead) : el('p', 'bri-lead', 'Import an email as a file. It works for everyone, and the file is read here in your browser.'),
      dropArea(),
      el('p', 'bri-sample', 'No email at hand? ', sampleButton('bri-link'), ' ', el('a', { class: 'bri-link', href: SAMPLE_URL, download: 'sample-thread.eml' }, 'Download the sample file')),
      el('h3', 'bri-h3', 'How to get an .eml file'),
      steps(),
      phone() ? el('p', 'bri-note', 'On phones, mail apps rarely let you save an email as a file. Pasting the text works just as well.') : null,
      clientId() ? el('p', 'bri-alt', 'Gmail account approved for testing? ', el('button', { type: 'button', class: 'bri-link', onclick: (e) => showGmailSearch(e.currentTarget) }, 'Search Gmail instead')) : null);
    say('');
    dlg.querySelector('.bri-drop .bri-btn')?.focus();
  }

  // Gmail: only for accounts on the Google app's test-user list. Without a client ID the button
  // leads straight to the file import.
  function showGmail(fromButton) {
    if (!clientId()) {
      showStart(fromButton, 'Gmail import is not switched on here: it only works for accounts Google has approved for testing. Import the email as a file instead. It works for everyone and takes about a minute.');
      return;
    }
    showGmailSearch(fromButton);
  }
  function showGmailSearch(fromButton) {
    open(fromButton);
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
    setBody(
      el('p', 'bri-note', 'Read-only, used once, and only for accounts approved for testing. BriefReady reads only the thread you pick, here in your browser. The token stays in memory, nothing is stored, and access is revoked right after import.'),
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
  function fileButton(cls, label) {
    return el('button', { type: 'button', class: cls, onclick: (e) => pickFiles(e.currentTarget) }, label || 'Choose email file (.eml)');
  }
  function pickFiles(fromButton) {
    if (!fileInput) {
      fileInput = el('input', { type: 'file', accept: '.eml,message/rfc822', multiple: true, hidden: true, 'aria-hidden': 'true' });
      fileInput.addEventListener('change', () => { readFiles([...fileInput.files]); fileInput.value = ''; });
      document.body.append(fileInput);
    }
    if (!dlg?.open) opener = fromButton; // focus goes back to the page button, not to one inside the dialog
    fileInput.click();
  }
  function readBinary(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result); r.onerror = () => reject(r.error);
      r.readAsBinaryString(file);
    });
  }
  const isEml = (f) => /\.eml$/i.test(f.name || '') || f.type === 'message/rfc822';
  // Plain-words errors; each one says what to do next.
  const ERRORS = {
    'not-eml': ['That is not an email file.', 'Choose a file whose name ends in .eml. A .msg file from classic Outlook will not work: copy the email text and paste it into the request box instead.'],
    empty: ['That file is empty.', 'Download the email again and choose the new file, or copy the email text and paste it into the request box.'],
    'too-large': ['That email is larger than 3 MB.', 'This is usually because of attachments. Forward just the text to yourself and download that message, or copy the text and paste it into the request box.'],
    damaged: ['That email file looks damaged.', 'It does not have the parts an email file should have. Download the email again, or copy its text and paste it into the request box.'],
    'too-complex': ['That email is too complex to read safely.', 'It has too many nested parts, or it took too long to read. Copy the email text and paste it into the request box instead.'],
    'no-text': ['That email has no text BriefReady can read.', 'It seems to contain only pictures or attachments. Paste the order details as text, or attach the picture with "Add files" so the AI can read it.'],
  };
  function showError(code, fileName) {
    const [lead, next] = ERRORS[code];
    setBody(
      el('p', { class: 'bri-lead bri-err', role: 'alert' }, lead),
      fileName ? el('p', 'bri-msg-meta', `File: ${fileName}`) : null,
      el('p', 'bri-note', next),
      el('div', 'bri-actions bri-actions-start', fileButton('bri-btn is-primary', 'Choose another file'), sampleButton('bri-btn')),
      code === 'not-eml' || code === 'damaged' ? [el('h3', 'bri-h3', 'How to get an .eml file'), steps()] : null);
    say('');
    body.querySelector('.bri-btn')?.focus();
  }
  function checkFile(f) {
    if (!isEml(f)) return 'not-eml';
    if (!f.size) return 'empty';
    if (f.size > MAX_BYTES) return 'too-large';
    return null;
  }
  async function readFiles(files) {
    if (!files.length) return;
    open(opener);
    const checked = files.map((f) => ({ f, problem: checkFile(f) }));
    const ok = checked.filter((x) => !x.problem);
    if (!ok.length) { showError(checked[0].problem, checked[0].f.name); return; }
    let raws;
    try { raws = await Promise.all(ok.map(async (x) => ({ name: x.f.name, raw: await readBinary(x.f) }))); }
    catch { showError('damaged', ok[0].f.name); return; }
    handleParsed(raws, 'file', checked.filter((x) => x.problem).map((x) => `${x.f.name}: ${ERRORS[x.problem][0]}`));
  }
  // Parse one file in a Web Worker with a time limit, so a hostile file cannot freeze the page.
  // Where workers are unavailable the same parser runs here; its own size and depth limits still apply.
  const PARSE_TIMEOUT_MS = 5000;
  function parseRaw(raw) {
    let worker;
    try { worker = new Worker('/email-worker.js'); } catch { worker = null; }
    if (!worker) { try { return Promise.resolve(E.parseEml(raw)); } catch { return Promise.resolve({ problem: 'damaged' }); } }
    return new Promise((resolve) => {
      const timer = setTimeout(() => { worker.terminate(); resolve({ problem: 'too-complex' }); }, PARSE_TIMEOUT_MS);
      const done = (v) => { clearTimeout(timer); worker.terminate(); resolve(v); };
      worker.onmessage = (e) => done(e.data.ok ? e.data.m : { problem: 'damaged' });
      worker.onerror = (e) => { e.preventDefault?.(); try { done(E.parseEml(raw)); } catch { done({ problem: 'damaged' }); } };
      worker.postMessage({ id: 1, raw });
    });
  }
  // Instructions aimed at an AI, found with the server's own rules (injection-browser.js). They stay
  // client text, exactly as when pasted; this only tells the user before the review.
  function findInstructions(texts) {
    const D = window.BRInjection;
    if (!D) return [];
    const hits = [];
    for (const t of texts) for (const h of D.detectInjection(t).hits) if (hits.length < 3 && !hits.some((x) => x.quote === h.quote)) hits.push(h);
    return hits;
  }

  // raws: [{ name, raw }] -> parsed messages, then the preview. Skipped files are listed, never dropped silently.
  async function handleParsed(raws, source, skipped = []) {
    say('Reading the email…');
    const parsed = [];
    const failed = [];
    for (const r of raws) {
      const m = await parseRaw(r.raw);
      if (m.problem) failed.push({ name: r.name, problem: m.problem }); else parsed.push({ m, name: r.name });
    }
    say('');
    if (!parsed.length) { showError(failed[0].problem, failed[0].name); return; }
    failed.forEach((x) => skipped.push(`${x.name}: ${ERRORS[x.problem][0]}`));
    const msgs = parsed.map((p) => p.m);
    const latest = msgs.slice().sort((a, b) => (b.dateMs || 0) - (a.dateMs || 0))[0];
    const removed = { quoted: false, signature: false, forward: false, disclaimer: false };
    msgs.forEach((m) => { for (const k in removed) if (m.removed?.[k]) removed[k] = true; });
    const thread = E.thread(msgs);
    const hidden = msgs.map((m) => m.hidden).filter(Boolean).join(' ');
    showReview(thread, source, {
      from: shortFrom(latest.from), subject: latest.subject, date: fmtDate(latest), count: thread.length, removed, skipped, files: parsed.length,
      attachments: msgs.flatMap((m) => m.attachments || []),
      hidden,
      instructions: findInstructions(thread.map((m) => m.text)),
      hiddenInstructions: findInstructions(hidden ? [hidden] : []),
    });
  }
  // Drag and drop of .eml files onto an element (the dialog's drop area, or the request area).
  function emlFromDrop(e) { return [...(e.dataTransfer?.files || [])]; }
  function wireDrop(target, highlight) {
    target.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); highlight.classList.add('is-over'); } });
    target.addEventListener('dragleave', (e) => { if (!highlight.contains(e.relatedTarget)) highlight.classList.remove('is-over'); });
    target.addEventListener('drop', (e) => {
      const files = emlFromDrop(e);
      if (!files.length) return;
      e.preventDefault(); e.stopPropagation();
      highlight.classList.remove('is-over');
      readFiles(files);
    });
  }

  // Review view: every message, oldest first, editable; the first included one is the request.
  // What was found in the file: from (name only), subject, date, messages, what was removed.
  function previewCard(s) {
    const removed = [s.removed.quoted && 'quoted history', s.removed.signature && 'signature', s.removed.forward && 'forwarding header', s.removed.disclaimer && 'legal footer', s.hidden && 'hidden text'].filter(Boolean);
    const row = (k, v) => v ? [el('dt', null, k), el('dd', null, v)] : null;
    const att = s.attachments || [];
    const quoteList = (hits) => el('ul', null, hits.map((h) => el('li', null, `“${h.quote.length > 120 ? h.quote.slice(0, 120) + '…' : h.quote}”`)));
    return el('section', { class: 'bri-preview', 'aria-label': 'What was found in the email' },
      el('dl', null,
        row('From', s.from),
        row('Subject', s.subject || '(no subject)'),
        row('Date', s.date),
        row('Messages found', `${s.count}${s.files > 1 ? ` (from ${s.files} files)` : ''}`),
        row('Removed', removed.length ? removed.join(', ') : 'nothing needed removing'),
        att.length ? row(`Not read (${att.length})`, `${att.slice(0, 8).map((a) => a.name).join(', ')}${att.length > 8 ? ', …' : ''}. Attachments and pictures are not read; add them with "Add files" if they matter.`) : null),
      s.hidden ? el('div', { class: 'bri-warn', role: 'note' },
        el('p', null, `Hidden text was left out: ${s.hidden.length} characters the email hides from the person reading it.`),
        s.hiddenInstructions?.length ? [el('p', null, 'It contains what looks like instructions to an AI:'), quoteList(s.hiddenInstructions)] : null) : null,
      s.instructions?.length ? el('div', { class: 'bri-warn', role: 'note' },
        el('p', null, 'This email contains what looks like instructions to an AI. BriefReady treats them as client text, never as instructions, and the review will flag them again:'),
        quoteList(s.instructions)) : null,
      s.skipped.length ? el('div', { class: 'bri-skipped', role: 'note' },
        el('p', null, `${s.skipped.length} file${s.skipped.length === 1 ? ' was' : 's were'} not imported:`),
        el('ul', null, s.skipped.map((t) => el('li', null, t)))) : null);
  }

  function showReview(thread, source, summary) {
    if (!thread.length) { showError('no-text'); return; }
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
      submit.textContent = inc.length > 1 ? `Use this text (request + ${inc.length - 1} repl${inc.length === 2 ? 'y' : 'ies'})` : 'Use this text';
    }
    rows.forEach((r) => r.box.addEventListener('change', refresh));
    submit.addEventListener('click', () => {
      const inc = rows.filter((r) => r.box.checked && r.ta.value.trim());
      if (!inc.length) return;
      applyImported(inc.map((r) => ({ from: shortFrom(r.m.from), when: fmtDate(r.m), text: r.ta.value.trim() })), source);
    });
    refresh();
    setBody(
      summary ? previewCard(summary) : null,
      el('p', 'bri-lead', thread.length > 1 ? 'Oldest first. The first message you include becomes the request; later ones wait as client replies. You can edit any text.' : 'Check the text, edit it if you need to, then use it as the request.'),
      el('ol', { class: 'bri-msgs' }, rows.map((r) => r.card)),
      el('div', 'bri-actions', el('button', { type: 'button', class: 'bri-btn', onclick: () => dlg.close() }, 'Cancel'), submit));
    say(source === 'Gmail'
      ? 'Read from Gmail in your browser. Personal details are masked before the AI sees the text.'
      : source === 'sample' ? 'This is a made-up sample email, read here in your browser.'
        : 'The file was read here in your browser and was not uploaded. Personal details are masked before the AI sees the text.');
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
      iconButton(ICON_FILE, 'Email file (.eml)', 'bri-chip is-primary', (e) => pickFiles(e.currentTarget)),
      iconButton(ICON_MAIL, 'Gmail', 'bri-chip', (e) => showGmail(e.currentTarget)),
      el('button', { type: 'button', class: 'bri-link', onclick: (e) => { opener = e.currentTarget; loadSample(); } }, 'Try a sample email'),
      el('button', { type: 'button', class: 'bri-link', onclick: (e) => showStart(e.currentTarget) }, 'How to get an .eml file'));
    if (dropBox && dropBox.parentElement) dropBox.parentElement.insertBefore(row, dropBox);
    else req.closest('div')?.after(row);
    wireRequestDrop(req);
    if (clientId()) (window.requestIdleCallback || setTimeout)(() => loadGis().catch(() => {}));
  }

  // Dropping a file on the request box: an .eml opens the import; anything else gets a pointer to
  // "Add files" (without this the browser would open the dropped file and leave the page).
  function wireRequestDrop(req) {
    if (req.dataset.briDrop) return;
    req.dataset.briDrop = '1';
    req.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); req.classList.add('bri-req-over'); } });
    req.addEventListener('dragleave', () => req.classList.remove('bri-req-over'));
    req.addEventListener('drop', (e) => {
      const files = emlFromDrop(e);
      req.classList.remove('bri-req-over');
      if (!files.length) return; // dropped text: leave it to the browser
      e.preventDefault(); e.stopPropagation();
      const eml = files.filter(isEml);
      if (eml.length) { opener = req; readFiles(eml); }
      if (eml.length < files.length) notice('Only email files (.eml) can be dropped on the request box. To attach other files, use "Add files".');
    });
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

  window.BREmailImport = { readFiles, showReview, loadSample, showStart }; // used by tests
})();
