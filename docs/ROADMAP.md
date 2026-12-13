# Roadmap

Ordered by what most reduces risk for real users. Each item says what "done" means.

| # | Item | Done when |
|---|---|---|
| 1 | Move to a paid Gemini key before real client data | `GEMINI_TIER=paid` shown by `/api/health`; privacy page updated |
| 2 | Paint the landing page as plain HTML first; load trade, email and reply helpers only when the workspace opens | Throttled mobile largest paint under 2.5 s on production (journey J7 passes) |
| 3 | Apply the PDF text corrections and re-export it | Every row in `docs/evidence/council/pdf-changes.md` applied; claims gate passes |
| 4 | Enforce the Content-Security-Policy in production | A week of clean reports from real sign-in and Gmail use |
| 5 | Screen-reader pass with NVDA and VoiceOver | Main journey completed with each, findings fixed |
| 6 | Run the locked test split of the extraction set | Results published next to the validation results |
| 7 | Person-reviewed labels for the reply scenarios, then more than 60 scenarios | Labels signed off; recall and precision re-measured |
| 8 | Questions in the client's own language (Hindi first) | A Hindi request gets Hindi questions, evaluated on a labelled set |
| 9 | Holiday data each year, plus state lists | 2028 list added when published (mid 2027) |
| 10 | Run the 56 council squads that were not started | Each has a logged check or a finding |
| 11 | Harden the in-browser file parsers in the next app rebuild | Parsers run in a worker with size and time limits |
| 12 | Five-person hallway test with real freelancers and shop owners | Time from paste to questions sent, and what each person misunderstood, recorded per person |
