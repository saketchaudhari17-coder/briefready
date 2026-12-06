/**
 * Completeness checks used on the website path (a project type is set). They only ADD open points or hold
 * points open: a Missing item for a decision nearly every request leaves out, an Unclear item for an
 * always-vague word, a conflict between two budget figures, a question about an amount with no currency.
 * Nothing is ever confirmed here.
 */
import { computeImpact } from './impact.js';
import { findVagueTerms } from './vague.js';

const nextId = (requirements) => `R${Math.max(0, ...requirements.map((r) => Number(/^R(\d+)$/.exec(r.id)?.[1] ?? 0))) + 1}`;

function missing(requirements, { category, field, title, detail, ask, why, factors }) {
  return {
    id: nextId(requirements),
    category,
    status: 'missing',
    claimedStatus: 'missing',
    title,
    detail,
    evidence: [],
    rejectedEvidence: [],
    clarificationNeeded: ask,
    field,
    whyItMatters: why,
    impact: { ...computeImpact(factors), rationale: why },
    flags: [],
  };
}

/** The problem statement names "definition of done" as a decision requests leave out. */
export function addMissingDecisions(requirements) {
  const out = [...requirements];
  const has = (field, category) => out.some((r) => r.field === field || r.category === category);
  if (!has('acceptance_criteria', 'acceptance')) {
    out.push(
      missing(out, {
        category: 'acceptance',
        field: 'acceptance_criteria',
        title: 'What counts as done',
        detail: 'The request does not say when the work counts as finished or who signs it off.',
        ask: 'What has to be true for the client to call this finished, and who signs it off?',
        why: 'Without an agreed finish line, the end of the project and the final payment are open to dispute.',
        factors: { functional: 1, dependency: 1, rework: 2, deliveryRisk: 2 },
      }),
    );
  }
  return out;
}

/**
 * Vague-word guard: a word that is vague in nearly every request ("modern", "ASAP", "aesthetic", "like Nike")
 * is always shown as Unclear, even when the AI folded it into a Confirmed quote ("2 aesthetic reels" stays
 * Confirmed as two reels; "aesthetic" becomes its own Unclear point). Adds at most MAX_GUARD items.
 */
const MAX_GUARD = 4;
export function addVagueWordGuard(requirements, originalText) {
  const out = [...requirements];
  // Re-read on every word: a point turned Unclear below covers every vague word inside it.
  const covered = (h, open = out.filter((r) => r.status !== 'confirmed' && r.status !== 'missing')) =>
    open.some((r) => r.evidence.some((e) => (e.spans ?? []).some((s) => s.start <= h.start && s.end >= h.end))) ||
    open.some((r) => r.evidence.some((e) => e.quote.toLowerCase() === h.quote.toLowerCase()));
  const seen = new Set();
  let added = 0;
  const hits = findVagueTerms(originalText);
  // The words of a confirmed point's quotes once every always-vague word in them is blanked out. Uses the hits
  // found in the whole request, by position: some words are vague only in context ("a logo like Nike"), so the
  // quote on its own ("like Nike") would not be recognised.
  const leftover = (point) => point.evidence.flatMap((e) => e.spans ?? []).map((s) => {
    const chars = [...originalText.slice(s.start, s.end)];
    for (const v of hits) if (v.guard && v.start >= s.start && v.end <= s.end) chars.fill(' ', v.start - s.start, v.end - s.start);
    return chars.join('');
  }).join(' ');
  for (const h of hits) {
    if (!h.guard || added >= MAX_GUARD) continue;
    const key = h.quote.toLowerCase();
    if (seen.has(key) || covered(h)) continue;
    seen.add(key);
    const inside = out.find((r) => r.status === 'confirmed' && r.evidence.some((e) => (e.spans ?? []).some((s) => s.start <= h.start && s.end >= h.end)));
    // The confirmed point IS the vague word ("professional" confirmed as "Professional style"): that point
    // becomes Unclear itself, rather than the same words being shown as both Confirmed and Unclear.
    // What is left of the quote once every always-vague word in it is taken out ("modern and professional" → "and").
    const rest = inside && leftover(inside).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (inside && (!rest || /^(?:and|very|really|look|looking|style|feel|design|a|an|the|it|should be|make it|kuch|sa)(?: (?:and|very|really|look|looking|style|feel|design|a|an|the|it|be|make))*$/.test(rest))) {
      Object.assign(inside, {
        status: 'unclear',
        clarificationNeeded: h.question,
        field: h.field,
        whyItMatters: 'A vague word left unasked becomes a guess, and a guess is the most common reason for rework.',
        impact: { ...computeImpact({ functional: 1, dependency: 0, rework: 2, deliveryRisk: 1 }), rationale: 'Vague wording.' },
        flags: [...(inside.flags ?? []), 'Held by BriefReady’s vague-word check: the client’s words here are vague in nearly every request.'],
      });
      seen.add(key);
      added++;
      continue;
    }
    const where = inside ? ` in “${inside.evidence[0].quote}”` : '';
    out.push({
      id: nextId(out),
      category: h.field === 'deadline' ? 'timeline' : h.field === 'budget' ? 'budget' : h.field === 'design_direction' ? 'design' : 'feature',
      status: 'unclear',
      claimedStatus: 'unclear',
      title: `“${h.quote}” needs a clear meaning`,
      detail: `The request says “${h.quote}”${where}, which different people read differently.`,
      evidence: [{ found: true, quote: h.quote, spans: [{ start: h.start, end: h.end }], matchedText: h.quote }],
      rejectedEvidence: [],
      clarificationNeeded: h.question,
      field: h.field,
      whyItMatters: 'A vague word left unasked becomes a guess, and a guess is the most common reason for rework.',
      impact: { ...computeImpact({ functional: 1, dependency: 0, rework: 2, deliveryRisk: h.field === 'deadline' || h.field === 'budget' ? 2 : 1 }), rationale: 'Vague wording.' },
      flags: ['Added by BriefReady’s vague-word check: this word is vague in nearly every request.'],
    });
    added++;
  }
  return out;
}

