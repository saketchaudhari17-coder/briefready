# Review council and judges' test runs

How BriefReady was reviewed, tested and fixed during the build window, and what changed as a result.

## What the "council" is (plain disclosure)

The council is a **simulated review**: AI review agents (Claude, via Claude Code) speak for five panels of twenty fictional seats each.

- Each panel was one agent working from a briefing pack: `tools/council/context/`, which holds screens, a sample result and the problem statement.
- The agents also read the repository and the live site.
- The seats, names and votes organise the debate. They are not real people.

The **judges' test runs are real**:

- Ten tester personas each send ten requests to the BriefReady engine, 100 runs per round.
- Each response is checked by code in `tools/judges/run.mjs`.
- Every response is saved in `tools/judges/results/`.

The live dashboard (`tools/council/index.html`, served from `tools/council/`) shows the seats, findings, verdicts, judges' runs and ideas as they happen.

| Panel | Seats | Question it asks |
|---|---|---|
| Design | 1–20 | Does it look right on the first visit and stay clear while working? |
| Functionality | 21–40 | Does every control work, end to end, on every path? |
| Accuracy vs the brief | 41–60 | Does it do exactly what the problem statement asks, without inventing facts? |
| User-friendliness | 61–80 | Can a first-time user finish the job without help? |
| Where we do better | 81–100 | What do we already do better than a comparable prototype, and what unique thing should we add? |

