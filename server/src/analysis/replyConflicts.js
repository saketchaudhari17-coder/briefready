/**
 * Round 3 · extra improvement (scope changes across replies): deterministic parts.
 *
 *  - scopeTagFor(change): every reply change gets one tag (added / removed / moved / clarified), computed in code
 *    from its verified type and scope effect. The model never sets it.
 *  - joinPrior(priorText): the client's earlier messages as one indexed text, with message boundaries.
 *  - verifyReplyContradictions(...): a reply contradiction is kept only when its earlier quote is found word for
 *    word in the earlier client messages AND its new quote is found in the reply.
 *  - numericReplyConflicts(...): the same counted thing with two different numbers ("3 pages" earlier, "5 pages"
 *    now) where the reply does not say it is a change. Added even when the model missed it.
 *
 * A contradiction is never resolved here. It stays "open" until the user or the client decides.
 */
import { createEvidenceIndex, locateQuote } from '../validate/evidence.js';
import { computeImpact } from './impact.js';

export const SCOPE_TAGS = ['added', 'removed', 'moved', 'clarified'];

/**
 * added     = the change adds work (a new item that is not scope-neutral, or a modification that expands scope)
 * removed   = the client explicitly drops work (a removal, or a modification that reduces scope)
 * moved     = an agreed item is changed in place without clearly adding or removing work
 *             (a different date, a swap, a feature moved to a later phase)
 * clarified = the reply answers an open point, repeats something already agreed, or adds a detail that does not
 *             change the work (a start date, a name: a new item the model rated scope-neutral)
 */
export function scopeTagFor({ type, scopeEffect }) {
  if (type === 'new') return scopeEffect === 'reduces' ? 'removed' : scopeEffect === 'neutral' ? 'clarified' : 'added';
  if (type === 'removed') return 'removed';
  if (type === 'modified') return scopeEffect === 'expands' ? 'added' : scopeEffect === 'reduces' ? 'removed' : 'moved';
  return 'clarified'; // resolves, already_included
}

const MAX_PRIOR_MESSAGES = 10;
const MAX_PRIOR_CHARS = 40_000;
const SEP = '\n\n';

/**
 * Normalise priorText (string or string[]) into one text plus message boundaries.
 * The first message (the original request) is always kept; if the total is too long, the oldest replies go first.
 */
export function joinPrior(priorText) {
  // Keep each message's position in the conversation (0 = first request, n = client reply n), so a conflict
  // still points at the right message after older replies were left out.
  let list = (Array.isArray(priorText) ? priorText : priorText ? [priorText] : [])
    .filter((t) => typeof t === 'string' && t.trim())
    .map((t, index) => ({ text: t.slice(0, 20_000), index }));
  if (list.length > MAX_PRIOR_MESSAGES) list = [list[0], ...list.slice(-(MAX_PRIOR_MESSAGES - 1))];
  const total = () => list.reduce((n, m) => n + m.text.length + SEP.length, 0);
  while (list.length > 1 && total() > MAX_PRIOR_CHARS) list.splice(1, 1);
  const bounds = [];
  let at = 0;
  for (const m of list) {
    bounds.push({ start: at, end: at + m.text.length, index: m.index });
    at += m.text.length + SEP.length;
  }
  return { text: list.map((m) => m.text).join(SEP), messages: list.map((m) => m.text), bounds };
}

const messageOf = (bounds, pos) => Math.max(0, bounds.findIndex((b) => pos >= b.start && pos < b.end));

/** Spans relative to the message they sit in, so the UI can point at "the first request" or "reply 2". */
function inMessage(prior, spans) {
  const m = messageOf(prior.bounds, spans[0]?.start ?? 0);
  const off = prior.bounds[m]?.start ?? 0;
  return { messageIndex: prior.bounds[m]?.index ?? m, spans: spans.map((s) => ({ start: s.start - off, end: s.end - off })) };
}

const overlaps = (a, b) => a.some((x) => b.some((y) => x.start < y.end && y.start < x.end));

/**
 * Keep only reply contradictions quoted exactly on both sides. Returns { contradictions, dropped }.
 * Without earlier client messages, the earlier side can only be checked against the baseline titles and details:
 * those are BriefReady's own summary, so such a pair is flagged as such.
 */
