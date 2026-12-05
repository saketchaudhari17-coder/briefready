// Updates tools/council/data/state.json, which the dashboard polls.
// node note.cjs phase <n>                       current phase (1-based index into PHASES)
// node note.cjs round <n>                       review round
// node note.cjs log "<text>" [who]              add an activity line
// node note.cjs finding '<json>'                add or replace a finding {id, panel, severity, title, detail, ...}
// node note.cjs status <id> <status> ["note"]   open | accepted | rejected | fixing | fixed | verified
// node note.cjs idea '<json>'                   add an idea for the end review {title, detail, from, status}
// node note.cjs panel <id> <status> ["text"]    override a panel's status line
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, 'data', 'state.json');
const PHASES = ['Capture the site', 'Panels review', 'Judges test (100 runs)', 'Debate and verdict', 'Fixes', 'Re-test', 'Sign-off'];
const load = () => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { round: 1, phase: 1, phases: PHASES, log: [], findings: [], status: {}, ideas: [], panels: {} };
  }
};
const s = load();
s.phases = PHASES;
const [cmd, a, b, c] = process.argv.slice(2);
const now = new Date().toISOString();
const log = (text, who = 'Chair') => s.log.push({ t: now, who, text });

switch (cmd) {
  case 'phase': s.phase = Number(a); log(`Phase: ${PHASES[s.phase - 1]}`, 'Clerk'); break;
  case 'round': s.round = Number(a); log(`Round ${a} opened`, 'Clerk'); break;
  case 'log': log(a, b || 'Chair'); break;
  case 'finding': {
    const f = JSON.parse(a);
    s.findings = s.findings.filter((x) => x.id !== f.id).concat(f);
    break;
  }
  case 'status': s.status[a] = { status: b, note: c || '', t: now }; log(`${a}: ${b}${c ? ` (${c})` : ''}`, 'Clerk'); break;
  case 'idea': s.ideas.push(JSON.parse(a)); break;
  case 'panel': s.panels[a] = { status: b, text: c || '' }; break;
  default: console.error('unknown command'); process.exit(1);
}
s.updatedAt = now;
s.log = s.log.slice(-400);
const tmp = `${file}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
// Windows: the dashboard server may hold the file open for a moment; retry, then write in place.
for (let i = 0; ; i++) {
  try { fs.renameSync(tmp, file); break; } catch (e) {
    if (i >= 5) { fs.writeFileSync(file, fs.readFileSync(tmp)); fs.unlinkSync(tmp); break; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
  }
}
console.log('ok');
