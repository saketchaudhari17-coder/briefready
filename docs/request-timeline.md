# Request timeline, build prompt and dates to confirm

December 2026. Built from the team's ideas list ("Answer-to-brief"), a request for a conversation history, and an idea to keep an AI build prompt in step with the latest requirements.

## What the user sees

| Panel | Where | What it does |
|---|---|---|
| Dates to confirm | Stage 2, after the missing decisions | Each festival or relative date in the request ("Diwali ke 10 din pehle", "before Holi", "month end", "agla Monday") with a suggested date, the question to ask, the source holiday list and notes (regional dates, moon sighting, a festival that has already passed this year). When an accepted reply settles it, the card shows the client's words and drops it from the open list. |
| Request timeline | Stage 2, before "Client's reply" | The first request, then every pasted reply, oldest first: what each one answered, added, changed or removed, and how many changes were accepted, rejected or still waiting. |
| Build prompt | Stage 4, after the project brief | A plain-text prompt for a developer or an AI coding tool. Confirmed points quote the client; open points are listed as "do not assume"; removed and rejected items are listed under "Do not build". It is rebuilt every time a reply is accepted or rejected. |

## How it works

- **Server: `server/src/analysis/dates.js`.** Deterministic, no AI call, no prompt change. It finds festival names (Latin and Devanagari spellings), offsets ("10 din pehle", "a week after") and relative phrases, looks the festival up in `server/src/data/holidays-in.json`, and returns `result.dateHints`. Every hint has `status: "to_confirm"`; nothing becomes a confirmed requirement. If a festival is not in the list, the hint asks which date the client means instead of guessing.
- **Bundle patches (`tools/council-patches.cjs`).**
  - A new reply is compared with the brief as it stands now (accepted answers and additions included, removed points left out). Before, every reply was compared with the first request, so a second reply could not refer to something added by the first.
  - The "Previously" column of a reply reads the brief as it stood before that reply.
- **Companion script: `site/workflow.js`.** It reads the session on screen from the browser's storage (the same data the app saves), applies the same accept and reject rules as the app, and draws the three panels. It makes no network calls and writes nothing.

## Checked

- `server/test/dates.test.js` (8 tests): festival lookup, Hinglish and Devanagari phrasing, before/after/by/around, relative dates, unknown festivals, links to requirements, working days.
- `server/test/workflow.test.js` (2 tests): the build prompt lists confirmed points with quotes, keeps open points as "do not assume", follows accepted replies, lists removed and rejected items, ignores pending changes and drops answered dates.
- Browser run on 7 December 2026 with the local engine (Gemini 3.5 Flash): a Hinglish sweet-shop request, then two client replies. The second reply removed a page that only existed because of the first reply; the comparison found it and showed its earlier text. One comparison hit a Gemini rate limit (429) and worked on retry.

## Limits

- Holiday data covers 2026 and 2027 only, from the central government lists for Delhi. Update `holidays-in.json` each year.
- Working-day counts skip weekends and the listed gazetted holidays only.
- The timeline and build prompt are views of what is saved in this browser; they are not shared between devices.
