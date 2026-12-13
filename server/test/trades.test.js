// Vendor trades (Round 3 addition): data files, detection, questions, units, terms, season, and the browser copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { z } from 'zod';
import { FESTIVAL_DATES, TRADES, TradeSchema } from '../src/analysis/tradeData.js';
import { analyseVendor, detectTrades, localUnits, seasonWarnings, tradeDecisions } from '../src/analysis/trades.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';

const root = new URL('../../', import.meta.url);

test('at least 12 trade files, each valid against the schema, ids unique', () => {
  assert.ok(TRADES.length >= 12);
  assert.equal(new Set(TRADES.map((t) => t.id)).size, TRADES.length);
  for (const t of TRADES) assert.ok(TradeSchema.safeParse(t).success, t.id);
});

test('every trade detects itself from its own example requests', () => {
  for (const t of TRADES) {
    for (const ex of t.example_vague_requests) {
      const d = detectTrades(ex, TRADES);
      assert.ok(d.trades.some((x) => x.id === t.id), `${t.id}: "${ex}" -> ${d.trades.map((x) => x.id).join(',') || 'nothing'}`);
    }
  }
});

test('detection is explainable, works in Devanagari and Hinglish, and keeps mixed requests', () => {
  const hi = detectTrades('मुझे ब्लाउज की सिलाई करवानी है', TRADES);
  assert.equal(hi.trades[0].id, 'tailor');
  assert.ok(hi.trades[0].triggers.every((x) => 'मुझे ब्लाउज की सिलाई करवानी है'.slice(x.spans[0].start, x.spans[0].end) === x.quote));
  const mixed = detectTrades('Shaadi ke liye catering chahiye 200 log, aur mandap decoration bhi, genda phool.', TRADES);
  assert.deepEqual(mixed.trades.map((x) => x.id).sort(), ['caterer', 'decorator']);
  assert.equal(detectTrades('Build a website with 5 pages and a blog.', TRADES).trades.length, 0);
  assert.equal(detectTrades('We need a blueprint of the app', TRADES).trades.length, 0, 'no partial-word matches');
});

test('open decisions become one-decision questions, ranked price, then date, then the rest', () => {
  const tailor = TRADES.find((t) => t.id === 'tailor');
  const d = tradeDecisions('Blouse silai, fabric main dungi.', tailor);
  assert.ok(d.mentioned.some((m) => m.id === 'fabric' && m.quote === 'fabric'));
  assert.ok(!d.open.some((o) => o.id === 'fabric'), 'a mentioned decision is not asked again');
  const order = d.open.map((o) => o.blocks);
  assert.deepEqual(order, [...order].sort((a, b) => ['price', 'date', 'risk', 'other'].indexOf(a) - ['price', 'date', 'risk', 'other'].indexOf(b)));
  const v = analyseVendor('Blouse silai, fabric main dungi.', TRADES, { today: '2026-12-13', festivalDates: FESTIVAL_DATES });
  for (const q of v.openDecisions) assert.ok(tailor.must_ask.some((m) => m.id === q.id), 'every question maps to a must-ask decision');
  assert.match(v.openDecisions[0].text, / A\) .+ B\) /);
  assert.ok(v.openDecisions[0].textHinglish.length > 5);
});

test('local units: stated, range, no number, no unit; conversions are hints only', () => {
  const u = localUnits('Need kuch gaz kapda, around 5-6 gaz, 2 dozen napkins, size 4x6 and 12 inch.');
  const by = Object.fromEntries(u.map((x) => [x.quote, x.status]));
  assert.equal(by['kuch gaz'], 'no_number');
  assert.equal(by['around 5-6 gaz'], 'range');
  assert.equal(by['2 dozen'], 'stated');
  assert.equal(by['4x6'], 'no_unit');
  assert.equal(by['12 inch'], 'stated');
  assert.match(u.find((x) => x.unit === 'gaz').hint, /0\.91 m/);
});

test('order terms and season warnings', () => {
  const v = analyseVendor('Catering for 200-250 log, payment event ke baad.', TRADES, { dates: ['2026-11-02'], festivalDates: FESTIVAL_DATES });
  assert.ok(v.terms.some((t) => t.id === 'headcount_open'));
  assert.ok(v.terms.some((t) => t.id === 'pay_after_event'));
  assert.ok(v.season.some((s) => s.season === 'Wedding season' && s.fromRequest));
  const diwali = FESTIVAL_DATES.diwali[0];
  const before = new Date(Date.parse(`${diwali}T00:00:00Z`) - 5 * 86_400_000).toISOString().slice(0, 10);
  const w = seasonWarnings([TRADES.find((t) => t.id === 'printing')], { dates: [before], festivalDates: FESTIVAL_DATES });
  assert.ok(w.some((x) => x.season === 'Diwali'), JSON.stringify(w));
});

