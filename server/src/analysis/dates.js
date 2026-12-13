// Indian date checker: festival and relative-date references in a request
// ("Diwali ke pehle", "Holi ke baad", "next month ke end tak", "agla Monday",
// "financial year khatam hone se pehle") turned into a suggested date and a
// precise question for the client.
//
// Rules:
// - Deterministic. No AI call, and the evaluated prompts are untouched.
// - A hint is ALWAYS a question, never a confirmed date. Nothing here changes
//   a requirement's status.
// - Festival dates come from src/data/holidays-in.json (DoPT central-government
//   lists, see its "verification" note). A year that is not in the file gets no
//   date, only a question.
// - When the message was sent is unknown, so relative dates are worked out from
//   the day of the review (India time) and say so.
// A static JSON import, not a file read at runtime: the production bundler includes what is imported, while a
// file read by path was left out of the Vercel function (13 December 2026 incident, see docs/evidence).
import DATA from '../data/holidays-in.json' with { type: 'json' };

// ------------------------------------------------------------------ vocabulary
// Latin and Devanagari spellings seen in English, Hindi and Hinglish requests.
const FESTIVALS = {
  diwali: ['diwali', 'deepavali', 'divali', 'dipawali', 'deepawali', 'दिवाली', 'दीवाली', 'दीपावली'],
  holi: ['holi', 'होली'],
  dussehra: ['dussehra', 'dussera', 'dusshera', 'dasara', 'dashera', 'dasehra', 'vijayadashami', 'vijaya dashami', 'दशहरा', 'दशहरे', 'विजयादशमी'],
  durga_puja: ['durga puja', 'durga pooja', 'pujo', 'दुर्गा पूजा'],
  navratri: ['navratri', 'navaratri', 'navratra', 'navratre', 'नवरात्रि', 'नवरात्र', 'नवरात्रे'],
  eid_ul_fitr: ['eid', 'eid ul fitr', 'eid-ul-fitr', 'id-ul-fitr', 'eid al fitr', 'ramzan eid', 'ramadan eid', 'meethi eid', 'ईद'],
  eid_ul_zuha: ['bakrid', 'bakri eid', 'bakra eid', 'eid al adha', 'eid ul adha', 'eid-ul-adha', 'id-ul-zuha', 'eid ul zuha', 'बकरीद'],
  christmas: ['christmas', 'xmas', 'क्रिसमस'],
  janmashtami: ['janmashtami', 'janmasthami', 'janamashtami', 'krishna janmashtami', 'जन्माष्टमी'],
  ganesh_chaturthi: ['ganesh chaturthi', 'ganesh chathurthi', 'ganpati', 'ganapati', 'vinayaka chaturthi', 'vinayak chaturthi', 'गणेश चतुर्थी', 'गणपति'],
  makar_sankranti: ['makar sankranti', 'makara sankranti', 'sankranti', 'uttarayan', 'मकर संक्रांति', 'संक्रांति'],
  pongal: ['pongal', 'पोंगल'],
  onam: ['onam', 'ओणम'],
  baisakhi: ['baisakhi', 'vaisakhi', 'बैसाखी'],
  raksha_bandhan: ['raksha bandhan', 'rakshabandhan', 'rakhi', 'रक्षाबंधन', 'रक्षा बंधन', 'राखी'],
  chhath: ['chhath', 'chhath puja', 'chhat puja', 'छठ'],
  guru_nanak_jayanti: ['guru nanak jayanti', 'gurpurab', 'gurpurb', 'guru purab', 'गुरु नानक जयंती'],
  karva_chauth: ['karva chauth', 'karwa chauth', 'karva chouth', 'करवा चौथ'],
  bhai_dooj: ['bhai dooj', 'bhai duj', 'bhaidooj', 'भाई दूज'],
  govardhan_puja: ['govardhan puja', 'govardhan pooja', 'गोवर्धन पूजा'],
  maha_shivratri: ['maha shivratri', 'mahashivratri', 'shivratri', 'महाशिवरात्रि', 'शिवरात्रि'],
  ram_navami: ['ram navami', 'ramnavami', 'राम नवमी'],
  republic_day: ['republic day', 'गणतंत्र दिवस'],
  independence_day: ['independence day', 'स्वतंत्रता दिवस'],
  gandhi_jayanti: ['gandhi jayanti', 'गांधी जयंती'],
};
const REGIONAL = {
  pongal: 'mainly in Tamil Nadu', onam: 'mainly in Kerala', chhath: 'mainly in Bihar, Jharkhand and eastern Uttar Pradesh',
  durga_puja: 'mainly in West Bengal, Assam and Odisha, over several days', baisakhi: 'mainly in Punjab, under other names elsewhere',
  ganesh_chaturthi: 'mainly in Maharashtra, Karnataka and Goa, over up to ten days', makar_sankranti: 'under different names and dates in different states',
};
const GENERIC_FESTIVAL = ['festival', 'festive season', 'tyohar', 'tyohaar', 'tyohar season', 'त्योहार', 'त्यौहार'];

