# BriefReady

Paste a client's project request (a chat message or an email). BriefReady shows:

- what the client actually asked for, quoted word for word;
- what is vague;
- what they have not decided yet;
- where they contradict themselves.

It then drafts a brief and a checklist that use confirmed details only. Everything else reads "TO BE CONFIRMED". It also lists the questions to send the client, ready to paste into an email or WhatsApp.

Live: https://briefready-gamma.vercel.app

> Don't assume. Understand before you build.

## What a user gets

| Stage | Contents |
|---|---|
| 1. Understood | The request in plain words, and every point labelled Confirmed, Unclear or Missing. Confirmed and Unclear points quote the client's own words, highlighted in the original text. |
| 2. Clarify | Vague words ("modern", "ASAP", "jaldi", "like Nike"), missing decisions and contradictions, ordered by impact. "Terms to agree" warns about risky wording (unlimited revisions, payment after launch, "exposure", rush) and gives the exact quote and a polite reply. "Dates to confirm" turns festival and relative dates ("Diwali ke 10 din pehle", "month end") into a suggested date and a question. Paste the client's reply here: each change is marked new, modified, removed or resolves an open point, and tagged as added, removed, moved or clarified scope. Nothing changes until you accept it. The reply is also checked against everything the client said before: a conflict ("3 pages" earlier, "so the 5 pages" now) is shown with both quotes and stays open until you record which wording holds. A one-page change summary of the accepted changes can be copied for WhatsApp or email, or printed for the client to approve. The request timeline shows the first request and every reply, oldest first. |
| 3. Scope and ideas | Confirmed deliverables, the confirmed and open points, and optional ideas kept apart from the agreed scope. |
| 4. Final brief | An editable brief and checklist built from confirmed points only, with open fields marked TO BE CONFIRMED. Questions copy as an email, a WhatsApp message or a plain list. Export PDF prints the brief only. The build prompt (for a developer or an AI coding tool) is rebuilt from the latest accepted state each time you accept or reject a reply. |

**Trade checks** for small businesses (12 trades: printing, tailor, caterer, decorator, carpenter, garage, installer, photographer, bakery, gifting, movers, salon) appear in Stage 2 when the request is a shop order. They show the words the trade was detected from, the questions that block the price or the date (copyable in English or Hinglish), notes on local units, order terms and busy seasons, and a printable order slip where every open field reads TO BE CONFIRMED. The user can change or hide the trade. They work without the AI and never confirm anything. See [docs/vendor/TRADES.md](docs/vendor/TRADES.md).

A **project type** (Auto-detect, Web & app, Creator sponsorship, Video editing, Brand & design) adds that trade's checks: for example usage rights for a sponsored reel, or aspect ratio for an edit. See [docs/industry-lens.md](docs/industry-lens.md).

**Client answers are checked before they count.** When the client answers through the answer link, an answer that does not answer its question ("idk", "you decide", "baad mein bataunga", "asdf", "ASAP" for a date, "flexible" for a budget, or the question pasted back) is marked *Doesn't answer the question*. It has no Accept button, so it cannot confirm the point or raise the readiness score; **Ask again** sends it to the follow-up questions. The check blocks only whole non-answers: anything with real content ("Not sure about colours, but 5 pages") goes to the freelancer as usual. Rules: `site/answer-quality.js`.

A **calendar** (the *Calendar* button in the header) keeps deadlines for everything you are working on at once, for example a brand reel for one client and a website for another. See [docs/calendar.md](docs/calendar.md).

- **Workstreams**, one per client or project, each with a colour; tasks with deadlines (or none yet, under *No date yet*).
- **Six statuses:** Pending, Ongoing, Waiting on client, On hold, Completed, Cancelled. Every change is kept in the task's history.
- **Month, week, day and agenda views.** Drag a task to another day or time to reschedule it, with Undo. A day where two clients' deadlines meet is marked.
- **Repeating tasks** (daily, weekdays, weekly, monthly, with an end date). Each repeat keeps its own status and can be moved on its own.
- **Update notifications:** status changes, reschedules, reminders (2 days, 1 day, 1 hour, 15 minutes before, or at the deadline) and overdue notices, in the app and, if you allow it, on the desktop while BriefReady is open. *Send update* writes a status message for a client (copy, WhatsApp or email).
- **Export** to `.ics` or *Add to Google Calendar*, so your phone reminds you when BriefReady is closed. *Add the open project* turns the reviewed request into a workstream with its checklist and confirmed deadline.

