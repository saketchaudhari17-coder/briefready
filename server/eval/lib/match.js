/**
 * Span-based matching between predicted and gold items.
 *
 * overlap(a, b) = longest shared characters between any span of a and any span
 * of b, divided by the length of the shorter span. A short quote ("login") fully
 * inside a longer one ("a login system for members") scores 1.0.
 */
export function spanOverlap(spansA, spansB) {
  let best = 0;
  for (const a of spansA) {
    for (const b of spansB) {
      const inter = Math.min(a.end, b.end) - Math.max(a.start, b.start);
      if (inter <= 0) continue;
      const denom = Math.min(a.end - a.start, b.end - b.start);
      best = Math.max(best, inter / denom);
    }
  }
  return best;
}

export const MATCH_THRESHOLD = 0.5;

/**
 * One-to-one greedy matching. Pairs with the same status are preferred, so a
 * gold "confirmed: login" + "unclear: login method" pair (same quote) lines up
 * with the corresponding predicted pair.
 */
export function matchItems(pred, gold, threshold = MATCH_THRESHOLD) {
  const cands = [];
  pred.forEach((p, i) =>
    gold.forEach((g, j) => {
      const o = spanOverlap(p.spans, g.spans);
      if (o >= threshold) cands.push({ i, j, o, same: p.status === g.status ? 1 : 0 });
    }),
  );
  cands.sort((x, y) => y.same - x.same || y.o - x.o);
  const usedP = new Set();
  const usedG = new Set();
  const pairs = [];
  for (const c of cands) {
    if (usedP.has(c.i) || usedG.has(c.j)) continue;
    usedP.add(c.i);
    usedG.add(c.j);
    pairs.push({ pred: pred[c.i], gold: gold[c.j], overlap: c.o });
  }
  return {
    pairs,
    unmatchedPred: pred.filter((_, i) => !usedP.has(i)),
    unmatchedGold: gold.filter((_, j) => !usedG.has(j)),
    // Lenient: gold items covered by ANY prediction (ignores one-to-one).
    goldCoveredLenient: gold.filter((g) => pred.some((p) => spanOverlap(p.spans, g.spans) >= threshold)).length,
  };
}

export function prf(tp, fp, fn) {
  const precision = tp + fp === 0 ? null : tp / (tp + fp);
  const recall = tp + fn === 0 ? null : tp / (tp + fn);
  const f1 = precision == null || recall == null || precision + recall === 0 ? null : (2 * precision * recall) / (precision + recall);
  return { tp, fp, fn, precision, recall, f1 };
}

const tokens = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]+/g) ?? []);
export function jaccard(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  if (A.size === 0 && B.size === 0) return 1;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}
