# Multi-Domain Industry Lens

The same vague-request problem hits web developers, creators, video editors and designers, but each trade
has its own blind spots: a sponsored reel needs usage rights, an edit needs an aspect ratio, a logo needs
vector files. The lens adds those trade-specific checks to an analysis. It needs no account: the pills sit
directly above the request box.

## What the user sees

- **Lens pills** above the client-request box: ✨ Auto-Detect (default), 💻 Web & Dev, 🎬 Creator & Sponsor,
  ✂️ Video Editor, 🎨 Brand & Design. The choice is remembered in the browser.
- Picking a lens while the box is empty, or still holds a sample, fills in that lens's sample request, so a
  judge can try it in one click. Text the user typed is never replaced.
- **Stage 1** and **Stage 4** show a badge, e.g. `[ DOMAIN LENS: CREATOR & INFLUENCER SPONSORSHIP · AUTO-DETECTED ]`.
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

### Evaluation note

The evaluated configuration (see `server/eval/README.md`) is the engine **without** a lens: with no `domain`
the prompt and output are byte-for-byte what was evaluated (covered by `server/test/lenses.test.js`).
The website always sends a lens (Auto-Detect by default), so the website runs a lens-extended prompt that
has not been scored on the gold dataset yet. Lens checks deliberately add missing-decision items (e.g.
hosting for web projects) that prompt v3 had trimmed as generic, so expect more "missing" items with a lens.

Spot checks with the live model settings (gemini-3.5-flash-lite, flash as fallback):

| Request | Lens | Detected | Time |
|---|---|---|---|
| "Loved your feed! Can you post 2 aesthetic reels for our skincare launch next week? We will send free products." | Creator | — | 9.8 s |
| same | Auto | creator (by the model) | 5.8 s |
| "Hey, can you edit a hype reel from our event ASAP? We have about 4 hours of conference footage." | Auto | video_editor (by the model, despite "reel") | 49.8 s on gemini-3.5-flash (local key) |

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
