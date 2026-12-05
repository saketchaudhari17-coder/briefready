# Plain wording on the website

The site used to talk like a machine ("SYSTEM: STEAM ENGINE ONLINE // LATENCY 279ms", "ENGAGE BRIEF ENGINE",
"Pressurizing chamber & ingesting request text", "[ PART B // UNCLEAR ]", "Dossier", ⚡ and 💡 icons in labels).
It now says what each thing does. The steampunk look (brass frames, gears, the 3D section) is unchanged.

| Before | After |
|---|---|
| Forge vague requests into airtight project briefs. | Turn a vague client request into a clear project brief. |
| [ SYSTEM: STEAM ENGINE ONLINE // LATENCY 279ms ] | Online |
| ENGAGE BRIEF ENGINE | Review request |
| [ FEED CLIENT ARTIFACTS: DRAG & DROP OR BROWSE ] | Add files: drag and drop, or browse |
| Test: Game Dev Scope Creep / ⚡ GAME DEV SCOPE CREEP | Example: Game site, growing scope |
| Load into terminal | Use this example |
| Anti-Hallucination Engine / Sample Briefs / Launch Workspace | Accuracy / Examples / Open workspace |
| Enter the workshop · Sign in to run the engine | Account · Sign in |
| Pressure chamber · Engaging the brief engine | Working · Reviewing the request |
| Pressurizing chamber & ingesting request text (and five more steps) | Reading the request, Finding what the client stated, … |
| Engine live · Dossier 1FE21EF5 · Share with Developer ↗ | Online · Ref 1FE21EF5 · Share |
| [ PART B // UNCLEAR ] · [ 💡 Suggested Features & Common Add-ons ] | Unclear · Suggested features |
| Fault detected | Something went wrong |
| 3D section: [ 01 // INGESTION ], THE DIAL OF TRUTH, [ ENGINE CYCLE ] 000% · FRAME 000/120 | Step 1 · Paste … Step 4 · Send (counter removed) |
| Lens pills: ✨ Auto-Detect, 💻 Web & Dev …, SELECT LENS: | Project type: Auto-detect, Web & app … |
| [ DOMAIN LENS: WEB & APP DEVELOPMENT · AUTO-DETECTED ] | Project type: Web & app development (detected automatically) |

## Where the changes live

- **App bundle** (`site/assets/index-Dt7X07D1.js`): 67 exact string replacements made by
  [`tools/plain-copy.cjs`](../tools/plain-copy.cjs). Each one must match an exact number of times or the script
  writes nothing. Run on the committed pre-change bundle, it reproduces the current file byte for byte. If the
  app is rebuilt from source, make the same wording changes in the source (or run the script on the new bundle
  and fix any strings it reports as missing).
- **3D section**: `site/engine-scroll.js` / `.css`.
- **Project type pills and label**: `site/lens.js` / `.css`.

Written with Claude (Anthropic) as a coding assistant.
