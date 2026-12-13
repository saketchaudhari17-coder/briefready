// Marks an Arena finding as invalid (the attack itself was wrong, not the engine). The fighter loses the point
// and one more: unreproducible or invalid claims score negative. The finding stays in regressions.json with
// status "invalid" and the reason, so the record shows it.
// Usage: node tools/arena/mark.mjs F001 invalid "reason"
import fs from 'node:fs';

const [id, status, ...why] = process.argv.slice(2);
if (status !== 'invalid' || !id) { console.error('Usage: node tools/arena/mark.mjs <id> invalid "<reason>"'); process.exit(1); }
const dir = new URL('../../docs/evidence/arena/', import.meta.url);
const regs = JSON.parse(fs.readFileSync(new URL('regressions.json', dir), 'utf8'));
const st = JSON.parse(fs.readFileSync(new URL('state.json', dir), 'utf8'));
const r = regs.find((x) => x.id === id);
if (!r) { console.error(`No finding ${id}`); process.exit(1); }
r.status = 'invalid';
r.invalidReason = why.join(' ');
st.points[r.fighter] = (st.points[r.fighter] ?? 0) - 2;
fs.writeFileSync(new URL('regressions.json', dir), `${JSON.stringify(regs, null, 2)}\n`);
fs.writeFileSync(new URL('state.json', dir), `${JSON.stringify(st, null, 2)}\n`);
fs.appendFileSync(new URL('events.jsonl', dir), `${JSON.stringify({ t: new Date().toISOString(), round: st.round, type: 'invalid', id, fighter: r.fighter, reason: r.invalidReason })}\n`);
console.log(`${id} marked invalid; ${r.fighter} now has ${st.points[r.fighter]} point(s).`);
