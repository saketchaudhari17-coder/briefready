These 13 files are NOT round-1 results. A mistaken command (`run.mjs --help`, which the harness read as
"run round 1") re-ran these tests against the fixed engine for about two minutes and overwrote the
round-1 detail files before it was stopped. The round-1 record of every run (status, failures,
warnings, timing) is intact in `../round-1/summary.json`, written when round 1 finished; the
analysis (`node tools/judges/analyse.mjs 1`) reads that file. The full engine responses of these
13 round-1 runs are lost.
