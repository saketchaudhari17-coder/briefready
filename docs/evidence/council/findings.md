# Council findings (Round 3)

Generated from `council/state/findings/*.json` by `node council/phases/p12-reports.mjs`.

| ID | Squad | Rubric | Severity | Status | Finding | Fix commit |
|---|---|---|---|---|---|---|
| F-0001 | S-049 (Repeated attempts: double submit, retry, re-run, re-submit answer link) | R3 | major | verified closed | Double-click on Review request opens and instantly closes the sign-in choice; nothing happens | `67d9b36` |
| F-0002 | S-076 (Screen readers: labels, landmarks, live regions) | R4 | major | verified closed | Final brief: 12 per-section Copy buttons have no accessible name | `67d9b36` |
| F-0003 | S-076 (Screen readers: labels, landmarks, live regions) | R4 | major | verified closed | Closed history drawer is aria-hidden but its controls stay focusable | `67d9b36` |
| F-0004 | S-077 (Contrast, colour-blind simulation, light and dark modes) | R4 | minor | verified closed | Final brief section labels fail AA contrast in light mode (3.75:1) | `67d9b36` |
| F-0005 | S-075 (Keyboard navigation and visible focus) | R4 | minor | verified closed | Accessible names do not contain the visible label (landing steps, History button) | `67d9b36` |
| F-0006 | S-087 (Environment setup: .env.example, keys, free tier vs paid, troubleshooting) | R5 | major | verified closed | server/.env.example misses 10 of the variables the server reads | `67d9b36` |
| F-0007 | S-092 (PDF numbers traceable to docs/evidence/) | R5 | major | fix in progress | How-It-Works PDF: 2 wrong and 11 outdated claims |  |
| F-0008 | S-082 (Performance on weak devices: Lighthouse mobile, LCP / INP / CLS) | R4 | minor | won't fix | Throttled mobile LCP 7.4 s on the landing page (local server) |  |
| F-0009 | S-075 (Keyboard navigation and visible focus) | R4 | major | verified closed | Main request box shows no focus indicator | `67d9b36` |
| F-0010 | S-053 (AI failure: missing key, quota, delay, malformed JSON, time limit) | R1 | major | verified closed | No-key wording says "built-in sample analysis" and "Sample mode", but the server analyses the user's text with the quick check | `861e31b` |
| F-0011 | S-010 (Input path: in-browser PDF / DOCX / PPTX / TXT readers) | R4 | minor | verified closed | Damaged file shows a raw library error with a third-party link | `861e31b` |
| F-0012 | S-075 (Keyboard navigation and visible focus) | R5 | major | verified closed | Security check fails on a fresh README setup: an empty GEMINI_API_KEY is read as the next line | `332d6ac` |

## Each finding

### F-0001: Double-click on Review request opens and instantly closes the sign-in choice; nothing happens

- **Squad:** S-049, Repeated attempts: double submit, retry, re-run, re-submit answer link (Reliability (20))
- **Where:** site/assets/index-Dt7X07D1.js, backdrop onClick e.target===e.currentTarget
- **Steps:** Open the landing page as a guest; Paste a synthetic request of 20+ characters; Double-click Review request
- **Expected:** The sign-in choice stays open (or the review starts)
- **Actual:** The dialog opens and the second click lands on its backdrop and closes it; no request is sent
- **Root cause:** The backdrop closes the dialog on any click, including the second click of a double-click
- **Fix:** Ignore backdrop clicks with event.detail >= 2
- **Regression check:** council-journeys J3.dialog: double-click keeps the sign-in choice open
- **Status:** verified closed (commit `67d9b36`)
- **History:** filed (filed) → reproduced (re-run from the saved script and artefacts) → accepted (survived cross-examination) → fixed (regression check passes) → cross-examined (challenge answered with evidence) → verified closed

### F-0002: Final brief: 12 per-section Copy buttons have no accessible name

- **Squad:** S-076, Screen readers: labels, landmarks, live regions (Usability (20))
- **Where:** site/assets/index-Dt7X07D1.js kn(...) section copy
- **Steps:** Analyse any synthetic request; Open Stage 4 Final brief; Run axe (button-name) or a screen reader over the section headers
- **Expected:** Each button is announced as Copy <section>
- **Actual:** Announced as button, with no name (axe button-name, critical, 12 nodes)
- **Root cause:** The section copy button renders only an icon (label and copiedLabel empty) and has no aria-label
- **Fix:** Give kn an ariaLabel prop and pass Copy section: <title>
- **Regression check:** council-journeys J3.axe (no serious/critical) and a bundle-patch test
- **Status:** verified closed (commit `67d9b36`)
- **History:** filed (filed) → reproduced (re-run from the saved script and artefacts) → accepted (survived cross-examination) → fixed (regression check passes) → cross-examined (challenge answered with evidence) → verified closed

### F-0003: Closed history drawer is aria-hidden but its controls stay focusable

