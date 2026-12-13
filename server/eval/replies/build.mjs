// Builds the reply-scenario splits from source.mjs and checks every label.
// Usage (from server/): node eval/replies/build.mjs
//
// - Every quote must be an exact substring: change quotes and the "now" side of a conflict in the reply, the
//   "earlier" side in the first request or an earlier reply. Anything else stops the build.
// - Splits are deterministic and stratified by category: within each category, scenarios are ordered by
//   SHA-256(id); the first 4 go to train, the next 3 to validation, the last 3 to test.
// - The manifest records a SHA-256 of each split file, so a change to the locked test split is detectable.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { SCENARIOS } from './source.mjs';

const TYPES = new Set(['new', 'modified', 'removed', 'resolves', 'already_included']);
const TAGS = new Set(['added', 'removed', 'moved', 'clarified']);
const sha = (s) => createHash('sha256').update(s).digest('hex');

const problems = [];
const ids = new Set();
for (const s of SCENARIOS) {
  if (ids.has(s.id)) problems.push(`${s.id}: duplicate id`);
  ids.add(s.id);
  const earlier = [s.first, ...(s.earlier ?? [])];
  const baseIds = new Set(s.baseline.map((r) => r.id));
  if (!baseIds.size) problems.push(`${s.id}: empty baseline`);
  for (const c of s.changes) {
    if (!s.reply.includes(c.q)) problems.push(`${s.id}: change quote not in reply: "${c.q}"`);
    if (!TYPES.has(c.type)) problems.push(`${s.id}: bad type ${c.type}`);
    if (!TAGS.has(c.tag)) problems.push(`${s.id}: bad tag ${c.tag}`);
  }
  for (const k of s.conflicts) {
    if (!s.reply.includes(k.now)) problems.push(`${s.id}: conflict "now" not in reply: "${k.now}"`);
    if (!earlier.some((t) => t.includes(k.earlier))) problems.push(`${s.id}: conflict "earlier" not in earlier messages: "${k.earlier}"`);
  }
}
if (problems.length) {
  console.error(`Build stopped, ${problems.length} problem(s):\n${problems.join('\n')}`);
  process.exit(1);
}

const byCat = new Map();
for (const s of SCENARIOS) byCat.set(s.category, [...(byCat.get(s.category) ?? []), s]);
const splits = { train: [], validation: [], test: [] };
for (const [, list] of [...byCat].sort(([a], [b]) => a.localeCompare(b))) {
  const ordered = [...list].sort((a, b) => sha(a.id).localeCompare(sha(b.id)));
  splits.train.push(...ordered.slice(0, 4));
  splits.validation.push(...ordered.slice(4, 7));
  splits.test.push(...ordered.slice(7));
}

const manifest = {
  builtAt: new Date().toISOString(),
  origin: 'Synthetic. Scenarios and labels written with AI assistance (Claude) on 13 December 2026; machine-checked (exact quotes). Not yet reviewed by a person.',
  total: SCENARIOS.length,
  rule: 'Stratified by category; within a category ordered by SHA-256(id): 4 train, 3 validation, rest test.',
  humanReview: { test: 'pending' },
  splits: {},
};
for (const [name, list] of Object.entries(splits)) {
  const body = list.map((s) => JSON.stringify(s)).join('\n') + '\n';
  await writeFile(new URL(`./${name}.jsonl`, import.meta.url), body);
  manifest.splits[name] = {
    count: list.length,
    conflicts: list.reduce((n, s) => n + s.conflicts.length, 0),
    changes: list.reduce((n, s) => n + s.changes.length, 0),
    ids: list.map((s) => s.id),
    sha256: sha(body),
  };
}
await writeFile(new URL('./manifest.json', import.meta.url), JSON.stringify(manifest, null, 2) + '\n');
for (const [n, m] of Object.entries(manifest.splits)) console.log(`${n}: ${m.count} scenarios, ${m.changes} changes, ${m.conflicts} conflicts, sha256 ${m.sha256.slice(0, 12)}…`);