export function verifyReplyContradictions(raw, { prior, newIndex, baseline, baselineIds: validIds }) {
  const priorIndex = prior.text ? createEvidenceIndex(prior.text) : null;
  const summaryIndex = createEvidenceIndex(baseline.map((r) => `${r.title}${r.detail ? `: ${r.detail}` : ''}`).join('\n'));
  const out = [];
  let dropped = 0;
  for (const c of raw ?? []) {
    const now = locateQuote(newIndex, c.newQuote);
    let earlier = priorIndex ? locateQuote(priorIndex, c.earlierQuote) : { found: false };
    let fromSummary = false;
    if (!earlier.found && !priorIndex) {
      earlier = locateQuote(summaryIndex, c.earlierQuote);
      fromSummary = earlier.found;
    }
    if (!now.found || !earlier.found) {
      dropped++;
      continue;
    }
    if (out.some((o) => overlaps(o.now.spans, now.spans) && o.earlier.quote === earlier.matchedText)) continue;
    const where = fromSummary ? { messageIndex: null, spans: [] } : inMessage(prior, earlier.spans);
    out.push(contradiction({
      earlier: { quote: earlier.matchedText, ...where, source: fromSummary ? 'brief_summary' : 'client' },
      now: { quote: now.matchedText, spans: now.spans },
      reason: String(c.reason ?? '').trim(),
      baselineIds: (c.baselineIds ?? []).filter((id) => validIds.has(id)),
      flags: fromSummary ? ['The earlier side comes from BriefReady’s summary of the brief, not the client’s own words.'] : [],
    }));
  }
  return { contradictions: out, dropped };
}

function contradiction({ earlier, now, reason, baselineIds = [], flags = [] }) {
  return {
    status: 'open',
    earlier,
    now,
    reason: reason || `Earlier the client said “${earlier.quote}”; now they say “${now.quote}”.`,
    clarificationNeeded: `Earlier you said “${earlier.quote}”, and now “${now.quote}”. Which one should we go with?`,
    baselineIds,
    changeIds: [],
    impact: computeImpact({ functional: 1, dependency: 1, rework: 2, deliveryRisk: 2 }),
    flags,
  };
}

// ----------------------------------------------------------------------------------------------------------------
// Deterministic numeric guard
// ----------------------------------------------------------------------------------------------------------------

// Counted things whose number defines scope or schedule. Singular/plural and common Hinglish spellings.
const NOUNS = {
  page: /^(?:web\s?)?pages?$|^panne$/i,
  screen: /^screens?$/i,
  video: /^videos?$/i,
  reel: /^reels?$/i,
  post: /^posts?$/i,
  logo: /^logos?$/i,
  product: /^products?$/i,
  photo: /^(?:photos?|pics?|pictures?)$/i,
  revision: /^(?:revisions?|rounds?)$/i,
  language: /^languages?$/i,
  day: /^(?:days?|din)$/i,
  week: /^(?:weeks?|hafte?)$/i,
  month: /^(?:months?|mahine?)$/i,
  guest: /^(?:guests?|log|people|persons?|pax)$/i,
  piece: /^(?:pieces?|pcs|nos?)$/i,
};
// Words after a number that do not name a counted deliverable (units, money, time of day, filler).
const NOT_COUNTED = /^(?:rupees?|lakhs?|lakh|crores?|thousand|hundred|hazaar|percent|hours?|minutes?|seconds?|years?|ghante|baje|times?|inch(?:es)?|feet|foot|metres?|meters?|tons?|gsm|plates?|people|baje|tareekh|january|february|march|april|june|july|august|september|october|november|december)$/i;
const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const COUNT = /(?<![\p{L}\p{N}.,])(\d{1,5}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)(?:\s*[-–]\s*\d{1,5})?\s+(?:more\s+|extra\s+|additional\s+|different\s+|separate\s+)?([\p{L}]+(?:\s[\p{L}]+)?)/giu;
// The reply says it is changing something on purpose: that is a modification, not a contradiction.
const CHANGE_MARKER = /\b(?:instead|change|changed|changing|make it|increase|decrease|reduce|extend|update|updated|revise|revised|actually|rather|now we|switch|swap|replace|more|extra|additional|another|plus|also add|add|remove|removed|drop|dropped|cut|skip|fewer|less|so \d+ \p{L}+ now|cancel)\b|\bbadal|\bab\s|\bbadha|\bkam\s?kar/iu;
const RANGE = /\d\s*[-–]\s*\d|\b(?:around|about|approx|approximately|roughly|lagbhag|takreeban|up to|upto|max|maximum|at least|minimum)\b/i;

