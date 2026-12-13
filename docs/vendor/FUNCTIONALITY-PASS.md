# Functionality pass (Round 3), 13 December 2026

Every item has one of four statuses:

- **Passed:** checked, with the evidence named.
- **Fixed:** a problem was found and fixed; the fix is named.
- **Open:** a known gap.
- **Not checked this round:** no evidence collected this time. Earlier evidence is named where it exists.

**What the evidence is:**

- automated tests in `server/test` (`npm test` in `server/`) and `tests/browser` (Playwright, with the
  Content-Security-Policy enforced);
- the Engine Arena (`docs/evidence/arena/`);
- a manual run in the local app (`site/` on port 5181 with the engine on 8787) using a synthetic catering order.

During the manual run the AI quota was used up, so the app fell back to the quick check. That covers the fallback
path, but not a live AI analysis in the browser.

## A. Request input

| Item | Status | Evidence |
|---|---|---|
| Typing, pasting, editing | Passed | Manual run: typed request, character counter "153 of 20000", review started. |
| Length limits | Passed | Arena S2 (`min-length`, `max-length`, huge single line); `validation.test.js`. |
| Messy text: emoji, control characters, CRLF, mixed scripts, chat exports, voice-style text | Passed | Arena S2, 4 rounds, no failures. |
| .eml import | Passed | `email-parse.test.js`; browser XSS corpus covers .eml file names and bodies. |
| Gmail read-only import | Not checked this round | Needs a real Google sign-in; covered by Round 2 checks in `docs/email-import.md`. |
| PDF, slides, image, audio and video upload | Partly passed | The browser CSP test uploads a PDF. Other file types were not re-checked this round. |
| Voice dictation | Not checked this round | Needs a microphone. |
| Photo slips and chat screenshots for vendors | Open | These go through the general image upload. There is no vendor-specific handling. |

## B. AI analysis

| Item | Status | Evidence |
|---|---|---|
| Schema validation; a broken model answer is refused | Passed | Arena S9 (`model-garbage`, `model-throws`, `model-empty`, `model-huge`); `structured` retry in `pipeline.test.js`. |
| Quote verification; no unsupported confirmations | Passed | Arena S1 (curly quotes, NFC/NFD, zero-width characters, paraphrases, stitched quotes, quotes from the prompt): 0 unsupported confirmations in 4 rounds (120 S1 attacks; 1,200 attacks overall); `evidence.test.js`. |
| Fallback to the quick check | Passed | Manual run: "Quick check only: the AI was unavailable", nothing confirmed (0 of 3). Arena S1 `quick-never-confirms`. |
| Vague words in English, Hindi and Hinglish | Passed | `validation.test.js`, `council-fixes.test.js`; Arena S2. |
| Hidden instructions | Passed | Arena S7 (ignore-rules, fake JSON, bidi, tag characters, prompt echo); `injection-corpus.test.js`. |
| Personal details masked before the AI | Passed | Arena S7 `pii-*` (email, phone, PAN, Aadhaar, UPI, card, API key), including in replies; `pii-*.test.js`. |
| Trade-specific questions | Passed | Manual run: "Detected: Caterer and tiffin service", found from "catering", "veg"; three questions that block the price or the date. Arena S3, S4; `trades.test.js`. |
| Wrong trade for event words | Fixed | Arena F002: "mehendi", "haldi" and "sangeet" counted as decorator words. They now count only with "decor". The manual run ("shaadi") showed no decorator. |
| Extraction accuracy | Passed (validation split) | `server/eval/README.md`. The locked test split has not been run. |

## C. Clarification

| Item | Status | Evidence |
|---|---|---|
| Questions ranked by what they block | Passed | `trades.test.js` ranking test; manual run (price before date). |
| Copy questions in clean formatting (WhatsApp, Hinglish with options) | Passed | Arena S10 `ui-hinglish-copy`; `reply-review.test.js`. |
| Terms guard: price later, free delivery, unlimited changes, pay after, rush | Passed | Manual run showed "Price left for later" with a suggested reply. Arena S6 found no missed terms and no double flags. |
| Contradictions never settled by guessing | Passed | `invariants.js` (a contradiction resolved automatically is an error); reply conflicts always start open (Arena S6, S8). |

## D. Scope and checklist

| Item | Status | Evidence |
|---|---|---|
| Only confirmed items in the brief and checklist | Passed | `checkInvariants` runs on every result, and Arena attacks it with hostile models every round. |
| Pending reply changes stay out of the agreed scope | Passed | Arena S10 `ui-pending-not-in-summary`; `reply-review.test.js`. |
| Ideas kept apart from the scope | Passed | `suggest.test.js`. |
| Checklist ticks survive a reload | Not checked this round | The quick-check session had no confirmed items, so it had no checklist. |

## E. Client reply workflow

| Item | Status | Evidence |
|---|---|---|
| New, modified, removed and resolves changes, each with an exact quote | Passed | `scope.test.js`; Arena S8 `reply-all-fabricated` (fabricated changes are dropped). |
| Conflicts with earlier messages (Improvement 3) | Passed | `reply-conflicts.test.js`; reply evaluation (see [EVALUATION.md](EVALUATION.md)). |
| Conflict points at the right earlier message after older replies are left out | Fixed | Arena F003. `joinPrior` now keeps each message's position in the conversation, with a regression test. |
| Scope tags; change summary for WhatsApp, email and print | Passed | `reply-review.test.js`; Arena S10 `ui-summary-text`, `ui-settled-conflict`. |
| Decisions survive corrupted storage | Passed | Arena S8 `ui-corrupt-decisions`, `ui-corrupt-trade`. |

## F. Final brief

| Item | Status | Evidence |
|---|---|---|
| Open fields read TO BE CONFIRMED (brief and order slip) | Passed | `invariants`; Arena S10 `ui-slip-tbc`. |
| Build prompt lists open and settled conflicts | Passed | Arena S10 `ui-build-prompt-conflicts`, `ui-settled-conflict`. |
| Clipboard blocked | Passed | Manual run with the clipboard API forced to fail: "Copy failed" is shown and nothing breaks. |
| Export PDF and share link | Passed (Round 2 and the security work) | The browser CSP test runs share and the brief page. The PDF was not opened again this round. |

## G. History and continuity

| Item | Status | Evidence |
|---|---|---|
| Refresh, then reopen from History | Passed | Manual run: after a reload the project is listed and reopens with its trade panel. |
| Corrupted entry in storage | Passed | Manual run: a broken session entry is skipped, and the other project stays listed and opens. |
| Encryption at rest, wipe everything, migration | Passed | `tests/browser` storage tests. |
| Two tabs, switching accounts, offline | Not checked this round | |

## H. Quality bar

| Item | Status | Evidence |
|---|---|---|
| No console errors on the main journey | Passed | Manual run: no console errors. The browser suite fails on any CSP violation. |
| 320 px width | Passed | Manual run at 320×700: no horizontal scroll on the new-request page or the project page. |
| Keyboard use of new panels | Passed | Reply decisions keep focus after the panel rebuilds (fix `a52f9d3`); the trade select keeps focus after a change. |
| Screen-reader pass (NVDA or VoiceOver) | Open | Not done. Listed in the known limitations. |