const L = '(?<![\\p{L}\\p{M}\\p{N}])';
const R = '(?![\\p{L}\\p{M}\\p{N}])';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ -]/g, '[\\s-]*');

const BEFORE_WORDS = 'pehle|pahle|pehele|pehla|पहले|पूर्व|before';
const AFTER_WORDS = 'baad|bad|बाद|after';
const UNIT = '(din|dino|days?|दिन|hafte|hafton|weeks?|हफ्ते|हफ़्ते|saptah|सप्ताह)';
const toDays = (n, unit) => n * (/^(hafte|hafton|week|weeks|हफ्ते|हफ़्ते|saptah|सप्ताह)$/i.test(unit) ? 7 : 1);

// ------------------------------------------------------------------ calendar helpers (all dates are UTC midnight of an IST calendar day)
const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
const parse = (s) => new Date(`${s}T00:00:00Z`);
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const fmt = (d) => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtShort = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function istToday(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return parse(p);
}

const GAZETTED = new Set(Object.values(DATA.years).flatMap((y) => y.holidays.filter((h) => h.list === 'gazetted').map((h) => h.date)));
/** Mon-Fri days after `from` up to and including `to`, skipping central-government gazetted holidays. */
export function workingDaysBetween(from, to) {
  if (to <= from) return 0;
  let n = 0;
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !GAZETTED.has(iso(d))) n++;
  }
  return n;
}

/** Next listed occurrence of a festival on or after `today`, with its source; null if the year is not in the data. */
export function festivalDate(key, today) {
  const years = Object.keys(DATA.years).sort();
  for (const y of years) {
    const h = DATA.years[y].holidays.find((x) => x.key === key);
    if (h && parse(h.spanTo ?? h.date) >= today) return { ...h, year: Number(y), source: DATA.years[y].source, sourceUrls: DATA.years[y].sourceUrls };
  }
  return null;
}
export const holidayYears = () => Object.keys(DATA.years).map(Number);
export const holidayMeta = () => ({ verification: DATA.verification, regionNote: DATA.regionNote, years: holidayYears() });

// ------------------------------------------------------------------ phrase finders
function relationAround(text, start, end) {
  const after = text.slice(end, end + 40).toLowerCase();
  const before = text.slice(Math.max(0, start - 40), start).toLowerCase();
  let m;
  // "Diwali ke 10 din pehle", "Diwali se 2 hafte baad"
  if ((m = after.match(new RegExp(`^\\s*(?:ke|के|se|से|ka|की|ki)?\\s*(\\d{1,3})\\s*${UNIT}\\s*(${BEFORE_WORDS}|${AFTER_WORDS})`, 'iu')))) {
    const sign = new RegExp(`^(${BEFORE_WORDS})$`, 'iu').test(m[3]) ? -1 : 1;
    return { relation: sign < 0 ? 'before' : 'after', offsetDays: sign * toDays(+m[1], m[2]), end: end + m[0].length };
  }
  // "10 days before Diwali", "2 weeks after Holi"
  if ((m = before.match(new RegExp(`(\\d{1,3})\\s*${UNIT}\\s*(before|after|pehle|baad)\\s*(?:the\\s*)?$`, 'iu')))) {
    const sign = /before|pehle/i.test(m[3]) ? -1 : 1;
    return { relation: sign < 0 ? 'before' : 'after', offsetDays: sign * toDays(+m[1], m[2]), start: start - m[0].length };
  }
  if ((m = after.match(new RegExp(`^\\s*(?:ke|के|se|से)?\\s*(${BEFORE_WORDS})`, 'iu')))) return { relation: 'before', end: end + m[0].length };
  if ((m = after.match(new RegExp(`^\\s*(?:ke|के|se|से)?\\s*(${AFTER_WORDS})`, 'iu')))) return { relation: 'after', end: end + m[0].length };
  if ((m = after.match(/^\s*(?:ke|के)?\s*(tak|तक|till|until)/iu))) return { relation: 'by', end: end + m[0].length };
  if ((m = after.match(/^\s*(?:ke|के)?\s*(aas[\s-]?paas|aaspas|आसपास|आस-पास|around|time pe|ke time)/iu))) return { relation: 'around', end: end + m[0].length };
  if ((m = before.match(/(before|ahead of|prior to|by|till|until|no later than)\s+(?:the\s+)?$/iu))) return { relation: /by|till|until|no later/i.test(m[1]) ? 'by' : 'before', start: start - m[0].length };
  if ((m = before.match(/(after|post)\s+(?:the\s+)?$/iu))) return { relation: 'after', start: start - m[0].length };
  if ((m = before.match(/(around|near|during|for)\s+(?:the\s+)?$/iu))) return { relation: 'around', start: start - m[0].length };
  return { relation: 'mention' };
}

