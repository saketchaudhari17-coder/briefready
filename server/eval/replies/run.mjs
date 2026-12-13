// Runs the real reply comparison over a split, caches every output, then scores and writes a report.
// Usage (from server/):
//   node --env-file=.env eval/replies/run.mjs --config r3 --split validation [--delay-ms 8000] [--force]
//   node eval/replies/run.mjs --config r3 --split validation --report-only
// Configs:
//   r3           current engine: earlier client messages sent (priorText), contradictions, number check, scope tags
//   r2-baseline  the engine as deployed at commit 5da63bc (Round 2 behaviour), extracted by
//                `git archive 5da63bc server/src` into eval/replies/.baseline-5da63bc/ (git-ignored)
// The test split needs --final and refuses to run if its checksum differs from the manifest.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { aggregate, scoreScenario } from './score.mjs';

const { values: args } = parseArgs({
  options: {
    config: { type: 'string', default: 'r3' },
    split: { type: 'string', default: 'validation' },
    model: { type: 'string', default: 'gemini-3.5-flash-lite' },
    'delay-ms': { type: 'string', default: '8000' },
    force: { type: 'boolean', default: false },
    final: { type: 'boolean', default: false },
    'report-only': { type: 'boolean', default: false },
    limit: { type: 'string' },
  },
});
const here = (p) => new URL(p, import.meta.url);
const CONFIGS = {
  r3: { module: '../../src/ai/scope.js', priorText: true, description: 'Round 3: earlier messages sent, reply contradictions (model + number check), scope tags' },
  'r2-baseline': { module: './.baseline-5da63bc/server/src/ai/scope.js', priorText: false, description: 'Round 2 engine (commit 5da63bc): no earlier messages, no reply contradictions' },
};
const cfg = CONFIGS[args.config];
if (!cfg) { console.error(`Unknown --config. Use: ${Object.keys(CONFIGS).join(', ')}`); process.exit(1); }

const manifest = JSON.parse(await readFile(here('./manifest.json'), 'utf8'));
const body = await readFile(here(`./${args.split}.jsonl`), 'utf8');
if (args.split === 'test') {
  if (!args.final) { console.error('The test split is locked: pass --final for the one final run.'); process.exit(1); }
  const digest = createHash('sha256').update(body).digest('hex');
  if (digest !== manifest.splits.test.sha256) { console.error('The test split does not match its checksum in manifest.json. Refusing to run.'); process.exit(1); }
}
let scenarios = body.trim().split('\n').map((l) => JSON.parse(l));
if (args.limit) scenarios = scenarios.slice(0, Number(args.limit));

const outDir = here(`./runs/${args.config}/${args.split}/`);
await mkdir(outDir, { recursive: true });

if (!args['report-only']) {
  if (!process.env.GEMINI_API_KEY) { console.error('GEMINI_API_KEY is required (run with --env-file=.env).'); process.exit(1); }
  if (!existsSync(here(cfg.module))) { console.error(`Engine module missing: ${cfg.module}. See the header of this file.`); process.exit(1); }
  const { compareScope } = await import(cfg.module);
  const { createGeminiProvider } = await import('../../src/ai/providers/gemini.js');
  const provider = createGeminiProvider({ apiKey: process.env.GEMINI_API_KEY, model: args.model, fallbackModels: [] });
  const delay = Number(args['delay-ms']) || 0;
  for (const [i, s] of scenarios.entries()) {
    const file = new URL(`${s.id}.json`, outDir);
    if (!args.force && existsSync(file)) {
      const prev = JSON.parse(await readFile(file, 'utf8'));
      if (!prev.error) continue;
    }
    const t = Date.now();
    let out;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const input = { baseline: { requirements: s.baseline }, newText: s.reply };
        if (cfg.priorText) input.priorText = [s.first, ...(s.earlier ?? [])];
        const result = await compareScope(input, { provider, signal: AbortSignal.timeout(90_000) });
        out = { config: args.config, model: args.model, id: s.id, ms: Date.now() - t, result };
        break;
      } catch (e) {
        out = { config: args.config, model: args.model, id: s.id, error: `${e.code ?? e.name ?? 'ERROR'}: ${String(e.message).slice(0, 200)}` };
        if (!/RATE|429|quota|UNAVAILABLE|503|TIMEOUT/i.test(out.error) || attempt === 3) break;
        await new Promise((r) => setTimeout(r, 30_000 * attempt)); // back off on rate limits
      }
    }
    await writeFile(file, JSON.stringify(out));
    console.log(`${out.error ? 'x' : 'ok'} ${s.id} ${Date.now() - t}ms${out.error ? ` ${out.error}` : ''}`);
    if (delay && i < scenarios.length - 1) await new Promise((r) => setTimeout(r, delay));
  }
}

