/**
 * Vendor orders (Offline Vendor Mode), the last two steps:
 *  - vendorQuestions: one short question per open trade point, one decision each, in the request's language,
 *    price and date first. Replaces the AI's wording for those points (the trade data says it shorter and the
 *    same way every time); the AI's other questions are kept.
 *  - buildOrderSlip: the final brief read as an order slip (BRIEFREADY — ORDER SLIP). A field shows the client's
 *    exact words only when a Confirmed point (verified quote) gives them and nothing about that field is still
 *    open; every other field reads TO BE CONFIRMED. Nothing is filled from a default or a guess.
 * Requests that are not vendor orders keep the existing questions and brief; this module is not called for them.
 */
import { TBC } from './brief.js';

const BLOCK_ORDER = { price: 0, date: 1, risk: 2, other: 3 };

/** The must-ask entry behind a trade point (unit and terms points act like price decisions). */
function decisionOf(r, trades) {
  const t = trades.find((x) => x.id === r.tradeCheck.trade);
  const d = t?.must_ask.find((x) => x.id === r.tradeCheck.id);
  if (d) return { blocks: d.blocks, weight: d.weight };
  return { blocks: 'price', weight: r.tradeCheck.id === 'advance_missing' ? 3 : 2 };
}

export function vendorQuestions(questions, requirements, trades, covered = []) {
  // Trade points, and points from the AI or the quick check that stand in for a trade decision (asked in the
  // trade's words: short, one decision, the request's language).
  const stand = new Map(covered.map((c) => [c.pointId, c]));
  const open = requirements
    .filter((r) => r.status !== 'confirmed' && (r.tradeCheck || stand.has(r.id)))
    .map((r) => (r.tradeCheck ? r : { ...r, tradeCheck: { trade: stand.get(r.id).trade, id: stand.get(r.id).id }, clarificationNeeded: stand.get(r.id).text, answerOptions: stand.get(r.id).options }));
  if (!open.length) return questions;
  const tradeIds = new Set(open.map((r) => r.id));
  // The AI's questions about trade points are replaced; a question that also covers other points keeps those.
  const kept = questions
    .map((q) => ({ ...q, relatedIds: q.relatedIds.filter((id) => !tradeIds.has(id)) }))
    .filter((q) => q.relatedIds.length > 0);
  const vendor = open
    .map((r) => ({ r, d: decisionOf(r, trades) }))
    .sort((a, b) => BLOCK_ORDER[a.d.blocks] - BLOCK_ORDER[b.d.blocks] || b.d.weight - a.d.weight)
    .map(({ r, d }) => ({
      text: r.clarificationNeeded,
      group: d.weight >= 3 ? 'critical' : d.blocks === 'date' || d.blocks === 'risk' ? 'timeline_responsibilities' : 'functional',
      relatedIds: [r.id],
      priority: d.weight >= 3 ? 'high' : d.weight === 2 ? 'medium' : 'low',
      selected: true,
      ...(r.answerOptions?.length ? { options: r.answerOptions } : {}),
      source: 'trade_check',
    }));
  // Contradictions first (both sides must be settled before anything else), then the trade questions, then the rest.
  const conflicts = kept.filter((q) => q.relatedIds.some((id) => id.startsWith('C')));
  const rest = kept.filter((q) => !conflicts.includes(q));
  return [...conflicts, ...vendor, ...rest].map(({ id, ...q }, i) => ({ id: `Q${i + 1}`, ...q }));
}

