// Summarise one judges' round from its summary.json: pass/fail per judge, and every failure and warning
// grouped by kind. Usage: node tools/judges/analyse.mjs <round>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const round = process.argv[2] || '1';
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results', `round-${round}`, 'summary.json');
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

const byJudge = {};
const groups = { fail: new Map(), warn: new Map() };
// Group messages by shape: quoted words, numbers and tool names become placeholders.
const shape = (m) => m.replace(/"[^"]*"|“[^”]*”/g, '"…"').replace(/\d+(\.\d+)?/g, 'N').replace(/names \w+/, 'names TOOL');

const latency = [];
let runs = 0;
let skipped = 0;
for (const j of data.judges) {
  byJudge[j.id] = { pass: 0, fail: 0, warn: 0 };
  j.runs.forEach((r, i) => {
    if (!r || !r.state || r.state === 'pending' || r.state === 'running') return;
    runs++;
    const name = `${j.id}-${String(i + 1).padStart(2, '0')}`;
    if (r.state === 'skipped') {
      byJudge[j.id].skipped = (byJudge[j.id].skipped ?? 0) + 1;
      skipped++;
      return;
    }
    const failed = (r.failures || []).length > 0;
    byJudge[j.id][failed ? 'fail' : 'pass']++;
    byJudge[j.id].warn += (r.warnings || []).length;
    if (r.ms) latency.push(r.ms);
    for (const [kind, list] of [['fail', r.failures || []], ['warn', r.warnings || []]]) {
      for (const m of list) {
        const k = shape(m);
        if (!groups[kind].has(k)) groups[kind].set(k, []);
        groups[kind].get(k).push(`${name}: ${m}`);
      }
    }
  });
}

latency.sort((a, b) => a - b);
const pct = (p) => latency[Math.min(latency.length - 1, Math.floor((p / 100) * latency.length))];
const passed = Object.values(byJudge).reduce((n, j) => n + j.pass, 0);
console.log(`Round ${round}: ${runs} runs, ${passed} passed, ${runs - passed - skipped} failed, ${skipped} skipped (AI unavailable; quick check verified instead)`);
console.log('Per judge:', JSON.stringify(byJudge));
console.log(`Latency ms: median ${pct(50)}, p90 ${pct(90)}, max ${latency.at(-1)}`);
for (const kind of ['fail', 'warn']) {
  const list = [...groups[kind].entries()].sort((a, b) => b[1].length - a[1].length);
  console.log(`\n== ${kind.toUpperCase()} (${list.reduce((n, [, v]) => n + v.length, 0)}) ==`);
  for (const [k, v] of list) {
    console.log(`\n[${v.length}] ${k}`);
    for (const line of v.slice(0, 6)) console.log('   ' + line);
  }
}
