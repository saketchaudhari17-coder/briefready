// P1 baseline: run the existing checks before any council change, through the logger (every command, exit code,
// duration and log is an Arena event). Usage: node council/phases/p1-baseline.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, event, run, say, setSquad } from '../lib/log.mjs';

const B = 'docs/evidence/council/baseline';
fs.mkdirSync(path.join(ROOT, B), { recursive: true });
event({ phase: 'P1', actor: 'LEAD', type: 'phase_started', summary: 'P1 · Baseline before any change' });
const head = (await run('LEAD', null, 'P1', 'git commit under test', 'git', ['rev-parse', 'HEAD'])).out.trim();
say('LEAD', 'Engineering Lead', `Baseline is taken at commit ${head.slice(0, 7)}. Nothing changes until every existing check has run once and its log is saved.`, { kind: 'decision', phase: 'P1' });

setSquad('S-024', { status: 'investigating', round: 1 }, { phase: 'P1' });
say('S-024', 'Lead Investigator', 'Main-journey coverage starts with what already exists: the server suite, the browser privacy suite and the engine arena.', { phase: 'P1', rubric: 'R1' });
const server = await run('S-024', 'R1', 'P1', 'Server test suite (npm test)', 'npm', ['test'], { cwd: 'server' });
const sm = server.out.match(/ℹ tests (\d+)[\s\S]*?ℹ pass (\d+)[\s\S]*?ℹ fail (\d+)/);
event({ phase: 'P1', actor: 'S-024', type: 'test_result', rubric: 'R1', summary: `Server tests: ${sm?.[2]}/${sm?.[1]} pass, ${sm?.[3]} fail`, details: { log: server.log, exit_code: server.code }, evidence: [server.log] });
const browser = await run('S-024', 'R3', 'P1', 'Browser privacy and XSS suite (Chrome, CSP enforced)', 'npm', ['test'], { cwd: 'tests/browser' });
const bm = browser.out.match(/ℹ pass (\d+)[\s\S]*?ℹ fail (\d+)/);
event({ phase: 'P1', actor: 'S-024', type: 'test_result', rubric: 'R3', summary: `Browser tests: ${bm?.[1]} pass, ${bm?.[2]} fail`, details: { log: browser.log, exit_code: browser.code }, evidence: [browser.log] });

setSquad('S-007', { status: 'investigating', round: 1 }, { phase: 'P1' });
say('S-007', 'Adversary', 'Engine arena round: 300 seeded hostile inputs against the real engine code, scored by the code referee.', { phase: 'P1', rubric: 'R1' });
const arena = await run('S-007', 'R1', 'P1', 'Engine arena round (tools/arena/run.mjs)', 'node', ['tools/arena/run.mjs']);
event({ phase: 'P1', actor: 'S-007', type: 'test_result', rubric: 'R1', summary: `Engine arena: ${arena.out.trim().split('\n')[0]}`, details: { log: arena.log, exit_code: arena.code }, evidence: [arena.log] });

setSquad('S-067', { status: 'investigating', round: 1 }, { phase: 'P1' });
say('S-067', 'First-Time User (simulated)', 'Scripted journeys in Chrome: bad input, a double click, all four stages, axe scans, a 320 px phone, a reload, the keyboard and a throttled mobile load.', { phase: 'P1', rubric: 'R4' });
const j = await run('S-067', 'R4', 'P1', 'Journeys, accessibility and mobile load (council-journeys.mjs)', 'node', ['council-journeys.mjs', `../../${B}/journeys`], { cwd: 'tests/browser' });
const res = JSON.parse(fs.readFileSync(path.join(ROOT, B, 'journeys', 'journeys.json'), 'utf8')).results;
for (const r of res) event({ phase: 'P1', actor: 'S-067', type: 'test_result', rubric: r.rubric, summary: `${r.pass ? 'PASS' : 'FAIL'} ${r.id} ${r.name}${r.note ? ` (${r.note.slice(0, 160)})` : ''}`, details: { exit_code: r.pass ? 0 : 1, log: `${B}/journeys/journeys.json` }, evidence: [`${B}/journeys/journeys.json`] });
const failed = res.filter((r) => !r.pass);
say('S-067', 'Scribe', `Journeys: ${res.length - failed.length} of ${res.length} checks pass. Failing: ${failed.map((r) => r.id).join(', ') || 'none'}. Each failure goes to the Referee as a candidate finding.`, { phase: 'P1', rubric: 'R4', evidence: [`${B}/journeys/journeys.json`] });

fs.writeFileSync(path.join(ROOT, B, 'summary.json'), JSON.stringify({ commit: head, server: { code: server.code, log: server.log, counts: sm?.slice(1) }, browser: { code: browser.code, log: browser.log, counts: bm?.slice(1) }, arena: { code: arena.code, log: arena.log }, journeys: { code: j.code, failed: failed.map((r) => r.id), log: j.log } }, null, 2));
for (const s of ['S-024', 'S-007', 'S-067']) setSquad(s, { status: 'reporting' }, { phase: 'P1' });
console.log('baseline done', { server: sm?.slice(1), browser: bm?.slice(1), journeysFailed: failed.map((r) => r.id) });
