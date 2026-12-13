/**
 * Loads and validates the vendor trade files (server/src/data/trades/*.json) once at start-up.
 * A file that does not match TradeSchema stops the server, so a broken trade never reaches users.
 * The same schema is written as JSON Schema to server/src/data/trades/trade.schema.json
 * (node tools/build-browser-trades.cjs; a test checks it is current).
 */
import fs from 'node:fs';
import { z } from 'zod';
import holidays from '../data/holidays-in.json' with { type: 'json' };

const regex = z.string().min(1).refine((s) => { try { new RegExp(s, 'iu'); return true; } catch { return false; } }, 'must be a valid regular expression');

export const TradeSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  name: z.string().min(3),
  aliases: z.array(z.string().min(2)).min(5),
  units_and_terms: z.array(z.string().min(1)).min(3),
  must_ask: z.array(z.object({
    id: z.string().regex(/^[a-z_]+$/),
    label: z.string().min(2),
    weight: z.number().int().min(1).max(3),
    blocks: z.enum(['price', 'date', 'risk', 'other']),
    detect: regex,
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

const dir = new URL('../data/trades/', import.meta.url);

export function loadTrades() {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'trade.schema.json').sort();
  const trades = files.map((f) => {
    const parsed = TradeSchema.safeParse(JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')));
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
