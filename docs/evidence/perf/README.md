# Performance and quality evidence

| Folder | What | How |
|---|---|---|
| `baseline/` | The live site before the landing rebuild (13 Dec 2026). `baseline.json` (3 runs per profile, medians), first-viewport screenshots per profile, and `audit/` section screenshots at 1440 px and 390 px. | Playwright driving installed Chrome, with CDP CPU and network throttling and the cache disabled. Load metrics come from PerformanceObserver (FCP, LCP, CLS, long tasks; TBT is the sum of long-task time over 50 ms). Frame times are rAF deltas during a scripted scroll of the whole page. Transfer sizes come from CDP `encodedDataLength`. Not Lighthouse. |

**Profiles:**
- **mobile-midrange:** 390×844 at DPR 3, 4× CPU, 150 ms latency at 1.6 Mbit/s;
- **laptop-1366-4x:** 4× CPU, 40 ms at 10 Mbit/s;
- **desktop-1920:** no throttling.
