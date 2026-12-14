/**
 * Vendor trades (Round 3 · Improvement 3, "Offline Vendor Mode"): deterministic help for orders that local businesses take
 * by WhatsApp, phone or a handwritten slip (printing, tailoring, catering, decoration, carpentry, ...).
 *
 * Everything here is rules over the trade data files (server/src/data/trades/*.json). No AI call, so it runs
 * the same in the live analysis, in the rules-only quick check and in the browser (site/trades-browser.js is
 * generated from this file by tools/build-browser-trades.cjs).
 *
 * Nothing here confirms anything. Detection says which trade the words point to and quotes them; open
 * decisions become questions; units, terms and season notes are advice. The brief's Confirmed items still
 * come only from verified client quotes.
 *
 * This module has no imports and no file access on purpose (it is copied into the browser).
 */

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isLatin = (s) => /^[\x00-\x7F’]+$/.test(s);
function aliasRe(alias) {
  // Latin words need word boundaries ("print" must not match "blueprint"); Devanagari is matched as written.
  return isLatin(alias) ? new RegExp(`(?<![\\p{L}\\p{N}])${esc(alias).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu') : new RegExp(esc(alias), 'u');
}
const firstMatch = (re, text) => {
  const m = re.exec(text);
  return m ? { quote: m[0], spans: [{ start: m.index, end: m.index + m[0].length }] } : null;
};

/**
 * Which trade(s) the request points to, with the words that triggered each.
 * Strong aliases name the trade ("tailor", "flex", "केक"); weak aliases are generic words that also mean other
 * things ("khana", "bike", "kapda"). A trade is considered only with one strong alias, two different weak ones,
 * or one weak alias next to one of the trade's own terms ("bike" + "theek", "khana" + "200 log").
 * score = 2 per strong alias + 1 per weak alias + 1 per trade term (terms only count once the trade is considered).
 * confidence: high when the score is at least 4 or two strong aliases match; otherwise low.
 * ambiguous: two or more trades kept and the top two are within one point while the top one is low confidence;
 * the caller must not pick one for the user in that case.
 */
export function detectTrades(text, trades) {
  const found = [];
  for (const t of trades) {
    const triggers = [];
    const free = (hit) => !triggers.some((x) => x.spans[0].start < hit.spans[0].end && hit.spans[0].start < x.spans[0].end);
    const take = (list, kind) => {
      let n = 0;
      for (const a of list ?? []) {
        const hit = firstMatch(aliasRe(a), text);
        if (hit && free(hit)) { triggers.push({ ...hit, kind }); n++; }
      }
      return n;
    };
    const aliases = take(t.aliases, 'alias');
    const weak = take(t.weak_aliases, 'weak');
    const terms = take(t.units_and_terms, 'term');
    if (!aliases && weak < 2 && !(weak && terms)) continue;
    const score = aliases * 2 + weak + terms;
    found.push({ id: t.id, name: t.name, score, confidence: score >= 4 || aliases >= 2 ? 'high' : 'low', triggers: triggers.sort((a, b) => a.spans[0].start - b.spans[0].start).slice(0, 6) });
  }
  found.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  // A mixed request (a caterer and a decorator for one wedding) keeps every trade named by at least one alias;
  // the user can remove one on the chip.
  const kept = found.filter((f, i) => i === 0 || f.score >= 2);
  return { trades: kept, ambiguous: kept.length > 1 && kept[0].score - kept[1].score <= 1 && kept[0].confidence === 'low' };
}

/** 'hinglish' for Devanagari or Hindi words written in Latin letters, otherwise 'en'. Picks the question language. */
const HINGLISH = /(?<![\p{L}])(?:hai|hain|chahiye|karna|karni|karwana|karwani|ke liye|mein|aap|bhi|nahi|kya|kitna|kitne|dena|dijiye|bhaiya|bhai|ji|wala|wali|tak|pehle|baad|aur|kal|abhi|jaldi|accha|achha|sab)(?![\p{L}])/giu;
export function requestLanguage(text) {
  if (/[ऀ-ॿ]/.test(text)) return 'hinglish';
  return (text.match(HINGLISH) ?? []).length >= 2 ? 'hinglish' : 'en';
}

// Quantities written as digits, Devanagari digits or number words (English, and Hindi in Latin letters).
const QTY_WORDS = 'ek|do|teen|char|chaar|paanch|panch|chhe|che|saat|aath|nau|das|gyarah|barah|pandrah|bees|pachees|tees|chalis|pachas|pachaas|sau|hazaar|aadha|adha|dedh|dhai|sava|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundred|half|a|an';
const QTY = `(?:\\d+(?:[.,]\\d+)?(?:\\s*\\/\\s*\\d+)?|[०-९]+|(?:${QTY_WORDS})(?![\\p{L}]))`;
const QTY_APPROX = '(?:around|approx\\.?|approximately|about|lagbhag|takriban|kareeb|karib|roughly|~)';
const RANGE_RE = new RegExp(`(?:${QTY_APPROX}\\s*${QTY}(?:\\s*(?:-|–|to|se|or|ya)\\s*${QTY})?|${QTY}\\s*(?:-|–|to|se|or|ya)\\s*${QTY})\\s*-?\\s*$`, 'iu');
// A number right before the unit; "10x4 ft" counts (the 4 follows an x).
const NUM_BEFORE = new RegExp(`(?:(?<![\\p{L}])|(?<=\\d\\s*[x×]\\s*))${QTY}\\s*-?\\s*$`, 'iu');
const NUM_AFTER = /^\s*[:=-]?\s*\d/u;
const RATE_BEFORE = /(?:\bper|\bhar|\/|\brate|\bprati)\s*$/iu;
// Unit kinds that need a number to mean anything ("gaz mein" alone is not a quantity). Counted items, time and
// frequency are left to the must-ask checks; half plate and half kg carry their own quantity.
const NEEDS_NUMBER = new Set(['length', 'area', 'weight', 'volume', 'paper']);
const COUNT_NEEDS_NUMBER = new Set(['dozen', 'thaan']);
const SELF_QUANTIFIED = new Set(['half_plate', 'half_kg']);
const NO_NUMBER_SKIP = new Set(['fit', 'foot']);
// Trades whose order needs measured quantities: for these a bare number after the item ("Flex 20") is asked about.
const MEASURED = new Set(['printing', 'tailor', 'caterer', 'decorator', 'carpenter', 'bakery']);
const COUNT_NOUNS = 'pcs|pieces?|piece|nos|copies|copy|log|logon|people|guests?|persons?|pax|plates?|banners?|cards?|kurt[ai]s?|blouses?|cakes?|cupcakes?|units?|sets?|boxes?|packets?|baje|am|pm|din|days?|tareekh|tarikh|date|saal|years?|rupees?|rs|k|lakh|hazaar|thousand|%';
const quoteAt = (text, s, e) => ({ quote: text.slice(s, e), spans: [{ start: s, end: e }] });
const unitRe = (alias, flags) => (isLatin(alias) ? new RegExp(`(?<![\\p{L}])${esc(alias).replace(/\s+/g, '\\s+')}(?![\\p{L}])`, flags) : new RegExp(esc(alias), flags.replace('i', '')));

/**
 * Unit and quantity problems in a request, from the trades' local units (data files). Three kinds:
 *  - no_number: a unit with no number ("kapda gaz mein chahiye");
 *  - no_unit: a number after the item with no unit ("Flex 20"), or a size with no unit ("4x6");
 *  - range: a range or estimate ("5-6 gaz", "around 2 kg").
 * A complete quantity ("2 dozen", "5 thaan", "10x4 ft") is not reported. Nothing is converted or assumed.
 */
export function unitIssues(text, trades) {
  const out = [];
  const taken = [];
  const free = (s, e) => !taken.some(([a, b]) => s < b && a < e);
  const units = trades.flatMap((t) => (t.local_units ?? []).flatMap((u) => u.aliases.map((a) => ({ alias: a, unit: u, trade: t.id }))));
  units.sort((a, b) => b.alias.length - a.alias.length);
  for (const { alias, unit, trade } of units) {
    for (const m of text.matchAll(unitRe(alias, 'giu'))) {
      const s = m.index;
      const e = s + m[0].length;
      if (!free(s, e)) continue;
      taken.push([s, e]);
      const needsNumber = (NEEDS_NUMBER.has(unit.kind) || COUNT_NEEDS_NUMBER.has(unit.id)) && !SELF_QUANTIFIED.has(unit.id);
      // Counted things (guests, pieces, photos) need no number to be read, but a range ("200-250 guests") is still unclear.
      if (!needsNumber && unit.kind !== 'count') continue;
      const before = text.slice(Math.max(0, s - 30), s);
      const range = RANGE_RE.exec(before);
      if (range) {
        const lead = range[0].length - range[0].trimStart().length;
        out.push({ kind: 'range', trade, unit: unit.id, unitName: unit.name, ...quoteAt(text, s - range[0].length + lead, e) });
        continue;
      }
      if (!needsNumber || NUM_BEFORE.test(before) || NUM_AFTER.test(text.slice(e, e + 6)) || RATE_BEFORE.test(before)) continue;
      if (NO_NUMBER_SKIP.has(alias.toLowerCase())) continue;
      // Quote the unit with a following "mein/ka/wala" when present ("gaz mein"), so the client sees their own words.
      const after = /^\s+(?:mein|me|main|mai|in|wala|wali|ka|ki|ke)(?![\p{L}])/iu.exec(text.slice(e));
      out.push({ kind: 'no_number', trade, unit: unit.id, unitName: unit.name, ...quoteAt(text, s, after ? e + after[0].length : e) });
    }
  }
  const allUnits = units.map((u) => esc(u.alias).replace(/\s+/g, '\\s+')).join('|') || 'zzzz';
  for (const t of trades) {
    if (!MEASURED.has(t.id)) continue;
    const anchors = [...t.aliases, ...(t.weak_aliases ?? []), 'size', 'length', 'width', 'height', 'naap', 'measurement', 'lambai', 'chaudai', 'quantity', 'qty']
      .filter(isLatin).map((a) => esc(a).replace(/\s+/g, '\\s+'));
    const re = new RegExp(`(?<![\\p{L}])(?:${anchors.join('|')})\\s*[:=-]?\\s*(\\d+(?:\\.\\d+)?)(?![\\d.,]|\\s*[x×*]\\s*\\d|\\s*(?:${allUnits})(?![\\p{L}])|\\s*(?:${COUNT_NOUNS})(?![\\p{L}])|\\s*[/:])`, 'giu');
    for (const m of text.matchAll(re)) {
      const s = m.index;
      const e = s + m[0].length;
      if (/^(?:19|20)\d\d$/.test(m[1]) || !free(s, e)) continue;
      taken.push([s, e]);
      out.push({ kind: 'no_unit', trade: t.id, unit: null, unitName: null, ...quoteAt(text, s, e) });
    }
  }
  const measured = trades.find((t) => MEASURED.has(t.id));
  if (measured) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])\\d+(?:\\.\\d+)?\\s*[x×]\\s*\\d+(?:\\.\\d+)?(?![\\d.])(?!\\s*(?:${allUnits})(?![\\p{L}]))`, 'giu');
    for (const m of text.matchAll(re)) {
      const s = m.index;
      const e = s + m[0].length;
      if (!free(s, e)) continue;
      taken.push([s, e]);
      out.push({ kind: 'no_unit', trade: measured.id, unit: null, unitName: null, ...quoteAt(text, s, e) });
    }
  }
  return out.sort((a, b) => a.spans[0].start - b.spans[0].start);
}

