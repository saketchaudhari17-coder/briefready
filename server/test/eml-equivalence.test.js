// .eml import Step 4: an imported email gives the same review as pasting its text.
// The browser parser (site/email-parse.js) turns the sample .eml into request text; the same plain
// text is "pasted" (typed here as a person would copy it from their mail client). Both go through the
// real pipeline with the rules-only quick check, and the masked text, points and quotes must match.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createRulesProvider } from '../src/ai/providers/rules.js';
import { findPii, maskText } from '../src/ai/pii.js';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const E = require(path.join(root, 'site', 'email-parse.js'));

const raw = readFileSync(path.join(root, 'site', 'samples', 'sample-thread.eml')).toString('binary');
const parsed = E.parseEml(raw);
const thread = E.thread(parsed.messages ?? [parsed]);
const imported = thread[0].text.trim(); // what "Use this text" puts in the request box

// What a person pasting the same email would paste: the body as shown in the mail client, with
// Windows line endings and extra blank lines around it (the request box keeps what is pasted).
const pasted = `\r\n${imported.replace(/\n/g, '\r\n')}\r\n\r\n`.replace(/\r\n/g, '\n').trim();

async function review(text) {
  return analyzeRequest(text, { provider: createRulesProvider(text, { domain: 'auto' }), mode: 'rules', domain: 'auto' });
}
const points = (r) => r.analysis.requirements.map((p) => ({ status: p.status, title: p.title, evidence: (p.evidence ?? []).map((e) => e.quote ?? e) }));

test('imported .eml and pasted text: same masked text, points and quotes', async () => {
  assert.ok(imported.length > 40, 'the sample gives real request text');
  assert.equal(pasted, imported);
  assert.equal(maskText(imported, findPii(imported)), maskText(pasted, findPii(pasted)));
  const [a, b] = await Promise.all([review(imported), review(pasted)]);
  assert.deepEqual(points(a), points(b));
  assert.deepEqual(a.questions.map((q) => q.question ?? q.text), b.questions.map((q) => q.question ?? q.text));
  assert.deepEqual(a.checklist, b.checklist);
});

test('every quoted point from an imported email quotes the imported text', async () => {
  const r = await review(imported);
  const quoted = r.analysis.requirements.filter((p) => p.status === 'confirmed' || p.status === 'unclear');
  assert.ok(quoted.length > 0, 'the sample has at least one quoted point');
  for (const p of quoted) {
    for (const e of p.evidence ?? []) {
      const q = typeof e === 'string' ? e : e.quote;
      assert.ok(imported.includes(q), `"${q}" must appear in the imported text`);
    }
  }
});

// LABELLED MOCK (unit test only): a scripted model output, used because the quick check never
// confirms anything. It checks the quote rule on imported text: a quote from the email is Confirmed,
// a quote that is not in the email is not.
test('Confirmed needs a quote from the imported text (labelled scripted model)', async () => {
  const realQuote = imported.split(/[.\n]/).map((s) => s.trim()).find((s) => s.length > 15);
  const extraction = JSON.stringify({
    projectTitle: 'Import', summary: 's', contradictions: [], dependencies: [], suspiciousInstructions: [],
    requirements: [
      { ref: 'r1', category: 'feature', status: 'confirmed', title: 'From the email', detail: 'd', evidence: [realQuote], clarificationNeeded: '', field: 'none', whyItMatters: '', impact: { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' } },
      { ref: 'r2', category: 'feature', status: 'confirmed', title: 'Not in the email', detail: 'd', evidence: ['a native mobile app for iPhone and Android'], clarificationNeeded: '', field: 'none', whyItMatters: '', impact: { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' } },
    ],
  });
  const comm = JSON.stringify({ overview: 'o', questions: [], assumptions: [] });
  let i = 0;
  const provider = { name: 'scripted-test', model: 'scripted-test', async generateJson() { return { text: [extraction, comm][i++], usage: {} }; } };
  const r = await analyzeRequest(imported, { provider });
  const byTitle = Object.fromEntries(r.analysis.requirements.map((p) => [p.title, p.status]));
  assert.equal(byTitle['From the email'], 'confirmed');
  assert.notEqual(byTitle['Not in the email'], 'confirmed');
});
