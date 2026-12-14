// Vendor trades, Step 1: trade detection for the eight vendor trades (English, Hindi, Hinglish), generic words,
// ambiguous and non-trade requests, and that detection never changes the project type the user picked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRADES, TradeSchema } from '../src/analysis/tradeData.js';
import { detectTrades } from '../src/analysis/trades.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';

const EIGHT = ['printing', 'tailor', 'caterer', 'decorator', 'carpenter', 'garage', 'photographer', 'bakery'];
const DEV = /[ऀ-ॿ]/;
const ids = (text) => detectTrades(text, TRADES).trades.map((t) => t.id);

test('the eight vendor trade files have aliases (English and Devanagari), local units, must-ask checks and risky terms', () => {
  for (const id of EIGHT) {
    const t = TRADES.find((x) => x.id === id);
    assert.ok(t, id);
    assert.ok(TradeSchema.safeParse(t).success, id);
    assert.ok(t.aliases.some((a) => !DEV.test(a)), `${id}: Latin aliases`);
    assert.ok(t.aliases.filter((a) => DEV.test(a)).length >= 2, `${id}: at least two Devanagari aliases`);
    assert.ok(t.local_units?.length >= 3, `${id}: local units`);
    for (const u of t.local_units) assert.ok(u.aliases.length >= 1, `${id}.${u.id}`);
    assert.ok(t.must_ask.length >= 4, `${id}: must-ask`);
    assert.ok(t.risky_terms.length >= 1, `${id}: risky terms`);
    const strong = new Set(t.aliases.map((a) => a.toLowerCase()));
    for (const w of t.weak_aliases ?? []) assert.ok(!strong.has(w.toLowerCase()), `${id}: "${w}" is both strong and weak`);
  }
});

test('the required local units are in the trade files', () => {
  const units = (id) => TRADES.find((t) => t.id === id).local_units.flatMap((u) => u.aliases.map((a) => a.toLowerCase()));
  const need = {
    printing: ['feet', 'square feet', 'inch', 'gsm', 'copies'],
    tailor: ['inch', 'cm', 'gaz', 'meter', 'thaan'],
    caterer: ['plate', 'half plate', 'dozen', 'kg', 'litre', 'daily'],
    decorator: ['feet', 'square feet', 'pieces'],
    carpenter: ['feet', 'inch', 'mm', 'square feet', 'running feet'],
    garage: ['km', 'pieces', 'hours'],
    photographer: ['hours', 'days', 'photos', 'album pages'],
    bakery: ['kg', 'half kg', 'gram', 'pound', 'dozen', 'pieces'],
  };
  for (const [id, list] of Object.entries(need)) for (const u of list) assert.ok(units(id).includes(u), `${id}: ${u}`);
});

test('each trade is detected from English, Hindi (Devanagari) and Hinglish requests', () => {
  const cases = {
    printing: ['Need 500 visiting cards printed', 'दुकान के लिए फ्लेक्स छपाई चाहिए', 'bhaiya dukaan ke liye flex chhapai karni hai'],
    tailor: ['Need a kurta stitched by a tailor', 'ब्लाउज की सिलाई करवानी है', 'mujhe 2 blouse ki silai karwani hai'],
    caterer: ['Looking for a caterer for 80 guests', 'शादी के लिए केटरिंग चाहिए', 'shaadi mein 200 logon ka khana, halwai chahiye'],
    decorator: ['Need stage decoration for an engagement', 'मंडप की सजावट चाहिए', 'birthday ke liye ghar ki sajawat karni hai'],
    carpenter: ['Need a carpenter to make a wardrobe', 'नई अलमारी बनवानी है', 'ghar mein naya almirah banwana hai'],
    garage: ['Car service due, also check brake pads', 'गाड़ी का पंक्चर ठीक करना है', 'meri gaadi ki service karni hai, awaaz aa rahi hai'],
    photographer: ['Need a photographer for a pre-wedding shoot', 'शादी के लिए फोटोग्राफर चाहिए', 'shaadi ka photoshoot aur video chahiye'],
    bakery: ['Order a chocolate cake from the bakery', 'जन्मदिन के लिए केक चाहिए', 'beti ke birthday ke liye 1 kg cake chahiye eggless'],
  };
  for (const [id, list] of Object.entries(cases)) {
    for (const text of list) {
      const d = detectTrades(text, TRADES);
      assert.equal(d.trades[0]?.id, id, `"${text}" -> ${d.trades.map((x) => x.id).join(',') || 'nothing'}`);
      for (const tr of d.trades[0].triggers) assert.equal(text.slice(tr.spans[0].start, tr.spans[0].end), tr.quote, 'triggers quote the request');
    }
  }
});

test('a generic word alone does not activate a trade', () => {
  for (const text of [
    'Kal khana kha ke aaunga, phir baat karte hain.',
    'My bike is parked outside the office.',
    'The interior of the app should feel calm.',
    'Please share the album link from last year.',
    'Kapda dhone ke liye machine chahiye.',
  ]) assert.deepEqual(ids(text), [], text);
});

test('requests that are not vendor orders activate no trade', () => {
  for (const text of [
    'Build a modern website quickly.',
    'Need a 60-second Instagram reel for our brand launch, usage rights for 3 months.',
    'Logo and brand guidelines for a fintech startup, 3 concepts.',
    'Edit my YouTube video, 12 minutes, add subtitles and a thumbnail.',
    'We need a blueprint of the app before the sprint starts.',
  ]) assert.deepEqual(ids(text), [], text);
});

test('two different trades named once each are kept, flagged ambiguous, and not silently narrowed to one', () => {
  const d = detectTrades('flex chahiye aur cake bhi', TRADES);
  assert.deepEqual(d.trades.map((x) => x.id).sort(), ['bakery', 'printing']);
  assert.equal(d.ambiguous, true);
  const clear = detectTrades('Blouse silai karni hai, boat neck, fabric main dungi, trial Monday ko.', TRADES);
  assert.equal(clear.ambiguous, false);
  assert.equal(clear.trades[0].confidence, 'high');
});

test('trade detection does not change the project type the user picked, or the auto-detected one', async () => {
  const text = 'Mujhe 2 blouse ki silai karwani hai, fabric main dungi, Diwali se pehle chahiye.';
  const picked = await analyzeRequest(text, { provider: createRulesProvider(text, { domain: 'web_dev' }), mode: 'rules', domain: 'web_dev' });
  assert.equal(picked.lens.id, 'web_dev');
  assert.equal(picked.vendor.trades[0].id, 'tailor');
  const none = await analyzeRequest(text, { provider: createRulesProvider(text, {}), mode: 'rules' });
  assert.equal(none.lens, null, 'no project type stays no project type');
  assert.equal(none.vendor.trades[0].id, 'tailor');
});
