# BriefReady Design System

Version 0.1 · Source of truth for tokens: [`client/src/index.css`](../client/src/index.css)

## Principles

1. **Evidence is the hero.** The UI exists to show *where a claim came from*. Quotes, highlights and
   status are the most visually distinct things on screen. Everything else is quiet.
2. **Status colour means one thing.** Green, amber, sky, orange and rose are reserved for
   requirement status. They are never decorative.
3. **Dense, calm, legible.** 14px body, restrained radii, 1px borders instead of shadows, one accent.
   Think Linear / Notion, not a marketing dashboard.
4. **Uncertainty is never styled as success.** `TO BE CONFIRMED` and "Needs review" must look
   unfinished (dashed borders, muted text), never like completed content.

---

## 1. Tokens

Use semantic utilities only (`bg-surface`, `text-fg-muted`, `border-border`, `text-unclear`…).
Raw palette classes (`zinc-500`, `amber-100`) and hex values are not allowed in components.

### 1.1 Neutral colours

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#ffffff` | `#0a0a0c` | Page background |
| `bg-subtle` | `#fafafa` | `#0f0f12` | App chrome, sidebars, source-text panel |
| `surface` | `#ffffff` | `#131316` | Cards, panels, popovers |
| `surface-hover` | `#f4f4f5` | `#1b1b1f` | Row / button hover |
| `surface-active` | `#ececee` | `#232328` | Pressed, selected row |
| `border` | `#e4e4e7` | `#26262b` | Default 1px dividers |
| `border-strong` | `#d4d4d8` | `#36363d` | Inputs, emphasised dividers |
| `fg` | `#18181b` | `#f4f4f5` | Primary text |
| `fg-muted` | `#52525b` | `#a1a1aa` | Secondary text, labels |
| `fg-subtle` | `#71717a` | `#80808a` | Meta, placeholders, hints (AA ≥ 4.5:1) |
| `ring` | `#6366f1` | `#818cf8` | Focus outline |

### 1.2 Accent

| Token | Light | Dark | Use |
|---|---|---|---|
| `accent` | `#4f46e5` | `#818cf8` | Primary buttons, links, active tab indicator |
| `accent-hover` | `#4338ca` | `#a5b4fc` | Hover of the above |
| `accent-fg` | `#ffffff` | `#0a0a0c` | Text on `accent` |
| `accent-bg` | `#eef2ff` | indigo 12% | Selected item tint, text selection |

Rule: at most **one** accent-filled button per view.

### 1.3 Requirement status (domain tokens)

Each status has `fg`, `-bg`, `-border`, and (where evidence exists) `-mark` for source highlights.

| Status | Token | Hue | Meaning | Has evidence? |
|---|---|---|---|---|
| Confirmed | `confirmed` | Green | Explicitly stated, quote verified | Yes (`confirmed-mark`) |
| Unclear | `unclear` | Amber | Mentioned but ambiguous | Yes (`unclear-mark`) |
| Missing | `missing` | Sky | Not mentioned at all | **No**, never highlight |
| Needs review | `review` | Orange | AI claim could not be verified | Sometimes (`review-mark`) |
| Contradiction | `conflict` | Rose | Two statements conflict | Yes (`conflict-mark`) |

Semantic aliases for generic feedback reuse these hues: success → `confirmed`, warning → `unclear`,
info → `missing`, danger/error → `conflict`.

### 1.4 Impact

Impact is shown as a **3-segment meter + label**, not just colour (colour-blind safe).

| Level | Segments filled | Colour | Score |
|---|---|---|---|
| High | 3 | `conflict` | ≥ 2.0 |
| Medium | 2 | `unclear` | ≥ 1.2 |
| Low | 1 | `fg-subtle` | < 1.2 |

### 1.5 Typography

Fonts: **Inter Variable** (UI) and **JetBrains Mono Variable** (IDs, scores), self-hosted via
`@fontsource-variable`. No third-party font CDN.

| Token | Size / line | Use |
|---|---|---|
| `text-2xs` | 11 / 16 | Badges, kbd, meta counts |
| `text-xs` | 12 / 18 | Labels, table headers, captions |
| `text-sm` | 13 / 20 | Dense lists, secondary content |
| `text-base` | 14 / 22 | **Default body** |
| `text-md` | 16 / 24 | Card titles, source request text |
| `text-lg` | 18 / 26 | Section headings |
| `text-xl` | 22 / 30 | Page titles |
| `text-2xl` | 30 / 36 | Landing hero only (the maximum) |

Weights: 400 body, 500 labels/buttons, 600 headings. Headings use `tracking-tight`.
IDs (`R4`, `C1`, `Q2`) are always `font-mono text-2xs text-fg-subtle`.

### 1.6 Spacing, radius, elevation, motion

- **Spacing**: Tailwind 4px scale. Use 1, 1.5, 2, 3, 4, 6, 8, 12 only.
  Card padding `p-4` (compact `p-3`), section gap `gap-6`, list row `py-2 px-3`.
- **Radius**: `rounded-sm` 4 (badges), `rounded-md` 6 (buttons, inputs), `rounded-lg` 8 (cards),
  `rounded-xl` 10 (modals). Nothing rounder, and no fully rounded cards.
- **Elevation**: borders first. `shadow-sm` cards on hover only; `shadow-md` popovers/menus;
  `shadow-lg` modals/toasts.
- **Motion**: 120 ms default (`transition-colors`), `animate-fade-in` 160 ms for mounting
  popovers, `animate-pulse-mark` once when jumping to evidence. All motion is disabled under
  `prefers-reduced-motion`.

---

## 2. Core components

Location: `client/src/components/ui/`. All accept `className` for layout-only overrides.

### Button

