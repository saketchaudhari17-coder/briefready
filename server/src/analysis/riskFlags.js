/**
 * Terms guard: wording in a request that commonly turns into unpaid work or a dispute for a freelancer
 * (unlimited revisions, payment only after launch, "exposure" instead of a fee...).
 *
 * Deterministic and quote-backed: each flag carries the client's exact words with offsets, so it can be
 * located in the original text like any other evidence. A flag is advice for the user, never a client
 * requirement: it does not change any item, the brief or the readiness score. The suggested reply is the
 * user's own possible answer, labelled as such in the UI.
 */
import { requestLanguage } from './trades.js';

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

/**
 * Vendor order terms (Offline Vendor Mode). Run only for vendor orders (a tailor, a caterer, a cake...), before
 * the general rules, so the same wording gets a reply written for a customer. English, Hinglish and Hindi.
 * Each reply is a polite question to the customer; none sets a price, an advance or any other term for the user.
 * [id, category, regex source, label, why, reply in English, reply in Hinglish]
 */
const PRICE_WORD = '(?:rate|price|daam|dam|charges?|kimat|keemat|bill)';
const LATER = '(?:baad\\s+(?:mein|me|main|mai)|later)';
const SETTLE = '(?:\\s+(?:final|fix|decide|tay|tey|settle|confirm))?(?:\\s+(?:karenge|kar lenge|kar denge|karte hain|karege|kar dena|karna|ho jayega|batayenge|bata denge|bata dena|batana|dekh lenge|dekhenge|dekhte hain))?';
const FESTIVALS = '(?:diwali|deepawali|deepavali|holi|eid|rakhi|raksha\\s?bandhan|navratri|dussehra|durga\\s+puja|karwa\\s?chauth|ganesh\\s+chaturthi|onam|pongal|christmas|new\\s+year|lohri|chhath|teej|festival|tyohar|tyohaar|shaadi|wedding)';
const VENDOR_RULES = [
  ['price_later', 'Price',
    `${PRICE_WORD}\\s+${LATER}${SETTLE}|${LATER}\\s+${PRICE_WORD}${SETTLE}|(?:रेट|दाम|कीमत)\\s+बाद\\s+में(?:\\s+(?:फाइनल|तय|बताएंगे|बता\\s+देंगे)(?:\\s+(?:करेंगे|कर\\s+लेंगे))?)?`,
    'Price left for later', 'Work started without an agreed price is the most common order dispute.',
    'Could you please confirm the final rate before I start, so we both agree on the price?',
    'Kaam shuru karne se pehle rate final kar lein? Taaki price dono taraf clear rahe.'],
  ['pay_after', 'Payment',
    `(?:payment|paisa|paise|pay|pement)\\s+(?:${LATER}|delivery\\s+ke\\s+baad|delivery\\s+(?:pe|par)|kaam\\s+ke\\s+baad|order\\s+ke\\s+baad|after\\s+delivery|on\\s+delivery)(?:\\s+(?:denge|de denge|karenge|kar denge|dekh lenge|milega|hoga))?|(?:पैसे?|पेमेंट)\\s+बाद\\s+में(?:\\s+(?:देंगे|दे\\s+देंगे))?`,
    'Payment only after delivery', 'If all payment waits for delivery, the risk of late or no payment sits with you.',
    'Could you please confirm the advance amount and when the remaining payment will be made?',
    'Advance kitna denge, aur baaki payment kab karenge? Confirm kar dijiye.'],
  ['no_advance', 'Advance',
    '(?:no|without)\\s+advance|bina\\s+advance(?:\\s+ke)?|advance\\s+(?:nahi|nahin|nhi)(?:\\s+(?:denge|milega|dunga|dungi|hoga))?|एडवांस\\s+नहीं(?:\\s+(?:देंगे|मिलेगा))?',
    'No advance', 'Material and time go into an order before it is delivered; an order with no advance carries that cost alone.',
    'Could you please confirm the advance amount and when the remaining payment will be made?',
    'Advance kitna denge, aur baaki payment kab karenge? Confirm kar dijiye.'],
  ['free_delivery', 'Delivery charges',
    'free\\s+(?:home\\s+)?delivery|delivery\\s+(?:free\\s+(?:mein|me)|free|muft)|free\\s+(?:mein|me)\\s+deliver\\w*|delivery\\s+(?:ka|ke)\\s+(?:charges?|paise|paisa)\\s+(?:nahi|nahin|nhi)|(?:फ्री|मुफ्त)\\s+(?:होम\\s+)?डिलीवरी|डिलीवरी\\s+(?:फ्री|मुफ्त)',
    'Free delivery assumed', 'Delivery costs time and fuel. Agree whether it is part of the price.',
    'Could you please confirm whether delivery is included in the quoted amount or charged separately?',
    'Delivery quoted amount mein included hai ya alag se charge hoga? Confirm kar dijiye.'],
  ['unlimited_revisions', 'Changes',
    'unlimited\\s+(?:revisions?|changes|edits|alterations?|corrections?|fittings?)|jitn[ie]\\s+(?:baar\\s+)?(?:bhi\\s+)?(?:changes?|badlav|alterations?)|kitn[ie]\\s+bhi\\s+(?:changes?|baar)|baar\\s+baar\\s+(?:change|badal)\\w*|jab\\s+tak\\s+pasand\\s+na\\s+aaye|as\\s+many\\s+(?:changes|revisions|alterations)\\s+as\\s+(?:we|i)\\s+(?:want|need|like)|अनलिमिटेड\\s+(?:चेंज|बदलाव)|जितनी\\s+बार\\s+भी',
    'Unlimited changes', 'Open-ended changes can double the work for the same price.',
    'Could you please confirm how many revisions are included in the agreed price?',
    'Is price mein kitni baar changes included hain? Confirm kar dijiye.'],
  ['rush', 'Rush deadline',
    `${FESTIVALS}\\s+(?:se|ke)\\s+(?:pehle|pahle|tak)|before\\s+(?:the\\s+)?${FESTIVALS}|urgent(?:ly)?|jaldi\\s+se\\s+jaldi|turant|emergency|kal\\s+(?:(?:subah|shaam|sham|raat|dopahar)\\s+)?tak|aaj\\s+(?:hi|raat)|parso\\s+tak|(?:by|till)\\s+(?:tonight|tomorrow)|in\\s+(?:24|48)\\s+hours|(?:दिवाली|होली|ईद|राखी|त्योहार|शादी)\\s+(?:से|के)\\s+पहले|अर्जेंट|तुरंत|कल\\s+तक`,
    'Rush order', 'A rush or pre-festival deadline leaves little time and is often charged extra.',
    'Could you please confirm the final delivery date and whether any urgent charges apply?',
    'Final delivery date kya rahegi, aur urgent charges lagenge kya? Confirm kar dijiye.'],
];
const VENDOR_COMPILED = VENDOR_RULES.map(([id, category, src, label, why, en, hinglish]) => ({
  id, category, label, why, replies: { en, hinglish },
  re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${src})(?![\\p{L}\\p{N}])`, 'iu'),
}));

// Any wording about an advance or how payment is split. When none is present in a vendor order, the advance is
// reported as missing (an absence, so there is no quote).
const PAYMENT_TERM = /(?<![\p{L}])(?:advance|adv\.?\s*\d|token(?:\s+amount)?|booking\s+amount|deposit|bayana|peshgi|half\s+payment|upfront|\d+\s*%\s*(?:pehle|advance|upfront|now|abhi)|paid\s+in\s+(?:two|2)\s+parts|in\s+(?:two|2)\s+parts|installments?|kisht|cash\s+on\s+delivery|cod|pehle\s+(?:paisa|payment)|(?:payment|paisa|paise)\s+(?:terms|schedule|pehle|baad|after|before|on\s+delivery)|एडवांस|पेशगी|बयाना)(?![\p{L}])/iu;

/**
 * Quote-backed risk flags for a request (empty when none). One flag per rule, first occurrence, no two on the same words.
 * vendorOrder: also run the vendor order rules first (Hinglish and Hindi wording, replies written for a customer);
 * a general rule with the same id is then skipped. Without it the result is exactly the general rules.
 */
export function findRiskFlags(text, { vendorOrder = false } = {}) {
  const out = [];
  const free = (s, e) => !out.some((o) => o.spans[0].start < e && s < o.spans[0].end);
  if (vendorOrder) {
    const lang = requestLanguage(text);
    for (const r of VENDOR_COMPILED) {
      const m = r.re.exec(text);
      if (m && free(m.index, m.index + m[0].length) && !out.some((o) => o.id === r.id)) {
        out.push({ id: r.id, category: r.category, status: 'unclear', label: r.label, quote: m[0], spans: [{ start: m.index, end: m.index + m[0].length }], why: r.why, suggestedReply: r.replies[lang], replies: r.replies, scope: 'vendor' });
      }
    }
  }
  for (const r of COMPILED) {
    if (out.some((o) => o.id === r.id)) continue;
    r.re.lastIndex = 0;
    const m = r.re.exec(text);
    // One flag per piece of text: rules can overlap ("unlimited changes" is both revisions and support).
    if (m && free(m.index, m.index + m[0].length)) {
      out.push({ id: r.id, label: r.label, quote: m[0], spans: [{ start: m.index, end: m.index + m[0].length }], why: r.why, suggestedReply: r.reply });
    }
  }
  return out;
}

/**
 * Order terms a vendor order leaves out entirely (today: the advance and payment terms). An absence has no quote:
 * the item says what was not found and asks. Empty for other requests.
 */
export function findMissingTerms(text, { vendorOrder = false } = {}) {
  // Payment wording a vendor rule already flags ("payment delivery ke baad", "bina advance") is not an absence.
  const flagged = VENDOR_COMPILED.some((r) => (r.id === 'pay_after' || r.id === 'no_advance') && r.re.test(text));
  if (!vendorOrder || flagged || PAYMENT_TERM.test(text)) return [];
  const replies = {
    en: 'Could you please confirm the advance amount and when the remaining payment will be made?',
    hinglish: 'Advance kitna denge, aur baaki payment kab karenge? Confirm kar dijiye.',
  };
  return [{
    id: 'advance_missing',
    category: 'Advance',
    status: 'missing',
    label: 'Advance not mentioned',
    quote: null,
    spans: [],
    found: 'No advance or payment term was found in the request.',
    why: 'Material and time go into an order before delivery. Agreeing the advance and when the rest is paid avoids a dispute later.',
    suggestedReply: replies[requestLanguage(text)],
    replies,
    scope: 'vendor',
  }];
}
