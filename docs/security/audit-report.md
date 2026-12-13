# BriefReady security audit report

13 December 2026 · audited commit `a875109`, fixes in commits `b48dc4e` … (see below) · method: STRIDE, LINDDUN,
OWASP ASVS 4.0.3 Level 2, OWASP Top 10 for LLM Applications 2025, OWASP risk rating.
Companion documents: [threat model](../threat-model.md) · [architecture inventory](architecture.md) ·
[test evidence](../evidence/security-report.md) · [live injection sample](../evidence/injection-live.md).

## Summary

No website is unbreakable, and this one does not claim to be. What changed is that every claim below is now
backed by a repeatable test, and the limits are written down. BriefReady keeps no database of requests; the
work focused on what leaves the browser, what the AI is allowed to decide, who can read a shared link, and what is
left on a device.

- **28 issues** found and fixed or reduced (6 high, 15 medium, 7 low); **all 6 open gaps** from section 13 of the
  technical guide are closed in code, two of them partly because the rest is a platform or owner decision.
- **New automated security tests:** 24 in the server suite, 18 Firestore emulator tests, 7 browser tests, all
  passing alongside the original 111 (now 135 server tests in total).
- `node scripts/security-check.mjs` runs everything (tests, rules on the emulator, CSP with the policy enforced,
  headers, dependency audit, SBOM, licence check, secret scan of the full history, injection corpus, rate-limit
  flood, storage encryption) and writes `docs/evidence/security-report.md`.
- **Not yet live.** Nothing here is pushed or deployed. Several controls also need console steps only the owner
  can do (Firestore rules and TTL, Upstash, key restrictions). See the checklists at the end.

## Vulnerabilities

Severity uses OWASP likelihood x impact. "Test" names the file that proves the fix.

