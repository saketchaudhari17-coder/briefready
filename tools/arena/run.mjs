// Engine Arena: runs ONE round per call, so fixes (the Medic's work) happen between rounds and are re-attacked.
// Usage (repository root): node tools/arena/run.mjs [--per 3]
//
// 1. Regression Warden: replays every failure ever found. A fixed failure that fails again blocks the round.
//    An open failure that now passes is marked fixed (the squad that found it re-attacked it).
// 2. Every active fighter fires `per` attacks at the real engine code; the referee scores them.
// 3. A new failure needs a saved input, the expected result and the actual result. Failures merge by root cause
//    (check + kind + message pattern). The fighter that found it gets a point.
// 4. A fighter that found nothing new for two rounds retires; a new weapon variant takes its place.
// 5. Evidence: docs/evidence/arena/round-NN/, events.jsonl (append-only), regressions.json, state.json.
// Everything is synthetic; nothing runs against the live site.
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { attacksFor, roster } from './fighters.mjs';
import { judge } from './referee.mjs';

const { values: args } = parseArgs({ options: { per: { type: 'string', default: '3' } } });
const per = Number(args.per) || 3;
const dir = new URL('../../docs/evidence/arena/', import.meta.url);
fs.mkdirSync(dir, { recursive: true });
const file = (p) => new URL(p, dir);
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(file(p), 'utf8')); } catch { return d; } };
const writeJson = (p, v) => fs.writeFileSync(file(p), `${JSON.stringify(v, null, 2)}\n`);
// The commit the round ran on, with "-dirty" when tracked files differ from it (local editor settings in .claude/
// and the Arena's own evidence files do not count), so a round run before its fixes were committed says so.
const head = (() => {
  try {
    const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    const dirty = execSync('git status --porcelain --untracked-files=no -- . ":(exclude).claude" ":(exclude)docs/evidence/arena"', { encoding: 'utf8' }).trim();
    return dirty ? `${sha}-dirty` : sha;
  } catch { return 'unknown'; }
})();

const state = readJson('state.json', { round: 0, cleanRounds: 0, fighters: {}, points: {}, retired: [] });
const regressions = readJson('regressions.json', []);
const round = state.round + 1;
const rdir = `round-${String(round).padStart(2, '0')}/`;
fs.mkdirSync(file(rdir), { recursive: true });

const event = (e) => fs.appendFileSync(file('events.jsonl'), `${JSON.stringify({ t: new Date().toISOString(), round, ...e })}\n`);
const preview = (a) => JSON.stringify(a.input).slice(0, 140);
const signature = (a, v) => `${v.check}|${a.kind}|${v.message.replace(/\d+(\.\d+)?/g, 'N').replace(/"[^"]{0,80}"/g, 'Q').slice(0, 90)}`;

event({ type: 'round_start', commit: head, per });

// ---------- 1. Regression Warden (before)
let regressed = 0;
let refixed = 0;
for (const r of regressions) {
  if (r.status === 'invalid') continue; // the attack itself was wrong (tools/arena/mark.mjs)
  const { violations } = await judge(r.attack);
  const still = violations.some((v) => signature(r.attack, v) === r.signature);
  if (r.status === 'fixed' && still) {
    r.status = 'regressed'; regressed++;
    event({ type: 'regression', id: r.id, fighter: r.fighter, check: r.check });
  } else if (r.status !== 'fixed' && !still) {
    r.status = 'fixed'; r.fixedInRound = round; r.fixedAt = head; refixed++;
    event({ type: 'fixed', id: r.id, fighter: r.fighter, check: r.check, commit: head, reattackedBy: r.fighter.split('-')[0] });
  }
}

// ---------- 2. Fight
const fighters = roster().map((f) => ({ ...f, variant: state.fighters[f.id]?.variant ?? 0 }));
const verdicts = [];
const newFailures = [];
const foundBy = {};
for (const f of fighters) {
  for (const a of attacksFor(f, round, per)) {
    const { violations, ms, note } = await judge(a);
    verdicts.push({ fighter: f.id, kind: a.kind, seed: a.seed, input: a.input, expect: a.expect, ms: Math.round(ms), ok: violations.length === 0, violations, note });
    event({ type: 'attack', fighter: f.id, squad: f.squad, kind: a.kind, preview: preview(a), ok: violations.length === 0, ms: Math.round(ms) });
    for (const v of violations) {
      const sig = signature(a, v);
      if (regressions.some((r) => r.signature === sig) || newFailures.some((n) => n.signature === sig)) continue; // same root cause
      const id = `F${String(regressions.length + newFailures.length + 1).padStart(3, '0')}`;
      const failure = { id, signature: sig, check: v.check, fighter: f.id, squad: f.squad, round, status: 'open', expected: expectedFor(a, v), actual: v.message, attack: a };
      newFailures.push(failure);
      foundBy[f.id] = (foundBy[f.id] ?? 0) + 1;
      state.points[f.id] = (state.points[f.id] ?? 0) + 1;
      event({ type: 'failure', id, fighter: f.id, squad: f.squad, check: v.check, message: v.message, preview: preview(a) });
    }
  }
}
regressions.push(...newFailures);

// ---------- 4. Retire and respawn
for (const f of fighters) {
  const st = state.fighters[f.id] ?? { variant: 0, quiet: 0 };
  st.quiet = foundBy[f.id] ? 0 : st.quiet + 1;
  if (st.quiet >= 2) {
    state.retired.push({ id: f.id, variant: st.variant, round });
    event({ type: 'retire', fighter: f.id, variant: st.variant });
    st.variant += 1;
    st.quiet = 0;
    event({ type: 'respawn', fighter: f.id, variant: st.variant });
  }
  state.fighters[f.id] = st;
}

// ---------- 5. Score the round
const open = regressions.filter((r) => r.status === 'open' || r.status === 'regressed');
const clean = newFailures.length === 0 && regressed === 0 && open.length === 0;
state.cleanRounds = clean ? state.cleanRounds + 1 : 0;
state.round = round;
const leaderboard = Object.entries(state.points).sort((a, b) => b[1] - a[1]).map(([fighter, points]) => ({ fighter, points }));
const summary = {
  round, commit: head, attacks: verdicts.length, failedAttacks: verdicts.filter((v) => !v.ok).length,
  newFailures: newFailures.length, fixedThisRound: refixed, regressions: regressed, open: open.length, cleanRounds: state.cleanRounds,
  slowestMs: Math.max(...verdicts.map((v) => v.ms)),
};
writeJson(`${rdir}attacks.json`, verdicts);
writeJson(`${rdir}verdicts.json`, { summary, failures: newFailures, leaderboard: leaderboard.slice(0, 20) });
writeJson('regressions.json', regressions);
writeJson('state.json', state);
event({ type: 'round_end', ...summary });

console.log(`Round ${round} (${head}): ${summary.attacks} attacks, ${summary.newFailures} new failure(s), ${refixed} fixed, ${regressed} regression(s), ${open.length} open, clean rounds in a row: ${state.cleanRounds}.`);
for (const n of newFailures) console.log(`  ${n.id} [${n.check}] ${n.fighter}: ${n.actual}`);
if (regressed) process.exitCode = 2;

function expectedFor(a, v) {
  if (a.expect && Object.keys(a.expect).length) return a.expect;
  return { [v.check]: 'none' };
}
