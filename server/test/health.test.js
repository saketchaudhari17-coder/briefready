import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
}

test('GET /api/health reports status and mode', async () => {
  const server = await listen(createApp());
  try {
    const { port } = server.address();
    const res = await fetch(`http://localhost:${port}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.ok(['live', 'development'].includes(body.mode));
  } finally {
    server.close();
  }
});

test('unknown API routes return JSON 404', async () => {
  const server = await listen(createApp());
  try {
    const { port } = server.address();
    const res = await fetch(`http://localhost:${port}/api/nope`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, 'NOT_FOUND');
  } finally {
    server.close();
  }
});

test('every variable the server reads is documented in server/.env.example (Council F-0007)', async () => {
  const fs = await import('node:fs');
  const cfg = fs.readFileSync(new URL('../src/config.js', import.meta.url), 'utf8');
  const example = fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  const vars = [...new Set([...cfg.matchAll(/^\s{2}([A-Z][A-Z0-9_]+):\s*z\./gm)].map((m) => m[1]))].filter((v) => v !== 'NODE_ENV');
  const missing = vars.filter((v) => !new RegExp(`^#?\\s*${v}\\s*=`, 'm').test(example));
  assert.deepEqual(missing, []);
});