If the AI is busy or out of quota, the user still gets a **quick check** of their own text:

- vague words, missing decisions and risky terms are found by rules;
- nothing is marked Confirmed;
- the result is labelled as a quick check.

## Repository layout

```
site/     The deployed website (static). See "About site/" below.
server/   The engine: Node + Express 5 + Zod + @google/genai. Deployed as a Vercel service at /api.
client/   An earlier React app for the same engine (not deployed; kept for reference).
tools/    Patch scripts for site/, the review council and the judges' test harness.
docs/     Design system, industry lens, 3D section, plain copy, review council report.
blender/  Blender sources: the 3D desk models (desk_scene.py) and the older "how it works" video.
```

### About `site/`

`site/` holds a **production build** of the BriefReady web app (a Vite/React bundle, `site/assets/index-Dt7X07D1.js`), committed as built output. Its source is not in this repository. We change it in three documented ways:

1. **Exact string patches.**
   - Scripts: `tools/plain-copy.cjs` for plain wording and `tools/council-patches.cjs` for the review council's fixes.
   - Each replacement must match exactly once, or nothing is written.
   - Running a script again changes nothing. A test (`server/test/site-scripts.test.js`) checks that the shipped bundle carries every patch.
2. **Companion scripts and stylesheets**, loaded by `site/index.html`:
   - `lens.js` and `lens.css`: the project type.
   - `desk3d.js`, `desk3d-scene.js` and `desk3d.css`: the real-time 3D desk section (three.js, models in `site/desk/desk.glb`). See [docs/desk-3d.md](docs/desk-3d.md).
   - `engine-scroll.js` and `engine-scroll.css`: the older video section, now only the fallback when WebGL2 is missing or reduced motion is on.
   - `theme.css` and `theme.js`: the editorial theme (walnut, paper, brass hairlines; light and dark modes with a header toggle) and the accuracy band on the landing page. See [docs/design-system.md](docs/design-system.md).
   - `workspace-fixes.js`: field sizing and stage scrolling.
   - `council-fixes.js` and `council-fixes.css`: the council's UI fixes.
   - `workflow.js` and `workflow.css`: dates to confirm, the request timeline and the build prompt. See [docs/request-timeline.md](docs/request-timeline.md).
   - `reviewing.js` and `reviewing.css`: the "Reviewing the request" dialog as a two-column workbench with the live 3D desk. See [docs/desk-3d.md](docs/desk-3d.md).
   - `reply-review.js`: conflicts with earlier client messages and the one-page change summary (scope changes across replies, an extra improvement). See [docs/IMPROVEMENTS.md](docs/IMPROVEMENTS.md).
   - `trades.js` and `trades-browser.js` (generated by `tools/build-browser-trades.mjs`): the trade checks (Improvement 3, Offline Vendor Mode). See [docs/vendor/TRADES.md](docs/vendor/TRADES.md).
   - `email-parse.js`, `email-import.js` and `email-import.css`: import a request from an .eml file (the main way in) or from Gmail (read-only, in the browser), with quoted history removed and later messages kept as client replies. .eml import works for everyone; Gmail button works for approved test accounts. The file is read in the browser (a Web Worker with size and depth limits) and never uploaded; only the request text from the box goes to the API. See [docs/email-import.md](docs/email-import.md) and the measured path in [docs/evidence/eml-import.md](docs/evidence/eml-import.md).
3. **Same-origin API.** The bundle calls `/api`, which Vercel routes to `server/`.

## The engine (`POST /api/analyse`)

Two model calls. Everything else is deterministic code with tests. **No model is trained or fine-tuned**: a pretrained Gemini model follows written instructions (prompt v3), and code checks what it returns.

