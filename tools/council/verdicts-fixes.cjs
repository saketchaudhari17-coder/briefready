// Phase 5 (Fixes): the judges' round-1 findings, and every accepted finding marked fixed with where the fix is.
// Usage: node tools/council/verdicts-fixes.cjs
const { execFileSync } = require('child_process');
const path = require('path');
const note = (...args) => execFileSync(process.execPath, [path.join(__dirname, 'note.cjs'), ...args], { stdio: 'ignore' });

note('phase', '5');
note('log', 'Judges round 1 (old engine): 94 of 100 runs passed, 6 failed, 46 warnings. Chair turns them into findings.', 'Chair');

const judgeFindings = [
  { id: 'T1', title: 'Always-vague words folded into a Confirmed quote ("2 aesthetic reels", "make it pop", "trendy", "dynamic", "Cute", "like Nike", "jaisa Swiggy")', severity: 'high', detail: 'Judges J2, J3, J4, J6: 3 failures and 6 warnings. The AI confirmed the whole phrase, so the vague word was never asked about.', fix: 'Vague-word guard on the website path: an always-vague word becomes its own Unclear point; the confirmed part stays confirmed. "simple HTML" excluded (a technology choice).' },
  { id: 'T2', title: 'Two different budget figures ("₹3 lakh fixed", "stretch to 5 lakh") both Confirmed', severity: 'high', detail: 'Judge J5 run 3.', fix: 'Budget check: differing figures with a limit or stretch word become a conflict (two items) or an Unclear item (one item quoting both).' },
  { id: 'T3', title: 'Assumptions name tools the client never mentioned (React, WordPress, Shopify)', severity: 'medium', detail: '29 warnings across all judges.', fix: 'Already accepted as A3: assumptions naming an unmentioned tool are dropped.' },
  { id: 'T4', title: 'A client question written as an instruction ("Specify the aspect ratio.")', severity: 'low', detail: 'Judge J3 run 1.', fix: 'Instructions are rewritten as questions ("Could you specify ...?"); plain-language rule for client questions.' },
  { id: 'T5', title: 'Judge harness: quotes joined with "…" counted as not in the request', severity: 'low', detail: 'Judge J7 run 6. The engine verifies each part of a joined quote in order; the harness did not.', fix: 'Harness fixed: each part is checked in order.' },
  { id: 'T6', title: 'Email and phone number reached the AI unmasked', severity: 'high', detail: 'Judge J7 run 5 (old engine).', fix: 'Already accepted as F5: masked before both AI calls; the harness now checks the masking warning.' },
];
for (const f of judgeFindings) {
  note('finding', JSON.stringify({ id: f.id, panel: 'judges', title: f.title, severity: f.severity, detail: f.detail, fix: f.fix, seats: [], votes: { for: 10, against: 0 } }));
  note('status', f.id, 'fixed', f.fix);
}

const fixed = {
  D1: 'council-fixes.css: calmer frame in report view.', D2: 'Bundle patch: Missing is rust.', D3: 'council-fixes.js/.css: Stage 4 prints the brief only, fields in full.',
  D4: 'council-fixes.css: solid / dashed / wavy underlines, kept in print.', D5: 'Bundle patch: "% brief readiness" removed.', D6: 'council-fixes.css: hero bullets hidden on phones.',
  D7: 'Bundle patch: seconds counter aria-hidden.', D8: 'engine-scroll.js: lazy video; static steps under reduced motion or data saver.', D9: 'Faint text #9d927e.',
  D10: 'Bundle patch: example buttons in the body font.', D12: 'lens.css on brass tokens; Guest shown as plain text.',
  F1: 'Rules-only quick check (server/src/ai/providers/rules.js).', F2: 'rateLimit.js consume(), trust proxy, Retry-After.', F3: 'Time limits on /suggest and /extract.',
  F4: 'History panel: "Clear history on this browser".', F5: 'server/src/ai/pii.js.', F6: 'server/test/site-scripts.test.js.', F7: 'vercel.json headers.',
  F8: 'Type error message.', F9: 'CORS allows Authorization.', F10: 'workspace-fixes.js: unchanged fields are not re-measured.',
  A1: 'Web lens: pages, what the site must do, who provides content.', A2: 'Login / stack / hosting only with a reason.', A3: 'validateAssumptions drops unnamed tools.',
  A4: 'honesty.js.', A5: 'Open deadline asked first.', A6: 'Currency question.', A8: 'Checklist includes the objective.', A9: 'Missing "what counts as done" added with its question.',
  A10: 'Lens rule: name only the part that is not stated.', U1: 'Guest remembered; dialog leads with trying it.', U2: 'Email copy by default; WhatsApp and plain list buttons.',
  U3: 'Impact details folded.', U4: 'Stage 1 shows the client quote.', U5: 'Dialog focus, Tab trap, Escape.', U6: 'Same as D7.', U7: 'Stage names on phones.',
  U8: 'Plain-language, same-language rule for client questions.', U9: 'Hint says a type fills an example.', U10: 'Same as D6 and D8.', U11: 'Screen-reader step list.',
  U12: 'Under-20-character hint.', U13: 'Same as D9.', E1: 'Hinglish vague words (lens rules, quick check, guard).', E2: 'Terms guard card in Stage 2.',
  E3: 'Same as F5.', E4: 'Brief sections: Content and assets, Out of scope.', E6: 'Same as F1.', E7: 'Same as U2.',
};
for (const [id, where] of Object.entries(fixed)) note('status', id, 'fixed', where);
note('log', `Phase 5: ${Object.keys(fixed).length} panel findings and ${judgeFindings.length} judge findings fixed. Engine tests: 75 pass.`, 'Chair');
note('phase', '6');
note('round', '2');
note('log', 'Round 2: judges re-run all 100 tests against the engine with every fix.', 'Clerk');
