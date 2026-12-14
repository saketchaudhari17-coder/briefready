/**
 * Final safety net: checks the assembled result against BriefReady's core
 * guarantees. Any violation is a bug in our code (the model's output has
 * already been sanitised), so the request fails loudly instead of returning
 * a misleading brief.
 */
export function checkInvariants(result) {
  const errors = [];
  const reqById = new Map(result.analysis.requirements.map((r) => [r.id, r]));
  const source = result.originalText;

  for (const r of result.analysis.requirements) {
    if (r.status === 'confirmed' && r.evidence.length === 0) {
      errors.push(`${r.id}: confirmed without evidence`);
    }
    if (r.status === 'missing' && r.evidence.length > 0) {
      errors.push(`${r.id}: missing item carries evidence`);
    }
    for (const e of r.evidence) {
      for (const s of e.spans) {
        if (s.start < 0 || s.end > source.length || s.start >= s.end) errors.push(`${r.id}: evidence span out of range`);
      }
    }
  }

  for (const t of result.checklist) {
    const src = reqById.get(t.sourceId);
    if (!src || src.status !== 'confirmed') errors.push(`${t.id}: checklist item not backed by a confirmed requirement`);
  }

  // Order slip (vendor orders): a confirmed field only from Confirmed points, quoting words that are in the request.
  for (const f of result.brief.orderSlip?.fields ?? []) {
    if (f.status !== 'confirmed') {
      if (f.value !== 'TO BE CONFIRMED') errors.push(`orderSlip.${f.key}: open field has a value`);
      continue;
    }
    if (!f.sourceIds.length || f.sourceIds.some((id) => reqById.get(id)?.status !== 'confirmed')) errors.push(`orderSlip.${f.key}: not backed by a confirmed requirement`);
    for (const q of f.quotes) for (const sp of q.spans) if (source.slice(sp.start, sp.end) !== q.quote) errors.push(`orderSlip.${f.key}: quote not found in the request`);
  }

  for (const s of result.brief.sections) {
    for (const item of s.items) {
      for (const id of item.sourceIds) {
        if (reqById.get(id)?.status !== 'confirmed') errors.push(`brief.${s.key}: item ${id} is not confirmed`);
      }
    }
  }

  for (const d of result.analysis.dependencies ?? []) {
    if (d.basis === 'explicit' && d.evidence.length === 0) errors.push(`${d.id}: explicit dependency without evidence`);
    if (!reqById.has(d.from) || !reqById.has(d.to)) errors.push(`${d.id}: dependency references unknown item`);
  }

  for (const c of result.analysis.contradictions) {
    if (c.resolved) errors.push(`${c.id}: contradiction resolved automatically`);
  }

  return errors;
}
