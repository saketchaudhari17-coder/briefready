# Security report (Round 3 council)

- **Security check** (`node scripts/security-check.mjs`): 16 / 16 in the working copy and in a fresh clone at `332d6ac`. Full table: [../security-report.md](../security-report.md).
- **Production** (`--url`): 17 / 17 on 12 December at `49cf42b`. The council's fixes were deployed at `b8f4a27`. Only the production smoke test was run after that, not the full `--url` check.
- **Finding F-0012** (fixed): the secret scan failed on a fresh README setup because an empty `GEMINI_API_KEY` was read as the next line. A false failure, not a leak; fixed in `332d6ac` with `server/test/env-value.test.js`.
- **No new vulnerability** was found by the squads that ran. 56 of 100 squads were not started; their areas were not reviewed.
- **Open, from earlier work**: CSP is report-only in production; links are bearer links; the free-tier key's data terms. See [../../KNOWN-LIMITATIONS.md](../../KNOWN-LIMITATIONS.md).
