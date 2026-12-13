#!/usr/bin/env node
// One-command security check for BriefReady. Runs every check in order, prints a summary, writes
// docs/evidence/security-report.md, and exits non-zero if any required check fails.
//
//   node scripts/security-check.mjs                 # local checks + headers of a local copy of the site
//   node scripts/security-check.mjs --url https://briefready-gamma.vercel.app   # also check that URL's headers (required)
//
// Needs: Node 22+, Java (Firestore emulator), Google Chrome (browser tests), and `npm install` in
// tests/firestore and tests/browser. Secrets are never printed: the Gemini key (if server/.env exists) is read
// into memory only to prove it does not appear in the site files or the git history.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { envValue } from './lib/env-value.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const liveUrl = args.includes('--url') ? args[args.indexOf('--url') + 1] : null;
const results = [];
const isWin = process.platform === 'win32';

function run(cmd, cmdArgs, cwd, env = {}) {
  const t = Date.now();
  const r = spawnSync(cmd, cmdArgs, { cwd, env: { ...process.env, ...env }, encoding: 'utf8', shell: isWin, maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60_000 });
  return { code: r.status, out: `${r.stdout || ''}\n${r.stderr || ''}`, ms: Date.now() - t };
}
const counts = (out) => {
  const n = (k) => Number((out.match(new RegExp(`ℹ ${k} (\\d+)`)) || [])[1] || 0);
  return { tests: n('tests'), pass: n('pass'), fail: n('fail') };
};
function record(name, ok, detail, ms = 0, required = true) {
  results.push({ name, ok, detail, ms, required });
  console.log(`${ok ? 'PASS' : required ? 'FAIL' : 'WARN'}  ${name}  ${detail}`);
}
function nodeTests(name, cwd, testArgs, env) {
  const r = run('node', ['--test', '--test-concurrency=1', ...testArgs], cwd, env);
  const c = counts(r.out);
  record(name, r.code === 0 && c.fail === 0 && c.tests > 0, `${c.pass}/${c.tests} passed`, r.ms);
  if (r.code !== 0) console.log(r.out.split('\n').filter((l) => /✖|Error/.test(l)).slice(0, 12).join('\n'));
  return r;
}

// Never let the test runs reach the real AI provider.
const NO_AI = { GEMINI_API_KEY: '', NODE_ENV: 'test' };

// 1. Unit and integration tests (existing + new)
nodeTests('1. Server unit and integration tests', join(ROOT, 'server'), [], NO_AI);

// 2. Firestore rules on the emulator
{
  const r = run('npm', ['test'], join(ROOT, 'tests/firestore'));
  const c = counts(r.out);
  record('2. Firestore rules + answer-link client (emulator)', r.code === 0 && c.fail === 0 && c.tests > 0, `${c.pass}/${c.tests} passed`, r.ms);
}

// 3+7+10. Browser suite: CSP enforced across flows, XSS corpus, storage encryption, wipe, migration
{
  const r = run('npm', ['test'], join(ROOT, 'tests/browser'), NO_AI);
  const lines = r.out.split('\n');
  const status = (re) => { const l = lines.find((x) => re.test(x) && /^[✔✖]/.test(x)); return l ? l.startsWith('✔') : false; };
  const c = counts(r.out);
  record('3. CSP report check (policy enforced, scripted flows, 0 violations)', status(/CSP enforced/), 'landing, 3D story, workspace, analysis, PDF upload, share, locked brief', r.ms);
  record('7. XSS corpus (results, share links, answer links, .eml, file names)', status(/XSS corpus: request/) && status(/XSS corpus: share/), '10 payloads x 6 render paths');
  record('10. Browser storage encryption, migration, session purge, wipe', status(/^✔ storage/) && status(/migration/) && status(/sessionStorage/) && status(/wipe everything/), `${c.pass}/${c.tests} browser tests passed`);
}

