// Shareable brief links (roadmap: "Upgrade clipboard share into client-facing brief links").
// The Share button in the report (bundle function `me`, patched in tools/council-patches.cjs) calls
// window.__brShareBrief(brief, meta). The brief is packed into the link itself, after the "#":
//   https://<site>/brief/#b1.<deflate-raw, base64url JSON>
// The part after "#" is never sent to the server, so nothing is stored and no account is needed;
// the read-only page at /brief/ (site/brief/view.js) unpacks it in the client's browser.
// If anything here fails, __brShareBrief returns false and the app falls back to copying the text.
//
// Before sharing, a small dialog says that anyone with the link can read it, and offers:
//  - a passcode lock: the brief is encrypted in the browser with AES-256-GCM, the key derived from the
//    passcode with PBKDF2-SHA-256 (600,000 iterations, random salt, random 96-bit IV, all in the link):
//      https://<site>/brief/#e1.<salt>.<iv>.<ciphertext>
//    The passcode never leaves the browser and is not in the link. Send it through another channel.
//  - an expiry date written INSIDE the brief. There is no server copy, so this is a soft expiry: the
//    page refuses to show it after that date, but whoever saved the link (and, for an unlocked link,
//    anyone who edits it) can still read the contents. It cannot be revoked once sent.
(function () {
  'use strict';
  const w = typeof window !== 'undefined' ? window : globalThis;

  const VERSION = 1;
  const MAX_STR = 4000;   // per field
  const MAX_LIST = 200;   // per list

  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, MAX_STR);
  const list = (v) => (Array.isArray(v) ? v.slice(0, MAX_LIST) : []);
  const nonEmpty = (a) => a.filter((x) => x !== '');

  /** The fields a client needs to read the brief, in a small versioned shape. Empty rows are dropped. */
  function pack(brief, meta = {}) {
    const b = brief || {};
    const score = Number(meta.readiness?.score);
    return {
      v: VERSION,
      title: str(b.title) || str(meta.projectTitle) || 'Project brief',
      overview: str(b.overview),
      sections: list(b.sections).map((s) => ({
        title: str(s?.title),
        rows: nonEmpty(list(s?.rows).map((r) => str(typeof r === 'string' ? r : r?.text))),
        pending: list(s?.pending)
          .map((p) => [str(p?.label), str(p?.value)])
          .filter(([l, v]) => l || v),
      })).filter((s) => s.title || s.rows.length || s.pending.length),
      openDecisions: nonEmpty(list(b.openDecisions).map((d) => str(typeof d === 'string' ? d : d?.text))),
      assumptions: nonEmpty(list(b.assumptions).map((a) => str(typeof a === 'string' ? a : a?.text))),
      readiness: Number.isFinite(score) ? { score: Math.round(score), label: str(meta.readiness?.label) } : null,
      at: new Date().toISOString(),
    };
  }

  function toB64url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64url(s) {
    const b = s.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b + '==='.slice((b.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }

  /** Payload -> "b1.<compressed>" (or "b0.<plain>" where the browser has no CompressionStream). */
  async function encode(payload) {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    if (typeof CompressionStream === 'function') {
      try { return 'b1.' + toB64url(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch { /* plain below */ }
    }
    return 'b0.' + toB64url(bytes);
  }

  // ---- Passcode lock (AES-256-GCM, PBKDF2-SHA-256) ----
  const ITERATIONS = 600000;
  async function deriveKey(passcode, salt) {
    const base = await w.crypto.subtle.importKey('raw', new TextEncoder().encode(String(passcode).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return w.crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  /** Inner token -> "e1.<salt>.<iv>.<ciphertext>" */
  async function lock(inner, passcode) {
    const salt = w.crypto.getRandomValues(new Uint8Array(16));
    const iv = w.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(passcode, salt);
    const ct = new Uint8Array(await w.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('briefready-brief-v1') }, key, new TextEncoder().encode(inner)));
    return `e1.${toB64url(salt)}.${toB64url(iv)}.${toB64url(ct)}`;
  }
  /** "e1.…" + passcode -> inner token. Throws "Wrong passcode" on any failure (GCM checks integrity). */
  async function unlock(token, passcode) {
    const m = /^e1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]+)$/.exec(String(token).replace(/^#/, ''));
    if (!m) throw new Error('Not a locked BriefReady brief link');
    try {
      const key = await deriveKey(passcode, fromB64url(m[1]));
      const pt = await w.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(m[2]), additionalData: new TextEncoder().encode('briefready-brief-v1') }, key, fromB64url(m[3]));
      return new TextDecoder().decode(pt);
    } catch {
      throw new Error('Wrong passcode');
    }
  }
  const isLocked = (token) => /^e1\./.test(String(token || '').replace(/^#/, ''));

  /** "b1.…" / "b0.…" -> payload. Throws on anything it does not recognise. */
  async function decode(token) {
    const t = String(token || '').replace(/^#/, '').trim();
    const m = /^b([01])\.([A-Za-z0-9_-]+)$/.exec(t);
    if (!m) throw new Error('Not a BriefReady brief link');
    let bytes = fromB64url(m[2]);
    if (m[1] === '1') {
      if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot open compressed brief links');
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    }
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || data.v !== VERSION || !Array.isArray(data.sections)) throw new Error('Unsupported brief link');
    return data;
  }

  /** opts: { passcode?, expiresDays? } */
  async function buildUrl(brief, meta, opts = {}) {
    const origin = w.location?.origin || '';
    const payload = pack(brief, meta);
    if (opts.expiresDays) payload.exp = new Date(Date.now() + Number(opts.expiresDays) * 86400000).toISOString();
    let token = await encode(payload);
    if (opts.passcode) token = await lock(token, opts.passcode);
    return `${origin}/brief/#${token}`;
  }

  /** Ask how to share: passcode and soft expiry. Resolves to options, or null if cancelled. */
  function askOptions() {
    const d = w.document;
    if (!d?.body || typeof d.createElement('dialog').showModal !== 'function') return Promise.resolve({});
    return new Promise((resolve) => {
      const dlg = d.createElement('dialog');
      dlg.className = 'br-sec-dialog';
      dlg.setAttribute('aria-labelledby', 'br-share-title');
      const h = d.createElement('h2');
      h.id = 'br-share-title';
      h.textContent = 'Share this brief as a link';
      const p = d.createElement('p');
      p.textContent = 'Anyone with this link can read this brief. The brief is inside the link itself; BriefReady keeps no copy.';
      const lockRow = d.createElement('label');
      lockRow.className = 'br-sec-row';
      const lockBox = d.createElement('input');
      lockBox.type = 'checkbox';
      lockRow.append(lockBox, d.createTextNode(' Lock with a passcode'));
      const pass = d.createElement('input');
      pass.type = 'password';
      pass.autocomplete = 'new-password';
      pass.placeholder = 'Passcode (at least 8 characters)';
      pass.minLength = 8;
      pass.hidden = true;
      pass.setAttribute('aria-label', 'Passcode');
      const passHint = d.createElement('p');
      passHint.className = 'br-sec-hint';
      passHint.hidden = true;
      passHint.textContent = 'Send the passcode separately (for example by phone), not with the link. A lost passcode cannot be recovered.';
      lockBox.onchange = () => { pass.hidden = passHint.hidden = !lockBox.checked; if (lockBox.checked) pass.focus(); };
      const expRow = d.createElement('label');
      expRow.className = 'br-sec-row';
      expRow.textContent = 'Stop opening after ';
      const exp = d.createElement('select');
      for (const [v, t] of [['', 'never'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']]) {
        const o = d.createElement('option');
        o.value = v;
        o.textContent = t;
        exp.appendChild(o);
      }
      expRow.appendChild(exp);
      const expHint = d.createElement('p');
      expHint.className = 'br-sec-hint';
      expHint.textContent = 'The page stops showing the brief after this date. It cannot be taken back sooner, and someone who saved the link may still read it.';
      const err = d.createElement('p');
      err.className = 'br-sec-error';
      err.setAttribute('role', 'alert');
      const actions = d.createElement('div');
      actions.className = 'br-sec-actions';
      const cancel = d.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Cancel';
      const ok = d.createElement('button');
      ok.type = 'button';
      ok.className = 'is-primary';
      ok.textContent = 'Create link';
      actions.append(cancel, ok);
      dlg.append(h, p, lockRow, pass, passHint, expRow, expHint, err, actions);
      const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
      cancel.onclick = () => done(null);
      dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
      ok.onclick = () => {
        if (lockBox.checked && pass.value.length < 8) { err.textContent = 'Use a passcode of at least 8 characters.'; pass.focus(); return; }
        done({ passcode: lockBox.checked ? pass.value : '', expiresDays: exp.value ? Number(exp.value) : 0 });
      };
      d.body.appendChild(dlg);
      dlg.showModal();
    });
  }

  function toast(message, tone) {
    const d = w.document;
    if (!d?.body) return;
    d.querySelector('.br-link-toast')?.remove();
    const n = d.createElement('div');
    n.className = 'br-link-toast';
    n.setAttribute('role', 'status');
    n.textContent = message;
    n.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;max-width:min(92vw,520px);'
      + 'padding:12px 16px;border-radius:14px;font:500 14px/1.4 "IBM Plex Sans",system-ui,sans-serif;'
      + 'box-shadow:0 12px 28px -12px rgb(0 0 0/.45);border:1px solid var(--t-line,#d4c8b4);'
      + (tone === 'warn'
        ? 'background:var(--t-vague-bg,#fbe5bd);color:var(--t-vague,#8f5400);'
        : 'background:var(--t-paper,#fdfaf4);color:var(--t-ink,#191612);');
    d.body.appendChild(n);
    setTimeout(() => n.remove(), 4200);
  }

  /** Called by the report's Share button. true = handled; false = let the app copy the plain text instead. */
  async function shareBrief(brief, meta) {
    const opts = await askOptions();
    if (opts === null) return true; // cancelled: nothing to copy
    let url;
    try { url = await buildUrl(brief, meta, opts); } catch { return false; }
    const title = str(brief?.title) || 'Project brief';
    const nav = w.navigator || {};
    if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ url }))) {
      try { await nav.share({ title, text: `Project brief: ${title}`, url }); return true; } catch (e) {
        if (e?.name === 'AbortError') return true;
      }
    }
    try {
      await nav.clipboard.writeText(url);
      toast(opts.passcode
        ? 'Locked brief link copied. Send the passcode separately.'
        : 'Brief link copied. Anyone with the link can read this brief.', 'ok');
      return true;
    } catch {
      if (typeof w.prompt === 'function') { w.prompt('Copy this link to share the brief:', url); return true; }
      return false;
    }
  }

  w.__brBriefLink = { pack, encode, decode, buildUrl, lock, unlock, isLocked, VERSION, ITERATIONS };
  w.__brShareBrief = shareBrief;
})();
