// Validates every authored gold record and builds the train/validation/test splits.
// Usage (from server/): node eval/build-dataset.js [--relock]
//
// - Every evidence quote must exist verbatim in its request (same verifier as the engine).
// - Splits are stratified by domain and deterministic (sha256 of the id), 50/25/25.
// - The test split is LOCKED by hash in manifest.json. Changing it later fails unless --relock is passed,
//   which is recorded in the manifest so any re-lock is visible in git history.
import { readdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readJsonl, validateGold, DOMAINS } from './lib/gold.js';

const DIR = new URL('./dataset/', import.meta.url);
const SOURCE = new URL('./dataset/source/', import.meta.url);
const relock = process.argv.includes('--relock');

const files = (await readdir(SOURCE)).filter((f) => f.endsWith('.jsonl')).sort();
const records = [];
for (const f of files) {
  for (const r of await readJsonl(new URL(f, SOURCE))) records.push({ ...r, _file: f });
}

let problems = 0;
const ids = new Set();
for (const r of records) {
  const copy = structuredClone(r);
  const p = validateGold(copy);
  if (ids.has(r.id)) p.push('duplicate id');
  ids.add(r.id);
  if (p.length) {
    problems += p.length;
    console.error(`✖ ${r._file} ${r.id}:\n   - ${p.join('\n   - ')}`);
  }
}
if (problems) {
  console.error(`\n${problems} problem(s). Dataset NOT built.`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  console.log(`✔ ${records.length} records valid (check only; splits not written).`);
  process.exit(0);
}

const h = (s) => createHash('sha256').update(s).digest('hex');
const splits = { train: [], validation: [], test: [] };
for (const d of DOMAINS) {
  const group = records.filter((r) => r.domain === d).sort((a, b) => h(a.id).localeCompare(h(b.id)));
  const nTest = Math.round(group.length * 0.25);
  const nVal = Math.round(group.length * 0.25);
  splits.test.push(...group.slice(0, nTest));
  splits.validation.push(...group.slice(nTest, nTest + nVal));
  splits.train.push(...group.slice(nTest + nVal));
}

const serialize = (list) => list.map(({ _file, ...r }) => JSON.stringify(r)).join('\n') + '\n';
const testText = serialize(splits.test.sort((a, b) => a.id.localeCompare(b.id)));
const testHash = h(testText);

let manifest = {};
try {
  manifest = JSON.parse(await readFile(new URL('manifest.json', DIR), 'utf8'));
} catch {
  /* first build */
}
if (manifest.testSha256 && manifest.testSha256 !== testHash && !relock) {
  console.error('✖ The locked TEST split would change. Re-run with --relock only if this is intentional (e.g. after human review).');
  process.exit(1);
}

for (const [name, list] of Object.entries(splits)) {
  list.sort((a, b) => a.id.localeCompare(b.id));
  await writeFile(new URL(`${name}.jsonl`, DIR), name === 'test' ? testText : serialize(list));
}

const countBy = (list, key) =>
  list.reduce((acc, r) => {
    for (const v of [].concat(r[key])) acc[v] = (acc[v] ?? 0) + 1;
    return acc;
  }, {});

const newManifest = {
  builtAt: new Date().toISOString(),
  origin: 'Synthetic. Requests and gold labels authored with AI assistance (Claude), machine-validated; see dataset/README.md.',
  total: records.length,
  splits: Object.fromEntries(Object.entries(splits).map(([k, v]) => [k, { count: v.length, domains: countBy(v, 'domain'), traits: countBy(v, 'traits') }])),
  testSha256: testHash,
  testLockHistory: [
    ...(manifest.testLockHistory ?? []),
    ...(manifest.testSha256 !== testHash ? [{ at: new Date().toISOString(), sha256: testHash, relock }] : []),
  ],
  humanReview: manifest.humanReview ?? { test: 'pending' },
};
await writeFile(new URL('manifest.json', DIR), JSON.stringify(newManifest, null, 2) + '\n');
console.log(`✔ ${records.length} records valid. train ${splits.train.length} / validation ${splits.validation.length} / test ${splits.test.length}`);
console.log(`  test sha256 ${testHash.slice(0, 16)}…  (${join('eval', 'dataset', 'manifest.json')})`);
