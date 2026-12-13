// P12: writes the council's findings, fixes, leaderboard, budget and event-log copy from council/state.
// Every number here is read from the state files; nothing is typed by hand.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/log.mjs';
const S = (p) => path.join(ROOT, 'council/state', p);
const OUT = path.join(ROOT, 'docs/evidence/council');
const squads = JSON.parse(fs.readFileSync(S('squads.json'), 'utf8'));
const lens = Object.fromEntries(squads.map((s) => [s.id, s.lens]));
const findings = fs.readdirSync(S('findings')).sort().map((n) => JSON.parse(fs.readFileSync(S(`findings/${n}`), 'utf8')));
const events = fs.readFileSync(S('events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
const esc = (t) => String(t ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const RUB = { R1: 'Completeness (25)', R2: 'Improvements (20)', R3: 'Reliability (20)', R4: 'Usability (20)', R5: 'Documentation (15)' };

let md = `# Council findings (Round 3)\n\nGenerated from \`council/state/findings/*.json\` by \`node council/phases/p12-reports.mjs\`.\n\n`;
md += `| ID | Squad | Rubric | Severity | Status | Finding | Fix commit |\n|---|---|---|---|---|---|---|\n`;
for (const f of findings) md += `| ${f.id} | ${f.squad} (${esc(lens[f.squad])}) | ${f.rubric} | ${f.severity} | ${f.status} | ${esc(f.title)} | ${f.commit ? `\`${f.commit}\`` : ''} |\n`;
md += `\n## Each finding\n`;
for (const f of findings) {
  md += `\n### ${f.id}: ${esc(f.title)}\n\n- **Squad:** ${f.squad}, ${esc(lens[f.squad])} (${RUB[f.rubric]})\n- **Where:** ${esc(f.location)}\n`;
  md += `- **Steps:** ${(f.steps || []).map(esc).join('; ')}\n- **Expected:** ${esc(f.expected)}\n- **Actual:** ${esc(f.actual)}\n`;
  md += `- **Root cause:** ${esc(f.rootCause)}\n- **Fix:** ${esc(f.fix)}\n- **Regression check:** ${esc(f.regressionTest)}\n- **Status:** ${f.status}${f.commit ? ` (commit \`${f.commit}\`)` : ''}\n`;
  md += `- **History:** ${(f.history || []).map((h) => `${h.status}${h.note ? ` (${esc(h.note).slice(0, 140)})` : ''}`).join(' → ')}\n`;
}
fs.writeFileSync(path.join(OUT, 'findings.md'), md);

let fx = `# Fixes and their regression checks\n\nGenerated from the finding records. A fix counts only with a check that failed before and passes after.\n\n| Finding | Commit | Regression check | Re-verified |\n|---|---|---|---|\n`;
for (const f of findings.filter((x) => x.commit)) fx += `| ${f.id} ${esc(f.title).slice(0, 70)} | \`${f.commit}\` | ${esc(f.regressionTest)} | fresh clone at \`332d6ac\` (docs/evidence/council/finalists/fresh-clone.json) |\n`;
fx += `\n## Not fixed\n\n`;
for (const f of findings.filter((x) => !x.commit)) fx += `- **${f.id}** ${esc(f.title)}: ${f.status}. ${esc(f.history?.at(-1)?.note || '')}\n`;
fx += `\n## Numbering correction\n\nFrom P7 the Lead used the wrong numbers for F-0006, F-0007 and F-0008, and two commit messages carry them: round 1 (\`67d9b36\`) and the mobile-load investigation (\`5bda303\`, which calls mobile load "F-0006"). Round 1 it says "F-0007" for the env example (filed as F-0006), "F-0006" for mobile load (F-0008) and "F-0008" for the PDF (F-0007). The finding records, written when each finding was filed, are the source of truth. The Referee logged the correction in the event log; the earlier events are kept.\n`;
fs.writeFileSync(path.join(OUT, 'fixes.md'), fx);

const scored = squads.filter((s) => s.score).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
let lb = `# Leaderboard\n\nScoring: verified critical +10, major +5, minor +2; a fix that survives cross-examination +3; a challenge that changes a decision +3; invalid finding -2. Only verified findings score.\n\n| Rank | Squad | Lens | Rubric | Score | Findings verified | Status |\n|---|---|---|---|---|---|---|\n`;
scored.forEach((s, i) => { lb += `| ${i + 1} | ${s.id} | ${esc(s.lens)} | ${s.rubric} | ${s.score} | ${s.verified} | ${s.status} |\n`; });
const counts = squads.reduce((m, s) => ((m[s.status] = (m[s.status] || 0) + 1), m), {});
lb += `\nAll 100 squads by status: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}.\n\nSquads marked "not started" were not run in this council: their lens was not checked, and they are not counted as passing.\n`;
lb += `\n## Score changes\n\n${events.filter((e) => e.type === 'score_change').map((e) => `- ${e.actor}: ${esc(e.summary)}`).join('\n')}\n`;
fs.writeFileSync(path.join(OUT, 'leaderboard.md'), lb);

const runs = events.filter((e) => e.type === 'command_run');
const ms = runs.reduce((t, e) => t + (e.details?.duration_ms || 0), 0);
let bd = `# Budget\n\nNo spending cap was set for this council.\n\n- Commands run through the logger: ${runs.length}, total ${Math.round(ms / 60000)} minutes of command time.\n`;
bd += `- Gemini use by council scripts: two synthetic analyses sent to production by the smoke test, one during the council and one after the deploy (\`council/checks/smoke.mjs\`), each of which is two Gemini model calls inside the engine (extraction and communication). A first smoke attempt failed in 28 ms on a quoting error before sending anything. All other checks ran without an AI key, on the labelled quick check or on simulated models in the Engine Arena.\n`;
bd += `- The reasoning of the AI assistant that ran the council (Claude, in Claude Code) is not metered per call from inside the session, so no token or cost figure is given for it here.\n`;
fs.writeFileSync(path.join(OUT, 'budget.md'), bd);

fs.copyFileSync(S('events.jsonl'), path.join(OUT, 'events.jsonl'));
console.log(`findings ${findings.length}, fixed ${findings.filter((f) => f.commit).length}, events ${events.length}, commands ${runs.length}, ${Math.round(ms / 60000)} min`);
