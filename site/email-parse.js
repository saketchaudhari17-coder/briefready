/* BriefReady email parsing (no DOM, no network). Used by email-import.js in the browser and by
 * server/test/email-parse.test.js in Node.
 *
 *   BREmail.parseEml(binaryString)   one .eml file  -> { from, to, subject, date, text, earlier: [...] }
 *   BREmail.fromGmail(message)       one Gmail API message (format=full) -> same shape
 *   BREmail.clean(text)              strip quoted history, signatures and forwarding headers
 *   BREmail.thread(messages)         oldest first; the first is the request, the rest are replies
 *
 * Nothing here decides anything about the request: it only turns an email into the text a person
 * would have pasted. The analysis and the quote checks run on that text, exactly as for a paste. */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- bytes and charsets
  function bytesOf(binary) {
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i) & 0xff;
    return out;
  }
  function decodeBytes(bytes, charset) {
    const cs = (charset || 'utf-8').toLowerCase().replace(/^"|"$/g, '');
    try { return new TextDecoder(cs === 'us-ascii' ? 'utf-8' : cs).decode(bytes); }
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

  // Walk a MIME entity and collect its text/plain and text/html parts (attachments are skipped).
  // `info` counts what was seen, so a caller can tell an image-only or damaged email from an empty one.
  function collectParts(raw, out, info) {
    info = info || { other: 0, brokenMultipart: 0 };
    const { head, body } = splitHeadersBody(raw);
    const h = parseHeaders(head);
    const type = (h['content-type'] || 'text/plain').split(';')[0].trim().toLowerCase();
    const disposition = (h['content-disposition'] || '').toLowerCase();
    if (type.startsWith('multipart/')) {
      const boundary = param(h['content-type'], 'boundary');
      if (!boundary || !body.includes(`--${boundary}`)) { info.brokenMultipart++; return; }
      const pieces = body.split(new RegExp(`\\r?\\n?--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?[ \\t]*\\r?\\n?`));
      pieces.slice(1).forEach((p) => { if (p.trim()) collectParts(p, out, info); });
      return;
    }
    if (type === 'message/rfc822') { collectParts(body, out, info); return; }
    if (disposition.startsWith('attachment') || (type !== 'text/plain' && type !== 'text/html')) { info.other++; return; }
    const cte = (h['content-transfer-encoding'] || '').toLowerCase();
    const bin = cte === 'base64' ? base64ToBinary(body) : cte === 'quoted-printable' ? qpToBinary(body) : body;
    out.push({ type, text: decodeBytes(bytesOf(bin), param(h['content-type'], 'charset')) });
  }

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
  function htmlToText(html) {
    return String(html)
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
      // Gmail and Outlook wrap quoted history in a blockquote: mark each of its lines as quoted.
      .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, (q) => '\n' + htmlToText(q.replace(/^<blockquote[^>]*>|<\/blockquote>$/gi, '')).split('\n').map((l) => '> ' + l).join('\n') + '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, '')
      .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+\d*);/gi, (m, e) => {
        if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
        return ENTITIES[e.toLowerCase()] ?? m;
      })
      .replace(/[ \t]+\n/g, '\n');
  }
  function bestText(parts) {
    const plain = parts.find((p) => p.type === 'text/plain' && p.text.trim());
    if (plain) return plain.text;
    const html = parts.find((p) => p.type === 'text/html');
    return html ? htmlToText(html.text) : '';
  }

  // ---------------------------------------------------------------- cleaning
  const ATTRIBUTION = /^(on\s.{3,300}?\swrote:|.{3,200}\s(?:wrote|a écrit|schrieb|ने लिखा):)\s*$/i;
  const OUTLOOK_SEP = /^\s*(-{2,}\s*original message\s*-{2,}|_{8,})\s*$/i;
  const FORWARD = /^\s*-{3,}\s*forwarded message\s*-{3,}\s*$/i;
  const SIGNOFF_DEVICE = /^\s*(sent from my \w[\w ]{0,30}|get outlook for \w+|sent from (outlook|mail|yahoo mail)( for \w+)?)\s*\.?\s*$/i;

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

  /** Returns { text, quoted: { attribution, text } | null, removed: { quoted, signature, forward } }. */
  function clean(input) {
    let lines = String(input || '').replace(/\r\n?/g, '\n').replace(/ /g, ' ').split('\n');
    const removed = { quoted: false, signature: false, forward: false };
    // Forwarded messages: the forwarded content is the request, so keep it and drop the header block.
    const fwd = lines.findIndex((l) => FORWARD.test(l));
    if (fwd !== -1) removed.forward = true;
    if (fwd !== -1) {
      let i = fwd + 1;
      while (i < lines.length && (/^\s*(from|date|sent|subject|to|cc):/i.test(lines[i]) || !lines[i].trim())) i++;
      lines = lines.slice(0, fwd).concat(lines.slice(i));
    }
    let quoted = null;
    for (let i = 0; i < lines.length; i++) {
      // Gmail wraps a long "On ... wrote:" line, so try this line joined with the next one or two.
      for (let span = 1; span <= 3 && !quoted; span++) {
        const joined = lines.slice(i, i + span).join(' ').replace(/\s+/g, ' ').trim();
        if (/^on\s/i.test(lines[i].trim()) || span === 1) {
          if (ATTRIBUTION.test(joined) && (lines.slice(i + span).some((l) => /^>/.test(l)) || /^on\s/i.test(joined))) {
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
    // Signature: everything after a "-- " line; device sign-offs on their own line.
    const sig = lines.findIndex((l) => l === '-- ' || l === '--');
    if (sig !== -1) { lines = lines.slice(0, sig); removed.signature = true; }
    const kept = lines.filter((l) => !SIGNOFF_DEVICE.test(l));
    if (kept.length !== lines.length) removed.signature = true;
    lines = kept;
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

  function message(h, bodyText) {
    const c = clean(bodyText);
    const dateMs = Date.parse(h.date || '') || null;
    return {
      from: decodeWords(h.from || ''), to: decodeWords(h.to || ''), subject: decodeWords(h.subject || ''),
      date: h.date || '', dateMs, text: c.text, earlier: earlierFrom(c.quoted, 0), removed: c.removed,
    };
  }

  /** One .eml file, read as a binary string (FileReader.readAsBinaryString or latin1).
   *  Adds `problem`: null, 'damaged' (no mail headers, or a multipart without its parts) or
   *  'no-text' (only images or attachments, or an empty body). */
  function parseEml(binary) {
    const raw = String(binary || '').replace(/^﻿/, '');
    const { head } = splitHeadersBody(raw);
    const h = parseHeaders(head);
    const parts = [];
    const info = { other: 0, brokenMultipart: 0 };
    collectParts(raw, parts, info);
    const out = message(h, bestText(parts));
    const looksLikeMail = ['from', 'to', 'subject', 'date', 'message-id', 'mime-version', 'content-type'].some((k) => k in h);
    out.problem = !looksLikeMail || (info.brokenMultipart && !parts.length) ? 'damaged'
      : !out.text && !out.earlier.length ? 'no-text' : null;
    out.otherParts = info.other;
    return out;
  }

  /** One Gmail API message with format=full. */
  function fromGmail(msg) {
    const h = {};
    (msg?.payload?.headers || []).forEach((x) => { const k = x.name.toLowerCase(); if (!(k in h)) h[k] = x.value; });
    const parts = [];
    (function walk(p) {
      if (!p) return;
      const type = (p.mimeType || '').toLowerCase();
      if (p.parts && p.parts.length) { p.parts.forEach(walk); return; }
      if (p.filename) return;
      if ((type === 'text/plain' || type === 'text/html') && p.body?.data) {
        const ct = (p.headers || []).find((x) => x.name.toLowerCase() === 'content-type')?.value || '';
        parts.push({ type, text: decodeBytes(bytesOf(base64ToBinary(p.body.data)), param(ct, 'charset')) });
      }
    })(msg?.payload);
    const out = message(h, bestText(parts));
    if (!out.dateMs && msg?.internalDate) out.dateMs = Number(msg.internalDate);
    out.id = msg?.id;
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

  const api = { parseEml, fromGmail, clean, thread, htmlToText, decodeWords };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BREmail = api;
})(typeof window !== 'undefined' ? window : globalThis);