function festivalHints(text, today) {
  const out = [];
  const keys = Object.entries(FESTIVALS).flatMap(([key, names]) => names.map((n) => [key, n])).sort((a, b) => b[1].length - a[1].length);
  const re = new RegExp(`${L}(${keys.map(([, n]) => esc(n)).join('|')})${R}`, 'giu');
  const byName = new Map(keys.map(([k, n]) => [n.replace(/\s+/g, ' ').toLowerCase(), k]));
  for (const m of text.matchAll(re)) {
    const word = m[1].toLowerCase().replace(/[\s-]+/g, ' ');
    const key = byName.get(word) ?? byName.get(word.replace(/ /g, '-')) ?? [...byName.entries()].find(([n]) => n.replace(/[\s-]+/g, ' ') === word)?.[1];
    if (!key) continue;
    const rel = relationAround(text, m.index, m.index + m[0].length);
    const start = rel.start ?? m.index, end = rel.end ?? m.index + m[0].length;
    out.push(buildFestival(key, rel, { start, end, quote: text.slice(start, end) }, today));
  }
  const g = new RegExp(`${L}(${GENERIC_FESTIVAL.map(esc).join('|')})${R}`, 'giu');
  for (const m of text.matchAll(g)) {
    const rel = relationAround(text, m.index, m.index + m[0].length);
    const start = rel.start ?? m.index, end = rel.end ?? m.index + m[0].length;
    if (rel.relation === 'mention') continue; // "festival offers" etc. are not dates
    out.push({
      kind: 'festival_unnamed', span: { start, end }, quote: text.slice(start, end), relation: rel.relation, offsetDays: rel.offsetDays ?? 0,
      suggestedDate: null, reference: null,
      question: 'Which festival do you mean, and in which year? Festival dates change every year and differ by region.',
      notes: ['The request ties a date to a festival without naming it.'],
    });
  }
  return out;
}

