// P10: finalists verify from a fresh clone, following the README's setup steps, with no AI key.
// Usage: node council/phases/p10-fresh.mjs <clone-dir> <commit>
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, event, run, say } from '../lib/log.mjs';
const [dir, commit] = process.argv.slice(2);
const P = 'P10';
const env = { GEMINI_API_KEY: '' };
const out = 'docs/evidence/council/finalists';
fs.mkdirSync(path.join(ROOT, out), { recursive: true });
const res = { commit, clone: 'git clone of the local repository at that commit', steps: [] };
const step = async (actor, rubric, label, cmd, args, cwd) => {
  const r = await run(actor, rubric, P, label, cmd, args, { cwd: path.join(dir, cwd), env, round: 3 });
  res.steps.push({ actor, label, exit: r.code, log: r.log, tail: r.out.trim().split('\n').filter((l) => /ℹ (tests|pass|fail)|checks passed|added \d+ packages|up to date/.test(l)).join(' | ') });
  return r;
};
say('S-053', 'First-Time User (simulated)', `Starting from a fresh clone at ${commit}, following only the README: npm install, copy the env example, npm test.`, { phase: P, round: 3 });
await step('S-053', 'R5', 'Fresh clone: npm install (README step 1)', 'npm', ['install', '--no-audit', '--no-fund'], '.');
fs.copyFileSync(path.join(dir, 'server/.env.example'), path.join(dir, 'server/.env'));
event({ phase: P, round: 3, actor: 'S-053', type: 'command_run', rubric: 'R5', summary: 'Fresh clone: cp server/.env.example server/.env (README step 2; key left empty)', details: { exit_code: 0 } });
await step('S-053', 'R5', 'Fresh clone: npm test (README step 3)', 'npm', ['test'], '.');
await step('S-076', 'R4', 'Fresh clone: install browser test tools', 'npm', ['install', '--no-audit', '--no-fund'], 'tests/browser');
await step('S-076', 'R3', 'Fresh clone: browser privacy and XSS suite', 'npm', ['test'], 'tests/browser');
await step('S-076', 'R4', 'Fresh clone: journeys and accessibility', 'node', ['council-journeys.mjs', path.join(ROOT, out, 'journeys')], 'tests/browser');
await step('S-075', 'R4', 'Fresh clone: round 2 browser checks', 'node', ['council-round2.mjs', path.join(ROOT, out, 'round2')], 'tests/browser');
await step('S-075', 'R5', 'Fresh clone: install Firestore test tools (security-check header)', 'npm', ['install', '--no-audit', '--no-fund'], 'tests/firestore');
await step('S-075', 'R5', 'Fresh clone: secret and safety scan', 'node', ['scripts/security-check.mjs'], '.');
fs.writeFileSync(path.join(ROOT, out, 'fresh-clone.json'), JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 1));
