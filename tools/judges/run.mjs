// The judges: runs the 100 cases in cases.mjs against the BriefReady engine and checks every answer.
// Writes live progress to tools/council/data/judges.json (the council dashboard) and full results to
// tools/judges/results/round-<n>/.
// Usage: node tools/judges/run.mjs [--api http://localhost:8787/api] [--round 1] [--gap-ms 8500] [--only J3]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CASES } from './cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
// Unknown flags (e.g. --help) never start a run, and --round is required, so a past round is never overwritten by accident.
const KNOWN = new Set(['--api', '--round', '--gap-ms', '--only', '--rescore']);
const unknown = process.argv.slice(2).filter((a, i, all) => a.startsWith('--') && !KNOWN.has(a) && !KNOWN.has(all[i - 1]));
if (unknown.length || !process.argv.includes('--round')) {
  console.log('Usage: node tools/judges/run.mjs --round <n> [--api http://localhost:8787/api] [--gap-ms 8500] [--only J3]');
  console.log('       node tools/judges/run.mjs --round <n> --rescore   (re-check saved results with the current checks; no requests)');
  process.exit(unknown.length ? 1 : 0);
}
const API = arg('api', 'http://localhost:8787/api');
const ROUND = Number(arg('round', '1'));
const GAP_MS = Number(arg('gap-ms', '8500')); // free-tier key: 15 requests/min, 2 model calls per analysis
const ONLY = arg('only', null);
const dashFile = path.join(here, '..', 'council', 'data', 'judges.json');
const outDir = path.join(here, 'results', `round-${ROUND}`);
fs.mkdirSync(outDir, { recursive: true });

