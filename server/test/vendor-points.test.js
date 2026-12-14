// Vendor trades, Step 2: trade must-ask decisions and unit problems become Missing or Unclear points.
// They only add open points: nothing is confirmed, no quote is invented, nothing is assumed or converted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRADES } from '../src/analysis/tradeData.js';
import { requestLanguage, unitIssues } from '../src/analysis/trades.js';
import { addVendorPoints, vendorPointsApply } from '../src/analysis/vendorPoints.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';
import { checkInvariants } from '../src/validate/invariants.js';

const T = (...ids) => ids.map((id) => TRADES.find((t) => t.id === id));
const points = (text, opts = { domain: 'auto' }) => addVendorPoints([], text, TRADES, opts).requirements;
// Must-ask and unit points only; the order-terms point (advance) is tested in vendor-terms.test.js.
const ids = (list, status) => list.filter((r) => r.status === status && r.tradeCheck.id !== 'advance_missing').map((r) => r.tradeCheck.id).sort();

// One request per trade: what it states, and the must-ask decisions it leaves out (checked by hand).
const CASES = [
  ['printing', 'Shop ke liye flex banner chahiye 10x4 ft, star flex, design aap bana do. Kal tak.', ['handover', 'install', 'quantity']],
  ['tailor', 'Mujhe 2 kurti silai karwani hai, apna kapda dungi, trial chahiye.', ['date', 'measurements', 'style']],
  ['caterer', 'Shaadi mein 200 logon ka khana chahiye, veg, menu mein paneer aur dal, lawn mein serve karna hai.', ['date_time', 'portion', 'service']],
  ['decorator', 'Birthday decoration at home, pink theme, balloon backdrop, 15 March ko, shaam 6 baje tak ready.', ['space', 'takedown']],
  ['carpenter', 'Carpenter chahiye, 2 wardrobe banane hain 7x4 ft, ply 18 mm, laminate finish, soft close hinges.', ['install', 'material_supply', 'timeline']],
  ['garage', 'Swift ki service karni hai, brake mein awaaz, genuine parts lagana.', ['budget', 'estimate', 'pickup', 'ready_date']],
  ['photographer', 'Need a photographer for engagement on 20 Dec at Hotel Sayaji, 6 hours, 300 edited photos and a highlight video.', ['album', 'crew', 'delivery', 'raw']],
  ['bakery', 'Need a 1 kg chocolate cake, eggless, Happy Birthday Riya written, pickup Saturday 5 pm.', []],
];

test('must-ask coverage for all eight trades: mentioned details are not asked, absent ones become Missing', () => {
  for (const [trade, text, missing] of CASES) {
    const list = points(text);
    assert.deepEqual(ids(list, 'missing'), missing, `${trade}: ${text}`);
    for (const r of list) {
      assert.equal(r.tradeCheck.trade, trade);
      if (r.status === 'missing') {
        assert.deepEqual(r.evidence, [], 'a Missing point carries no quote');
        assert.ok(r.clarificationNeeded.length > 5);
      }
    }
  }
});

test('a fully specified order adds nothing', () => {
  assert.deepEqual(points('Need a 1 kg chocolate cake, eggless, Happy Birthday Riya written, pickup Saturday 5 pm, 50% advance paid.'), []);
});

test('a mentioned detail left open becomes Unclear with the exact clause quoted', () => {
  const text = 'Bhaiya 2 blouse silai karni hai, kapda gaz mein chahiye, design baad mein bhejungi. Diwali se pehle.';
  const list = points(text);
  const style = list.find((r) => r.tradeCheck.id === 'style');
  assert.equal(style.status, 'unclear');
  assert.equal(style.evidence[0].quote, 'design baad mein bhejungi');
  const fabric = list.find((r) => r.tradeCheck.id === 'fabric');
  assert.equal(fabric.status, 'unclear', 'fabric is mentioned, but not who supplies it');
  for (const r of list) for (const e of r.evidence) assert.equal(text.slice(e.spans[0].start, e.spans[0].end), e.quote, 'quotes are the client’s words at their position');
});

test('a tiffin plan is asked only for tiffin orders', () => {
  assert.ok(ids(points('Tiffin chahiye office ke liye, veg, lunch.'), 'missing').includes('tiffin_plan'));
  assert.ok(!points('Shaadi mein 200 logon ka khana chahiye, veg.').some((r) => r.tradeCheck.id === 'tiffin_plan'));
  assert.ok(!ids(points('Tiffin chahiye roz, Monday to Saturday, 3 mahine, veg lunch.'), 'missing').includes('tiffin_plan'));
});

