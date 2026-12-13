# Accessibility report (Round 3 council)

Tools: axe-core 4.14.1 with WCAG 2.0 and 2.1 A and AA rules, Playwright keyboard checks, in Chrome with the CSP enforced.

| Check | Result |
|---|---|
| Landing and all four stages, light mode (J1, J3.axe) | No serious or critical issue (after F-0002, F-0004) |
| Landing and all four stages, dark mode (R2.dark) | No serious or critical issue |
| First 20 Tab stops show a focus indicator (J6) | Pass (after F-0009) |
| History drawer: focus in on open, back to History on Escape, unreachable when closed (J8) | Pass (after F-0003) |
| 320 px: no sideways scroll; no control under 24 × 24 px (J4) | Pass |
| 200 % zoom (R2.zoom200) | No sideways scroll |
| Reduced motion (R2.motion) | No errors, review works |

Fixed: F-0002 (12 unnamed copy buttons), F-0003 (focusable hidden drawer), F-0004 (contrast 3.75:1), F-0005
(names that did not contain the visible text), F-0009 (no focus ring on the request box), F-0011 (raw library
error on a damaged file).
Not done: a screen-reader pass with NVDA or VoiceOver; a real-user test. Automated rules find only part of the
issues a person would.
