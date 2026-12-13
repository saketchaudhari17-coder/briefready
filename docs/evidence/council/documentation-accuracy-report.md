# Documentation accuracy report (Round 3 council)

- **Claims register**: 35 claims from the PDF, README and site checked against code and logs: [claims.csv](claims.csv).
  21 verified, 9 outdated, 2 wrong, 1 partly outdated, 1 unverified, 1 fixed.
- **PDF** (F-0007, open): 2 wrong statements (link ID size; "private" link), 9 outdated and 1 partly outdated (the finding title says 11 outdated; the register has 10). Exact replacement
  text: [pdf-changes.md](pdf-changes.md). The PDF has no editable source here.
- **README** corrected in Round 3: masking list, no-key behaviour, known limitations (mobile load, accessibility
  scope), roadmap, external services and test-only tools, the council's real coverage (44 of 100 squads ran).
- **`.env.example`** (F-0006, fixed): now documents every variable the server reads; a test keeps it that way.
- **A stranger can run it**: a fresh clone with only the README steps passed 170 / 170 tests.
- **Errors in the council's own records**, corrected in the log: three finding numbers swapped from P7 on (the
  round 1 commit message `67d9b36` carries them); a wrong tie-break reason for the third finalist; a claim of
  "0 unsupported confirmations in 8 arena rounds" (round 1 found one); a Gemini count of 1 (one analysis is two
  model calls).