test('units: unit without a number, number without a unit, ranges; complete quantities are not flagged', () => {
  const issues = (text, ...trades) => unitIssues(text, T(...trades)).map((i) => [i.kind, i.quote]);
  assert.deepEqual(issues('Kapda gaz mein chahiye', 'tailor'), [['no_number', 'gaz mein']]);
  assert.deepEqual(issues('Flex 20', 'printing'), [['no_unit', 'Flex 20']]);
  assert.deepEqual(issues('2 dozen cupcakes aur 1 kg cake', 'bakery'), []);
  assert.deepEqual(issues('Fabric 5 thaan hai', 'tailor'), []);
  assert.deepEqual(issues('do darjan pastries, aadha kilo cake', 'bakery'), []);
  assert.deepEqual(issues('10x4 ft flex, 10 x 4 feet banner', 'printing'), []);
  assert.deepEqual(issues('around 5-6 gaz kapda, size 4x6', 'tailor'), [['range', 'around 5-6 gaz'], ['no_unit', '4x6']]);
  assert.deepEqual(issues('lagbhag 2 kg cake, 3 se 4 kg bhi chalega', 'bakery'), [['range', 'lagbhag 2 kg'], ['range', '3 se 4 kg']]);
  assert.deepEqual(issues('wardrobe 7 feet, rate 90 per sq ft, kitne running feet?', 'carpenter'), [['no_number', 'running feet']]);
  assert.deepEqual(issues('Diwali 2026 se pehle chahiye', 'printing'), [], 'a year is not a quantity');
  assert.deepEqual(issues('perfect fit chahiye', 'tailor'), []);
});

test('unit problems become Unclear points with the exact words and a question; nothing is converted', () => {
  const text = 'Flex 20 chahiye shop ke liye, matte, design ready hai. Kal tak.';
  const u = points(text).find((r) => r.tradeCheck.id === 'unit_no_unit');
  assert.equal(u.status, 'unclear');
  assert.equal(u.evidence[0].quote, 'Flex 20');
  assert.match(u.clarificationNeeded, /Flex 20/);
  assert.doesNotMatch(JSON.stringify(points('Kapda gaz mein chahiye, 2 blouse silai')), /0\.91|metre|36 inch/, 'no conversion in the points');
});

test('no duplicates: a decision already covered by another point is not added again', () => {
  const text = 'Mujhe 2 kurti silai karwani hai, apna kapda dungi, trial chahiye.';
  const existing = [{ id: 'R1', category: 'timeline', status: 'missing', title: 'Delivery date', evidence: [], field: 'deadline', clarificationNeeded: 'By when?' }];
  const out = addVendorPoints(existing, text, TRADES, { domain: 'auto' }).requirements;
  assert.ok(!out.some((r) => r.tradeCheck?.id === 'date'), 'the ready-by date is already asked');
  assert.equal(out[0], existing[0], 'existing points are not changed');
  const all = points('Shaadi ke liye catering chahiye 200 log, aur mandap decoration bhi, genda phool.');
  const titles = all.map((r) => r.title);
  assert.equal(new Set(titles).size, titles.length);
  assert.equal(all.filter((r) => /date/i.test(r.title)).length, 1, 'one date question for a mixed caterer and decorator order');
});

test('trade points are not added for software requests, ambiguous trades, or a digital project type the user picked', () => {
  const bakerySite = 'Hi! We are a small bakery and we need a new website: a menu page, an online order form and a gallery of our cakes.';
  assert.equal(vendorPointsApply(bakerySite, TRADES, { domain: 'auto' }).reason, 'software_request');
  assert.deepEqual(points(bakerySite), []);
  assert.equal(vendorPointsApply('flex chahiye aur cake bhi', TRADES).reason, 'ambiguous');
  assert.deepEqual(points('Need a chocolate cake 1 kg for Saturday', { domain: 'web_dev' }), []);
  assert.deepEqual(points('Build a modern website quickly.'), []);
});

test('questions follow the language of the request', () => {
  assert.equal(requestLanguage('Need a cake by Friday'), 'en');
  assert.equal(requestLanguage('cake chahiye kal tak'), 'hinglish');
  assert.equal(requestLanguage('केक चाहिए'), 'hinglish');
  const en = points('Need a photographer for engagement on 20 Dec at Hotel Sayaji, 6 hours, 300 edited photos.');
  assert.ok(en.every((r) => /^[\x20-\x7E“”’–]+$/.test(r.clarificationNeeded) && !/\b(?:kitne|chahiye)\b/.test(r.clarificationNeeded)));
  const hi = points('Mujhe 2 kurti silai karwani hai, apna kapda dungi.');
  assert.ok(hi.some((r) => /kis date tak chahiye/i.test(r.clarificationNeeded)));
});

test('through the pipeline: trade points never confirm anything, invariants hold, and non-vendor results are unchanged', async () => {
  const run = (text, domain) => analyzeRequest(text, { provider: createRulesProvider(text, { domain }), mode: 'rules', domain });
  const text = 'Bhaiya 2 blouse silai karni hai, kapda gaz mein chahiye, design baad mein bhejungi. Diwali se pehle.';
  const r = await run(text, 'auto');
  const trade = r.analysis.requirements.filter((x) => x.tradeCheck);
  assert.ok(trade.length >= 4);
  assert.ok(trade.every((x) => x.status !== 'confirmed'));
  assert.equal(r.analysis.requirements.filter((x) => x.status === 'confirmed').length, 0);
  assert.deepEqual(checkInvariants(r), [], 'the final invariant check passes');
  const site = 'Build a modern website quickly for our studio, 5 pages.';
  const a = await run(site, 'auto');
  assert.ok(!a.analysis.requirements.some((x) => x.tradeCheck), 'no trade points on a software request');
});
