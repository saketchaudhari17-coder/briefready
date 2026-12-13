# F-0008 Mobile load: investigation (13 Dec 2026)

Profile: 390x844, 4x CPU slowdown, 1.6 Mbit/s down, 150 ms latency, cache off. Local server (no compression).

What the largest paint is: the "BriefReady" wordmark and then the landing text block. Both are drawn by React,
so nothing large can paint until the 491 KB main bundle (`/assets/index-Dt7X07D1.js`, uncompressed locally)
has downloaded and run. In the trace it finished at 6.5 s; the largest paint followed at 7.7 s.
About 20 helper scripts, 9 stylesheets and 3 preloaded fonts download over the same link at the same time.

Tried: `fetchpriority="high"` on the bundle and its stylesheet, `fetchpriority="low"` on 9 deferred helper scripts.
Result, 3 runs each, median: 7696 ms before, 7732 ms after. No gain (bandwidth is the limit, not order), so
the change was reverted.

Production (compressed) measured 4476 ms median on the same profile (docs/evidence/council/logs/*mobile-load*).

What would fix it (roadmap, not done here): paint the landing hero as plain HTML in `index.html` so the
first large paint does not wait for the bundle; load the trade, email-import and reply-review helpers when
the workspace opens instead of on the landing page.
Status: open, listed in KNOWN-LIMITATIONS.md.
