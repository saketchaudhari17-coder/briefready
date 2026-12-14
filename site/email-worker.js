/* Parses one .eml file off the page's main thread. email-import.js stops this worker if it takes
 * longer than its time limit, so a hostile file cannot freeze the page. No network, no DOM. */
importScripts('/email-parse.js');
self.onmessage = (e) => {
  let res;
  try { res = { ok: true, m: self.BREmail.parseEml(e.data.raw) }; } catch { res = { ok: false }; }
  self.postMessage({ id: e.data.id, ...res });
};