function buildFestival(key, rel, where, today) {
  const f = festivalDate(key, today);
  const names = { eid_ul_fitr: 'Eid', navratri: 'Navratri' };
  const label = f?.name ?? (FESTIVALS[key][0][0].toUpperCase() + FESTIVALS[key][0].slice(1));
  const notes = [];
  if (REGIONAL[key]) notes.push(`${label.replace(/ \(.*\)$/, '')} is observed ${REGIONAL[key]}; local dates can differ from the central list.`);
  if (f?.moonSighting) notes.push('This date depends on the sighting of the moon and can move by a day.');
  if (key === 'eid_ul_fitr') {
    const z = festivalDate('eid_ul_zuha', today);
    if (z) notes.push(`If the client means Bakrid (Id-ul-Zuha), that falls on ${fmt(parse(z.date))}.`);
  }
  const thisYear = DATA.years[String(today.getUTCFullYear())]?.holidays.find((x) => x.key === key);
  if (f && thisYear && f.year > today.getUTCFullYear()) notes.push(`${f.name.replace(/ \(.*\)$/, '')} this year (${fmtShort(parse(thisYear.date))}) has already passed, so this uses ${f.year}.`);
  if (key === 'navratri') notes.push('Navratri comes twice a year (Chaitra in spring, Sharad in autumn). The central list only dates the first day of Chaitra Navratri.');
  if (key === 'durga_puja' && f) notes.push(`The central list gives Maha Saptami to Maha Navami as ${fmtShort(parse(f.date))} to ${fmtShort(parse(f.spanTo))}.`);
  const base = { kind: 'festival', span: { start: where.start, end: where.end }, quote: where.quote, relation: rel.relation, offsetDays: rel.offsetDays ?? 0, festivalKey: key, notes };
  if (!f) {
    return { ...base, reference: { name: names[key] ?? label, date: null }, suggestedDate: null,
      question: `On which date does the client expect ${names[key] ?? label}? We do not have an official date for the next one yet (lists cover ${holidayYears().join(' and ')}).` };
  }
  const day = parse(f.date);
  let target = day;
  let question;
  const on = `${f.name} falls on ${fmt(day)} (central government holiday list ${f.year})`;
  if (rel.offsetDays) {
    target = addDays(day, rel.offsetDays);
    const n = Math.abs(rel.offsetDays);
    question = `${on}. ${n} day${n === 1 ? '' : 's'} ${rel.offsetDays < 0 ? 'before' : 'after'} that is ${fmt(target)}. Is that the date you mean?`;
  } else if (rel.relation === 'before') {
    target = addDays(day, -1);
    question = `${on}. Should it be finished by ${fmt(target)}, the day before?`;
  } else if (rel.relation === 'by') {
    question = `${on}. Is that day itself the deadline?`;
  } else if (rel.relation === 'after') {
    target = addDays(day, 1);
    question = `${on}. Does "after ${f.name.replace(/ \(.*\)$/, '')}" mean starting from ${fmt(target)}, and is there a latest date?`;
  } else if (rel.relation === 'around') {
    question = `${on}. "Around" could mean the week before or after. Which exact date should we plan for?`;
  } else {
    question = `The request mentions ${f.name.replace(/ \(.*\)$/, '')}, which falls on ${fmt(day)}. Does this date affect the deadline?`;
  }
  return {
    ...base,
    reference: { name: f.name, date: f.date, list: f.list, year: f.year, moonSighting: !!f.moonSighting, source: f.source, sourceUrls: f.sourceUrls },
    suggestedDate: iso(target),
    question,
  };
}

const WEEKDAYS = [
  ['sunday', 'ravivar', 'रविवार'], ['monday', 'somvar', 'somwar', 'सोमवार'], ['tuesday', 'mangalvar', 'mangalwar', 'मंगलवार'],
  ['wednesday', 'budhvar', 'budhwar', 'बुधवार'], ['thursday', 'guruvar', 'guruwar', 'brihaspativar', 'गुरुवार'],
  ['friday', 'shukravar', 'shukrawar', 'शुक्रवार'], ['saturday', 'shanivar', 'shaniwar', 'शनिवार'],
];

