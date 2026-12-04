// Times one live analysis per stage. Usage (from server/): node --env-file-if-exists=.env scripts/time-analysis.js [file]
import { readFile } from 'node:fs/promises';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { getProvider } from '../src/ai/providers/index.js';

const file = process.argv[2] || 'test/fixtures/requests/01-vague.txt';
const text = await readFile(file, 'utf8');
const provider = getProvider();
if (!provider) throw new Error('No GEMINI_API_KEY configured.');
const t = Date.now();
try {
  const r = await analyzeRequest(text, { provider, deadlineMs: 58_000 });
  console.log(JSON.stringify({ totalMs: Date.now() - t, timings: r.meta.timings, attempts: r.meta.attempts, usage: r.meta.usage }));
} catch (e) {
  console.log(JSON.stringify({ failedAfterMs: Date.now() - t, code: e.code, message: e.message }));
}
