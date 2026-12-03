// Offline evaluation of the evidence verifier (no API calls).
// Positives: every gold quote in every split must be found.
// Negatives: adversarial near-miss variants of those quotes (a changed word, a
// dropped word, a changed number, swapped words) must be REJECTED, unless the
// variant genuinely occurs in the request (then it is skipped, not counted).
// Usage (from server/): node eval/verifier-eval.js
import { writeFile, mkdir } from 'node:fs/promises';
import { readJsonl } from './lib/gold.js';
import { createEvidenceIndex, locateQuote } from '../src/validate/evidence.js';

const splits = ['train', 'validation', 'test'];
const records = (await Promise.all(splits.map((s) => readJsonl(new URL(`./dataset/${s}.jsonl`, import.meta.url))))).flat();

function variants(q) {
  const w = q.split(/\s+/);
  const out = [];
  if (w.length >= 3) out.push({ kind: 'dropped word', text: [...w.slice(0, 1), ...w.slice(2)].join(' ') });
  if (w.length >= 2) {
    const i = Math.floor(w.length / 2);
    out.push({ kind: 'changed word', text: [...w.slice(0, i), 'premium', ...w.slice(i + 1)].join(' ') });
    const s = [...w];
    [s[0], s[1]] = [s[1], s[0]];
    out.push({ kind: 'swapped words', text: s.join(' ') });
  }
  if (/\d/.test(q)) out.push({ kind: 'changed number', text: q.replace(/\d/, (d) => String((Number(d) + 3) % 10)) });
  out.push({ kind: 'added word', text: `${q} immediately` });
  return out;
}

const res = { positives: 0, positivesFound: 0, negatives: 0, negativesRejected: 0, skippedGenuine: 0, byKind: {}, falseAccepts: [] };
for (const r of records) {
  const idx = createEvidenceIndex(r.request);
  const quotes = [
    ...(r.confirmed ?? []).flatMap((x) => x.q),
    ...(r.unclear ?? []).flatMap((x) => x.q),
    ...(r.contradictions ?? []).flatMap((c) => [c.a, c.b]),
  ];
  for (const q of quotes) {
    res.positives++;
    if (locateQuote(idx, q).found) res.positivesFound++;
    for (const v of variants(q)) {
      if (r.request.toLowerCase().includes(v.text.toLowerCase())) {
        res.skippedGenuine++;
        continue;
      }
      res.negatives++;
      const k = (res.byKind[v.kind] ??= { total: 0, rejected: 0 });
      k.total++;
      if (!locateQuote(idx, v.text).found) {
        res.negativesRejected++;
        k.rejected++;
      } else if (res.falseAccepts.length < 20) {
        res.falseAccepts.push({ id: r.id, kind: v.kind, variant: v.text });
      }
    }
  }
}

res.truePositiveRate = res.positivesFound / res.positives;
res.trueNegativeRate = res.negativesRejected / res.negatives;
res.accuracy = (res.positivesFound + res.negativesRejected) / (res.positives + res.negatives);
await mkdir(new URL('./reports/', import.meta.url), { recursive: true });
await writeFile(new URL('./reports/verifier.json', import.meta.url), JSON.stringify(res, null, 2));
console.log(`Gold quotes found:        ${res.positivesFound}/${res.positives} (${(res.truePositiveRate * 100).toFixed(1)}%)`);
console.log(`Near-miss variants rejected: ${res.negativesRejected}/${res.negatives} (${(res.trueNegativeRate * 100).toFixed(1)}%)`);
for (const [k, v] of Object.entries(res.byKind)) console.log(`  ${k.padEnd(16)} ${v.rejected}/${v.total}`);
console.log(`Overall accuracy: ${(res.accuracy * 100).toFixed(1)}%  (skipped ${res.skippedGenuine} variants that genuinely occur)`);
if (res.falseAccepts.length) console.log('False accepts (sample):', res.falseAccepts.slice(0, 5));