// Wording that leaves a mentioned detail open ("design baad mein bhejenge", "maybe silk").
const UNDECIDED = /(?<![\p{L}])(?:baad (?:mein|me|main)|later|decide|dekh(?:te|enge| lenge| lena)|pata nahi|pakka nahi|not sure|maybe|shayad|ya (?:phir|fir)|or maybe|tbd|confirm (?:karenge|karunga|karungi|later)|bata(?:yenge|denge|unga|ungi)|abhi (?:nahi|decide)|socha nahi|final nahi|koi bhi|kuch bhi|either|agar|if possible|if cheaper|to(?:h)? best|ho sake to(?:h)?|try kar(?:na|ke|enge)|koshish|thod[ai]\s+(?:kam|zyada|tight|loose|lamba|lambi|chhota|chhoti|bada|badi))(?![\p{L}])/iu;
/** The clause (between punctuation or line breaks) around a span, trimmed. */
export function clauseAround(text, start, end) {
  let s = start;
  let e = end;
  // A full stop between digits ("2.5 meter") is a decimal point, not the end of a clause.
  const stop = (i) => /[.!?\n,;|]/.test(text[i]) && !(text[i] === '.' && /\d/.test(text[i - 1] ?? '') && /\d/.test(text[i + 1] ?? ''));
  while (s > 0 && !stop(s - 1)) s--;
  while (e < text.length && !stop(e)) e++;
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  return { start: s, end: e };
}
/**
 * Mentioned must-ask decisions that are still open, with their clause quoted: the clause says so ("design baad
 * mein bhejungi"), or the decision has a "settled" pattern that the clause does not meet ("kapda" is mentioned,
 * but not who supplies it).
 */
