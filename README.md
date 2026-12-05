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

## API

| Endpoint | Purpose |
|---|---|
| `GET /health` | Status, mode (live/development) and endpoint list |
| `POST /analyse` (alias `/analyze`) | `{ text, domain? }` → full analysis: requirements, contradictions, dependencies, brief, checklist, questions, readiness. Optional `domain` (`auto`, `web_dev`, `creator`, `video_editor`, `designer`) applies an industry lens; see [docs/industry-lens.md](docs/industry-lens.md) |
| `POST /compare-scope` | `{ baseline, text }` → each change classified new / modified / removed / resolves, plus the unchanged items; every change stays `pending` until the user decides |
| `GET /sample-request` | Built-in example request |

All endpoints are also served under `/api/…`. Analysis endpoints are rate-limited (30 per 10 minutes per IP).
Request bodies are logged only as size, never content.

**Readiness score** (`server/src/analysis/readiness.js`, weights in `readiness.config.js`) is rule-based and
transparent. It combines five weighted criteria, each with its value and explanation in the response,
minus 8 points per open contradiction (capped at 24). It is decision support, not a prediction.

## AI pipeline (`POST /analyse`)

Two model calls; everything else is deterministic code you can test. **No model is trained or
fine-tuned**: a pretrained Gemini model is steered by a domain instruction layer (prompt v3) and checked by code.

| Stage | Where | What |
|---|---|---|
| 1. Extraction + classification | Gemini (`server/src/ai/prompts.js`) | Requirements tagged confirmed / unclear / missing with verbatim quotes, contradictions, impact factors, suspicious embedded instructions |
| 2. Validation | `server/src/validate/` | Every quote is located in the original text (tolerating only case, whitespace and typographic quotes/dashes) and gets character offsets. Confirmed/unclear items with no locatable quote become **Needs review**. Missing items carry no evidence. Duplicates merged. Contradictions kept open, and a statement on either side of one is held as unclear (contradiction guard). Dependencies are labelled explicit (quoted) or inferred. |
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

## Evaluation

The engine is measured against a 120-request gold dataset (train 60 / validation 30 / locked test 30).
The method, metrics, limitations and every result are in [`server/eval/README.md`](server/eval/README.md).
On the validation split (n = 30, gemini-3.5-flash-lite), the current engine scored:
- extraction F1: 94.9%, up from a baseline of 88.9%;
- unsupported confirmed items: 0%, down from 4.3%;
- missing-decision F1: 68.1%, up from 55.0%;
- question relevance: 79%, up from 50%.

The test split has not been run yet.

## Disclosures

- **AI assistance:** large parts of the code, prompts, the synthetic dataset and the documentation were
  written with Claude (Anthropic) via Claude Code. The commits carry a co-author line.
- **External services:** Google Gemini API (`@google/genai`) for the two model calls.
- **Libraries:** Express, Zod, React, Vite, Tailwind CSS, Lucide, under their licences.
- **Dataset:** synthetic, AI-assisted, machine-validated. See `server/eval/dataset/README.md`.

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
