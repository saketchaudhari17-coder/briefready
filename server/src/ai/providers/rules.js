/**
 * Quick check without the AI: a deterministic "provider" that reviews the USER'S OWN request with fixed
 * rules. It is used when the AI is unavailable (no key, quota used up, provider down or too slow), so a
 * user always gets something honest back instead of an error or someone else's sample.
 *
 * What it can do: flag vague wording (English, Hindi, Hinglish; analysis/vague.js) as Unclear with the
 * exact words as evidence, and list the decisions this kind of project needs as Missing.
 * What it never does: confirm anything. Without the AI it cannot tell "a budget of 50k" from "we might
 * stretch to 50k", so every stated fact is left for the full review. The output goes through the same
 * validation, invariants, brief and question code as an AI result; mode is "rules".
 */
import { findVagueTerms } from '../../analysis/vague.js';
import { detectDomainByKeywords } from '../lenses.js';

const imp = (f, d, r, k, rationale) => ({ functional: f, dependency: d, rework: r, deliveryRisk: k, rationale });

// The decisions each kind of project needs, asked when the request does not visibly settle them.
// [field, category, title, question, why, present-test (skip the item when the text matches)]
const NEEDS = {
  web_dev: [
    ['scope_size', 'page', 'Number of pages or screens', 'Which pages or screens do you need?', 'The page count drives effort and price.', /\b\d+\s*(?:-\s*)?(?:pages?|screens?)\b/i],
    ['feature_details', 'feature', 'What the site must do', 'What should visitors be able to do on the site (book, buy, sign up, contact you...)?', 'Features decide most of the work.', null],
    ['content_owner', 'content', 'Who provides the content', 'Who will provide the text, photos and logo?', 'Pages cannot be finished without their content.', /\b(?:we|i)(?:'ll| will)? (?:provide|send|give|write)\b/i],
  ],
  creator: [
    ['scope_size', 'deliverable', 'Number and length of the posts', 'How many posts, reels or stories, and how long should each be?', 'Deliverables set the fee and the workload.', null],
    ['budget', 'budget', 'Compensation', 'Is this paid? If so, what is the fee and when is it paid?', 'Free product alone rarely covers the work.', /(?:₹|rs\.?|inr|\$|usd|€|£)\s*\d|\d+\s*(?:k|lakh|lac)\b/i],
    ['compliance', 'constraint', 'Usage rights', 'Will you use the content only on my account, or also in your ads, and for how long?', 'Ad usage is usually priced separately.', /usage rights|whitelist/i],
    ['acceptance_criteria', 'acceptance', 'Approval before posting', 'Do you need to approve a script or draft before it goes live?', 'Approval steps add time to the schedule.', /approv/i],
  ],
  video_editor: [
    ['platform', 'technical', 'Aspect ratio and resolution', 'Which format do you need: vertical 9:16, horizontal 16:9, or both, and at what resolution?', 'Reframing later means re-editing.', /\b\d+:\d+\b|\b(?:4k|1080p|720p)\b/i],
    ['scope_size', 'deliverable', 'Length of the final video', 'How long should the final video be?', 'Length drives editing time.', /\b\d+\s*(?:-\s*\d+\s*)?(?:sec(?:ond)?s?|min(?:ute)?s?)\b/i],
    ['asset_owner', 'content', 'Music', 'Will you supply licensed music, or should I source it?', 'Unlicensed music can get the video taken down.', /music/i],
    ['acceptance_criteria', 'acceptance', 'Revision rounds', 'How many rounds of changes do you expect?', 'Open-ended revisions double the work.', /revision/i],
  ],
  designer: [
    ['feature_details', 'deliverable', 'File formats', 'Which files do you need at the end (for example vector and PNG)?', 'Formats decide what can be printed or scaled.', /\b(?:svg|ai|eps|png|pdf|jpe?g)\b/i],
    ['scope_size', 'deliverable', 'Concepts and revisions', 'How many first concepts and how many revision rounds do you expect?', 'Concepts and rounds set the effort.', /concept|revision/i],
    ['platform', 'technical', 'Print or digital use', 'Will it be used in print, on screens, or both?', 'Print needs different colours and files.', /print|digital/i],
  ],
  general: [
    ['scope_size', 'deliverable', 'What exactly is delivered', 'What exactly should be delivered, and how much of it?', 'Scope drives effort and price.', null],
  ],
};
const COMMON = [
  ['deadline', 'timeline', 'Deadline', 'What date do you need this by?', 'The date sets the schedule.',
    /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d+\s*(?:days?|din|weeks?|months?)\b|diwali|holi|christmas/i],
  ['budget', 'budget', 'Budget', 'What budget do you have for this?', 'Scope and quality follow the budget.', /(?:₹|rs\.?|inr|\$|usd|€|£)\s*\d|\d+\s*(?:k|lakh|lac|crore)\b|budget/i],
  ['acceptance_criteria', 'acceptance', 'What counts as done', 'What has to be true for you to call this finished, and who signs it off?', 'Without it, the end of the project is open to dispute.', /\bdone\b|sign[- ]?off|approv|accept/i],
];

function review(text, domain) {
  const detected = domain && domain !== 'auto' ? domain : detectDomainByKeywords(text);
  const requirements = [];
  const questions = [];
  let n = 0;
  const covered = new Set();
  for (const v of findVagueTerms(text)) {
    const ref = `r${++n}`;
    const category = v.field === 'deadline' ? 'timeline' : v.field === 'budget' ? 'budget' : v.field === 'design_direction' ? 'design' : 'feature';
    requirements.push({
      ref, category, status: 'unclear', title: `“${v.quote}” needs a definition`,
      detail: `The request says “${v.quote}” without saying what it means in practice.`,
      evidence: [v.quote], clarificationNeeded: v.question, field: v.field,
      whyItMatters: 'Vague wording is read differently by the client and the builder.',
      impact: v.field === 'deadline' || v.field === 'scope_size' ? imp(2, 2, 2, 2, 'Settles scope or schedule.') : imp(1, 1, 2, 1, 'Visible rework if guessed wrong.'),
    });
    questions.push({ question: v.question, group: v.field === 'deadline' || v.field === 'budget' ? 'timeline_responsibilities' : v.field === 'design_direction' ? 'design_content' : 'functional', relatedIds: [ref] });
    covered.add(v.field);
  }
  for (const [field, category, title, question, why, present] of [...(NEEDS[detected] ?? NEEDS.general), ...COMMON]) {
    if (covered.has(field) || (present && present.test(text))) continue;
    covered.add(field);
    const ref = `r${++n}`;
    requirements.push({
      ref, category, status: 'missing', title, detail: 'The request does not say.', evidence: [], clarificationNeeded: question,
      field, whyItMatters: why, impact: ['scope_size', 'feature_details', 'deadline', 'budget'].includes(field) ? imp(3, 2, 2, 2, why) : imp(1, 1, 2, 2, why),
    });
    questions.push({ question, group: field === 'deadline' || field === 'budget' || field === 'acceptance_criteria' ? 'timeline_responsibilities' : field === 'content_owner' || field === 'asset_owner' ? 'design_content' : 'functional', relatedIds: [ref] });
  }
  return {
    extraction: {
      projectTitle: 'Project request',
      summary: '',
      requirements,
      contradictions: [],
      dependencies: [],
      suspiciousInstructions: [],
      detectedDomain: ['web_dev', 'creator', 'video_editor', 'designer'].includes(detected) ? detected : 'general',
    },
    communication: { overview: '', questions, assumptions: [] },
  };
}

export const RULES_NOTICE =
  'Quick check without the AI: the AI service is busy or unavailable, so BriefReady checked your request with fixed rules. Vague wording and common missing decisions are listed; nothing is marked Confirmed. Run the review again later for the full analysis.';

export function createRulesProvider(text, { domain = null } = {}) {
  const out = review(text, domain);
  let call = 0;
  return {
    name: 'rules',
    model: 'rules-only',
    async generateJson() {
      const payload = call++ === 0 ? out.extraction : out.communication;
      return { text: JSON.stringify(payload), usage: { inputTokens: 0, outputTokens: 0, model: 'rules-only' } };
    },
  };
}
