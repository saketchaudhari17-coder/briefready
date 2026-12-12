# The 3D desk: a scroll-driven walkthrough

The landing page shows how BriefReady works as a real-time 3D scene: a client's request lands on a walnut desk and is turned into a brief, step by step, as the visitor scrolls. This replaces the earlier pre-rendered video section (`engine-scroll.js`), which is kept as the fallback.

## Architecture

```
blender/desk_scene.py ──(Blender 5.3, headless)──► site/desk/desk.glb      props: desk, lamp, tray, stamp, pin, cup ...
                                                  site/desk/*.jpg          walnut and leather textures baked from procedurals
site/desk3d.js  (ES module, Three.js r187 from site/vendor/three)
  ├─ scene      loads desk.glb; builds papers, index cards, redaction strips and cords in code
  ├─ text       every document is drawn on a canvas with the site's fonts (Inter, Cinzel, JetBrains Mono)
  │             and used as a texture, so the words are real text, never AI-generated lettering
  ├─ timeline   one pure function: state = timeline(progress), progress 0..1
  │             every object's position, rotation and visibility, and the camera, come from it
  └─ scroll     progress = how far the 1100vh section (950vh on phones) has scrolled; damped toward the target each frame
site/desk3d.css  the sticky stage and the five chapter captions (real HTML, readable by screen readers)
```

**Why the scene is assembled in the browser.** Static props come from Blender (modelling, bevels, baked textures). Everything that carries words is built in code, so the text stays sharp at any size and can be changed without a re-render.

**Why a pure timeline.** Each object's pose is a function of scroll progress only, with no timers. Scrolling back plays everything backwards exactly, and jumping to any point (a link, a refresh mid-page) shows the right state at once. Damping only smooths the progress value itself, so the camera and objects can never drift apart.

**Lighting (baked + live).**
- **Live lights.** A warm 3200 K spot from the brass lamp, a cool directional fill from the upper left, a hemisphere sky, and a small studio environment map for the brass and paper reflections. ACES tone mapping.
- **Baked lightmap.** The soft shadows and contact occlusion of every static prop are baked in Blender (Cycles on the GPU) into a lightmap on the desk's second UV channel, `site/desk/desk-lm.webp` (74 KB): the red channel holds the lamp shadow, the green channel ambient occlusion. The bake lamp sits exactly where the three.js spot is.
- **Shader step.** A small change to the desk material multiplies the baked map into its lighting after three.js has summed the lights: direct light by the shadow, indirect light by the occlusion. So the varnish still gets the live lamp's highlight, and turning the lamp off fades its baked shadows too.
- **Contact shadows.** There is no real-time shadow map. Everything that moves (papers, cards, the stamp, the pin) gets a soft contact shadow, one blurred footprint per object. It is pushed away from the lamp by the object's height, grows and fades as the object lifts, and dims with the lamp.

**Cost.**
- **Loading.** three.js and the desk load only after the page itself has loaded and the browser is idle, and only once the story is within about one screen.
- **Two model sizes.** `desk-high.glb` is 592 KB with 2K wood textures. `desk-lite.glb` is 282 KB with 1K textures and is used on phones, devices with 4 GB of memory or less or 4 cores or fewer, and with Data Saver. Both use Meshopt geometry and WebP textures, with the decoder vendored in `site/vendor/three/jsm/libs`.
- **Size.** About 15k triangles in total.
- **Rendering.** The section renders only while on screen, with the tab visible, and only while something moves: the loop sleeps once the scroll, the camera and every hover or peek animation have settled.
- **Per frame.** Nothing is allocated, and the layout is never read inside a frame; the section is measured on resize.
- **Pixel ratio.** Capped at 2 on desktop and 1.5 on phones.
- **Watchdog.** It drops the pixel ratio if the first 100 frames average over 22 ms.
- **Measured** (1366×768, 4× CPU throttle, scrolling through the story): desk work per frame has a median of 8.2 ms and a 99th percentile of 15.8 ms. Frames longer than 17.5 ms fell from 630 to 371 against the previous version.
- **Clean-up.** `dispose()` frees everything on `pagehide`.

**Fallbacks.** If WebGL is unavailable or the visitor prefers reduced motion, the page loads the earlier video section instead.

## Chapters

The scroll is split into six chapters. The scene keeps its own five-part story time. `desk3d.js` maps scroll progress to story time, and holds the story still during "Questions" (scroll 64–80%), while the camera goes to the phone.

- **01 Request, new opening.** It now begins on a close-up of the phone: the client's chat as it arrived (WhatsApp-style messages and a voice note, drawn in the browser as real text). The camera then pulls back as the request lands on the desk.
- **05 Questions, new chapter.** The camera returns to the phone, and BriefReady's questions go out as one outgoing WhatsApp reply. The questions are the six listed in the demo brief: the launch-date conflict, "ASAP", "modern and premium", the menu text, order payment, and what counts as done. On portrait screens the phone is framed between the step bar and the caption.

