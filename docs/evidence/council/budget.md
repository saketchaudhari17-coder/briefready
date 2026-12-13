# Budget

No spending cap was set for this council.

- Commands run through the logger: 46, total 21 minutes of command time.
- Gemini use by council scripts: two synthetic analyses sent to production by the smoke test, one during the council and one after the deploy (`council/checks/smoke.mjs`), each of which is two Gemini model calls inside the engine (extraction and communication). A first smoke attempt failed in 28 ms on a quoting error before sending anything. All other checks ran without an AI key, on the labelled quick check or on simulated models in the Engine Arena.
- The reasoning of the AI assistant that ran the council (Claude, in Claude Code) is not metered per call from inside the session, so no token or cost figure is given for it here.
