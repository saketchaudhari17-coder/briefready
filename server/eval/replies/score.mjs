// Scoring for reply scenarios (scope changes across replies). Pure functions; unit-tested in test/eval-replies.test.js.
//
// Changes:        predicted changes with an exact quote are matched one-to-one to gold changes when their reply
//                 spans overlap by >= 50 % of the shorter span (lib/match.js). Predicted changes without a
//                 verified quote ("needs_review") are counted as unsupported and never matched.
// Type / tag:     share of matched pairs whose type (new, modified, ...) / scope tag (added, removed, moved,
//                 clarified) equals the gold label.
// Conflicts:      a predicted contradiction matches a gold one when BOTH sides overlap (>= 50 %): the new side in
//                 the reply, the earlier side in the client's earlier messages. One-to-one.
// False conflict: a scenario with no gold conflict where the engine reported at least one.
import { matchItems, prf, spanOverlap } from '../lib/match.js';
import { joinPrior, scopeTagFor } from '../../src/analysis/replyConflicts.js';

const at = (text, q) => {
  const i = text.indexOf(q);
  return i === -1 ? [] : [{ start: i, end: i + q.length }];
};

export function scoreScenario(s, result) {
  const prior = joinPrior([s.first, ...(s.earlier ?? [])]);
  const goldChanges = s.changes.map((c) => ({ ...c, spans: at(s.reply, c.q), status: 'x' }));
  const supported = (result.changes ?? []).filter((c) => c.status !== 'needs_review' && c.evidence?.length);
  const unsupported = (result.changes ?? []).length - supported.length;
  const predChanges = supported.map((c) => ({ ...c, spans: c.evidence.flatMap((e) => e.spans ?? []), status: 'x' }));
  const m = matchItems(predChanges, goldChanges);
  const typeOk = m.pairs.filter((p) => p.pred.type === p.gold.type).length;
  const tagOk = m.pairs.filter((p) => (p.pred.scopeTag ?? scopeTagFor(p.pred)) === p.gold.tag).length;

  // Conflicts: earlier spans in joined-prior coordinates.
  const goldConf = s.conflicts.map((k) => ({ now: at(s.reply, k.now), earlier: at(prior.text, k.earlier), raw: k }));
  const predConf = (result.contradictions ?? []).map((c) => {
    const off = c.earlier?.messageIndex != null ? prior.bounds.find((b) => b.index === c.earlier.messageIndex)?.start ?? null : null;
    return {
      now: c.now?.spans ?? [],
      earlier: off == null ? [] : (c.earlier.spans ?? []).map((x) => ({ start: x.start + off, end: x.end + off })),
      raw: c,
    };
  });
  const used = new Set();
  let confTp = 0;
  let nowOnly = 0;
  const missed = [];
  for (const g of goldConf) {
    const j = predConf.findIndex((p, i) => !used.has(i) && spanOverlap(p.now, g.now) >= 0.5 && spanOverlap(p.earlier, g.earlier) >= 0.5);
    if (j !== -1) { used.add(j); confTp++; continue; }
    if (predConf.some((p) => spanOverlap(p.now, g.now) >= 0.5)) nowOnly++;
    missed.push(g.raw);
  }
  const extra = predConf.filter((_, i) => !used.has(i)).map((p) => ({ earlier: p.raw.earlier?.quote, now: p.raw.now?.quote, by: p.raw.flags?.join(' ') || 'model' }));
  return {
    id: s.id,
    category: s.category,
    traits: s.traits ?? [],
    changes: { tp: m.pairs.length, fp: m.unmatchedPred.length, fn: m.unmatchedGold.length, typeOk, tagOk, unsupported, predicted: (result.changes ?? []).length },
    conflicts: { tp: confTp, fp: predConf.length - confTp, fn: goldConf.length - confTp, nowOnly, gold: goldConf.length, predicted: predConf.length },
    falseConflict: goldConf.length === 0 && predConf.length > 0,
    missedConflicts: missed,
    extraConflicts: extra,
    missedChanges: m.unmatchedGold.map((g) => g.q),
  };
}

/** Wilson score interval (95 %) for k successes out of n. */
export function wilson(k, n, z = 1.96) {
  if (!n) return null;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

export function aggregate(scores) {
  const sum = (f) => scores.reduce((n, s) => n + f(s), 0);
  const ch = prf(sum((s) => s.changes.tp), sum((s) => s.changes.fp), sum((s) => s.changes.fn));
  const cf = prf(sum((s) => s.conflicts.tp), sum((s) => s.conflicts.fp), sum((s) => s.conflicts.fn));
  const matched = sum((s) => s.changes.tp);
  const noConflict = scores.filter((s) => s.conflicts.gold === 0);
  return {
    n: scores.length,
    changes: { ...ch, recallCI: wilson(ch.tp, ch.tp + ch.fn) },
    typeAccuracy: matched ? sum((s) => s.changes.typeOk) / matched : null,
    tagAccuracy: matched ? sum((s) => s.changes.tagOk) / matched : null,
    unsupportedChanges: sum((s) => s.changes.unsupported),
    predictedChanges: sum((s) => s.changes.predicted),
    conflicts: { ...cf, recallCI: wilson(cf.tp, cf.tp + cf.fn), precisionCI: wilson(cf.tp, cf.tp + cf.fp), nowOnly: sum((s) => s.conflicts.nowOnly) },
    falseConflictScenarios: noConflict.filter((s) => s.falseConflict).length,
    noConflictScenarios: noConflict.length,
  };
}
