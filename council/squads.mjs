// The 100 council squads, allocated by Round 3 rubric points (R1 25, R2 20, R3 20, R4 20, R5 15).
// A squad is a LOGICAL reviewer role: one lens, ten standard perspectives, run as a single structured pass by
// the Engineering Lead (the main agent) or by a read-only worker. They are not 1,000 independent AI agents.
// `node council/squads.mjs --init` writes council/state/squads.json and gates.json (only if they do not exist).
import fs from 'node:fs';
import path from 'node:path';
import { STATE, event } from './lib/log.mjs';

const R1 = [
  'Canonical feature inventory: code vs PDF vs site; every feature\'s real status',
  'Stage 1 · Understood (Confirmed / Unclear / Missing)',
  'Stage 2 · Clarify (questions, client replies, counter-replies)',
  'Stage 3 · Scope & Ideas (commitments vs optional ideas, Accept/Reject diffs)',
  'Stage 4 · Final Brief (assembly, TO BE CONFIRMED fields, Build Prompt)',
  'Quote verifier and exact character offsets',
  'Core invariants: no quote → no confirmation, contradiction guard, fail-closed checks',
  'Readiness score: math, transparency, honesty',
  'Input path: paste and built-in sample requests',
  'Input path: in-browser PDF / DOCX / PPTX / TXT readers',
  'Input path: media extract (/api/extract)',
  'Input path: voice dictation; speech synthesis',
  'Input path: .eml and Gmail read-only import',
  'Vendor workflow: trade detection, trade checks, Hinglish orders',
  'Live client preview drawer and Request Timeline',
  'History: save, reopen, rename, delete; persistence across reloads',
  'Share links /brief/#…',
  'Answer links /answer/#…',
  'Exports: Print-to-PDF; WhatsApp / Email / List copy formats',
  'Landing page → workspace handoff',
  'Security gaps from the PDF\'s open-gaps list',
  'Privacy controls: encrypted history, private mode, auto-lock, wipe everything',
  'Open ends: TODOs, dead buttons, placeholder text, dead code, missing sources',
  'Main-journey test coverage',
  '"Did you say so?": completeness of the known-limitations list',
];
const imp = (n) => ['definition of done from the exact wording', 'implementation completeness', 'edge cases and failure modes', 'before/after evidence', 'visible and discoverable to a judge', 'documented in PDF and README'].map((l) => `Improvement #${n}: ${l}`);
const R2 = ['Source of truth: verbatim Round 2 wording', 'Anti-substitution audit: scope-creep vs scope-swap', ...imp(1), ...imp(2), ...imp(3)];
const R3 = [
  'Bad input: empty, whitespace, emoji, numbers, gibberish, one word',
  'Length bounds at the real limits; huge pasted documents',
  'Languages and scripts: Hindi, Hinglish, Devanagari, RTL, curly quotes, zero-width',
  'Repeated attempts: double submit, retry, re-run, re-submit answer link',
  'Refresh mid-flow, back/forward, two tabs, deep links',
  'Empty states on every screen',
  'Loading and error states: clear, honest, recoverable',
  'AI failure: missing key, quota, delay, malformed JSON, time limit',
  'Dependency failure: Firestore, Firebase Auth, Gmail, permissions denied',
  'Network: offline, slow 3G, flaky, cold start',
  'Prompt-injection corpus',
  'XSS corpus and malicious files',
  'Rate limits and bursts; the message a throttled judge sees',
  'Race conditions: polling overlap, rapid re-submission, concurrent tabs',
  'Memory leaks and long sessions',
  'Consistency of AI output across repeated runs',
  'Evaluation harness: flaky cases and remaining failures',
  'Browser matrix: Chrome, Edge, Firefox, Safari; blockers and tracking protection',
  'Data persistence and migration',
  'Deployment reliability: live = repo, env vars, headers, health',
];
const R4 = [
  '5-second first impression',
  'No-walkthrough task test (simulated)',
  'Persona (simulated): freelancer in a hurry on a laptop',
  'Persona (simulated): tailor / print-shop owner on a basic Android phone',
  'Persona (simulated): student, small agency, creator',
  'Guest access: no login wall before value',
  'Real paste sources: WhatsApp, Word, Gmail, PDFs',
  'Mobile 320–430 px: touch targets, no sideways scroll',
  'Tablet to 4K; browser zoom 125 % and 200 %',
  'Keyboard navigation and visible focus',
  'Screen readers: labels, landmarks, live regions',
  'Contrast, colour-blind simulation, light and dark modes',
  'Reduced motion and the calm landing',
  'Microcopy: buttons, errors, empty states, privacy notes',
  'Visual hierarchy and consistency',
  'Landing experience and the move into the workspace',
  'Performance on weak devices: Lighthouse mobile, LCP / INP / CLS',
  'Time to first useful result; network waterfall; bundle size',
  'Privacy understandability',
  'Practical output: sendable WhatsApp reply, usable brief and order slip',
];
const R5 = [
  'README clean-machine run',
  'Environment setup: .env.example, keys, free tier vs paid, troubleshooting',
  'Architecture and implementation summary',
  'Complete feature list',
  'Testing details',
  'PDF vs live site',
  'PDF numbers traceable to docs/evidence/',
  'PDF layout and overclaiming',
  'Links open for judges',
  'Improvements section',
  'Known limitations document',
  'Roadmap credibility',
  'Code-level docs, licence, SECURITY.md, CONTRIBUTING',
  'Commit history, CHANGELOG, release tag readiness',
  'Judge-day pack: demo scripts, likely questions, backup plan',
];

