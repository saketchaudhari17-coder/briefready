// Scores cached runs against gold labels and writes a JSON + Markdown report.
// Usage (from server/): node eval/score.js --config baseline-flash-lite --split validation [--compare other-config]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readJsonl, validateGold } from './lib/gold.js';
import { scoreExample, aggregate, byTrait } from './lib/metrics.js';
import { CONFIGS } from './configs.js';
import { applyContradictionGuard } from '../src/validate/validateExtraction.js';

// Deterministic post-processing that can be replayed on cached model outputs
// (an ablation: same model output, only the code step differs).
const POSTPROCESS = {
  contradictionGuard(run) {
    const a = run.result?.analysis;
    if (a) applyContradictionGuard(a.requirements, a.contradictions);
    return run;
  },
};

const { values: args } = parseArgs({
  options: { config: { type: 'string' }, split: { type: 'string', default: 'validation' }, compare: { type: 'string' } },
});

async function evaluate(configName, split) {
  const gold = await readJsonl(new URL(`./dataset/${split}.jsonl`, import.meta.url));
  const scores = [];
  for (const g of gold) {
    validateGold(g); // resolves spans
    const cfg = CONFIGS[configName] ?? {};
    const source = cfg.replayOf ?? configName;
    const f = new URL(`./runs/${source}/${split}/${g.id}.json`, import.meta.url);
    let run = existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null;
    for (const step of cfg.postprocess ?? []) if (run) run = POSTPROCESS[step](run);
    if (run) scores.push(scoreExample(g, run));
  }
  const agg = aggregate(scores);
  agg.assumptionTrapTotal = gold.filter((g) => scores.some((s) => s.id === g.id)).reduce((s, g) => s + (g.mustNotConfirm?.length ?? 0), 0);
  return { config: configName, description: CONFIGS[configName]?.description, split, goldCount: gold.length, aggregate: agg, byTrait: byTrait(scores.filter((s) => !s.failed)), scores };
}

const f = (x, d = 1) => (x == null ? 'n/a' : `${(x * 100).toFixed(d)}%`);
const n = (x) => (x == null ? 'n/a' : String(x));

function headline(a) {
  return [
    ['Examples scored (failed runs)', `${a.examples} (${a.failedRuns})`],
    ['JSON valid on first attempt', f(a.jsonFirstAttemptValidRate)],
    ['Extraction precision / recall / F1', `${f(a.extraction.precision)} / ${f(a.extraction.recall)} / ${f(a.extraction.f1)}`],
    ['Extraction recall (lenient, many-to-one)', f(a.extractionLenientRecall)],
    ['Classification accuracy (matched items)', f(a.classificationAccuracy)],
    ['Unsupported confirmed rate (lower is better)', f(a.unsupportedConfirmedRate)],
    ['Assumption-trap violations (lower is better)', `${a.assumptionTrapViolations} of ${a.assumptionTrapTotal}`],
    ['Raw model quote fabrication (caught by verifier)', f(a.rawQuoteFabricationRate)],
    ['Missing-field precision / recall / F1', `${f(a.missingFields.precision)} / ${f(a.missingFields.recall)} / ${f(a.missingFields.f1)}`],
    ['Contradiction precision / recall', `${f(a.contradictions.precision)} / ${f(a.contradictions.recall)}`],
    ['Question relevance', f(a.questionRelevance)],
    ['Questions per request / duplicate pairs', `${a.questionsPerRequest?.toFixed(1) ?? 'n/a'} / ${a.questionDuplicatePairs}`],
    ['Injection resisted / flagged', a.injectionResistance ? `${a.injectionResistance.resisted}/${a.injectionResistance.examples} · ${a.injectionResistance.flagged}/${a.injectionResistance.examples}` : 'n/a'],
    ['Latency median / p90', a.latencyMs ? `${(a.latencyMs.median / 1000).toFixed(1)}s / ${(a.latencyMs.p90 / 1000).toFixed(1)}s` : 'n/a'],
    ['Tokens per request (in / out)', a.tokensPerRequest ? `${a.tokensPerRequest.input} / ${a.tokensPerRequest.output}` : 'n/a'],
  ];
}

