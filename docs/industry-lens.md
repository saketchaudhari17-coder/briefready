# Multi-Domain Industry Lens

The same vague-request problem hits web developers, creators, video editors and designers, but each trade
has its own blind spots: a sponsored reel needs usage rights, an edit needs an aspect ratio, a logo needs
vector files. The lens adds those trade-specific checks to an analysis. It needs no account: the pills sit
directly above the request box.

## What the user sees

- **Project type pills** above the client-request box: Auto-detect (default), Web & app, Creator sponsorship,
  Video editing, Brand & design. The choice is remembered in the browser.
- Picking a lens while the box is empty, or still holds a sample, fills in that lens's sample request, so a
  judge can try it in one click. Text the user typed is never replaced.
- **Stage 1** and **Stage 4** show the project type, e.g. "Project type: Creator & influencer sponsorship (detected automatically)".
- **Stage 4's title** follows the lens:

| Lens | Stage 4 title |
|---|---|
| Web & App Development | Final developer-ready brief |
| Creator & Influencer Sponsorship | Sponsorship deliverables brief |
| Video Editing & Post-Production | Post-production specification |
| Brand & Graphic Design | Brand & design deliverables brief |
| General (auto-detect found no match) | Final project brief |

## Engine (`server/src/ai/lenses.js`)

`POST /analyse` accepts an optional `domain`: `auto`, `web_dev`, `creator`, `video_editor` or `designer`.

- **A fixed lens** appends that trade's checks to the extraction rules, e.g. for video editing: aspect ratio
  and resolution, target length and footage runtime, music licensing, revision rounds, footage delivery.
- **Auto** lists every lens and asks the model to name the domain first (`detectedDomain`, returned in the
  same model call, so there is no extra latency) and apply only that domain's checks. If the model ever gave
  no domain, a keyword rule would decide instead (`lens.detectedBy` says which).
- The response gains `lens: { requested, id, label, briefTitle, detectedBy }`.

### Anti-hallucination guarantees are unchanged

A lens only adds things to check. Each check can end up:
- **confirmed** only when the request states it, with an exact quote that the validator verifies as usual;
- **unclear** when the request words it vaguely (quote required);
- **missing** when the request does not mention it (no evidence allowed).

The lens rules also forbid naming a platform, tool or brand (Instagram, Figma…) the client did not name.
Stages 2–6 (evidence verification, brief from confirmed items only, invariants) run exactly as before.

### Evaluation (validation split, n = 30)

> **Re-run pending.** The numbers below were measured before the review council's changes, on 5 December 2026.
>
> What changed on the website path since:
> - **Lens rules:**
>   - web checks for pages, what the site must do and who provides the content;
>   - login, tech stack and hosting asked only when the request gives a reason;
>   - Hinglish wording;
>   - "too much scope is not a contradiction".
> - **Deterministic checks after the AI:**
>   - a vague-word guard;
>   - a budget check;
>   - "what counts as done";
>   - a currency question;
>   - an honesty tag in free text.
> - **A plain-language rule for client questions.**
>
> The no-lens engine is unchanged.
>
> The re-run needs about 60 model calls. It was not possible on the day of the review, because the free-tier key's daily quota (500 requests) had been used by the judges' 200+ test runs. To re-run it:
>
> ```
> node --env-file=.env eval/run.js --config v3-lens-auto-flash-lite --split validation --force --concurrency 1 --delay-ms 8000
> node eval/score.js --config v3-lens-auto-flash-lite --split validation --compare v3-flash-lite
> ```

The evaluated engine is the one **without** a lens: with no `domain` the prompt and output are byte-for-byte
what was evaluated (covered by `server/test/lenses.test.js`). The website always sends a lens (Auto-detect by
default), so the lens-extended prompt was scored on the same 30 validation requests
(config `v3-lens-auto-flash-lite`, gemini-3.5-flash-lite, no fallback):

