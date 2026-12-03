# BriefReady

AI-powered project requirement analysis. Paste an unstructured client request and get an
evidence-backed, editable project brief: confirmed requirements (with exact quotes), unclear
wording, missing decisions, contradictions, impact priorities and client-ready questions.

> **Don't assume. Understand before you build.**

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Workspace inspection | Done |
| 2 | Project foundation (client, server, env, connectivity) | Done |
| 3 | AI engine (Gemini, prompts, validation, evidence verification) | Done |
| 4 | Core screens | Next |
| 5 | Differentiating features | — |
| 6 | Polish, responsive, PDF export | — |
| 7 | Test dataset and end-to-end testing | — |
| 8 | Deployment | — |

## Structure

```
client/   React + Vite + Tailwind CSS v4 + Lucide   (deploys to Vercel)
server/   Node + Express 5 + Zod + @google/genai     (deploys to Render)
```

The browser never talks to Gemini directly. The API key lives only in `server/.env`.

## AI pipeline (`POST /api/analyze`)

Two model calls; everything else is deterministic code you can test.

| Stage | Where | What |
|---|---|---|
| 1. Extraction + classification | Gemini (`server/src/ai/prompts.js`) | Requirements tagged confirmed / unclear / missing with verbatim quotes, contradictions, impact factors, suspicious embedded instructions |
| 2. Validation | `server/src/validate/` | Every quote is located in the original text (tolerating only case, whitespace and typographic quotes/dashes) and gets character offsets. Confirmed/unclear items with no locatable quote become **Needs review**. Missing items carry no evidence. Duplicates merged. Contradictions kept open. |
| 3. Impact scoring | `server/src/analysis/impact.js` | Score = 0.35·functional + 0.25·dependency + 0.25·rework + 0.15·delivery risk (each 0–3). High ≥ 2.0, Medium ≥ 1.2. |
| 4. Communication | Gemini | Overview from confirmed items only, questions linked to unresolved IDs, assumptions requiring approval |
| 5. Assembly | `server/src/analysis/` | Brief sections from confirmed items only (empty = `TO BE CONFIRMED`), checklist from confirmed feature/page/deliverable items only, questions without valid links dropped |
| 6. Invariants | `server/src/validate/invariants.js` | Final check of all guarantees; a violation fails the request rather than return a misleading brief |

The client request is wrapped in a random boundary and treated as untrusted data; instructions inside it are ignored and reported.

**Resilience:** model output is schema-validated (Zod) with one corrective retry; never fabricated on failure.
Overloaded models (503/429) are skipped for 60 s and the next model in `GEMINI_FALLBACK_MODELS` is tried.
The model that actually answered is returned in `model`.

**Development mode:** with no key, `/api/analyze` returns a pre-written analysis of a built-in example
request (`mode: "sample"` plus a notice). It never claims to analyse your text.

### Useful scripts (from `server/`)

```bash
npm run models                                                     # models your key can use
node --env-file=.env scripts/ping-models.js gemini-3.5-flash ...    # check availability now
node --env-file=.env scripts/try-analysis.js test/fixtures/requests/01-vague.txt
```

## Requirements

- Node.js 20.12+ (developed on Node 26 LTS)
- npm 10+

## Setup

```bash
npm install
cp server/.env.example server/.env   # Windows: copy server\.env.example server\.env
```

Edit `server/.env` and set `GEMINI_API_KEY` (from https://aistudio.google.com/apikey).
Without a key the server runs in **development mode**: analyses return sample data that is
clearly labelled as such in the UI. It is never presented as real AI output.

## Run

```bash
npm run dev        # API on http://localhost:8787, app on http://localhost:5173
npm test           # server tests
npm run build      # production build of the client
```

## Environment variables

**server/.env**

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8787` | API port |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Comma-separated CORS allow-list |
| `AI_PROVIDER` | `gemini` | AI provider (pluggable) |
| `GEMINI_API_KEY` | empty | Gemini key; empty = development mode |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Primary model |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.5-flash-lite` | Comma-separated fallbacks when the primary is overloaded |
| `MIN_REQUEST_CHARS` / `MAX_REQUEST_CHARS` | `20` / `20000` | Input limits |

**client/.env** (browser-visible, never put secrets here)

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Deployed API base URL. Empty in dev (Vite proxies `/api`). |
