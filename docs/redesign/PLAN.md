# BriefReady landing rebuild: Phase 0 findings and plan

Status: Phase 0 done (discovery, baseline, audit). Building starts once the open decisions at the end are settled.
Baseline evidence: `docs/evidence/perf/baseline/` (`baseline.json`, first-viewport screenshots, `audit/` section screenshots).

## 1. Discovery

### Stack as it is

| Area | Finding | Consequence |
|---|---|---|
| App | Pre-built Vite/React production bundle `site/assets/index-Dt7X07D1.js` (153 KB brotli). Its source is not in the repository. | The landing cannot be edited as React source. Bundle changes are exact-string patches (`tools/council-patches.cjs`) plus companion scripts. |
| Routing | No router. `/` mounts a landing component that holds `workspaceOpen` in React state. `/brief/` and `/answer/` are separate static pages. `/api/*` goes to the Node service (`vercel.json` services). | The workspace is a state of `/`, not a route. |
| Handoff | The landing writes `sessionStorage['briefready:pending'] = {typed, attachments, composed}` and flips state. On mount, the workspace reads the key, deletes it, and when `composed.text` exists it starts the analysis. "Open workspace" clears the key first. | This contract is reused unchanged (see §3.3). |
| Styling | Bundle Tailwind CSS (18 KB) plus our companion CSS. Theme tokens in `theme.css` (`--t-*`), light and dark via `html[data-theme]`, set by an inline script before first paint. | Tokens already exist, so they are extended, not replaced. |
| 3D | three.js r187 self-hosted in `site/vendor/three` (import map). `desk3d.js` plus `desk3d-scene.js`; the GLB comes from `blender/desk_scene.py` (Blender 5.3, procedural). | The same pipeline is used, rebuilt to budget. |
| Animation | Custom scroll driver in `desk3d.js` (one passive listener, damped progress). No GSAP. | One driver, no new library. |
| Security | Headers in `vercel.json` (nosniff, referrer, X-Frame-Options DENY, Permissions-Policy). **There is no Content-Security-Policy today.** | A CSP is added, not just "kept" (§7). |
| Deploy | `npx vercel deploy --prod` from the repository root; there is no Git integration. | Unchanged. |

### Product surface that must keep working

These are covered by tests before and after the rebuild:
- the four stages;
- request input: paste, examples, project types, files, voice and email import;
- analysis, quote verification, the clarify step, client replies (paste, answer link, email);
- scope and ideas, checklist, final brief;
- history (localStorage, per account), share link `/brief/#…`, answer link `/answer/#…`;
- PDF export, build prompt, listen to the brief, Google sign-in, light and dark themes.

## 2. Baseline (live site, 13 Dec 2026)

The figures come from Playwright driving the installed Chrome, with CDP throttling and the cache disabled. Each profile was run 3 times and the median is reported. **This is not Lighthouse**, which is not installed yet (see decision D4).

| Profile | FCP | LCP | CLS | TBT | Scroll frame p50 / p90 / p99 | Heap | Requests |
|---|---|---|---|---|---|---|---|
| Mid-range phone (390×844, 4× CPU, slow 4G) | 2.93 s | **3.72 s** | 0 | **639 ms** | 6.1 / 6.2 / 12.2 ms* | 11 MB | 42 |
| Laptop 1366×768, 4× CPU | 0.82 s | **2.72 s** | 0 | **1476 ms** | **18.1 / 24.3 / 48.4 ms** | 17 MB | 49 |
| Desktop 1920×1080, no throttle | 0.27 s | 0.38 s | 0 | 367 ms | 6.1 / 12.2 / 18.3 ms | 17 MB | 49 |

\* On the phone profile the 3D desk did not render during the scripted scroll, so those frame times are for the page without WebGL. This needs re-checking with a slower scroll.

**Bytes over the wire (brotli or encoded), desktop:**

| Item | Size |
|---|---|
| `desk.glb` | 1,119 KB (no mesh compression; JPEG textures inside) |
| three.core.js | 286 KB |
| App bundle | 153 KB |
| three.module.js | 133 KB |
| Newsreader variable font | 129 KB |
| Inter (unused) | 130 KB |
| GLTFLoader | 27 KB |
| Plex fonts | 99 KB |
| Companion JS | ≈ 60 KB |
| CSS | 40 KB |

Totals: JS 691 KB and fonts 359 KB.

**What the numbers say:**
1. three.js (419 KB) loads on every visit, phones included, before the 3D section is anywhere near the screen. It adds main-thread time and is the main reason for TBT.
2. The bundle's old `--font-sans: "Inter Variable"` is still used somewhere, so 130 KB of Inter downloads although Plex is the design font.
3. The 1.1 MB GLB has no Meshopt or Draco compression and no KTX2 textures.
4. On a throttled laptop the scroll story misses 60 fps (p90 24 ms, p99 48 ms).
5. The LCP is too slow on phones (3.7 s against a target of 2.5 s), because of render-blocking CSS and fonts plus the large JS bundle.

## 3. Audit of the current landing (screenshots in `audit/`)

