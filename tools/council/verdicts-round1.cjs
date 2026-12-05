// Round 1 verdicts on every panel finding (chair's ruling after the panels' votes). Usage: node verdicts-round1.cjs
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const note = (...a) => execFileSync(process.execPath, [path.join(__dirname, 'note.cjs'), ...a]);

const V = {
  // Design
  D1: ['accepted', 'Workspace frame thinned to a hairline in report view; landing keeps the brass.'],
  D2: ['accepted', 'One colour per status everywhere: Missing = rust.'],
  D3: ['accepted', 'Stage 4 Export PDF prints the brief only, with full field text.'],
  D4: ['accepted', 'Each status gets its own underline style, which survives printing.'],
  D5: ['accepted', 'Contradictory "% brief readiness" removed.'],
  D6: ['accepted', 'Phone hero shortened so the request box is reached sooner.'],
  D7: ['accepted', 'Seconds counter hidden from screen readers.'],
  D8: ['accepted', 'Video loads lazily; reduced motion and data saver get a still version.'],
  D9: ['accepted', 'Faint text colour raised above 4.5:1.'],
  D10: ['accepted', 'Example buttons use the body font.'],
  D11: ['accepted', 'Design-system doc rewritten from the real tokens.'],
  D12: ['accepted', 'Pills use the app palette; Guest shown as plain text.'],
  D13: ['rejected', 'You asked for pills that fill in a sample. Kept, but the hint now says so (see U9).'],
  // Functionality
  F1: ['accepted', 'Rules-only quick check of the user\'s own text when the AI is down or busy.'],
  F2: ['accepted', 'trust proxy, validate before counting, Retry-After.'],
  F3: ['accepted', 'Time limits on /suggest and /extract.'],
  F4: ['accepted', '"Clear history on this browser" added.'],
  F5: ['accepted', 'Emails and phone numbers masked before the AI call.'],
  F6: ['accepted', 'Smoke test for lens.js request hook.'],
  F7: ['accepted', 'nosniff, Referrer-Policy and frame-ancestors headers (no CSP yet: Firebase sign-in).'],
  F8: ['accepted', 'Type errors get their own message.'],
  F9: ['accepted', 'Authorization header allowed; docs say the engine is open but rate-limited.'],
  F10: ['accepted', 'Only visible fields re-measured.'],
  // Accuracy
  A1: ['accepted', 'Web checks now ask pages, what the site must do and who provides the content.'],
  A2: ['accepted', 'Login, stack and hosting asked only when the request gives a reason. Re-evaluated.'],
  A3: ['accepted', 'Assumptions naming tools the client never named are dropped.'],
  A4: ['accepted', 'Vague words in the overview and details are marked "(to be confirmed)"; titles cleaned.'],
  A5: ['accepted', 'An open deadline with no confirmed date is always asked first.'],
  A6: ['accepted', 'Budget without a currency gets a question.'],
  A7: ['rejected', 'Shortening failed quotes risks confirming fragments like "Build a"; unsupported-confirmed must stay 0%.'],
  A8: ['accepted', 'Checklist includes the confirmed objective.'],
  A9: ['accepted', 'Optional questions for "definition of done" and responsibilities when nothing says them.'],
  A10: ['accepted', 'Lens rule: name only the part that is not stated.'],
  A11: ['rejected', 'Model behaviour, low impact; the question is already marked low priority.'],
  // Usability
  U1: ['accepted', 'Guests are remembered; the dialog leads with "Continue without signing in".'],
  U2: ['accepted', 'Questions copy as a ready-to-send message (email or WhatsApp).'],
  U3: ['accepted', 'Impact tags folded away; readiness shown once in words.'],
  U4: ['accepted', 'Stage 1 shows the client\'s quote; AI summary labelled as such.'],
  U5: ['accepted', 'Dialog takes focus and keeps Tab inside.'],
  U6: ['accepted', 'Same fix as D7.'],
  U7: ['accepted', 'Stage labels visible on phones.'],
  U8: ['accepted', 'Plain-language rule for client questions; plain error messages.'],
  U9: ['accepted', 'Hint says that picking a type fills an example when the box is empty.'],
  U10: ['accepted', 'Same fix as D6 and D8.'],
  U11: ['accepted', 'Screen readers get all four steps.'],
  U12: ['accepted', 'Hint under 20 characters.'],
  U13: ['accepted', 'Same fix as D9.'],
  // Where we do better
  E1: ['accepted', 'Hinglish vague words in the lens rules and in the quick check.'],
  E2: ['accepted', 'Terms guard: risky terms (unlimited revisions, payment after launch...) flagged with a polite reply.'],
  E3: ['accepted', 'Same fix as F5.'],
  E4: ['accepted', 'New brief sections: Content and assets, Out of scope.'],
  E5: ['accepted', 'README rewritten; the pre-built bundle disclosed plainly.'],
  E6: ['accepted', 'Same fix as F1.'],
  E7: ['accepted', 'Same fix as U2.'],
  E8: ['rejected', 'Panel vote 9-11: the second AI call is what lifts question relevance.'],
  E9: ['rejected', 'Not verified in our UI; edited fields already show as edited.'],
};
note('phase', '4');
note('log', 'Debate closed. Chair ruled on all 56 issues: 50 accepted, 6 rejected (with reasons).', 'Chair');
for (const [id, [status, why]] of Object.entries(V)) note('status', id, status, why);
console.log(Object.keys(V).length, 'verdicts recorded');
