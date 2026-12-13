# BriefReady threat model

Version 1, 13 December 2026. Method: STRIDE for security threats, LINDDUN for privacy threats, OWASP risk
rating (likelihood x impact, each Low / Medium / High), OWASP ASVS 4.0.3 Level 2 as the checklist and the OWASP
Top 10 for LLM Applications (2025) for the AI pipeline. The inventory behind it is
[docs/security/architecture.md](security/architecture.md); test evidence is in
[docs/evidence/security-report.md](evidence/security-report.md).

BriefReady is a browser-first tool with **no database of user content**. That shapes the model: the most valuable
data (requests, history) lives in the user's own browser, so the strongest controls are about what leaves the
browser, what the AI may decide, and who can read a shared link.

## Assets

| # | Asset | Where |
|---|---|---|
| A1 | Pasted client requests, client details, quotes | Browser; briefly the API; Gemini (masked) |
| A2 | AI results, edits, checklist state, history | Browser storage |
| A3 | Shared brief links | URL fragment held by recipients |
| A4 | Client answer links, questions and submitted answers | Firestore |
| A5 | Uploaded files and media | Browser; media to Gemini |
| A6 | Google sign-in identity and ID token | Firebase Auth, browser |
| A7 | Gmail OAuth access token | Browser memory |
| A8 | Gemini API key and quota/budget | Vercel env; Google |
| A9 | Firebase projects and web config | Google; public config in the site |
| A10 | Upstash Redis credentials, HMAC salt | Vercel env |
| A11 | Vercel project, env vars, deploy rights | Vercel |
| A12 | GitHub repository and history | GitHub |

## Attackers

T1 curious unauthenticated visitor · T2 malicious signed-in user · T3 user after another user's history or records
(IDOR) · T4 guest after another guest's data · T5 link ID guesser/enumerator · T6 someone who receives or
intercepts a forwarded link · T7 injection attacker (NoSQL, XSS, HTML, request tampering) · T8 malicious file ·
T9 bot / quota burner / rate-limit bypasser · T10 malicious client message (prompt injection, incl. Hinglish,
Unicode tricks, hidden text, PDF/image/email-footer instructions) · T11 compromised dependency or third-party API ·
T12 secret hunter (bundle, source maps, storage, history) · T13 script in the page (XSS) or malicious extension ·
T14 stolen laptop / next person on a shared computer · T15 someone reading browser storage files directly.

## Threats, controls and status

Risk = OWASP likelihood x impact. Status: **Fixed** (commit), **Partial**, or **Open** (reason).