// Slip fields per trade: [key, label, must-ask ids]. "_item" is filled from the trade's own words (blouse, flex).
const SLIP = {
  printing: [['item', 'Item', ['_item']], ['size', 'Size', ['size']], ['quantity', 'Quantity', ['quantity']], ['material', 'Material', ['material']], ['design', 'Design / artwork by', ['design']], ['delivery_date', 'Delivery date', ['delivery']], ['handover', 'Pickup or delivery', ['handover']], ['installation', 'Installation', ['install']]],
  tailor: [['garment', 'Garment', ['_item']], ['design', 'Design', ['style']], ['measurements', 'Measurements', ['measurements']], ['fabric', 'Fabric', ['fabric']], ['trial_date', 'Trial date', ['trial']], ['delivery_date', 'Delivery date', ['date']]],
  caterer: [['menu', 'Menu', ['menu']], ['food_type', 'Veg / non-veg', ['food_type']], ['guests', 'Number of guests or meals', ['headcount']], ['portion', 'Portion size', ['portion']], ['location', 'Serving or delivery place', ['location']], ['date_time', 'Date and time', ['date_time']], ['service', 'Service', ['service']], ['tiffin_plan', 'Tiffin frequency', ['tiffin_plan']], ['tiffin_duration', 'Tiffin duration', ['tiffin_duration']]],
  decorator: [['event_date', 'Event date', ['event_date']], ['venue', 'Venue', ['venue']], ['space', 'Size of the space', ['space']], ['theme', 'Theme and colours', ['theme']], ['items', 'Items to set up', ['items']], ['ready_time', 'Setup ready by', ['ready_time']], ['takedown', 'Dismantling', ['takedown']]],
  carpenter: [['work', 'Work / furniture', ['work']], ['measurements', 'Measurements', ['dimensions']], ['material', 'Material and grade', ['material']], ['material_supply', 'Material supplied by', ['material_supply']], ['finish', 'Finish', ['finish']], ['hardware', 'Hardware', ['hardware']], ['installation', 'Delivery and installation', ['install']], ['finish_date', 'Finish date', ['timeline']]],
  garage: [['vehicle', 'Vehicle', ['vehicle']], ['problem', 'Problem or service', ['problem']], ['parts', 'Parts', ['parts']], ['budget', 'Budget limit', ['budget']], ['approval', 'Approval before extra work', ['estimate']], ['ready_date', 'Ready by', ['ready_date']], ['pickup', 'Pickup and drop', ['pickup']]],
  photographer: [['location', 'Venue', ['location']], ['shoot_date', 'Shoot date', ['shoot_date']], ['coverage', 'Coverage (hours or days)', ['coverage']], ['crew', 'Photographers', ['crew']], ['photos', 'Edited photos', ['deliverables']], ['video', 'Video', ['video']], ['album', 'Album', ['album']], ['delivery_date', 'Delivery date', ['delivery']], ['raw', 'Raw files', ['raw']]],
  bakery: [['item', 'Item', ['_item']], ['flavour', 'Flavour', ['flavour']], ['weight', 'Weight / quantity', ['weight']], ['egg', 'Eggless or with egg', ['egg']], ['design', 'Design and message', ['design']], ['allergens', 'Allergies and diet', ['allergens']], ['handover', 'Pickup or delivery', ['pickup']], ['date_time', 'Date and time', ['date_time']]],
};
const MONEY = /₹|\brs\.?\s*\d|\brupees?\b|\binr\b|\d\s*(?:k|lakh|lakhs|hazaar|thousand)\b|\d\s*\/-|\bper\s+(?:plate|piece|kg|sq\s*ft|head)\b/i;
const ADVANCE = /\badvance\b|\btoken\b|\bbooking amount\b|\bdeposit\b|\bbayana\b|\d+\s*%/i;
const PAY_TERMS = /\bparts?\b|\binstallments?\b|\bkisht\b|\bon delivery\b|\bafter delivery\b|\bbaaki\b|\bbalance\b|\bremaining\b|\bcod\b|\bcash\b|\bupi\b/i;
// Which kinds of Confirmed points may fill which fields: the item from what is made, money from budget points,
// order details from anything but budget (a price quote that names the item is not the item).
const ITEM_CATEGORIES = ['objective', 'feature', 'page', 'deliverable', 'design', 'other'];
const MONEY_CATEGORIES = ['budget', 'constraint', 'other', 'client_responsibility'];
const DETAIL_CATEGORIES = ['objective', 'feature', 'page', 'deliverable', 'design', 'content', 'technical', 'timeline', 'client_responsibility', 'developer_responsibility', 'dependency', 'constraint', 'other'];
const overlap = (a, b) => a.start < b.end && b.start < a.end;

