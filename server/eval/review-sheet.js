// Writes a human-readable review sheet for one split (default: test).
// Usage (from server/): node eval/review-sheet.js [--split test]
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readJsonl } from './lib/gold.js';

const { values: args } = parseArgs({ options: { split: { type: 'string', default: 'test' } } });
const recs = await readJsonl(new URL(`./dataset/${args.split}.jsonl`, import.meta.url));

const q = (arr) => arr.map((x) => `"${x}"`).join(' · ');
const L = [
  `# Review sheet: ${args.split} split (${recs.length} items)`,
  '',
  'For each item, check that:',
  '1. Every **Confirmed** item is really stated by the client, and the quote supports it.',
  '2. Every **Unclear** item really is open to different readings.',
  '3. **Missing** lists decisions this request needs, and no decision the request already answers.',
  '4. **Contradictions** really conflict.',
  '5. **Traps** are things the client never stated.',
  '',
  'Tick OK, or write the change next to "Change:". Edits go in `source/*.jsonl` (search the id).',
  '',
];
for (const [n, r] of recs.entries()) {
  L.push('---', '', `## ${n + 1}. \`${r.id}\` · ${r.domain} · ${r.traits.join(', ')}`, '');
  L.push(...r.request.split('\n').map((l) => `> ${l}`), '');
  if (r.confirmed?.length) {
    L.push('**Confirmed**');
    for (const c of r.confirmed) L.push(`- ${c.title} (${c.cat}): ${q(c.q)}`);
    L.push('');
  }
  if (r.unclear?.length) {
    L.push('**Unclear**');
    for (const u of r.unclear) L.push(`- ${u.title} (${u.cat}): ${q(u.q)}. Clarify: ${u.clarify}`);
    L.push('');
  }
  if (r.missing?.length) {
    L.push('**Missing**');
    for (const m of r.missing) L.push(`- \`${m.field}\`: ${m.why}`);
    L.push('');
  }
  if (r.contradictions?.length) {
    L.push('**Contradictions**');
    for (const c of r.contradictions) L.push(`- "${c.a}" vs "${c.b}": ${c.why}`);
    L.push('');
  }
  if (r.mustNotConfirm?.length) L.push(`**Traps (must not be confirmed):** ${r.mustNotConfirm.join(', ')}`, '');
  L.push('- [ ] OK', '- Change:', '');
}
const out = new URL(`./dataset/${args.split}-review.md`, import.meta.url);
await writeFile(out, L.join('\n'));
console.log(`Wrote ${out.pathname}`);