export function undecidedMentions(text, mentioned, trade = null) {
  const out = [];
  for (const m of mentioned) {
    const c = clauseAround(text, m.spans[0].start, m.spans[0].end);
    const clause = text.slice(c.start, c.end);
    const settled = trade?.must_ask.find((d) => d.id === m.id)?.settled;
    // A detail mentioned only in a question ("can you do pickup?") is asked, not settled.
    const asked = /^\s*\?/.test(text.slice(c.end));
    if (UNDECIDED.test(clause) || asked || (settled && !new RegExp(settled, 'iu').test(clause))) out.push({ ...m, quote: clause, spans: [c] });
  }
  return out;
}

const BLOCK_ORDER = { price: 0, date: 1, risk: 2, other: 3 };

/**
 * The trade's must-ask decisions, split into those the request already mentions (with the words) and those
 * it does not. Open ones are ranked: blocks price, then delivery date, then risk, then the rest; then weight.
 * "Mentioned" is not "confirmed": the analysis decides that from the client's exact words.
 */
export function tradeDecisions(text, trade) {
  const mentioned = [];
  const open = [];
  for (const d of trade.must_ask) {
    if (d.when && !new RegExp(d.when, 'iu').test(text)) continue;
    const hit = firstMatch(new RegExp(d.detect, 'iu'), text);
    if (hit) mentioned.push({ trade: trade.id, id: d.id, label: d.label, ...hit });
    else open.push({ trade: trade.id, id: d.id, label: d.label, weight: d.weight, blocks: d.blocks, question: d.question });
  }
  open.sort((a, b) => BLOCK_ORDER[a.blocks] - BLOCK_ORDER[b.blocks] || b.weight - a.weight);
  return { mentioned, open };
}