| # | Severity | Area | File(s) | Issue | Fix applied | Test | Status |
|---|---|---|---|---|---|---|---|
| 1 | High | Abuse / cost | `server/src/rateLimit.js` (removed) | Rate limit counted per serverless instance, so it did not hold; IP read from client-controllable `X-Forwarded-For` | Shared Upstash counter, HMAC-hashed IP from `x-vercel-forwarded-for`, per-user limit, global daily AI budget, half-limit fallback | `server/test/security-api.test.js` | Fixed `b486515` |
| 2 | High | Access control | (no rules in repo) | Answer links: no committed rules, so listing, overwriting answers or changing questions could not be ruled out | `firestore.rules`: no list, strict create, submit once, no question changes, no delete | `tests/firestore/rules.test.js` | Fixed `8731213` |
| 3 | High | Privacy at rest | bundle storage | All history and the landing draft stored as plain JSON in localStorage | AES-256-GCM per value, non-extractable key, optional passphrase, verified migration | `tests/browser/privacy.e2e.test.js` | Fixed `153acb5` |
| 4 | High | Privacy / AI | `server/src/ai/pii.js` | Only emails and phones masked; Aadhaar, PAN, GSTIN, UPI, bank, card numbers, API keys, passwords and URL tokens reached Gemini | Validated detectors (checksums, context), offsets preserved | `server/test/pii-extended.test.js` | Fixed `b48dc4e` |
| 5 | High | LLM01 | pipeline | Prompt injection never measured; no deterministic flag | 126-case corpus with a worst-case model; detector incl. Hinglish, Devanagari, homoglyphs, invisible and bidi characters | `server/test/injection-corpus.test.js` | Fixed `dbe57b1` |
| 6 | High | Supply chain | repo | No audit, SBOM, licence check, Dependabot, CI or secret scan | All added; 0 production vulnerabilities; 0 secrets in history | `scripts/security-check.mjs` | Fixed |
| 7 | Medium | Authentication | `server/src/app.js` | Sign-in token sent but never verified | RS256 verification (issuer, audience, expiry); bad token = 401 | `security-api.test.js` | Fixed `b486515` |
| 8 | Medium | Expiry | `site/answer-link.js` | Expiry stored as text and never enforced; no TTL | Timestamp expiry checked in rules; TTL field override; friendly expired state | `rules.test.js` | Fixed `8731213` |
| 9 | Medium | Revocation | `site/answer-link.js` | A leaked answer link could not be stopped | Revoke secret (SHA-256 in rules), "Turn off link", wipe revokes own links | `rules.test.js`, `client.test.js` | Fixed `8731213` |
| 10 | Medium | Bearer links | `site/brief-link.js`, `site/answer-link.js` | Links called "private"; no notice; no protection when forwarded | Notices; passcode lock (AES-256-GCM, PBKDF2 600k); soft expiry labelled as such | browser test (locked brief) | Fixed `153acb5`, `8731213` |
| 11 | Medium | Headers | `vercel.json` | No CSP, COOP or CORP | Strict CSP (hashed inline scripts, no `unsafe-eval`), stricter page policy for `/brief/` `/answer/`, COOP, CORP, wider Permissions-Policy | `privacy.e2e.test.js` (CSP enforced), header check | Fixed `ca54553` (report-only) |
| 12 | Medium | XSS | all render paths | Never tested end to end | Corpus through results, share links, answer links, .eml, file names | `privacy.e2e.test.js` | Fixed (no defect found; now proven) |
| 13 | Medium | Uploads | `server/src/ai/extract.js` | Declared MIME type trusted; file name sent inside the AI prompt | Magic-byte check; name cleaned and not sent | `security-api.test.js` | Fixed `b486515` |
| 14 | Medium | Metadata | `extract.js`, browser | Image EXIF/GPS sent to Gemini | Removed in the browser (re-encode) and on the server (JPEG/PNG/WebP chunks) | `security-api.test.js` | Fixed `b486515`, `153acb5` |
| 15 | Medium | Consent | browser | Media sent without a per-file consent step | Dialog before each image, audio or video upload | manual (browser) | Fixed `153acb5` |
| 16 | Medium | Logs | `app.js`, `gemini.js` | Any URL path and upstream error text logged | Known paths only; status + error class only | canary test | Fixed `b486515` |
| 17 | Medium | Errors | `app.js` | Generic but untraceable 500s | Opaque error ID matched to one log line | `security-api.test.js` | Fixed `b486515` |
| 18 | Medium | ReDoS | `pii.js` | Email regex quadratic: 465 ms on 20k characters | Anchored, linear patterns: 14 ms worst case | `pii-extended.test.js` | Fixed `b48dc4e` |
| 19 | Medium | Request hygiene | `app.js` | Non-JSON bodies parsed; no 415 | 415 before parsing; strict JSON | `security-api.test.js` | Fixed `b486515` |
| 20 | Medium | Session storage | `email-import.js`, bundle | Email replies kept in sessionStorage for the tab | Memory only; old copies removed on load | `privacy.e2e.test.js` | Fixed `153acb5` |
| 21 | Medium | Transparency | UI, docs | Gemini free-tier terms not shown | `GEMINI_TIER` in `/api/health`, privacy panel, preview and privacy page | manual | Fixed `153acb5` |
| 22 | Low | IDs | `answer-link.js` | `Math.random` fallback for link IDs | Web Crypto only, unbiased 6-bit mapping | `client.test.js` | Fixed `8731213` |
| 23 | Low | Answer page | `site/answer/view.js` | Reopened link showed questions and submitted answers | Status only | code review | Fixed `8731213` |
| 24 | Low | LLM07 | pipeline | Model could echo its instructions into results | Output guard (48-char shingles) | `injection-corpus.test.js` | Fixed `dbe57b1` |
| 25 | Low | Voice | browser | Speech audio sent to the browser vendor without notice | Note next to both voice buttons | manual | Fixed `153acb5` |
| 26 | Low | Built-in page | `app.js` | (regression found during testing) strict API CSP blocked the engine's own page | API CSP applied only after the static page | browser check | Fixed `153acb5` |
| 27 | Low | Disclosure | site | No security.txt or SECURITY.md | Added | header check | Fixed (this commit) |
| 28 | Low | Docs | README, PDF | Sign-in described as if it protected the API; rate limit overstated | Corrected in these documents | — | Fixed (PDF regeneration pending) |

## Files changed, by area

