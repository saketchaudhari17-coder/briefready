// Encrypted browser storage for BriefReady history (loaded first, before any other script).
//
// What it does
//  - Every localStorage value under "briefready:v1:" (sessions, pasted requests, results, edits, drafts),
//    the landing page draft ("briefready:landing-draft") and
//    "briefready:local-answer-links:" is stored encrypted: AES-256-GCM, a fresh random 96-bit IV per write,
//    the storage key name as additional data, the JSON deflate-compressed first.
//  - Default "device key" mode: a random, NON-EXTRACTABLE AES key kept in IndexedDB. Optional "passphrase"
//    mode: the key is derived from a passphrase (PBKDF2-SHA-256, 600,000 iterations, random salt) and is
//    never stored; history cannot be read at rest without the passphrase. There is no recovery: a forgotten
//    passphrase means the history is gone (you can wipe and start fresh).
//  - Private mode: nothing under those keys is written at all; history lives in memory and is gone when the tab closes.
//  - The landing-to-workspace handoff ("briefready:pending") and imported email replies ("br-email-replies")
//    are kept in memory only and never touch sessionStorage.
//  - Existing plaintext history is migrated in place: encrypted, decrypted again to verify, then overwritten.
//
// What it does NOT protect against (see docs/threat-model.md): a script running inside the page (XSS), a
// malicious browser extension, or someone using the browser while it is unlocked. Device-key mode protects
// raw storage files, copied browser profiles, casual inspection in DevTools and accidental exposure.
//
// How the app keeps working unchanged: the app reads storage synchronously, so decrypted values live in an
// in-memory cache that getItem/setItem/removeItem serve for managed keys; writes are encrypted in the
// background. The app bundle itself starts only after the cache is ready (see /boot.js).
(function () {
  'use strict';
  const w = window;
  const MANAGED = /^briefready:(?:v1:|local-answer-links:|landing-draft$)/;
  const MEMORY_ONLY_SESSION = new Set(['briefready:pending', 'br-email-replies']);
  const PREFIX = 'brenc1:';
  const META_KEY = 'br-store'; // { mode: 'device'|'passphrase', salt?, check? } (no secrets)
  const PRIVATE_KEY = 'br-private'; // '1' = private mode
  const DB = 'briefready-keys';
  const ITER = 600000;
  const AAD = (k) => new TextEncoder().encode('briefready-store-v1|' + k);

  const proto = Storage.prototype;
  const raw = { get: proto.getItem, set: proto.setItem, remove: proto.removeItem, clear: proto.clear };
  const ls = (() => { try { return w.localStorage; } catch { return null; } })();
  const ss = (() => { try { return w.sessionStorage; } catch { return null; } })();

  const cache = new Map(); // managed key -> plaintext string
  const sessionMem = new Map(); // memory-only sessionStorage keys
  let key = null; // CryptoKey
  let state = 'loading'; // loading | ready | locked | memory (cannot persist) | private
  let readyResolve;
  const ready = new Promise((r) => { readyResolve = r; });
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => { try { f(state); } catch { /* ignore */ } });

  const meta = () => { try { return JSON.parse(raw.get.call(ls, META_KEY) || 'null') || { mode: 'device' }; } catch { return { mode: 'device' }; } };
  const isPrivate = () => { try { return raw.get.call(ls, PRIVATE_KEY) === '1'; } catch { return false; } };

  // ---- bytes helpers ----
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
  const canZip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

  async function encrypt(k, name, text) {
    let data = new TextEncoder().encode(text);
    let flag = 0;
    if (canZip) { try { data = await pipe(data, new CompressionStream('deflate-raw')); flag = 1; } catch { flag = 0; data = new TextEncoder().encode(text); } }
    const iv = w.crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await w.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD(name) }, k, data));
    const out = new Uint8Array(13 + ct.length);
    out.set(iv, 0); out[12] = flag; out.set(ct, 13);
    return PREFIX + b64(out);
  }
  async function decrypt(k, name, stored) {
    const all = unb64(stored.slice(PREFIX.length));
    const pt = new Uint8Array(await w.crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: AAD(name) }, k, all.subarray(13)));
    const bytes = all[12] === 1 ? await pipe(pt, new DecompressionStream('deflate-raw')) : pt;
    return new TextDecoder().decode(bytes);
  }

  // ---- IndexedDB key storage ----
  function idb(fn) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('IndexedDB timeout')), 4000);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('keys');
      req.onerror = () => { clearTimeout(t); reject(req.error); };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('keys', 'readwrite');
        const store = tx.objectStore('keys');
        let result;
        Promise.resolve(fn(store)).then((r) => { result = r; });
        tx.oncomplete = () => { clearTimeout(t); db.close(); resolve(result); };
        tx.onerror = () => { clearTimeout(t); db.close(); reject(tx.error); };
      };
    });
  }
  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function deviceKey(create) {
    let k = await idb((s) => reqP(s.get('device')));
    if (!k && create) {
      k = await w.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await idb((s) => reqP(s.put(k, 'device')));
    }
    return k || null;
  }
  async function deleteDeviceKey() { try { await idb((s) => reqP(s.delete('device'))); } catch { /* none */ } }
  async function passphraseKey(pass, salt) {
    const base = await w.crypto.subtle.importKey('raw', new TextEncoder().encode(String(pass).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return w.crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  const managedKeys = () => {
    const out = [];
    if (!ls) return out;
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && MANAGED.test(k)) out.push(k); }
    return out;
  };

  /** Decrypt everything into the cache; migrate plaintext values (verify before overwriting). */
  async function loadAll() {
    for (const name of managedKeys()) {
      const v = raw.get.call(ls, name);
      if (v == null) continue;
      if (v.startsWith(PREFIX)) {
        try { cache.set(name, await decrypt(key, name, v)); } catch { /* unreadable with this key: left as is */ }
      } else {
        cache.set(name, v);
        try {
          const enc = await encrypt(key, name, v);
          if ((await decrypt(key, name, enc)) === v) raw.set.call(ls, name, enc);
        } catch { /* keep plaintext until the next load rather than lose it */ }
      }
    }
  }

  // ---- background writes ----
  const pending = new Map();
  let flushing = null;
  function scheduleWrite(name) {
    pending.set(name, true);
    if (!flushing) flushing = Promise.resolve().then(flush);
  }
  async function flush() {
    while (pending.size) {
      const [name] = pending.keys();
      pending.delete(name);
      if (state !== 'ready' || !key) continue;
      try {
        if (!cache.has(name)) { raw.remove.call(ls, name); continue; }
        raw.set.call(ls, name, await encrypt(key, name, cache.get(name)));
      } catch (e) {
        w.dispatchEvent(new CustomEvent('br:store-error', { detail: { quota: /quota/i.test(String(e?.name || e)) } }));
      }
    }
    flushing = null;
  }

  // ---- Storage shim ----
  proto.getItem = function (k) {
    if (this === ls && MANAGED.test(k)) return cache.has(k) ? cache.get(k) : null;
    if (this === ss && MEMORY_ONLY_SESSION.has(k)) return sessionMem.has(k) ? sessionMem.get(k) : null;
    return raw.get.call(this, k);
  };
  proto.setItem = function (k, v) {
    if (this === ls && MANAGED.test(k)) {
      cache.set(k, String(v));
      if (state === 'ready') scheduleWrite(k);
      return;
    }
    if (this === ss && MEMORY_ONLY_SESSION.has(k)) { sessionMem.set(k, String(v)); return; }
    return raw.set.call(this, k, v);
  };
  proto.removeItem = function (k) {
    if (this === ls && MANAGED.test(k)) {
      cache.delete(k);
      if (state === 'ready' || state === 'private' || state === 'memory') try { raw.remove.call(ls, k); } catch { /* ignore */ }
      return;
    }
    if (this === ss && MEMORY_ONLY_SESSION.has(k)) { sessionMem.delete(k); return; }
    return raw.remove.call(this, k);
  };
  // Another tab wrote an encrypted value: refresh our copy.
  w.addEventListener('storage', (ev) => {
    if (!ev.key || !MANAGED.test(ev.key) || !key) return;
    if (ev.newValue == null) { cache.delete(ev.key); return; }
    if (ev.newValue.startsWith(PREFIX)) decrypt(key, ev.key, ev.newValue).then((v) => cache.set(ev.key, v), () => {});
  });

  // Old copies of the memory-only keys from before this script: read once, then remove.
  try { for (const k of MEMORY_ONLY_SESSION) { const v = raw.get.call(ss, k); if (v != null) { sessionMem.set(k, v); raw.remove.call(ss, k); } } } catch { /* ignore */ }

  // Without Web Crypto or IndexedDB nothing is saved; old plaintext history is still shown (read-only).
  function loadPlain() {
    for (const name of managedKeys()) { const v = raw.get.call(ls, name); if (v != null && !v.startsWith(PREFIX)) cache.set(name, v); }
  }
  let booted = false;

  function finish(s) {
    if (s === 'memory') try { loadPlain(); } catch { /* ignore */ }
    booted = s !== 'locked';
    state = s;
    emit();
    readyResolve(s);
  }

  async function start() {
    if (isPrivate()) return finish('private');
    if (!ls || !w.crypto?.subtle || !w.indexedDB) return finish('memory');
    const m = meta();
    if (m.mode === 'passphrase') return finish('locked'); // the unlock screen calls unlock()
    try {
      key = await deviceKey(true);
      if (!key) return finish('memory');
      await loadAll();
      finish('ready');
    } catch {
      finish('memory');
    }
  }

  /** Passphrase mode: unlock with the passphrase. Resolves true/false. */
  async function unlock(pass) {
    const m = meta();
    if (m.mode !== 'passphrase' || !m.salt || !m.check) return false;
    try {
      const k = await passphraseKey(pass, unb64(m.salt));
      if ((await decrypt(k, META_KEY, m.check)) !== 'briefready-ok') return false;
      key = k;
      state = 'ready';
      if (!booted) {
        cache.clear();
        await loadAll();
        booted = true;
      } else {
        // Re-unlock after auto-lock: keep what the app changed meanwhile and save it now.
        for (const name of cache.keys()) scheduleWrite(name);
      }
      emit();
      readyResolve('ready');
      return true;
    } catch {
      return false;
    }
  }

  /** Re-encrypt every stored value with a new key (used when switching modes). */
  async function rekey(newKey) {
    for (const name of managedKeys()) {
      if (!cache.has(name)) continue; // undecryptable leftovers are removed below
      const enc = await encrypt(newKey, name, cache.get(name));
      if ((await decrypt(newKey, name, enc)) !== cache.get(name)) throw new Error('verify failed');
    }
    for (const name of managedKeys()) {
      if (cache.has(name)) raw.set.call(ls, name, await encrypt(newKey, name, cache.get(name)));
      else raw.remove.call(ls, name);
    }
    key = newKey;
  }

  async function setPassphrase(pass) {
    if (state !== 'ready') throw new Error('Unlock first.');
    if (String(pass).length < 10) throw new Error('Use at least 10 characters.');
    const salt = w.crypto.getRandomValues(new Uint8Array(16));
    const k = await passphraseKey(pass, salt);
    await rekey(k);
    raw.set.call(ls, META_KEY, JSON.stringify({ mode: 'passphrase', salt: b64(salt), check: await encrypt(k, META_KEY, 'briefready-ok') }));
    await deleteDeviceKey();
    emit();
  }

  async function removePassphrase() {
    if (state !== 'ready') throw new Error('Unlock first.');
    await deleteDeviceKey();
    const k = await deviceKey(true);
    await rekey(k);
    raw.set.call(ls, META_KEY, JSON.stringify({ mode: 'device' }));
    emit();
  }

  /** Auto-lock / lock now. Passphrase mode drops the key from memory; device mode only hides the page. */
  function lockNow() {
    if (meta().mode === 'passphrase' && state === 'ready') {
      key = null;
      state = 'locked';
    }
    emit();
    w.dispatchEvent(new CustomEvent('br:lock'));
  }

  function setPrivateMode(on) {
    try { on ? raw.set.call(ls, PRIVATE_KEY, '1') : raw.remove.call(ls, PRIVATE_KEY); } catch { /* ignore */ }
  }

  /** Wipe every trace in this browser: storage, IndexedDB (including the key), caches, service workers. */
  async function wipeEverything() {
    cache.clear();
    sessionMem.clear();
    key = null;
    try { raw.clear.call(ls); } catch { /* ignore */ }
    try { raw.clear.call(ss); } catch { /* ignore */ }
    try {
      const dbs = indexedDB.databases ? await indexedDB.databases() : [{ name: DB }];
      await Promise.all(dbs.map((d) => d.name && new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); })));
    } catch { /* ignore */ }
    try { if (w.caches) for (const k of await caches.keys()) await caches.delete(k); } catch { /* ignore */ }
    try { if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { /* ignore */ }
  }

  /** Decrypted history as JSON (for the user's own export before switching modes). */
  function exportHistory() {
    const out = {};
    for (const [k, v] of cache) { try { out[k] = JSON.parse(v); } catch { out[k] = v; } }
    return JSON.stringify({ exportedAt: new Date().toISOString(), app: 'BriefReady', data: out }, null, 2);
  }

  w.__brStore = {
    ready,
    get state() { return state; },
    get mode() { return meta().mode; },
    get privateMode() { return isPrivate(); },
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    unlock, setPassphrase, removePassphrase, lockNow, setPrivateMode, wipeEverything, exportHistory,
    flush: () => flushing || Promise.resolve(),
    isManaged: (k) => MANAGED.test(k),
  };
  w.__brStoreReady = ready;
  start();
})();
