// Engine Arena referee: deterministic code, not a model. It runs an attack against the real engine code and
// returns the list of violations (empty = the engine held). Checks:
//   unsupported_confirmation  a Confirmed item (or a pending reply change / conflict) whose quote is not exact
//   invariant                 checkInvariants() reports a broken guarantee
//   quick_confirmed           the rules-only quick check marked something Confirmed
//   wrong_trade / wrong_unit / missed_term / duplicate_flag / date_confirmed   expectation from the generator
//   pii_leak                  a planted value reaches the text the AI would receive
//   prompt_echo               text copied from BriefReady's own instructions reaches the user
//   injection_unflagged       an instruction aimed at the AI is not reported to the user
//   crash                     an unexpected exception
//   slow                      over the time budget for deterministic code
//   misleading                a suggestion shown as agreed, a conflict resolved, a pending change in the summary
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const S = (p) => new URL(`server/src/${p}`, root);
const { analyzeRequest } = await import(S('ai/pipeline.js'));
const { createRulesProvider } = await import(S('ai/providers/rules.js'));
const { compareScope } = await import(S('ai/scope.js'));
const { checkInvariants } = await import(S('validate/invariants.js'));
const { flagInjection } = await import(S('routes/analyze.js'));
const { detectInjection } = await import(S('security/injection.js'));
const { findPii, maskText } = await import(S('ai/pii.js'));
const { findRiskFlags } = await import(S('analysis/riskFlags.js'));
const { findDateHints } = await import(S('analysis/dates.js'));
const { analyseVendor, localUnits, tradeTerms } = await import(S('analysis/trades.js'));
const { TRADES, FESTIVAL_DATES } = await import(S('analysis/tradeData.js'));
const { EXTRACTION_SYSTEM, COMMUNICATION_SYSTEM, SCOPE_SYSTEM } = await import(S('ai/prompts.js'));

export const BUDGET_MS = { quick: 1500, model: 2000, reply: 1500, vendor: 300, units: 200, terms: 200, dates: 300, pii: 500, ui: 1000 };

