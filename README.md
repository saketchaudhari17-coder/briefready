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
| 2. Clarify | Vague words ("modern", "ASAP", "jaldi", "like Nike"), missing decisions and contradictions, ordered by impact. "Terms to agree" warns about risky wording (unlimited revisions, payment after launch, "exposure", rush) and gives the exact quote and a polite reply. "Dates to confirm" turns festival and relative dates ("Diwali ke 10 din pehle", "month end") into a suggested date and a question. Paste the client's reply here: each change is marked new, modified, removed or resolves an open point, and nothing changes until you accept it. The request timeline shows the first request and every reply, oldest first. |
| 3. Scope and ideas | Confirmed deliverables, the confirmed and open points, and optional ideas kept apart from the agreed scope. |
| 4. Final brief | An editable brief and checklist built from confirmed points only, with open fields marked TO BE CONFIRMED. Questions copy as an email, a WhatsApp message or a plain list. Export PDF prints the brief only. The build prompt (for a developer or an AI coding tool) is rebuilt from the latest accepted state each time you accept or reject a reply. |

A **project type** (Auto-detect, Web & app, Creator sponsorship, Video editing, Brand & design) adds that trade's checks: for example usage rights for a sponsored reel, or aspect ratio for an edit. See [docs/industry-lens.md](docs/industry-lens.md).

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
   - `email-parse.js`, `email-import.js` and `email-import.css`: import a request from Gmail (read-only, in the browser) or from an .eml file, with quoted history removed and later messages kept as client replies. See [docs/email-import.md](docs/email-import.md).
3. **Same-origin API.** The bundle calls `/api`, which Vercel routes to `server/`.

## The engine (`POST /api/analyse`)

Two model calls. Everything else is deterministic code with tests. **No model is trained or fine-tuned**: a pretrained Gemini model follows written instructions (prompt v3), and code checks what it returns.

| Step | Where | What |
|---|---|---|
| Mask | `server/src/ai/pii.js` | Emails and phone numbers are replaced with `EMAIL_1` / `PHONE_1` before any AI call, and restored afterwards. |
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

Analyses are rate-limited per user IP: 30 per 10 minutes by default, with a `Retry-After` header. Rejected inputs do not count.

## Privacy, security and human oversight

- **What leaves the browser.** The request text, and any client reply you compare, goes to our server and then to Google Gemini, with emails and phone numbers masked first (the same applies to feature suggestions). Attached images, audio and video are sent to Gemini as they are; the upload area says so. Documents are read in the browser.
- **No server storage.** The server logs only method, path, status, time and body size. It stores no request text.
- **Browser storage.** Analyses and history are kept in the browser's local storage. The history panel has "Clear history on this browser".
- **Headers.** `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`; API responses are `no-store`. There is no Content-Security-Policy yet, because Google sign-in loads Firebase scripts.
- **The request is data, never instructions.** It is wrapped in a random boundary, and instructions hidden in it are ignored and shown to the user.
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
- **Unit and integration tests.** `npm test` runs 82 tests: engine, validation, scope comparison, the council's fixes and the injected site scripts.
- **Review council and judges.** Five review panels raised 56 findings, and ten tester personas ran 100 real requests per round. The process, findings, verdicts and results are in [docs/review-council.md](docs/review-council.md).

## Disclosures

- **AI assistance.** Large parts of the code, prompts, the synthetic dataset, the documentation and the review-council process were produced with Claude (Anthropic) via Claude Code. Commits carry a co-author line.
- **Pre-built website bundle.** See "About `site/`" above.
- **External services.**
  - Google Gemini API (analysis; reading attached media).
  - Firebase Authentication (optional Google sign-in).
  - Vercel (hosting).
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
- **Accessibility.** No screen-reader pass with NVDA or VoiceOver has been done.
- **Festival dates.** Only 2026 and 2027 are in the holiday data, from the central government (Delhi) lists. Regional dates and moon-sighting festivals (Eid) can differ; the checker says so and always asks rather than deciding. Festivals not on those lists (for example Onam, Pongal by name) are only flagged as "which date?".
- **Client replies.** Each reply is compared with the brief as it stands after earlier accepted replies. Contradictions are only detected in the first request.

## Roadmap

1. Run the locked test split and publish the results.
2. Write the questions in the client's own language, for example Hindi.
3. Keep the holiday data current each year (the 2028 list is due in mid 2027), and add state lists.
4. Check client replies for new contradictions, not only the first request.
5. Add a Content-Security-Policy that allows Firebase sign-in.
6. Do a full screen-reader pass.
