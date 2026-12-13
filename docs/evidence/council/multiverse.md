# Conditions the product was run under (Round 3 council)

Only conditions that a logged check actually ran are listed. "Not run" means unknown, not passing.

| Dimension | Ran | Not run |
|---|---|---|
| Browser | Chrome (all suites), Microsoft Edge (R2.edge: full review) | Firefox, Safari, mobile browsers on real phones |
| Viewport | 320 px (J4), 390 × 844 mobile (J7), 683 px = 200 % zoom (R2.zoom200), 1366 × 820, 3840 × 2160 (R2.4k) | Tablet portrait |
| Theme | Light (journeys), dark (R2.dark) | Windows high-contrast mode |
| Motion | Normal, reduced motion (R2.motion) | |
| Network | Fast local, throttled 1.6 Mbit/s with 4x CPU (J7, mobile-load), offline (R2.offline), API 503 then recovery (R2.api503, R2.retry) | Real 3G or flaky mobile network |
| AI | No key: quick check (all browser suites); simulated hostile models (Engine Arena); two live analyses on production (smoke, before and after the deploy) | Quota exhaustion on the live key |
| State | Empty history (R2.empty), history after reload (J5), two tabs at once (R2.twotabs), refresh mid-review (R2.refresh) | Storage full, private browsing modes per browser |
| Input | Empty, whitespace, 19 characters, emoji only, over 20,000 characters (J2), damaged DOCX, fake PDF, text file (R2.files), no microphone (R2.mic) | Very large real PDFs, scanned images |
| Where | Working copy, two fresh clones (`5bda303`, `332d6ac`), production (smoke, mobile load) | Full suites against production after the 13 Dec deploy (smoke test only) |
| CSP | Enforced in every browser test | |