- **API:** `server/src/app.js`, `server/src/config.js`, `server/src/routes/analyze.js`, `server/src/ai/extract.js`,
  `server/src/ai/pii.js`, `server/src/ai/pipeline.js`, `server/src/ai/scope.js`, `server/src/ai/providers/gemini.js`,
  new `server/src/security/{auth,abuse,injection,media,outputGuard}.js`; removed `server/src/rateLimit.js`;
  dependency `jose` added.
- **Firestore:** `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `site/answer-link.js`, `site/answer/view.js`.
- **Browser privacy:** new `site/secure-store.js`, `site/boot.js`, `site/privacy-ui.js`, `site/pii-browser.js`
  (generated by `tools/build-browser-pii.cjs`), `site/security.css`; `site/index.html`, `site/brief-link.js`,
  `site/brief/view.js`, `site/brief/brief.css`.
- **Headers and disclosure:** `vercel.json`, `site/.well-known/security.txt`, `site/privacy/index.html`, `SECURITY.md`.
- **Tests:** `server/test/{pii-extended,security-api,injection-corpus}.test.js`, `server/test/fixtures/injection-corpus.js`,
  updated `server/test/{extract,site-scripts}.test.js`; `tests/firestore/*`; `tests/browser/*`.
- **Tooling:** `scripts/security-check.mjs`, `scripts/injection-live.mjs`, `.github/workflows/security.yml`,
  `.github/dependabot.yml`; root `package.json` got a version (needed by `npm sbom`).
- **Untouched:** the app bundle `site/assets/index-Dt7X07D1.js` (encryption works around it), the colour palette.

## Controls, threats and ASVS

| Control | Mitigates | ASVS 4.0.3 / OWASP LLM |
|---|---|---|
| Firebase ID token verification, 401 on failure, identity only from the token | TM-02 | V3.5.3, V4.1.1 |
| Shared rate limit, per-user quota, daily AI budget, 429/503 + Retry-After | TM-01 | V11.1.2, V11.1.4, LLM10 |
| Client IP from platform header only; HMAC-hashed keys | TM-01, LINDDUN identifiability | V11.1.4, V8.3.4 |
| Firestore rules (no list, strict create, submit once, revoke, expiry, no delete) | TM-04 – TM-08 | V4.1.1, V4.1.3, V4.2.1, V5.1.4 |
| Unbiased 128-bit link IDs from Web Crypto | TM-10 | V6.3.1 |
| Passcode-locked brief links (AES-256-GCM, PBKDF2-SHA-256 600k, random salt and IV) | TM-11 | V6.2.2, V6.2.5, V6.3.1 |
| Fragment-only links, no-referrer, no third-party script, no-store on share pages | TM-11, TM-12 | V8.3.1, V14.4.6 |
| Content-Security-Policy (report-only now), frame-ancestors, object-src, base-uri | TM-12, TM-19, TM-33 | V14.4.3, V14.4.7 |
| nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP, CORP; HSTS by Vercel | TM-33 | V14.4.4, V14.4.5, V14.4.6, V14.4.7 |
| Encrypted history (device key or passphrase), migration, private mode, auto-lock, wipe | TM-25, TM-26, TM-27, TM-29 | V8.2.2, V8.2.3, V6.4.1 |
| Expanded masking on every AI path, masked-text preview | TM-15 | V8.3.4 (data minimisation), LLM02 |
| Deterministic quote verification, schema validation, injection detector, output guard | TM-13, TM-14 | V5.1.4, LLM01, LLM05, LLM06, LLM07 |
| Media consent, EXIF removal, magic-byte check, file name kept out of prompts | TM-16, TM-17 | V12.1.1, V12.2.1, V12.3.1 |
| 415 / 400 / 413 generic errors, strict JSON, CORS allow-list, no-store | TM-20 | V13.1.5, V14.5.3, V8.1.1 |
| Linear-time regexes with input caps | TM-21 | V11.1.4 (resource limits) |
| Metadata-only logs, opaque error IDs, no upstream messages | TM-22 | V7.1.1, V7.1.2, V7.4.1 |
| Secret scan, no source maps, no `.env` tracked, audit, SBOM, licence check, Dependabot, CI | TM-23, TM-32 | V14.2.1, V14.2.4, V14.3.2, V2.10.4 |
| Gmail token in memory, read-only scope, revoked on close (pre-existing, verified) | TM-30 | V3.5.1, V8.2.3 |

## Automated security test results

Command: `node scripts/security-check.mjs` (full output in `docs/evidence/security-report.md`).

| Check | Command | Result |
|---|---|---|
| Server unit + integration (original 111 + 24 new) | `cd server && npm test` | 135/135 pass |
| Firestore rules + real `answer-link.js` against the emulator | `cd tests/firestore && npm test` | 18/18 pass |
| Browser: CSP enforced across flows, storage encryption, migration, session purge, wipe, XSS corpus | `cd tests/browser && npm test` | 7/7 pass, 0 CSP violations |
| Security headers (local copy with `vercel.json`) | part of the check | all present |
| Production dependency audit | `npm audit --omit=dev` | 0 vulnerabilities |
| SBOM + licence check | `npm sbom` (CycloneDX) | 107 components; MIT, Apache-2.0, ISC, BSD-3-Clause only |
| Secret scan, full history (68 commits) + site files | part of the check | 0 findings (2 public Firebase web keys allow-listed) |
| Prompt-injection corpus (structural) | `node --test test/injection-corpus.test.js` | 126/126 cases hold all guarantees; 126/126 flagged; 0/8 clean requests flagged |
| Masking | `pii-extended.test.js` | all types found; no false positives on budgets/dates; offsets exact in 2,000 random cases; no masked value in any AI request |
| Live model behaviour (sample) | `node --env-file=server/.env scripts/injection-live.mjs 30` | Inconclusive: only 1 of 30 cases completed (29 hit Gemini free-tier rate limits or timeouts). The 1 completed case was reported by the model and flagged. A slower rerun also stalled on the quota. Needs a paid key to measure. |

Dev-only test tools: `tests/firestore` reports 1 high and 13 moderate advisories, all inside the latest
`firebase-tools` (no fixed version yet). They are never deployed.

## Updated open-gap list (section 13 of the technical guide, plus new findings)

| Gap | Status |
|---|---|
| 1. Masking covered only the main analysis | **Fixed** (`bd332f2`), then widened to IDs, bank, cards and secrets (`b48dc4e`) |
| 2. Sign-in not checked by the server | **Fixed** (`b486515`): tokens verified; sign-in now only raises the rate limit, and is described that way |
| 3. Answer-link expiry recorded, not enforced | **Fixed in code** (`8731213`): rules enforce expiry, TTL configured in `firestore.indexes.json`. **Still open until the owner deploys the rules and TTL** (Firebase console / CLI) |
| 4. Share and answer links are bearer links | **Fixed** (`153acb5`, `8731213`): notices, passcode lock, revoke for answer links. Real expiry/revocation of brief links: **Still open** by design (no server copy); proposal below |
| 5. Free AI tier | **Partly fixed**: tier switch shown in the app and privacy page. **Still open:** a paid Gemini key (owner decision, billing) |
| 6. No CSP, no screen-reader pass | **CSP fixed** (`ca54553`), report-only until verified live. **Screen-reader pass still open** (needs NVDA/VoiceOver by a person) |
| New: PDF/DOCX parser limits (decompression ratio, page count, worker isolation) | **Still open**: the bundle is prebuilt; needs a rebuild of the React app. CSP already blocks pdf.js font eval |
| New: per-account encryption keys on shared browsers | **Still open**: needs a secret that is not on the device (server-side key service or passphrase per account) |
| New: Firebase App Check | **Still open**: needs console set-up; start in monitoring mode |
| New: revocation check for sign-in tokens | **Accepted risk**: needs Admin SDK credentials; tokens expire within 1 hour |

## Unresolved risks and next steps

1. **Deploy the Firestore rules and TTL** before (or together with) the new site. The new site writes v2 links; if
   the live rules are stricter in a different way, link creation fails until the rules are deployed.
2. **Configure Upstash** (Vercel Marketplace) and `RATE_LIMIT_SALT`. Until then each instance enforces half the
   limit on its own and logs one warning; the daily budget is then per instance too.
3. **Enforce the CSP** after a week of clean reports from real sign-in and Gmail use (these two flows could not be
   tested without real accounts).
4. **Paid Gemini key** before processing real client data.
5. **Real expiry/revocation for brief links** would need server-side storage: store the encrypted brief in
   Firestore with the same rules as answer links (expiry, revoke secret, no list), and put only its ID and the
   decryption key in the link fragment. The server would hold ciphertext only. Not built: it changes the
   no-server-copy promise, which is the owner's call.
6. **Parser hardening** (worker isolation, page and decompression limits) in the next React rebuild.
7. **Screen-reader pass** of the new dialogs (they use native `<dialog>`, labels and `role="alert"` messages).

## Manual configuration still required (not done by code)

**Firebase (project `briefready-answers`)**
- [ ] `firebase deploy --only firestore:rules,firestore:indexes --project briefready-answers` (from the repo root).
- [ ] Confirm the TTL policy on collection group `answerLinks`, field `expiresAt` (Firestore → TTL). Clean-up only.
- [ ] Legacy v1 links stop working on 28 Dec 2026 by rule; after that, delete leftover v1 documents (they have a text
      `expiresAt`, so TTL ignores them).
- [ ] App Check (reCAPTCHA Enterprise) for Firestore in **monitoring** mode; enforce after two clean weeks.

**Firebase (project `briefreadyai-10ab9`, sign-in)**
- [ ] Authorised domains: only `briefready-gamma.vercel.app` and `localhost`.
- [ ] Anonymous Auth: not used (answer links use a revoke secret instead), keep it off.

**Google Cloud**
- [ ] Restrict both public web API keys (`AIzaSyBw…`, `AIzaSyCr…`) by HTTP referrer (`https://briefready-gamma.vercel.app/*`,
      `http://localhost:*/*`) and by API (Identity Toolkit + Token Service; Cloud Firestore respectively). Make sure
      the Generative Language API is **not** allowed for them.
- [ ] Gmail OAuth client: JavaScript origins exactly `https://briefready-gamma.vercel.app` (+ localhost for testing);
      scope `gmail.readonly` only.
