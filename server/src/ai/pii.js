/**
 * Personal data masking for AI calls. Email addresses and phone numbers in a request are replaced with
 * placeholders (EMAIL_1, PHONE_1...) before any text is sent to the AI provider, and restored in the
 * AI's output before quotes are verified against the user's real text. The user still sees their own
 * words everywhere; only the provider never receives the contact details.
 *
 * Budgets ("₹2,00,000", "200k") and dates ("2026-01-20") are not phone numbers: a phone needs 10-13
 * digits, written with only spaces, dashes, dots or brackets between them.
 */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const PHONE_CANDIDATE = /(?<![\w.,/-])\+?\(?\d[\d\s().-]{8,18}\d(?![\w,/-])/g;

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

/** Find emails and phone numbers. Returns [{ value, token }] (same value → same token). */
export function findPii(text) {
  const found = new Map();
  let e = 0;
  let p = 0;
  for (const m of text.matchAll(EMAIL)) if (!found.has(m[0])) found.set(m[0], `EMAIL_${++e}`);
  for (const m of text.matchAll(PHONE_CANDIDATE)) {
    const v = m[0].trim();
    const digits = v.replace(/\D/g, '').length;
    if (digits < 10 || digits > 13) continue;
    if (/^\d{4}[-./]\d{1,2}[-./]\d{1,2}$/.test(v)) continue; // ISO-like date
    if (isMoney(text, m.index, v)) continue; // a budget or price range, e.g. "₹20000-30000"
    if (!found.has(v)) found.set(v, `PHONE_${++p}`);
  }
  return [...found].map(([value, token]) => ({ value, token }));
}

/** Replace personal data with tokens. Longest values first so overlapping matches stay intact. */
export function maskText(text, pii) {
  let out = text;
  for (const { value, token } of [...pii].sort((a, b) => b.value.length - a.value.length)) out = out.split(value).join(token);
  return out;
}

/** Find personal data across several texts at once, so the same value gets the same token everywhere. */
export function findPiiIn(...texts) {
  return findPii(texts.flat(Infinity).filter((t) => typeof t === 'string' && t).join('\n'));
}

/** Mask every string of a JSON-like value (the counterpart of unmaskDeep). */
export function maskDeep(value, pii) {
  if (!pii.length) return value;
  const walk = (v) => {
    if (typeof v === 'string') return maskText(v, pii);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value);
}

/** Restore tokens in every string of a JSON-like value. */
export function unmaskDeep(value, pii) {
  if (!pii.length) return value;
  const restore = (s) => pii.reduce((acc, { value: v, token }) => acc.replace(new RegExp(`\\b${token}\\b`, 'g'), () => v), s);
  const walk = (v) => {
    if (typeof v === 'string') return restore(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value);
}