The table below describes the original story time.

| Scroll | Chapter | What happens |
|---|---|---|
| 0–18% | 01 The request | "Crumb & Co — Website Project Request" slides onto the desk, settles, and the camera pushes in. Phrases are tinted green (stated), amber (vague) and red (in conflict). |
| 18–36% | 02 Privacy | Charcoal strips slide over the email, phone and address; gold labels EMAIL_1, PHONE_1, CLIENT_ADDRESS_1 appear on them. The sticky notes lift and move aside. |
| 36–58% | 03 Quotes | Stated phrases lift off the page as index cards with a check mark. One claimed point with no quote in the request drops into the leather tray, and the stamp presses NOT FOUND onto it. |
| 58–76% | 04 Conflicts | "Live in 3 days" and "2-week approval" rise to opposite sides; a crimson pin drops between them and red cords pull taut. |
| 76–100% | 05 The brief | The final brief slides in from the right, the cards settle into its sections, TO BE CONFIRMED stamps land on open rows, the readiness score counts 14 → 22 → 35 → 46, and the camera pulls back to the whole desk. |

## Interactions

- **Scroll** drives the timeline, damped so a flick eases in. Scroll speed leans the papers slightly.
- **Step pills** (Request, Mask, Verify, Check, Brief) jump to each chapter. On phones they sit at the top with short labels and are 44 px tall.
- **Inspect a card.** From the Verify chapter on, click or tap an index card, the NOT FOUND claim or a conflict note. A popover shows a badge such as `EXACT MATCH · CHAR 92–113` (where the quote sits in the request text) and the quote in the request's own words. Esc, Close or a click on empty space closes it. "Inspect the next" steps through them with the keyboard.
- **Hold to peek** (Mask to Check chapters) slides the redaction strips aside while held, by pointer or by Space/Enter.
- **Lamp** toggles the desk lamp (`aria-pressed`).
- **Look around.** The mouse tilts the camera slightly, and dragging orbits up to 18° by 10° and springs back on release. Touch keeps native page scrolling, so drag-orbit is mouse only; taps still inspect cards.
- **Effects.** A gold scan beam sweeps the request in the Mask chapter, gold filaments link each card to its phrase, red filaments link the two conflicting dates, and dust drifts in the lamp light.

## The reviewing dialog

While a request is analysed, the "Reviewing the request" dialog (`site/reviewing.js`, `site/reviewing.css`) borrows the same canvas through `window.BRDesk.borrow(host)`. Its left column shows the live desk with the line "3D LIVE PIPELINE · STEP n OF 05". Its right column shows a timer, the step rail and Cancel. The five steps (Mask, Extract, Verify, Check, Brief) are timer-based estimates from the bundle, fast-forwarded when the analysis returns; they are not live progress reports from the engine. When the dialog closes, `release()` moves the canvas back to the landing page. With reduced motion the dialog shows a still frame.

`window.BRDesk` also has `renderAt(p, t)` and `stats()` for automated tests.

## Rebuilding the assets

```
blender --background --factory-startup --python blender/desk_scene.py -- --out <tmp> --res 2048
gltf-transform resize <tmp>/desk.glb r.glb --width 1024 --height 1024 --pattern "T_Desk_R"
gltf-transform optimize r.glb site/desk/desk-high.glb --compress meshopt --texture-compress webp \
  --simplify false --instance false --join false --flatten false --prune-attributes false
gltf-transform resize <tmp>/desk.glb l.glb --width 1024 --height 1024   # then the same optimize -> desk-lite.glb
copy <tmp>/desk-lm.webp to site/desk/
```

**Notes on rebuilding:**
- `--prune-attributes false` keeps the desk's second UV channel; no glTF material uses it, but the lightmap does.
- The stamp and the pin are exported under an empty that carries their pivot. Mesh quantisation writes a scale into the mesh node itself, so the browser animates the empty.
- On Windows with Blender from the Microsoft Store, run Blender through `blender-launcher.exe` with a small wrapper script that writes the output to a log file, because the launcher detaches from the console.

**Asset licences:** every model and texture is procedural (made by `blender/desk_scene.py`); there are no downloaded assets. The Meshopt decoder is from three.js r187 (MIT, © Arseny Kapoulkine). gltf-transform (MIT) is a build-time tool only.

Libraries: Three.js r187 (MIT, `site/vendor/three/LICENSE`). Modelled and baked with Blender 5.3. Written with AI assistance (Claude), like the rest of the project.
