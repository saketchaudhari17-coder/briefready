/**
 * Honesty pass over the text the AI writes freely (overview, summary, item details, title, assumptions).
 *
 * The status of every item is already enforced in code (exact quotes, confirmed-only brief). But the
 * free text could still restate a vague word as if it were settled ("The project involves building a
 * modern website ... with a professional design") or an assumption could name a tool the client never
 * mentioned ("Assume WordPress"). This pass makes that impossible to miss:
 *  - phrases the analysis itself marked Unclear are tagged "(to be confirmed)" wherever free text
 *    repeats them;
 *  - vague adjectives are dropped from the working title;
 *  - assumptions that name a platform or tool absent from the request are dropped.
 * It never changes a status, a quote or the brief's structure.
 */
import { TITLE_VAGUE_WORDS } from './vague.js';

const norm = (s) => String(s ?? '').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const TBC_TAG = '(to be confirmed)';

/** Short phrases the analysis marked Unclear and that no Confirmed item quotes as its own evidence. */
export function unclearPhrases(requirements) {
  const confirmedQuotes = new Set(requirements.filter((r) => r.status === 'confirmed').flatMap((r) => r.evidence.map((e) => norm(e.quote))));
  const out = new Set();
  for (const r of requirements) {
    if (r.status !== 'unclear') continue;
    for (const e of r.evidence) {
      const q = norm(e.quote).replace(/^[\s"'“”‘’.,;:!?]+|[\s"'“”‘’.,;:!?]+$/g, '');
      if (q.length < 3 || q.split(' ').length > 4 || confirmedQuotes.has(q)) continue;
      out.add(q);
    }
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/** Tag every free-text occurrence of an unclear phrase: modern → “modern” (to be confirmed). */
export function tagUnclear(text, phrases) {
  if (!text || !phrases.length) return text;
  const re = new RegExp(`["“‘']?(?<![\\p{L}\\p{N}])(${phrases.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])["”’']?(?!["”’']?\\s*\\(to be confirmed\\))`, 'giu');
  return text.replace(re, (_m, p) => `“${p}” ${TBC_TAG}`);
}

/** Drop vague adjectives from a working title ("Modern Website Project" → "Website Project"). */
export function cleanTitle(title, phrases) {
  const vague = new Set(phrases.filter((p) => TITLE_VAGUE_WORDS.has(p)));
  if (!title || !vague.size) return title;
  const words = title.split(/\s+/);
  const kept = words.filter((w) => !vague.has(w.toLowerCase().replace(/[^\p{L}]/gu, '')));
  return kept.length && kept.length < words.length ? kept.join(' ') : title;
}

// Platforms, tools and brands an assumption must not introduce on its own.
const TOOLS = [
  'WordPress', 'React', 'Next.js', 'Vue', 'Angular', 'Svelte', 'Shopify', 'WooCommerce', 'Wix', 'Webflow', 'Squarespace', 'Framer',
  'Laravel', 'Django', 'Flask', 'Rails', 'Node.js', 'Express', 'Flutter', 'React Native', 'Kotlin', 'Swift', 'Firebase', 'Supabase',
  'MongoDB', 'MySQL', 'PostgreSQL', 'AWS', 'Azure', 'Google Cloud', 'Vercel', 'Netlify', 'Hostinger', 'GoDaddy', 'Bluehost',
  'Stripe', 'Razorpay', 'PayPal', 'Paytm', 'PhonePe', 'Figma', 'Canva', 'Photoshop', 'Illustrator', 'Premiere', 'Final Cut',
  'DaVinci', 'After Effects', 'Instagram', 'TikTok', 'YouTube', 'Facebook', 'LinkedIn', 'Google Drive', 'Dropbox', 'Mailchimp',
  'HubSpot', 'Salesforce', 'Tailwind', 'Bootstrap',
];
const TOOL_RES = TOOLS.map((t) => [t, new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(t)}(?![\\p{L}\\p{N}])`, 'iu')]);

/** The tool names a text introduces that the request never mentions. */
export function unnamedTools(text, originalText) {
  return TOOL_RES.filter(([, re]) => re.test(text) && !re.test(originalText)).map(([t]) => t);
}

/** Apply the honesty pass to an assembled result (mutates and returns it). */
export function applyHonesty(result) {
  const reqs = result.analysis.requirements;
  const phrases = unclearPhrases(reqs);
  result.analysis.summary = tagUnclear(result.analysis.summary, phrases);
  if (result.brief.overview && result.brief.overview !== 'TO BE CONFIRMED') result.brief.overview = tagUnclear(result.brief.overview, phrases);
  for (const r of reqs) if (r.status === 'confirmed') r.detail = tagUnclear(r.detail, phrases);
  const byId = new Map(reqs.map((r) => [r.id, r]));
  for (const item of [...result.brief.confirmedRequirements, ...result.brief.sections.flatMap((s) => s.items), ...result.checklist]) {
    const src = byId.get(item.sourceIds?.[0] ?? item.sourceId);
    if (src) item.detail = src.detail;
  }
  const title = cleanTitle(result.analysis.projectTitle, phrases);
  result.analysis.projectTitle = title;
  result.brief.title.value = cleanTitle(result.brief.title.value, phrases);
  return result;
}
