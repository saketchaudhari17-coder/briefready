# BriefReady master execution state

Source of truth for continuing the "Master engineering and product improvement" work. Updated after every stage.
Numbers here come from files under `docs/evidence/`; anything not measured says "Not measured".

## Stage 0: source inspection and baseline (2026-12-14)

### Sources read (once)

| Source | Copy used | Note |
|---|---|---|
| BriefReady-How-It-Works.pdf | `docs/reports/BriefReady-How-It-Works.pdf` | Identical to the copy in Downloads (same checksum). Text already in `docs/evidence/council/pdf/how-it-works.txt`. |
| BriefReady-Final-Report.pdf | `docs/reports/BriefReady-Final-Report.pdf` (17 pages) | The copy in Downloads is an OLDER version: its Section 07 names "Scope changes across replies" as Improvement 3; the repo copy names "Offline Vendor Mode". `docs/reports/final/` holds the same file as `docs/reports/`. |
| BriefReady-Prompt-Pack-2.pdf | Downloads only (6 pages) | Not in the repository. Items A1-A15, B1-B8, C1-C6. |

### Implementation map (from the code, not the docs)

| Area | Where | Finding |
|---|---|---|
| Website | `site/` | Prebuilt bundle `site/assets/index-*.js` plus non-minified companion scripts (`council-fixes.js`, `trades.js`, `calendar*.js`, `lens.js`, `email-import.js`, `answer-link.js`, `secure-store.js`, `desk3d*.js`, ...). |
| `client/` | `client/src` (Vite + React) | Has `App.jsx`, components and a build script. Whether it is the source of the shipped bundle is NOT yet verified (Module H). Earlier work in this project treated it as a preview only. |
| API | `server/src` | Node 26, Express 5, Zod. Routes in `routes/analyze.js`; pipeline `ai/pipeline.js`; checks in `analysis/`, `validate/`, `security/`. Stores no request text. |
| Engine rules | `server/src/analysis/trades.js` | Copied into the browser as `site/trades-browser.js` by `tools/build-browser-trades.mjs`. |
| Trades | `server/src/data/trades/*.json` | 12 trades (the 8 in the brief plus installer, gifting, movers, salon). |
| Auth and data | `firebase.json`, `firestore.rules`, `site/firebase-config.js` | Google sign-in (optional); Firestore holds answer links only. |
| Browser storage | `site/secure-store.js` | AES-GCM history in local storage, key in IndexedDB. |
| Calendar | `site/calendar.js`, `site/calendar-core.js` (commit b650e0d) | EXISTS: workstreams, tasks, recurrence, occurrence status, move to day. Not listed in Final Report Section 04 (Prompt Pack A5). |
| Tests | `server/test` (node --test), `tests/firestore` (emulator), `tests/browser` (Playwright + axe), `scripts/security-check.mjs` (runs all of these plus audits) | |
| Evaluation | `server/eval` | 120-request extraction set (validation split scored; locked test split not run), reply scenarios, vendor-40 (new). |
| Deploy | Vercel project `briefready` (`vercel.json` services: `site`, `server`) | Deployed from the local working tree with `vercel deploy --prod`. |

### Git state at baseline

- Branch `main`, HEAD `89fbf34` (see `docs/evidence/baseline/commit.txt`). `origin/main` is `124ce03`: 4 vendor commits are local only.
- Vendor Step 5 (40-request dataset, `vendor-eval.js`, engine fixes) is uncommitted.
- Production was deployed on 2026-12-14 (`briefready-1o4v47le7`) from the working tree, so it includes the uncommitted Step 5 engine fixes. The live site therefore does not match any commit yet.
- Commits on main: 106; with a Claude co-author line: 86 (the Final Report says 76 of 85; it was true at the time it was written).

### Baseline results (`docs/evidence/baseline/`)

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Server tests | `cd server && npm test` | 254/254 pass, 0 skipped. 213 before the vendor work, 170 at the report's commit b8f4a27: tests were only added. | `server-tests.txt` |
| Security check (16 checks: server tests, Firestore emulator 18/18, browser privacy 7/7, CSP, XSS, headers, audits, SBOM, licences, secret scan, 126 injection cases, rate limits) | `node scripts/security-check.mjs` | First run 14/16: SBOM and licence checks found 0 components because the local `node_modules` was older than `package-lock.json`. After `npm ci` (no tracked file changed): 16/16. | `security-check.txt`, `security-check-after-npm-ci.txt` |
| Browser journeys (Playwright + axe on a local copy; API in quick-check mode, no AI calls) | `cd tests/browser && node council-journeys.mjs <out>` | 18/21 now; 19/21 on commit 124ce03 (before the vendor work). The report says 20/21. | `journeys.txt`, `journeys-at-124ce03.txt`, `journeys/` |
| Client build | `cd client && npm run build` | Pass (240.5 KB JS). The shipped site bundle is a different, larger file. | `client-build.txt` |
| Extraction evaluation (validation split, cached runs re-scored, no AI calls) | `node eval/score.js --config <c> --split validation` | Reproduces the committed reports exactly: baseline F1 88.9%, v3 94.9%, v3 few-shot 94.9%. | `extraction-rescore-*.txt` |
| Vendor 40 (new; live gemini-3.5-flash-lite) | `node --env-file=.env eval/vendor-eval.js --live --concurrency 1 --delay-ms 15000` | 40/40 scored. Extraction micro precision 81.0%, recall 83.6%, F1 82.3% (TP 158, FP 37, FN 31). Unsupported confirmations: 0 of 195. | `server/eval/reports/vendor-40.md` |

Failing journeys:
- **J3.axe**, colour contrast: one `.bg-ochre/20` badge on each workspace stage for the catering request. NEW: passes at 124ce03 and fails now, so the vendor work introduced it. It must be fixed before vendor Step 5 is committed. A one-viewport axe probe did not reproduce it, so the exact element is still to be found.
- **J4.overflow**, 24 px sideways scroll at 320 px on the workspace. Also fails at 124ce03, so it predates the vendor work. The report's 20/21 does not show it.
- **J7.lcp**, mobile largest paint 8.9-9.5 s on the local throttled profile. The report's 4.5 s was measured on the live site with a different script, so the two numbers are not comparable.

### Decisions already made (by the user)

- Trade data is extended in place in `server/src/data/trades/` ("Extend in place"), not a new `data/trades/` folder.
- Production deploy on 2026-12-14: approved ("deployy").
- Push after vendor Step 5: confirmed again on 2026-12-14 after both new briefs said not to push (answer: "Push after Step 5"). Other pushes still need a new go-ahead.
- Frontend: rebuild as a clean React + Vite source tree in the repo (2026-12-14). Reproduce current features first, verified by the existing journeys; retire the bundle only once the rebuild passes them.
- Trade files: keep all 12 in `server/src/data/trades/`; map the brief's eight file names to them in the docs (2026-12-14).
- The "Complete product transformation" brief (second paste) supersedes the "Master engineering" brief. It arrived cut off in Part 11 (after "Tier 0 ... Deferred non-critical work").

### Open questions for the user

See the end of the Stage 0 report.

### Known limitations carried forward

- Website source for the shipped bundle: not confirmed (Module H gate).
- Vendor live-engine evaluation: rate-limited on the free Gemini tier; the paced re-run is in progress.