| Variant | Use |
|---|---|
| `primary` | The single main action (Analyse, Generate message) |
| `secondary` | Supporting actions (Copy, Export) |
| `ghost` | Toolbar / low-emphasis actions |
| `danger` | Destructive (Delete analysis, Reject change) |

Sizes `sm` (h-7, text-sm), `md` (h-8, text-base). States: hover, active, disabled (50% opacity,
`cursor-not-allowed`), loading (spinner replaces icon, label stays, `aria-busy`).
Icon + label gap `gap-1.5`, Lucide icons at 14 px (`sm`) / 16 px (`md`).

### IconButton
Square `sm` 28 px / `md` 32 px, `ghost` by default. **`aria-label` is required.** Tooltip on hover.

### Badge / StatusBadge
`text-2xs font-medium rounded-sm px-1.5 py-0.5 border`. `StatusBadge status="confirmed|unclear|missing|needs_review|contradiction"`
(the API's status names) maps to the `confirmed / unclear / missing / review / conflict` tokens
(`bg-{s}-bg text-{s} border-{s}-border`) with a leading 6 px dot. Mapping lives in `STATUS_STYLES`
(`components/ui/Badge.jsx`); always use full class strings there so Tailwind can detect them.

A living preview of every primitive in both themes is at **`http://localhost:5173/#design`**.

### ImpactMeter
`<ImpactMeter level score factors rationale />`: three 4×10 px bars plus a label. Opens a popover with
the four factor values, the weights and the rationale ("Why this priority?").

### Card / Panel
`bg-surface border border-border rounded-lg`. Header: `px-4 py-3 border-b`, title `text-sm font-semibold`,
optional count in `text-fg-subtle`. Interactive cards get `hover:bg-surface-hover`.

### Tabs
Underline style: `text-sm font-medium text-fg-muted`, active `text-fg` with a 2 px `accent` bottom
border. Each tab may show a count badge. Arrow keys move between tabs (`role="tablist"`).

### Input / Textarea
`h-8 rounded-md border-border-strong bg-surface px-2.5 text-base`, focus ring `ring`.
Textarea for the request: `font-sans text-md leading-relaxed`, live character count with limit,
turns `text-conflict` over the limit.

### Checkbox, Select
Native elements styled with `accent-color: var(--accent)`; checklist status uses a compact Select
with status dot.

### Banner
Full-width inline message: `info | warning | error | sample`. `sample` (development mode) is amber,
**always visible, not dismissible**, and states plainly that the content is not AI output.

### Toast
Bottom-right, `shadow-lg`, auto-dismiss 3 s, for transient confirmations ("Copied to clipboard").
Never use toasts for errors that need action; use a Banner.

### Dialog (Confirm)
`rounded-xl shadow-lg`, focus trapped, `Esc` closes. Used for "Re-analysing will replace your edits".

### EmptyState
Lucide icon 20 px in a 40 px `bg-bg-subtle` square, title `text-base font-medium`, one line of
`text-fg-muted`, optional single action.

### Skeleton / ProgressSteps
Analysis takes 10–25 s, so use **named steps**, not a bare spinner:
Extracting requirements → Verifying evidence → Scoring impact → Writing questions.
Steps tick off on a timer while the request runs; the final state comes only from the real response.

---

## 3. Domain patterns

### EvidenceQuote
Inline quote chip: `font-normal text-sm border-l-2 border-{status}-border pl-2 text-fg-muted`, wrapped
in a button. Click → scroll the source panel to the span, apply `animate-pulse-mark`.
Keyboard: `Enter`. Screen reader: "Show evidence in original request: '…'".

### SourceHighlight (left panel)
Original request rendered **exactly as submitted** (`whitespace-pre-wrap`). Verified spans become
`<mark>` with `bg-{status}-mark rounded-sm`, no text colour change. Active span gets the ring pulse.
Overlapping spans: the higher-severity status wins (conflict > review > unclear > confirmed).
Missing items never produce marks.

### RequirementRow
`[StatusBadge] Title · ID` / detail in `text-fg-muted` / evidence chips / (unresolved) ImpactMeter +
clarification text. `review` rows show the AI's discarded quote struck through with the reason.

### ContradictionCard
Two stacked quotes (A / B) with `border-conflict-border`, the reason, what to clarify, and a
"Mark resolved" action that requires a short resolution note. Resolved cards collapse with a
`confirmed` check; they are never auto-resolved.

### TBC field
Empty brief section: dashed `border-border-strong` box, text `TO BE CONFIRMED` in
`text-2xs font-semibold tracking-wide text-fg-subtle`, followed by links to the pending items.

### ScopeChange verdict
Verdict pill: `Already included` (confirmed) · `Changes scope` (unclear) · `New scope` (conflict),
with affected requirement IDs and Accept / Reject buttons. Nothing is applied until the user chooses.

---

## 4. Accessibility checklist

- Text contrast ≥ 4.5:1 in both themes (tokens chosen for this); status is never shown by colour
  alone (dot + label, meter segments).
- Every interactive element is reachable by keyboard and has a visible focus ring.
- Icon-only buttons have `aria-label`; live analysis progress uses `aria-live="polite"`.
- Respect `prefers-reduced-motion` and `prefers-color-scheme` (manual override stored in
  `localStorage['briefready:theme']`).

## 5. Do's and don'ts

| Do | Don't |
|---|---|
| Use `text-unclear` for an ambiguous item | Use amber for a "warning" icon unrelated to requirements |
| Show `TO BE CONFIRMED` as visibly unfinished | Fill an empty section with plausible text |
| One primary button per view | Two accent buttons side by side |
| Borders to separate; shadows only for overlays | Gradients, glows, heavy drop shadows |
| `text-xl` page titles | Giant hero headings inside the app |
