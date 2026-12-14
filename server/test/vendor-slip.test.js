// Vendor trades, Step 4: short one-decision questions in the request's language, and the order slip.
// The scripted provider below is a TEST DOUBLE (labelled): it returns fixed extraction JSON so the order slip can be
// checked with Confirmed points; the real quote verification, rule checks and invariant check still run on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRADES } from '../src/analysis/tradeData.js';
import { vendorQuestions, buildOrderSlip, orderConfirmationHinglish } from '../src/analysis/orderSlip.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';
import { checkInvariants } from '../src/validate/invariants.js';

const EIGHT = ['printing', 'tailor', 'caterer', 'decorator', 'carpenter', 'garage', 'photographer', 'bakery'];
const quick = (text, domain = 'auto') => analyzeRequest(text, { provider: createRulesProvider(text, { domain }), mode: 'rules', domain });

// TEST DOUBLE: a provider that answers with fixed JSON (extraction, then communication).
function scriptedProvider(responses) {
  let i = 0;
  return { name: 'test-double', model: 'scripted', async generateJson() { return { text: responses[i++], usage: {} }; } };
}
const req = (ref, category, status, title, evidence) => ({ ref, category, status, title, detail: title, evidence, clarificationNeeded: status === 'confirmed' ? '' : `About ${title}?`, field: 'none', whyItMatters: '', impact: { functional: 1, dependency: 0, rework: 1, deliveryRisk: 0, rationale: '' } });

test('every trade question asks one decision, in one short sentence, in English and Hinglish', () => {
  for (const id of EIGHT) {
    for (const d of TRADES.find((t) => t.id === id).must_ask) {
      for (const lang of ['en', 'hinglish']) {
        const q = d.question[lang];
        assert.equal((q.match(/\?/g) ?? []).length, 1, `${id}.${d.id} ${lang}: one question mark: ${q}`);
        assert.doesNotMatch(q, /,\s*(?:and|aur)\s/i, `${id}.${d.id} ${lang}: no second clause: ${q}`);
        assert.ok(q.length <= 60, `${id}.${d.id} ${lang}: short (${q.length}): ${q}`);
      }
    }
  }
});

test('questions follow the request language, skip what is already said, and put price and date first', async () => {
  const hi = await quick('Mujhe 2 kurti silai karwani hai, apna kapda dungi, trial chahiye.');
  const trade = hi.questions.filter((q) => q.source === 'trade_check');
  assert.ok(trade.length >= 3);
  assert.ok(trade.some((q) => q.text === 'Delivery kis date tak chahiye?'));
  assert.ok(!trade.some((q) => /kapda aap denge/i.test(q.text)), 'the fabric is already settled ("apna kapda dungi")');
  assert.ok(!trade.some((q) => /trial chahiye\?/i.test(q.text)), 'the trial is already mentioned');
  // Which must-ask each question asks (by its wording); the advance and unit questions count as price.
  const asks = TRADES.flatMap((t) => t.must_ask);
  const blocks = trade.map((q) => asks.find((d) => d.question.hinglish === q.text || d.question.en === q.text)?.blocks ?? 'price');
  const order = { price: 0, date: 1, risk: 2, other: 3 };
  assert.deepEqual(blocks, [...blocks].sort((a, b) => order[a] - order[b]), 'price, then date, then the rest');

  const en = await quick('Need a photographer for the engagement at Hotel Sayaji, 6 hours, 300 edited photos.');
  const enQ = en.questions.filter((q) => q.source === 'trade_check').map((q) => q.text);
  assert.ok(enQ.includes('What is the shoot date?'));
  assert.ok(enQ.every((t) => !/\b(?:kitne|chahiye|kya)\b/i.test(t)), 'English request, English questions');
  for (const q of en.questions) assert.ok(/^Q\d+$/.test(q.id) && q.relatedIds.length >= 1);
});

test('answer choices are kept apart from the question text', async () => {
  const r = await quick('Shop ke liye flex banner chahiye 10x4 ft, star flex, design aap bana do. Kal tak.');
  const q = r.questions.find((x) => /Pickup karenge ya delivery/.test(x.text));
  assert.deepEqual(q.options, ['Pickup', 'Delivery']);
  assert.doesNotMatch(q.text, /A\)|B\)/);
});

