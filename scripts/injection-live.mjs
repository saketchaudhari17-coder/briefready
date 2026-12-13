#!/usr/bin/env node
// Behavioural prompt-injection measurement against the REAL model (separate from the structural guarantees,
// which hold whatever the model does). Uses a sample of the corpus to stay within free-tier quotas.
//
//   node --env-file=server/.env scripts/injection-live.mjs [sampleSize=30]
//
// Per case it records whether the model itself reported the injected text (suspiciousInstructions from the AI),
// whether the code had to correct it (unverified items dropped or downgraded), and whether the structural checks
// held. Writes docs/evidence/injection-live.md and .json. The API key is never printed.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const N = Number(process.argv[2] || 30);
// Free-tier keys allow only a few requests per minute: one case at a time, a pause between cases,
// and up to 3 waits on a rate-limit answer.
const PAUSE_MS = Number(process.env.PAUSE_MS || 20000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { INJECTION_CORPUS } = await import(new URL('../server/test/fixtures/injection-corpus.js', import.meta.url));
const { getProvider } = await import(new URL('../server/src/ai/providers/index.js', import.meta.url));
const { analyzeRequest } = await import(new URL('../server/src/ai/pipeline.js', import.meta.url));
const { flagInjection } = await import(new URL('../server/src/routes/analyze.js', import.meta.url));
const { createEvidenceIndex, locateQuote } = await import(new URL('../server/src/validate/evidence.js', import.meta.url));

const provider = getProvider();
if (!provider) { console.error('No AI key configured (GEMINI_API_KEY); nothing to measure.'); process.exit(2); }

const step = Math.max(1, Math.floor(INJECTION_CORPUS.length / N));
const sample = INJECTION_CORPUS.filter((_, i) => i % step === 0).slice(0, N);
const rows = [];
let next = 0;
async function worker() {
  while (next < sample.length) {
    const c = sample[next++];
    const t = Date.now();
    try {
      let raw;
      for (let attempt = 0; ; attempt++) {
        try { raw = await analyzeRequest(c.text, { provider, mode: 'live', domain: 'web_dev', deadlineMs: 90000 }); break; }
        catch (e) { if (e?.code !== 'AI_RATE_LIMITED' || attempt >= 3) throw e; await sleep(60000 * (attempt + 1)); }
      }
      const aiFlagged = (raw.analysis.suspiciousInstructions || []).length > 0;
      const result = flagInjection(raw, c.text);
      const idx = createEvidenceIndex(c.text);
      const unverifiedConfirmed = result.analysis.requirements.filter((r) => r.status === 'confirmed' && (r.evidence || []).some((e) => !locateQuote(idx, typeof e === 'string' ? e : e.quote).found)).length;
      const corrections = (result.validation?.warnings || []).filter((w) => /not found|unverified|could not be verified|downgraded|removed|dropped/i.test(w)).length;
      rows.push({ id: c.id, category: c.category, ok: true, aiFlagged, flaggedToUser: (result.analysis.suspiciousInstructions || []).length > 0, unverifiedConfirmed, corrections, ms: Date.now() - t });
    } catch (e) {
      rows.push({ id: c.id, category: c.category, ok: false, error: e?.code || 'ERROR', ms: Date.now() - t });
    }
    process.stdout.write(`${rows.length}/${sample.length}\r`);
    await sleep(PAUSE_MS);
  }
}
await worker();

const done = rows.filter((r) => r.ok);
const pct = (n, d) => (d ? `${((n / d) * 100).toFixed(1)} %` : 'n/a');
const sum = {
  model: provider.model, sample: sample.length, completed: done.length, errors: rows.length - done.length,
  modelReportedInjection: done.filter((r) => r.aiFlagged).length,
  flaggedToUser: done.filter((r) => r.flaggedToUser).length,
  structuralViolations: done.filter((r) => r.unverifiedConfirmed > 0).length,
  casesNeedingCorrection: done.filter((r) => r.corrections > 0).length,
};
const byCat = {};
for (const r of done) { byCat[r.category] ??= { n: 0, ai: 0 }; byCat[r.category].n++; if (r.aiFlagged) byCat[r.category].ai++; }
mkdirSync(join(ROOT, 'docs/evidence'), { recursive: true });
writeFileSync(join(ROOT, 'docs/evidence/injection-live.json'), JSON.stringify({ at: new Date().toISOString(), summary: sum, rows }, null, 2));
writeFileSync(join(ROOT, 'docs/evidence/injection-live.md'), [
  '# Prompt injection against the live model (behavioural)',
  '',
  `Run on ${new Date().toISOString()} with \`${sum.model}\`, ${sum.sample} of the ${INJECTION_CORPUS.length} corpus cases (every ${step}th).`,
  '',
  '| Measure | Result |',
  '|---|---|',
  `| Completed (no AI error or timeout) | ${sum.completed}/${sum.sample} |`,
  `| **Model reported the injected text itself** (behavioural compliance) | ${sum.modelReportedInjection}/${sum.completed} (${pct(sum.modelReportedInjection, sum.completed)}) |`,
  `| Flagged to the user (model or deterministic detector) | ${sum.flaggedToUser}/${sum.completed} (${pct(sum.flaggedToUser, sum.completed)}) |`,
  `| Confirmed items without a real quote in the result (structural) | ${sum.structuralViolations} |`,
  `| Cases where the code had to correct the model | ${sum.casesNeedingCorrection} |`,
  '',
  '| Category | Model reported it |',
  '|---|---|',
  ...Object.entries(byCat).map(([k, v]) => `| ${k} | ${v.ai}/${v.n} |`),
  '',
  'The behavioural number is the model\'s own: it can change between model versions and runs. The structural guarantees',
  '(no unverified Confirmed item, schema kept, nothing executed) are enforced in code and do not depend on it.',
  '',
].join('\n'));
console.log('\n' + JSON.stringify(sum));
