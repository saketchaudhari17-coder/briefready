// Runs the real engine over a dataset split and caches every output.
// Usage (from server/):
//   node --env-file=.env eval/run.js --config baseline-flash-lite --split validation [--limit 5] [--force] [--concurrency 2]
// The test split additionally requires --final, so it cannot be used casually during tuning.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readJsonl } from './lib/gold.js';
import { CONFIGS } from './configs.js';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { createGeminiProvider } from '../src/ai/providers/gemini.js';
import { selectFewShot } from './lib/fewshot.js';

const { values: args } = parseArgs({
  options: {
    config: { type: 'string' },
    split: { type: 'string', default: 'validation' },
    limit: { type: 'string' },
    force: { type: 'boolean', default: false },
    final: { type: 'boolean', default: false },
    concurrency: { type: 'string', default: '2' },
    // Pause after each request (per worker), e.g. 8000 to stay under a free-tier 15 requests/minute quota.
    'delay-ms': { type: 'string', default: '0' },
  },
});
const delayMs = Number(args['delay-ms']) || 0;

const cfg = CONFIGS[args.config];
if (!cfg) {
  console.error(`Unknown --config. Available: ${Object.keys(CONFIGS).join(', ')}`);
  process.exit(1);
}
if (args.split === 'test' && !args.final) {
  console.error('Refusing to run on the TEST split without --final (it must stay untouched during tuning).');
  process.exit(1);
}
if (args.split === 'test') {
  const manifest = JSON.parse(await readFile(new URL('./dataset/manifest.json', import.meta.url), 'utf8'));
  if (manifest.humanReview?.test !== 'approved') {
    console.error('Refusing to run on the TEST split: its labels have not been human-reviewed (manifest.humanReview.test).');
    process.exit(1);
  }
}
if (!process.env.GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY is required (run with --env-file=.env).');
  process.exit(1);
}

let records = await readJsonl(new URL(`./dataset/${args.split}.jsonl`, import.meta.url));
if (args.limit) records = records.slice(0, Number(args.limit));
const train = cfg.fewShot > 0 ? await readJsonl(new URL('./dataset/train.jsonl', import.meta.url)) : [];

const outDir = new URL(`./runs/${args.config}/${args.split}/`, import.meta.url);
await mkdir(outDir, { recursive: true });
const provider = createGeminiProvider({ apiKey: process.env.GEMINI_API_KEY, model: cfg.model, fallbackModels: [] });

let done = 0;
let skipped = 0;
let failed = 0;
const queue = [...records];

async function worker() {
  while (queue.length) {
    const rec = queue.shift();
    const file = new URL(`${rec.id}.json`, outDir);
    if (!args.force && existsSync(file)) {
      const prev = JSON.parse(await readFile(file, 'utf8'));
      if (!prev.error) {
        skipped++;
        continue;
      }
    }
    const t = Date.now();
    let out;
    try {
      const fewShotExamples = cfg.fewShot > 0 ? selectFewShot(rec.request, train, cfg.fewShot) : [];
      const result = await analyzeRequest(rec.request, {
        provider,
        mode: 'eval',
        fewShotExamples,
        engine: cfg.engine ?? {},
        domain: cfg.domain ?? null,
      });
      out = { config: args.config, id: rec.id, result };
      done++;
    } catch (e) {
      out = { config: args.config, id: rec.id, error: `${e.code ?? 'ERROR'}: ${e.message}` };
      failed++;
    }
    await writeFile(file, JSON.stringify(out));
    console.log(`${out.error ? '✖' : '✔'} ${rec.id} ${Date.now() - t}ms${out.error ? ' ' + out.error : ''}`);
    if (delayMs && queue.length) await new Promise((r) => setTimeout(r, delayMs));
  }
}

await Promise.all(Array.from({ length: Number(args.concurrency) }, worker));
console.log(`\n${args.config} on ${args.split}: ${done} run, ${skipped} cached, ${failed} failed.`);
