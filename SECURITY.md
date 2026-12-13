# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub:
**Security → Report a vulnerability** on this repository
(https://github.com/saketchaudhari17-coder/briefready/security/advisories/new).

Include what you found, how to reproduce it, and what an attacker could do with it. Please do not open a
public issue, and do not test against other people's data or answer links. We aim to reply within 7 days.

## Scope

- The website and API at https://briefready-gamma.vercel.app (`/`, `/brief/`, `/answer/`, `/api/*`)
- The source code in this repository, including `firestore.rules`

Out of scope: denial-of-service and volume testing, social engineering, and findings in Google, Firebase or
Vercel services themselves (report those to the vendor).

## What to expect

BriefReady is a small, browser-first tool with no database of user content. What it does and does not
protect is written down in [docs/threat-model.md](docs/threat-model.md) and
[docs/security/audit-report.md](docs/security/audit-report.md). Run the full set of security checks with
`node scripts/security-check.mjs`.
