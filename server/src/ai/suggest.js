import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { generateStructured } from './structured.js';
import { normalizeBaseline } from './scope.js';
import { findPiiIn, maskText, maskDeep, unmaskDeep } from './pii.js';

/**
 * Optional feature suggestions ("features the client may have missed").
 *
 * These are AI recommendations, NOT requirements. They are returned separately,
 * labelled as optional, and never merged into the analysis. Anything already in the
 * baseline is filtered out, and nothing here is ever marked confirmed: only the
 * user can move a suggestion into scope, in the website.
 */

export const SuggestionSchema = z.object({
  projectType: z.string().describe('Short plain-English project type, e.g. "E-commerce website", "Game website", "Portfolio".'),
  suggestions: z
    .array(
      z.object({
        title: z.string().describe('Short feature name in plain English, e.g. "Order confirmation emails".'),
        reason: z.string().describe('One or two plain sentences: why projects of this type usually include it. No jargon.'),
        effort: z.enum(['small', 'medium', 'large']).describe('Rough build effort.'),
        timelineBudgetImpact: z.enum(['likely', 'possible', 'unlikely']).describe('Would adding it probably change the timeline or budget?'),
        coveredByIds: z.array(z.string()).describe('IDs of baseline items that already cover this idea. Empty if none.'),
      }),
    )
    .describe('3 to 5 suggestions, most useful first.'),
});

export const SUGGEST_SYSTEM = `You help freelancers and small teams spot features a client may have forgotten to ask for.
You are given the requirements already identified in a client's project request.
Suggest common, industry-standard features that projects of this type usually need but that are NOT already listed.

Rules:
- These are optional recommendations. Never present them as something the client asked for.
- Do not repeat or rephrase any listed requirement. If an idea is already covered, list the covering IDs in coveredByIds.
- Prefer practical, widely expected features (for example: mobile-friendly layout, order confirmation emails, contact form, analytics, privacy policy page).
- Write for a non-technical client: plain English, no jargon, no brand names unless the project type needs them.
- Give 3 to 5 suggestions. Return only JSON matching the schema.`;

export function buildSuggestPrompt({ baseline, projectTitle, summary }) {
  const lines = baseline.map((r) => `- [${r.id}] (${r.status}, ${r.category}) ${r.title}${r.detail ? `: ${r.detail}` : ''}`);
  return [
    projectTitle ? `Project: ${projectTitle}` : '',
    summary ? `Summary of the client's request: ${summary}` : '',
    'Requirements already identified (do NOT suggest these again):',
    ...lines,
  ]
    .filter(Boolean)
    .join('\n');
}

const words = (s) =>
  new Set(
    String(s)
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );

/** True if `title` is essentially the same as an existing requirement title. */
function duplicatesBaseline(title, base) {
  const a = words(title);
  if (a.size === 0) return true;
  return base.some((r) => {
    const b = words(r.title);
    const shared = [...a].filter((w) => b.has(w)).length;
    return shared / Math.min(a.size, b.size || 1) >= 0.75;
  });
}

const clean = (s) => String(s ?? '').trim();

export async function suggestFeatures({ baseline, projectTitle, summary }, { provider, signal } = {}) {
  const started = Date.now();
  const base = normalizeBaseline(baseline);
  const known = new Set(base.map((r) => r.id));

  const title = clean(projectTitle).slice(0, 200);
  const brief = clean(summary).slice(0, 1500);
  // Emails and phone numbers never reach the AI provider (same rule as the main analysis).
  const pii = findPiiIn(title, brief, base.map((r) => [r.title, r.detail]));
  const out = await generateStructured(provider, {
    system: SUGGEST_SYSTEM,
    prompt: buildSuggestPrompt({ baseline: maskDeep(base, pii), projectTitle: maskText(title, pii), summary: maskText(brief, pii) }),
    schema: SuggestionSchema,
    signal,
    stage: 'feature suggestions',
  });
  out.data = unmaskDeep(out.data, pii);

  const dropped = [];
  const suggestions = [];
  const seen = new Set();
  for (const raw of out.data.suggestions) {
    const title = clean(raw.title).slice(0, 120);
    const covered = raw.coveredByIds.map(clean).filter((id) => known.has(id));
    const key = [...words(title)].sort().join(' ');
    if (!title || covered.length > 0 || duplicatesBaseline(title, base) || seen.has(key)) {
      dropped.push(title);
      continue;
    }
    seen.add(key);
    suggestions.push({
      id: `G${suggestions.length + 1}`,
      kind: 'optional_recommendation',
      status: 'suggested', // never "confirmed": only the user can add it to scope
      title,
      reason: clean(raw.reason).slice(0, 400),
      effort: raw.effort,
      timelineBudgetImpact: raw.timelineBudgetImpact,
    });
    if (suggestions.length === 4) break;
  }

  return {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    provider: provider.name,
    model: [...new Set(out.usage.map((u) => u.model))].join(', '),
    projectType: clean(out.data.projectType).slice(0, 80) || 'Project',
    suggestions,
    droppedAsAlreadyCovered: dropped.length,
    notice: 'Optional recommendations generated by AI. They are not part of the client’s request and are never added to scope unless you choose to add them.',
    durationMs: Date.now() - started,
  };
}
