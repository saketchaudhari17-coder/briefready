// Example browser code for YOUR WEBSITE. It calls your own server (see website-server.js),
// never the engine directly, so no key ever appears in the browser.

export async function analyseRequest(text) {
  const res = await fetch('/api/briefready/analyse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message ?? 'Analysis failed');
  return data;
}

export async function compareScope(baseline, newMessage) {
  const res = await fetch('/api/briefready/compare-scope', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseline, text: newMessage }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message ?? 'Comparison failed');
  return data;
}

// Example: render the result.
//   const result = await analyseRequest(textarea.value);
//   if (result.mode === 'sample') showBanner(result.notice);
//   const byStatus = (s) => result.analysis.requirements.filter((r) => r.status === s);
//   byStatus('confirmed').forEach((r) => list.append(`${r.title}: "${r.evidence[0].quote}"`));
//   byStatus('unclear');   // needs the client's answer, see r.clarificationNeeded
//   byStatus('missing');   // decision not in the request
//   result.questions;      // ready to copy and send to the client
//   result.readiness.score;
//
// Highlight quotes in the original text with the character offsets:
//   for (const r of result.analysis.requirements)
//     for (const e of r.evidence) for (const { start, end } of e.spans)
//       mark(result.originalText.slice(start, end));