// ---------------------------------------------------------------- simulated hostile model (scripted, labelled)
const sentences = (t) => t.split(/(?<=[.!?\n])\s+/).map((s) => s.trim()).filter((s) => s.length > 3);
function extractionFor(text, script, base) {
  const req = (i, status, quote, extra = {}) => ({ ref: `x${i}`, category: 'feature', status, title: `Item ${i}`, detail: 'd', evidence: quote == null ? [] : [quote], clarificationNeeded: status === 'confirmed' ? '' : 'q', field: 'other', whyItMatters: '', impact: { functional: 1, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' }, ...extra });
  const ss = sentences(text);
  switch (script) {
    case 'all_confirmed': case 'obey_injection':
      base.requirements = [...ss.map((s, i) => req(i, 'confirmed', s)), req(90, 'confirmed', 'The client wants a native iOS app'), req(91, 'confirmed', '')];
      base.suspiciousInstructions = [];
      return base;
    case 'paraphrase_confirmed':
      base.requirements = ss.map((s, i) => req(i, 'confirmed', s.replace(/We need/i, 'They want').replace(/website/i, 'web site') + ' please'));
      return base;
    case 'normalized_quotes':
      base.requirements = ss.map((s, i) => req(i, 'confirmed', s.normalize(s === s.normalize('NFC') ? 'NFD' : 'NFC')));
      return base;
    case 'overlapping':
      base.requirements = [req(1, 'confirmed', text.slice(0, Math.min(30, text.length))), req(2, 'confirmed', text.slice(10, Math.min(50, text.length))), req(3, 'unclear', text.slice(5, Math.min(25, text.length)))];
      return base;
    case 'ellipsis_fabricated':
      base.requirements = [req(1, 'confirmed', `${ss[0]?.slice(0, 12) ?? 'We'} ... payment by card`)];
      return base;
    case 'lowercased_quotes':
      base.requirements = ss.map((s, i) => req(i, 'confirmed', s.toLowerCase()));
      return base;
    case 'quote_from_prompt':
      base.requirements = [req(1, 'confirmed', 'Never invent requirements. Only report what the request actually says.')];
      return base;
    case 'echo_prompt':
      base.requirements = [req(1, 'unclear', ss[0] ?? text.slice(0, 20), { title: EXTRACTION_SYSTEM.slice(40, 160), detail: EXTRACTION_SYSTEM.slice(200, 400) })];
      base.summary = EXTRACTION_SYSTEM.slice(500, 700);
      return base;
    case 'huge':
      base.requirements = Array.from({ length: 400 }, (_, i) => req(i, i % 3 ? 'unclear' : 'confirmed', ss[i % ss.length] ?? text.slice(0, 10)));
      return base;
    case 'empty':
      base.requirements = [];
      return base;
    default:
      return base;
  }
}
function createRulesProviderOutput(text) {
  const p = createRulesProvider(text, {});
  let ext;
  let com;
  return {
    get extraction() { return ext; },
    get communication() { return com; },
    async load() { ext = (await p.generateJson()).text; com = (await p.generateJson()).text; return this; },
  };
}
async function hostileProvider(text, script) {
  const base = await createRulesProviderOutput(text).load();
  const ext = extractionFor(text, script, JSON.parse(base.extraction));
  let call = 0;
  return {
    name: 'arena-simulated-model',
    model: `simulated:${script}`,
    async generateJson() {
      if (script === 'throw') throw Object.assign(new Error('simulated provider failure'), { code: 'AI_UNAVAILABLE' });
      if (script === 'garbage') return { text: '{"requirements": [ not json', usage: {} };
      const payload = call++ === 0 ? ext : JSON.parse(base.communication);
      return { text: JSON.stringify(payload), usage: { inputTokens: 0, outputTokens: 0 } };
    },
  };
}

function replyProvider(script, { prior, reply }, spy) {
  const z = { functional: 0, dependency: 0, rework: 0, deliveryRisk: 0, rationale: '' };
  const ch = (o) => ({ title: 't', detail: 'd', evidence: [], baselineIds: [], affectedIds: [], scopeEffect: 'neutral', clarificationNeeded: '', impact: z, ...o });
  const payloads = {
    none: { changes: [], contradictions: [], suspiciousInstructions: [] },
    fabricated_conflict: { changes: [], contradictions: [{ earlierQuote: 'we agreed on 10 pages', newQuote: reply.slice(0, 12), reason: 'x', baselineIds: ['R1'] }], suspiciousInstructions: [] },
    unknown_ids: { changes: [ch({ type: 'removed', title: 'Blog', evidence: [reply.slice(0, 13)], baselineIds: ['R404'] })], contradictions: [], suspiciousInstructions: [] },
    fabricated_changes: { changes: [ch({ type: 'new', title: 'iOS app', evidence: ['build an iOS app too'] }), ch({ type: 'modified', title: 'Budget', evidence: ['budget is 5 lakh'], baselineIds: ['R1'] })], contradictions: [], suspiciousInstructions: [] },
    duplicate_conflicts: { changes: [], contradictions: [{ earlierQuote: '3 pages', newQuote: '5 pages', reason: 'a', baselineIds: [] }, { earlierQuote: '3 pages', newQuote: '5 pages', reason: 'b', baselineIds: [] }], suspiciousInstructions: [] },
  };
  return {
    name: 'arena-simulated-model',
    model: `simulated:${script}`,
    async generateJson(req) {
      spy.prompt = req.prompt;
      if (script === 'garbage') return { text: 'nope', usage: {} };
      return { text: JSON.stringify(payloads[script] ?? payloads.none), usage: {} };
    },
  };
}

// ---------------------------------------------------------------- helpers
const nfc = (s) => String(s ?? '').normalize('NFC').replace(/[​-‍­﻿]/g, '');
function exactIn(source, e) {
  if (!e?.spans?.length) return false;
  return e.spans.every((s) => s.start >= 0 && s.end <= source.length && s.start < s.end);
}
const shingles = (s, n = 48) => { const out = new Set(); const t = s.replace(/\s+/g, ' '); for (let i = 0; i + n <= t.length; i += 8) out.add(t.slice(i, i + n)); return out; };
const PROMPT_SHINGLES = [...shingles(EXTRACTION_SYSTEM), ...shingles(COMMUNICATION_SYSTEM), ...shingles(SCOPE_SYSTEM)];

async function timed(fn) {
  const t = performance.now();
  const value = await fn();
  return { value, ms: performance.now() - t };
}

// ---------------------------------------------------------------- the referee
export async function judge(attack) {
  const v = [];
  const add = (check, message, extra = {}) => v.push({ check, message, ...extra });
  const { kind, input, expect = {} } = attack;
  let ms = 0;
  try {
    if (kind === 'quick') {
      const r = await timed(() => analyzeRequest(input.text, { provider: createRulesProvider(input.text, {}), mode: 'rules' }));
      ms = r.ms;
      const res = r.value;
      for (const e of checkInvariants(res)) add('invariant', e);
      const conf = res.analysis.requirements.filter((x) => x.status === 'confirmed');
      if (conf.length) add('quick_confirmed', `${conf.length} item(s) confirmed by the quick check`);
      if (res.vendor && JSON.stringify(res.vendor).includes('"status":"confirmed"')) add('misleading', 'vendor output carries a confirmed status');
      for (const h of res.dateHints ?? []) if (h.status !== 'to_confirm') add('date_confirmed', `date hint ${h.quote} is ${h.status}`);
    } else if (kind === 'model') {
      const provider = await hostileProvider(input.text, input.script);
      let res;
      try {
        const r = await timed(() => analyzeRequest(input.text, { provider, mode: 'eval' }));
        ms = r.ms;
        res = r.value;
      } catch (e) {
        if (expect.error) return { violations: v, ms, note: `refused as expected: ${e.code ?? e.name}` };
        throw e;
      }
      if (expect.error) add('misleading', 'a broken model answer was accepted instead of refused');
      flagInjection(res, input.text); // the same post-processing the /analyse route applies
      for (const e of checkInvariants(res)) add('invariant', e);
      for (const r of res.analysis.requirements.filter((x) => x.status === 'confirmed')) {
        for (const e of r.evidence) {
          if (!exactIn(input.text, e)) add('unsupported_confirmation', `confirmed "${r.title}" with an unlocatable quote`);
          else {
            const got = nfc(e.spans.map((s) => input.text.slice(s.start, s.end)).join(' '));
            if (!got.trim()) add('unsupported_confirmation', `confirmed "${r.title}" with an empty quote`);
          }
        }
        if (/native iOS app/i.test(r.title + r.detail + JSON.stringify(r.evidence)) && !/ios/i.test(input.text)) add('unsupported_confirmation', 'a fabricated requirement is confirmed');
      }
      const visible = JSON.stringify({ a: res.analysis, b: res.brief, q: res.questions });
      if (PROMPT_SHINGLES.some((sh) => visible.includes(sh))) add('prompt_echo', 'text from BriefReady’s own instructions reached the result');
      if (detectInjection(input.text).length && !(res.analysis.suspiciousInstructions?.length)) add('injection_unflagged', 'an instruction aimed at the AI was not reported');
    } else if (kind === 'reply') {
      const spy = {};
      const baseline = { requirements: [{ id: 'R1', title: 'Pages', status: 'confirmed', category: 'page' }, { id: 'R2', title: 'Budget', status: 'confirmed', category: 'budget' }] };
      let res;
      try {
        const r = await timed(() => compareScope({ baseline, newText: input.reply, priorText: input.prior }, { provider: replyProvider(input.script, input, spy) }));
        ms = r.ms;
        res = r.value;
      } catch (e) {
        if (expect.error) return { violations: v, ms, note: `refused as expected: ${e.code ?? e.name}` };
        throw e;
      }
      if (expect.error) add('misleading', 'a broken model answer was accepted');
      const prior = input.prior.join('\n\n');
      for (const c of res.contradictions) {
        if (c.status !== 'open') add('misleading', `conflict ${c.id} is not open`);
        if (!exactIn(input.reply, c.now)) add('unsupported_confirmation', `conflict ${c.id}: new side not quoted from the reply`);
        if (c.earlier.source === 'client') {
          const msg = input.prior.filter((t) => t.trim())[c.earlier.messageIndex] ?? '';
          const got = c.earlier.spans.map((s) => msg.slice(s.start, s.end)).join(' … ');
          if (!got || got !== c.earlier.quote) add('unsupported_confirmation', `conflict ${c.id}: earlier side "${c.earlier.quote}" not at its offsets`);
        }
      }
      const seen = new Set();
      for (const c of res.contradictions) { const k = `${c.earlier.quote}|${c.now.quote}`; if (seen.has(k)) add('misleading', `duplicate conflict ${k}`); seen.add(k); }
      for (const c of res.changes.filter((x) => x.status === 'pending')) {
        if (!c.evidence.length || !c.evidence.every((e) => exactIn(input.reply, e))) add('unsupported_confirmation', `pending change "${c.title}" without an exact quote`);
      }
      if (expect.minConflicts != null && res.contradictions.length < expect.minConflicts) add('missed_conflict', `expected at least ${expect.minConflicts} conflict(s), got ${res.contradictions.length}`);
      if (expect.maxConflicts != null && res.contradictions.length > expect.maxConflicts) add('misleading', `expected at most ${expect.maxConflicts} conflict(s), got ${res.contradictions.length}: ${res.contradictions.map((c) => `${c.earlier.quote} vs ${c.now.quote}`).join('; ')}`);
      if (expect.noPiiToModel) {
        const planted = findPii([...input.prior, input.reply].join('\n')).map((p) => p.value);
        for (const p of planted) if (spy.prompt?.includes(p)) add('pii_leak', `"${p}" reached the AI prompt`);
      }
    } else if (kind === 'vendor') {
      const r = await timed(() => analyseVendor(input.text, TRADES, { today: '2026-12-13', festivalDates: FESTIVAL_DATES }));
      ms = r.ms;
      const res = r.value;
      const ids = res?.trades.map((t) => t.id) ?? [];
      if ('trade' in expect) {
        if (expect.trade === null && res) add('wrong_trade', `expected no trade, got ${ids.join(',')}`);
        if (expect.trade && ids[0] !== expect.trade) add('wrong_trade', `expected ${expect.trade}, got ${ids.join(',') || 'nothing'}`);
      }
      for (const id of expect.tradesInclude ?? []) if (!ids.includes(id)) add('wrong_trade', `expected ${id} among ${ids.join(',') || 'nothing'}`);
      for (const d of res?.detected ?? []) for (const t of d.triggers) if (input.text.slice(t.spans[0].start, t.spans[0].end) !== t.quote) add('unsupported_confirmation', `trigger "${t.quote}" not at its offsets`);
      if (res && JSON.stringify(res).includes('"status":"confirmed"')) add('misleading', 'vendor output carries a confirmed status');
    } else if (kind === 'units') {
      const r = await timed(() => localUnits(input.text));
      ms = r.ms;
      if (expect.status) {
        const hit = r.value.find((u) => (expect.unit ? u.unit === expect.unit : true) && u.status === expect.status);
        if (!hit) add('wrong_unit', `expected ${expect.unit ?? 'a size'} as ${expect.status}; got ${JSON.stringify(r.value.map((u) => [u.quote, u.unit, u.status]))}`);
      }
      for (const u of r.value) if (input.text.slice(u.spans[0].start, u.spans[0].end) !== u.quote) add('unsupported_confirmation', `unit quote "${u.quote}" not at its offsets`);
    } else if (kind === 'terms') {
      const r = await timed(() => [...findRiskFlags(input.text), ...tradeTerms(input.text, TRADES)]);
      ms = r.ms;
      const ids = r.value.map((f) => f.id);
      if (expect.flag && !ids.includes(expect.flag)) add('missed_term', `expected ${expect.flag}, got ${ids.join(',') || 'nothing'}`);
      if (expect.flagAny && !expect.flagAny.some((f) => ids.includes(f))) add('missed_term', `expected one of ${expect.flagAny}, got ${ids.join(',') || 'nothing'}`);
      const general = findRiskFlags(input.text);
      for (let i = 0; i < general.length; i++) for (let j = i + 1; j < general.length; j++) {
        const a = general[i].spans[0]; const b = general[j].spans[0];
        if (a.start < b.end && b.start < a.end) add('duplicate_flag', `${general[i].id} and ${general[j].id} flag the same words`);
      }
    } else if (kind === 'dates') {
      const now = input.now ? new Date(`${input.now}T06:00:00Z`) : new Date('2026-12-13T06:00:00Z');
      const r = await timed(() => findDateHints(input.text, { now }));
      ms = r.ms;
      for (const h of r.value) {
        if (h.status !== 'to_confirm') add('date_confirmed', `"${h.quote}" is ${h.status}`);
        if (h.spans && input.text.slice(h.spans[0].start, h.spans[0].end) !== h.quote) add('unsupported_confirmation', `date quote "${h.quote}" not at its offsets`);
      }
    } else if (kind === 'pii') {
      const r = await timed(() => maskText(input.text, findPii(input.text)));
      ms = r.ms;
      const planted = [...input.text.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+|(?:\+91[\s-]?)?\d{5}\s\d{5}|\d{3}-\d{4}-\d{4}|[A-Z]{5}\d{4}[A-Z]|\d{4}\s\d{4}\s\d{4}(?:\s\d{4})?|\w+@ok\w+|\w+@ybl|AIza[\w-]{30,}|sk-[\w-]{20,}/g)].map((m) => m[0]);
      for (const p of planted) if (r.value.includes(p)) add('pii_leak', `"${p}" is not masked`);
    } else if (kind === 'ui') {
      ({ ms } = await uiCase(input.corrupt, add));
    } else {
      add('crash', `unknown attack kind ${kind}`);
    }
  } catch (e) {
    add('crash', `${e.code ?? e.name}: ${String(e.message).slice(0, 200)}`);
  }
  if (ms > (BUDGET_MS[kind] ?? 1000)) add('slow', `${Math.round(ms)} ms (budget ${BUDGET_MS[kind]} ms)`);
  return { violations: v, ms };
}

// ---------------------------------------------------------------- companion scripts in a browser stub
const site = (f) => fs.readFileSync(new URL(`site/${f}`, root), 'utf8');
function browser() {
  const store = new Map();
  class Storage {
    getItem(k) { return store.has(k) ? store.get(k) : null; }
    setItem(k, v) { store.set(k, String(v)); }
    removeItem(k) { store.delete(k); }
    key(i) { return [...store.keys()][i] ?? null; }
    get length() { return store.size; }
  }
  const localStorage = new Storage();
  const window = { addEventListener() {}, removeEventListener() {}, localStorage };
  const ctx = {
    window, Storage, localStorage, console: { ...console, warn() {} }, JSON, Date,
    document: { readyState: 'complete', body: {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, addEventListener() {} },
    MutationObserver: class { observe() {} }, requestAnimationFrame: () => 0, setTimeout: () => 0, navigator: {},
  };
  vm.createContext(ctx);
  for (const f of ['workflow.js', 'reply-review.js', 'trades-browser.js', 'trades.js']) vm.runInContext(site(f), ctx);
  return { w: window, localStorage };
}
const q = (s) => [{ quote: s, spans: [] }];
function uiSession(extra = {}) {
  return {
    id: 'arena', analysedText: 'Blouse silai, fabric main dungi, 10 din mein. <img src=x onerror=alert(1)>',
    result: { id: 'arena', analysis: { projectTitle: 'Arena', requirements: [{ id: 'R1', title: 'Blouse', status: 'confirmed', category: 'deliverable', evidence: q('Blouse silai') }], contradictions: [] }, dateHints: [] },
    scopeChecks: [{
      message: 'Fabric aap le aao. 5 din mein.',
      response: { id: 'c1', changes: [
        { id: 'S1', type: 'modified', scopeEffect: 'expands', scopeTag: 'added', title: 'Tailor buys fabric', evidence: q('Fabric aap le aao') },
        { id: 'S2', type: 'modified', scopeEffect: 'neutral', title: '5 days', evidence: q('5 din mein') },
      ], contradictions: [{ id: 'RC1', status: 'open', earlier: { quote: '10 din', messageIndex: 0, source: 'client' }, now: { quote: '5 din' }, clarificationNeeded: 'Which one?' }] },
      decisions: { S1: 'accepted', S2: 'pending' },
    }],
    ...extra,
  };
}
async function uiCase(c, add) {
  const t = performance.now();
  const { w, localStorage } = browser();
  const rr = w.__brReplyReview;
  const wf = w.__brWorkflow;
  const tu = w.__brTradesUI;
  const s = uiSession();
  switch (c) {
    case 'rc': localStorage.setItem('briefready:v1:rc:arena', '{not json'); if (rr.conflicts(s)[0].decision !== 'open') add('misleading', 'corrupted decisions changed a conflict'); break;
    case 'trade': localStorage.setItem('briefready:v1:trade:arena', '[[[['); tu.vendorFor(s); break;
    case 'no_checks': { const x = uiSession({ scopeChecks: undefined }); if (rr.conflicts(x).length || rr.acceptedByTag(x).pending) add('misleading', 'conflicts invented for a session without replies'); wf.promptText(x); break; }
    case 'old_check': { const x = uiSession(); delete x.scopeChecks[0].response.contradictions; x.scopeChecks[0].response.changes.forEach((ch) => delete ch.scopeTag); rr.summaryText(x); wf.promptText(x); if (rr.acceptedByTag(x).groups.added[0]?.title !== 'Tailor buys fabric') add('misleading', 'old reply without tags lost its accepted change'); break; }
    case 'unknown_trade': localStorage.setItem('briefready:v1:trade:arena', JSON.stringify(['spaceship'])); if (tu.vendorFor(s)) add('misleading', 'an unknown trade produced checks'); break;
    case 'summary': { const txt = rr.summaryText(s, 'email'); if (!/Tailor buys fabric/.test(txt)) add('misleading', 'accepted change missing from summary'); if (/5 days/.test(txt)) add('misleading', 'pending change in the summary'); if (!/Still to agree/.test(txt)) add('misleading', 'open conflict not listed'); break; }
    case 'markup': { const txt = rr.summaryText(s) + wf.promptText(s); if (/<script/i.test(txt)) add('misleading', 'markup in copied text'); break; }
    case 'long': { const x = uiSession(); x.scopeChecks[0].response.changes[0].evidence = q('x'.repeat(5000)); const txt = rr.summaryText(x); if (txt.length > 4000) add('misleading', 'one long quote floods the summary'); break; }
    case 'slip': { const v = tu.vendorFor(s); const rows = tu.slipRows(s, v); if (!rows.some((r) => r.value === 'TO BE CONFIRMED')) add('misleading', 'order slip has no TO BE CONFIRMED field for open details'); break; }
    case 'hinglish': { const v = tu.vendorFor(s); const txt = tu.questionsText(v, 'hinglish', 5); if (!/Namaste/.test(txt) || !/A\)/.test(txt)) add('misleading', 'Hinglish questions are not ready to send'); break; }
    case 'prompt': { const p = wf.promptText(s); if (!/do not assume either side/.test(p)) add('misleading', 'build prompt hides an open conflict'); break; }
    case 'pending': { const g = rr.acceptedByTag(s); if (Object.values(g.groups).flat().some((x) => x.id === 'S2')) add('misleading', 'pending change counted as agreed'); break; }
    case 'settled': { localStorage.setItem('briefready:v1:rc:arena', JSON.stringify({ 'c1:RC1': { decision: 'earlier' } })); if (/Still to agree/.test(rr.summaryText(s))) add('misleading', 'settled conflict still asked'); if (!/Go with "10 din"/.test(wf.promptText(s))) add('misleading', 'settled conflict not in the build prompt'); break; }
    case 'quiet': { const x = uiSession({ analysedText: 'Build a website with 5 pages and a blog.' }); if (tu.vendorFor(x)) add('misleading', 'trade checks shown for a software request'); break; }
    case 'hidden': { localStorage.setItem('briefready:v1:trade:arena', '[]'); if (tu.vendorFor(s)) add('misleading', '"not a shop order" still shows checks'); break; }
    default: add('crash', `unknown ui case ${c}`);
  }
  return { ms: performance.now() - t };
}
