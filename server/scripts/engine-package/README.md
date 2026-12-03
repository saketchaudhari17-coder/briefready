# BriefReady AI engine

A standalone API that turns a pasted client request into an evidence-backed project brief. Your
website sends text; the engine returns:
- confirmed, unclear and missing requirements, with exact quotes;
- contradictions and dependencies;
- prioritised client questions;
- a brief where unknowns are "TO BE CONFIRMED";
- a readiness score.

It uses Google Gemini behind the scenes. **No model is trained**: a pretrained model is steered by
instructions and every answer is checked by code. Anything that can't be backed by a quote is never
shown as confirmed.

## 1. Run it

You need Node.js 20.12 or newer.

```bash
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

Edit `.env`:

| Variable | Set it to |
|---|---|
| `GEMINI_API_KEY` | Your Gemini key from https://aistudio.google.com/apikey. Without it, the engine returns a clearly labelled sample. |
| `ENGINE_API_KEY` | A long random secret. This is the **bridge**: your website must send it on every call. |
| `CLIENT_ORIGIN` | Your website's address, for example `https://your-site.com`. Comma-separate several. |
| `RATE_LIMIT_PER_10MIN` | Calls per IP per 10 minutes. Raise it (for example to 300) if your website server makes all the calls. |

Generate an `ENGINE_API_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then start the engine:

```bash
npm start                   # http://localhost:8787
```

To check it's running, open http://localhost:8787/health.

To try a request without a website:

```bash
npm run try -- examples/requests/01-vague.txt
```

### Running it with the BriefReady website on your computer

The BriefReady website calls `http://localhost:8790/api`. One command starts the engine and that bridge
together:

```bash
npm run local
```

In `.env`:
- set `SITE_HTML` to the full path of the website's built `.html` file;
- open **http://localhost:8790/**: the site runs there, and the header shows "Engine live".

If you open the `.html` file by double-clicking it instead, it still works while `npm run local` is
running. Serving it from `localhost` is more reliable, for example for sign-in.

The red "analysis engine is not reachable" banner means `npm run local` is not running.

**Windows PowerShell:** if `npm` fails with "running scripts is disabled on this system", type `npm.cmd`
instead of `npm` (for example `npm.cmd install`, `npm.cmd run local`). This needs no change to your system settings.

## 2. Put it on your website