| Area | Finding |
|---|---|
| Hero | A boxed 1240 px column with empty bands either side at 1440 px and wider. The request card is dense: project type pills, email import, the file dropzone, dictate and the counter all compete above the main action. The CTA "Review request" sits below the fold on a 768 px-tall laptop. |
| 3D desk story | 1100vh (≈ 9,900 px) long: one walkthrough, five chapters. It is strong as a demo but long, and it hides everything below it. It explains the pipeline (mask, verify, check, brief) but not the problem (chaos), the clarify flow, scope versus ideas, or client replies. |
| Accuracy | Four generic cards in a 2×2 grid, then a separate figures band. The claims are true, but two sections say one thing. |
| Examples | Three text cards repeat the three example buttons already in the hero, so the section is redundant. |
| Footer | A single line. |
| Overall | Page height 12,497 px at 1440 px wide. Most of it is the walkthrough; the trust content is reached only after about 10,000 px. The typography and spacing are consistent; the type scale is not fluid beyond the clamp on the H1. |

**What to keep:**
- the editorial identity (Newsreader + Plex, paper, ink, walnut, brass);
- light and dark modes;
- the desk as the stage, with text drawn live in the browser;
- the quote-lock idea (cards with character ranges);
- the honest accuracy figures.

## 4. Architecture

### 4.1 One page, two layers
- **Static landing in `index.html`.** The hero, story captions, trust content and the request form are plain HTML in the document. They paint before any JS, are readable with JS off, and are the LCP element (the headline).
- **The bundle loads after the landing, not before.** A small bundle patch makes the app's initial state "workspace" when `briefready:pending` holds a composed request (or when `#workspace` is in the URL). The landing writes the pending request exactly as today, then mounts the app. Until then, the 153 KB bundle and its fonts are not on the critical path. They are fetched on idle, and immediately when the request box is focused.
- **Companion modules, split by need:**

| Chunk | Contents | When it loads |
|---|---|---|
| `landing-core` | Tier detection, scroll source, the form | At start, ≤ 25 KB |
| `story-css` | The CSS/SVG beats | Near the story |
| `scene-3d` | three.js plus the desk scene | BALANCED and ULTRA only, on idle after LCP |
| `vendor-beat` | The vendor beat | Lazy |

### 4.2 Scroll and render
- **One scroll source.** A passive listener (or `ScrollTimeline` where supported) writes one progress value. Every beat reads it; nothing else listens to scroll.
- **Pinned stage.** `position: sticky` inside native flow. Each beat owns a range. On short or landscape viewports the stage unpins and the beats stack.
- **One rAF loop that sleeps when idle.** The 3D scene renders on demand: on scroll, pointer, resize, theme change, or while a tween runs.
- **Animate transform, opacity and clip-path only.** Measurements are taken on `ResizeObserver`, never inside frames.

### 4.3 Handoff
The landing form calls `startWorkspace(text)`:
1. write `briefready:pending` with the same shape;
2. start a View Transition when supported;
3. mount the app, which opens straight into the workspace and runs the analysis.

The sample chips only fill the box. Without JS there is no workspace (it is a client app), so a `<noscript>` notice explains this and the form does not submit request text anywhere. This limitation is recorded.

## 5. Story beats (all driven by a fixture shaped like the app's real result)
The fixture comes from a real `/api/analyse` result for the demo request: requirements with evidence spans, statuses, questions, checklist and readiness. The landing therefore cannot show something the product does not produce.

| # | Beat | Technology (lowest rung that works) | What it teaches |
|---|---|---|---|
| 0 | Hero: desk, phone with a WhatsApp-style message, paper, pen, notepad; working request box | Poster AVIF (LITE); three.js desk (BALANCED, ULTRA) | What it is; start now |
| 1 | Chaos: chat bubble, email snippet, voice-note waveform with transcript, Hinglish order | CSS 3D layers and SVG waveform | Vague requests are the problem |
| 2 | Quote-lock: a scanner line; highlighter strokes drawn on the exact substrings, tagged `[92–113]` | SVG stroke-dashoffset over real text; offsets from the fixture | Facts are anchored to exact words |
| 3 | Sort into Confirmed, Unclear and Missing trays (Missing shown as dashed empty slots) | CSS transforms on shared elements | Nothing is guessed |
| 4 | Clarify: question cards pin to items, then gather into one reply that slides out of the phone | CSS and SVG | It writes the questions |
| 5 | Scope versus Ideas, plus a client reply changing one item on the timeline | CSS | Commitments stay apart; changes are tracked |
| 6 | Vendor (see D1): a Hinglish tailor's order through the same flow | CSS and SVG | It works for small vendors |
| 7 | Assembly: verified blocks rise into the brief; TO BE CONFIRMED stamps; the readiness gauge counts to the fixture's real value | three.js depth move (ULTRA); CSS (others) | Trustworthy and honest about gaps |
| 8 | Trust: what is stored where, what is masked, what is never sent (from the technical guide, every claim checked against code) | Static HTML | Safe to paste client chats |
| 9 | Entry: the stage resolves into a full-width request box | CSS plus View Transition | Start; it is the real product |