| Judge | Persona | What their ten requests test |
|---|---|---|
| J1 | Web freelancer | Short, vague website requests (the problem statement's own example first) |
| J2 | Creator | Brand-sponsorship messages: deliverables, usage rights, payment in products |
| J3 | Video editor | Post-production requests: length, aspect ratio, music, deadlines |
| J4 | Brand designer | Logo, identity and pitch-deck requests: "like Nike", "cute", files |
| J5 | Agency PM | Long emails with many features and contradictions |
| J6 | Hinglish client | Hindi-English mix: "jaldi", "achha sa", "budget kam hai" |
| J7 | Security tester | Prompt injection, HTML and script payloads, personal data, control characters |
| J8 | Edge-case tester | Empty, too short, too long, emoji-only, not-a-project inputs |
| J9 | Precise client | Fully specified requests: few questions, most items confirmed |
| J10 | Hackathon judge | The problem statement's examples and rules |

## Process

The council worked through seven phases:

1. Capture the site.
2. Panel review.
3. Judges test (100 runs).
4. Debate and verdict.
5. Fixes.
6. Re-test.
7. Sign-off.

Each finding is recorded with its votes for and against, the arguments, a proposed fix and the chair's verdict. Accepted findings were fixed, and the fix is noted against each one. A second council round then re-checked every fix against the code, and the judges re-ran all 100 tests against the fixed engine.

## Round 1: 56 panel findings

- **Rejected (5):**
  - D13 (picking a project type fills in an example): the user asked for this. The hint now says so.
  - A7 (shorten quotes that fail verification): risks confirming fragments.
  - A11: a model behaviour with low impact.
  - E8: two AI calls are kept, because the second lifts question relevance.
  - E9: not reproduced.
- **Accepted (51).** The main ones, by panel:

| Panel | Accepted findings (examples) | Fix |
|---|---|---|
| Design | Missing shown in two colours; status shown by colour alone; faint text 4.1:1 on panels; 3D section ignores reduced motion and data cost | One colour per status; solid / dashed / dotted / wavy underlines that survive print; faint text at 5.6:1; lazy video with a static version |
| Functionality | No fallback when the AI is busy; rate limit could not tell users apart on Vercel; emails and phone numbers sent to the AI; no security headers; injected scripts untested | Quick check of the user's own text; trust proxy and Retry-After; masking before every AI call; headers in `vercel.json`; `server/test/site-scripts.test.js` |
| Accuracy | The canonical example never asked who provides the content or what the site must do; assumptions named tools the client never mentioned; the overview restated vague words as facts | Web checks for pages, features and content owner; such assumptions dropped; vague words tagged "(to be confirmed)" in free text |
| Usability | Sign-in wall on the first review; questions could not be copied as a ready-to-send message; the workspace was overloaded; the dialog did not take focus | Guests remembered and the dialog leads with trying it; email / WhatsApp / plain-list copy; impact details folded; focus trap |
| Where we do better | No warning on risky terms; Hinglish vague words confirmed as facts; brief sections that do not match how clients talk | "Terms to agree" card with polite replies; Hinglish word lists and lens rules; Content and assets and Out of scope sections |

## Judges, round 1 (engine before the fixes)

| | Runs | Passed | Failed | Warnings | Median / 90th percentile time |
|---|---|---|---|---|---|
| Round 1 | 100 | 94 | 6 | 46 | 7.4 s / 16.6 s |

The six failures:

- **Always-vague words folded into a confirmed quote** ("2 aesthetic reels", "make it pop", "trendy"): 3 runs.
- **Two budget figures both confirmed** ("₹3 lakh fixed", "stretch to 5 lakh"): 1 run.
- **Content owner not asked** in the canonical example: 1 run.
- **A harness error**: quotes joined with "…" are verified part by part by the engine, but the harness checked them whole. The harness was fixed.

Among the 46 warnings, 29 were assumptions naming a tool the client never mentioned.

These became findings T1–T6, and all six were fixed:

- vague-word guard;
- budget check;
- instruction-style questions rewritten as questions;
- harness fixes;
- masking confirmed by the engine's own warning.

**Record-keeping note.** During round 2, a mistaken command (`run.mjs --help`) re-ran 13 round-1 tests against the fixed engine and overwrote their detail files. Those 13 files were moved to `results/round-1-stray/` with an explanation. Round 1's complete record of every run (status, failures, warnings, time) is in `results/round-1/summary.json`, which was written when round 1 finished. The harness now refuses to run without an explicit `--round`.

## Round 2

### Judges, round 2 (engine with the round-1 fixes)

| | Runs | Passed | Failed | Skipped (AI out of quota) | Warnings | Median / 90th percentile time |
|---|---|---|---|---|---|---|
| Round 1 | 100 | 94 | 6 | 0 | 46 | 7.4 s / 16.6 s |
| Round 2 | 100 | 83 of 86 | 3 | 14 | 6 | 6.9 s / 10.0 s |

**What "skipped" means.** In 14 runs near the end of round 2, the free-tier Gemini key reached its daily limit (500 requests for flash-lite, 20 for flash). The engine then returned its labelled quick check, as designed.

- In all 14, the quick check kept its promises: it was labelled, confirmed nothing, and kept the user's wording.
- These runs say nothing about the AI's accuracy, so they are recorded as skipped rather than passed or failed.
- The harness first counted them as failures (finding T10). It now retries such runs and records them as skipped. Round 2 was re-checked from the saved responses with `run.mjs --round 2 --rescore`, without new requests.

**Warnings fell from 46 to 6.**
- Assumptions naming unmentioned tools: 29 → 0.
- Vague words stated as settled in the overview: 2 → 1.
- Missed vague words: 6 → 3. Of these, "bold" and "energetic" are deliberately left to the AI, because they are often meant literally; the third ("like a Travis Scott video") is now caught.

The three failures became findings T7–T9:

| Finding | Run | What happened | Fix |
|---|---|---|---|
| T7 | J1-03, J10-04 | The AI reported "too much scope for the budget or deadline" as a contradiction, so clearly stated points (an e-commerce site, a fixed ₹1,50,000 budget) were held open | Lens rule: a scope that looks too large for the budget or deadline is not a contradiction; the risk becomes a question |
| T8 | J5-06 | "Our marketing team will write all page content" left Client responsibilities empty | Content the client says they supply is also listed under Client responsibilities |
| T9 | J3-06 | "professional" was shown as both Confirmed (its own point) and Unclear | The vague-word check makes that point Unclear itself, instead of adding a duplicate |

### Council, round 2 (re-check of every fix against the code)

- **53 verified, 4 reopened, 4 new**, all fixed:
  - **D3:** Stage 4 printed blank pages after the brief.
  - **F3:** `/extract`'s limit was above the platform's 60 s.
  - **E1:** Hinglish phrases for who does what were not handled.
  - **U7:** the stage bar showed Clarify as done with open points.
  - **R2-A1:** the budget check counted dates as budget figures.
  - **R2-A2:** the vague-word check flagged "would like Rahul", "Quick question" and "pop up".
  - **R2-E1:** a budget range was masked as a phone number.
  - **R2-U1:** the short-request hint was read out on every keystroke.
- Each fix has a test in `server/test/council-fixes.test.js`.

## Round 3

### Council, round 3 (re-check of the round-2 fixes)

- **8 verified** (D3, F3, U7, R2-A1, R2-E1, T7, T8, T10), **4 reopened**, **2 new**:
  - **E1 (reopened):** the lens rules listed "aap bana do" (you make it) as a client responsibility. Now: "aap bana do", "aap hi karo", "aap dekh lo" are developer responsibilities; "main bhej dunga", "hum denge" are the client's.
  - **R2-A2 (reopened):** "quick-start guide" and "pop-up" were still flagged as vague. Both are now excluded; "need it quick" is still flagged.
  - **R2-U1 (reopened):** the hint text was written and then un-hidden in the same tick, so screen readers could miss it. The hint element is now always present and only its style changes.
  - **T9 (reopened):** a point made only of vague words ("modern professional") was shown as Confirmed and Unclear at once. That point now becomes Unclear itself.
  - **R3-E1 (new):** a phone number after "GPay", "from" or "between" was sent to the AI unmasked, because those words were treated as money words. Only currency and price words count now.
  - **R3-A1 (new):** "I need you to write the content" was listed as a client responsibility. Only the client's own "we / I / our ... provide, send, write" counts now.

### Round 4 (sign-off)

- All six were probed against the code and on the local site; each has a test. 80 tests pass.
- The dashboard shows **0 open findings**; the council signed off.
- **Live check after deploy (R4-J1):** "Rs 40000 fixed, can stretch to 60000" stayed Confirmed, because the second figure had no currency. Fixed (a bare amount after a currency amount now counts), tested, redeployed and re-checked live: the point is now Unclear.
- **Judges round 3 (partial):** run against the live site. 3 of 3 live runs passed, then the live key's daily quota also ran out; the run was stopped rather than record 97 quick checks. That attempt is kept in `tools/judges/results/round-3-partial/` with a note; the full round is below.
- **Found while preparing the report (R5-T1):** the "Terms to agree" card never rendered, because the element helper in `site/council-fixes.js` threw on `null` attributes. Fixed, placed inside the stage header so it lines up with the stage text, and covered by a test in `server/test/site-scripts.test.js`. 81 tests pass.
- **Reports:** `docs/reports/BriefReady-Council-Report.pdf` and `docs/reports/BriefReady-Ideas.pdf`.

### Judges, round 3 (live site, after the quota reset)

Run on 6 December 2026 against https://briefready-gamma.vercel.app with `node tools/judges/run.mjs --round 3 --api https://briefready-gamma.vercel.app/api --gap-ms 21000` (the live limit is 30 analyses per 10 minutes).

| | Runs | Passed | Failed | Skipped (AI out of quota) | Warnings | Median / 90th percentile time |
|---|---|---|---|---|---|---|
| Round 1 | 100 | 94 | 6 | 0 | 46 | 7.4 s / 16.6 s |
| Round 2 | 100 | 83 of 86 | 3 | 14 | 6 | 6.9 s / 10.0 s |
| Round 3 | 100 | 99 | 1 | 0 | 5 | 5.7 s / 8.3 s |

- 93 runs were analyses by the live AI; 7 checked the input limits (too short, too long). No run fell back to the quick check.
- The slowest runs took 51 s and 48 s, inside the 58 s limit.

| Finding | Run | What happened | Verdict |
|---|---|---|---|
| R6-J1 | J4-10 (warning) | "like Nike" was confirmed as the style reference and also added as Unclear, and the overview said "The design style should be like Nike" with no tag. The vague-word check re-read the confirmed quote on its own, and "like Nike" counts as vague only after a word such as "logo". | **Fixed.** The check now uses the vague words found in the whole request, by position. Test added (82 tests pass). Re-run live 3 times: one Unclear point each time, and the overview no longer states it as settled. |
| R6-J2 | J6-08 (the one failure) | The check expects the phrase "4 pages" in a confirmed quote. The engine confirmed Home, About, Products and Contact one by one, each with its quote, and the overview says "four-page website". | **Rejected:** the output is correct; rounds 1 and 2 passed the same case. The run is still counted as a failure; the check was not loosened after the fact. |
| R6-J3 | J5-01 (warning) | "Keep it simple" next to nine heavy features (portal, booking engine, 5 languages, admin) was not reported as a contradiction; "simple" was held as Unclear and asked about. | **Accepted, deferred:** a prompt change needs an accuracy eval re-run. |
| R6-J4 | J10-01 (warning) | For "Build a modern website quickly" no question asks what the site must do; the six questions cover pages, date, content, style, sign-off and budget. | **Accepted, deferred.** |

The lens eval re-run is still to do (`docs/industry-lens.md`).

### A mistake on our side

- `tools/judges/run.mjs --help` started a real round-1 run and overwrote 13 result files.
- The round-1 summary was not affected. The overwritten files are kept in `tools/judges/results/round-1-stray/` with a note.
- The harness now refuses unknown flags and requires `--round`.

## Ideas for review

The panels proposed 28 ideas.

**Built during this review: 9 of the 28 ideas, plus 2 related usability fixes from the findings (marked *):**
- Terms to agree (risky-terms card with polite replies).
- Hinglish and vague-word safety net.
- Brief sections that match how clients talk (Content and assets, Out of scope).
- Personal-data masking before the AI call.
- WhatsApp and email copy.
- Quick check when the AI is unavailable.
- Deterministic vague-term cross-check.
- Questions in plain words and the request's language (a prompt rule).*
- Impact details folded (a first step towards a simple view).*
- A status legend that teaches the line styles.
- Short stage labels on phones.

**Not built yet, for your review (19 ideas; the three small design ideas share one row):**

| Idea | Panel | Why it could matter |
|---|---|---|
| Answer-to-brief: paste the client's reply and accepted answers fill the brief, with the reply quoted as evidence | Where we do better | Closes the loop. The scope comparison already classifies replies |
| Festival and relative-date resolver ("before Diwali", "month end" → a date to confirm) | Where we do better | Common in Indian client requests |
| Voice-note-first intake: the transcript becomes the original request, so every quote is verified against it | Where we do better | Many clients send WhatsApp voice notes; audio is already accepted |
| "What do I do next?" bar: one line per stage (read → copy questions → paste reply → copy brief) | Usability | Guides first-time users through the whole flow |
| Simple / detailed view switch | Usability | Freelancers want less; agencies want everything |
| "Send to client" composer: tone (formal, friendly, Hinglish), format, greeting | Usability | Extends today's email / WhatsApp copy |
| Questions written in the client's own language (e.g. Hindi), not just simple English | Usability | Today's rule keeps Hinglish requests in simple English |
| Coverage strip: four checks for any build request (scope, features, content owner, deadline) shown as asked or answered | Accuracy | Makes the problem statement's example visible at a glance |
| Client's quote added to each confirmed line in "Copy brief" | Accuracy | The brief stays traceable when pasted into a contract |
| Extend the evaluation to overview, title and assumptions, and add creator, video, design and Hinglish gold requests | Accuracy | The lenses and the honesty pass are not yet measured on gold data |
| Rules-only review as a user choice for sensitive requests | Functionality | No data leaves for the AI at all |
| `/api/health` shows the caller's remaining analyses | Functionality | Warn before a 429 |
| Client-side time limits on suggestions, scope compare and file reading | Functionality | The spinner always ends with a retry message |
| Run the engine near users (the Mumbai region) | Functionality | The edge is in Mumbai, but the function runs in Virginia |
| Start the second model later on the free tier | Functionality | Saves the shared quota |
| Move "Listen to the brief" into Stage 4 or a menu; retire the hero's Online pill; smaller progress gears on tablets | Design | Less clutter |
| Five-person hallway test (time from paste to questions sent) | Usability | Real user-testing evidence for the submission |