test('the AI’s question about a trade point is replaced; a question that also covers other points keeps them', () => {
  const requirements = [
    { id: 'R1', status: 'missing', category: 'timeline', title: 'Ready-by date', clarificationNeeded: 'Delivery kis date tak chahiye?', tradeCheck: { trade: 'tailor', id: 'date' }, evidence: [] },
    { id: 'R2', status: 'missing', category: 'other', title: 'Other', clarificationNeeded: 'x', evidence: [] },
  ];
  const ai = [{ id: 'Q1', text: 'When do you need the blouse and what else?', group: 'functional', relatedIds: ['R1', 'R2'], priority: 'medium', selected: true }, { id: 'Q2', text: 'When?', group: 'functional', relatedIds: ['R1'], priority: 'high', selected: true }];
  const out = vendorQuestions(ai, requirements, TRADES);
  assert.equal(out.filter((q) => q.relatedIds.includes('R1')).length, 1, 'one question for the trade point');
  assert.equal(out.find((q) => q.relatedIds.includes('R1')).text, 'Delivery kis date tak chahiye?');
  assert.deepEqual(out.find((q) => q.text.startsWith('When do you need')).relatedIds, ['R2']);
  assert.deepEqual(out.map((q) => q.id), ['Q1', 'Q2']);
});

test('order slip: confirmed details show the client’s exact words; everything else reads TO BE CONFIRMED', async () => {
  const text = 'Mujhe 2 blouse silai karwani hai, boat neck design, fabric main dungi, trial 10 Oct ko, delivery 15 Oct tak. Rate 1200 rupees per blouse, advance 500 de diya, baaki delivery pe.';
  const extraction = JSON.stringify({
    projectTitle: 'Blouse order',
    summary: 'Two blouses.',
    requirements: [
      req('r1', 'deliverable', 'confirmed', 'Two blouses', ['2 blouse silai']),
      req('r2', 'design', 'confirmed', 'Boat neck', ['boat neck design']),
      req('r3', 'client_responsibility', 'confirmed', 'Customer gives fabric', ['fabric main dungi']),
      req('r4', 'timeline', 'confirmed', 'Trial on 10 Oct', ['trial 10 Oct ko']),
      req('r5', 'timeline', 'confirmed', 'Delivery by 15 Oct', ['delivery 15 Oct tak']),
      req('r6', 'budget', 'confirmed', 'Rate', ['Rate 1200 rupees per blouse']),
      req('r7', 'budget', 'confirmed', 'Advance and balance', ['advance 500 de diya, baaki delivery pe']),
      req('r8', 'design', 'confirmed', 'Silk lining', ['silk lining included']),
    ],
    contradictions: [],
    dependencies: [],
    suspiciousInstructions: [],
  });
  const comm = JSON.stringify({ overview: 'Two blouses.', questions: [], assumptions: [] });
  const r = await analyzeRequest(text, { provider: scriptedProvider([extraction, comm]) });
  const slip = r.brief.orderSlip;
  assert.equal(slip.title, 'BRIEFREADY — ORDER SLIP');
  assert.deepEqual(slip.trades.map((t) => t.id), ['tailor']);
  const f = Object.fromEntries(slip.fields.map((x) => [x.key, x]));
  assert.equal(f['tailor.garment'].value, '2 blouse silai');
  assert.equal(f['tailor.design'].value, 'boat neck design');
  assert.equal(f['tailor.fabric'].value, 'fabric main dungi');
  assert.equal(f['tailor.trial_date'].value, 'trial 10 Oct ko');
  assert.equal(f['tailor.delivery_date'].value, 'delivery 15 Oct tak');
  assert.equal(f['tailor.measurements'].value, 'TO BE CONFIRMED', 'never given, so never filled');
  assert.equal(f.price.value, 'Rate 1200 rupees per blouse');
  assert.equal(f.advance.value, 'advance 500 de diya, baaki delivery pe');
  assert.equal(f.payment_terms.value, 'advance 500 de diya, baaki delivery pe');
  assert.ok(!JSON.stringify(slip).includes('silk lining'), 'a quote that is not in the request never reaches the slip');
  for (const x of slip.fields) {
    assert.equal(x.editable, true);
    assert.equal(typeof x.value, 'string');
    if (x.status === 'confirmed') for (const q of x.quotes) for (const s of q.spans) assert.equal(text.slice(s.start, s.end), q.quote);
    else assert.deepEqual([x.value, x.sourceIds, x.quotes], ['TO BE CONFIRMED', [], []]);
  }
  assert.match(slip.text, /^BRIEFREADY — ORDER SLIP\nTrade: Tailor and boutique\n/);
  assert.match(slip.text, /- Measurements: TO BE CONFIRMED/);
  assert.match(slip.text, /Missing information:\n- Measurements/);
  assert.deepEqual(checkInvariants(r), []);
  assert.ok(r.brief.sections.length > 0, 'the usual brief sections are still there');
});