- **Squad:** S-076, Screen readers: labels, landmarks, live regions (Usability (20))
- **Where:** site/assets/index-Dt7X07D1.js, no-print fixed inset-0 z-50 aria-hidden
- **Steps:** Open the workspace; Do not open History; Press Tab through the page or run axe aria-hidden-focus
- **Expected:** Nothing inside a hidden drawer can take focus
- **Actual:** axe aria-hidden-focus (serious) on every stage
- **Root cause:** aria-hidden without inert
- **Fix:** Add inert while closed
- **Regression check:** council-journeys J3.axe
- **Status:** verified closed (commit `67d9b36`)
- **History:** filed (filed) → reproduced (re-run from the saved script and artefacts) → accepted (survived cross-examination) → fixed (regression check passes) → cross-examined (challenge answered with evidence) → verified closed

### F-0004: Final brief section labels fail AA contrast in light mode (3.75:1)

- **Squad:** S-077, Contrast, colour-blind simulation, light and dark modes (Usability (20))
- **Where:** site/assets/index-Dt7X07D1.js classes text-brass-hi/85
- **Steps:** Light theme; Open Stage 4; Run axe color-contrast
- **Expected:** At least 4.5:1 for small text
- **Actual:** 3.75:1 (#997031 on #f1ebdf), 34 nodes
- **Root cause:** Accent token used at 85% opacity on small labels
- **Fix:** Light theme: those labels use the accent at full strength (4.98:1)
- **Regression check:** council-journeys J3.axe
- **Status:** verified closed (commit `67d9b36`)
- **History:** filed (filed) → reproduced (re-run from the saved script and artefacts) → accepted (survived cross-examination) → fixed (regression check passes) → cross-examined (challenge answered with evidence) → verified closed

### F-0005: Accessible names do not contain the visible label (landing steps, History button)

- **Squad:** S-075, Keyboard navigation and visible focus (Usability (20))
- **Where:** site/desk3d.js:90; bundle aria-label Previous requests
- **Steps:** Run axe label-content-name-mismatch on the landing page and the workspace
- **Expected:** The visible words are part of the accessible name (WCAG 2.5.3)
- **Actual:** 6 landing step buttons and the History button fail
- **Root cause:** aria-label replaces the visible text with different words
- **Fix:** Steps: visually hidden Step prefix instead of aria-label; History: aria-label History (previous requests)
- **Regression check:** council-journeys J1.a and J3.axe
- **Status:** verified closed (commit `67d9b36`)
- **History:** filed (filed) → reproduced (re-run from the saved script and artefacts) → accepted (survived cross-examination) → fixed (regression check passes) → cross-examined (challenge answered with evidence) → verified closed

### F-0006: server/.env.example misses 10 of the variables the server reads

- **Squad:** S-087, Environment setup: .env.example, keys, free tier vs paid, troubleshooting (Documentation (15))
- **Where:** server/.env.example vs server/src/config.js
- **Steps:** node council/checks/sweep.mjs; Read env.undocumented
- **Expected:** Every variable documented with its default and purpose
- **Actual:** Undocumented: USER_RATE_LIMIT_PER_10MIN, GLOBAL_DAILY_AI_CALLS, RATE_LIMIT_SALT, UPSTASH_REDIS_REST_URL/TOKEN, KV_REST_API_URL/TOKEN, FIREBASE_PROJECT_ID, GEMINI_TIER, ANALYSIS_DEADLINE_SECONDS
- **Root cause:** Security work added variables without updating the example
- **Fix:** Document each with its default and what it changes; keep values empty
- **Regression check:** server test: every config variable appears in .env.example
- **Status:** verified closed (commit `67d9b36`)
- **History:** filed (filed) → reproduced (local only; the Referee keeps it at minor until it is measured on production) → accepted (minor; production LCP 4.5 s; cause to investigate) → won't fix (cause measured; the fix (static first paint) is larger than this round; listed as a known limitation and roadmap item) → fixed (corrected: server/.env.example documents every variable; server/test/health.test.js checks it) → cross-examined (fresh clone: test passes) → verified closed

### F-0007: How-It-Works PDF: 2 wrong and 11 outdated claims

- **Squad:** S-092, PDF numbers traceable to docs/evidence/ (Documentation (15))
- **Where:** PDF pages 4-15
- **Steps:** pdftotext the PDF; Compare with docs/evidence/council/claims.csv
- **Expected:** Every claim matches the code and evidence
- **Actual:** Wrong: C16, C17. Outdated: C06, C08, C13, C15, C18, C20, C21, C23, C27, C34
- **Root cause:** The PDF was written before the security work and Improvement 3
- **Fix:** Exact text replacements in docs/evidence/council/pdf-changes.md for the owner to apply (no editable source here)
- **Regression check:** claims.csv re-checked at P11
- **Status:** fix in progress
- **History:** filed (filed) → reproduced (re-run from the saved script and artefacts) → accepted (survived cross-examination) → fixed (regression check passes) → cross-examined (challenge answered with evidence) → verified closed → fix in progress (corrected: the PDF is not changed; exact replacement text written for the owner) → fix in progress (commit field removed: 67d9b36 was attached by the numbering mix-up; the PDF is not changed in any commit)

### F-0008: Throttled mobile LCP 7.4 s on the landing page (local server)

- **Squad:** S-082, Performance on weak devices: Lighthouse mobile, LCP / INP / CLS (Usability (20))
- **Where:** site/index.html and landing assets
- **Steps:** node tests/browser/council-journeys.mjs (J7)
- **Expected:** LCP under 4 s on a mid-range phone profile
- **Actual:** FCP 3.2 s, LCP 7.4 s, CLS 0 (local server, no CDN compression)
- **Root cause:** Unknown yet: needs a live measurement and a waterfall
- **Fix:** Measure against production first
- **Regression check:** J7 against production
- **Status:** won't fix
- **History:** filed (filed) → reproduced (re-run from the saved script and artefacts) → accepted (survived cross-examination) → fix in progress (exact PDF text changes written; the owner must apply them) → won't fix (corrected: cause measured, priority hints gave no gain and were reverted; static first paint is on the roadmap)

### F-0009: Main request box shows no focus indicator

- **Squad:** S-075, Keyboard navigation and visible focus (Usability (20))
- **Where:** site/assets/index-*.css .field outline none; no :focus-visible style
- **Steps:** Open the landing page; Press Tab until the request box has focus; Compare its style with the unfocused state
- **Expected:** A visible focus indicator (WCAG 2.4.7)
- **Actual:** Border, shadow and outline are identical before and after focus
- **Root cause:** The field style removes the outline and adds nothing on focus
- **Fix:** Theme: .field:focus-visible gets a 2px brass outline
- **Regression check:** council-journeys J6.focus
- **Status:** verified closed (commit `67d9b36`)
- **History:** filed (filed) → reproduced (re-run from the saved script and artefacts) → accepted (survived cross-examination) → fixed (regression check passes) → cross-examined (challenge answered with evidence) → verified closed

### F-0010: No-key wording says "built-in sample analysis" and "Sample mode", but the server analyses the user's text with the quick check

- **Squad:** S-053, AI failure: missing key, quota, delay, malformed JSON, time limit (Completeness (25))
- **Where:** site/assets/index-Dt7X07D1.js: no-key banner; Su() status text; header chip
- **Steps:** Run the engine without GEMINI_API_KEY (README setup); Open the workspace; Read the banner and the header chip; review a request
- **Expected:** Wording matches behaviour: a labelled quick check of the user's own text
- **Actual:** Banner: will return its built-in sample analysis instead of analysing your text; chip: Sample mode; landing: Online (sample mode)
- **Root cause:** The copy predates the rules-only quick check that replaced the sample response
- **Fix:** Say: no AI key, so every review is a quick check with fixed rules; nothing is marked Confirmed
- **Regression check:** site-scripts bundle-patch test; journeys check the no-key banner wording
- **Status:** verified closed (commit `861e31b`)
- **History:** filed (filed) → reproduced (screenshot and DOM text saved) → fixed (round 2 check passes) → cross-examined (check rerun by the reporting squad) → verified closed

### F-0011: Damaged file shows a raw library error with a third-party link

- **Squad:** S-010, Input path: in-browser PDF / DOCX / PPTX / TXT readers (Usability (20))
- **Where:** site/assets/index-Dt7X07D1.js catch(e){...error:e.message}
- **Steps:** Open the landing page; Add a corrupt .docx (random bytes)
- **Expected:** A plain message saying the file could not be read and what to do
- **Actual:** Can't find end of central directory : is this a zip file ? If it is, see https://stuk.github.io/jszip/…
- **Root cause:** The reader passes the library exception text straight to the UI
- **Fix:** Map reader failures to a plain message; keep API error messages, which are already written for users
- **Regression check:** council-round2 R2.files checks the message has no library text
- **Status:** verified closed (commit `861e31b`)
- **History:** filed (filed) → reproduced (screenshot and DOM text saved) → fixed (round 2 check passes) → cross-examined (check rerun by the reporting squad) → verified closed

### F-0012: Security check fails on a fresh README setup: an empty GEMINI_API_KEY is read as the next line

- **Squad:** S-075, Keyboard navigation and visible focus (Documentation (15))
- **Where:** scripts/security-check.mjs:153
- **Steps:** git clone; npm install; cp server/.env.example server/.env (README); node scripts/security-check.mjs
- **Expected:** Empty key: the key-in-files check is skipped
- **Actual:** 6a FAIL: the configured Gemini key appears in git history and 36 site files
- **Root cause:** Regex ^GEMINI_API_KEY\s*=\s*([^\s]+): \s* crosses the newline and captures # from the next comment
- **Fix:** Same-line parser with a minimum length (scripts/lib/env-value.mjs)
- **Regression check:** server/test/env-value.test.js
- **Status:** verified closed (commit `332d6ac`)
- **History:** filed (filed) → reproduced (reproduced from the fresh clone) → fixed (fresh clone scan 16/16) → cross-examined (rerun from a second fresh clone) → verified closed
