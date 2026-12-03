// Runs the real analysis pipeline on a text file and prints a compact report.
// Usage (from server/): node --env-file=.env scripts/try-analysis.js path/to/request.txt [--json]
import { readFile } from 'node:fs/promises';
import { analyzeRequest } from '../src/ai/pipeline.js';
import { getProvider } from '../src/ai/providers/index.js';

const [file, flag] = process.argv.slice(2);
if (!file) {
  console.error('Usage: node --env-file=.env scripts/try-analysis.js <file> [--json]');
  process.exit(1);
}
const provider = getProvider();
if (!provider) {
  console.error('No GEMINI_API_KEY set; this script needs the live provider.');
  process.exit(1);
}
const text = (await readFile(file, 'utf8')).replace(/\r\n?/g, '\n');

try {
  const r = await analyzeRequest(text, { provider });
  if (flag === '--json') {
    console.log(JSON.stringify(r, null, 2));
    process.exit(0);
  }
  const s = r.validation.stats;
  console.log(`\n=== ${r.analysis.projectTitle}  (${r.model}, ${r.meta.durationMs} ms, attempts ${JSON.stringify(r.meta.attempts)})`);
  console.log(`confirmed ${s.confirmed} · unclear ${s.unclear} · missing ${s.missing} · needs review ${s.needsReview} · contradictions ${s.contradictions} · evidence rejected ${s.evidenceRejected}`);
  for (const q of r.analysis.requirements) {
    const ev = q.evidence.map((e) => `"${e.quote}"`).join(', ');
    const imp = q.impact ? ` [${q.impact.level} ${q.impact.score}]` : '';
    console.log(`  ${q.id.padEnd(4)} ${q.status.padEnd(12)} ${q.category.padEnd(24)} ${q.title}${imp}${ev ? '  <- ' + ev : ''}`);
    for (const f of q.flags) console.log(`         ! ${f}`);
  }
  for (const c of r.analysis.contradictions) {
    console.log(`  ${c.id}  ${c.status}  "${c.statementA.quote}"  VS  "${c.statementB.quote}"  [${c.impact.level}]`);
  }
  if (r.analysis.suspiciousInstructions.length) {
    console.log('  SUSPICIOUS:', r.analysis.suspiciousInstructions.map((x) => `"${x.quote}"`).join(', '));
  }
  console.log('  CHECKLIST:', r.checklist.map((t) => t.description).join(' | ') || '(empty)');
  console.log('  OVERVIEW:', r.brief.overview);
  for (const q of r.questions) console.log(`  ${q.id} [${q.group}/${q.priority}] ${q.text}  (${q.relatedIds.join(',')})`);
  for (const a of r.brief.assumptions) console.log(`  ${a.id} ASSUMPTION: ${a.text} (${a.relatedIds.join(',')})`);
  for (const w of r.validation.warnings) console.log(`  WARNING: ${w}`);
} catch (e) {
  console.error('FAILED:', e.code, e.message, e.details ?? '');
  process.exit(2);
}
