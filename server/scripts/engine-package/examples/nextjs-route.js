// OPTION C (Next.js App Router): save as app/api/briefready/[action]/route.js
// Your pages call /api/briefready/analyse or /api/briefready/compare-scope (see browser.js).
// Set in .env.local (server-only, no NEXT_PUBLIC_ prefix):
//   BRIEFREADY_ENGINE_URL=https://YOUR-ENGINE-ADDRESS
//   BRIEFREADY_ENGINE_KEY=<same value as ENGINE_API_KEY in the engine>
export const maxDuration = 120; // analyses take ~15-45 s

const ALLOWED = new Set(['analyse', 'compare-scope']);

export async function POST(request, { params }) {
  const { action } = await params;
  if (!ALLOWED.has(action)) return Response.json({ error: { code: 'NOT_FOUND', message: 'Unknown action.' } }, { status: 404 });
  try {
    const r = await fetch(`${process.env.BRIEFREADY_ENGINE_URL}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.BRIEFREADY_ENGINE_KEY ?? '' },
      body: await request.text(),
      signal: AbortSignal.timeout(120_000),
    });
    return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  } catch {
    return Response.json({ error: { code: 'ENGINE_UNREACHABLE', message: 'The analysis service did not respond.', retryable: true } }, { status: 504 });
  }
}