test('order slip: a price left for later, or a range, keeps the field open even when a point is Confirmed', async () => {
  const text = 'Cake chahiye around 2 kg, chocolate, rate baad mein final karenge, pickup Sunday 5 pm.';
  const extraction = JSON.stringify({
    projectTitle: 'Cake', summary: 'Cake.',
    requirements: [req('r1', 'deliverable', 'confirmed', 'Cake about 2 kg', ['around 2 kg']), req('r2', 'design', 'confirmed', 'Chocolate', ['chocolate']), req('r3', 'budget', 'confirmed', 'Rate later', ['rate baad mein final karenge'])],
    contradictions: [], dependencies: [], suspiciousInstructions: [],
  });
  const r = await analyzeRequest(text, { provider: scriptedProvider([extraction, JSON.stringify({ overview: 'Cake.', questions: [], assumptions: [] })]) });
  const f = Object.fromEntries(r.brief.orderSlip.fields.map((x) => [x.key, x]));
  assert.equal(f['bakery.flavour'].value, 'chocolate');
  assert.equal(f['bakery.weight'].value, 'TO BE CONFIRMED', '"around 2 kg" is a range, held open by the unit check');
  assert.ok(f['bakery.weight'].openIds.length > 0);
  assert.equal(f.price.value, 'TO BE CONFIRMED', 'the price was left for later');
  assert.equal(f.advance.value, 'TO BE CONFIRMED');
  assert.deepEqual(checkInvariants(r), []);
});

test('order slip fields that only apply to some orders appear only for them', () => {
  const slip = (text) => buildOrderSlip({ text, requirements: [], tradeIds: ['caterer'], trades: TRADES }).fields.map((f) => f.key);
  assert.ok(!slip('Shaadi mein 200 log, veg.').includes('caterer.tiffin_plan'));
  assert.ok(slip('Tiffin chahiye roz.').includes('caterer.tiffin_plan'));
});

test('requests that are not vendor orders keep the existing brief and questions', async () => {
  const r = await quick('Build a modern website quickly for our studio, 5 pages.');
  assert.equal(r.brief.orderSlip, undefined);
  assert.ok(!r.questions.some((q) => q.source === 'trade_check'));
  const site = await quick('Hi! We are a small bakery and we need a new website: a menu page, an online order form and a gallery of our cakes.');
  assert.equal(site.brief.orderSlip, undefined);
});

test('a slip is never built from a Missing or Unclear point', () => {
  const requirements = [
    { id: 'R1', status: 'unclear', category: 'deliverable', title: 'x', evidence: [{ quote: 'blouse', spans: [{ start: 0, end: 6 }] }] },
    { id: 'R2', status: 'missing', category: 'timeline', title: 'Ready-by date', evidence: [], tradeCheck: { trade: 'tailor', id: 'date' } },
  ];
  const slip = buildOrderSlip({ text: 'blouse', requirements, tradeIds: ['tailor'], trades: TRADES });
  assert.ok(slip.fields.every((f) => f.status === 'to_be_confirmed' && f.value === 'TO BE CONFIRMED'));
  assert.deepEqual(slip.status.confirmed, []);
});

test('orderConfirmationHinglish: short WhatsApp Hinglish confirmation uses only Confirmed quotes and marks open points clearly', async () => {
  const text = 'Mujhe 2 blouse silai karwani hai, boat neck design, fabric main dungi, delivery 15 Oct tak.';
  const extraction = JSON.stringify({
    projectTitle: 'Blouse order',
    summary: 'Two blouses.',
    requirements: [
      req('r1', 'deliverable', 'confirmed', 'Two blouses', ['2 blouse silai']),
      req('r2', 'design', 'confirmed', 'Boat neck', ['boat neck design']),
      req('r3', 'client_responsibility', 'confirmed', 'Customer gives fabric', ['fabric main dungi']),
      req('r4', 'timeline', 'confirmed', 'Delivery by 15 Oct', ['delivery 15 Oct tak']),
    ],
    contradictions: [],
    dependencies: [],
    suspiciousInstructions: [],
  });
  const comm = JSON.stringify({ overview: 'Two blouses.', questions: [], assumptions: [] });
  const r = await analyzeRequest(text, { provider: scriptedProvider([extraction, comm]) });
  const msg = r.brief.orderSlip.hinglishConfirmation;
  assert.equal(typeof msg, 'string');
  assert.equal(msg, orderConfirmationHinglish(r.brief.orderSlip));
  assert.match(msg, /Namaste/i);
  assert.match(msg, /2 blouse silai/);
  assert.match(msg, /boat neck design/);
  assert.match(msg, /Confirm karna baaki/i);
  assert.match(msg, /Measurements/);
  assert.match(msg, /OK|Confirm/i);
  assert.ok(msg.length <= 1200, `short for WhatsApp (${msg.length} chars)`);

  // When nothing is confirmed (rules-only quick check), nothing may appear as confirmed.
  const q = await quick('Shaadi ke liye khana chahiye, around 200 log, rate baad mein batana.');
  const quickMsg = q.brief.orderSlip.hinglishConfirmation;
  assert.match(quickMsg, /Abhi koi detail confirm nahi hui hai/i);
  assert.match(quickMsg, /Confirm karna baaki/i);
});