export function roster() {
  const all = [];
  let n = 0;
  for (const [rubric, lenses] of [['R1', R1], ['R2', R2], ['R3', R3], ['R4', R4], ['R5', R5]]) {
    for (const lens of lenses) all.push({ id: `S-${String(++n).padStart(3, '0')}`, rubric, lens, status: 'not started', score: 0, filed: 0, verified: 0, round: 0 });
  }
  return all;
}

export const GATES = [
  ['security', 'No critical security vulnerability or data leak'],
  ['journeys', 'No broken main journey or dead core button'],
  ['confirmations', 'No false or unsupported confirmation'],
  ['improvements', 'Three Round 2 improvements delivered, or clearly labelled'],
  ['tests', 'All tests pass, production build succeeds, no console errors on main journeys'],
  ['claims', 'No unverified or wrong claim in the PDF, README or site'],
  ['readme', 'A stranger can run the project from the README'],
];

if (process.argv.includes('--init')) {
  const squadsFile = path.join(STATE, 'squads.json');
  const gatesFile = path.join(STATE, 'gates.json');
  if (!fs.existsSync(squadsFile)) {
    const r = roster();
    const counts = r.reduce((a, s) => ({ ...a, [s.rubric]: (a[s.rubric] ?? 0) + 1 }), {});
    if (r.length !== 100 || counts.R1 !== 25 || counts.R2 !== 20 || counts.R3 !== 20 || counts.R4 !== 20 || counts.R5 !== 15) throw new Error(`bad roster ${JSON.stringify(counts)}`);
    fs.writeFileSync(squadsFile, `${JSON.stringify(r, null, 2)}\n`);
    event({ phase: 'P0', actor: 'LEAD', type: 'note', summary: `Roster written: 100 squads (R1 25, R2 20, R3 20, R4 20, R5 15), all "not started"` });
  }
  if (!fs.existsSync(gatesFile)) {
    fs.writeFileSync(gatesFile, `${JSON.stringify(GATES.map(([key, label]) => ({ key, label, status: 'open', note: 'not checked yet', evidence: [] })), null, 2)}\n`);
  }
  for (const [f, v] of [['budget.json', { cap_usd: null, model_calls: 0, est_tokens: 0, est_cost_usd: 0, note: 'Model reasoning by the main agent is not metered per call from inside the session; counts here are calls to external AI APIs made by council scripts (Gemini), from the engine logs.' }], ['leaderboard.json', []]]) {
    if (!fs.existsSync(path.join(STATE, f))) fs.writeFileSync(path.join(STATE, f), `${JSON.stringify(v, null, 2)}\n`);
  }
  console.log('council state ready');
}