/**
 * Budget guard: two Confirmed budget figures that differ, where one is a limit or a stretch ("₹3 lakh fixed",
 * "can stretch to 5 lakh"), are shown as a conflict for the client to settle. Both items are held as Unclear
 * (the existing contradiction guard). Returns the contradictions list (new array when one was added).
 */
// "Total" is left out: a line item next to a total ("₹40,000 for design", "₹60,000 total") is not a conflict.
const BUDGET_LIMIT = /fixed|max(?:imum)?|\blimit\b|stretch|up ?to|extend|increase|if needed|negotiable|flexible|at most|not more than/i;
// Only money counts as a budget figure: a number after a currency sign or word, or before an amount word.
// Dates and counts in the same sentence ("due 15 March", "5 pages") are not figures.
const MONEY = /(?:(?:₹|rs\.?|inr|\$|usd|€|£|aed)\s*(\d[\d,.]*)|(\d[\d,.]*)\s*(?:k\b|lakhs?|lacs?|crores?|thousand|rupees?|dollars?|\/-|rs\b|inr\b|usd\b))/gi;
const clean = (n) => n.replace(/[,]/g, '').replace(/\.$/, '');
// Once a budget quote names its currency ("Rs 40000 fixed, can stretch to 60000"), a later bare amount of
// three or more digits is a budget figure too. Years ("by 2026") are not.
const amounts = (q) => {
  const money = [...q.matchAll(MONEY)].map((m) => clean(m[1] ?? m[2]));
  if (!money.length) return money;
  const bare = [...q.matchAll(/(?<![\p{L}\p{N}.,])(\d[\d,]{2,}(?:\.\d+)?)(?![\p{L}\p{N}])/gu)].map((m) => clean(m[1])).filter((n) => !/^(?:19|20)\d\d$/.test(n));
  return [...new Set([...money, ...bare])];
};
export function addBudgetConflict(requirements, contradictions, guard) {
  // One Confirmed item quoting both figures ("₹3 lakh fixed. We can stretch to 5 lakh"): held as Unclear.
  for (const r of requirements) {
    if (r.status !== 'confirmed' || r.category !== 'budget') continue;
    const q = r.evidence.map((e) => e.quote).join(' ');
    const figures = [...new Set(amounts(q))];
    if (figures.length < 2 || !BUDGET_LIMIT.test(q)) continue;
    r.status = 'unclear';
    r.clarificationNeeded = `The request gives more than one budget figure (${figures.join(' and ')}). Which one should the work be planned for?`;
    r.field = 'budget';
    r.whyItMatters = 'Scope, timeline and payment all depend on which budget applies.';
    r.impact = { ...computeImpact({ functional: 1, dependency: 1, rework: 1, deliveryRisk: 3 }), rationale: 'Two budget figures.' };
    r.flags = [...(r.flags ?? []), 'Held by BriefReady’s budget check: the request gives two budget figures.'];
  }
  const budgets = requirements.filter((r) => r.status === 'confirmed' && r.category === 'budget' && r.evidence.some((e) => /\d/.test(e.quote)));
  if (budgets.length < 2) return contradictions;
  for (let i = 0; i < budgets.length; i++) {
    for (let j = i + 1; j < budgets.length; j++) {
      const a = budgets[i].evidence.find((e) => /\d/.test(e.quote));
      const b = budgets[j].evidence.find((e) => /\d/.test(e.quote));
      const na = amounts(a.quote).join('|');
      const nb = amounts(b.quote).join('|');
      if (na === nb || !(BUDGET_LIMIT.test(a.quote) || BUDGET_LIMIT.test(b.quote))) continue;
      // A total next to a share of it ("₹60,000 total, fixed" and "₹40,000 for design") is a breakdown, not a conflict.
      const breakdown = (x, y) => /\btotal\b/i.test(x) && /\bfor (?!up\b|max)/i.test(y);
      if (breakdown(a.quote, b.quote) || breakdown(b.quote, a.quote)) continue;
      const already = contradictions.some((c) => [c.statementA, c.statementB].some((s) => s.quote === a.quote || s.quote === b.quote));
      if (already) continue;
      const c = {
        id: `C${contradictions.length + 1}`,
        status: 'open',
        statementA: { quote: a.quote, spans: a.spans, verified: true },
        statementB: { quote: b.quote, spans: b.spans, verified: true },
        reason: `The request gives two budget figures (“${a.quote}” and “${b.quote}”).`,
        clarificationNeeded: `Which budget should the work be planned for: “${a.quote}” or “${b.quote}”?`,
        impact: computeImpact({ functional: 1, dependency: 1, rework: 1, deliveryRisk: 3 }),
        resolved: false,
        resolutionNote: '',
        flags: ['Added by BriefReady’s budget check.'],
      };
      const next = [...contradictions, c];
      guard(requirements, [c]);
      return next;
    }
  }
  return contradictions;
}