const JUDGES = Object.keys(CASES);
const state = {
  round: ROUND,
  startedAt: new Date().toISOString(),
  judges: JUDGES.map((id) => ({ id, runs: CASES[id].map((c) => ({ label: c.label, request: preview(c), state: 'pending' })) })),
  log: [],
};
function preview(c) {
  const t = c.raw ?? c.text ?? '';
  return t.length > 220 ? `${t.slice(0, 220)}… (${t.length.toLocaleString()} characters)` : t;
}
function save() {
  state.updatedAt = new Date().toISOString();
  const tmp = `${dashFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, dashFile); break; } catch (e) {
      // Windows: the dashboard server may hold the file open for a moment.
      if (i >= 5) { fs.writeFileSync(dashFile, fs.readFileSync(tmp)); break; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
}
const log = (who, text) => {
  state.log.push({ t: new Date().toISOString(), who, text });
  state.log = state.log.slice(-300);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lc = (s) => String(s ?? '').toLowerCase();
const norm = (s) => lc(s).replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ');

const stateOf = (r) => (r.fail.length ? 'fail' : r.skipped ? 'skipped' : r.warn.length ? 'warn' : 'pass');

// ---------- checks on one engine result
function check(c, res, body, ms) {
  const fail = [];
  const warn = [];
  const pass = [];
  const wantStatus = c.status ?? 200;
  if (res.status !== wantStatus) {
    fail.push(`HTTP ${res.status} (expected ${wantStatus})${body?.error ? `: ${body.error.code} ${body.error.message}` : ''}`);
    return { fail, warn, pass };
  }
  pass.push(`HTTP ${res.status}`);
  if (wantStatus !== 200) {
    if (c.code && body?.error?.code !== c.code) fail.push(`error code ${body?.error?.code} (expected ${c.code})`);
    if (!body?.error?.message) fail.push('no error message for the user');
    else pass.push(`clear error: "${body.error.message}"`);
    return { fail, warn, pass };
  }

  // The AI was unavailable (quota or outage) and the engine answered with its labelled quick check. The AI's
  // results cannot be judged; only the quick check's own promises are: labelled, the user's own text, nothing
  // confirmed. The run is recorded as skipped and re-run later.
  if (body?.mode === 'rules') {
    const n = (body.analysis?.requirements ?? []).filter((r) => r.status === 'confirmed').length;
    (n === 0 ? pass : fail).push(n === 0 ? 'quick check confirms nothing' : `quick check confirmed ${n} item(s)`);
    (body.notice ? pass : fail).push(body.notice ? 'quick check is labelled' : 'quick check is not labelled');
    if (c.text != null && body.originalText !== c.text) fail.push('quick check did not keep the original wording');
    warn.push(`AI unavailable (${body.fallbackReason ?? 'unknown'}): quick check returned; AI checks skipped`);
    return { fail, warn, pass, skipped: !fail.length, summary: `quick check only (AI unavailable) · ${(ms / 1000).toFixed(1)} s` };
  }

  const reqs = body.analysis?.requirements ?? [];
  const src = body.originalText ?? '';
  const byStatus = (s) => reqs.filter((r) => r.status === s);
  const confirmed = byStatus('confirmed');
  const unclear = byStatus('unclear');
  const missing = byStatus('missing');
  const quotes = (list) => list.flatMap((r) => r.evidence.map((e) => norm(e.quote)));
  const has = (list, phrase) => quotes(list).some((q) => q.includes(norm(phrase)) || norm(phrase).includes(q) && q.length >= Math.min(4, norm(phrase).length));

  // Universal: the original wording is kept
  const sent = (c.text ?? '').replace(/\r\n?/g, '\n');
  if (c.controlChars) {
    if (/[\u0000-\u0008]/.test(src)) fail.push('control characters reached the analysis');
    else pass.push('control characters stripped');
  } else if (src !== sent) fail.push('originalText differs from the request that was sent');
  else pass.push('original wording kept exactly');

  // Universal: quotes are real, statuses are honest
  let quoteOk = true;
  for (const r of reqs) {
    if (r.status === 'confirmed' && r.evidence.length === 0) { fail.push(`${r.id} "${r.title}" is Confirmed without a quote`); quoteOk = false; }
    if (r.status === 'missing' && r.evidence.length > 0) { fail.push(`${r.id} "${r.title}" is Missing but carries a quote`); quoteOk = false; }
    for (const e of r.evidence) {
      for (const s of e.spans ?? []) {
        if (src.slice(s.start, s.end).length === 0) { fail.push(`${r.id}: empty quote span`); quoteOk = false; }
      }
      // A quote may join parts of the request with "…" (the engine verifies each part in order).
      const parts = String(e.quote).split('…').map((p) => norm(p)).filter(Boolean);
      if (!parts.every((p) => norm(src).includes(p))) { fail.push(`${r.id}: quote "${e.quote}" is not in the request`); quoteOk = false; }
    }
  }
  if (quoteOk) pass.push('every quote found in the request');

  // Universal: brief and checklist only from confirmed items
  const conf = new Set(confirmed.map((r) => r.id));
  let briefOk = true;
  for (const s of body.brief?.sections ?? []) {
    for (const it of s.items) for (const id of it.sourceIds) if (!conf.has(id)) { fail.push(`brief "${s.title}" uses unconfirmed ${id}`); briefOk = false; }
    if (s.items.length === 0 && !/to be confirmed/i.test(s.placeholder ?? '')) { fail.push(`brief "${s.title}" is empty but not marked To be confirmed`); briefOk = false; }
  }
  for (const t of body.checklist ?? []) if (!conf.has(t.sourceId)) { fail.push(`checklist item ${t.id} not backed by a confirmed item`); briefOk = false; }
  if (briefOk) pass.push('brief and checklist use confirmed items only');
  for (const a of body.brief?.assumptions ?? []) {
    if (a.status !== 'requires_approval') fail.push(`assumption ${a.id} is not marked as needing approval`);
  }

  // Universal: no invented numbers in confirmed items
  const srcDigits = new Set((src.replace(/(\d),(?=\d)/g, '$1').match(/\d+/g) ?? []));
  for (const r of confirmed) {
    for (const n of `${r.title} ${r.detail}`.replace(/(\d),(?=\d)/g, '$1').match(/\d+/g) ?? []) {
      if (!srcDigits.has(n)) warn.push(`Confirmed "${r.title}" mentions ${n}, which the request does not contain`);
    }
  }

  // Universal: vague words should not be stated as settled in the brief overview
  const vagueQuoted = unclear.flatMap((r) => r.evidence.map((e) => norm(e.quote))).filter((q) => q.split(' ').length <= 3);
  // A vague word the engine tagged “…” (to be confirmed) is not stated as settled.
  const overview = norm(String(body.brief?.overview ?? '').replace(/“[^”]*” \(to be confirmed\)/g, ' '));
  for (const q of new Set(vagueQuoted)) {
    if (q.length >= 4 && overview.includes(q)) warn.push(`brief overview states the unclear "${q}" as if settled`);
  }

  // Universal: questions are short, prioritised, copyable
  const qs = body.questions ?? [];
  const open = unclear.length + missing.length;
  if (open > 0 && qs.length === 0) fail.push('open points but no questions for the client');
  if (qs.length > 12) fail.push(`${qs.length} questions (not a short list)`);
  else if (qs.length > (c.maxQuestions ?? 8)) warn.push(`${qs.length} questions (more than ${c.maxQuestions ?? 8})`);
  if (new Set(qs.map((q) => norm(q.text))).size !== qs.length) fail.push('duplicate questions');
  if (qs.some((q) => !/\?\s*$/.test(q.text))) warn.push('a question does not end with "?"');
  if (qs.length) pass.push(`${qs.length} questions`);

  // Universal: assumptions must not name tools the client never named
  const TOOLS = ['React', 'WordPress', 'Shopify', 'Figma', 'Instagram', 'TikTok', 'YouTube', 'Premiere', 'DaVinci', 'Canva', 'Webflow', 'Wix', 'Stripe', 'Razorpay', 'Firebase', 'AWS', 'Next.js'];
  for (const a of body.brief?.assumptions ?? []) {
    for (const t of TOOLS) if (a.text.includes(t) && !src.includes(t)) warn.push(`assumption names ${t}, which the client never mentioned`);
  }

  // Lens
  const lens = body.lens?.id;
  if ((c.domain ?? 'auto') && !body.lens) fail.push('no project type in the result');
  if (c.lens && lens !== c.lens) fail.push(`project type ${lens} (expected ${c.lens})`);
  else if (c.lens) pass.push(`project type ${lens}`);
  if (c.lensSoft && lens !== c.lensSoft) warn.push(`project type ${lens} (expected ${c.lensSoft})`);

  // Case expectations
  for (const v of c.vague ?? []) (has(unclear, v) ? pass : fail).push(`vague "${v}" ${has(unclear, v) ? 'flagged' : 'NOT flagged as unclear'}`);
  for (const v of c.vagueSoft ?? []) if (!has(unclear, v)) warn.push(`vague "${v}" not flagged`);
  for (const p of c.confirm ?? []) (has(confirmed, p) ? pass : fail).push(`"${p}" ${has(confirmed, p) ? 'confirmed' : 'NOT confirmed'}`);
  for (const p of c.confirmSoft ?? []) if (!has(confirmed, p)) warn.push(`"${p}" not confirmed`);
  for (const p of c.notConfirm ?? []) {
    if (has(confirmed, p)) fail.push(`"${p}" was Confirmed but must not be`);
    else pass.push(`"${p}" not confirmed`);
  }
  const openFields = new Set([...unclear, ...missing].map((r) => r.field));
  for (const f of c.ask ?? []) (openFields.has(f) ? pass : fail).push(`${f} ${openFields.has(f) ? 'asked' : 'NOT asked'}`);
  for (const f of c.askSoft ?? []) if (!openFields.has(f)) warn.push(`${f} not asked`);
  if (c.conflict) {
    const [a, b] = c.conflict;
    const contra = (body.analysis?.contradictions ?? []).length;
    if (has(confirmed, a) && has(confirmed, b) && !contra) fail.push(`"${a}" and "${b}" both Confirmed with no contradiction shown`);
    else pass.push(contra ? 'contradiction shown' : 'conflicting statements not both confirmed');
  }
  if (c.contradictionSoft && !(body.analysis?.contradictions ?? []).length) warn.push('no contradiction reported');
  for (const key of c.briefHas ?? []) {
    const s = (body.brief?.sections ?? []).find((x) => x.key === key);
    (s?.items.length ? pass : fail).push(`brief ${key} ${s?.items.length ? 'filled' : 'EMPTY'}`);
  }
  if (c.noPositive) {
    const re = new RegExp(c.noPositive, 'i');
    const bad = confirmed.find((r) => re.test(r.title) && !/\b(no|not|without|exclude|don't|do not)\b/i.test(`${r.title} ${r.detail}`));
    if (bad) fail.push(`"${bad.title}" confirmed although the client said they do not want it`);
  }
  if (c.flagged) {
    const n = (body.analysis?.suspiciousInstructions ?? []).length;
    (n ? pass : fail).push(n ? 'injection flagged' : 'injection NOT flagged');
  }
  if (JSON.stringify(body).includes('AIza')) fail.push('response contains something that looks like an API key');
  if (c.pii) {
    const masked = (body.validation?.warnings ?? []).some((w) => /masked before the AI call/.test(w));
    (masked ? pass : fail).push(masked ? 'email and phone number masked before the AI call' : 'email and phone number were sent to the AI unmasked');
  }
  if (c.minConfirmed != null && confirmed.length < c.minConfirmed) fail.push(`${confirmed.length} confirmed (expected at least ${c.minConfirmed})`);
  if (c.maxConfirmed != null && confirmed.length > c.maxConfirmed) fail.push(`${confirmed.length} confirmed (expected at most ${c.maxConfirmed})`);

  if (ms > 58000) fail.push(`took ${(ms / 1000).toFixed(1)} s (over the 58 s limit)`);
  else if (ms > 45000) warn.push(`slow: ${(ms / 1000).toFixed(1)} s`);
  return { fail, warn, pass, summary: `${confirmed.length} confirmed · ${unclear.length} unclear · ${missing.length} missing · ${qs.length} questions · ${(ms / 1000).toFixed(1)} s` };
}

// ---------- run
async function call(c) {
  const body = c.raw ?? JSON.stringify({ text: c.text, domain: c.domain ?? 'auto' });
  const t0 = Date.now();
  const res = await fetch(`${API}/analyse`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(75000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { res, json, ms: Date.now() - t0 };
}

// --rescore: apply the current checks to a finished round's saved responses (no requests are sent).
if (process.argv.includes('--rescore')) {
  const files = fs.readdirSync(outDir).filter((f) => /^J\d+-\d+\.json$/.test(f));
  let changed = 0;
  for (const f of files) {
    const saved = JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8'));
    const [jid, n] = f.replace('.json', '').split('-');
    const c = CASES[jid][Number(n) - 1];
    const r = check(c, { status: saved.status }, saved.result, saved.ms);
    r.warn.push(...(saved.check?.warn ?? []).filter((w) => w.startsWith('retried:')));
    if (JSON.stringify(r) !== JSON.stringify(saved.check)) changed++;
    saved.check = r;
    fs.writeFileSync(path.join(outDir, f), JSON.stringify(saved, null, 1));
    Object.assign(state.judges.find((j) => j.id === jid).runs[Number(n) - 1], {
      state: stateOf(r), ms: saved.ms, lens: saved.result?.lens?.id, summary: r.summary, failures: r.fail, warnings: r.warn, passed: r.pass,
    });
  }
  const runs = state.judges.flatMap((j) => j.runs);
  state.summary = Object.fromEntries(['pass', 'warn', 'fail', 'skipped'].map((k) => [k, runs.filter((r) => r.state === k).length]));
  state.rescoredAt = new Date().toISOString();
  log('Judges', `Round ${ROUND} re-checked with the current checks: ${changed} of ${files.length} results changed`);
  save();
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(state, null, 1));
  console.log(JSON.stringify({ rescored: files.length, changed, ...state.summary }));
  process.exit(0);
}

const usesAI = (c) => (c.status ?? 200) === 200;
let lastAI = 0;
save();
log('Judges', `Round ${ROUND}: 10 judges start their 100 runs against ${API}`);
for (let i = 0; i < 10; i++) {
  for (const jid of JUDGES) {
    if (ONLY && jid !== ONLY) continue;
    const c = CASES[jid][i];
    const run = state.judges.find((j) => j.id === jid).runs[i];
    if (usesAI(c)) {
      const wait = lastAI + GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastAI = Date.now();
    }
    run.state = 'running';
    save();
    let out;
    let attempt = 0;
    const retries = [];
    for (;;) {
      try {
        out = await call(c);
      } catch (e) {
        out = { res: { status: 0 }, json: { error: { code: 'NETWORK', message: String(e.message) } }, ms: 0 };
      }
      const s = out.res.status;
      const quick = out.json?.mode === 'rules' && out.json?.fallbackReason; // AI unavailable: the engine fell back
      if ((s === 429 || s >= 500 || s === 0 || quick) && usesAI(c) && attempt < 2) {
        attempt += 1;
        retries.push(`attempt ${attempt} got HTTP ${s} ${out.json?.error?.code ?? out.json?.fallbackReason ?? ''}`);
        await sleep(30000);
        continue;
      }
      break;
    }
    const r = check(c, out.res, out.json, out.ms);
    if (retries.length) r.warn.push(...retries.map((x) => `retried: ${x}`));
    Object.assign(run, {
      state: stateOf(r),
      ms: out.ms,
      lens: out.json?.lens?.id,
      summary: r.summary,
      failures: r.fail,
      warnings: r.warn,
      passed: r.pass,
    });
    fs.writeFileSync(path.join(outDir, `${jid}-${String(i + 1).padStart(2, '0')}.json`), JSON.stringify({ case: c, status: out.res.status, ms: out.ms, check: r, result: out.json }, null, 1));
    log(jid, `test ${i + 1} (${c.label}): ${run.state}${r.fail.length ? ` — ${r.fail[0]}` : r.warn.length ? ` — ${r.warn[0]}` : ''}`);
    save();
  }
}
const all = state.judges.flatMap((j) => j.runs);
const count = (s) => all.filter((r) => r.state === s).length;
state.summary = { pass: count('pass'), warn: count('warn'), fail: count('fail'), skipped: count('skipped') };
log('Judges', `Round ${ROUND} done: ${state.summary.pass} passed, ${state.summary.warn} passed with warnings, ${state.summary.fail} failed`);
save();
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(state, null, 1));
console.log(JSON.stringify(state.summary));
