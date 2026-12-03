/**
 * Readiness score configuration. Edit weights/thresholds here; the score is
 * recomputed deterministically from the validated analysis (no model call).
 * Weights must sum to 1.
 */
export const READINESS_CONFIG = Object.freeze({
  criteria: {
    requirementCompleteness: {
      weight: 0.3,
      label: 'Requirement completeness',
      description: 'Share of identified items that are confirmed, weighting open items by impact (high 1.0, medium 0.6, low 0.3).',
    },
    deadlineClarity: {
      weight: 0.2,
      label: 'Deadline clarity',
      description: '1 if a timeline is confirmed and nothing about it is open, 0.5 if confirmed but questioned or conflicting, 0 if missing.',
    },
    deliverableClarity: {
      weight: 0.2,
      label: 'Deliverable clarity',
      description: 'Confirmed features/pages/deliverables versus open ones in those categories.',
    },
    responsibilityClarity: {
      weight: 0.15,
      label: 'Responsibility clarity',
      description: 'Confirmed client/developer/content responsibilities versus open ones (0 if none are stated).',
    },
    technicalClarity: {
      weight: 0.15,
      label: 'Technical specification',
      description: 'Confirmed technical items versus open technical decisions (0.5 if neither is mentioned).',
    },
  },
  penalties: {
    perOpenContradiction: 8,
    maxContradictionPenalty: 24,
  },
  bands: [
    { min: 75, key: 'ready', label: 'Ready to start' },
    { min: 45, key: 'needs_clarification', label: 'Needs clarification' },
    { min: 0, key: 'not_ready', label: 'Not ready' },
  ],
});
