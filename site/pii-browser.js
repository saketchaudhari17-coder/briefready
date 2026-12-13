// GENERATED from server/src/ai/pii.js by tools/build-browser-pii.cjs. Do not edit by hand.
(function () {
  'use strict';
  /**
   * Personal data and secret masking for AI calls. Values that identify a person, a payment account or a
   * credential are replaced with placeholders (EMAIL_1, PHONE_1, AADHAAR_1, CARD_1, SECRET_1...) before any
   * text is sent to the AI provider, and restored in the AI's output before quotes are verified against
   * the user's real text. The user still sees their own words everywhere; the provider receives the
   * placeholders only.
   *
   * Coverage (each pattern is validated to avoid masking budgets, dates and ordinary words):
   *   email · phone (10-13 digits) · Aadhaar (12 digits + Verhoeff checksum) · PAN (valid 4th letter)
   *   GSTIN (checksum) · UPI ID (known bank handles, or "UPI" nearby) · IFSC · bank account number
   *   (9-18 digits next to an account word) · card number (Luhn) · API keys and tokens (known prefixes,
   *   JWTs, private keys, high-entropy strings) · password values after "password:" · secret values in URL
   *   query parameters (token, key, sig, code...).
   * NOT covered: names, street addresses, and anything written in an unusual format. The masking lowers
   * exposure; it does not guarantee that no personal data reaches the provider.
   *
   * Every pattern is linear-time (no nested quantifiers) and runs on input capped by MAX_REQUEST_CHARS.
   */
  const EMAIL = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  const PHONE_CANDIDATE = /(?<![\w.,/-])\+?\(?\d[\d \t\u00a0\u202f().-]{8,18}\d(?![\w,/-])/g;

  // Money, not a phone: a rising range of round numbers ("20000-30000"), or a number right after a currency
  // or budget word ("₹", "Rs", "budget", "between") or right before one ("lakh", "k", "rupees", "/-").
  // Whole words only, and no verbs or prepositions ("GPay 98765…", "from +91 …" are phone numbers).
  const MONEY_BEFORE = /(?:₹|\$|€|£|\b(?:rs\.?|inr|usd|budget|price|cost|fees?|rate))\s*$/i;
  const MONEY_AFTER = /^\s*(?:k\b|lakhs?|lacs?|crores?|rupees?|rs\b|inr|usd|dollars?|\/-)/i;
  function isMoney(text, index, value) {
    const range = /^(\d{3,7})\s*[-–]\s*(\d{3,7})$/.exec(value);
    if (range && Number(range[2]) > Number(range[1]) && /00$/.test(range[1]) && /00$/.test(range[2])) return true;
    return MONEY_BEFORE.test(text.slice(Math.max(0, index - 14), index)) || MONEY_AFTER.test(text.slice(index + value.length, index + value.length + 10));
  }

  // ---- Checksums ----------------------------------------------------------------------------------
  const VD = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
  const VP = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
  /** Verhoeff checksum (Aadhaar). */
  function verhoeffValid(digits) {
    let c = 0;
    const a = String(digits).split('').reverse().map(Number);
    for (let i = 0; i < a.length; i++) c = VD[c][VP[i % 8][a[i]]];
    return c === 0;
  }
  /** Luhn checksum (payment cards). */
  function luhnValid(digits) {
    let sum = 0;
    const s = String(digits);
    for (let i = 0; i < s.length; i++) {
      let d = Number(s[s.length - 1 - i]);
      if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    return s.length > 0 && sum % 10 === 0;
  }
  const GST_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  /** GSTIN check character (mod 36). */
  function gstinValid(g) {
    if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
    let sum = 0;
    for (let i = 0; i < 14; i++) {
      const v = GST_CHARS.indexOf(g[i]) * (i % 2 ? 2 : 1);
      sum += Math.floor(v / 36) + (v % 36);
    }
    return GST_CHARS[(36 - (sum % 36)) % 36] === g[14];
  }

  /** Shannon entropy in bits per character. */
  function entropy(s) {
    const f = new Map();
    for (const ch of s) f.set(ch, (f.get(ch) || 0) + 1);
    let e = 0;
    for (const n of f.values()) { const p = n / s.length; e -= p * Math.log2(p); }
    return e;
  }

  // ---- Patterns, in priority order (an earlier type wins where two overlap) -----------------------
  const UPI_HANDLES = 'okaxis|okhdfcbank|okicici|oksbi|okbizaxis|ybl|ibl|axl|paytm|ptyes|ptaxis|pthdfc|ptsbi|upi|apl|yapl|icici|hdfcbank|sbi|axisbank|axisb|kotak|kmbl|idfcbank|idfcfirst|freecharge|airtel|jio|fbl|yesbank|yesbankltd|rbl|barodampay|unionbank|pnb|aubank|indus|federal|waaxis|wahdfcbank|wasbi|waicici|ikwik|superyes|naviaxis|slc|abfspay|mahb|cnrb|boi|cbin|uco|idbi|equitas|dbs|hsbc|sc|citi|postbank|amazonpay|apay|gpay|phonepe|bhim';
  const RULES = [
    { type: 'SECRET', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]{0,8000}?-----END [A-Z ]*PRIVATE KEY-----/g },
    { type: 'SECRET', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
    {
      type: 'SECRET',
      re: /\b(?:AIza[0-9A-Za-z_-]{35}|sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,200}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,200}|gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255}|xox[abprs]-[A-Za-z0-9-]{10,200}|AKIA[0-9A-Z]{16}|ya29\.[A-Za-z0-9_-]{20,500}|rzp_(?:live|test)_[A-Za-z0-9]{10,40})/g,
    },
    // Secret values inside URLs (?token=..., &sig=...): only the value is masked; the site stays readable.
    { type: 'SECRET', group: 1, re: /[?&#](?:access_token|refresh_token|id_token|token|api_key|apikey|key|sig|signature|code|secret|password|auth|session|X-Amz-Signature|X-Amz-Credential)=([^&#\s"'<>]{6,500})/gi },
    { type: 'SECRET', group: 1, re: /\b(?:password|passwd|passcode|pwd|login pin|otp)\s*(?:is|[:=-])\s*["']?([^\s"',;]{4,64})/gi },
    { type: 'EMAIL', re: EMAIL },
    { type: 'CARD', re: /(?<![\d-])(?:\d{13,19}|\d{4}(?:[ -]\d{4}){2}[ -]\d{1,7}|\d{4}[ -]\d{6}[ -]\d{5})(?![\d-])/g, check: (v) => {
      const d = v.replace(/\D/g, '');
      if (d.length < 13 || d.length > 19 || !luhnValid(d) || /^(\d)\1+$/.test(d)) return false;
      // 15+ digits starting with a card network digit, or written in groups of four.
      return (d.length >= 15 && /^[2-6]/.test(d)) || /^\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{1,7}$/.test(v.trim());
    } },
    { type: 'AADHAAR', re: /(?<![\d-])[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?![\d-])/g, check: (v) => verhoeffValid(v.replace(/\D/g, '')) },
    { type: 'GSTIN', re: /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, check: gstinValid },
    { type: 'PAN', re: /\b[A-Z]{3}[ABCFGHLJPTK][A-Z]\d{4}[A-Z]\b/g },
    { type: 'IFSC', re: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g, check: (v) => /\d/.test(v.slice(5)) || /ifsc/i.test(v) },
    { type: 'UPI', re: new RegExp(`(?<![A-Za-z0-9._-])[A-Za-z0-9._-]{2,64}@(?:${UPI_HANDLES})\\b(?![.@-][A-Za-z])`, 'gi') },
    { type: 'UPI', context: /\b(?:upi|vpa|gpay|phonepe|paytm|bhim)\b/i, re: /(?<![A-Za-z0-9._-])[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}\b(?![.@-][A-Za-z])/g },
    { type: 'BANK_ACCOUNT', context: /\b(?:a\/c|acct|account|ac\s*no|bank|savings|current a\/c)\b/i, re: /(?<![\d-])\d{9,18}(?![\d-])/g },
    // Long random-looking strings (keys and tokens of unknown formats).
    { type: 'SECRET', re: /(?<![A-Za-z0-9+/_.=-])[A-Za-z0-9+/_=-]+/g, check: (v) =>
      v.length >= 32 && v.length <= 256 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && entropy(v) >= 4.2 },
  ];

  /** Find personal data and secrets. Returns [{ value, token, type }] (same value → same token). */
  function findPii(text) {
    const found = new Map();
    const counters = {};
    const taken = []; // [start, end) ranges already claimed
    const overlaps = (s, e) => taken.some(([a, b]) => s < b && e > a);
    const claim = (type, value, start) => {
      const end = start + value.length;
      if (!value || overlaps(start, end)) return;
      taken.push([start, end]);
      if (!found.has(value)) {
        counters[type] = (counters[type] || 0) + 1;
        found.set(value, { value, token: `${type}_${counters[type]}`, type });
      }
    };
    const near = (re, index, len) => re.test(text.slice(Math.max(0, index - 40), index + len + 20));

    for (const rule of RULES) {
      if (rule.type === 'EMAIL') {
        for (const m of text.matchAll(EMAIL)) claim('EMAIL', m[0], m.index);
        // Phones right after emails, as before: the token numbering of these two types is unchanged.
        for (const m of text.matchAll(PHONE_CANDIDATE)) {
          const v = m[0].trim();
          const start = m.index + m[0].indexOf(v);
          const digits = v.replace(/\D/g, '');
          if (digits.length < 10 || digits.length > 13) continue;
          if (/^\d{4}[-./]\d{1,2}[-./]\d{1,2}$/.test(v)) continue; // ISO-like date
          if (isMoney(text, m.index, v)) continue; // a budget or price range, e.g. "₹20000-30000"
          if (digits.length === 12 && /^[2-9]/.test(digits) && verhoeffValid(digits) && !/^\+|^91/.test(v)) continue; // Aadhaar
          if (near(/\b(?:a\/c|acct|account|ac\s*no)\b/i, start, v.length) && /^\d+$/.test(v)) continue; // bank account
          claim('PHONE', v, start);
        }
        continue;
      }
      for (const m of text.matchAll(rule.re)) {
        const value = rule.group ? m[rule.group] : m[0].trim();
        if (!value) continue;
        const start = rule.group ? m.index + m[0].lastIndexOf(value) : m.index + m[0].indexOf(value);
        if (rule.context && !near(rule.context, start, value.length)) continue;
        if (rule.check && !rule.check(value)) continue;
        claim(rule.type, value, start);
      }
    }
    return [...found.values()];
  }

  /** Replace personal data with tokens. Longest values first so overlapping matches stay intact. */
  function maskText(text, pii) {
    let out = text;
    for (const { value, token } of [...pii].sort((a, b) => b.value.length - a.value.length)) out = out.split(value).join(token);
    return out;
  }

  /** Find personal data across several texts at once, so the same value gets the same token everywhere. */
  function findPiiIn(...texts) {
    return findPii(texts.flat(Infinity).filter((t) => typeof t === 'string' && t).join('\n'));
  }

  /** Mask every string of a JSON-like value (the counterpart of unmaskDeep). */
  function maskDeep(value, pii) {
    if (!pii.length) return value;
    const walk = (v) => {
      if (typeof v === 'string') return maskText(v, pii);
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
      return v;
    };
    return walk(value);
  }

  /** Restore tokens in every string of a JSON-like value. Longer tokens first (PHONE_12 before PHONE_1). */
  function unmaskDeep(value, pii) {
    if (!pii.length) return value;
    const ordered = [...pii].sort((a, b) => b.token.length - a.token.length);
    const restore = (s) => ordered.reduce((acc, { value: v, token }) => acc.replace(new RegExp(`(?<![A-Za-z0-9_])${token}(?!\\d)`, 'g'), () => v), s);
    const walk = (v) => {
      if (typeof v === 'string') return restore(v);
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
      return v;
    };
    return walk(value);
  }

  /** One-line, count-only summary for warnings (never the values themselves). */
  function describeMasked(pii) {
    const n = pii.length;
    return `${n} personal or secret value${n === 1 ? ' was' : 's were'} masked before the AI call (${[...new Set(pii.map((p) => p.type.toLowerCase().replace('_', ' ')))].join(', ')}).`;
  }

  window.BRPii = { findPii, maskText, describeMasked };
})();