/**
 * The order slip for a vendor order. Pure: built from the analysed requirements, terms flags and trades.
 * Each field: { key, label, value, status: 'confirmed' | 'to_be_confirmed', quotes, sourceIds, openIds, editable }.
 */
export function buildOrderSlip({ text = '', requirements, riskFlags = [], termsMissing = [], tradeIds, trades }) {
  const chosen = tradeIds.map((id) => trades.find((t) => t.id === id)).filter(Boolean);
  const confirmed = requirements.filter((r) => r.status === 'confirmed' && r.evidence.length);
  const open = requirements.filter((r) => r.status !== 'confirmed');
  const openSpans = open.flatMap((r) => r.evidence.flatMap((e) => (e.spans ?? []).map((s) => ({ ...s, id: r.id }))));
  const quotesOf = (r) => r.evidence.map((e) => ({ quote: e.quote, spans: e.spans ?? [] }));

  // A field is confirmed only from Confirmed points whose quote matches it, none of whose words are held open
  // by another point (a range, a vague word), and only when no open point asks about the same decision.
  const fill = (key, label, test, openIds, categories = null) => {
    const sources = confirmed.filter((r) => (!categories || categories.includes(r.category)) && r.evidence.some((e) => test(e.quote)));
    const held = sources.flatMap((r) => r.evidence.flatMap((e) => e.spans ?? [])).flatMap((s) => openSpans.filter((o) => overlap(o, s)).map((o) => o.id));
    const blockers = [...new Set([...openIds, ...held])];
    const ok = sources.length > 0 && blockers.length === 0;
    const quotes = ok ? sources.flatMap(quotesOf).filter((q) => test(q.quote)) : [];
    return {
      key,
      label,
      value: ok ? quotes.map((q) => q.quote).join('; ') : TBC,
      status: ok ? 'confirmed' : 'to_be_confirmed',
      quotes,
      sourceIds: ok ? sources.map((r) => r.id) : [],
      openIds: blockers,
      editable: true,
    };
  };

  const fields = [];
  for (const t of chosen) {
    for (const [key, label, ids] of SLIP[t.id] ?? []) {
      const decisions = ids.filter((id) => id !== '_item').map((id) => t.must_ask.find((d) => d.id === id)).filter(Boolean);
      if (ids.includes('_item')) {
        const names = [...t.aliases, ...(t.weak_aliases ?? [])].map((a) => a.toLowerCase());
        fields.push(fill(`${t.id}.${key}`, label, (q) => names.some((n) => q.toLowerCase().includes(n)), [], ITEM_CATEGORIES));
        continue;
      }
      // A field for a decision that only applies to some orders (a tiffin plan) is shown only for those orders.
      if (!decisions.length || decisions.every((d) => d.when && !new RegExp(d.when, 'iu').test(text))) continue;
      const openIds = open.filter((r) => r.tradeCheck?.trade === t.id && ids.includes(r.tradeCheck.id)).map((r) => r.id);
      fields.push(fill(`${t.id}.${key}`, label, (q) => decisions.some((d) => new RegExp(d.detect, 'iu').test(q)), openIds, DETAIL_CATEGORIES));
    }
  }
  // Money, for every trade. A price left for later ("rate baad mein") keeps the price open.
  const priceOpen = riskFlags.some((f) => f.id === 'price_later');
  const payOpen = riskFlags.some((f) => f.id === 'pay_after' || f.id === 'no_advance') || termsMissing.length > 0;
  const budgetOpen = open.filter((r) => r.category === 'budget' && r.field === 'budget').map((r) => r.id);
  const price = fill('price', 'Agreed price', (q) => MONEY.test(q) && !ADVANCE.test(q), budgetOpen, MONEY_CATEGORIES);
  fields.push(priceOpen ? { ...price, value: TBC, status: 'to_be_confirmed', quotes: [], sourceIds: [] } : price);
  const advance = fill('advance', 'Advance', (q) => ADVANCE.test(q), [], MONEY_CATEGORIES);
  fields.push(payOpen ? { ...advance, value: TBC, status: 'to_be_confirmed', quotes: [], sourceIds: [] } : advance);
  const terms = fill('payment_terms', 'Payment terms', (q) => PAY_TERMS.test(q), [], MONEY_CATEGORIES);
  fields.push(payOpen ? { ...terms, value: TBC, status: 'to_be_confirmed', quotes: [], sourceIds: [] } : terms);

  const tradePoints = open.filter((r) => r.tradeCheck);
  const slip = {
    title: 'BRIEFREADY — ORDER SLIP',
    trades: chosen.map((t) => ({ id: t.id, name: t.name })),
    fields,
    status: {
      confirmed: fields.filter((f) => f.status === 'confirmed').map((f) => ({ key: f.key, label: f.label, value: f.value })),
      open: [
        ...tradePoints.filter((r) => r.status === 'unclear').map((r) => ({ id: r.id, title: r.title, quote: r.evidence[0]?.quote ?? null })),
        ...riskFlags.filter((f) => f.scope === 'vendor').map((f) => ({ id: f.id, title: f.label, quote: f.quote })),
      ],
      missing: [
        ...tradePoints.filter((r) => r.status === 'missing').map((r) => ({ id: r.id, title: r.title })),
      ],
    },
    note: 'Only details the customer confirmed in their own words are filled in. Everything else reads TO BE CONFIRMED.',
  };
  slip.text = orderSlipText(slip);
  slip.hinglishConfirmation = orderConfirmationHinglish(slip);
  return slip;
}

