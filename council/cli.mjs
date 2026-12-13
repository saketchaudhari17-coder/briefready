// Council command line: writes to the Arena event log. Every command records something that has already
// happened (a check that ran, a decision taken, a finding reproduced).
//   node council/cli.mjs phase P3 "Deterministic sweep"
//   node council/cli.mjs say S-047 "Adversary" "text" [kind] [rubric] [thread] [evidence,…]
//   node council/cli.mjs finding '<json>'            fields per the finding record (§5)
//   node council/cli.mjs status F-0001 reproduced "note" [actor] [commit] [evidence,…]
//   node council/cli.mjs squad S-047 '<json patch>' ["summary"]
//   node council/cli.mjs score S-047 +5 "reason"
//   node council/cli.mjs gate tests pass "note" [evidence,…]
//   node council/cli.mjs test R3 "summary" <exit> [log]
import { event, say, finding, setStatus, setSquad, setGate, readState } from './lib/log.mjs';

const [cmd, ...a] = process.argv.slice(2);
const list = (s) => (s ? s.split(',').filter(Boolean) : []);
switch (cmd) {
  case 'phase': event({ phase: a[0], actor: 'LEAD', type: 'phase_started', summary: `${a[0]} · ${a[1]}` }); break;
  case 'say': say(a[0], a[1], a[2], { kind: a[3] || 'statement', rubric: a[4] || null, thread: a[5] || null, evidence: list(a[6]), phase: process.env.PHASE || 'P4', round: Number(process.env.ROUND || 1) }); break;
  case 'finding': { const f = finding(JSON.parse(a[0]), { phase: process.env.PHASE || 'P4', round: Number(process.env.ROUND || 1) }); const sq = readState('squads.json', []).find((s) => s.id === f.squad); if (sq) setSquad(f.squad, { filed: sq.filed + 1 }); console.log(f.id); break; }
  case 'status': setStatus(a[0], a[1], { note: a[2] || '', actor: a[3] || 'LEAD', commit: a[4] || null, evidence: list(a[5]), phase: process.env.PHASE || 'P5', round: Number(process.env.ROUND || 1) }); break;
  case 'squad': setSquad(a[0], JSON.parse(a[1]), { summary: a[2] || null, phase: process.env.PHASE || 'P4', round: Number(process.env.ROUND || 1) }); break;
  case 'score': {
    const s = readState('squads.json', []).find((x) => x.id === a[0]);
    const d = Number(a[1]);
    setSquad(a[0], { score: s.score + d, ...(d > 0 && /verified/i.test(a[2] || '') ? { verified: s.verified + 1 } : {}) });
    event({ phase: process.env.PHASE || 'P9', round: Number(process.env.ROUND || 1), actor: 'REFEREE', type: 'score_change', rubric: s.rubric, summary: `${a[0]} ${d >= 0 ? '+' : ''}${d}: ${a[2] || ''}` });
    break;
  }
  case 'gate': setGate(a[0], a[1], a[2] || '', list(a[3])); break;
  case 'test': event({ phase: process.env.PHASE || 'P8', round: Number(process.env.ROUND || 1), actor: process.env.ACTOR || 'LEAD', type: 'test_result', rubric: a[0], summary: a[1], details: { exit_code: Number(a[2]), log: a[3] || null }, evidence: list(a[3]) }); break;
  default: console.error('unknown command'); process.exit(1);
}