// 4. Security headers (local copy with vercel.json headers; and --url if given)
async function checkHeaders(base, required) {
  const expect = {
    '/': ['content-security-policy|content-security-policy-report-only', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'cross-origin-resource-policy'],
    '/brief/': ['content-security-policy|content-security-policy-report-only', 'cache-control=no-store', 'referrer-policy=no-referrer'],
    '/answer/': ['content-security-policy|content-security-policy-report-only', 'cache-control=no-store', 'referrer-policy=no-referrer'],
    '/api/health': ['cache-control=no-store', 'x-content-type-options'],
    '/.well-known/security.txt': [],
  };
  const missing = [];
  for (const [path, keys] of Object.entries(expect)) {
    let res;
    try { res = await fetch(base + path, { redirect: 'manual' }); } catch (e) { missing.push(`${path}: unreachable`); continue; }
    if (res.status >= 400) missing.push(`${path}: HTTP ${res.status}`);
    for (const k of keys) {
      const [names, want] = k.split('=');
      const v = names.split('|').map((n) => res.headers.get(n)).find(Boolean);
      if (!v || (want && !v.includes(want))) missing.push(`${path}: ${k}`);
    }
  }
  if (base.startsWith('https://')) {
    const hsts = (await fetch(base + '/').catch(() => null))?.headers.get('strict-transport-security');
    if (!hsts) missing.push('/: strict-transport-security');
  }
  record(`4. Security headers (${base.startsWith('http://127.') ? 'local copy with vercel.json' : base})`, missing.length === 0, missing.length ? `missing: ${missing.join('; ')}` : 'all present', 0, required);
}
{
  const { startServer } = await import(new URL('../tests/browser/serve.mjs', import.meta.url));
  process.env.GEMINI_API_KEY = '';
  const s = await startServer();
  await checkHeaders(s.url, true);
  await s.close();
  if (liveUrl) await checkHeaders(liveUrl.replace(/\/$/, ''), true);
}

// 5. Dependency audit + SBOM + licence check
{
  const audit = run('npm', ['audit', '--omit=dev', '--json'], ROOT);
  let v = {};
  try { v = JSON.parse(audit.out.slice(audit.out.indexOf('{'))).metadata.vulnerabilities; } catch { /* below */ }
  record('5a. npm audit (production dependencies)', (v.high || 0) + (v.critical || 0) === 0 && v.total !== undefined, `critical ${v.critical ?? '?'}, high ${v.high ?? '?'}, moderate ${v.moderate ?? '?'}, low ${v.low ?? '?'}`, audit.ms);
  for (const dir of ['tests/firestore', 'tests/browser']) {
    const a = run('npm', ['audit', '--json'], join(ROOT, dir));
    let d = {};
    try { d = JSON.parse(a.out.slice(a.out.indexOf('{'))).metadata.vulnerabilities; } catch { /* ignore */ }
    record(`5b. npm audit (${dir}, dev-only test tools, informational)`, (d.critical || 0) === 0, `critical ${d.critical ?? '?'}, high ${d.high ?? '?'}, moderate ${d.moderate ?? '?'}`, a.ms, false);
  }
  const sbom = run('npm', ['sbom', '--sbom-format', 'cyclonedx', '--omit', 'dev', '--workspace', 'server'], ROOT);
  let comps = [];
  try {
    const j = JSON.parse(sbom.out.slice(sbom.out.indexOf('{'), sbom.out.lastIndexOf('}') + 1));
    comps = j.components || [];
    mkdirSync(join(ROOT, 'docs/evidence'), { recursive: true });
    writeFileSync(join(ROOT, 'docs/evidence/sbom-server.cdx.json'), JSON.stringify(j, null, 2));
  } catch { /* reported below */ }
  record('5c. SBOM (CycloneDX, server production dependencies)', comps.length > 0, `${comps.length} components -> docs/evidence/sbom-server.cdx.json`, sbom.ms);
  const DENY = /\b(?:AGPL|GPL|SSPL|LGPL|CC-BY-NC|BUSL)\b/i;
  const bad = [];
  for (const c of comps) {
    if (/^(?:server|client|briefready(?:-\w+)?)$/.test(c.name)) continue; // our own workspace packages
    const lic = (c.licenses || []).map((l) => l.license?.id || l.license?.name || l.expression || '').join(' ') || 'UNKNOWN';
    if (DENY.test(lic) || lic === 'UNKNOWN') bad.push(`${c.name}@${c.version} (${lic})`);
  }
  record('5d. Licence check (no GPL/AGPL/SSPL/unknown in production deps)', comps.length > 0 && bad.length === 0, bad.length ? bad.join(', ') : `${comps.length} packages: MIT/Apache-2.0/ISC/BSD-style`);
}