- [ ] Gemini: move the server key to a billed Cloud project, then set `GEMINI_TIER=paid`; restrict that key to the
      Generative Language API.

**Vercel**
- [ ] Add Upstash Redis from the Marketplace (sets `KV_REST_API_URL`/`KV_REST_API_TOKEN`) or set
      `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`.
- [ ] Set `RATE_LIMIT_SALT` (32+ random characters), and optionally `GLOBAL_DAILY_AI_CALLS`, `USER_RATE_LIMIT_PER_10MIN`,
      `GEMINI_TIER`.
- [ ] Team access: least privilege, 2FA for every member; deployment protection for preview deployments.

**GitHub**
- [ ] Enable secret scanning and push protection; enable Dependabot alerts (the config file is added).
- [ ] Protect `main` (require the `security` workflow and a review); Actions default token permission: read.

## Production deployment checklist (in order, with rollback)

| Step | Action | Rollback |
|---|---|---|
| 1 | Rotate any secret that was ever exposed (none found by the scan; rotate the Gemini key anyway if it was ever pasted outside Vercel) | Keep the old key until the new one is confirmed |
| 2 | Deploy Firestore rules + indexes (TTL) | `firebase deploy` the previous rules from the console's rules history |
| 3 | Configure Upstash, salt, tier env vars on Vercel | Remove the env vars: the API falls back to per-instance limits |
| 4 | Deploy the site and API (CSP in report-only) | `vercel rollback` to the previous deployment |
| 5 | Watch `/api/csp-report` warnings in Vercel logs for a week, including real Google sign-in and Gmail import | Adjust the policy; nothing is blocked yet |
| 6 | Switch `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `vercel.json` (ask first) | Switch back and redeploy |
| 7 | App Check monitoring → enforcement after two clean weeks (ask first) | Turn enforcement off in the console |
| 8 | HSTS: already 2 years with preload from Vercel for `*.vercel.app`. For a future custom domain, start at `max-age=86400`, raise slowly, and add `preload` only after asking (removal takes months) | Lower `max-age` (browsers keep the old value until it expires) |
