// Tests for site/email-parse.js: turning a .eml file or a Gmail API message into the text a person
// would have pasted (quoted history, signatures and forwarding headers removed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const E = require(path.join(root, 'site', 'email-parse.js'));

const utf8 = (s) => Buffer.from(s, 'utf8').toString('binary'); // what FileReader.readAsBinaryString gives
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const b64url = (s) => b64(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

test('plain .eml: headers decoded, Gmail quoted history split off as an earlier message', () => {
  const eml = utf8([
    'From: =?UTF-8?B?' + b64('Priya Sharma') + '?= <priya@example.in>',
    'To: studio@example.in',
    'Subject: =?UTF-8?Q?Re:_Website_for_the_bakery?=',
    'Date: Tue, 8 Dec 2026 11:20:00 +0530',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    'Thanks! 5 pages is fine. Please add a blog too.',
    '',
    'On Mon, 7 Dec 2026 at 10:15 AM, Priya Sharma <priya@example.in>',
    'wrote:',
    '> Hi, we need a website for our bakery with an order form.',
    '> Budget is 60,000 rupees.',
    '',
    '-- ',
    'Priya Sharma | Crumb & Co',
  ].join('\r\n'));
  const m = E.parseEml(eml);
  assert.equal(m.from, 'Priya Sharma <priya@example.in>');
  assert.equal(m.subject, 'Re: Website for the bakery');
  assert.equal(m.text, 'Thanks! 5 pages is fine. Please add a blog too.');
  assert.equal(m.earlier.length, 1);
  assert.equal(m.earlier[0].text, 'Hi, we need a website for our bakery with an order form.\nBudget is 60,000 rupees.');
  assert.match(m.earlier[0].from, /^Priya Sharma/);
  assert.ok(m.earlier[0].dateMs < m.dateMs, 'the quoted date is parsed and earlier');

  const t = E.thread([m]);
  assert.equal(t.length, 2);
  assert.match(t[0].text, /^Hi, we need a website/, 'the quoted original comes first: it is the request');
  assert.match(t[1].text, /^Thanks!/, 'the reply comes second');
});

test('multipart with base64 text and quoted-printable HTML, Hindi preserved, attachment ignored', () => {
  const body = 'नमस्ते, हमें दिवाली से पहले वेबसाइट चाहिए। jaldi please!';
  const eml = utf8([
    'From: client@example.in',
    'Subject: Order',
    'Date: Wed, 9 Dec 2026 09:00:00 +0530',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="mix"',
    '',
    '--mix',
    'Content-Type: multipart/alternative; boundary="alt"',
    '',
    '--alt',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    b64(body),
    '--alt',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '<p>ignored because plain text exists</p>',
    '--alt--',
    '--mix',
    'Content-Type: application/pdf; name="quote.pdf"',
    'Content-Disposition: attachment; filename="quote.pdf"',
    'Content-Transfer-Encoding: base64',
    '',
    b64('%PDF-1.4 fake'),
    '--mix--',
  ].join('\r\n'));
  const m = E.parseEml(eml);
  assert.equal(m.text, body);
  assert.equal(m.earlier.length, 0);
});

test('HTML-only mail: blockquote becomes quoted history, entities decoded', () => {
  const html = '<div>Need 200 plates, <b>half plate</b> paneer &amp; dal.<br>Sunday evening.</div>'
    + '<div class="gmail_quote">On Sat, 5 Dec 2026 at 18:00, Rahul &lt;r@x.in&gt; wrote:<br>'
    + '<blockquote class="gmail_quote"><div>Can you cater a party?</div></blockquote></div>';
  const eml = utf8(['From: a@b.in', 'Date: Sun, 6 Dec 2026 10:00:00 +0530', 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: quoted-printable', '', html.replace(/=/g, '=3D')].join('\r\n'));
  const m = E.parseEml(eml);
  assert.equal(m.text, 'Need 200 plates, half plate paneer & dal.\nSunday evening.');
  assert.equal(m.earlier.length, 1);
  assert.equal(m.earlier[0].text, 'Can you cater a party?');
});

test('Outlook reply separator and device sign-off are removed', () => {
  const c = E.clean([
    'Yes, go ahead with 3 pages.',
    'Sent from my iPhone',
    '',
    'From: Studio <studio@example.in>',
    'Sent: Monday, December 7, 2026 10:00 AM',
    'To: Client',
    'Subject: Quote',
    '',
    'Here is our quote for the website.',
  ].join('\n'));
  assert.equal(c.text, 'Yes, go ahead with 3 pages.');
  assert.equal(c.quoted.text.trim(), 'Here is our quote for the website.');
});

test('forwarded message: the forwarded content is kept, its header block dropped', () => {
  const c = E.clean([
    'FYI, this came in today.',
    '',
    '---------- Forwarded message ---------',
    'From: Client <c@x.in>',
    'Date: Mon, 7 Dec 2026',
    'Subject: New site',
    'To: me@x.in',
    '',
    'Build a modern website quickly with a login.',
  ].join('\n'));
  assert.equal(c.text, 'FYI, this came in today.\n\nBuild a modern website quickly with a login.');
  assert.equal(c.quoted, null);
});

test('a request that merely mentions "from:" or a dash line is not cut', () => {
  const text = 'Delivery from: Pune to Mumbai.\nItems -- 20 chairs.\nOn time please, my friend wrote: thanks';
  assert.equal(E.clean(text).text, text);
});

test('Gmail API message (format=full): base64url body, headers, internalDate fallback', () => {
  const msg = {
    id: 'm1', internalDate: String(Date.UTC(2026, 11, 7, 5, 0)),
    payload: {
      mimeType: 'multipart/alternative',
      headers: [{ name: 'From', value: 'Asha <asha@x.in>' }, { name: 'Subject', value: 'Kurta order' }],
      parts: [
        { mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset="UTF-8"' }], body: { data: b64url('2 kurte, 3 gaz kapda main dunga. Diwali se pehle.\n\nSent from my Android') } },
        { mimeType: 'text/html', body: { data: b64url('<p>html</p>') } },
      ],
    },
  };
  const m = E.fromGmail(msg);
  assert.equal(m.id, 'm1');
  assert.equal(m.from, 'Asha <asha@x.in>');
  assert.equal(m.text, '2 kurte, 3 gaz kapda main dunga. Diwali se pehle.');
  assert.equal(m.dateMs, Date.UTC(2026, 11, 7, 5, 0));
});

test('thread: real messages sorted by date; a quoted copy of a real message is not duplicated', () => {
  const first = { from: 'C', dateMs: 1, text: 'Need a logo and 3 posters.', earlier: [] };
  const reply = { from: 'C', dateMs: 3, text: 'Make it 4 posters.', earlier: [{ text: 'Need a logo and 3 posters.', fromQuote: true }] };
  const mine = { from: 'Me', dateMs: 2, text: 'What colours?', earlier: [] };
  const t = E.thread([reply, first, mine]);
  assert.deepEqual(t.map((m) => m.text), ['Need a logo and 3 posters.', 'What colours?', 'Make it 4 posters.']);
});

test('hard-wrapped plain text is re-joined; lists and short lines are left alone', () => {
  const wrapped = [
    'Hi, we run a small bakery in Pune. We need a website with a menu page,',
    'a gallery of our cakes and an online order form. Make it look modern.',
    'Budget is 60,000 rupees and we want it live before Diwali.',
    '',
    'We need:',
    '- a menu page',
    '- an order form',
  ].join('\n');
  assert.equal(E.clean(wrapped).text, [
    'Hi, we run a small bakery in Pune. We need a website with a menu page, a gallery of our cakes and an online order form. Make it look modern. Budget is 60,000 rupees and we want it live before Diwali.',
    '',
    'We need:',
    '- a menu page',
    '- an order form',
  ].join('\n'));
  const chat = 'Hi\nNeed 2 kurtas\nBy Friday';
  assert.equal(E.clean(chat).text, chat);
});