| ID | Asset | Attacker | Threat (STRIDE / LINDDUN) | Entry point | L | I | Risk | Control before | Gap | Fix | Proving test | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TM-01 | A8 | T9 | DoS / budget exhaustion | `/api/analyse` etc. | H | H | **High** | In-memory 30/10 min per instance | Not shared across serverless instances; IP from spoofable `X-Forwarded-For` | Upstash shared counter keyed by HMAC(IP) from `x-vercel-forwarded-for`; per-user limit; global daily AI budget; half-limit per-instance fallback, never unlimited | `security-api.test.js` flood, spoof, budget, store fallback | Fixed `b486515` (needs Upstash env in production) |
| TM-02 | A6, A8 | T1, T2 | Spoofing (forged sign-in) | `Authorization` header | M | M | Medium | None: token not checked | A forged token could claim a user's higher limits | RS256 verification of Firebase ID tokens (issuer, audience, expiry, iat, sub); bad token = 401, never guest | `security-api.test.js` 12 forged/malformed cases | Fixed `b486515` |
| TM-03 | A6 | T2 | Spoofing via revoked token | `Authorization` | L | L | Low | — | Revocation needs Admin SDK + service account | Document; tokens live at most 1 h; sign-in grants only a higher rate limit | — | Open (accepted: no per-user server data) |
| TM-04 | A4 | T5 | Information disclosure (enumeration) | Firestore REST | M | H | **High** | Rules not in repo (unknown) | Possible list/query of all links | `allow list: if false`; get by exact 22-char ID only | `rules.test.js` list/query denied | Fixed `8731213` (rules must be deployed) |
| TM-05 | A4 | T5, T7 | Tampering (create junk / oversized / pre-answered links) | Firestore REST | M | M | Medium | Unknown | No shape validation | Exact field set, types, sizes, server timestamp, expiry ≤ 30 d, `submitted` false, no answers | `rules.test.js` 15 malformed creates | Fixed `8731213` |
| TM-06 | A4 | T6, T7 | Tampering (change questions, double submit, overwrite answers) | Firestore REST | M | H | **High** | Client-side check only | Second PATCH could overwrite answers or questions | Rules: single submission while open, only answer fields change, `submittedAt == request.time`; atomic commit | `rules.test.js` submit cases, `client.test.js` | Fixed `8731213` |
| TM-07 | A4 | T6 | Disclosure after expiry | Firestore | M | M | Medium | Expiry recorded only | No enforcement; no TTL | Rules refuse reads/writes after `expiresAt`; TTL policy (clean-up only); page shows one friendly state | `rules.test.js` expired cases | Fixed `8731213` (TTL needs console step) |
| TM-08 | A4 | T6 | Disclosure, no way to stop a leaked link | Firestore | M | M | Medium | None | No revoke | Revoke secret (SHA-256 hash checked in rules), "Turn off link" button, wipe can revoke all own links | `rules.test.js` revoke cases, `client.test.js` | Fixed `8731213` |
| TM-09 | A4 | T6 | Disclosure on reopen | `/answer/` | M | L | Low | Reopened link listed questions and answers | Anyone with link saw answers | Reopened submitted link shows status only | Manual + code review | Fixed `8731213` |
| TM-10 | A4 | T5 | Guessable IDs | ID generator | L | H | Medium | 128-bit, `Math.random` fallback | Weak fallback | Web Crypto only, 6 bits per character, no bias | `client.test.js` 20,000 IDs, chi-square | Fixed `8731213` |
| TM-11 | A3 | T6 | Disclosure (forwarded brief link) / LINDDUN: disclosure | `/brief/#…` | M | M | Medium | Fragment only (no server copy) | Users not told; no protection when forwarded | Bearer notice; optional passcode lock (AES-256-GCM, PBKDF2 600k); soft expiry clearly labelled | Browser test opens locked link; wrong passcode refused | Partial `153acb5`: real expiry/revocation needs server storage (proposal in audit report) |
| TM-12 | A3, A4 | T13, T11 | Disclosure via third-party script reading `location.hash` | `/brief/`, `/answer/` | L | H | Medium | No third-party scripts on these pages, no CSP | Nothing enforced it | Page CSP allows only self (+ Firestore for answers), `Referrer-Policy: no-referrer`, `no-store` | Header check (local copy) | Fixed `ca54553` (report-only until enforced) |
| TM-13 | A1 | T10 | LLM01 prompt injection changing results | Request, reply, PDF/DOCX text, image text, email footers | H | H | **High** | Random boundary, schema validation, code-verified quotes | Not measured; no deterministic flag | 126-case corpus vs an obedient fake model; deterministic detector (English, Hinglish, Devanagari, homoglyphs, zero-width, bidi, fake markers, JSON) adds flags; output guard strips system-prompt echoes | `injection-corpus.test.js`: 0 structural failures, 126/126 flagged, 0/8 clean flagged; live sample in `docs/evidence/injection-live.md` | Fixed `dbe57b1` |
| TM-14 | A1 | T10 | LLM07 system prompt leakage | Request | M | L | Low | None | Prompts are public in the repo anyway | Output guard replaces copied prompt text | `injection-corpus.test.js` | Fixed `dbe57b1` |
| TM-15 | A1 | — | LINDDUN disclosure to AI provider (personal data) | All AI endpoints | H | M | **High** | Email + phone masked | Aadhaar, PAN, GSTIN, UPI, bank, card, keys, passwords, URL tokens sent as is | Validated detectors (Verhoeff, Luhn, GSTIN checksum, context), linear-time; preview of masked text | `pii-extended.test.js`: types, false positives, 2,000-case offset property test, no masked value in any AI request | Fixed `b48dc4e`, `153acb5` |
| TM-16 | A1, A5 | — | LINDDUN disclosure (free-tier terms; media) | Gemini | H | M | **High** | Note on upload area | Tier unknown to users; free tier may be reviewed by humans | `GEMINI_TIER` switch shown in app and privacy page; consent before each media upload; EXIF removed in browser and server | `security-api.test.js` EXIF; manual | Partial: a paid key is the real fix (owner decision) |
| TM-17 | A5 | T8 | Spoofed type / parser exploit | `/api/extract` | M | M | Medium | MIME allow-list from the client | Declared type trusted | Magic-byte sniffing must match the declared type; generic 415; file name cleaned and kept out of the prompt; never written to disk | `security-api.test.js` spoof cases | Fixed `b486515` |
| TM-18 | A5 | T8 | Malicious PDF/DOCX in the browser (zip bomb, pdf.js font eval) | Upload | L | M | Low | pdf.js, mammoth, JSZip in the bundle | No worker isolation or decompression limits (bundle is prebuilt) | CSP without `unsafe-eval` blocks pdf.js font eval (CVE-2024-4367 class); 3 MB media limit | CSP test uploads a PDF with no violation | Partial: decompression/page limits need a bundle rebuild |
| TM-19 | A1, A2 | T7, T13 | XSS (stored in history, via share/answer links, .eml, file names) | All render paths | M | H | **High** | React text rendering; companion code uses `textContent` | Not tested; no CSP | XSS corpus (10 payloads) through 6 render paths; CSP with hashed inline scripts only | `privacy.e2e.test.js` XSS tests | Fixed `ca54553` (CSP report-only until enforced) |
| TM-20 | A1 | T7 | Request tampering, prototype pollution, oversized/malformed bodies | API | M | M | Medium | Zod, size limits | Non-JSON bodies parsed; generic errors partly upstream | 415 for non-JSON, generic 400/413, strict JSON, `__proto__` ignored | `security-api.test.js` hygiene tests | Fixed `b486515` |
| TM-21 | A1 | T7 | ReDoS in masking / vague-word regexes | API | M | M | Medium | Input cap 20k chars | Email regex was quadratic (465 ms on 20k chars) | Linear patterns with anchored starts (14 ms worst case) | `pii-extended.test.js` adversarial timing | Fixed `b48dc4e` |
| TM-22 | A1 | T12 | Disclosure through logs and errors | API logs | M | M | Medium | Body-free access log | Arbitrary paths and upstream error text logged | Paths outside a known list logged as `/other`; Gemini errors log status + class; 5xx return opaque error IDs | `security-api.test.js` canary test | Fixed `b486515` |
| TM-23 | A8, A10 | T12 | Secret exposure in bundle, source maps, history | Repo, site | L | H | Medium | Key only in Vercel env | Never verified | Secret scan of full history and site files; no source maps; no `.env` tracked | `security-check.mjs` 6a–6c | Fixed (0 findings) |
| TM-24 | A9 | T12 | Misuse of public Firebase web keys | Site config | M | M | Medium | Keys are public by design | API/referrer restrictions not verifiable from the repo | Manual: restrict keys to the needed APIs and referrers | — | Open (Google Cloud console step) |
| TM-25 | A2 | T14, T15 | Disclosure of history at rest (stolen laptop, copied profile, file read) | localStorage | M | H | **High** | Plain JSON in localStorage | Anyone with the files read every request | AES-256-GCM per value, non-extractable device key; optional passphrase (PBKDF2 600k, never stored); verified in-place migration | `privacy.e2e.test.js` storage + migration | Fixed `153acb5` |
| TM-26 | A2 | T14 | Next person on a shared computer | Unlocked browser | M | H | **High** | None | Device key opens history for anyone using the browser | Passphrase mode, auto-lock (30 min default), lock now, private mode, wipe everything | Manual + wipe test | Partial: device-key mode cannot stop someone using the unlocked browser (by design, stated) |
| TM-27 | A2 | T3, T4 | Cross-account reading of local data | localStorage namespaces | M | M | Medium | Per-uid namespace in keys | Same device key for all namespaces | UI shows only the current account; passphrase mode locks all; wipe | — | Partial: per-account keys need a secret not on the device |
| TM-28 | A2 | T13 | XSS or extension reads decrypted history | Page | L | H | Medium | — | Any script in the page can call the store | CSP limits script sources; no third-party scripts on share pages | CSP test | Open (inherent: cannot be fixed in the page) |
| TM-29 | A1 | — | Disclosure through sessionStorage leftovers | sessionStorage | M | L | Low | Pending deleted on read | Replies persisted for the tab; copies survive crashes | Both keys moved to memory; old copies read once and removed | `privacy.e2e.test.js` session test | Fixed `153acb5` |
| TM-30 | A7 | T13 | Gmail token theft | Browser | L | H | Medium | Memory only, revoked on close | — | Unchanged; CSP limits script origins | Code review | Fixed (pre-existing control verified) |
| TM-31 | A1 | — | LINDDUN unawareness: voice audio to vendor | Speech recognition | M | L | Low | None | Users not told | Note next to both voice buttons; privacy page | Manual | Fixed `153acb5` |
| TM-32 | A11, A12 | T11 | Supply chain (dependency, CI) | npm, GitHub | M | H | **High** | Lockfile | No audit, SBOM, licence check, Dependabot or CI | `npm audit` (0 prod vulns), CycloneDX SBOM, licence check, Dependabot, read-only CI workflow | `security-check.mjs` 5a–5d | Fixed (CI starts on push) |
| TM-33 | A1 | T7 | Clickjacking / framing | Site | L | M | Low | `X-Frame-Options: DENY` | — | Plus `frame-ancestors 'none'` | Header check | Fixed `ca54553` |
| TM-34 | A1 | T7 | Open redirect | URL params | L | L | Low | No `?next=` or return URLs exist | — | None needed (verified by code search) | — | Not applicable |

