# BriefReady security architecture (inventory)

Phase 0 of the security work, written from the code on 13 December 2026 (starting commit `a875109`). It lists
every way data enters, where it goes, where it is kept and which trust boundaries it crosses. The threat model
(`docs/threat-model.md`) and the audit report (`docs/security/audit-report.md`) build on it.

Baseline before any change: `npm test` in `server/` ran **111 tests, 111 passed, 0 failed, 2.24 s**.

## Components

| Part | Where it runs | What it is |
|---|---|---|
| Website | Browser | Prebuilt React bundle `site/assets/index-Dt7X07D1.js` (changed only by exact-string patches in `tools/council-patches.cjs`) plus companion scripts in `site/*.js` |
| `/brief/` | Browser | Read-only shared brief, data in the URL fragment (`site/brief-link.js`, `site/brief/view.js`) |
| `/answer/` | Browser | Client answer page backed by Firestore (`site/answer-link.js`, `site/answer/view.js`) |
| API | Vercel Function (Node 26, Express 5, Zod) | `server/` mounted at `/api/*`; stores nothing |
| Gemini | Google | The language model, called only from the API |
| Firebase Auth | Google (project `briefreadyai-10ab9`) | Optional Google sign-in |
| Cloud Firestore | Google (project `briefready-answers`) | Answer links, called from the browser over REST |
| Gmail API | Google | Optional read-only email import, called from the browser |
| Speech recognition | Browser vendor | Dictation and voice answers |

## Data entry points

| Entry point | Code | Goes to |
|---|---|---|
| Request text box (typed, pasted) | bundle landing + workspace | `/api/analyse`; saved in history |
| File upload / drag and drop: PDF, DOCX, PPTX, TXT | bundle (pdf.js, mammoth, JSZip) | Read in the browser; text joins the request |
| File upload: images, audio, video | bundle → `/api/extract` | Gemini (original media) |
| Gmail import | `site/email-import.js` (GIS token client, `gmail.readonly`) | Browser only; text into the request box |
| `.eml` import | `site/email-import.js`, `site/email-parse.js` | Browser only |
| Voice input (dictation, voice answers) | bundle (`SpeechRecognition`) | Browser vendor's speech service |
| Client reply box (Stage 2) | bundle → `/api/compare-scope` | Gemini |
| Answer form | `/answer/` → Firestore REST | Firestore |
| URL fragment | `/brief/#…`, `/answer/#…` | Read in the browser; never sent to a server |

## API endpoints

| Endpoint | AI call | Notes |
|---|---|---|
| `POST /api/analyse` (and `/analyze`) | 2 Gemini calls, masked | Falls back to a rules-only check when the AI fails |
| `POST /api/compare-scope` | 1 call, masked | |
| `POST /api/suggest` | 1 call, masked | |
| `POST /api/extract` | 1 call, original media | 3 MB decoded limit |
| `GET /api/health` | no | Mode, model, limits, Gemini tier (added) |
| `GET /api/sample-request` | no | Built-in example |
| `POST /api/csp-report` | no | Added: CSP violation reports, directive and origin only |

The same router is also mounted at `/` and (with `SERVE_WEB_APP`) `/app` for the standalone engine page.

## Third parties and exactly what they receive

| Service | Receives | From |
|---|---|---|
| Google Gemini | Request/reply/baseline text with personal data and secrets masked; original images, audio and video | API |
| Firebase Auth | Google account sign-in; ID token refresh | Browser |
| Cloud Firestore | Answer-link questions, project title, client answers, client name and note | Browser |
| Gmail API | OAuth token; reads messages the user picks | Browser |
| Speech service | Microphone audio while dictating | Browser |
| Vercel | All HTTP requests (platform logs: method, path, status) | — |
| Google Fonts / analytics | Nothing: fonts are self-hosted, there is no analytics | — |

## Storage