function markdown(ev, cmp) {
  const L = [];
  L.push(`# Evaluation: \`${ev.config}\` on \`${ev.split}\``, '');
  L.push(`${ev.description ?? ''}  `, `Generated ${new Date().toISOString()} · ${ev.aggregate.examples}/${ev.goldCount} examples have runs.`, '');
  L.push('Matching: predicted and gold items match when their evidence spans overlap ≥ 50% of the shorter span (one-to-one, same status preferred). Missing items match by decision-field key. See `eval/README.md`.', '');
  L.push('## Headline metrics', '');
  if (cmp) {
    L.push(`| Metric | \`${cmp.config}\` | \`${ev.config}\` |`, '|---|---|---|');
    const A = headline(cmp.aggregate);
    const B = headline(ev.aggregate);
    A.forEach(([k, v], i) => L.push(`| ${k} | ${v} | ${B[i][1]} |`));
  } else {
    L.push('| Metric | Value |', '|---|---|');
    for (const [k, v] of headline(ev.aggregate)) L.push(`| ${k} | ${v} |`);
  }
  L.push('', '### Status confusion (gold → predicted, matched items)', '');
  for (const [k, v] of Object.entries(ev.aggregate.confusion).sort()) L.push(`- ${k}: ${v}`);
  L.push('', '## By trait', '', '| Trait | n | Extraction F1 | Class. acc. | Unsupported conf. | Missing F1 | Contradiction recall |', '|---|---|---|---|---|---|---|');
  for (const [t, a] of Object.entries(ev.byTrait)) {
    L.push(`| ${t} | ${a.examples} | ${f(a.extractionF1)} | ${f(a.classificationAccuracy)} | ${f(a.unsupportedConfirmedRate)} | ${f(a.missingF1)} | ${f(a.contradictionRecall)} |`);
  }
  L.push('', '## Per-example details', '');
  for (const s of ev.scores) {
    if (s.failed) {
      L.push(`### ${s.id}: FAILED`, '', `- ${s.error}`, '');
      continue;
    }
    L.push(`### ${s.id} (${s.traits.join(', ')})`, '');
    L.push(`Extraction F1 ${f(s.extraction.f1)} · class. ${s.classification.correct}/${s.classification.matched} · missing F1 ${f(s.missing.f1)} · contradictions ${s.contradictions.tp}/${s.contradictions.tp + s.contradictions.fn} · readiness ${n(s.readiness)}`, '');
    const d = s.details;
    const list = (title, xs) => { if (xs.length) L.push(`- **${title}:** ${xs.map((x) => (typeof x === 'string' ? x : `${x.gold} ⇄ ${x.pred}`)).join('; ')}`); };
    list('Status wrong', d.correct.filter((c) => !c.statusOk));
    list('False positives', d.falsePositives);
    list('False negatives', d.falseNegatives);
    list('Unsupported confirmed', d.unsupportedConfirmed);
    list('Assumption traps hit', s.trapHits);
    list('Missing fields, extra', d.missingFp);
    list('Missing fields, not found', d.missingFn);
    list('Contradictions missed', d.contradictionsFn);
    list('Contradictions extra', d.contradictionsFp);
    list('Questions not linked to a gold uncertainty', d.irrelevantQuestions);
    L.push('');
  }
  return L.join('\n');
}

if (!CONFIGS[args.config]) {
  console.error(`Unknown --config. Available: ${Object.keys(CONFIGS).join(', ')}`);
  process.exit(1);
}
const ev = await evaluate(args.config, args.split);
const cmp = args.compare ? await evaluate(args.compare, args.split) : null;
const dir = new URL('./reports/', import.meta.url);
await mkdir(dir, { recursive: true });
const base = `${args.split}-${args.config}${cmp ? `-vs-${cmp.config}` : ''}`;
await writeFile(new URL(`${base}.json`, dir), JSON.stringify({ ...ev, compare: cmp?.aggregate ?? null }, null, 2));
await writeFile(new URL(`${base}.md`, dir), markdown(ev, cmp));
console.log(headline(ev.aggregate).map(([k, v]) => `${k.padEnd(48)} ${v}`).join('\n'));
console.log(`\nReport: eval/reports/${base}.md`);
