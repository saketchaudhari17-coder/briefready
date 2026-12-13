# Architecture

The security view of the same system, with every data entry point and third party, is in
[security/architecture.md](security/architecture.md).

```mermaid
flowchart LR
  subgraph Browser
    UI["Website (prebuilt React bundle<br/>+ companion scripts in site/)"]
    Store[("Encrypted history<br/>localStorage + IndexedDB key")]
    Readers["File readers<br/>pdf.js, mammoth, JSZip"]
    Mail["Email import<br/>Gmail read-only, .eml"]
  end
  subgraph Vercel
    API["API: Node, Express 5, Zod<br/>server/ at /api"]
  end
  Gemini["Google Gemini"]
  Auth["Firebase Auth<br/>optional sign-in"]
  FS[("Cloud Firestore<br/>answer links")]
  Redis[("Upstash Redis<br/>rate-limit counters")]

  UI --> Store
  UI --> Readers
  UI --> Mail
  UI -- "request text" --> API
  API -- "masked text" --> Gemini
  API --> Redis
  UI --> Auth
  UI -- "answer links (REST, rules-enforced)" --> FS
```

## One analysis, step by step

1. **Browser.** The request is checked for length; attached documents are read in the browser; history is stored encrypted.
2. **API mask** (`server/src/ai/pii.js`). Emails, phone numbers, Aadhaar, PAN, GSTIN, UPI IDs, IFSC, account and card numbers, and secrets become placeholders. The request is wrapped as data, never instructions.
3. **Extraction** (Gemini). Points labelled confirmed, unclear or missing, with verbatim quotes.
4. **Validation** (`server/src/validate/`). Every quote is located in the original text with character offsets. A confirmed point without a located quote is downgraded. This is code, not the model.
5. **Communication** (Gemini). Overview from confirmed points only, and the questions.
6. **Assembly and invariants.** Brief and checklist from confirmed points; a final check refuses to return a brief that breaks the guarantees.
7. **Fallback.** If no model answers, the rules-only quick check runs on the user's own text, labelled as such.

## Main technical decisions

| Decision | Why | Trade-off |
|---|---|---|
| Code, not the model, decides what is Confirmed | A confirmation must be traceable to the client's words | Some true points stay Unclear when the model paraphrases |
| A pretrained model with written instructions, no fine-tuning | Small team, small labelled set | Quality depends on the prompt and the checks around it |
| Mask before every AI call | Client messages contain phone numbers, IDs and payment details | Masking can miss unusual formats; the user can review what is sent |
| No server storage | Nothing to leak from the server | History lives in one browser; no cross-device sync |
| Site bundle changed only by exact-string patches | The bundle's source is not in this repository | Each patch must match exactly once; a test checks every patch is present |
| Static JSON imports for server data | Vercel's bundler drops files read at runtime (a production crash on 13 Dec, fixed the same day) | Data changes need a deploy |
| Quick check instead of an error when the AI is down | The user still gets something true | It finds less, and says so |