| Location | Key / name | Content | Lifetime |
|---|---|---|---|
| localStorage | `briefready:v1:<uid or local>:index`, `…:session:<id>`, `…:draft` | History: requests, results, edits, checklist, answer-link info | Up to 30 sessions, until deleted |
| localStorage | `briefready:landing-draft` | The landing page's request text (**not in the PDF**) | Until replaced |
| localStorage | `briefready:local-answer-links:<id>` | Answer links in localhost test mode | Until deleted |
| localStorage | `briefready:guest`, `br-theme`, `br-lens`, `br-answer-ttl-days`, `br-autolock-min`, `br-private`, `br-store` | Settings only | Until changed |
| sessionStorage | `briefready:pending` | Landing → workspace handoff (request + attachments) | Read and deleted on workspace mount |
| sessionStorage | `br-email-replies` | Imported email replies waiting for the reply box | Tab |
| IndexedDB | `firebaseLocalStorageDb` | Firebase sign-in session | Until sign-out |
| IndexedDB | `briefready-keys` (added) | Non-extractable AES key | Until wiped |
| Firestore | `answerLinks/{22-char id}` | See above | Expiry (1–30 days) + TTL clean-up |
| Server | none | The API keeps nothing; logs hold method, path, status, time, size | Vercel log retention |

## Output destinations

UI render (React and companion DOM code, text only) · PDF export (browser print) · brief share link (fragment) ·
clipboard (copy buttons, user action only) · build prompt text · answer links (Firestore) · server logs
(metadata only) · CSP reports (directive and blocked origin only). No analytics, no error-reporting service.

## Trust boundaries

1. Browser ↔ API (`/api/*`): untrusted input; Zod validation, size limits, rate limits, token check.
2. API ↔ Gemini: our prompts plus untrusted client text inside random markers; output is untrusted and verified in code.
3. Browser ↔ Firestore: public REST with a public web key; Firestore Security Rules are the only control.
4. Browser ↔ Google OAuth / Gmail: user-consented, read-only, token in memory.
5. Sender ↔ client via links: whoever holds a link is trusted with its content (bearer).
6. Page ↔ other scripts in the page: extensions and any injected script share the page's privileges.

```mermaid
flowchart LR
  subgraph B[User's browser]
    UI[BriefReady page] --- LS[(localStorage<br/>encrypted history)]
    UI --- IDB[(IndexedDB<br/>device key)]
  end
  subgraph V[Vercel]
    API[/api: Express/]
  end
  G[(Google Gemini)]
  FS[(Cloud Firestore<br/>answerLinks)]
  FA[Firebase Auth]
  GM[Gmail API]
  C[Client's browser<br/>/answer/ /brief/]
  UI -- request text, ID token --> API
  API -- masked text, media --> G
  UI -- sign-in --> FA
  UI -- read-only token --> GM
  UI -- create link --> FS
  C -- read once, submit once --> FS
  UI -. link with #fragment .-> C
```

## Where the PDF and the code disagreed (before this work)

| PDF (BriefReady-How-It-Works.pdf) | Code at `a875109` |
|---|---|
| "Rate limit" (implied effective) | In-memory per instance: each serverless instance had its own count, so the limit did not hold across instances. `trust proxy: true` took the IP from `X-Forwarded-For`. |
| Browser storage lists history and email replies | Also `briefready:landing-draft`: the landing request text, in plain text |
| Answer links described as using the sign-in Firebase project | They use a separate Firestore project, `briefready-answers` |
| Answer links: "private link" in UI copy | Bearer links; the word "private" was in toasts and labels |
| (not mentioned) | `/extract` sent the user-controlled file name to the AI inside the prompt |
| (not mentioned) | Logs printed any requested path (text placed in a URL reached logs) and the first 500 characters of upstream Gemini error messages |
| (not mentioned) | The answer page showed the submitted answers again to anyone reopening the link |
| (not mentioned) | The link ID generator fell back to `Math.random` when Web Crypto was missing |
| "Headers: … limited browser permissions" | True, but no CSP, no COOP/CORP; the strict referrer policy was `strict-origin-when-cross-origin` |