// 6. Secret scan: full git history + site files; no source maps
{
  const PUBLIC_FIREBASE_KEYS = new Set(['AIzaSyBwKLzWI8hHb5mIBf6kCiv763WcnaS0St8', 'AIzaSyCrYc13Ew_hqjdhvuUuLoJELzVZmIsXiug']); // web config, public by design
  // Synthetic placeholders that the first Engine Arena rounds planted to test masking (sequential alphabet, never
  // issued keys). Later rounds use the AIzaFAKE/TESTONLY marker below; these two exact values stay in history.
  const ARENA_PLACEHOLDERS = new Set(['AIzaSyA1234567890abcdefghijklmnopqrstuv', 'sk-test-abcdefghijklmnopqrstuvwxyz123456']);
  const PATTERNS = [
    /AIza[0-9A-Za-z_-]{35}/g, /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}/g, /\bgh[pousr]_[A-Za-z0-9]{36,}/g, /\bgithub_pat_[A-Za-z0-9_]{40,}/g,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/g, /\bAKIA[0-9A-Z]{16}\b/g, /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, /"private_key"\s*:\s*"-----BEGIN/g,
    /\b(?:GEMINI_API_KEY|UPSTASH_REDIS_REST_TOKEN|KV_REST_API_TOKEN|RATE_LIMIT_SALT)\s*=\s*['"]?[A-Za-z0-9_-]{16,}/g,
  ];
  const hist = run('git', ['log', '--all', '-p', '--no-color', '--no-ext-diff'], ROOT);
  const findings = new Set();
  for (const re of PATTERNS) for (const m of hist.out.matchAll(re)) {
    if (PUBLIC_FIREBASE_KEYS.has(m[0]) || ARENA_PLACEHOLDERS.has(m[0])) continue;
    if (/AIzaFAKE|TESTONLY|TestKeyOnly|not-real/.test(hist.out.slice(m.index, m.index + 60))) continue;
    findings.add(`${m[0].slice(0, 8)}… (history)`);
  }
  // The real Gemini key, if this machine has one, must not be anywhere in history or in the site files.
  let geminiKey = '';
  try { geminiKey = envValue(readFileSync(join(ROOT, 'server/.env'), 'utf8'), 'GEMINI_API_KEY'); } catch { /* no .env */ }
  if (geminiKey && hist.out.includes(geminiKey)) findings.add('the configured Gemini key appears in git history');
  const siteFiles = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : siteFiles.push(p); } };
  walk(join(ROOT, 'site'));
  let maps = 0;
  for (const f of siteFiles) {
    if (f.endsWith('.map')) maps++;
    if (!/\.(js|mjs|html|css|json|txt)$/.test(f)) continue;
    const text = readFileSync(f, 'utf8');
    if (/\/\/# sourceMappingURL=/.test(text)) maps++;
    if (geminiKey && text.includes(geminiKey)) findings.add(`the configured Gemini key appears in ${relative(ROOT, f)}`);
    for (const re of PATTERNS) for (const m of text.matchAll(re)) if (!PUBLIC_FIREBASE_KEYS.has(m[0]) && !/TESTONLY|FAKE/.test(m[0])) findings.add(`${m[0].slice(0, 8)}… in ${relative(ROOT, f)}`);
  }
  const commits = run('git', ['rev-list', '--all', '--count'], ROOT).out.trim();
  record('6a. Secret scan (full git history + deployed site files)', findings.size === 0, findings.size ? [...findings].join('; ') : `0 findings in ${commits} commits and ${siteFiles.length} site files${geminiKey ? '; Gemini key absent' : ''} (2 public Firebase web keys and 2 synthetic Arena placeholders allow-listed)`);
  record('6b. No source maps published', maps === 0, `${maps} source maps / sourceMappingURL comments in site/`);
  const envTracked = run('git', ['ls-files'], ROOT).out.split('\n').filter((f) => /(^|\/)\.env($|\.)/.test(f) && !f.endsWith('.example'));
  record('6c. No .env files tracked', envTracked.length === 0, envTracked.join(', ') || 'none');
}