## Data flow and trust boundaries

```mermaid
flowchart LR
  subgraph TB1[Trust boundary: user's browser]
    U[User] --> P[BriefReady page]
    P <--> S[(Encrypted history<br/>localStorage + key in IndexedDB)]
  end
  subgraph TB2[Trust boundary: Vercel]
    A[/api/*<br/>auth, rate limit, masking, verification/]
  end
  subgraph TB3[Google]
    G[(Gemini)]
    F[(Firestore answerLinks<br/>rules enforced)]
    AU[Firebase Auth]
    GM[Gmail API]
  end
  R[(Upstash Redis<br/>hashed counters)]
  C[Client / recipient browser]
  P -- request + optional ID token --> A
  A -- masked text / media after consent --> G
  A -- counters --> R
  P -- sign-in --> AU
  P -- read-only, token in memory --> GM
  P -- create / revoke link --> F
  C -- read once, submit once --> F
  P -. bearer link (#fragment) .-> C
```

## What BriefReady does NOT protect against

- **A compromised device** (malware, keyloggers) or **a malicious browser extension**: they run with the page's
  privileges and can read what you see and type, including decrypted history.
- **Someone using your browser while it is unlocked** in device-key mode. Use passphrase mode and auto-lock on
  shared computers.
- **A recipient who forwards or copies a link.** Brief and answer links are bearer links. A passcode makes a leaked
  brief link unreadable without the passcode; nothing can take back a brief that was already opened.
- **Real expiry or revocation of brief share links.** They have no server copy; the expiry inside them is enforced
  only by the page.
- **What Google does under its own terms**: Gemini (free tier: may be used to improve products and read by
  reviewers), Firebase and Gmail. Masking does not cover names, addresses or unusual formats, nor anything in
  images, audio or video.
- **Revoked Google sign-in tokens** stay valid until they expire (at most 1 hour); the server holds no per-user data.
- **Vercel, Google or Upstash platform compromise**, or a compromised GitHub account with push rights.
