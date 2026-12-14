// .eml import as the main way to bring an email in (Gmail works only for approved test accounts).
// Runs against a local copy of the site with the enforced CSP and the real API in quick-check mode
// (no AI key), so no AI calls are made. Every click a person would make is counted.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const NO_SERVICES = 'window.BRIEFREADY_FIREBASE = null; window.BRIEFREADY_FIRESTORE = null; window.BRIEFREADY_GMAIL = { clientId: "" };';
let srv, browser;
before(async () => {
  srv = await startServer({ enforceCsp: true, overrides: { '/firebase-config.js': NO_SERVICES } });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

async function newPage(viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(srv.url + '/');
  await page.getByRole('group', { name: 'Import an email' }).waitFor();
  return { ctx, page, errors };
}

test('Gmail "not switched on" leads to the .eml path; the sample fills the request and the review runs', async () => {
  const { ctx, page, errors } = await newPage();
  let clicks = 0;
  const click = async (loc) => { clicks++; await loc.click(); };
  await click(page.getByRole('button', { name: 'Gmail' }));
  const dlg = page.getByRole('dialog', { name: 'Import an email' });
  await dlg.getByText(/Gmail import is not switched on here/).waitFor();
  for (const s of ['Download message', 'More actions > Save as', 'Raw Message Source', 'paste it into the request box']) assert.ok(await dlg.getByText(s, { exact: false }).count(), s);
  await click(dlg.getByRole('button', { name: 'Try a sample email' }));
  const card = dlg.getByRole('region', { name: 'What was found in the email' });
  await card.waitFor();
  const text = await card.innerText();
  for (const s of ['Meera Joshi', "Re: Website for Meera's Kitchen", 'Messages found', '3', 'quoted history, signature']) assert.ok(text.includes(s), `preview shows ${s}`);
  assert.ok(!text.includes('meera@example.com'), 'from shows the name only');
  // The text can be edited before the review.
  const first = dlg.getByRole('textbox', { name: 'Text of message 1' });
  await first.fill((await first.inputValue()) + '\nEdited before review.');
  await click(dlg.getByRole('button', { name: /^Use this text/ }));
  const req = page.locator('#request');
  assert.match(await req.inputValue(), /home kitchen in Pune[\s\S]*Edited before review\.$/);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'request', 'focus moves to the request box');
  await click(page.getByRole('button', { name: /Review request/ }));
  const guest = page.getByRole('button', { name: 'Continue without signing in' });
  if (await guest.isVisible({ timeout: 2000 }).catch(() => false)) await click(guest);
  await page.getByText(/Readiness/).first().waitFor({ timeout: 45000 });
  assert.ok(clicks <= 5, `clicks from Gmail to a reviewed request: ${clicks}`);
  assert.deepEqual(errors, []);
  console.log(`# clicks from "Gmail" to a finished review: ${clicks}`);
  await ctx.close();
});

test('plain-words errors from the file picker, each with a next step and a way to try again', async () => {
  const { ctx, page } = await newPage();
  const cases = [
    [{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }, 'That is not an email file.'],
    [{ name: 'empty.eml', mimeType: 'message/rfc822', buffer: Buffer.alloc(0) }, 'That file is empty.'],
    [{ name: 'big.eml', mimeType: 'message/rfc822', buffer: Buffer.alloc(3 * 1024 * 1024 + 1, 97) }, 'That email is larger than 3 MB.'],
    [{ name: 'broken.eml', mimeType: 'message/rfc822', buffer: Buffer.from('no headers at all\n\njust words') }, 'That email file looks damaged.'],
    [{ name: 'photo.eml', mimeType: 'message/rfc822', buffer: Buffer.from('From: a@example.com\r\nSubject: Photo\r\nContent-Type: multipart/mixed; boundary=X\r\n\r\n--X\r\nContent-Type: image/jpeg\r\nContent-Transfer-Encoding: base64\r\n\r\n/9j/4AAQ\r\n--X--\r\n') }, 'That email has no text BriefReady can read.'],
  ];
  for (const [file, lead] of cases) {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /Email file/ }).click();
    await (await chooser).setFiles(file);
    const dlg = page.getByRole('dialog', { name: 'Import an email' });
    await dlg.getByRole('alert').filter({ hasText: lead }).waitFor();
    assert.ok(await dlg.getByRole('button', { name: 'Choose another file' }).isVisible(), `${file.name}: try again`);
    assert.ok(await dlg.getByRole('button', { name: 'Try a sample email' }).isVisible(), `${file.name}: sample`);
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'hidden' });
  }
  await ctx.close();
});

test('dropping files: an .eml on the request box opens the import; another file gets a pointer to "Add files"', async () => {
  const { ctx, page } = await newPage();
  const sample = await page.evaluate(async () => (await fetch('/samples/sample-thread.eml')).text());
  const drop = (name, type, content) => page.evaluate(([n, t, c]) => {
    const dt = new DataTransfer(); dt.items.add(new File([c], n, { type: t }));
    const req = document.getElementById('request');
    req.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    const ev = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
    req.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, [name, type, content]);
  assert.equal(await drop('thread.eml', 'message/rfc822', sample), true);
  const dlg = page.getByRole('dialog', { name: 'Import an email' });
  await dlg.getByRole('region', { name: 'What was found in the email' }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await drop('brief.pdf', 'application/pdf', '%PDF-1.4'), true, 'the browser does not open the dropped file');
  await page.getByText('Only email files (.eml) can be dropped on the request box.').waitFor();
  assert.equal(await dlg.isVisible(), false);
  await ctx.close();
});

test('keyboard: the dialog opens with focus inside, Escape closes it and focus returns to the opener; 320 px has no sideways scroll', async () => {
  const { ctx, page } = await newPage({ width: 320, height: 700 });
  const gmail = page.getByRole('button', { name: 'Gmail' });
  await gmail.focus();
  await page.keyboard.press('Enter');
  const dlg = page.getByRole('dialog', { name: 'Import an email' });
  await dlg.waitFor();
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest('dialog')), true, 'focus is inside the dialog');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no sideways scroll at 320 px');
  await page.keyboard.press('Escape');
  await dlg.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Gmail', 'focus returns to the Gmail button');
  await ctx.close();
});
