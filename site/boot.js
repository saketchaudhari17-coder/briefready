// Starts the BriefReady app once saved history has been decrypted (secure-store.js). In passphrase mode
// the unlock screen comes first. The app bundle itself is unchanged; it is only loaded later.
const store = window.__brStore;
try {
  const s = store ? await store.ready : 'ready';
  if (s === 'locked') await window.__brPrivacyUI.unlockFirst();
} catch {
  /* start the app anyway; the store falls back to memory-only */
}
await import('/assets/index-Dt7X07D1.js');
