/**
 * Named, versioned engine configurations under evaluation.
 * A config is only "better" if its report on the SAME split says so.
 * Fallback models are disabled during evaluation so each result is attributable to one model.
 */
export const CONFIGS = {
  'baseline-flash-lite': {
    description: 'Prompt v2 (current), zero-shot, gemini-3.5-flash-lite',
    model: 'gemini-3.5-flash-lite',
    fewShot: 0,
  },
  'baseline-flash': {
    description: 'Prompt v2 (current), zero-shot, gemini-3.5-flash',
    model: 'gemini-3.5-flash',
    fewShot: 0,
  },
  'baseline-flash-3.6': {
    description: 'Prompt v2 (current), zero-shot, gemini-3.6-flash',
    model: 'gemini-3.6-flash',
    fewShot: 0,
  },
  // ---- Improvements (each measured on validation against baseline-flash-lite) ----
  'flash-lite+guard': {
    description: 'Ablation: baseline-flash-lite outputs replayed with the deterministic contradiction guard (no new model calls)',
    model: 'gemini-3.5-flash-lite',
    replayOf: 'baseline-flash-lite',
    postprocess: ['contradictionGuard'],
  },
  'v3-flash-lite': {
    description: 'Prompt v3 + contradiction guard, zero-shot, gemini-3.5-flash-lite',
    model: 'gemini-3.5-flash-lite',
    fewShot: 0,
    engine: { promptVersion: 'v3', contradictionGuard: true },
  },
  // ---- Industry lens (docs/industry-lens.md): what the website runs, with Auto-Detect selected ----
  'v3-lens-auto-flash-lite': {
    description: 'Prompt v3 + contradiction guard + Auto-Detect industry lens, zero-shot, gemini-3.5-flash-lite',
    model: 'gemini-3.5-flash-lite',
    fewShot: 0,
    engine: { promptVersion: 'v3', contradictionGuard: true },
    domain: 'auto',
  },
  'v3-fewshot3-flash-lite': {
    description: 'Prompt v3 + contradiction guard + 3 retrieved train examples, gemini-3.5-flash-lite',
    model: 'gemini-3.5-flash-lite',
    fewShot: 3,
    engine: { promptVersion: 'v3', contradictionGuard: true },
  },
};
