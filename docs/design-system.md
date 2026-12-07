# BriefReady design system (live website)

This describes the website that is deployed: `site/`. It is a production build of the BriefReady web app, committed as built output. Its tokens live in `site/assets/index-DaraWL-z.css`. Our own additions use those same tokens:

- `site/lens.css`
- `site/engine-scroll.css`
- `site/council-fixes.css`

The older React app in `client/` used a different, neutral design system. It is not deployed. Its tokens are in `client/src/index.css`.

> **Liquid glass (December 2026).** `site/glass.css` is loaded after every other stylesheet and turns the editorial theme into clear frosted glass. Panels, buttons, pills and the header are translucent, with a 22 px blur, a bright top edge and a soft drop shadow. They sit on a neutral background lit by three soft blue, violet and teal glows. There is no brass: the accent is blue (#0a5fcc in light mode, 5.4:1 contrast on the page; #6cb4ff in dark mode). Status colours (confirmed, unclear, missing, conflict) are unchanged in meaning. With "reduce transparency" set, the surfaces become solid. The 3D desk keeps its walnut look because it is an illustration. Layout and features are unchanged.
>
> **Theme update (December 2026).** The steampunk look (brass frames, rivets, gears, Cinzel) has been replaced by an editorial theme: walnut desk, archival paper and brass hairlines, in light and dark modes. It lives in `site/theme.css` and `site/theme.js`, loaded after everything else; the bundle is not changed. `theme.css` points the bundle's tokens below at the new palette, so the token names still apply, but the hex values in the older tables are those of the previous dark-only theme.
>
> | Role | Light | Dark |
> |---|---|---|
> | Page / band / paper | #f6f1e7 / #ede6d8 / #fdfaf4 | #171411 / #3a2a1d / #211c17 |
> | Text / secondary / hint | #191612 / #52493d / #6b6153 | #f3eadb / #c2b6a2 / #a3967f |
> | Hairline / brass accent | #d4c8b4 / #8a5a12 | #3d342a / #e5b869 |
> | Confirmed | #1f702b on #d4efd0 | #8fd39a on #1f3a24 |
> | Needs review | #7430a3 on #ecd7f8 | #d9a9f3 on #3b2547 |
> | Unclear / Missing / Conflict | #8f5400 / #a3420f / #a8261b | #efbd6b / #ee9a62 / #ef8a7c |
>
> Type: Newsreader (display), IBM Plex Sans (body), IBM Plex Mono (data). The theme follows the system setting until the visitor picks one with the header toggle (saved in localStorage as `br-theme`). The 3D desk stays a dark stage in both modes.

## Principles

1. **Evidence first.** The most distinct things on screen are the client's own words and the status of each point.
2. **One meaning per status colour.** The status colours below are used for status only, on every screen: highlights, dots, chips, the landing page and the 3D section.
3. **Status never relies on colour alone.** Each status also has its own underline style, which survives greyscale print.
4. **Uncertainty never looks finished.** Open fields read "TO BE CONFIRMED". Unclear wording keeps its "(to be confirmed)" tag inside free text.
5. **The theatre calms down when work starts.** The landing page uses the full brass frame. The workspace (`html[data-view=report]`) uses a thin frame with no sheen.

## Colour tokens

Contrast is measured on the page background `#0d0d11` and on the darkest panel `#1d1b22`. WCAG AA for body text is 4.5:1.

| Token | Hex | Use | Contrast (page / panel) |
|---|---|---|---|
| `--color-parchment` | `#f1e9da` | Main text | 16.1 / 14.1 |
| `--color-muted` | `#b3a892` | Secondary text, labels | 8.3 / 7.3 |
| `--color-faint` | `#9d927e` (was `#857b6a`) | Hints, meta. Raised by the review council | 6.3 / 5.6 |
| `--color-brass` / `--color-brass-hi` | `#c6923e` / `#e5b869` | Frames, focus rings, selected project-type pill | brass-hi 10.5 / 9.3 |
| `--color-ink` | `#0d0d11` | Page background | |

### Status colours

| Status | Token | Hex | Highlight (`.mark-*`) | Line style |
|---|---|---|---|---|
| Confirmed | `--color-patina` | `#a6cf86` | green tint | solid underline |
| Unclear | `--color-amber` | `#ffbf5e` | amber tint and glow | dashed underline |
| Missing | `--color-rust` | `#f59b3b` | none (no quote exists) | n/a |
| Conflict | `--color-oxblood` | `#ec5a45` | red tint | wavy underline |
| Suspicious instruction | `--color-oxblood` | `#ec5a45` | red outline | outline box |

Notes on the status colours:

- Missing was oxblood on the landing page and rust in the workspace. It is now rust everywhere; oxblood means Conflict.
- In the 3D section the chips use the same three status colours.

## Type

| Role | Font | Where |
|---|---|---|
| Display | Cinzel Variable (`--font-display`) | Page and stage headings, the header wordmark |
| Body | Inter Variable (`--font-sans`) | All reading text, buttons, example buttons |
| Data | JetBrains Mono Variable (`--font-mono`) | Stage tags ("STAGE 1"), counters and readouts only, never sentences |

## Motion

- Easing: `--ease-instrument` `cubic-bezier(.22, 1, .36, 1)` for panels; `--ease-press` for button presses.
- With `prefers-reduced-motion: reduce`, or with the data saver turned on, the following happens:
  - The 3D section shows its four steps as a static grid with no video.
  - Stage changes jump instead of scrolling.
  - The project-type pills do not animate.
- The 3D video loads only its first frames (`preload="metadata"`) until the section is within 600 px of the screen.

## Components (as built)

| Component | Classes / file | Notes |
|---|---|---|
| Primary button | `.btn-glass` | One per area. The sign-in dialog's primary button is "Continue without signing in". |
| Quiet button | `.btn-quiet` | Copy, Export and other secondary actions |
| Project-type pills | `.br-lens-pill` (`lens.js`) | Radio group with arrow-key navigation. Picking a type fills in an example only when the box is empty or holds an example. |
| Stage bar | `nav[aria-label="Workspace stages"]` | Four columns on desktop; two columns with stage names on phones (under 640 px) |
| Impact details | `.br-impact-toggle` | Folded by default ("Show impact details") |
| Terms to agree | `.br-terms` (Stage 2) | Rust border. Shows the client's exact wording, why it is risky, and a suggested reply with a Copy button. |
| Copy formats | `.br-copy-format` | "Copy Questions" copies an email. "WhatsApp" and "Plain list" sit beside it. |
| Short-request hint | `.br-short-hint` | Amber; shows below 20 characters (the engine's minimum) |

## Accessibility checklist

- [x] Body and hint text at least 4.5:1 on every background above.
- [x] Status shown by line style as well as colour, in print too.
- [x] The sign-in dialog:
  - takes focus;
  - keeps Tab inside;
  - closes on Escape;
  - returns focus to its opener.
- [x] The seconds counter on the progress card is hidden from screen readers, so it is not read out every second.
- [x] The 3D section gives screen readers one plain list of the four steps; the animated cards are hidden from them.
- [x] The project-type pills are a labelled radio group.
- [ ] No full screen-reader pass (NVDA / VoiceOver) has been done yet. See the roadmap in the README.

## Print

- The top toolbar's **Export PDF** prints the full report.
- Stage 4's **Export PDF** prints the brief only.
- Brief fields print their whole text: a print-only copy replaces each text box, so nothing is clipped.
- Buttons, toggles and the history panel never print.
