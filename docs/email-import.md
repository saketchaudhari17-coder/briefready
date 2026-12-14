# Email import (Round 3, improvement 2)

Bring a client's request in from an email instead of copying and pasting it. Two ways in, shown as an "Import an email" row above "Add files":

| | Gmail | Email file (.eml) |
|---|---|---|
| How | Google's pop-up asks for read-only Gmail access; search and pick a thread | Choose one or more `.eml` files: Gmail > More (⋮) > Download message; Outlook > drag the message out or File > Save as |
| Who can use it | While the Google app is in testing: only accounts on its test-user list (up to 100) | Everyone. No sign-in. |
| Needs | `window.BRIEFREADY_GMAIL.clientId` in `site/firebase-config.js` | Nothing |

## What happens to the email

1. **Parse** (`site/email-parse.js`). The parser reads MIME parts (base64, quoted-printable), any character set, and encoded headers. It prefers the plain-text part and otherwise converts HTML to text. Attachments are skipped.
2. **Clean.** It removes:
   - quoted history ("On … wrote:", `>` lines, Outlook's "From: … Sent: …" block);
   - signatures (`-- `, device sign-offs like "Sent from my iPhone", and trailing business sign-off blocks like "Best regards, …");
   - the header block of a forwarded message (the forwarded text itself is kept).

   Hard-wrapped lines are re-joined only when the email is clearly wrapped at a fixed width, and list items are never joined.
3. **Thread.** Quoted history becomes earlier messages, so a single downloaded reply still yields the original request. Messages are ordered oldest first, and a quoted copy of a message already in the thread is not repeated.
4. **Two-click import or Review** (`site/email-import.js`). Clicking **Gmail** connects immediately and lists threads; pressing **Import** on a thread imports the full thread in two clicks total, or clicking a thread opens the editable review view where each message can be edited or excluded. The first included message is labelled Request; later ones are labelled Reply 1, Reply 2, and so on.
5. **Use.** "Use as request" fills the request box. Nothing is analysed until the user presses Review request. Replies wait in the session (`sessionStorage`, key `br-email-replies`). In the "Client's reply" step, each reply has a "Put in the reply box" button, and the user then runs the site's own comparison. Every change still needs the user to accept it.

The analysis runs on that text exactly as it would on pasted text. Emails and phone numbers are masked on the server before any AI call, and every Confirmed point must quote the text.

## Privacy

- Permission: `https://www.googleapis.com/auth/gmail.readonly` only, asked for when the user presses the Gmail button, not at sign-in.
- The browser calls the Gmail API directly. The access token is held in the page's memory, is never sent to BriefReady's server or written to web storage, and is revoked (`google.accounts.oauth2.revoke`) right after the chosen thread is read, when the dialog closes, and on `pagehide`.
- Only the thread the user opens is downloaded in full. The search list fetches only the subject, sender, date and Gmail's short snippet.
- `.eml` files are read in the browser. Nothing is uploaded except the final text the user chooses to review.

## Setup for Gmail (Google Cloud console)

Do this in the Google Cloud project behind Firebase (`briefreadyai-10ab9`), signed in as an owner.

1. **Enable the API:** APIs and Services > Library > "Gmail API" > Enable.
2. **Consent screen:** Google Auth Platform > Branding: app name "BriefReady", support email, and the home page `https://briefready-gamma.vercel.app`. Then Data Access > Add or remove scopes, and add `.../auth/gmail.readonly`. It is listed as a restricted scope.
3. **Test users:** Google Auth Platform > Audience. Keep the publishing status "Testing" and add each Google account that should be able to use Gmail import (up to 100).
4. **Client ID:** Google Auth Platform > Clients > Create client > Web application. Under Authorized JavaScript origins add `https://briefready-gamma.vercel.app` and, for local testing, `http://localhost:5181`. No redirect URI is needed (the token client uses a pop-up).
5. **Configure the site:** copy the client ID (`…apps.googleusercontent.com`) into `site/firebase-config.js`:

   ```js
   window.BRIEFREADY_GMAIL = { clientId: 'XXXX.apps.googleusercontent.com' };
   ```

   The client ID is public; it only names the app. There is no client secret in this flow.

**Limits in testing mode:**
- Users see Google's "Google hasn't verified this app" screen and must choose Continue.
- Access lasts at most 7 days before Google asks again.
- Accounts not on the test list get an error, and BriefReady tells them to use the `.eml` file import instead.

Opening Gmail import to everyone needs Google's app verification and, for this restricted scope, a yearly third-party security assessment.

## Tests

- `server/test/email-parse.test.js` covers:
  - Gmail-style and Outlook-style replies;
  - base64 and quoted-printable bodies;
  - Hindi text;
  - HTML-only mail with a blockquote;
  - forwarded messages;
  - Gmail API messages;
  - thread ordering and de-duplication;
  - hard-wrap joining;
  - trailing business sign-off and contact signature blocks (without cutting mid-body text);
  - end-to-end paste parity: Gmail API and `.eml` imports produce the exact same PII masking and quote-check results as pasting the text;
  - two-click Gmail flow, read-only scope (`gmail.readonly`), zero storage writes, and token revocation on import, dialog close, and `pagehide`.
- A browser run (Playwright with Chrome; the Gmail API and Google's token client mocked) checked these steps:
  1. An `.eml` file with a quoted original fills the request box with exactly the original text.
  2. After a live review, the reply appears in the Client's reply step and fills the reply box.
  3. The Gmail search, the thread list and the review all work.
  4. The token is sent only to `gmail.googleapis.com` and is revoked on close.
  5. Esc closes the dialog and focus returns to the button.
  6. There is no sideways scrolling at 390 px.
  7. Without a client ID, the Gmail button explains this and offers the file import.

  It has not been run against a real Gmail account yet, because that needs the setup above.
