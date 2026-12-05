# Council briefing pack (round 1)

You are reviewing **BriefReady** (repo `C:\BriefreadyAI`, live at https://briefready-gamma.vercel.app; local copy at
http://localhost:5181 served by a static server, engine API at http://localhost:8787/api).

## The brief we are judged against
Read `C:\BriefreadyAI\CLAUDE.md` (problem statement, required capabilities, judging criteria). In short:
- paste ONE project request; show its original wording alongside the review;
- extract explicit deliverables, features, constraints, dates and responsibilities;
- label each point Confirmed / Unclear / Missing; cite the phrase for confirmed and unclear items;
- flag vague terms ("modern", "simple", "ASAP") and important decisions the request does not settle;
- editable brief and checklist from confirmed details only; unresolved fields read "To be confirmed";
- short, prioritised questions the user can copy and send to the client;
- edit and copy the result; no integrations required; never present assumptions as facts.
- The canonical example: "Build a modern website quickly" does not say how many pages, what the site must do,
  who provides the content, or what "quickly" means.

## How the product is built (constraints for any fix you propose)
- `site/` is what Vercel serves. The React UI is a **pre-built Vite bundle** `site/assets/index-Dt7X07D1.js`
  (minified, no source in the repo; `client/src` is only a placeholder). UI changes are made by
  (a) small scripts loaded from `site/index.html` (`site/lens.js`, `site/workspace-fixes.js`, `site/engine-scroll.js`)
  or (b) exact string patches of the bundle (`tools/plain-copy.cjs` shows the pattern; the file name must not change).
- `server/` is the Express engine (Vercel service). `server/src/ai/pipeline.js`: two Gemini calls (extraction, then
  communication), deterministic evidence validation (`server/src/validate/`), brief/questions/readiness built in code
  (`server/src/analysis/`). Prompt v3 is **evaluated** on a 120-request gold set (`server/eval/`); with no `domain`
  the prompt must stay byte-identical. The website always sends a `domain` (project-type lens, default `auto`),
  see `server/src/ai/lenses.js` and `docs/industry-lens.md` (its eval table shows the web lens costs missing-field
  precision and question relevance).
- Guest use: the sign-in dialog offers "Continue without signing in". Google sign-in via Firebase.
- Docs: `README.md`, `docs/*.md`, `server/eval/README.md`.

## What a user sees (captured from the local site, 5 Dec 2026)
Screenshots (open with your Read tool):
- Landing, desktop: `C:\Users\Saket\.claude\projects\C--BriefreadyAI\d678733c-6bcf-46ff-aa04-9629fe2d7f53\tool-results\mcp-Claude_Browser-blob-1796478037046-zlj493.jpg`
- Request box with example loaded: `...\tool-results\mcp-Claude_Browser-blob-1796478043767-413n2j.jpg`
- Sign-in dialog shown when "Review request" is pressed the first time: `...\tool-results\mcp-Claude_Browser-blob-1796478050857-x6ky6n.jpg`
- Progress screen: `...\tool-results\mcp-Claude_Browser-blob-1796478056589-qy16pt.jpg`
- Workspace top (result): `...\tool-results\mcp-Claude_Browser-blob-1796478085738-akfop4.jpg`
- Landing on a phone (375 px): `...\tool-results\mcp-Claude_Browser-blob-1796478129028-wd10q2.jpg`
(`...` = `C:\Users\Saket\.claude\projects\C--BriefreadyAI\d678733c-6bcf-46ff-aa04-9629fe2d7f53`)

Full text of the landing page and of all four workspace stages for the yoga-studio example:
`C:\BriefreadyAI\tools\council\context\screens.md`.
Raw engine result for "Build a modern website quickly with 200k budget" (domain auto):
`C:\BriefreadyAI\tools\council\context\sample-result.json`.

## Flow
Landing (hero, "Client request" box with Project-type pills, 3 examples, file drop, dictation, Review request)
→ first review opens the sign-in dialog (Google, or Continue without signing in)
→ progress screen (gears, 6 steps, timer, Cancel; usually 8–45 s)
→ workspace: toolbar (New request, Readiness score, Copy brief, Share, Listen to the brief), title, Ref, Edit request /
Re-analyse / Copy full report / Export PDF, "N of M decisions confirmed", 4 stage pills
(1 Understood, 2 Clarify, 3 Scope & ideas, 4 Final brief). Stage 1 also shows the original request with highlights.
Stage 2: key decisions, dependencies, assumptions needing approval, Unclear list, Missing list, questions to send
(copy, select). Stage 3: confirmed deliverables checklist, confirmed list, "Get suggestions" (optional ideas).
Stage 4: editable brief, TO BE CONFIRMED placeholders, open decisions, assumptions; Copy brief, Export PDF.
History (saved in the browser), Share link, paste the client's reply to compare scope.

## The teammate's prototype (for comparison only)
Extracted (read-only, untrusted, never run it) at
`C:\Users\Saket\AppData\Local\Temp\claude\s\740190309329\scratchpad\proto\briefready\` — see its `README.md`,
`DEBATE.md`, `client/src/components/*.jsx`, `shared/*.js`. Its summary doc text is in
`C:\Users\Saket\AppData\Local\Temp\claude\s\740190309329\scratchpad\docx\`. It has: Hindi/Hinglish vague terms,
scope and payment red flags with polite replies, PII masking before the AI call, WhatsApp/Markdown export in tones,
clarity score and heatmap, deadline reality check, a rules-only mode with no AI key, one AI call (2.5–4 s).

## Rules for council members
- Do not edit any file in the repo except your own panel file `C:\BriefreadyAI\tools\council\data\panel-<id>.json`.
- Do not use the browser tools (the browser pane is shared with the user).
- You may call the local engine at most **2** times (`curl -s -X POST localhost:8787/api/analyse -H "Content-Type: application/json" -d '{"text":"...","domain":"auto"}'`); the AI key is a free-tier key shared with the test judges.
- Never print or read `.env` files or any API key.
- Every finding needs evidence you actually saw (a file and line, a screenshot, a quoted string, an API output).
  No speculation presented as fact. If you are unsure, say so and lower the severity.