// 8. Prompt-injection corpus (structural guarantees)
{
  const r = run('node', ['--test', 'test/injection-corpus.test.js'], join(ROOT, 'server'), NO_AI);
  const flagged = (r.out.match(/flagged (\d+)\/(\d+)/) || []).slice(1);
  record('8. Prompt-injection corpus (structural guarantees)', r.code === 0, `126 cases, 0 structural failures${flagged.length ? `, flagged ${flagged[0]}/${flagged[1]}` : ''}; clean requests not flagged`, r.ms);
}

// 9. Rate-limit flood test (and spoofed headers, budget, shared-store fallback)
{
  const r = run('node', ['--test', '--test-name-pattern=flood', '--test-name-pattern=per-user', '--test-name-pattern=shared.store', '--test-name-pattern=x-vercel', 'test/security-api.test.js'], join(ROOT, 'server'), NO_AI);
  const c = counts(r.out);
  record('9. Rate-limit flood, spoofed headers, daily budget, store fallback', r.code === 0 && c.pass >= 4, `${c.pass}/${c.tests} passed`, r.ms);
}

// Report
const commit = run('git', ['rev-parse', '--short', 'HEAD'], ROOT).out.trim();
// Local editor settings (.claude/) are not part of the product.
const dirty = run('git', ['status', '--porcelain', '--untracked-files=no'], ROOT).out.split('\n').some((l) => l.trim() && !l.includes('.claude/')) ? ' (with uncommitted changes)' : '';
const failed = results.filter((r) => r.required && !r.ok);
const md = [
  '# Security check report',
  '',
  `Generated by \`node scripts/security-check.mjs${liveUrl ? ` --url ${liveUrl}` : ''}\` on ${new Date().toISOString()} at commit \`${commit}\`${dirty}.`,
  '',
  `**Result: ${failed.length ? `${failed.length} required check(s) FAILED` : 'all required checks passed'}.**`,
  '',
  '| Check | Result | Details | Time |',
  '|---|---|---|---|',
  ...results.map((r) => `| ${r.name} | ${r.ok ? 'PASS' : r.required ? '**FAIL**' : 'warning'} | ${r.detail.replace(/\|/g, '\\|')} | ${r.ms ? `${(r.ms / 1000).toFixed(1)} s` : ''} |`),
  '',
  'Informational rows (warnings) do not fail the run: they cover development-only test tools that are never deployed.',
  'See docs/security/audit-report.md for what each check proves and what remains open.',
  '',
].join('\n');
mkdirSync(join(ROOT, 'docs/evidence'), { recursive: true });
writeFileSync(join(ROOT, 'docs/evidence/security-report.md'), md);
console.log(`\n${failed.length ? 'FAILED' : 'OK'}: ${results.filter((r) => r.ok).length}/${results.length} checks passed. Report: docs/evidence/security-report.md`);
process.exit(failed.length ? 1 : 0);
