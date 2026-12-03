import { test } from 'node:test';
import assert from 'node:assert/strict';

// Config is read once at import, so set the key before loading the app.
process.env.ENGINE_API_KEY = 'test-engine-key-123';
delete process.env.GEMINI_API_KEY; // development mode: no model calls
const { createApp } = await import('../src/app.js');

async function withServer(fn) {
  const server = await new Promise((r) => {
    const s = createApp().listen(0, () => r(s));
  });
  try {
    await fn(`http://localhost:${server.address().port}`);
  } finally {
    server.close();
  }
}

const body = JSON.stringify({ text: 'Build a booking website for my salon with online payments.' });
const json = { 'Content-Type': 'application/json' };

test('with ENGINE_API_KEY set, /health stays open', () =>
  withServer(async (url) => {
    assert.equal((await fetch(`${url}/health`)).status, 200);
  }));

test('with ENGINE_API_KEY set, /analyse rejects missing or wrong keys', () =>
  withServer(async (url) => {
    const none = await fetch(`${url}/analyse`, { method: 'POST', headers: json, body });
    assert.equal(none.status, 401);
    assert.equal((await none.json()).error.code, 'UNAUTHORIZED');
    const wrong = await fetch(`${url}/analyse`, { method: 'POST', headers: { ...json, 'x-api-key': 'nope' }, body });
    assert.equal(wrong.status, 401);
  }));

test('with the right key, /analyse is served', () =>
  withServer(async (url) => {
    const ok = await fetch(`${url}/analyse`, { method: 'POST', headers: { ...json, 'x-api-key': 'test-engine-key-123' }, body });
    assert.equal(ok.status, 200);
  }));

test('built-in page loads, and its same-origin /app calls work without the key', () =>
  withServer(async (url) => {
    const page = await fetch(`${url}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /BriefReady/);
    const host = new URL(url).host;
    const same = await fetch(`${url}/app/analyse`, { method: 'POST', headers: { ...json, Origin: `http://${host}` }, body });
    assert.equal(same.status, 200);
    const foreign = await fetch(`${url}/app/analyse`, { method: 'POST', headers: { ...json, Origin: 'https://evil.example' }, body });
    assert.equal(foreign.status, 403); // CORS rejects other sites
  }));