/** "Specify the aspect ratio." → "Could you specify the aspect ratio?" (questions are sent to the client as written). */
const IMPERATIVE = /^(specify|provide|share|confirm|list|send|tell us|tell me|clarify|describe|indicate|define|explain|state|mention|detail)\b/i;
export function asQuestions(questions) {
  return questions.map((q) => {
    const t = q.text.trim();
    if (/\?\s*$/.test(t) || !IMPERATIVE.test(t)) return q;
    return { ...q, text: `Could you ${t[0].toLowerCase()}${t.slice(1).replace(/[.!\s]+$/, '')}?` };
  });
}

const CURRENCY =/₹|\brs\.?(?=\s*\d)|\binr\b|rupees?|\$|\busd\b|dollars?|€|\beur(?:os?)?\b|£|\bgbp\b|pounds?|\blakhs?\b|\blacs?\b|\bcrores?\b|\bAED\b|dirhams?/i;

/** "200k budget": the amount is confirmed, but in which currency? Adds one question if the text never says. */
export function addCurrencyQuestion(questions, requirements, originalText) {
  if (CURRENCY.test(originalText)) return questions;
  const budget = requirements.find((r) => r.status === 'confirmed' && r.category === 'budget' && r.evidence.some((e) => /\d/.test(e.quote)));
  if (!budget) return questions;
  const quote = budget.evidence.find((e) => /\d/.test(e.quote)).quote;
  const out = [...questions, { text: `Which currency is the budget (“${quote}”) in?`, group: 'timeline_responsibilities', relatedIds: [budget.id], priority: 'medium', selected: true }];
  return out.map((q, i) => ({ ...q, id: `Q${i + 1}` }));
}
