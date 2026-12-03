/**
 * Ambiguity Impact Analyser.
 *
 * The model rates four factors 0-3; this module turns them into a transparent
 * score with fixed, published weights. The UI shows the factors, weights and
 * rationale so users can see why something was prioritised.
 * This is decision support, not a prediction of project failure.
 */

export const IMPACT_WEIGHTS = Object.freeze({
  functional: 0.35,
  dependency: 0.25,
  rework: 0.25,
  deliveryRisk: 0.15,
});

export const IMPACT_THRESHOLDS = Object.freeze({ high: 2.0, medium: 1.2 });

const LEVEL_RANK = { high: 3, medium: 2, low: 1 };

function clamp(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 0;
  return Math.min(3, Math.max(0, v));
}

export function computeImpact(factors = {}) {
  const f = {
    functional: clamp(factors.functional),
    dependency: clamp(factors.dependency),
    rework: clamp(factors.rework),
    deliveryRisk: clamp(factors.deliveryRisk),
  };
  const raw = Object.entries(IMPACT_WEIGHTS).reduce((sum, [k, w]) => sum + f[k] * w, 0);
  const score = Math.round(raw * 100) / 100;
  const level = score >= IMPACT_THRESHOLDS.high ? 'high' : score >= IMPACT_THRESHOLDS.medium ? 'medium' : 'low';
  return {
    factors: f,
    score,
    level,
    rationale: String(factors.rationale ?? '').trim(),
  };
}

export function compareImpact(a, b) {
  return (b?.score ?? 0) - (a?.score ?? 0);
}

export function maxLevel(levels) {
  let best = null;
  for (const l of levels) if (l && (!best || LEVEL_RANK[l] > LEVEL_RANK[best])) best = l;
  return best;
}
