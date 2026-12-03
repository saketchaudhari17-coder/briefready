# Handoff: integrating the BriefReady engine into the website

For the developer or AI assistant building the BriefReady website. Read this first, then `README.md`.

## What this is

A finished, tested Node/Express service: the BriefReady **AI engine** and an optional ready-made page.
- The website sends the text of a client request.
- The engine returns a structured analysis: confirmed / unclear / missing requirements with exact
  quotes and character offsets, contradictions, an editable brief, a checklist, client questions and a
  readiness score.
- It can also compare a follow-up client message against an earlier analysis (scope change).

The engine was evaluated on a 30-request synthetic validation set: requirement extraction F1 94.9%,
0% unsupported "confirmed" items. The test-set evaluation is still pending. See `README.md` → Accuracy.

## Choose an integration (in order of effort)

1. **Embed the ready page.** Use an iframe pointing at the engine's root URL (`examples/embed-iframe.html`).
   No website code is needed.
2. **Own UI, server-side bridge (recommended for a custom design).** Your server forwards
   `POST /analyse` and `POST /compare-scope` to the engine, adding the header
   `x-api-key: <ENGINE_API_KEY>`. Templates:
   - `examples/nextjs-route.js` (Next.js App Router)
   - `examples/website-server.js` (Express)
   - `examples/php-proxy.php` (PHP)

   The browser calls only your own route (`examples/browser.js`).
3. **Reuse `public/index.html`** as a starting point. Set `window.BRIEFREADY_API` to your bridge route
   before its script.

## Local development with the website

The website build calls `http://localhost:8790/api` (`/health` returns `{ engine: { mode, model, limits } }`, plus `/analyse` and `/compare-scope`). Run `npm run local`: it starts the engine on 8787 and that bridge on 8790, and serves the site file named by `SITE_HTML` at `http://localhost:8790/`. In production, your own server plays the bridge role (see the examples).

## Rules the integration must keep

These are product requirements, not style preferences. The hackathon brief and the judging depend on them.

- **Never put `GEMINI_API_KEY` or `ENGINE_API_KEY` in browser code** (no `NEXT_PUBLIC_` or `VITE_`
  prefix). Both stay server-side.
- **Do not present unresolved items as facts.**
  - Only `status: "confirmed"` items may be shown as confirmed.
  - Show `unclear`, `missing` and `needs_review` as open, and use "TO BE CONFIRMED" where the brief has
    no confirmed content.
  - Do not merge or relabel statuses in the UI.
- **Show evidence.** Confirmed and unclear items carry `evidence[].quote` and `evidence[].spans`
  (character offsets into `originalText`). Display the quote, and ideally highlight the spans in the
  original text.
- **Show `flags`.** They explain downgrades, for example "no exact supporting quote; NOT confirmed" or
  "conflicts with C1".
- **Never auto-resolve contradictions.** Show both statements and let the user decide.
- **Scope changes stay `decision: "pending"`** until the user accepts or rejects them in the UI.
- **Sample mode.** If a response has `mode: "sample"`, display its `notice` prominently. It is not an
  analysis of the user's text.
- **Show `analysis.suspiciousInstructions`.** That's text in the request that tried to instruct the AI,
  which was ignored. Show it as a warning.
- Let users **edit and copy** the brief and copy the selected questions. The brief is required to be
  editable.
- **Errors.** On an error response (`{ error: { code, message, retryable } }`), show the message and
  offer a retry when `retryable` is true. Never fill in placeholder or fake results.
- **Loading.** Analyses take 15 to 45 seconds. Show progress, set server timeouts to at least 90 to 120
  seconds, and allow cancel.

## Do not change inside the engine without re-evaluating

Changes to these alter measured behaviour. Re-run `server/eval` in the original repository first.
- `src/ai/prompts.js`
- `src/validate/*`
- `src/analysis/*`
- `src/ai/pipeline.js` → `ENGINE_DEFAULTS`

Changing styling, the page, or the examples is fine.

## Hosting

The engine is a separate Node service (`npm start`; Node 20.12+). Host it on Render, Railway, Fly.io or
a VPS, unless the website's own Node server can run it.

Set these environment variables on the host:
- `GEMINI_API_KEY`
- `ENGINE_API_KEY`
- `CLIENT_ORIGIN` (the website's origin)
- `RATE_LIMIT_PER_10MIN`: about 300 if one server proxies all users
- `SERVE_WEB_APP`: set to `false` for key-only API access

Check it's up at `GET /health`.

## Known status

- All automated tests pass in the source repository.
- The page was tested in a browser from a fresh install, in sample mode.
- Live Gemini calls were working earlier. At handoff time the free-tier quota was exhausted, so do one
  live check (`npm run try -- examples/requests/04-contradictory.txt`) before relying on it.

## Disclosure

The engine, page and dataset were built with AI assistance (Claude, via Claude Code). Google Gemini is
the external model. Keep this in the project's disclosures.