| Step | Where | What |
|---|---|---|
| Mask | `server/src/ai/pii.js` | Emails, phone numbers, Aadhaar, PAN, GSTIN, UPI IDs, IFSC codes, bank account and card numbers, and secrets (passwords, tokens, private keys) are replaced with placeholders such as `EMAIL_1` before any AI call, and restored afterwards. |
| 1. Extraction | Gemini, `server/src/ai/prompts.js` (+ `lenses.js` when a project type is set) | Points labelled confirmed / unclear / missing with verbatim quotes; contradictions; impact factors; instructions hidden in the request. |
| 2. Validation | `server/src/validate/` | Every quote is located in the original text and given character offsets. A confirmed point with no locatable quote becomes Needs review. Both sides of a contradiction are held open. |
| 3. Website checks (project type set) | `server/src/analysis/completeness.js` | Add "what counts as done" when missing. Words that are vague in nearly every request become their own Unclear point, even inside a confirmed quote. Two differing budget figures become a conflict. Add a currency question. These checks only add open points; they never confirm anything. |
| 4. Communication | Gemini | Overview from confirmed points only; questions linked to open points, in plain words and the client's language; assumptions that need approval. |
| 5. Assembly | `server/src/analysis/` | Brief sections and checklist from confirmed points only. The overview tags any unclear word "(to be confirmed)". Assumptions that name a tool the client never mentioned are dropped. Terms guard (`riskFlags.js`). |
| 6. Invariants | `server/src/validate/invariants.js` | Final check of the guarantees above. A violation fails the request rather than return a misleading brief. |

