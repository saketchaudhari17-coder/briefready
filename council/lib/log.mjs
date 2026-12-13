// Council event log: the single source of truth for the live Council Arena.
// Every event is written AFTER the action it describes has happened. Nothing here simulates progress.
//
//   import { event, run, finding, setSquad } from './lib/log.mjs';
//   await run('S-024', 'R1', 'P3', 'npm test (server)', 'npm', ['test'], { cwd: 'server' });
//
// Redaction: event text and command logs pass through redact() before they are written, so keys, tokens and
// email addresses never reach the Arena.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const ROOT = path.resolve(new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
export const STATE = path.join(ROOT, 'council', 'state');
export const LOGS = path.join(ROOT, 'docs', 'evidence', 'council', 'logs');
fs.mkdirSync(path.join(STATE, 'findings'), { recursive: true });
fs.mkdirSync(LOGS, { recursive: true });
const EVENTS = path.join(STATE, 'events.jsonl');

const SECRET_PATTERNS = [
  /AIza[0-9A-Za-z_-]{35}/g, /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}/g, /\bgh[pousr]_[A-Za-z0-9]{36,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}/g, /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:GEMINI_API_KEY|UPSTASH_REDIS_REST_TOKEN|KV_REST_API_TOKEN|RATE_LIMIT_SALT|VERCEL_TOKEN)\s*[=:]\s*['"]?[^\s'"]{8,}/g,
  /\bBearer\s+[A-Za-z0-9._-]{16,}/g,
];
export function redact(s) {
  let out = String(s ?? '');
  for (const re of SECRET_PATTERNS) out = out.replace(re, '[redacted]');
  return out.replace(/[\w.+-]+@(?!example\.)[\w-]+\.[\w.]+/g, '[email]');
}

function nextId() {
  let n = 0;
  try { n = fs.readFileSync(EVENTS, 'utf8').split('\n').filter(Boolean).length; } catch { /* new log */ }
  return `E-${String(n + 1).padStart(6, '0')}`;
}

/** Append one event. Returns it. */
export function event({ phase, round = 1, actor = 'LEAD', type, rubric = null, summary, details = {}, evidence = [] }) {
  const e = { id: nextId(), ts: new Date().toISOString(), phase, round, actor, type, rubric, summary: redact(summary), details: JSON.parse(redact(JSON.stringify(details))), evidence };
  fs.appendFileSync(EVENTS, `${JSON.stringify(e)}\n`);
  return e;
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/**
 * Run a real command, save its full output to docs/evidence/council/logs/, and log command_run with the exact
 * command, exit code, duration and log path. Returns { code, out, log }.
 */
export function run(actor, rubric, phase, label, cmd, args = [], { cwd = '.', env = {}, timeoutMs = 15 * 60_000, round = 1 } = {}) {
  const started = Date.now();
  const logRel = path.posix.join('docs/evidence/council/logs', `${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}-${slug(label)}.log`);
  event({ phase, round, actor, type: 'check_started', rubric, summary: `${label}: started`, details: { command: [cmd, ...args].join(' '), cwd } });
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: path.isAbsolute(cwd) ? cwd : path.join(ROOT, cwd), env: { ...process.env, ...env }, shell: process.platform === 'win32' });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => { out += `\n[council] timed out after ${timeoutMs} ms\n`; child.kill(); }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      const ms = Date.now() - started;
      fs.writeFileSync(path.join(ROOT, logRel), `$ ${[cmd, ...args].join(' ')}\n# cwd: ${cwd}\n# exit: ${code}\n# duration_ms: ${ms}\n\n${redact(out)}`);
      event({ phase, round, actor, type: 'command_run', rubric, summary: `${label}: exit ${code} in ${(ms / 1000).toFixed(1)} s`, details: { command: [cmd, ...args].join(' '), cwd, exit_code: code, duration_ms: ms, log: logRel }, evidence: [logRel] });
      resolve({ code, out, log: logRel, ms });
    });
  });
}

// ---------------------------------------------------------------- findings
export function findingPath(id) { return path.join(STATE, 'findings', `${id}.json`); }
export function nextFindingId() {
  const n = fs.readdirSync(path.join(STATE, 'findings')).filter((f) => /^F-\d{4}\.json$/.test(f)).length;
  return `F-${String(n + 1).padStart(4, '0')}`;
}
export function saveFinding(f) { fs.writeFileSync(findingPath(f.id), `${JSON.stringify(f, null, 2)}\n`); }
export function loadFinding(id) { return JSON.parse(fs.readFileSync(findingPath(id), 'utf8')); }