When the engine is running, open its address (for example http://localhost:8787/). You'll see a
complete BriefReady page:
- paste a request and see Confirmed, Unclear and Missing items with quotes;
- the original text with highlights, contradictions and a readiness score;
- an **editable brief** you can copy;
- a checklist, and client questions you can copy.

Choose how to bring it into your site:

| Option | Effort | How |
|---|---|---|
| **A. Embed the ready page** | 1 minute | Paste [`examples/embed-iframe.html`](examples/embed-iframe.html) into any page and change the address to your engine's. Works with plain HTML, WordPress, Wix, React and others. |
| **B. Use the page as your own** | 10 minutes | Copy `public/index.html` into your site and restyle it. Before its script, add `<script>window.BRIEFREADY_API = '/api/briefready'</script>`, and add a bridge route (option C) on your server. |
| **C. Build your own UI** | Your design | Your server forwards calls to the engine with the key. Templates: [`website-server.js`](examples/website-server.js) (Express), [`nextjs-route.js`](examples/nextjs-route.js) (Next.js), [`php-proxy.php`](examples/php-proxy.php) (PHP/WordPress). [`browser.js`](examples/browser.js) shows the browser side. |

Notes on option A:
- The page talks only to its own engine server, so no key is needed in the page.
- Anyone who can open the page can use it. The rate limit (`RATE_LIMIT_PER_10MIN`) protects your
  Gemini quota.
- If you want only your own server to reach the engine, use option C and set `SERVE_WEB_APP=false`.

## 3. How the keys work

```
 Browser  ──►  YOUR WEBSITE SERVER  ──(x-api-key: ENGINE_API_KEY)──►  ENGINE  ──(GEMINI_API_KEY)──►  Gemini
```

- **`GEMINI_API_KEY`** stays inside the engine's `.env`. Your website never sees it.
- **`ENGINE_API_KEY`** is shared by your website's server and the engine only. Keep it in your website's
  server environment variables, **never in browser JavaScript**. Anything in browser code is public,
  and anyone could copy the key and spend your Gemini quota.
- If your website has no server of its own (a purely static site), leave `ENGINE_API_KEY` empty.
  Instead, set `CLIENT_ORIGIN` to your site's address and keep `RATE_LIMIT_PER_10MIN` low. CORS then
  limits which websites can call the engine from a browser. It doesn't stop scripts, so a server-side
  bridge is the safer setup.

Ready-to-copy code is in [`examples/`](examples/):
- `website-server.js`: an Express route your website server can use as the bridge.
- `browser.js`: how your page calls your own server.

## 4. API

All analysis endpoints take and return JSON. Send `x-api-key` when `ENGINE_API_KEY` is set.

### `POST /analyse`

The request body is `{ "text": "the client's request" }`, between 20 and 20,000 characters.

Key fields of the response:

| Field | Contents |
|---|---|
| `mode` | `live` (real AI) or `sample` (no Gemini key: pre-written example, with a `notice`). Show the notice to users. |
| `analysis.requirements[]` | `{ id, status, category, title, detail, evidence[{ quote, spans[{start,end}] }], clarificationNeeded, impact, flags }`. `status` is `confirmed`, `unclear`, `missing` or `needs_review`. |
| `analysis.contradictions[]` | `{ id, statementA, statementB, reason, clarificationNeeded }`. Never auto-resolved. |
| `analysis.dependencies[]` | `{ from, to, basis: "explicit" or "inferred", explanation }` |
| `analysis.suspiciousInstructions[]` | Text in the request that tried to instruct the AI. It was ignored. |
| `brief` | Brief sections built only from confirmed items. Empty fields read `TO BE CONFIRMED`. |
| `checklist[]` | Deliverables built only from confirmed items |
| `questions[]` | Prioritised questions to send the client, each with `relatedIds` |
| `readiness` | `{ score, band, label, criteria[], penalties, formula }`: a transparent, rule-based score |
| `originalText` | The text that was analysed. `spans` are character offsets into it, so you can highlight quotes. |

### `POST /compare-scope`

The request body is `{ "baseline": <a previous /analyse response>, "text": "the client's new message" }`.

The response has `changes[]`. Each change has a `type` of `new`, `modified`, `removed`,
`already_included` or `resolves`, with quotes and impact, and `decision: "pending"`. It also has the
`unchanged` items and a `summary`. The engine never accepts or rejects a change; your user decides.

Scope comparison requires a Gemini key. Without one it returns 503 `AI_NOT_CONFIGURED`.

### `GET /health`

Returns status, mode, model and limits. It never needs a key.

### Errors

Errors have the shape `{ "error": { "code", "message", "retryable" } }`.

| Status | Code | Meaning |
|---|---|---|
| 400 | `INVALID_INPUT` | Text too short or too long, or the body is malformed |
| 401 | `UNAUTHORIZED` | `x-api-key` is missing or wrong |
| 429 | `RATE_LIMITED` / `AI_RATE_LIMITED` | Slow down; retry later |
| 502/503/504 | `AI_UNAVAILABLE`, `AI_TIMEOUT`, `AI_INVALID_OUTPUT` | Gemini is overloaded or misbehaved. Safe to retry. No fake result is ever returned. |

An analysis takes about 15 to 45 seconds. Show a loading state, and set your own server's timeout to
at least 90 seconds.

## 5. Deploy

The engine is a plain Node server (`npm start`), so it runs on Render, Railway, Fly.io, a VPS or
similar. Set the same variables as in `.env` in the host's environment settings. Don't upload `.env`.

## 6. Privacy

- The engine stores nothing. It logs only method, path, status, timing and body size, never the text.
- Client text is sent to Google Gemini for analysis. Tell your users so, and avoid pasting secrets.

## Accuracy

The engine was measured on 30 held-out synthetic requests (validation set, gemini-3.5-flash-lite):
- requirement extraction F1: 94.9%;
- confirmed items without support: 0%;
- missing-decision F1: 68.1%;
- 4 of 4 injection attempts resisted.

The final test-set evaluation is still pending. Treat the output as a draft for a human to review.
