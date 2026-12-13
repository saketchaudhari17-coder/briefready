// Production smoke test (read-only, one synthetic analysis). Usage: node council/checks/smoke.mjs [url]
const u = (process.argv[2] || 'https://briefready-gamma.vercel.app').replace(/\/$/, '');
let bad = 0;
const ok = (c, msg) => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}`); if (!c) bad++; };
const h = await fetch(`${u}/api/health`);
const hj = await h.json().catch(() => ({}));
ok(h.status === 200 && hj.status === 'ok', `health ${h.status} mode ${hj.mode} model ${hj.model}`);
const home = await fetch(`${u}/`);
const want = ['content-security-policy-report-only', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'strict-transport-security', 'permissions-policy'];
const missing = want.filter((k) => !home.headers.get(k));
ok(home.status === 200 && !missing.length, `home ${home.status}; headers missing: ${missing.join(', ') || 'none'}`);
for (const f of ['/reply-review.js', '/trades.js', '/trades-browser.js', '/workflow.js', '/brief/', '/answer/']) {
  const r = await fetch(u + f);
  ok(r.status === 200, `${f} ${r.status}`);
}
const t0 = Date.now();
const a = await fetch(`${u}/api/analyse`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'Synthetic smoke test: need a 3 page website for a bakery with a contact form, budget 40,000, by 20 January.' }) });
const aj = await a.json().catch(() => ({}));
const conf = aj.analysis?.requirements?.filter((r) => r.status === 'confirmed') ?? [];
const unsupported = conf.filter((r) => !r.evidence?.length || r.evidence.some((e) => !e.spans?.length));
ok(a.status === 200, `analyse ${a.status} in ${Date.now() - t0} ms, mode ${aj.mode ?? aj.meta?.mode}, ${conf.length} confirmed`);
ok(unsupported.length === 0, `confirmed points without a located quote: ${unsupported.length}`);
process.exitCode = bad ? 1 : 0;