/** File a finding (status "filed") and log it. */
export function finding(f, { phase = 'P4', round = 1 } = {}) {
  const id = f.id ?? nextFindingId();
  const rec = { status: 'filed', history: [], ...f, id };
  rec.history.push({ ts: new Date().toISOString(), actor: f.squad ?? 'LEAD', status: rec.status, note: 'filed' });
  saveFinding(rec);
  event({ phase, round, actor: rec.squad ?? 'LEAD', type: 'finding_filed', rubric: rec.rubric, summary: `${id} [${rec.severity}] ${rec.title}`, details: { finding: id, severity: rec.severity, component: rec.component }, evidence: rec.evidence ?? [] });
  return rec;
}

/** Move a finding to a new status and log it with the matching event type. */
export function setStatus(id, status, { actor = 'LEAD', note = '', phase = 'P5', round = 1, commit = null, evidence = [] } = {}) {
  const f = loadFinding(id);
  f.status = status;
  if (commit) f.commit = commit;
  f.history.push({ ts: new Date().toISOString(), actor, status, note, ...(commit ? { commit } : {}) });
  saveFinding(f);
  const type = { reproduced: 'finding_reproduced', unreproducible: 'finding_rejected', rejected: 'finding_rejected', fixed: 'fix_committed', reverted: 'revert', 'fix in progress': 'fix_started' }[status] ?? 'verdict';
  event({ phase, round, actor, type, rubric: f.rubric, summary: `${id} → ${status}${note ? `: ${note}` : ''}`, details: { finding: id, commit }, evidence });
  return f;
}

// ---------------------------------------------------------------- squads, gates, budget
const jsonFile = (name, d) => { try { return JSON.parse(fs.readFileSync(path.join(STATE, name), 'utf8')); } catch { return d; } };
const writeJson = (name, v) => fs.writeFileSync(path.join(STATE, name), `${JSON.stringify(v, null, 2)}\n`);
export const readState = (name, d) => jsonFile(name, d);
export const writeState = writeJson;

export function setSquad(id, patch, { phase = 'P4', round = 1, summary = null } = {}) {
  const squads = jsonFile('squads.json', []);
  const s = squads.find((x) => x.id === id);
  if (!s) throw new Error(`no squad ${id}`);
  const before = s.status;
  Object.assign(s, patch);
  writeJson('squads.json', squads);
  if (patch.status && patch.status !== before) {
    const type = patch.status === 'investigating' ? 'squad_started' : patch.status === 'eliminated' ? 'elimination' : patch.status === 'finalist' ? 'finalist_selected' : 'note';
    event({ phase, round, actor: id, type, rubric: s.rubric, summary: summary ?? `${id} ${s.lens}: ${patch.status}` });
  }
  return s;
}

export function setGate(key, status, note, evidence = []) {
  const gates = jsonFile('gates.json', []);
  const g = gates.find((x) => x.key === key);
  if (!g) throw new Error(`no gate ${key}`);
  Object.assign(g, { status, note, evidence, ts: new Date().toISOString() });
  writeJson('gates.json', gates);
  event({ phase: 'P11', actor: 'LEAD', type: 'gate_status', summary: `Gate "${g.label}": ${status}${note ? ` (${note})` : ''}`, evidence });
}

export function readControl() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'council', 'control.json'), 'utf8')); } catch { return { paused: false, skip_squads: [], priority_squads: [] }; }
}

// ---------------------------------------------------------------- the council floor (what members say)
export const ROLES = ['Lead Investigator', 'Reproducer', 'Domain Expert', 'Rubric Judge', 'First-Time User (simulated)', 'Adversary', 'Skeptic', 'Accessibility & Device Checker', 'Honesty Auditor', 'Scribe'];
/**
 * Record something a council member says on the floor. `kind` is statement | challenge_raised | rebuttal |
 * verdict | decision. `thread` groups a debate (usually a finding id). Written after the work it describes.
 */
export function say(actor, role, text, { kind = 'statement', rubric = null, phase = 'P4', round = 1, thread = null, evidence = [] } = {}) {
  return event({ phase, round, actor, type: kind, rubric, summary: text, details: { role, says: text, thread }, evidence });
}
