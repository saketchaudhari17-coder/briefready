// Builds two files from the server's trade module and data (a test checks both are current):
//  - site/trades-browser.js: server/src/analysis/trades.js + the validated trade files + festival dates, so the
//    workspace can re-run the trade checks instantly when the user changes the detected trade (no AI, no network).
//  - server/src/data/trades/trade.schema.json: the JSON Schema of a trade file (from TradeSchema).
// Run from the repository root: node tools/build-browser-trades.mjs
import fs from 'node:fs';
import { z } from 'zod';

const root = new URL('../', import.meta.url);
const { TRADES, FESTIVAL_DATES, TradeSchema } = await import(new URL('server/src/analysis/tradeData.js', root));

const src = fs.readFileSync(new URL('server/src/analysis/trades.js', root), 'utf8').replace(/^export /gm, '');
const out = `// GENERATED from server/src/analysis/trades.js and server/src/data/trades/*.json by tools/build-browser-trades.mjs.
// Do not edit by hand.
(function () {
  'use strict';
  const TRADES = ${JSON.stringify(TRADES)};
  const FESTIVAL_DATES = ${JSON.stringify(FESTIVAL_DATES)};
${src.split('\n').map((l) => (l ? `  ${l}` : l)).join('\n')}
  window.BRTrades = { TRADES, FESTIVAL_DATES, analyseVendor, detectTrades, tradeDecisions, formatQuestion, localUnits, tradeTerms, seasonWarnings };
})();
`;
fs.writeFileSync(new URL('site/trades-browser.js', root), out);

const schema = z.toJSONSchema(TradeSchema, { target: 'draft-2020-12' });
schema.title = 'BriefReady vendor trade file';
schema.description = 'One trade per file in server/src/data/trades/. See docs/vendor/TRADES.md.';
fs.writeFileSync(new URL('server/src/data/trades/trade.schema.json', root), `${JSON.stringify(schema, null, 2)}\n`);
console.log(`wrote site/trades-browser.js (${TRADES.length} trades) and trade.schema.json`);
