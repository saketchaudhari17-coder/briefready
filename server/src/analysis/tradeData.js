/**
 * Loads and validates the vendor trade files (server/src/data/trades/*.json) once at start-up.
 * A file that does not match TradeSchema stops the server, so a broken trade never reaches users.
 * The same schema is written as JSON Schema to server/src/data/trades/trade.schema.json
 * (node tools/build-browser-trades.cjs; a test checks it is current).
 */
import { z } from 'zod';
import holidays from '../data/holidays-in.json' with { type: 'json' };

const regex = z.string().min(1).refine((s) => { try { new RegExp(s, 'iu'); return true; } catch { return false; } }, 'must be a valid regular expression');

export const TradeSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  name: z.string().min(3),
  aliases: z.array(z.string().min(2)).min(5),
  // Generic words that point to the trade only next to a trade-specific alias, or two together ("khana", "bike").
  weak_aliases: z.array(z.string().min(2)).optional(),
  units_and_terms: z.array(z.string().min(1)).min(3),
  // Units and quantity words this trade uses in India. Used to spot a unit without a number; never converted.
  local_units: z.array(z.object({
    id: z.string().regex(/^[a-z_]+$/),
    name: z.string().min(2),
    aliases: z.array(z.string().min(1)).min(1),
    kind: z.enum(['length', 'area', 'weight', 'volume', 'count', 'paper', 'time', 'distance', 'frequency']),
  }).strict()).optional(),
  must_ask: z.array(z.object({
    id: z.string().regex(/^[a-z_]+$/),
    label: z.string().min(2),
    weight: z.number().int().min(1).max(3),
    blocks: z.enum(['price', 'date', 'risk', 'other']),
    // Only asked when the request matches (a tiffin plan only for tiffin orders).
    when: regex.optional(),
    detect: regex,
    // When mentioned, the words that settle it (who supplies the fabric). Without them the mention stays Unclear.
    settled: regex.optional(),
    question: z.object({ en: z.string().min(5), hinglish: z.string().min(5), options: z.array(z.string()).max(4) }),
  }).strict()).min(4),
  risky_terms: z.array(z.object({ id: z.string(), pattern: regex, label: z.string(), why: z.string(), reply: z.string() }).strict()).min(1),
  season_pressure: z.array(z.object({
    name: z.string(),
    months: z.array(z.number().int().min(1).max(12)).optional(),
    festivals: z.array(z.string()).optional(),
    daysBefore: z.number().int().min(1).max(60).optional(),
    note: z.string(),
  }).strict().refine((s) => s.months?.length || s.festivals?.length, 'needs months or festivals')).min(1),
  example_vague_requests: z.array(z.string()).min(2),
  deliverable_checklist: z.array(z.string()).min(3),
  will_not_do: z.array(z.string()).min(1),
  order_slip: z.array(z.string()).min(4),
}).strict();

// Static imports (not a folder read at runtime) so the production bundle always contains every trade.
// A test checks that every file in data/trades/ is listed here.
import bakery from '../data/trades/bakery.json' with { type: 'json' };
import carpenter from '../data/trades/carpenter.json' with { type: 'json' };
import caterer from '../data/trades/caterer.json' with { type: 'json' };
import decorator from '../data/trades/decorator.json' with { type: 'json' };
import garage from '../data/trades/garage.json' with { type: 'json' };
import gifting from '../data/trades/gifting.json' with { type: 'json' };
import installer from '../data/trades/installer.json' with { type: 'json' };
import movers from '../data/trades/movers.json' with { type: 'json' };
import photographer from '../data/trades/photographer.json' with { type: 'json' };
import printing from '../data/trades/printing.json' with { type: 'json' };
import salon from '../data/trades/salon.json' with { type: 'json' };
import tailor from '../data/trades/tailor.json' with { type: 'json' };
export const TRADE_FILES = { bakery, carpenter, caterer, decorator, garage, gifting, installer, movers, photographer, printing, salon, tailor };

export function loadTrades() {
  const trades = Object.entries(TRADE_FILES).map(([id, raw]) => {
    const f = `${id}.json`;
    const parsed = TradeSchema.safeParse(raw);
    if (!parsed.success) throw new Error(`Trade file ${f} is invalid: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    if (`${parsed.data.id}.json` !== f) throw new Error(`Trade file ${f} has id "${parsed.data.id}"`);
    return parsed.data;
  });
  const known = new Set(Object.values(holidays.years).flatMap((y) => y.holidays.map((h) => h.key)));
  for (const t of trades) for (const s of t.season_pressure) for (const k of s.festivals ?? []) {
    if (!known.has(k)) throw new Error(`Trade ${t.id}: unknown festival key "${k}" (see data/holidays-in.json)`);
  }
  return trades;
}

export const TRADES = loadTrades();

/** { festivalKey: ['YYYY-MM-DD', ...] } from the dated holiday list (with its sources). */
export const FESTIVAL_DATES = Object.values(holidays.years)
  .flatMap((y) => y.holidays)
  .reduce((acc, h) => ({ ...acc, [h.key]: [...(acc[h.key] ?? []), h.date] }), {});