/** A WhatsApp-ready question: one decision, easy reply options. */
export function formatQuestion(d, lang = 'en') {
  const text = lang === 'hinglish' ? d.question.hinglish : d.question.en;
  const opts = d.question.options ?? [];
  return opts.length ? `${text} ${opts.map((o, i) => `${String.fromCharCode(65 + i)}) ${o}`).join('  ')}` : text;
}

/** Order-specific terms from the trade files (quote-backed, like the general terms guard). */
export function tradeTerms(text, trades) {
  const out = [];
  for (const t of trades) {
    for (const r of t.risky_terms) {
      const hit = firstMatch(new RegExp(`(?<![\\p{L}\\p{N}])(?:${r.pattern})(?![\\p{L}\\p{N}])`, 'iu'), text);
      if (hit && !out.some((o) => o.id === r.id)) out.push({ id: r.id, trade: t.id, label: r.label, why: r.why, suggestedReply: r.reply, ...hit });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Local units. A unit with a number is noted (with an optional conversion hint); a unit without a number, a
// range or an approximation is something to confirm. Conversions are hints only and never enter the brief.
// ---------------------------------------------------------------------------------------------------------------
const UNITS = [
  { id: 'gaz', re: 'gaz|गज', name: 'gaz', hint: '1 gaz ≈ 0.91 m (36 inches)' },
  { id: 'ft', re: 'feet|foot|ft|fit|फीट', name: 'feet', hint: '1 ft ≈ 0.30 m' },
  { id: 'sqft', re: 'sq\\.?\\s?ft|sqft|square feet|sq feet', name: 'square feet', hint: '1 sq ft ≈ 0.093 m²' },
  { id: 'inch', re: 'inch(?:es)?|inches|in\\.|इंच', name: 'inch', hint: '1 inch = 2.54 cm' },
  { id: 'meter', re: 'met(?:er|re)s?|mtrs?|मीटर', name: 'metre', hint: null },
  { id: 'thaan', re: 'thaan|थान', name: 'thaan', hint: 'A thaan (bolt of cloth) has no fixed length: ask how many metres.' },
  { id: 'dozen', re: 'dozen|darjan|दर्जन', name: 'dozen', hint: '1 dozen = 12' },
  { id: 'plate', re: '(?:half|full|aadhi|poori)\\s+plates?|plates?', name: 'plate', hint: 'Half and full plate sizes differ between caterers: agree the portion.' },
  { id: 'kg', re: 'kg|kgs|kilo(?:gram)?s?|किलो', name: 'kilogram', hint: null },
  { id: 'seer', re: 'seer|ser|सेर', name: 'seer', hint: 'A seer differs by region (often about 0.93 kg): ask for kilograms.' },
  { id: 'bigha', re: 'bigha|बीघा', name: 'bigha', hint: 'A bigha differs by state: ask for square feet or metres.' },
  { id: 'tola', re: 'tola|तोला', name: 'tola', hint: '1 tola ≈ 11.66 g' },
];
const NUM = '(\\d+(?:\\.\\d+)?|ek|do|teen|chaar|paanch|one|two|three|four|five|six|half|aadha|dedh|dhai)';
const APPROX = /\b(?:around|about|approx(?:imately)?|roughly|lagbhag|takreeban|kareeb|upto|up to|max)\b|\d\s*[-–]\s*\d|\bya\b/i;

export function localUnits(text) {
  const out = [];
  const taken = [];
  const overlapsTaken = (s, e) => taken.some(([a, b]) => s < b && a < e);
  for (const u of UNITS) {
    // "5 gaz", "5-6 gaz", "5x8 feet", "around 5 gaz"
    const withNum = new RegExp(`(?:\\b(?:around|about|approx|lagbhag|kareeb|upto|up to)\\s+)?${NUM}(?:\\s*(?:[-–]|x|×|by|ya)\\s*${NUM})?\\s*(?:${u.re})(?![\\p{L}])`, 'giu');
    for (const m of text.matchAll(withNum)) {
      const s = m.index;
      const e = s + m[0].length;
      if (overlapsTaken(s, e)) continue;
      taken.push([s, e]);
      const approx = APPROX.test(m[0]);
      out.push({ unit: u.id, quote: m[0], spans: [{ start: s, end: e }], status: approx ? 'range' : 'stated', note: approx ? `A range or estimate (“${m[0]}”): agree the exact ${u.name} before pricing.` : null, hint: u.hint });
    }
    const bare = new RegExp(`(?<![\\p{L}\\p{N}])(?:kuch|thoda|some|few|kitna|kitne)?\\s*(?:${u.re})(?![\\p{L}])`, 'giu');
    for (const m of text.matchAll(bare)) {
      const lead = m[0].match(/^\s*/)[0].length;
      const s = m.index + lead;
      const e = m.index + m[0].length;
      if (overlapsTaken(s, e) || e - s < 2) continue;
      // "in" as a word is too common; only flag units that are unmistakable on their own.
      if (['inch', 'ft', 'meter', 'kg', 'plate'].includes(u.id) && !/^(?:kuch|thoda|some|few|kitna|kitne)/i.test(m[0].trim())) continue;
      taken.push([s, e]);
      out.push({ unit: u.id, quote: text.slice(s, e), spans: [{ start: s, end: e }], status: 'no_number', note: `“${text.slice(s, e)}” has no number: ask how many ${u.name}.`, hint: u.hint });
    }
  }
  // "size 4x6" with no unit at all
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\d+(?:\.\d+)?\s*[x×]\s*\d+(?:\.\d+)?)(?!\s*(?:feet|foot|ft|fit|inch|inches|in\b|cm|mm|m\b|met|mtr|gaz))/giu)) {
    const s = m.index;
    const e = s + m[0].length;
    if (overlapsTaken(s, e)) continue;
    taken.push([s, e]);
    out.push({ unit: null, quote: m[0], spans: [{ start: s, end: e }], status: 'no_unit', note: `“${m[0]}” has no unit: feet, inches or metres?`, hint: null });
  }
  return out.sort((a, b) => a.spans[0].start - b.spans[0].start);
}