// ---------- score ----------
const scores = [];
const errors = [];
const latencies = [];
for (const s of scenarios) {
  const file = new URL(`${s.id}.json`, outDir);
  if (!existsSync(file)) { errors.push({ id: s.id, error: 'not run' }); continue; }
  const run = JSON.parse(await readFile(file, 'utf8'));
  if (run.error) { errors.push({ id: s.id, error: run.error }); continue; }
  latencies.push(run.ms);
  scores.push(scoreScenario(s, run.result));
}
const agg = aggregate(scores);
const median = latencies.length ? [...latencies].sort((a, b) => a - b)[Math.floor(latencies.length / 2)] : null;
const pct = (x) => (x == null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const ci = (c) => (c ? ` (95% CI ${pct(c[0])}–${pct(c[1])})` : '');

const L = [];
L.push(`# Reply scenarios: ${args.config} on ${args.split}`, '');
L.push(`${cfg.description}. Model \`${args.model}\`. Generated ${new Date().toISOString()}.`, '');
L.push(`Scored ${scores.length} of ${scenarios.length} scenarios${errors.length ? `; ${errors.length} could not be run (listed below) and are not counted` : ''}.`, '');
L.push('| Measure | Result |', '|---|---|');
L.push(`| Conflict recall (both sides quoted) | ${pct(agg.conflicts.recall)} (${agg.conflicts.tp}/${agg.conflicts.tp + agg.conflicts.fn})${ci(agg.conflicts.recallCI)} |`);
L.push(`| Conflict precision | ${pct(agg.conflicts.precision)} (${agg.conflicts.tp}/${agg.conflicts.tp + agg.conflicts.fp})${ci(agg.conflicts.precisionCI)} |`);
L.push(`| Conflicts found on the new side only (earlier side wrong or missing) | ${agg.conflicts.nowOnly} |`);
L.push(`| Scenarios with no real conflict where one was reported | ${agg.falseConflictScenarios}/${agg.noConflictScenarios} |`);
L.push(`| Change detection P / R / F1 | ${pct(agg.changes.precision)} / ${pct(agg.changes.recall)} / ${pct(agg.changes.f1)} |`);
L.push(`| Change type accuracy (matched changes) | ${pct(agg.typeAccuracy)} |`);
L.push(`| Scope tag accuracy (added / removed / moved / clarified) | ${pct(agg.tagAccuracy)} |`);
L.push(`| Changes without a verified quote (held as needs review) | ${agg.unsupportedChanges}/${agg.predictedChanges} |`);
L.push(`| Median latency | ${median == null ? 'n/a' : `${(median / 1000).toFixed(1)} s`} |`);
L.push('');
L.push('Bar from Round 2: first-request contradiction recall on validation was 66.7 % (`server/eval/README.md`).', '');
L.push('## Per scenario', '', '| Id | Conflicts found / gold | Extra conflicts | Changes matched / gold | Missed conflicts |', '|---|---|---|---|---|');
for (const s of scores) {
  L.push(`| ${s.id} | ${s.conflicts.tp}/${s.conflicts.gold} | ${s.extraConflicts.map((e) => `“${e.earlier}” vs “${e.now}”`).join('; ') || ''} | ${s.changes.tp}/${s.changes.tp + s.changes.fn} | ${s.missedConflicts.map((m) => `“${m.earlier}” vs “${m.now}”`).join('; ')} |`);
}
if (errors.length) {
  L.push('', '## Not run', '');
  errors.forEach((e) => L.push(`- ${e.id}: ${e.error}`));
}
await mkdir(here('./reports/'), { recursive: true });
await writeFile(here(`./reports/${args.split}-${args.config}.md`), L.join('\n') + '\n');
await writeFile(here(`./reports/${args.split}-${args.config}.json`), JSON.stringify({ config: args.config, split: args.split, model: args.model, aggregate: agg, medianMs: median, errors, scores }, null, 2) + '\n');
console.log(L.slice(0, 16).join('\n'));
