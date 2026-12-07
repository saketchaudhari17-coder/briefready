// Shareable brief links (roadmap: "Upgrade clipboard share into client-facing brief links").
// The Share button in the report (bundle function `me`, patched in tools/council-patches.cjs) calls
// window.__brShareBrief(brief, meta). The brief is packed into the link itself, after the "#":
//   https://<site>/brief/#b1.<deflate-raw, base64url JSON>
// The part after "#" is never sent to the server, so nothing is stored and no account is needed;
// the read-only page at /brief/ (site/brief/view.js) unpacks it in the client's browser.
// If anything here fails, __brShareBrief returns false and the app falls back to copying the text.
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

  async function buildUrl(brief, meta) {
    const origin = w.location?.origin || '';
    return `${origin}/brief/#${await encode(pack(brief, meta))}`;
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
    let url;
    try { url = await buildUrl(brief, meta); } catch { return false; }
    const title = str(brief?.title) || 'Project brief';
    const nav = w.navigator || {};
    if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ url }))) {
      try { await nav.share({ title, text: `Project brief: ${title}`, url }); return true; } catch (e) {
        if (e?.name === 'AbortError') return true;
      }
    }
    try {
      await nav.clipboard.writeText(url);
      toast('Brief link copied. Anyone with the link can open a read-only copy of this brief.', 'ok');
      return true;
    } catch {
      if (typeof w.prompt === 'function') { w.prompt('Copy this link to share the brief:', url); return true; }
      return false;
    }
  }

  w.__brBriefLink = { pack, encode, decode, buildUrl, VERSION };
  w.__brShareBrief = shareBrief;
})();
