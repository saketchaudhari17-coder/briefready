# Performance report (Round 3 council)

| Measurement | Where | Result |
|---|---|---|
| Largest paint, throttled mobile (4x CPU, 1.6 Mbit/s, 150 ms), median of 3 | Production | 4476 ms (first paint 3384 ms, layout shift 0, 1204 KB transferred) |
| Same profile | Local server (uncompressed) | 7696 ms median; 7732 ms with priority hints (reverted, no gain) |
| Layout shift | Local and production | 0 |

Cause (F-0008): the largest paint is text drawn by React, so it waits for the 491 KB main script, which shares
the link with about 20 helper scripts. Fix on the roadmap: paint the landing hero as HTML first and load workspace
helpers when the workspace opens. Details: [f-0008/investigation.md](f-0008/investigation.md).
Analysis time (7 to 17 s typical) was not re-measured by this council.