function relativeHints(text, today) {
  const out = [];
  const push = (m, kind, suggested, question, notes = []) => out.push({
    kind, span: { start: m.index, end: m.index + m[0].length }, quote: m[0], relation: 'by', offsetDays: 0,
    suggestedDate: suggested ? iso(suggested) : null, reference: null, question,
    notes: ['When the message was sent is not known, so this is worked out from today’s date.', ...notes],
  });
  const monthEnd = (y, mo) => new Date(Date.UTC(y, mo + 1, 0));
  const y = today.getUTCFullYear(), mo = today.getUTCMonth();
  const seen = [];
  const free = (m) => !seen.some(([s, e]) => m.index < e && m.index + m[0].length > s) && seen.push([m.index, m.index + m[0].length]);

  // next month end ("next month ke end tak", "agle mahine ke end tak", "end of next month")
  for (const m of text.matchAll(/(?:next month|agle mahine|agla mahina|अगले महीने)\s*(?:ke|ka|ki|के|की)?\s*(?:end|ant|aakhir|akhir|last|अंत|आखिर|आख़िर)(?:\s*(?:tak|तक|se pehle|से पहले))?|end of (?:the )?next month/giu)) {
    if (!free(m)) continue;
    const d = monthEnd(y, mo + 1);
    push(m, 'month_end', d, `Does "end of next month" mean ${fmt(d)}?`);
  }
  // this month end ("month end", "is mahine ki last date", "mahine ke end tak", "end of the month")
  for (const m of text.matchAll(/(?:this\s+)?month[\s-]?end|(?:is|iss|इस)\s+(?:mahine|month|महीने)\s*(?:ki|ke|का|की|के)?\s*(?:last date|last|end|aakhri|akhri|आखिरी|अंत)(?:\s*date)?|(?:mahine|महीने)\s*(?:ke|के)\s*(?:end|ant|aakhir|अंत|आखिर)|end of (?:the|this) month/giu)) {
    if (!free(m)) continue;
    const d = monthEnd(y, mo);
    const n = monthEnd(y, mo + 1);
    push(m, 'month_end', d, `Does "month end" mean ${fmt(d)}, or the end of a later month such as ${fmtShort(n)}?`);
  }
  // financial year end
  for (const m of text.matchAll(/(?:end of (?:the |this )?(?:financial year|fy))|(?:financial year|fiscal year|\bfy\b|vittiya varsh|वित्तीय वर्ष)\s*(?:ke\s*)?(?:end|ends|close|closing|khatam|khatm|ख़त्म|खत्म|समाप्त)(?:\s*(?:hone|होने)\s*(?:se|से)\s*(?:pehle|पहले))?/giu)) {
    if (!free(m)) continue;
    const fyEndYear = mo >= 3 ? y + 1 : y; // Indian FY: 1 April to 31 March
    const d = new Date(Date.UTC(fyEndYear, 2, 31));
    push(m, 'financial_year_end', /pehle|पहले|before/i.test(m[0]) ? addDays(d, -1) : d,
      `The Indian financial year ends on ${fmt(d)}. Is that the deadline${/pehle|पहले/.test(m[0]) ? ', or a few days before it' : ''}?`);
  }
  // year end
  for (const m of text.matchAll(/year[\s-]end|end of (?:the |this )?year|(?:saal|sal|साल)\s*(?:ke|के)\s*(?:end|ant|aakhir|अंत|आखिर)|december end/giu)) {
    if (!free(m)) continue;
    const d = new Date(Date.UTC(y, 11, 31));
    push(m, 'year_end', d, `Does "year end" mean ${fmt(d)}, or the end of the financial year (31 March)?`);
  }
  // next week
  for (const m of text.matchAll(/next week|agle (?:hafte|week)|agla (?:hafta|week)|अगले हफ्ते|अगले हफ़्ते|अगले सप्ताह/giu)) {
    if (!free(m)) continue;
    const toMon = (8 - today.getUTCDay()) % 7 || 7;
    const mon = addDays(today, toMon), sun = addDays(mon, 6);
    push(m, 'next_week', sun, `"Next week" would be ${fmtShort(mon)} to ${fmtShort(sun)} if the message was sent today. Which day exactly?`);
  }
  // next / this weekday ("agla Monday", "next Friday", "is Shukravar")
  const wd = WEEKDAYS.flatMap((names, i) => names.map((n) => [n, i]));
  const wre = new RegExp(`${L}(next|agla|agle|aane wala|aane wale|coming|this|is|iss|अगला|अगले|इस)\\s+(${wd.map(([n]) => esc(n)).join('|')})${R}`, 'giu');
  for (const m of text.matchAll(wre)) {
    if (!free(m)) continue;
    const idx = wd.find(([n]) => n === m[2].toLowerCase())?.[1];
    if (idx == null) continue;
    const ahead = ((idx - today.getUTCDay() + 7) % 7) || 7;
    const first = addDays(today, ahead), second = addDays(first, 7);
    const isNext = /next|agla|agle|अगला|अगले/i.test(m[1]);
    push(m, 'weekday', first, isNext
      ? `"${m[0]}" could mean ${fmt(first)} or ${fmt(second)}, depending on when the message was sent. Which one?`
      : `Does "${m[0]}" mean ${fmt(first)}?`);
  }
  return out;
}

/**
 * Find festival and relative-date references and turn each into a suggested
 * date plus a question. `requirements` (optional) links hints to the points
 * whose quotes overlap them.
 */
export function findDateHints(text, { now = new Date(), requirements = [] } = {}) {
  const src = String(text ?? '');
  if (!src.trim()) return [];
  const today = istToday(now);
  const hints = [...festivalHints(src, today), ...relativeHints(src, today)]
    .sort((a, b) => a.span.start - b.span.start)
    .filter((h, i, all) => !all.slice(0, i).some((o) => o.span.start < h.span.end && o.span.end > h.span.start && o.kind === h.kind));
  return hints.slice(0, 8).map((h, i) => {
    const relatedIds = requirements
      .filter((r) => (r.evidence ?? []).some((e) => (e.spans ?? []).some((s) => s.start < h.span.end && s.end > h.span.start)))
      .map((r) => r.id);
    const target = h.suggestedDate ? parse(h.suggestedDate) : null;
    return {
      id: `DH${i + 1}`,
      ...h,
      workingDaysFromToday: target && target > today ? workingDaysBetween(today, target) : null,
      inPast: !!(target && target < today),
      relatedIds,
      status: 'to_confirm',
    };
  });
}