function sentenceAround(text, start, end) {
  const left = Math.max(text.lastIndexOf('.', start - 1), text.lastIndexOf('\n', start - 1), text.lastIndexOf('?', start - 1), text.lastIndexOf('!', start - 1));
  const rights = ['.', '\n', '?', '!'].map((ch) => text.indexOf(ch, end)).filter((i) => i !== -1);
  const right = rights.length ? Math.min(...rights) : text.length;
  return { start: left + 1, end: right, text: text.slice(left + 1, right) };
}

function countsIn(text) {
  const out = [];
  for (const m of text.matchAll(COUNT)) {
    const words = m[2].split(/\s/);
    let noun = Object.keys(NOUNS).find((k) => NOUNS[k].test(words[0]) || (words[1] && /^(?:web|landing|product|home)$/i.test(words[0]) && NOUNS[k].test(words[1])));
    // Any other counted word ("20 kurtas", "5 banners"): matched only against the same word on the other side.
    if (!noun && /^\p{L}{4,}$/u.test(words[0]) && !NOT_COUNTED.test(words[0])) noun = `w:${words[0].toLowerCase().replace(/(?:es|s)$/, '')}`;
    if (!noun) continue;
    const raw = m[1].toLowerCase();
    const n = WORD_NUM[raw] ?? Number(raw);
    // The quote ends at the counted noun ("5 pages", "4 landing pages"), not at the next word.
    const nounWords = !NOUNS[noun] || NOUNS[noun].test(words[0]) ? 1 : 2;
    const end = m.index + m[0].length - (m[2].length - words.slice(0, nounWords).join(' ').length);
    const sentence = sentenceAround(text, m.index, end);
    out.push({ noun, n, start: m.index, end, sentence });
  }
  return out;
}

/**
 * "3 pages" in an earlier message, "5 pages" in the reply, and the reply sentence does not say it is a change:
 * an open contradiction. Ranges and approximations are left to the model (they are unclear, not conflicting).
 */
export function numericReplyConflicts(prior, newText) {
  if (!prior.text) return [];
  const before = countsIn(prior.text).filter((c) => !RANGE.test(prior.text.slice(c.start, c.end + 2)));
  const now = countsIn(newText).filter((c) => !RANGE.test(c.sentence.text) && !CHANGE_MARKER.test(c.sentence.text));
  const out = [];
  for (const b of now) {
    const a = [...before].reverse().find((x) => x.noun === b.noun); // the latest earlier figure for the same thing
    if (!a || a.n === b.n) continue;
    // Days/weeks/months next to a different noun phrase are often separate things ("2 days for design");
    // only a sentence about the deadline or delivery counts for time units.
    if (['day', 'week', 'month'].includes(b.noun) && !/\b(?:deadline|deliver|delivery|done|ready|finish|complete|launch|within|in)\b/i.test(b.sentence.text)) continue;
    out.push({
      earlier: { quote: prior.text.slice(a.start, a.end), ...inMessage(prior, [{ start: a.start, end: a.end }]), source: 'client' },
      now: { quote: newText.slice(b.start, b.end), spans: [{ start: b.start, end: b.end }] },
      noun: b.noun,
    });
  }
  return out;
}

/** Merge model and rule contradictions, link them to the changes they touch, and number them. */
export function finishReplyContradictions({ verified, numeric, changes }) {
  const all = [...verified];
  for (const n of numeric) {
    const dup = all.some((c) => overlaps(c.now.spans, n.now.spans));
    if (dup) continue;
    all.push(contradiction({
      earlier: n.earlier,
      now: n.now,
      reason: `The client gave a different number for the same thing: “${n.earlier.quote}” earlier, “${n.now.quote}” now, without saying it is a change.`,
      flags: ['Added by BriefReady’s number check.'],
    }));
  }
  all.forEach((c, i) => {
    c.id = `RC${i + 1}`;
    c.changeIds = changes.filter((ch) => ch.evidence.some((e) => overlaps(e.spans, c.now.spans))).map((ch) => ch.id);
  });
  // A change that sits on one side of an open contradiction must not look settled.
  for (const c of all) {
    for (const ch of changes.filter((x) => c.changeIds.includes(x.id))) {
      ch.contradictionIds = [...(ch.contradictionIds ?? []), c.id];
      ch.flags.push(`Conflicts with what the client said earlier: “${c.earlier.quote}”. Agree which one holds before accepting.`);
      if (!ch.clarificationNeeded) ch.clarificationNeeded = c.clarificationNeeded;
    }
  }
  return all;
}
