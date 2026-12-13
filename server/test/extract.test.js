import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractMedia, MAX_MEDIA_BYTES } from '../src/ai/extract.js';
import { createApp } from '../src/app.js';

// Minimal real headers: the server checks a file's first bytes, not its name or declared type.
const tinyPng = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000049454e44ae426082', 'hex').toString('base64');
const tinyM4a = Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftypM4A \0\0\0\0M4A isom', 'latin1')]).toString('base64');
const tinyMp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(13)]).toString('base64');

function provider(payload, seen = []) {
  return {
    name: 'test',
    model: 'test-model',
    async generateJson(args) {
      seen.push(args);
      return { text: JSON.stringify(payload), usage: {} };
    },
  };
}

test('media goes to the model as inline data and comes back as verbatim, labelled segments', async () => {
  const seen = [];
  const out = await extractMedia(
    { fileName: 'voice-note.m4a', mimeType: 'audio/x-m4a', data: tinyM4a },
    { provider: provider({ segments: [{ label: '00:00', text: 'We need five pages.' }, { label: '00:42', text: '  ' }], visualNotes: ['should be ignored for audio'], language: 'English' }, seen) },
  );
  assert.equal(seen[0].prompt[0].inlineData.mimeType, 'audio/x-m4a');
  assert.equal(out.kind, 'audio');
  assert.deepEqual(out.segments, [{ label: '00:00', text: 'We need five pages.' }]);
  assert.deepEqual(out.visualNotes, []);
});

test('image visual notes are kept separate from the extracted text', async () => {
  const out = await extractMedia(
    { fileName: 'wireframe.png', mimeType: 'image/png', data: tinyPng },
    { provider: provider({ segments: [{ label: 'Header', text: 'Book a table' }], visualNotes: ['Dark green palette'], language: 'English' }) },
  );
  assert.equal(out.segments[0].text, 'Book a table');
  assert.deepEqual(out.visualNotes, ['Dark green palette']);
});

test('unsupported types and oversized files are refused before any AI call', async () => {
  const p = provider({ segments: [], visualNotes: [], language: 'English' });
  await assert.rejects(extractMedia({ fileName: 'a.exe', mimeType: 'application/x-msdownload', data: tinyPng }, { provider: p }), { code: 'UNSUPPORTED_FILE' });
  const big = Buffer.alloc(MAX_MEDIA_BYTES + 10).toString('base64');
  await assert.rejects(extractMedia({ fileName: 'big.mp4', mimeType: 'video/mp4', data: big }, { provider: p }), { code: 'FILE_TOO_LARGE' });
});

test('POST /extract refuses to fake a transcript without an AI key', async () => {
  const server = await new Promise((resolve) => { const s = createApp().listen(0, () => resolve(s)); });
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'n.mp3', mimeType: 'audio/mpeg', data: tinyMp3 }),
    });
    if (process.env.GEMINI_API_KEY) return;
    assert.equal(r.status, 503);
    assert.equal((await r.json()).error.code, 'AI_NOT_CONFIGURED');
  } finally {
    server.close();
  }
});

test('POST /extract accepts bodies above the normal 512 kB limit, other routes do not', async () => {
  const server = await new Promise((resolve) => { const s = createApp().listen(0, () => resolve(s)); });
  try {
    const port = server.address().port;
    const data = Buffer.alloc(1024 * 1024).toString('base64'); // ~1.4 MB as base64
    const ext = await fetch(`http://127.0.0.1:${port}/api/extract`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileName: 'x.png', mimeType: 'image/png', data }) });
    assert.notEqual(ext.status, 413);
    const ana = await fetch(`http://127.0.0.1:${port}/api/analyse`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: data }) });
    assert.equal(ana.status, 413);
  } finally {
    server.close();
  }
});