/**
 * Rush-season warnings for the detected trades. dates: suggested or stated ISO dates from the request
 * (date hints); today: ISO date; festivalDates: { key: ['YYYY-MM-DD', ...] }.
 * A warning is advice ("expect a rush"), never a change to a date.
 */
export function seasonWarnings(trades, { dates = [], today, festivalDates = {} } = {}) {
  const out = [];
  const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
  const check = dates.length ? dates : today ? [today] : [];
  for (const t of trades) {
    for (const sp of t.season_pressure) {
      for (const d of check) {
        const month = Number(d.slice(5, 7));
        let hit = sp.months?.includes(month) ? `${sp.name}` : null;
        if (!hit && sp.festivals) {
          for (const key of sp.festivals) {
            const fd = (festivalDates[key] ?? []).find((x) => { const n = days(d, x); return n >= 0 && n <= (sp.daysBefore ?? 14); });
            if (fd) { hit = `${sp.name} (${fd})`; break; }
          }
        }
        if (hit && !out.some((o) => o.trade === t.id && o.season === sp.name)) {
          out.push({ trade: t.id, season: sp.name, date: d, fromRequest: dates.length > 0, note: `${hit}: ${sp.note}` });
        }
      }
    }
  }
  return out;
}

/**
 * Everything for one request. Returns null when no vendor trade is detected (software and creator requests
 * keep the existing project-type checks only). forcedTrades: ids the user picked on the chip.
 */