**Resilience.**
- Model output is schema-validated with one corrective retry and is never invented on failure.
- An overloaded model is skipped for 60 s and the next one in `GEMINI_FALLBACK_MODELS` is tried.
- Analyses stop at 58 s (Vercel's limit is 60 s).
- If no model answers, the quick check (`server/src/ai/providers/rules.js`, `mode: "rules"`) runs on the user's own text.

### API

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Status, mode, model, input limits |
| `POST /api/analyse` (alias `/analyze`) | `{ text, domain? }` → requirements, contradictions, dependencies, brief, checklist, questions, readiness, `riskFlags`, `lens` |
| `POST /api/compare-scope` | `{ baseline, text }` → each change classified; every change stays pending until the user decides |
| `POST /api/suggest`, `POST /api/extract` | Suggestions for a brief; text from an attached file (time-limited) |
| `GET /api/sample-request` | Built-in example request |

AI calls are rate-limited: 30 per 10 minutes per guest (by HMAC-hashed IP), 60 per signed-in user (verified Firebase ID token), and a global daily budget, shared across serverless instances through Upstash Redis when configured. Over the limit the API answers 429 (or 503 for the daily budget) with `Retry-After`. Rejected inputs do not count.

## Privacy, security and human oversight

Full details: [threat model](docs/threat-model.md), [audit report](docs/security/audit-report.md), [privacy notice](site/privacy/index.html), [security policy](SECURITY.md). Run every security check with `node scripts/security-check.mjs`.

- **What leaves the browser.** Request and reply text goes to our API and then to Google Gemini, with emails, phone numbers, Aadhaar, PAN, GSTIN, UPI IDs, bank and card numbers, passwords, API keys and URL tokens masked first ("Review what is sent to the AI" shows the masked text). Images, audio and video are sent as they are, after a consent step each time; image location data is removed first. Documents are read in the browser. Which Gemini tier the server uses is shown in the app.
- **No server storage.** The API keeps nothing. Logs hold method, known path, status, time and size only; errors carry an opaque ID.
- **Browser storage is encrypted.** History, drafts and results are AES-256-GCM encrypted in localStorage with a key the page cannot export, or with a passphrase that is never stored. Private mode, auto-lock and "Wipe everything" are in the Privacy panel. This does not protect against a harmful extension or someone using the unlocked browser.
- **Sign-in.** The API verifies the Google sign-in token; a bad token is refused. Signing in only raises your usage limit: there is no per-user data on the server.
- **Links are bearer links.** Anyone with a brief or answer link can read it. Brief links can be locked with a passcode; answer links expire (1 to 30 days), can be answered once and can be turned off. Firestore rules (`firestore.rules`) enforce this.
- **Headers.** Content-Security-Policy (report-only while it is verified with real sign-in), COOP, CORP, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy; HSTS from Vercel; API responses and share pages are `no-store`.
- **The request is data, never instructions.** It is wrapped in a random boundary; a deterministic detector flags instructions aimed at an AI (English, Hinglish, Hindi, look-alike letters, hidden characters), and code, not the AI, decides what is confirmed.
- **Human oversight.**
  - Nothing is confirmed without a quote the user can see in the original text.
  - Assumptions are marked "requires approval".
  - Every field is editable.
  - Contradictions are never resolved automatically.

## Evaluation and testing

- **Engine accuracy.**
  - Dataset: a 120-request gold dataset (train 60 / validation 30 / locked test 30). Method and results: [server/eval/README.md](server/eval/README.md).
  - Run: validation split (n = 30, gemini-3.5-flash-lite).

  | Metric | Baseline | Current engine |
  |---|---|---|
  | Extraction F1 | 88.9% | 94.9% |
  | Unsupported confirmed items | 4.3% | 0% |
  | Missing-decision F1 | 55.0% | 68.1% |
  | Question relevance | 50% | 79% |

  The test split has not been run yet. Industry-lens results are in [docs/industry-lens.md](docs/industry-lens.md).
- **Reply scenarios (scope changes across replies).** 60 synthetic reply scenarios, split into train, validation and a locked test split. Method, results and failure analysis: [docs/vendor/EVALUATION.md](docs/vendor/EVALUATION.md).
- **Unit and integration tests.** `npm test` in `server/` runs the engine, validation, scope comparison, reply conflicts, trades, the council's fixes, the injected site scripts and every Engine Arena regression. `tests/browser` runs the site in a real browser with the Content-Security-Policy enforced.
- **Engine Arena.** 10 squads of 10 scripted, seeded attack generators hit the real engine code; a code referee (not a model) scores each attack. Every failure becomes a permanent test. Run `node tools/arena/run.mjs` for one round, `node tools/arena/serve.mjs` for the local live view, and `node tools/arena/report.mjs` for the replay at `docs/evidence/arena/arena-report.html`.
- **Functionality pass.** Every part of the product, item by item, with evidence and open items: [docs/vendor/FUNCTIONALITY-PASS.md](docs/vendor/FUNCTIONALITY-PASS.md).
- **Calendar and client-answer check.** `server/test/answer-quality.test.js` (non-answers cannot raise readiness; forged question ids are ignored), `calendar.test.js` and `calendar-edge.test.js` (calendar rules), and `prompt-boundaries.test.js` (accepted client text stays inside untrusted-data markers). Browser checks: `tests/browser/python/`. The engineering review of this work (57 skill runs, 5 reviewers) is in [docs/review-calendar-qa.md](docs/review-calendar-qa.md).
- **Review council and judges.** Five review panels raised 56 findings, and ten tester personas ran 100 real requests per round. The process, findings, verdicts and results are in [docs/review-council.md](docs/review-council.md).
- **Round 3 council.** 100 review squads were defined from the Round 3 rubric; 44 of them ran, using logged commands only, and 56 were not started (their areas were not checked by the council). Results: 12 findings, 10 fixed with a regression check each, 2 open: the PDF text corrections (the replacement text is written; the PDF needs re-exporting) and mobile load time. The finalists repeated every check from a fresh clone. Summary: [docs/evidence/council/summary-one-page.md](docs/evidence/council/summary-one-page.md). The council's squads are roles in a scripted process, not separate AI agents; personas such as "first-time user" are simulated.

## Disclosures

- **AI assistance.** Large parts of the code, prompts, the synthetic dataset, the documentation and the review-council process were produced with Claude (Anthropic) via Claude Code. Commits carry a co-author line.
- **Pre-built website bundle.** See "About `site/`" above.
- **External services.**
  - Google Gemini API (analysis; reading attached media).
  - Firebase Authentication (optional Google sign-in) and Cloud Firestore (client answer links).
  - Upstash Redis (shared rate-limit counters, when configured).
  - Vercel (hosting).
- **Test-only tools.** Playwright (browser automation, with the installed Chrome and Edge), axe-core 4.14.1 (MPL-2.0, accessibility rules) and the Firebase emulator. None of them is deployed.
- **Fonts.** Newsreader and IBM Plex Sans / Mono (SIL Open Font License, from the Fontsource packages; licences in `site/fonts/`).
- **Libraries.** Express, Zod, @google/genai, React, Vite, Tailwind CSS, Lucide, three.js r187 (MIT, vendored in `site/vendor/three` with its licence), under their licences.
- **3D section.** The desk models and baked wood and leather textures are made by `blender/desk_scene.py` (Blender 5.3, procedural, no downloaded assets). The page text on the desk is drawn live in the browser, not baked or AI-generated. The fallback video was rendered with Blender from `blender/`.
- **Dataset.** Synthetic, AI-assisted and machine-validated. See `server/eval/dataset/README.md`.
- **Holiday dates.** `server/src/data/holidays-in.json` holds the central government holiday lists for 2026 and 2027 (Department of Personnel and Training office memoranda). The official PDFs are scanned images, so the dates were transcribed from the StaffNews copies of those memoranda and are labelled that way in the file. The lists apply to central government offices in Delhi/New Delhi; state lists differ.

## Setup and run

You need Node.js 20.12 or later and npm 10 or later.

```bash
npm install
cp server/.env.example server/.env    # then set GEMINI_API_KEY (https://aistudio.google.com/apikey)
npm test                              # engine tests
npm run dev:server                    # engine on http://localhost:8787
```

To try the website locally, serve `site/` with any static server that proxies `/api` to port 8787. Without a key, the engine still answers every analysis with the labelled quick check.

| Variable (`server/.env`) | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | empty | Gemini key; empty = quick check only |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODELS` | `gemini-3.5-flash-lite` / `gemini-3.5-flash` | Model order |
| `ANALYSIS_DEADLINE_SECONDS` | `58` | Time limit per analysis |
| `RATE_LIMIT_PER_10MIN` | `30` | Analyses per IP per 10 minutes |
| `MIN_REQUEST_CHARS` / `MAX_REQUEST_CHARS` | `20` / `20000` | Input limits |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Comma-separated CORS allow-list |
| `ENGINE_API_KEY` | empty | Optional key required on API calls |

## Known limitations

- **Free-tier AI key.** The shared key allows about 15 model calls a minute and 500 a day (flash-lite), so heavy use falls back to the quick check until the quota resets.
- **Speed.** An analysis takes 7–17 s typically (median and 90th percentile in the judges' runs), and up to 58 s.
- **Language.** Hinglish is handled by word lists and prompt rules, and was tested by one tester persona. Other languages are untested.
- **Bundle source.** The website's source is not in this repository, so UI changes are patches and companion scripts.
- **Accessibility.** Automated checks (axe-core, WCAG 2.1 AA rules) find no serious issue on the landing page or any workspace stage, and keyboard focus is checked; no screen-reader pass with NVDA or VoiceOver has been done.
- **Mobile load.** On a throttled mid-range phone profile (4x CPU, 1.6 Mbit/s) the landing page's largest paint takes about 4.5 s on the live site. It waits for the main script; see [docs/evidence/council/f-0008/investigation.md](docs/evidence/council/f-0008/investigation.md).
- **Festival dates.** Only 2026 and 2027 are in the holiday data, from the central government (Delhi) lists. Regional dates and moon-sighting festivals (Eid) can differ; the checker says so and always asks rather than deciding. Festivals not on those lists (for example Onam, Pongal by name) are only flagged as "which date?".
- **Calendar storage.** The calendar is kept in this browser only (encrypted with your history). It does not sync between devices, and desktop reminders work only while a BriefReady tab is open; export to `.ics` or Google Calendar for reminders elsewhere.
- **Answer check.** The non-answer check uses English, Hinglish, Hindi and Marathi word lists, so a non-answer phrased another way can still reach the freelancer, who decides.
- **Client replies.** Each reply is checked against the first request and up to nine earlier replies (40,000 characters in total); older replies are left out first. Reply conflicts are measured on a small synthetic set whose labels were written with AI help and not yet reviewed by a person.
- **Trades.** Trade detection uses word lists. A trade described only in unusual words is missed; the user can pick it by hand. Photo slips and chat screenshots go through the general image upload, with no trade-specific reading.

## Roadmap

1. Run the locked test split of the 120-request extraction set and publish the results (the reply-scenario test split was run once, on 13 Dec 2026).
2. Write the questions in the client's own language, for example Hindi.
3. Keep the holiday data current each year (the 2028 list is due in mid 2027), and add state lists.
4. Have a person review the reply-scenario labels, then grow the set beyond 60 scenarios.
5. Enforce the Content-Security-Policy after a week of clean reports from real sign-in and Gmail use.
6. Do a full screen-reader pass.
7. Move to a paid Gemini key before real client data, and harden the in-browser file parsers in the next app rebuild.
8. Paint the landing page as plain HTML first, so the largest paint on a slow phone does not wait for the main script (finding F-0008).
