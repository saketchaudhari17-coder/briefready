// Vendor trades, Step 3: order terms in vendor orders (advance, rate later, free delivery, unlimited changes,
// festival rush), in English, Hinglish and Hindi. Exact quotes, polite questions, no invented terms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findMissingTerms, findRiskFlags } from '../src/analysis/riskFlags.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';

const vendor = (text) => findRiskFlags(text, { vendorOrder: true });
const flag = (text, id) => vendor(text).find((f) => f.id === id);
const quoted = (text, f) => text.slice(f.spans[0].start, f.spans[0].end) === f.quote;

test('each risky expression is found with its exact words, in English, Hinglish and Hindi', () => {
  const cases = [
    ['price_later', 'Rate baad mein final karenge, abhi kaam shuru karo.', 'Rate baad mein final karenge'],
    ['price_later', 'Price later, first make the sample.', 'Price later'],
    ['price_later', 'रेट बाद में बताएंगे', 'रेट बाद में बताएंगे'],
    ['pay_after', 'Payment delivery ke baad denge.', 'Payment delivery ke baad denge'],
    ['no_advance', 'Bina advance ke kaam karo.', 'Bina advance ke'],
    ['no_advance', 'Advance nahi denge, seedha delivery pe.', 'Advance nahi denge'],
    ['free_delivery', 'Free delivery chahiye ghar tak.', 'Free delivery'],
    ['free_delivery', 'Delivery free mein karna.', 'Delivery free mein'],
    ['free_delivery', 'फ्री डिलीवरी चाहिए', 'फ्री डिलीवरी'],
    ['unlimited_revisions', 'Unlimited changes allowed na?', 'Unlimited changes'],
    ['unlimited_revisions', 'Jitni baar bhi changes bolenge karna padega.', 'Jitni baar bhi changes'],
    ['unlimited_revisions', 'Jab tak pasand na aaye badalte rehna.', 'Jab tak pasand na aaye'],
    ['rush', 'Diwali se pehle chahiye pakka.', 'Diwali se pehle'],
    ['rush', 'Need it before Diwali.', 'before Diwali'],
    ['rush', 'Urgent hai, kal tak dena.', 'Urgent'],
    ['rush', 'दिवाली से पहले चाहिए', 'दिवाली से पहले'],
  ];
  for (const [id, text, quote] of cases) {
    const f = flag(text, id);
    assert.ok(f, `${id}: ${text}`);
    assert.equal(f.quote, quote, text);
    assert.ok(quoted(text, f), 'the quote is the request’s own words at its position');
    assert.equal(f.status, 'unclear');
    assert.ok(f.category && f.why && f.suggestedReply, 'category, explanation and reply');
  }
});

test('replies are polite questions in the request language, and set no amount or term for the user', () => {
  const en = flag('Need free delivery and unlimited changes, before Diwali.', 'free_delivery');
  assert.equal(en.suggestedReply, 'Could you please confirm whether delivery is included in the quoted amount or charged separately?');
  assert.equal(flag('Need free delivery and unlimited changes, before Diwali.', 'unlimited_revisions').suggestedReply, 'Could you please confirm how many revisions are included in the agreed price?');
  assert.equal(flag('Need it before Diwali please.', 'rush').suggestedReply, 'Could you please confirm the final delivery date and whether any urgent charges apply?');
  const hi = flag('Bhaiya rate baad mein final karenge, kaam shuru kar do.', 'price_later');
  assert.match(hi.suggestedReply, /rate final/i);
  for (const f of vendor('Rate baad mein final karenge, free delivery, jitni baar bhi changes, Diwali se pehle, payment baad mein.')) {
    assert.match(f.suggestedReply, /\?/, `${f.id}: a question`);
    assert.doesNotMatch(f.suggestedReply, /\d|%|₹|\[/, `${f.id}: no amount, percentage or placeholder term`);
  }
});

test('advance not mentioned: reported as an absence with no quote, and a question', () => {
  const text = 'Flex 10x4 ft chahiye, star flex, kal tak.';
  const [m] = findMissingTerms(text, { vendorOrder: true });
  assert.equal(m.id, 'advance_missing');
  assert.equal(m.status, 'missing');
  assert.equal(m.quote, null);
  assert.deepEqual(m.spans, []);
  assert.match(m.found, /No advance or payment term was found/);
  assert.match(m.suggestedReply, /advance/i);
  for (const t of ['Cake chahiye Saturday, 50% advance abhi dunga.', 'Booking amount 500 de diya hai.', 'Paid in two parts.', 'Bina advance ke kaam karo.', 'Payment delivery ke baad denge.']) {
    assert.deepEqual(findMissingTerms(t, { vendorOrder: true }), [], t);
  }
  assert.deepEqual(findMissingTerms(text), [], 'not reported outside vendor orders');
});

test('the general terms guard is unchanged for requests that are not vendor orders', () => {
  const text = 'Rate baad mein batana. Free home delivery chahiye. Unlimited changes.';
  const general = findRiskFlags(text);
  assert.deepEqual(general.map((f) => [f.id, f.quote]).sort(), [['free_delivery', 'Free home delivery'], ['price_later', 'Rate baad mein batana'], ['unlimited_revisions', 'Unlimited changes']]);
  assert.ok(general.every((f) => !('scope' in f)), 'general flags have the same shape as before');
  assert.deepEqual(findRiskFlags('We will pay after launch, for your portfolio.').map((f) => f.id).sort(), ['exposure', 'pay_after']);
  assert.deepEqual(findRiskFlags('Diwali se pehle chahiye.'), [], 'festival rush is a vendor-order rule only');
});

test('one flag per rule and per piece of text', () => {
  const flags = vendor('Unlimited changes, jitni baar bhi changes, kal tak, urgent.');
  const ids = flags.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
  for (let i = 0; i < flags.length; i++) for (let j = i + 1; j < flags.length; j++) {
    const a = flags[i].spans[0];
    const b = flags[j].spans[0];
    assert.ok(a.end <= b.start || b.end <= a.start, 'no two flags on the same words');
  }
});

test('through the pipeline: vendor orders get the terms and the advance question; other requests do not', async () => {
  const run = (text, domain = 'auto') => analyzeRequest(text, { provider: createRulesProvider(text, { domain }), mode: 'rules', domain });
  const text = 'Bhaiya 2 blouse silai karni hai, rate baad mein final karenge, Diwali se pehle chahiye.';
  const r = await run(text);
  assert.deepEqual(r.riskFlags.map((f) => f.id).sort(), ['price_later', 'rush']);
  assert.equal(r.riskFlags.find((f) => f.id === 'price_later').quote, 'rate baad mein final karenge');
  assert.equal(r.termsMissing[0].id, 'advance_missing');
  const adv = r.analysis.requirements.find((x) => x.tradeCheck?.id === 'advance_missing');
  assert.equal(adv.status, 'missing');
  assert.deepEqual(adv.evidence, []);
  const site = await run('Build a modern website quickly. Unlimited revisions please.');
  assert.deepEqual(site.termsMissing, []);
  assert.deepEqual(site.riskFlags.map((f) => f.id), ['unlimited_revisions']);
  assert.ok(!('scope' in site.riskFlags[0]));
});