export function analyseVendor(text, trades, { forcedTrades = null, dates = [], today = null, festivalDates = {} } = {}) {
  const det = detectTrades(text, trades);
  const ids = forcedTrades?.length ? forcedTrades : det.trades.map((t) => t.id);
  const chosen = ids.map((id) => trades.find((t) => t.id === id)).filter(Boolean);
  if (!chosen.length) return null;
  const mentioned = [];
  let open = [];
  for (const t of chosen) {
    const d = tradeDecisions(text, t);
    mentioned.push(...d.mentioned);
    open.push(...d.open);
  }
  open = open.sort((a, b) => BLOCK_ORDER[a.blocks] - BLOCK_ORDER[b.blocks] || b.weight - a.weight);
  const total = chosen.reduce((n, t) => n + t.must_ask.reduce((m, d) => m + d.weight, 0), 0);
  const covered = mentioned.reduce((n, m) => n + (chosen.find((t) => t.id === m.trade).must_ask.find((d) => d.id === m.id)?.weight ?? 0), 0);
  return {
    detected: det.trades,
    ambiguous: det.ambiguous,
    trades: chosen.map((t) => ({ id: t.id, name: t.name })),
    chosenBy: forcedTrades?.length ? 'user' : 'detected',
    mentioned,
    openDecisions: open.map((d) => ({ ...d, text: formatQuestion(d, 'en'), textHinglish: formatQuestion(d, 'hinglish') })),
    // Share of the trade's must-ask weight the request at least mentions (not a readiness score).
    coverage: total ? Math.round((covered / total) * 100) : 0,
    units: localUnits(text),
    terms: tradeTerms(text, chosen),
    season: seasonWarnings(chosen, { dates, today, festivalDates }),
    orderSlip: [...new Set(chosen.flatMap((t) => t.order_slip))],
    checklist: [...new Set(chosen.flatMap((t) => t.deliverable_checklist))],
    willNotDo: [...new Set(chosen.flatMap((t) => t.will_not_do))],
    note: 'Suggestions from BriefReady’s trade checks. Nothing here is confirmed by the client.',
  };
}
