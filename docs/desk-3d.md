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
  └─ scroll     progress = how far the 600vh section has scrolled; damped toward the target each frame
site/desk3d.css  the sticky stage and the five chapter captions (real HTML, readable by screen readers)
```

**Why the scene is assembled in the browser.** Static props come from Blender (modelling, bevels, baked textures). Everything that carries words is built in code, so the text stays sharp at any size and can be changed without a re-render.

**Why a pure timeline.** Each object's pose is a function of scroll progress only, with no timers. Scrolling back plays everything backwards exactly, and jumping to any point (a link, a refresh mid-page) shows the right state at once. Damping only smooths the progress value itself, so the camera and objects can never drift apart.

**Lighting.** A warm 3200 K spot from the brass lamp casts the one real-time shadow, a cool directional fill comes from the upper left, and a small studio environment map gives the brass and the paper soft reflections. ACES tone mapping. The baked walnut texture already carries the grain and roughness variation, so the desk needs no extra real-time lights.

**Cost.** The section renders only while it is on screen and only when the scroll position or the window size changes. Pixel ratio is capped (1.75 on desktop, 1.5 on phones), there is one shadow map, and the textures are 2K JPEGs.

**Fallbacks.** If WebGL is unavailable or the visitor prefers reduced motion, the page loads the earlier video section instead.

## Chapters

| Scroll | Chapter | What happens |
|---|---|---|
| 0–18% | 01 The request | "Crumb & Co — Website Project Request" slides onto the desk, settles, and the camera pushes in. Phrases are tinted green (stated), amber (vague) and red (in conflict). |
| 18–36% | 02 Privacy | Charcoal strips slide over the email, phone and address; gold labels EMAIL_1, PHONE_1, CLIENT_ADDRESS_1 appear on them. The sticky notes lift and move aside. |
| 36–58% | 03 Quotes | Stated phrases lift off the page as index cards with a check mark. One claimed point with no quote in the request drops into the leather tray, and the stamp presses NOT FOUND onto it. |
| 58–76% | 04 Conflicts | "Live in 3 days" and "2-week approval" rise to opposite sides; a crimson pin drops between them and red cords pull taut. |
| 76–100% | 05 The brief | The final brief slides in from the right, the cards settle into its sections, TO BE CONFIRMED stamps land on open rows, the readiness score counts 14 → 22 → 35 → 46, and the camera pulls back to the whole desk. |

## Rebuilding the assets

```
blender --background --factory-startup --python blender/desk_scene.py -- --out site/desk
```

Libraries: Three.js r187 (MIT, `site/vendor/three/LICENSE`). Modelled and baked with Blender 5.3. Written with AI assistance (Claude), like the rest of the project.
