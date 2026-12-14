/* BriefReady email parsing (no DOM, no network). Used by email-import.js in the browser and by
 * server/test/email-parse.test.js in Node.
 *
 *   BREmail.parseEml(binaryString)   one .eml file  -> { from, to, subject, date, text, earlier: [...] }
 *   BREmail.fromGmail(message)       one Gmail API message (format=full) -> same shape
 *   BREmail.clean(text)              strip quoted history, signatures and forwarding headers
 *   BREmail.thread(messages)         oldest first; the first is the request, the rest are replies
 *
 * Nothing here decides anything about the request: it only turns an email into the text a person
 * would have pasted. The analysis and the quote checks run on that text, exactly as for a paste.
 *
 * Hostile files: every loop here is linear in the input, and LIMITS caps the size, the MIME nesting
 * depth and the number of parts. HTML is never put into a page: a small scanner turns it into text,
 * never loads images or links, and sets aside text the email hides from readers (reported, not used).
 * In the browser this file runs in a Web Worker with a time limit (email-worker.js). */
(function (root) {
  'use strict';

  const LIMITS = { maxChars: 4 * 1024 * 1024, maxDepth: 12, maxParts: 300, maxHtmlChars: 1024 * 1024, maxAttachments: 50 };

  // ---------------------------------------------------------------- bytes and charsets
  function bytesOf(binary) {
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i) & 0xff;
    return out;
  }
  function decodeBytes(bytes, charset) {
    const cs = (charset || 'utf-8').toLowerCase().replace(/^"|"$/g, '').trim();
    // ISO-8859-1 mail is very often really Windows-1252 (curly quotes, rupee-less euro signs); the
    // WHATWG decoder treats them the same way, so name it explicitly.
    const label = cs === 'us-ascii' ? 'utf-8' : /^(iso-?8859-1|latin-?1|cp1252)$/.test(cs) ? 'windows-1252' : cs;
    try { return new TextDecoder(label).decode(bytes); }
    catch { return new TextDecoder('utf-8').decode(bytes); }
  }
  function base64ToBinary(s) {
    const clean = String(s).replace(/[^A-Za-z0-9+/=_-]/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = clean + '==='.slice((clean.length + 3) % 4);
    return typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('binary');
  }
  function qpToBinary(s) {
    return String(s).replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }

  // RFC 2047 encoded words in headers: =?UTF-8?B?...?= and =?UTF-8?Q?...?=
  function decodeWords(v) {
    return String(v || '')
      .replace(/\?=\s+=\?/g, '?==?')
      .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs, enc, data) => {
        const bin = enc.toUpperCase() === 'B' ? base64ToBinary(data) : qpToBinary(data.replace(/_/g, ' '));
        return decodeBytes(bytesOf(bin), cs);
      });
  }

  // ---------------------------------------------------------------- MIME
  function splitHeadersBody(raw) {
    const m = /\r?\n\r?\n/.exec(raw);
    if (!m) return { head: raw, body: '' };
    return { head: raw.slice(0, m.index), body: raw.slice(m.index + m[0].length) };
  }
  function parseHeaders(head) {
    const h = {};
    head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach((line) => {
      const i = line.indexOf(':');
      if (i < 1) return;
      const k = line.slice(0, i).trim().toLowerCase();
      if (!(k in h)) h[k] = line.slice(i + 1).trim();
    });
    return h;
  }
  function param(value, name) {
    const m = new RegExp(`${name}\\s*=\\s*("([^"]*)"|[^;\\s]+)`, 'i').exec(value || '');
    return m ? (m[2] !== undefined ? m[2] : m[1]) : '';
  }

  // A part's file name: filename*=UTF-8''... (RFC 2231), filename="..." or the older name="...".
  function partName(h) {
    const d = h['content-disposition'] || '';
    const ext = param(d, 'filename\\*') || param(h['content-type'] || '', 'name\\*');
    if (ext) {
      const m = /^([^']*)'[^']*'(.*)$/.exec(ext);
      const pct = (m ? m[2] : ext).replace(/%([0-9A-Fa-f]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16)));
      return decodeBytes(bytesOf(pct), m ? m[1] : 'utf-8');
    }
    return decodeWords(param(d, 'filename') || param(h['content-type'] || '', 'name'));
  }

  // Walk a MIME entity and collect its text/plain and text/html parts. Attachments and inline images
  // are never decoded: only their names are kept, so the user can be told they were not read.
  // `info` counts what was seen, so a caller can tell an image-only, damaged or hostile email apart.
  function newInfo() { return { other: 0, brokenMultipart: 0, parts: 0, tooDeep: false, tooMany: false, attachments: [] }; }
  function collectParts(raw, out, info, depth) {
    info = info || newInfo();
    depth = depth || 0;
    if (depth > LIMITS.maxDepth) { info.tooDeep = true; return; }
    if (++info.parts > LIMITS.maxParts) { info.tooMany = true; return; }
    const { head, body } = splitHeadersBody(raw);
    const h = parseHeaders(head);
    const type = (h['content-type'] || 'text/plain').split(';')[0].trim().toLowerCase();
    const disposition = (h['content-disposition'] || '').toLowerCase();
    if (type.startsWith('multipart/')) {
      const boundary = param(h['content-type'], 'boundary');
      if (!boundary || !body.includes(`--${boundary}`)) { info.brokenMultipart++; return; }
      const pieces = body.split(`--${boundary}`);
      for (const p of pieces.slice(1)) {
        if (info.tooMany || info.tooDeep) return;
        if (/^--/.test(p)) break; // the closing delimiter: the rest is the epilogue
        const part = p.replace(/^[ \t]*\r?\n/, '').replace(/\r?\n$/, '');
        if (part.trim()) collectParts(part, out, info, depth + 1);
      }
      return;
    }
    if (type === 'message/rfc822') { collectParts(body, out, info, depth + 1); return; }
    const name = partName(h);
    if (disposition.startsWith('attachment') || (name && disposition.startsWith('inline') && type !== 'text/plain' && type !== 'text/html') || (type !== 'text/plain' && type !== 'text/html')) {
      info.other++;
      if (info.attachments.length < LIMITS.maxAttachments) info.attachments.push({ name: name || `(unnamed ${type})`, type, inline: !disposition.startsWith('attachment') });
      return;
    }
    const cte = (h['content-transfer-encoding'] || '').toLowerCase();
    const bin = cte === 'base64' ? base64ToBinary(body) : cte === 'quoted-printable' ? qpToBinary(body) : body;
    out.push({ type, text: decodeBytes(bytesOf(bin), param(h['content-type'], 'charset')) });
  }

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
  function decodeEntities(s) {
    return s.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,8}\d?);/gi, (m, e) => {
      if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    });
  }
  const SKIP_CONTENT = new Set(['script', 'style', 'head', 'title', 'noscript', 'template', 'svg', 'object', 'iframe', 'xml']);
  const VOID = new Set(['br', 'img', 'hr', 'meta', 'link', 'input', 'wbr', 'col', 'area', 'base', 'source', 'track', 'embed', 'param']);
  const BLOCK = new Set(['p', 'div', 'li', 'tr', 'table', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'section', 'article', 'header', 'footer', 'center', 'dl', 'dt', 'dd']);
  // Ways an email hides text from the person reading it (often used to slip instructions to AI tools).
  const HIDDEN_STYLE = /(display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:\.0+)?(?:px|pt|em|rem|%)?\s*(?:;|$|!)|opacity\s*:\s*0(?:\.0+)?\s*(?:;|$|!)|max-height\s*:\s*0(?:px)?\s*(?:;|$|!)|mso-hide\s*:\s*all)/i;

  /** HTML to text with a single forward scan (no backtracking patterns). Returns { text, hidden }.
   *  Nothing is fetched: images, links and styles are dropped; only the text people can see is kept. */
  function htmlToTextInfo(input) {
    const html = String(input || '').slice(0, LIMITS.maxHtmlChars);
    const lower = html.toLowerCase();
    const lines = [];
    let line = '', lineDepth = 0, depth = 0, pre = 0;
    const hidden = [];
    const stack = []; // { name, hidden }: at most MAX_STACK open elements are tracked
    const MAX_STACK = 256;
    let hiddenOpen = 0; // how many open elements in the stack hide their content
    const hiddenNow = () => hiddenOpen > 0;
    const popTo = (n) => { while (stack.length > n) if (stack.pop().hidden) hiddenOpen--; };
    const newline = () => { lines.push(('> '.repeat(lineDepth) + line).replace(/[ \t]+$/, '')); line = ''; lineDepth = depth; };
    const addText = (t) => {
      if (!t) return;
      if (hiddenNow()) { hidden.push(decodeEntities(t).replace(/\s+/g, ' ')); return; }
      const parts = pre ? decodeEntities(t).split('\n') : [decodeEntities(t).replace(/\s+/g, ' ')];
      parts.forEach((p, i) => {
        if (i) newline();
        if (!line) { lineDepth = depth; p = p.replace(/^\s+/, ''); }
        line += p;
      });
    };
    let i = 0;
    while (i < html.length) {
      const lt = html.indexOf('<', i);
      if (lt === -1) { addText(html.slice(i)); break; }
      addText(html.slice(i, lt));
      if (html.startsWith('<!--', lt)) { const end = html.indexOf('-->', lt + 4); i = end === -1 ? html.length : end + 3; continue; }
      const gt = html.indexOf('>', lt + 1);
      if (gt === -1) break; // an unclosed tag at the end: drop it
      const tag = html.slice(lt + 1, gt);
      i = gt + 1;
      const m = /^(\/?)([a-zA-Z][a-zA-Z0-9:-]*)/.exec(tag);
      if (!m) continue; // <!DOCTYPE ...>, <?xml ...>, stray "<"
      const closing = !!m[1];
      const name = m[2].toLowerCase();
      if (!closing && SKIP_CONTENT.has(name)) {
        const end = lower.indexOf(`</${name}`, i);
        i = end === -1 ? html.length : (lower.indexOf('>', end) + 1 || html.length);
        continue;
      }
      if (closing) {
        // Close the nearest open element with this name (looking back at most 64 levels).
        for (let k = stack.length - 1, n = 0; k >= 0 && n < 64; k--, n++) if (stack[k].name === name) { popTo(k); break; }
        if (name === 'blockquote') { if (line) newline(); depth = Math.max(0, depth - 1); lineDepth = depth; }
        else if (name === 'pre') { pre = Math.max(0, pre - 1); newline(); }
        else if (BLOCK.has(name) && !hiddenNow()) { if (line) newline(); }
        continue;
      }
      const attrs = tag.slice(m[0].length);
      const isHidden = HIDDEN_STYLE.test((/style\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs) || []).slice(1).find((v) => v != null) || '') || /(^|\s)hidden(\s|=|$|\/)/i.test(attrs);
      if (!VOID.has(name) && !/\/\s*$/.test(tag)) {
        if (stack.length >= MAX_STACK) { if (stack.shift().hidden) hiddenOpen--; }
        stack.push({ name, hidden: isHidden });
        if (isHidden) hiddenOpen++;
      } else if (isHidden) continue; // a hidden void element (an image) has no text anyway
      if (hiddenNow()) continue;
      if (name === 'br') newline();
      else if (name === 'blockquote') { if (line) newline(); depth++; lineDepth = depth; }
      else if (name === 'pre') { if (line) newline(); pre++; }
      else if (name === 'li') { if (line) newline(); line = '- '; lineDepth = depth; }
      else if (BLOCK.has(name) && line) newline();
    }
    if (line) newline();
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    return { text, hidden: hidden.join(' ').replace(/\s+/g, ' ').trim() };
  }
  function htmlToText(html) { return htmlToTextInfo(html).text; }

  // Image placeholders that mail apps put into the plain-text part ("[image: logo.png]", "[cid:...]").
  function dropImagePlaceholders(t) { return t.replace(/\[(?:image|cid):[^\]\n]{0,300}\]/gi, '').replace(/[ \t]+$/gm, ''); }

  function bestText(parts) {
    const plain = parts.find((p) => p.type === 'text/plain' && p.text.trim());
    if (plain) return { text: dropImagePlaceholders(plain.text), hidden: '' };
    const html = parts.find((p) => p.type === 'text/html');
    return html ? htmlToTextInfo(html.text) : { text: '', hidden: '' };
  }

  // ---------------------------------------------------------------- cleaning
  const ATTRIBUTION = /^(on\s.{3,300}?\swrote:|.{3,200}\s(?:wrote|a écrit|schrieb|ने लिखा):)\s*$/i;
  const OUTLOOK_SEP = /^\s*(-{2,}\s*original message\s*-{2,}|_{8,})\s*$/i;
  const FORWARD = /^\s*-{3,}\s*forwarded message\s*-{3,}\s*$/i;
  const SIGNOFF_DEVICE = /^\s*(sent from my \w[\w ]{0,30}|get outlook for \w+|sent from (outlook|mail|yahoo mail)( for \w+)?)\s*\.?\s*$/i;
  const SIGNOFF_CLOSE = /^\s*(?:best regards|warm regards|kind regards|thanks\s*(?:&|and)\s*regards|with regards|regards|sincerely|yours sincerely|yours truly|many thanks|thanks again|cheers)\s*[,!.]?\s*$/i;
  const REQ_HINT = /\b(?:budget|rupees?|rs\.?|lakh|pages?|website|deadline|deliver|diwali|friday|monday|features?|design|need|want|chahiye)\b/i;

  function stripTrailingSignature(lines) {
    let end = lines.length;
    while (end > 0 && !lines[end - 1].trim()) end--;
    const start = Math.max(1, end - 7);
    for (let i = end - 1; i >= start; i--) {
      if (!SIGNOFF_CLOSE.test(lines[i])) continue;
      const tail = lines.slice(i + 1, end).filter((l) => l.trim());
      if (tail.length >= 1 && tail.length <= 5 && tail.every((l) => l.trim().length <= 80 && !REQ_HINT.test(l))) {
        return lines.slice(0, i);
      }
    }
    return lines;
  }

  // Legal and confidentiality footers. Cut only after some real text, never from the first line.
  const DISCLAIMER = /^\s*(?:disclaimer\b|confidentiality notice|privileged (?:and|&) confidential|this (?:e-?mail|message|communication)(?: and any (?:files|attachments)(?: transmitted with it)?)? (?:is|are|may be|contains?) (?:confidential|intended|privileged)|the information (?:contained )?in this (?:e-?mail|message|communication)|if you (?:are not the intended recipient|have received this (?:e-?mail|message) (?:in|by) error)|please consider the environment before printing)/i;

  function unquote(lines) { return lines.map((l) => l.replace(/^> ?/, '')); }

  // Plain-text mail is often hard-wrapped at about 70-78 characters. Re-join those lines, but only
  // when the email is clearly wrapped (several long lines, none past 80) and never into a list item.
  const LIST = /^\s*([-*•]|\d+[.)])\s/;
  function unwrap(lines) {
    const long = lines.filter((l) => l.length >= 60);
    if (long.length < 2 || lines.some((l) => l.length > 80)) return lines;
    const out = [];
    for (const l of lines) {
      const prev = out[out.length - 1];
      if (prev && prev.length >= 55 && l.trim() && !LIST.test(l) && !/[:]$/.test(prev)) out[out.length - 1] = `${prev} ${l.trim()}`;
      else out.push(l);
    }
    return out;
  }

  /** Returns { text, quoted: { attribution, text } | null, removed: { quoted, signature, forward, disclaimer } }. */
  function clean(input) {
    let lines = String(input || '').replace(/\r\n?/g, '\n').replace(/ /g, ' ').split('\n');
    const removed = { quoted: false, signature: false, forward: false, disclaimer: false };
    // Forwarded messages: the forwarded content is the request, so keep it and drop the header block.
    const fwd = lines.findIndex((l) => FORWARD.test(l));
    if (fwd !== -1) removed.forward = true;
    if (fwd !== -1) {
      let i = fwd + 1;
      while (i < lines.length && (/^\s*(from|date|sent|subject|to|cc):/i.test(lines[i]) || !lines[i].trim())) i++;
      lines = lines.slice(0, fwd).concat(lines.slice(i));
    }
    let quoted = null;
    // quoteAfter[k]: is there a "> " line at k or later? (one pass, so the search below stays linear)
    const quoteAfter = new Array(lines.length + 1).fill(false);
    for (let k = lines.length - 1; k >= 0; k--) quoteAfter[k] = quoteAfter[k + 1] || /^>/.test(lines[k]);
    for (let i = 0; i < lines.length; i++) {
      // Gmail wraps a long "On ... wrote:" line, so try this line joined with the next one or two.
      for (let span = 1; span <= 3 && !quoted; span++) {
        const joined = lines.slice(i, i + span).join(' ').replace(/\s+/g, ' ').trim();
        if (/^on\s/i.test(lines[i].trim()) || span === 1) {
          if (ATTRIBUTION.test(joined) && (quoteAfter[Math.min(i + span, lines.length)] || /^on\s/i.test(joined))) {
            quoted = { attribution: joined, text: unquote(lines.slice(i + span)).join('\n') };
            lines = lines.slice(0, i);
          }
        }
      }
      if (quoted) break;
      if (OUTLOOK_SEP.test(lines[i]) || (/^\s*from:\s.+/i.test(lines[i]) && lines.slice(i + 1, i + 4).some((l) => /^\s*(sent|date):\s/i.test(l)))) {
        const rest = lines.slice(i + (OUTLOOK_SEP.test(lines[i]) ? 1 : 0));
        let j = 0; const meta = [];
        while (j < rest.length && (/^\s*(from|sent|date|to|cc|subject):/i.test(rest[j]) || (!rest[j].trim() && j < 6))) { if (rest[j].trim()) meta.push(rest[j].trim()); j++; }
        quoted = { attribution: meta.join(' · '), text: rest.slice(j).join('\n') };
        lines = lines.slice(0, i);
        break;
      }
    }
    // A trailing block of "> " lines with no attribution is still quoted history.
    let end = lines.length;
    while (end > 0 && (!lines[end - 1].trim() || /^>/.test(lines[end - 1]))) end--;
    if (end < lines.length && lines.slice(end).some((l) => /^>/.test(l))) {
      if (!quoted) quoted = { attribution: '', text: unquote(lines.slice(end)).join('\n') };
      lines = lines.slice(0, end);
    }
    // Signature: everything after a "-- " line; device sign-offs on their own line; trailing business sign-off blocks.
    const sig = lines.findIndex((l) => l === '-- ' || l === '--');
    if (sig !== -1) { lines = lines.slice(0, sig); removed.signature = true; }
    const disc = lines.findIndex((l, k) => k > 0 && DISCLAIMER.test(l) && lines.slice(0, k).some((x) => x.trim()));
    if (disc !== -1) { lines = lines.slice(0, disc); removed.disclaimer = true; }
    const kept = lines.filter((l) => !SIGNOFF_DEVICE.test(l));
    if (kept.length !== lines.length) removed.signature = true;
    lines = kept;
    const unsigned = stripTrailingSignature(lines);
    if (unsigned.length !== lines.length) removed.signature = true;
    lines = unsigned;
    const text = unwrap(lines.map((l) => l.replace(/[ \t]+$/, ''))).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const q = quoted && quoted.text.trim() ? quoted : null;
    removed.quoted = !!q;
    return { text, quoted: q, removed };
  }

  // Quoted history becomes earlier messages (newest quoted first in the email, so reverse later).
  function earlierFrom(quoted, depth) {
    if (!quoted || depth > 8) return [];
    const c = clean(quoted.text);
    // "On Mon, 7 Dec 2026 at 10:15 AM, Priya <p@x.in> wrote:" and "On Dec 7, 2026, at 10:15, Priya wrote:"
    const m = /^on\s+(.+?\d{4})(?:,?\s+at\s+([\d:.]+(?:\s*[ap]\.?m\.?)?))?,?\s+(.+?)\s+wrote:$/i.exec(quoted.attribution || '');
    const when = m ? `${m[1]}${m[2] ? ' ' + m[2] : ''}` : '';
    const self = c.text ? [{ from: m ? m[3] : (quoted.attribution || 'Earlier message'), date: when, dateMs: when ? Date.parse(when.replace(/^[A-Za-z]{3},\s*/, '')) || null : null, subject: '', text: c.text, fromQuote: true }] : [];
    return self.concat(earlierFrom(c.quoted, depth + 1));
  }

  function message(h, body) {
    const b = typeof body === 'string' ? { text: body, hidden: '' } : body;
    const c = clean(b.text);
    const dateMs = Date.parse(h.date || '') || null;
    return {
      from: decodeWords(h.from || ''), to: decodeWords(h.to || ''), subject: decodeWords(h.subject || ''),
      date: h.date || '', dateMs, text: c.text, earlier: earlierFrom(c.quoted, 0), removed: c.removed,
      hidden: b.hidden || '',
    };
  }

  /** One .eml file, read as a binary string (FileReader.readAsBinaryString or latin1).
   *  Adds `problem`: null, 'too-large', 'too-complex' (nested or split past LIMITS), 'damaged'
   *  (no mail headers, or a multipart without its parts) or 'no-text' (only images or attachments,
   *  or an empty body); `attachments` (names only, never read) and `hidden` (text the email hid). */
  function parseEml(binary) {
    let raw = String(binary || '');
    if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
    else if (raw.startsWith('\xef\xbb\xbf')) raw = raw.slice(3); // UTF-8 byte-order mark read as bytes
    if (raw.length > LIMITS.maxChars) return { from: '', to: '', subject: '', date: '', dateMs: null, text: '', earlier: [], removed: {}, hidden: '', attachments: [], otherParts: 0, problem: 'too-large' };
    const { head } = splitHeadersBody(raw);
    const h = parseHeaders(head);
    const parts = [];
    const info = newInfo();
    collectParts(raw, parts, info, 0);
    const out = message(h, bestText(parts));
    const looksLikeMail = ['from', 'to', 'subject', 'date', 'message-id', 'mime-version', 'content-type'].some((k) => k in h);
    out.problem = info.tooDeep || info.tooMany ? 'too-complex'
      : !looksLikeMail || (info.brokenMultipart && !parts.length) ? 'damaged'
        : !out.text && !out.earlier.length ? 'no-text' : null;
    out.otherParts = info.other;
    out.attachments = info.attachments;
    return out;
  }

  /** One Gmail API message with format=full. */
  function fromGmail(msg) {
    const h = {};
    (msg?.payload?.headers || []).forEach((x) => { const k = x.name.toLowerCase(); if (!(k in h)) h[k] = x.value; });
    const parts = [];
    const attachments = [];
    (function walk(p) {
      if (!p) return;
      const type = (p.mimeType || '').toLowerCase();
      if (p.parts && p.parts.length) { p.parts.forEach(walk); return; }
      if (p.filename) { (attachments.length < LIMITS.maxAttachments) && attachments.push({ name: p.filename, type, inline: false }); return; }
      if ((type === 'text/plain' || type === 'text/html') && p.body?.data) {
        const ct = (p.headers || []).find((x) => x.name.toLowerCase() === 'content-type')?.value || '';
        parts.push({ type, text: decodeBytes(bytesOf(base64ToBinary(p.body.data)), param(ct, 'charset')) });
      }
    })(msg?.payload);
    const out = message(h, bestText(parts));
    if (!out.dateMs && msg?.internalDate) out.dateMs = Number(msg.internalDate);
    out.id = msg?.id;
    out.attachments = attachments;
    return out;
  }

  /** Oldest first. Quoted earlier messages are added only when no real message already covers them. */
  function thread(messages) {
    const real = messages.filter((m) => m && m.text);
    const seen = new Set(real.map((m) => norm(m.text)));
    const extra = [];
    real.forEach((m) => (m.earlier || []).forEach((e) => {
      const k = norm(e.text);
      if (k && ![...seen].some((s) => s.includes(k) || k.includes(s))) { seen.add(k); extra.push(e); }
    }));
    const all = real.concat(extra);
    // Quoted messages without a date sort before the message that quoted them.
    return all
      .map((m, i) => ({ m, i, t: m.dateMs ?? (m.fromQuote ? -Infinity : Infinity) }))
      .sort((a, b) => (a.t - b.t) || (b.i - a.i))
      .map((x) => x.m);
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 400); }

  const api = { parseEml, fromGmail, clean, thread, htmlToText, htmlToTextInfo, decodeWords, LIMITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BREmail = api;
})(typeof window !== 'undefined' ? window : globalThis);
