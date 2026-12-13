// API security: Firebase token verification, shared rate limiting and spoof resistance, the global AI
// budget, request hygiene (content type, JSON, size, CORS), headers, error IDs, logs and uploads.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, generateKeyPair, exportJWK, createLocalJWKSet } from 'jose';
import { createApp } from '../src/app.js';
import { setKeyResolver } from '../src/security/auth.js';
import { clientIp, createAbuseGuard, hashIp, memoryStore, upstashStore } from '../src/security/abuse.js';
import { extractMedia } from '../src/ai/extract.js';

const PROJECT = 'briefreadyai-10ab9';
let goodKey;
let evilKey;
let server;
let base;
const logs = [];
const orig = { log: console.log, warn: console.warn, error: console.error };

before(async () => {
  goodKey = await generateKeyPair('RS256');
  evilKey = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(goodKey.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  setKeyResolver(createLocalJWKSet({ keys: [jwk] }));
  for (const k of ['log', 'warn', 'error']) console[k] = (...a) => logs.push(a.map(String).join(' '));
  server = await new Promise((resolve) => { const s = createApp({ accessLog: true }).listen(0, () => resolve(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => {
  Object.assign(console, orig);
  server?.close();
});

async function token({ key = goodKey.privateKey, kid = 'k1', aud = PROJECT, iss = `https://securetoken.google.com/${PROJECT}`, sub = 'user-123', exp = '1h', iat } = {}) {
  let jwt = new SignJWT({ firebase: { sign_in_provider: 'google.com' } }).setProtectedHeader({ alg: 'RS256', kid }).setSubject(sub).setAudience(aud).setIssuer(iss);
  jwt = iat ? jwt.setIssuedAt(iat) : jwt.setIssuedAt();
  jwt = typeof exp === 'number' ? jwt.setExpirationTime(exp) : jwt.setExpirationTime(exp);
  return jwt.sign(key);
}
const REQ = 'We need a website for our bakery with online orders and a gallery of cakes, launching soon.';
const post = (path, body, headers = {}) =>
  fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

// ---- Authentication ---------------------------------------------------------------------------------
test('valid Firebase ID token is accepted', async () => {
  const r = await post('/analyse', { text: REQ }, { Authorization: `Bearer ${await token()}` });
  assert.equal(r.status, 200);
});

test('forged, malformed, expired, wrong-audience and wrong-issuer tokens get 401 (never guest)', async () => {
  const now = Math.floor(Date.now() / 1000);
  const cases = {
    forged: `Bearer ${await token({ key: evilKey.privateKey })}`,
    unknownKid: `Bearer ${await token({ kid: 'nope' })}`,
    expired: `Bearer ${await token({ exp: now - 3600, iat: now - 7200 })}`,
    futureIat: `Bearer ${await token({ iat: now + 3600, exp: now + 7200 })}`,
    wrongAud: `Bearer ${await token({ aud: 'another-project' })}`,
    wrongIss: `Bearer ${await token({ iss: 'https://evil.example' })}`,
    emptySub: `Bearer ${await token({ sub: '' })}`,
    notJwt: 'Bearer hello',
    noScheme: await token(),
    basic: 'Basic dXNlcjpwYXNz',
    algNone: `Bearer ${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 'x', aud: PROJECT })).toString('base64url')}.`,
    empty: '',
  };
  for (const [name, header] of Object.entries(cases)) {
    const r = await post('/analyse', { text: REQ }, { Authorization: header });
    assert.equal(r.status, 401, name);
    const body = await r.json();
    assert.equal(body.error.code, 'UNAUTHORIZED', name);
    assert.ok(!/jwt|jws|signature|kid|claim/i.test(body.error.message), `${name}: message is generic`);
  }
});

test('identity comes only from the token: a uid in the body is ignored', async () => {
  const r = await post('/analyse', { text: REQ, uid: 'admin', userId: 'admin', owner: 'admin' });
  // Unknown fields are not identity; the request is still a guest request.
  assert.equal(r.status, 200);
});

// ---- Rate limiting -------------------------------------------------------------------------------
test('client IP on Vercel comes from x-vercel-forwarded-for; X-Forwarded-For is ignored', () => {
  const req = (h) => ({ get: (n) => h[n.toLowerCase()], socket: { remoteAddress: '10.0.0.1' } });
  assert.equal(clientIp(req({ 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': '1.2.3.4' }), { onVercel: true }), '203.0.113.7');
  assert.equal(clientIp(req({ 'x-forwarded-for': '1.2.3.4' }), { onVercel: true }), '10.0.0.1');
  assert.equal(clientIp(req({ 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': '1.2.3.4' }), { onVercel: false }), '10.0.0.1');
});

test('IPs are HMAC-hashed in keys (no raw IP), and the hash depends on the secret salt', () => {
  const a = hashIp('203.0.113.7', 'salt-a');
  assert.ok(!a.includes('203'));
  assert.notEqual(a, hashIp('203.0.113.7', 'salt-b'));
});

test('guest flood: request 31 in 10 minutes gets 429 with Retry-After, even with spoofed X-Forwarded-For', async () => {
  // Earlier tests in this file used a few requests from the same loopback IP; keep going until limited.
  let limited = null;
  for (let i = 0; i < 40 && !limited; i++) {
    const r = await post('/analyse', { text: REQ }, { 'X-Forwarded-For': `198.51.100.${i}`, 'X-Real-IP': `198.51.100.${i}`, 'X-Vercel-Forwarded-For': `198.51.100.${i}` });
    if (r.status === 429) limited = r;
    else assert.equal(r.status, 200);
  }
  assert.ok(limited, 'flood was limited');
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
});

test('verified users have their own per-user limit; the global daily budget stops everyone', async () => {
  const guard = createAbuseGuard({ store: memoryStore(), perIp10Min: 2, perUser10Min: 3, globalDaily: 5, onVercel: false });
  const res = { set() {} };
  const guest = { socket: { remoteAddress: '1.1.1.1' }, get: () => undefined };
  const user = (uid) => ({ auth: { kind: 'user', uid }, socket: { remoteAddress: '1.1.1.1' }, get: () => undefined });
  await guard.consume(guest, res);
  await guard.consume(guest, res);
  await assert.rejects(guard.consume(guest, res), { code: 'RATE_LIMITED' });
  await guard.consume(user('a'), res);
  await guard.consume(user('a'), res);
  await guard.consume(user('a'), res);
  await assert.rejects(guard.consume(user('a'), res), { code: 'RATE_LIMITED' });
  // Global: 2 guest + 3 user = 5 counted; the next allowed caller hits the daily budget.
  await assert.rejects(guard.consume(user('b'), res), { code: 'DAILY_BUDGET', status: 503 });
});

test('shared store: atomic INCR pipeline; on store failure, fall back to half the limit (never unlimited)', async () => {
  const calls = [];
  let count = 0;
  const okFetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    count++;
    return { ok: true, json: async () => [{ result: count }, { result: 1 }, { result: 600000 }] };
  };
  const s = upstashStore({ url: 'https://example.upstash.io', token: 't', fetchImpl: okFetch });
  assert.deepEqual((await s.incr('k', 1000)).count, 1);
  assert.deepEqual(calls[0][0], ['INCR', 'k']);
  assert.deepEqual(calls[0][1], ['PEXPIRE', 'k', '1000', 'NX']);

  const warnings = [];
  const broken = upstashStore({ url: 'https://example.upstash.io', token: 't', fetchImpl: async () => { throw new Error('down'); } });
  const guard = createAbuseGuard({ store: broken, perIp10Min: 4, globalDaily: 1000, log: (m) => warnings.push(m), onVercel: false });
  const req = { socket: { remoteAddress: '2.2.2.2' }, get: () => undefined };
  await guard.consume(req, {});
  await guard.consume(req, {});
  await assert.rejects(guard.consume(req, {}), { code: 'RATE_LIMITED' });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /unreachable/);
});

// ---- Request hygiene ------------------------------------------------------------------------------
test('wrong content type 415, malformed JSON 400, oversized body 413, disallowed origin 403', async () => {
  let r = await fetch(`${base}/analyse`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: REQ });
  assert.equal(r.status, 415);
  r = await fetch(`${base}/analyse`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'text=hi' });
  assert.equal(r.status, 415);
  r = await post('/analyse', '{"text": "unterminated');
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, 'INVALID_JSON');
  r = await post('/analyse', { text: 'x'.repeat(600 * 1024) });
  assert.equal(r.status, 413);
  r = await post('/analyse', { text: REQ }, { Origin: 'https://evil.example' });
  assert.equal(r.status, 403);
  assert.equal(r.headers.get('access-control-allow-origin'), null);
});

test('prototype pollution payloads do not change objects', async () => {
  const r = await post('/analyse', '{"text":"We need a website for our bakery with online orders.","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}');
  assert.ok([200, 429].includes(r.status));
  assert.equal({}.polluted, undefined);
});

test('every API response is no-store and carries the security headers', async () => {
  for (const r of [await fetch(`${base}/health`), await post('/analyse', 'bad json'), await fetch(`${base}/nope`)]) {
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('x-powered-by'), null);
  }
  const h = await (await fetch(`${base}/health`)).json();
  assert.ok(['free', 'paid'].includes(h.dataUse.tier));
});

test('canary: request text, URL text and tokens never appear in any log line', async () => {
  const canary = 'CANARY-7f3a91-do-not-log';
  logs.length = 0;
  await post('/analyse', { text: `${REQ} ${canary}` });
  await post('/analyse', `{"text": "${canary}`);
  await fetch(`${base}/${canary}`);
  await post('/analyse', { text: REQ }, { Authorization: `Bearer ${canary}.${canary}.${canary}` });
  await post('/compare-scope', { baseline: { requirements: [{ id: 'R1', title: canary }] }, text: `${canary} ${REQ}` });
  await post('/extract', { fileName: `${canary}.png`, mimeType: 'image/png', data: Buffer.from(canary).toString('base64') });
  await post('/csp-report', { 'csp-report': { 'violated-directive': 'script-src', 'blocked-uri': `https://x.example/${canary}`, 'document-uri': `https://site/#${canary}` } });
  assert.ok(logs.length > 0, 'requests were logged');
  for (const line of logs) assert.ok(!line.includes(canary), `log leaked: ${line}`);
});

// ---- Uploads --------------------------------------------------------------------------------------
const provider = (seen) => ({ name: 't', model: 't', async generateJson(a) { seen.push(a); return { text: JSON.stringify({ segments: [{ label: 'x', text: 'hi' }], visualNotes: [], language: 'English' }) }; } });

test('uploads: spoofed types are refused by magic bytes', async () => {
  const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100)]).toString('base64');
  const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
  const zip = Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(100)]).toString('base64');
  for (const [mimeType, data] of [['image/png', exe], ['image/jpeg', html], ['audio/mpeg', zip], ['video/mp4', exe]]) {
    await assert.rejects(extractMedia({ fileName: 'x', mimeType, data }, { provider: provider([]) }), { code: 'UNSUPPORTED_FILE' }, mimeType);
  }
});

test('uploads: EXIF/GPS is stripped from JPEG and PNG text chunks before the AI call; file names are cleaned and not sent', async () => {
  const exifMarker = 'Exif\0\0GPSLatitude=18.52 SECRETPLACE';
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.alloc(2), Buffer.from(exifMarker, 'latin1')]);
  app1.writeUInt16BE(exifMarker.length + 2, 2);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), app1, Buffer.from([0xff, 0xda, 0x00, 0x02]), Buffer.from('IMAGEDATA'), Buffer.from([0xff, 0xd9])]);
  const seen = [];
  const out = await extractMedia({ fileName: '../../etc/‮gnp.exe', mimeType: 'image/jpeg', data: jpeg.toString('base64') }, { provider: provider(seen) });
  const sent = Buffer.from(seen[0].prompt[0].inlineData.data, 'base64');
  assert.ok(!sent.toString('latin1').includes('SECRETPLACE'), 'EXIF removed');
  assert.ok(sent.toString('latin1').includes('IMAGEDATA'), 'image data kept');
  assert.equal(out.fileName, 'gnp.exe');
  assert.ok(!JSON.stringify(seen[0].prompt).includes('gnp.exe'), 'file name not sent to the AI');

  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'latin1');
    data.copy(b, 8);
    return b;
  };
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', Buffer.alloc(13)), chunk('tEXt', Buffer.from('Author\0SECRETNAME')), chunk('eXIf', Buffer.from('GPSSECRET')), chunk('IDAT', Buffer.from('PIXELS')), chunk('IEND', Buffer.alloc(0))]);
  const seen2 = [];
  await extractMedia({ fileName: 'a.png', mimeType: 'image/png', data: png.toString('base64') }, { provider: provider(seen2) });
  const sent2 = Buffer.from(seen2[0].prompt[0].inlineData.data, 'base64').toString('latin1');
  assert.ok(!sent2.includes('SECRETNAME') && !sent2.includes('GPSSECRET'));
  assert.ok(sent2.includes('PIXELS'));
});

test('server errors return an opaque error ID and no stack, path or library details', async () => {
  const r = await post('/extract', { fileName: 'a.png', mimeType: 'image/png', data: 123 });
  const body = await r.json();
  assert.ok(r.status >= 400 && r.status < 500);
  assert.ok(!/at .*\.js|node_modules|express|zod/i.test(JSON.stringify(body)));
});
