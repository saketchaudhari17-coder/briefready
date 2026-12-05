/**
 * Industry lenses: domain-specific decisions that a kind of project usually depends on
 * (a sponsored reel needs usage rights, an edit needs an aspect ratio...).
 *
 * A lens only ever ADDS checks. Each check can only produce a confirmed item when the request
 * states it (with exact evidence, verified as usual), an unclear item when the request words it
 * vaguely, or a missing item when the request does not mention it. It never turns an industry
 * norm into a requirement. Without a lens (the evaluated configuration) the prompt is unchanged.
 */

export const LENS_IDS = ['web_dev', 'creator', 'video_editor', 'designer'];
export const DOMAIN_CHOICES = ['auto', ...LENS_IDS];

export const LENSES = {
  web_dev: {
    label: 'Web & App Development',
    briefTitle: 'Final developer-ready brief',
    checks: [
      ['Number of pages or screens', 'scope_size'],
      ['Login / authentication: whether users sign in, and how', 'authentication'],
      ['Tech stack or platform the client expects or already uses', 'tech_stack'],
      ['Hosting and domain: who provides and pays for them', 'hosting'],
    ],
  },
  creator: {
    label: 'Creator & Influencer Sponsorship',
    briefTitle: 'Sponsorship deliverables brief',
    checks: [
      ['Number, type and length of the deliverables (reels, stories, posts)', 'scope_size'],
      ['Usage rights: organic posting only, or paid ads / whitelisting, and for how long', 'compliance'],
      ['Compensation: free product, a fee, or both', 'budget'],
      ['Script or concept approval before posting, and the posting dates', 'acceptance_criteria'],
      ['When the product will be delivered to the creator', 'deadline'],
    ],
  },
  video_editor: {
    label: 'Video Editing & Post-Production',
    briefTitle: 'Post-production specification',
    checks: [
      ['Aspect ratio and resolution (e.g. 9:16 vertical or 16:9 horizontal)', 'platform'],
      ['Target length of the final video, and the runtime of the source footage', 'scope_size'],
      ['Music: who supplies and licenses it', 'asset_owner'],
      ['Number of revision rounds included', 'acceptance_criteria'],
      ['How the source footage is delivered', 'responsibilities'],
    ],
  },
  designer: {
    label: 'Brand & Graphic Design',
    briefTitle: 'Brand & design deliverables brief',
    checks: [
      ['Deliverable file formats (vector .SVG / .AI / .EPS, raster .PNG)', 'feature_details'],
      ['Print or digital use, and colour space (CMYK or RGB)', 'platform'],
      ['Font licensing: who buys or supplies the fonts', 'compliance'],
      ['Depth of brand guidelines (logo only, or a full guideline document)', 'scope_size'],
      ['Number of initial concepts and revision rounds', 'acceptance_criteria'],
    ],
  },
};

const checkLines = (id) => LENSES[id].checks.map(([text, field]) => `- ${text} (field: ${field})`).join('\n');

const LENS_RULES = `How to apply the lens checks:
- Apply a check only when it is relevant to what this request asks for.
- If the request states the decision clearly, report it as confirmed with exact evidence, as usual.
- If the request words it vaguely, report it as unclear with that wording as evidence.
- If the request does not mention it, report it as missing with an empty evidence array. A lens check is never confirmed on the strength of industry norms.
- These checks count as decisions this request makes necessary (they are not generic checklist items). Use the field shown.
- Never name a platform, tool, format or brand in a title or detail (e.g. Instagram, TikTok, YouTube, Figma) unless the request names it; if it matters and is not named, it is a missing decision.
- Do not duplicate an item you already report for the same decision.`;

/** Extra system-prompt block for a lens; '' when no lens is requested (evaluated prompt unchanged). */
export function lensPromptBlock(domain) {
  if (!domain) return '';
  if (domain === 'auto') {
    const domains = LENS_IDS.map((id) => `${id} (${LENSES[id].label}):\n${checkLines(id)}`).join('\n\n');
    return `

DOMAIN LENS (AUTO-DETECT)
First decide which kind of professional the request is for, using only the request's own content, and return it in detectedDomain:
web_dev = websites, apps, software; creator = sponsored social media content, reels, influencer posts; video_editor = editing or producing videos; designer = logos, brand identity, graphic or presentation design; general = none of these clearly fits.
Then apply ONLY the checks of the detected domain (none for general).

${domains}

${LENS_RULES}`;
  }
  const lens = LENSES[domain];
  return `

DOMAIN LENS: ${lens.label.toUpperCase()}
The user selected this lens. Check these decisions that this kind of project usually depends on:
${checkLines(domain)}

${LENS_RULES}`;
}

/** Keyword fallback used only when the model gives no usable detectedDomain. */
const KEYWORDS = {
  video_editor: /\b(edit(ing)?|footage|recap video|montage|b-roll|motion graphics|colou?r grad(e|ing))\b/i,
  creator: /\b(reels?|influencer|sponsor(ed|ship)?|ugc|tiktok|instagram (post|story|stories)|creator|collab(oration)?|your (feed|followers|audience))\b/i,
  designer: /\b(logo|brand identity|branding|pitch deck|poster|flyer|packaging|business cards?|graphic design|typography)\b/i,
  web_dev: /\b(website|web ?site|web app|app|mvp|landing page|dashboard|e-?commerce|shop|login|api|backend|frontend|portal)\b/i,
};

export function detectDomainByKeywords(text) {
  for (const id of ['video_editor', 'creator', 'designer', 'web_dev']) if (KEYWORDS[id].test(text)) return id;
  return 'general';
}

/** Lens summary returned with the analysis (null when no lens was requested). */
export function describeLens(requested, detected, detectedBy) {
  if (!requested) return null;
  const id = requested === 'auto' ? detected : requested;
  const lens = LENSES[id];
  return {
    requested,
    id: lens ? id : 'general',
    label: lens ? lens.label : 'General project',
    briefTitle: lens ? lens.briefTitle : 'Final project brief',
    detectedBy: requested === 'auto' ? detectedBy : 'selected',
  };
}
