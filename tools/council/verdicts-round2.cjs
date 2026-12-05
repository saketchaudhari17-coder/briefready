// Round 2: the council re-checked every fix (53 verified, 4 reopened, 4 new) and the judges re-ran 100 tests
// (83 of 86 passed where the AI answered; 14 skipped when the free-tier quota ran out). Everything raised is fixed here.
// Usage: node tools/council/verdicts-round2.cjs
const { execFileSync } = require('child_process');
const path = require('path');
const note = (...args) => execFileSync(process.execPath, [path.join(__dirname, 'note.cjs'), ...args], { stdio: 'ignore' });

note('phase', '5');
note('log', 'Round 2 verdict: council 53 verified, 4 reopened, 4 new. Judges: 83 of 86 live runs passed, 3 failed, 14 skipped (AI quota). All accepted.', 'Chair');

const fixed = {
  D3: 'Stage 4 print keeps only the path to the brief (display: none on everything else), so no blank pages. council-fixes.js beforeprint, council-fixes.css.',
  F3: '/extract now uses the same 58 s limit as an analysis (routes/analyze.js), inside the platform limit.',
  E1: 'Lens rules: Hinglish "bhej dunga", "hum denge" = client responsibility; "nahi chahiye", "abhi nahi" = exclusion (lenses.js).',
  U7: 'Bundle patch: Clarify shows its number and open count, and the green check only when nothing there is open.',
  'R2-A1': 'Budget figures are money only (currency sign or amount word); dates and counts are ignored; "total" no longer signals a conflict.',
  'R2-A2': '"like Brand" needs a thing or look word before it; "quick question/look/links" and "pop up" excluded.',
  'R2-E1': 'Money ranges ("20000-30000") and numbers next to currency or budget words are not masked as phone numbers.',
  'R2-U1': 'Only the hint message is a live region (read once); the running count is aria-hidden.',
};
for (const [id, why] of Object.entries(fixed)) note('status', id, 'fixed', why);

const judgeFindings = [
  { id: 'T7', title: 'The AI reported "too much scope for the budget or deadline" as a contradiction, holding clearly stated points open', severity: 'medium', detail: 'J1-03 ("e-commerce site like Amazon" vs "end of month"), J10-04 (fixed budget vs "merch store if possible").', fix: 'Lens rule: a scope that seems too large for the budget or deadline is not a contradiction; the risk goes into the questions.' },
  { id: 'T8', title: 'Content the client supplies left "Client responsibilities" empty', severity: 'medium', detail: 'J5-06: "Our marketing team will write all page content" was filed as content only.', fix: 'brief.js: confirmed content the client says they supply is also listed under Client responsibilities.' },
  { id: 'T9', title: 'A point that is only a vague word was shown as both Confirmed and Unclear', severity: 'medium', detail: 'J3-06: "professional" confirmed as "Professional style" and also flagged by the vague-word check; the overview kept it untagged.', fix: 'The vague-word check turns that point itself Unclear instead of adding a duplicate. "like a Travis Scott video" now matched.' },
  { id: 'T10', title: 'Harness counted the labelled quick check (AI out of quota) as engine failures', severity: 'low', detail: '14 runs in round 2 got the quick check because the free-tier key ran out of quota; the harness judged them as AI results.', fix: 'run.mjs retries such runs, then records them as skipped and checks only the quick check\'s own promises (labelled, nothing confirmed, original text kept).' },
];
for (const f of judgeFindings) {
  note('finding', JSON.stringify({ id: f.id, panel: 'judges', title: f.title, severity: f.severity, detail: f.detail, fix: f.fix, seats: [], votes: { for: 10, against: 0 } }));
  note('status', f.id, 'fixed', f.fix);
}
note('log', 'Phase 5 (round 2): 8 council items and 4 judge findings fixed. Engine tests: 79 pass.', 'Chair');
note('phase', '6');
note('round', '3');
note('log', 'Round 3: judges re-run all 100 tests on the final engine once the AI quota allows; council re-checks the round-2 fixes.', 'Clerk');