/** Plain text of the slip, for copying into WhatsApp or a print-out. */
export function orderSlipText(slip) {
  const lines = [slip.title, `Trade: ${slip.trades.map((t) => t.name).join(' + ')}`, '', 'Order details:'];
  for (const f of slip.fields) lines.push(`- ${f.label}: ${f.status === 'confirmed' ? f.quotes.map((q) => `“${q.quote}”`).join('; ') : TBC}`);
  lines.push('', 'Status:', 'Confirmed details:');
  lines.push(...(slip.status.confirmed.length ? slip.status.confirmed.map((c) => `- ${c.label}`) : ['- None yet']));
  lines.push('Open details:');
  lines.push(...(slip.status.open.length ? slip.status.open.map((o) => `- ${o.title}${o.quote ? ` (“${o.quote}”)` : ''}`) : ['- None']));
  lines.push('Missing information:');
  lines.push(...(slip.status.missing.length ? slip.status.missing.map((m) => `- ${m.title}`) : ['- None']));
  return lines.join('\n');
}

/** Short Hinglish confirmation message the customer can approve directly on WhatsApp. Never confirms unverified items. */
export function orderConfirmationHinglish(slip) {
  const tradeNames = slip.trades.map((t) => t.name).join(' + ');
  const confirmed = slip.fields.filter((f) => f.status === 'confirmed' && f.quotes.length);
  const pending = slip.fields.filter((f) => f.status !== 'confirmed');
  const lines = [`Namaste! Aapke ${tradeNames} order ka short confirmation:`];
  lines.push('', 'Confirm hui details (aapke words ke hisaab se):');
  if (confirmed.length) {
    for (const f of confirmed) lines.push(`- ${f.label}: ${f.quotes.map((q) => `“${q.quote}”`).join('; ')}`);
  } else {
    lines.push('- Abhi koi detail confirm nahi hui hai.');
  }
  if (pending.length) {
    lines.push('', 'Confirm karna baaki (TO BE CONFIRMED):');
    lines.push(`- ${pending.slice(0, 6).map((f) => f.label).join(', ')}${pending.length > 6 ? ` (+${pending.length - 6} aur)` : ''}`);
  }
  lines.push('', 'Sab theek ho aur baaki points clear karke "OK / Confirm" reply kar dijiye. Bina aapke confirmation ke kuch final nahi hai.');
  return lines.join('\n');
}