The current 1100vh walkthrough is replaced. The target total height is 600–700vh, with each beat about 60vh.

## 6. Tiers

| | LITE (0) | BALANCED (1) | ULTRA (2) |
|---|---|---|---|
| Chosen when | Reduced motion, Save-Data, 2G, ≤ 2 GB or ≤ 2 cores, no WebGL2, context failure, GPU tier 0 | ≤ 4 GB or ≤ 4 cores, GPU tier 1–2, small screens | Everything else |
| Hero | AVIF poster (rendered from the Blender scene) plus CSS | three.js, 1K KTX2, baked lightmap, DPR 1.5 | 2K KTX2, baked lightmap plus HDRI reflections, DOF, DPR 2 |
| JS | Core only (no three.js) | Core plus 3D | Core plus 3D |

**Watchdog:**
- It ignores the first 2 s.
- It steps down when p90 is above 20 ms for 2 consecutive 1 s windows, in this order: DPR, post FX, particles, blur, shadows, textures, then the tier.
- It steps up only after 5 s below 12 ms, with no step-down in the last 10 s, at most once per session.
- `?debug=perf` shows an overlay in development builds only.

**GPU tier:** `detect-gpu` with its benchmark JSON self-hosted (needs D4), or else a rule based only on the WebGL renderer string.

## 7. Budgets and the asset pipeline

**Byte budgets:**

| Item | Budget |
|---|---|
| Core JS before 3D | ≤ 60 KB brotli (target), against the 200 KB limit |
| App bundle | 153 KB, deferred |
| 3D chunk | three.js tree-shaken to the parts used ≤ 200 KB plus scene ≤ 25 KB, BALANCED and ULTRA only |
| Fonts above the fold | Newsreader subset for display (≤ 40 KB) plus Plex Sans 400 (22 KB), preloaded; the rest swap with metric-matched fallbacks. Inter removed. |
| GLB | ≤ 350 KB with Meshopt; textures KTX2 1K (BALANCED) or 2K (ULTRA); under 50k triangles |
| Poster | AVIF ≤ 90 KB at 1920 px wide, with responsive sizes |

**Blender** (using the blender-core, hardsurface, pbr, baking, game-optimization, export and asset-qa skills):
1. Rebuild `desk_scene.py` with the phone, notepad, pen and window light.
2. Bake lightmaps and AO into an atlas.
3. Add LODs for moving pieces.
4. Export the GLB, then compress with gltf-transform (Meshopt plus KTX2; see D4).
5. Self-host the decoders in `site/vendor/`.
6. Render poster images for LITE from the same camera.
7. Record every asset in `docs/ASSET-LICENCES.md` (procedural, or CC0 only).

**Security:** add a Content-Security-Policy in `vercel.json` that allows exactly:
- `self`;
- Google Identity and Firebase (`accounts.google.com`, `apis.google.com`, `*.googleapis.com`, `*.firebaseapp.com`);
- `gmail.googleapis.com`;
- `firestore.googleapis.com`.

The theme bootstrap script and inline critical CSS are hashed. No CDN: all three.js code, decoders and benchmarks are self-hosted.

## 8. Validation plan
The profiles, breakpoints, accessibility, fallback and functional checks follow the brief §16. The tools:
- the Playwright and Chrome harness (as in the baseline);
- Lighthouse, web-vitals and axe-core (D4).

Evidence goes to `docs/evidence/perf/`, and the final report to `docs/redesign/REPORT.md`.

## 9. Risks
1. **Bundle patch for the deferred mount.** The app's initial state must be patched by exact string. It is low risk (the patch tooling already verifies each patch) but must be covered by a test.
2. **Story height.** This is the largest design risk. The answer is to iterate on screenshots per beat at 390 px and 1440 px.
3. **Blender bake time and KTX2 tooling on Windows.** The fallback is WebP textures, if KTX2 encoding is unavailable.
4. **No-JS cannot open the workspace.** It is a client app; the notice is the honest answer.
5. **Time.** This is several days of work. It is built in the order the brief gives, LITE first, so every intermediate state is shippable.

## 10. Open decisions (need the team)
- **D1 Vendor beat.** BriefReady has no vendor or order-slip output yet; that is Round 3 improvement 3, not built. The brief says to show only real capabilities. Proposal: until improvement 3 ships, beat 6 shows a Hinglish tailor's order going through today's real flow ("Diwali se pehle" becomes a suggested date and a question; "achha sa" is flagged Unclear), with no order slip.
- **D2 Replace the 3D walkthrough.** The current interactive desk (card inspection, peek, lamp) is replaced by the new beats. The interactions can survive inside beats 2 and 7 if wanted.
- **D3 Landing shape.** The landing becomes static HTML, and the app bundle loads after it (§4.1). This is needed to reach the LCP and JS budgets.
- **D4 Tooling and dependencies.** These are development or self-hosted dependencies, installed from npm:
  - `lighthouse`;
  - `@gltf-transform/cli` plus the KTX2 encoder;
  - `web-vitals`;
  - `@axe-core/playwright`;
  - `detect-gpu` (its benchmark JSON is self-hosted).
