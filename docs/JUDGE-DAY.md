# Judge day pack

## Links

- Live site: https://briefready-gamma.vercel.app
- Repository: https://github.com/saketchaudhari17-coder/briefready
- Round 3 rubric to evidence: the table at the end of this page.

The Round 3 council's fixes were deployed to the live site on 13 December 2026 (commit `b8f4a27`, production
smoke test passed: docs/evidence/council/logs/*production-smoke-after-deploying*).

## A five-minute demo

1. **Paste a vague request.** Use the "Example: Vague website request" button, or paste a short synthetic
   message such as: "Need a modern site for my bakery asap, 3-4 pages, budget around 40k, my nephew will
   send photos." Press Review request (Ctrl + Enter).
2. **Stage 1.** Point at one Confirmed item and its highlighted quote in the original. Point at "modern" and
   "asap" as Unclear, and at the missing deadline and definition of done.
3. **Stage 2.** The questions, ordered by impact; copy as WhatsApp. Paste a client reply that contradicts an
   earlier message ("so the 5 pages") to show the conflict, both quotes, left open (the reply check).
   Then paste a shop order (for example a tailor or caterer order) to show Offline Vendor Mode (Improvement 3):
   the detected trade, blocking questions in English or Hinglish, and the order slip.
4. **Stage 4.** The brief with TO BE CONFIRMED fields; edit one field; Export PDF prints the brief only; Share
   makes a read-only link and says who can read it.
5. **Honesty without the AI.** Mention the quick check: if the AI is down, nothing is marked Confirmed and the
   page says so.

## Questions judges may ask, and where the answer is

| Question | Answer and evidence |
|---|---|
| How do you stop the AI inventing requirements? | Code locates every quote in the original text; no located quote, no Confirmed. `server/src/validate/`, invariants, Engine Arena |
| What happens to client data? | Masked before any AI call; nothing stored on the server; history encrypted in the browser. [security/architecture.md](security/architecture.md) |
| What did you test, and what failed? | [TESTING.md](TESTING.md); 12 council findings in [findings.md](evidence/council/findings.md) |
| Were the three improvements delivered? | [IMPROVEMENTS.md](IMPROVEMENTS.md), mapped word by word to the Round 2 wording |
| What is not done? | [KNOWN-LIMITATIONS.md](KNOWN-LIMITATIONS.md) and [ROADMAP.md](ROADMAP.md) |
| Who did what? | [TEAM.md](TEAM.md) (each person's own two lines) |
| What AI tools did you use? | README "Disclosures": Claude Code for much of the code, prompts, dataset and documents; Gemini in the product |

## Round 3 rubric to evidence

| Criterion (points) | Evidence |
|---|---|
| Completeness of the product (25) | [FEATURES.md](FEATURES.md); journeys and round 2 checks from a fresh clone |
| The three improvements delivered (20) | [IMPROVEMENTS.md](IMPROVEMENTS.md), [vendor/EVALUATION.md](vendor/EVALUATION.md) |
| Reliability under normal use (20) | [TESTING.md](TESTING.md), security check, Engine Arena, offline and outage checks |
| Usability and real-world fit (20) | Accessibility checks (light and dark), 320 px to 4K, trade checks, Hinglish; no real-user test yet |
| Documentation and roadmap (15) | README, [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md), [KNOWN-LIMITATIONS.md](KNOWN-LIMITATIONS.md) |

## Before the session

- Check `/api/health` on the live site (mode should be "live"; if the free quota is used up, the demo shows the
  quick check, which is labelled).
- Keep the example requests synthetic. Do not paste real client messages on the free-tier key.
