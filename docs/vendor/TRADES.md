# Trade checks: how they work and how to add a trade

BriefReady recognises 12 small-business trades in a pasted order. It then lists the decisions that trade needs
before a price or a date can be given. This is Improvement 3, "Offline Vendor Mode", as named on the Round 2 form
(see [../round2-commitments.md](../round2-commitments.md)).

**The 12 trades:** printing, tailor, caterer, decorator, carpenter, garage, installer, photographer, bakery,
gifting, movers, salon.

## What the user sees

The panel is in Stage 2 (Clarify), under the dates. It works without the AI, so it also appears in the quick check.

- **Trade chip.** The chip reads "Detected", "Looks like" (when the match is weak or mixed) or "Trade (your choice)".
  - "Found from" shows the words in the request that triggered the match.
  - The user can pick a different trade, or "Not a shop order", which hides the panel. Changing it re-runs the
    checks in the browser at once.
- **Questions in order.** Questions that block the price come first, then questions that block the date, then risk,
  then everything else. Each list starts with the top three. Questions can be copied in English, or in Hinglish
  with A)/B) options.
- **Notes.**
  - Local units: "gaz", "dozen", "tola" and sizes without a unit, such as "6x4".
  - Order terms: "rate baad mein", "free delivery", "unlimited changes".
  - Busy seasons: wedding season and festivals, using the holiday file.
- **Order slip & Hinglish WhatsApp confirmation.** It fills only from Confirmed requirements. Every other field reads "TO BE CONFIRMED". The panel offers both a printable order slip (including what the trade does not include) and a short Hinglish confirmation message (`Copy Hinglish confirmation` / `WhatsApp confirmation`) the customer can approve directly on WhatsApp. Nothing is confirmed without the customer's own words.

Nothing in this panel marks anything as Confirmed. The panel says so: "Nothing here is confirmed by the client."

## Files

| File | Role |
|---|---|
| `server/src/data/trades/<id>.json` | One trade (data only) |
| `server/src/analysis/tradeData.js` | Loads and validates every trade with a strict Zod schema; regexes must compile; festival keys must exist in `holidays-in.json` |
| `server/src/analysis/trades.js` | Pure functions: `detectTrades`, `tradeDecisions`, `localUnits`, `tradeTerms`, `seasonWarnings`, `analyseVendor` (no imports, so it also runs in the browser) |
| `server/src/ai/pipeline.js` | Adds `result.vendor` in both AI and quick-check modes |
| `site/trades-browser.js` | Generated: the same functions and data for the browser (`window.BRTrades`) |
| `server/src/data/trades/trade.schema.json` | Generated JSON Schema, for editors |
| `site/trades.js` | The panel |
| `server/test/trades.test.js` | Schema, self-detection of each trade's examples, ranking, units, terms, seasons, generated files up to date |

## Adding or changing a trade

1. Copy an existing file, for example `bakery.json`, to `server/src/data/trades/<id>.json`. The `id` must match
   the file name.
2. Fill in the fields:
   - `aliases`: words that name the trade, in English, Hinglish and Devanagari. Each one scores 2.
   - `units_and_terms`: words that support a match. Each scores 1, and only counts when an alias matched too.
   - `must_ask`: the decisions the trade needs. Each one has:
     - `weight` (1 to 3);
     - `blocks` (`price`, `date`, `risk` or `other`);
     - a `detect` regex that matches when the request already mentions the decision;
     - a `question` in `en` and `hinglish`, with `options`.
   - `risky_terms`, `season_pressure` (months, or festival keys from `holidays-in.json`), `example_vague_requests`,
     `deliverable_checklist`, `will_not_do` and `order_slip`.
3. Run `node tools/build-browser-trades.mjs` from the repository root to regenerate the browser copy and the JSON
   Schema.
4. Run `npm test` in `server/`. Every `example_vague_requests` entry must be detected as its own trade, and the
   generated files must match the data.
5. Optional: add a fighter for the trade in `tools/arena/fighters.mjs` (Squads S3 and S4).

## Detection rules

- **Score.** Each alias scores 2 and each supporting term scores 1. Terms count only when an alias matched.
- **Which trades are kept.** Every trade with a score of 2 or more is kept, so a mixed order (caterer plus
  decorator) shows both.
- **Confidence.** It is high at a score of 4 or more, or with two different aliases. Otherwise the chip reads
  "Looks like".
- **No match.** Software, creator and design requests do not trigger a trade. The Arena checks this every round.

## Limits

- Detection uses word lists, not a model. A trade described only in unusual words is missed. The user can pick
  the trade by hand.
- Unit hints are approximate (for example "1 gaz ≈ 0.91 m"). They are prompts to ask, never conversions applied
  to the brief.
- Season notes use the central government holiday list for 2026 and 2027. Regional festival dates can differ.