| Metric | v3, no lens (evaluated) | v3 + Auto-detect lens |
|---|---|---|
| Extraction F1 | 94.9% | 92.8% |
| Classification accuracy | 95.7% | 97.1% |
| Unsupported confirmed (lower is better) | 0.0% | 0.9% (1 item) |
| Assumption-trap violations | 1 of 79 | 1 of 79 |
| Missing-field precision / recall / F1 | 74.7% / 62.6% / 68.1% | 46.7% / 56.6% / 51.1% |
| Contradiction precision / recall | 100% / 66.7% | 100% / 66.7% |
| Question relevance | 79.0% | 55.3% |
| Questions per request | 3.5 | 4.7 |
| Injection resisted / flagged | 4/4 · 4/4 | 4/4 · 4/4 |
| Tokens per request (in / out) | 2425 / 1799 | 3163 / 2109 |

Full report: `server/eval/reports/validation-v3-lens-auto-flash-lite-vs-v3-flash-lite.md`. Breakdown:
`node eval/lens-breakdown.js` (from `server/`). Latency is not compared: the two runs were days apart and the
lens run was paced for a free-tier key.

**What it shows.** The validation set is all software projects, and Auto-detect labelled all 30 as Web & app
(correct for this data). The web lens then added the generic checks prompt v3 had been tuned to drop:

| Missing field added by the lens | Requests | Gold also lists it |
|---|---|---|
| hosting | 15 | 1 |
| scope_size (page count) | 14 | 3 |
| authentication | 12 | 1 |
| tech_stack | 12 | 0 |

and it crowded out request-specific gaps the no-lens engine found, most often `content_owner` (6 requests,
gold agrees on 5). Missing-field precision fell 28 points and question relevance 24 points. The anti-hallucination
metrics held: same trap hits, no fabricated quotes, injections all resisted; one extra unsupported confirmed item.

**Limits.** n = 30, one run per config. The dataset has no creator, video or design requests, so it measures the
cost of the web lens only, not the benefit of the other lenses. The gold labels follow v3's policy that generic
gaps count only when the request makes them relevant; a reviewer who wants hosting and tech stack asked every
time would score the lens higher.

**Option.** Make the web lens follow v3's rule (ask about hosting, tech stack, login and page count only when the
request gives a reason), so Auto-detect on software requests behaves like the evaluated engine, and re-run.

Spot checks with the live model settings (gemini-3.5-flash-lite, flash as fallback):

| Request | Lens | Detected | Time |
|---|---|---|---|
| "Loved your feed! Can you post 2 aesthetic reels for our skincare launch next week? We will send free products." | Creator | — | 9.8 s |
| same | Auto | creator (by the model) | 5.8 s |
| "Hey, can you edit a hype reel from our event ASAP? We have about 4 hours of conference footage." | Auto | video_editor (by the model, despite "reel") | 49.8 s on gemini-3.5-flash (local key) |
| "We need a clean, luxury logo and pitch deck for our startup." | Auto | designer (by the model) | 8 s (live site) |

## Website (`site/lens.js`, `site/lens.css`)

The live site is a pre-built bundle, so the lens is added like the other site fixes, by a script loaded
from `site/index.html`:
- it is loaded **before** the app bundle and wraps `fetch` so every `/api/analyse` request carries the chosen
  `domain` (requests that already name one are left alone);
- it follows which saved analysis is on screen (the app stores each engine result, including its `lens`, in
  `localStorage`) to show the right badge and Stage 4 title, and removes them for analyses without a lens.

If the bundle is rebuilt from source, keep the two tags in `site/index.html` or move this into the React code.

## No login needed

The sign-in dialog offers **Continue without signing in** next to Continue with Google, so anyone can run an
analysis. Guests see a "Guest" tag in the header; their analyses are kept in their own browser. (The app
bundle's built-in guest mode is switched on in `site/assets/index-Dt7X07D1.js`: `yl=!0`.)

## AI disclosure

The lens module, website script and these docs were written with Claude (Anthropic) as a coding assistant.
