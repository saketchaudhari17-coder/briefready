/**
 * Terms guard: wording in a request that commonly turns into unpaid work or a dispute for a freelancer
 * (unlimited revisions, payment only after launch, "exposure" instead of a fee...).
 *
 * Deterministic and quote-backed: each flag carries the client's exact words with offsets, so it can be
 * located in the original text like any other evidence. A flag is advice for the user, never a client
 * requirement: it does not change any item, the brief or the readiness score. The suggested reply is the
 * user's own possible answer, labelled as such in the UI.
 */

/** [id, regex source, label, why it matters, a polite reply the user may adapt] */
const RULES = [
  ['unlimited_revisions', 'unlimited (?:revisions?|changes|edits|iterations|rounds)|as many (?:revisions|changes|edits) as (?:we|i) (?:want|need|like)|jitne (?:bhi )?changes|infinite (?:revisions|changes)',
    'Unlimited revisions', 'Open-ended revisions can double the work for the same fee.',
    'Happy to refine it with you. My quote includes 2 rounds of revisions; further rounds are charged separately. Does that work for you?'],
  ['pay_after', '(?:pay(?:ment)?|paid|fees?) (?:only |fully )?(?:after|once|when) (?:the )?(?:launch|delivery|it(?:\'s| is) live|go[- ]live|completion|the project is done|we are happy|we\'re happy)|payment (?:baad mein|later)|(?:pay|payment) on delivery',
    'Full payment only at the end', 'If all payment waits for launch, the risk of late or no payment sits with you.',
    'To get started I work with an advance: 50% to begin and 50% on delivery. Shall I send the invoice for the first half?'],
  ['exposure', '(?:pay(?:ing)? (?:you )?in|for the|great|get|gain|good) exposure|for your portfolio|in exchange for (?:a )?(?:shout ?out|credit|exposure)|free products? (?:only|instead)|no budget',
    'No fee, only exposure or product', 'Exposure or free product does not cover your time.',
    'Thanks for thinking of me. For a project like this my fee starts at [amount]. Happy to discuss what fits your budget.'],
  ['free_sample', '(?:free|unpaid) (?:sample|trial|test(?: task)?|demo|mock-?up)|do a (?:sample|test) (?:first|for free)|try (?:you|it) out for free',
    'Unpaid sample or test work', 'Spec work is rarely paid, and the sample is often used anyway.',
    'I can share past work that is similar. A paid starter task is also an option if you would like to try working together.'],
  ['forever_support', '(?:lifetime|free|unlimited|ongoing) (?:support|maintenance|updates|changes)|support forever|free changes (?:later|anytime|after launch)|small changes (?:later|anytime|whenever)',
    'Free support with no end date', 'Open-ended support turns a fixed project into unpaid ongoing work.',
    'Support for 30 days after launch is included. After that I offer a monthly maintenance plan; shall I add the details?'],
  ['all_rights', '(?:full|all|complete|exclusive) (?:rights|ownership|copyright)|in perpetuity|perpetual (?:usage|rights|license)|(?:use|usage) (?:it )?(?:anywhere|forever|for ever)',
    'All rights forever', 'Unlimited usage rights are usually priced well above a one-off fee.',
    'My fee covers [use] for [period]. Wider or permanent usage rights are available for an additional licence fee.'],
  ['rush', '(?:by|till|until) (?:tonight|tomorrow(?: morning)?|eod|end of (?:the )?day)|kal tak|aaj (?:hi|raat)|in (?:24|48) hours',
    'Rush deadline', 'A same-day or next-day deadline leaves no room for review and is usually charged as rush work.',
    'I can do this by [date]. If you need it sooner, I can prioritise it for a rush fee of [amount].'],
  ['copy_competitor', '(?:exact(?:ly)?|same as|copy|clone of|replica of|just like) (?:the |our )?(?:competitor|their (?:website|site|app|design|logo))',
    'Copying another brand', 'Copying someone else\'s site or design can infringe their rights.',
    'I can take inspiration from what you like about it and design something original for your brand.'],
  ['price_later', 'rate baad mein(?: batana| bata dena| batayenge)?|price (?:later|baad mein)|(?:rate|price|charges?) (?:we will|we\'ll|will) (?:decide|discuss|fix) later|baad mein (?:rate|price) (?:fix|decide|tay)',
    'Price left for later', 'Work started without an agreed price is the most common order dispute.',
    'Before I start, the price is [amount] for [what is included]. Please reply OK to confirm.'],
  ['free_delivery', 'free (?:home )?delivery|delivery (?:free|included free)|delivery charges? (?:nahi|nahin|no)',
    'Free delivery assumed', 'Delivery costs time and fuel; if it is free, say up to which distance.',
    'Delivery is free within [distance]. Beyond that it is [amount].'],
  ['no_contract', 'no (?:contract|agreement|advance|deposit)|without (?:a )?(?:contract|agreement|advance)',
    'No contract or advance', 'Without written terms there is nothing to point to if scope or payment is disputed.',
    'I will send a short agreement with the scope, timeline and payment terms so we are both covered.'],
];

const COMPILED = RULES.map(([id, src, label, why, reply]) => ({ id, re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${src})(?![\\p{L}\\p{N}])`, 'giu'), label, why, reply }));

/** Quote-backed risk flags for a request (empty when none). One flag per rule, first occurrence, no two on the same words. */
export function findRiskFlags(text) {
  const out = [];
  for (const r of COMPILED) {
    r.re.lastIndex = 0;
    const m = r.re.exec(text);
    // One flag per piece of text: rules can overlap ("unlimited changes" is both revisions and support).
    if (m && !out.some((o) => o.spans[0].start < m.index + m[0].length && m.index < o.spans[0].end)) {
      out.push({ id: r.id, label: r.label, quote: m[0], spans: [{ start: m.index, end: m.index + m[0].length }], why: r.why, suggestedReply: r.reply });
    }
  }
  return out;
}