test('the user can change the trade on the chip; only the deterministic checks change', () => {
  const text = 'Need it by Friday, 2 pieces.';
  const v = analyseVendor(text, TRADES, { forcedTrades: ['bakery'], today: '2026-12-13', festivalDates: FESTIVAL_DATES });
  assert.equal(v.chosenBy, 'user');
  assert.deepEqual(v.trades.map((t) => t.id), ['bakery']);
  assert.equal(analyseVendor(text, TRADES, { today: '2026-12-13' }), null, 'nothing detected without a pick');
});

test('vendor checks never confirm anything: the quick check result has the same requirements with or without them', async () => {
  const text = 'Blouse silai karni hai, boat neck, fabric main dungi. 10 din mein chahiye, around 2 meter lining bhi.';
  const r = await analyzeRequest(text, { provider: createRulesProvider(text, {}), mode: 'rules' });
  assert.equal(r.vendor.trades[0].id, 'tailor');
  assert.equal(r.analysis.requirements.filter((x) => x.status === 'confirmed').length, 0, 'the quick check confirms nothing');
  assert.match(r.vendor.note, /Nothing here is confirmed/);
  assert.ok(!JSON.stringify(r.vendor).includes('"status":"confirmed"'));
});

test('generated browser copy and JSON Schema are current (node tools/build-browser-trades.mjs)', () => {
  const browser = fs.readFileSync(new URL('site/trades-browser.js', root), 'utf8');
  assert.ok(browser.includes(`const TRADES = ${JSON.stringify(TRADES)};`), 'trade data in site/trades-browser.js is stale');
  const body = fs.readFileSync(new URL('server/src/analysis/trades.js', root), 'utf8').replace(/^export /gm, '');
  assert.ok(browser.includes(body.split('\n').filter(Boolean).slice(-3).map((l) => `  ${l}`).join('\n')), 'trade code in site/trades-browser.js is stale');
  const schema = JSON.parse(fs.readFileSync(new URL('server/src/data/trades/trade.schema.json', root), 'utf8'));
  const fresh = z.toJSONSchema(TradeSchema, { target: 'draft-2020-12' });
  assert.deepEqual(schema.properties, JSON.parse(JSON.stringify(fresh.properties)));
});

test('terms guard: price left for later, free delivery, and one flag per piece of text', async () => {
  const { findRiskFlags } = await import('../src/analysis/riskFlags.js');
  const ids = findRiskFlags('Rate baad mein batana. Free home delivery chahiye. Unlimited changes.').map((f) => f.id);
  assert.deepEqual(ids.sort(), ['free_delivery', 'price_later', 'unlimited_revisions']);
  const caterer = TRADES.find((t) => t.id === 'caterer');
  const { tradeTerms } = await import('../src/analysis/trades.js');
  assert.equal(tradeTerms('Around 2-3 meter lining', [caterer]).length, 0, 'a cloth length is not a headcount');
  assert.equal(tradeTerms('Around 200 log aayenge', [caterer])[0].quote, 'Around 200 log');
});

test('every trade file is imported statically, and no engine module reads data files at runtime', async () => {
  // Production incident 13 Dec 2026: a data file read by path at startup was left out of the Vercel bundle and
  // the API crashed. Data must come in through static imports, which the bundler always includes.
  const fs = await import('node:fs');
  const { TRADE_FILES } = await import('../src/analysis/tradeData.js');
  const onDisk = fs.readdirSync(new URL('../src/data/trades/', import.meta.url)).filter((f) => f.endsWith('.json') && f !== 'trade.schema.json').map((f) => f.slice(0, -5)).sort();
  assert.deepEqual(Object.keys(TRADE_FILES).sort(), onDisk);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, d)) : e.name.endsWith('.js') ? [new URL(e.name, d)] : []));
  const offenders = walk(new URL('../src/', import.meta.url))
    .filter((u) => /\b(?:readFileSync|readdirSync)\s*\(/.test(fs.readFileSync(u, 'utf8')))
    .map((u) => u.pathname.split('/src/')[1]);
  assert.deepEqual(offenders, [], 'read data with a static JSON import instead');
});
