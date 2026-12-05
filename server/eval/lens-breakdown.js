// Lens effect breakdown: which domain Auto-Detect picked per request, and which missing-decision fields
// the lens run predicted that the no-lens run did not (and whether gold agrees).
// Usage (from server/): node eval/lens-breakdown.js [--lens v3-lens-auto-flash-lite] [--base v3-flash-lite] [--split validation]
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readJsonl } from './lib/gold.js';

const { values: args } = parseArgs({
  options: {
    lens: { type: 'string', default: 'v3-lens-auto-flash-lite' },
    base: { type: 'string', default: 'v3-flash-lite' },
    split: { type: 'string', default: 'validation' },
  },
});

const records = await readJsonl(new URL(`./dataset/${args.split}.jsonl`, import.meta.url));
const load = async (cfg, id) => {
  try {
    return JSON.parse(await readFile(new URL(`./runs/${cfg}/${args.split}/${id}.json`, import.meta.url), 'utf8')).result ?? null;
  } catch {
    return null;
  }
};
const missingFields = (result) => new Set((result?.analysis.requirements ?? []).filter((r) => r.status === 'missing').map((r) => r.field));

const detected = {};
const added = {}; // field -> { total, inGold }
const dropped = {};
let compared = 0;
for (const rec of records) {
  const [withLens, base] = await Promise.all([load(args.lens, rec.id), load(args.base, rec.id)]);
  if (!withLens) continue;
  const key = `${rec.domain} -> ${withLens.lens?.id ?? 'none'}`;
  detected[key] = (detected[key] ?? 0) + 1;
  if (!base) continue;
  compared++;
  const gold = new Set((rec.missing ?? []).map((m) => m.field ?? m));
  const a = missingFields(withLens);
  const b = missingFields(base);
  for (const f of a) if (!b.has(f)) {
    added[f] ??= { total: 0, inGold: 0 };
    added[f].total++;
    if (gold.has(f)) added[f].inGold++;
  }
  for (const f of b) if (!a.has(f)) {
    dropped[f] ??= { total: 0, inGold: 0 };
    dropped[f].total++;
    if (gold.has(f)) dropped[f].inGold++;
  }
}

const table = (obj) =>
  Object.entries(obj)
    .sort((x, y) => y[1].total - x[1].total)
    .map(([f, v]) => `| ${f} | ${v.total} | ${v.inGold} |`)
    .join('\n');
console.log(`## Auto-Detect: dataset domain -> detected lens (${args.lens})\n`);
console.log('| Dataset domain -> lens | Requests |\n|---|---|');
for (const [k, n] of Object.entries(detected).sort()) console.log(`| ${k} | ${n} |`);
console.log(`\n## Missing fields predicted WITH the lens but not without (${compared} requests compared)\n`);
console.log('| Field | Requests | Gold also lists it |\n|---|---|---|');
console.log(table(added) || '| (none) | 0 | 0 |');
console.log('\n## Missing fields predicted WITHOUT the lens but not with it\n');
console.log('| Field | Requests | Gold also lists it |\n|---|---|---|');
console.log(table(dropped) || '| (none) | 0 | 0 |');
