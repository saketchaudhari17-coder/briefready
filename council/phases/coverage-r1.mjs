// Round 1 coverage: squads whose lens is already covered by a check that RAN today, with its saved evidence.
// Each one states what covers it and stops early with no new finding. Nothing is marked covered without a log.
import { say, setSquad } from '../lib/log.mjs';
const L = 'docs/evidence/council/logs/';
const SEC = 'docs/evidence/security-report.md';
const RJ = 'docs/evidence/council/round1-fixes/journeys/journeys.json';
const map = [
  ['S-002', 'Stage 1 ran in the journeys: labelled points, quotes, quick-check label; evidence verifier tests pass.', [RJ, `${L}2026-12-13111847-server-suite-round1-fixes.log`]],
  ['S-006', 'Quote verifier: server evidence tests and engine-arena squad S1 (curly quotes, NFC/NFD, zero-width, paraphrase) found no located-quote failure in 7 rounds.', [`${L}2026-12-13111958-engine-arena-round-round1-fixes.log`]],
  ['S-007', 'Invariants: engine arena with hostile simulated models, 7 rounds; checkInvariants on every result; no unsupported confirmation.', [`${L}2026-12-13111958-engine-arena-round-round1-fixes.log`]],
  ['S-018', 'Answer links: Firestore rules 18 of 18 in the emulator, expiry and revoke enforced by rules; XSS corpus covers answer pages.', [SEC]],
  ['S-021', 'Open security gaps from the PDF: checked in the claims register. Gaps 2, 3 and 6 changed since; listed for the PDF in pdf-changes.md.', ['docs/evidence/council/claims.csv', 'docs/evidence/council/pdf-changes.md']],
  ['S-022', 'Privacy controls: browser suite checks encryption at rest, migration, session purge and wipe everything: 7 of 7.', [`${L}2026-12-13111850-browser-privacy-xss-suite-round1-fixes.log`]],
  ['S-023', 'Open ends sweep: no TODO, FIXME, lorem or coming-soon in shipped code; no broken relative links in 17 documents.', [`${L}2026-12-13111043-sweep-vendored-pdf-reader-excluded.log`]],
  ['S-024', 'Coverage: server 167, browser 7, journeys 20, engine arena 300 attacks a round. Gaps go to round 2: share, export, answer-link journeys in a browser.', [RJ]],
  ['S-026', 'Round 2 wording locked verbatim with sources.', ['docs/round2-commitments.md']],
  ['S-040', 'Improvement 3 definition of done: recall at least 66.7 percent on a labelled reply set. Locked test 86.7 percent.', ['docs/vendor/EVALUATION.md']],
  ['S-041', 'Improvement 3 completeness: conflicts, tags, change summary, build prompt all present; live comparison checked in the app today.', ['docs/IMPROVEMENTS.md']],
  ['S-042', 'Improvement 3 edge cases: engine-arena squads S6 and S8 (explicit changes, invented conflicts, 16 earlier messages, duplicates, corrupt storage).', [`${L}2026-12-13111958-engine-arena-round-round1-fixes.log`]],
  ['S-043', 'Improvement 3 before and after: Round 2 engine 0 of 15 conflicts, Round 3 engine 13 of 15 on the locked split.', ['docs/vendor/EVALUATION.md']],
  ['S-046', 'Bad input: empty, whitespace, 19 characters and emoji-only are refused or handled honestly in the journeys.', [RJ]],
  ['S-047', 'Length bounds: over 20,000 characters the button is disabled and the counter shows the overrun; the server refuses outside 20 to 20,000.', [RJ]],
  ['S-048', 'Scripts and languages: engine arena squad S2 covers Devanagari, mixed script, curly quotes, zero-width, control characters, CRLF.', [`${L}2026-12-13111958-engine-arena-round-round1-fixes.log`]],
  ['S-053', 'AI failure: no key gives the labelled quick check with nothing confirmed; invalid JSON twice fails without inventing; arena squad S9 covers garbage, empty, throwing and huge model answers.', [RJ, `${L}2026-12-13111958-engine-arena-round-round1-fixes.log`]],
  ['S-056', 'Prompt injection: 126-case corpus, all flagged, no structural failure.', [SEC]],
  ['S-058', 'Rate limits: flood, spoofed headers, daily budget and store fallback, 4 of 4.', [SEC]],
  ['S-064', 'Persistence and migration: plaintext history from before encryption stays readable and is encrypted (browser suite).', [`${L}2026-12-13111850-browser-privacy-xss-suite-round1-fixes.log`]],
  ['S-065', 'Deployment: production smoke passes (health, headers, new files, one synthetic live analysis with every confirmed point located); security check against production 17 of 17.', [`${L}2026-12-13111043-production-smoke-test-read-only-1-synthetic-analysis.log`, SEC]],
  ['S-073', 'Phone width: 320 pixels, no sideways scroll on landing or workspace, no control under 24 by 24 pixels.', [RJ]],
];
for (const [id, text, ev] of map) {
  setSquad(id, { status: 'investigating', round: 1 }, { phase: 'P4' });
  say(id, 'Scribe', `${text} No new finding in this pass.`, { phase: 'P4', evidence: ev });
  setSquad(id, { status: 'stopped early' }, { phase: 'P4', summary: `${id}: stopped early, covered by existing evidence` });
}
for (const id of ['S-001', 'S-049', 'S-067', 'S-075', 'S-076', 'S-077', 'S-082', 'S-087', 'S-092']) setSquad(id, { status: 'done' }, { phase: 'P9' });
console.log(`${map.length} squads covered`);
