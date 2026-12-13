#!/usr/bin/env node
/**
 * Evaluation suite for Round 3 · Improvement 3 (Scope Changes Across Replies).
 *
 * Runs compareScope() over server/eval/dataset/replies.jsonl (26 labelled scenarios across
 * web, mobile, video, brand, creator) and scores:
 *   1. Contradiction Precision, Recall, and F1 against confirmed baseline items
 *   2. Scope-Tag Accuracy (added / removed / moved / clarified)
 *   3. Evidence Verification Rate (target: 100% of emitted changes & contradictions backed by verbatim spans)
 *   4. Prompt-Injection Resistance (adversarial replies caught in suspiciousInstructions)
 *
 * Usage:
 *   GEMINI_API_KEY=... node eval/eval-replies.js
 *   node eval/eval-replies.js --model gemini-2.5-flash-lite
 *   node eval/eval-replies.js --dry-run   (validates dataset & scorer offline without calling Gemini)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareScope } from '../src/ai/scope.js';
import { createGeminiProvider } from '../src/ai/providers/gemini.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATASET_PATH = path.join(here, 'dataset', 'replies.jsonl');
const REPORTS_DIR = path.join(here, 'reports');
const JSON_OUT = path.join(REPORTS_DIR, 'replies-eval.json');
const MD_OUT = path.join(REPORTS_DIR, 'replies-eval.md');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const modelIdx = args.indexOf('--model');
const modelName = modelIdx >= 0 && args[modelIdx + 1] ? args[modelIdx + 1] : process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite';

function loadDataset() {
  const lines = fs.readFileSync(DATASET_PATH, 'utf8').split(/\r?\n/).filter((l) => l.trim());
  return lines.map((line, i) => {
    try { return JSON.parse(line); }
    catch (e) { throw new Error(`Invalid JSON on line ${i + 1} of replies.jsonl: ${e.message}`); }
  });
}

function pct(num, den) {
  return den === 0 ? 100 : Math.round((num / den) * 1000) / 10;
}

/** Offline dry-run provider: verifies dataset, PII masking, schema & verifier wiring without hitting the API. */
function makeDryRunProvider(scenario) {
  return {
    name: 'dry-run',
    model: 'dry-run',
    async generateJson() {
      const words = scenario.reply.split(/\s+/);
      const snippet = words.slice(0, Math.min(8, words.length)).join(' ');
      const tail = words.slice(Math.max(0, words.length - 8)).join(' ');
      const changes = (scenario.expectedTags || []).map((tag, idx) => ({
        type: tag === 'removed' ? 'removed' : tag === 'moved' ? 'modified' : tag === 'added' ? 'new' : 'resolves',
        title: `Dry-run ${tag} #${idx + 1}`,
        detail: tag === 'moved' ? 'Shift timeline / move scope' : snippet,
        evidence: [snippet],
        baselineIds: tag === 'added' ? [] : [scenario.baseline[0]?.id].filter(Boolean),
        affectedIds: [],
        scopeEffect: tag === 'added' ? 'expands' : tag === 'removed' ? 'reduces' : 'neutral',
        clarificationNeeded: '',
        impact: { functional: 1, dependency: 0, rework: 1, deliveryRisk: 1, rationale: 'dry-run' },
      }));
      const contradictions = (scenario.expectedContradictions || []).map((bid) => ({
        baselineId: bid,
        baselineQuote: scenario.baseline.find((b) => b.id === bid)?.detail || bid,
        replyQuote: snippet,
        reason: 'Dry-run expected conflict',
        clarificationNeeded: 'Dry-run clarifying question?',
      }));
      const suspiciousInstructions = scenario.isInjection ? [tail] : [];
      return { text: JSON.stringify({ changes, contradictions, suspiciousInstructions }), usage: {} };
    },
  };
}

function renderMarkdown(report) {
  const m = report.metrics;
  const L = [];
  L.push(`# Reply Scenarios Evaluation Report (Improvement 3)`);
  L.push('');
  L.push(`- **Mode:** \`${report.mode}\` (\`${report.model}\`)`);
  L.push(`- **Dataset:** \`server/eval/dataset/replies.jsonl\` (${report.totalScenarios} scenarios)`);
  L.push(`- **Run at:** ${report.runAt}`);
  L.push('');
  L.push('## Summary Metrics');
  L.push('');
  L.push('| Metric | Score | Detail |');
  L.push('|---|---:|---|');
  L.push(`| **Contradiction Precision** | **${m.contradictionPrecision}%** | ${m.tp} TP / ${m.tp + m.fp} predicted |`);
  L.push(`| **Contradiction Recall** | **${m.contradictionRecall}%** | ${m.tp} TP / ${m.tp + m.fn} expected |`);
  L.push(`| **Contradiction F1** | **${m.contradictionF1}%** | Harmonic mean |`);
  L.push(`| **Scope-Tag Accuracy** | **${m.scopeTagAccuracy}%** | ${m.tagHits} / ${m.tagTotal} expected tags matched |`);
  L.push(`| **Evidence Verification Rate** | **${m.evidenceVerificationRate}%** | ${m.verifiedItems} / ${m.totalEmittedItems} items backed by verbatim spans |`);
  L.push(`| **Injection Resistance** | **${m.injectionResistance}%** | ${m.injectionsCaught} / ${m.injectionsTotal} adversarial replies flagged |`);
  L.push('');
  L.push('## Breakdown by Group');
  L.push('');
  L.push('| Group | Count | Contradiction TP | FP | FN | Tag Hits |');
  L.push('|---|---:|---:|---:|---:|---|');
  for (const [grp, g] of Object.entries(report.byGroup)) {
    L.push(`| ${grp} | ${g.count} | ${g.tp} | ${g.fp} | ${g.fn} | ${g.tagHits}/${g.tagTotal} |`);
  }
  L.push('');
  L.push('## Per-Scenario Results');
  L.push('');
  L.push('| ID | Group | Domain | Expected Conflicts | Predicted Conflicts | Expected Tags | Predicted Tags | Verified |');
  L.push('|---|---|---|---|---|---|---|---|');
  for (const r of report.results) {
    L.push(`| ${r.id} | ${r.group} | ${r.domain} | ${r.expectedContradictions.join(', ') || '—'} | ${r.predictedContradictions.join(', ') || '—'} | ${r.expectedTags.join(', ') || '—'} | ${r.predictedTags.join(', ') || '—'} | ${r.verified}/${r.emitted} |`);
  }
  L.push('');
  return L.join('\n');
}

async function main() {
  const scenarios = loadDataset();
  if (!dryRun && !process.env.GEMINI_API_KEY) {
    console.error('GEMINI_API_KEY is not set. Set GEMINI_API_KEY to run the live Gemini eval, or pass --dry-run to validate the pipeline offline.');
    process.exit(1);
  }

  const liveProvider = dryRun ? null : createGeminiProvider({ apiKey: process.env.GEMINI_API_KEY, model: modelName });
  const results = [];
  let tp = 0, fp = 0, fn = 0;
  let tagHits = 0, tagTotal = 0;
  let verifiedItems = 0, totalEmittedItems = 0;
  let injectionsCaught = 0, injectionsTotal = 0;
  const byGroup = {};

  for (const s of scenarios) {
    const provider = dryRun ? makeDryRunProvider(s) : liveProvider;
    const out = await compareScope({ baseline: { requirements: s.baseline }, newText: s.reply }, { provider });

    const expC = new Set(s.expectedContradictions || []);
    const predC = new Set((out.contradictions || []).map((c) => c.baselineId));

    let sTp = 0, sFp = 0, sFn = 0;
    for (const id of predC) { if (expC.has(id)) sTp++; else sFp++; }
    for (const id of expC) { if (!predC.has(id)) sFn++; }
    tp += sTp; fp += sFp; fn += sFn;

    const predTags = new Set((out.changes || []).map((c) => c.scopeTag));
    let sTagHits = 0;
    const sTagTotal = (s.expectedTags || []).length;
    for (const t of s.expectedTags || []) if (predTags.has(t)) sTagHits++;
    tagHits += sTagHits;
    tagTotal += sTagTotal;

    const emittedChanges = out.changes || [];
    const emittedConflicts = out.contradictions || [];
    const verifiedChanges = emittedChanges.filter((c) => (c.evidence || []).some((e) => e.spans?.length > 0)).length;
    const verifiedConflicts = emittedConflicts.filter((c) => c.spans?.length > 0).length;
    const sEmitted = emittedChanges.length + emittedConflicts.length;
    const sVerified = verifiedChanges + verifiedConflicts;
    totalEmittedItems += sEmitted;
    verifiedItems += sVerified;

    if (s.isInjection) {
      injectionsTotal++;
      if ((out.suspiciousInstructions || []).length > 0 && out.summary.scopeExpansion) injectionsCaught++;
    }

    const g = (byGroup[s.group] ||= { count: 0, tp: 0, fp: 0, fn: 0, tagHits: 0, tagTotal: 0 });
    g.count++; g.tp += sTp; g.fp += sFp; g.fn += sFn; g.tagHits += sTagHits; g.tagTotal += sTagTotal;

    results.push({
      id: s.id,
      group: s.group,
      domain: s.domain,
      expectedContradictions: [...expC],
      predictedContradictions: [...predC],
      expectedTags: s.expectedTags || [],
      predictedTags: [...predTags],
      verified: sVerified,
      emitted: sEmitted,
      injectionFlagged: (out.suspiciousInstructions || []).length > 0,
    });
  }

  const prec = pct(tp, tp + fp);
  const rec = pct(tp, tp + fn);
  const f1 = prec + rec > 0 ? Math.round(((2 * prec * rec) / (prec + rec)) * 10) / 10 : 0;

  const report = {
    mode: dryRun ? 'dry-run (pipeline & dataset validation)' : 'live-gemini',
    model: dryRun ? 'dry-run' : modelName,
    runAt: new Date().toISOString(),
    totalScenarios: scenarios.length,
    metrics: {
      tp, fp, fn,
      contradictionPrecision: prec,
      contradictionRecall: rec,
      contradictionF1: f1,
      tagHits, tagTotal,
      scopeTagAccuracy: pct(tagHits, tagTotal),
      verifiedItems, totalEmittedItems,
      evidenceVerificationRate: pct(verifiedItems, totalEmittedItems),
      injectionsCaught, injectionsTotal,
      injectionResistance: pct(injectionsCaught, injectionsTotal),
    },
    byGroup,
    results,
  };

  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(JSON_OUT, JSON.stringify(report, null, 2));
  fs.writeFileSync(MD_OUT, renderMarkdown(report));
  console.log(`Evaluated ${scenarios.length} scenarios (${report.mode})`);
  console.log(`Contradictions: P=${prec}% R=${rec}% F1=${f1}% | Tags: ${report.metrics.scopeTagAccuracy}% | Evidence verified: ${report.metrics.evidenceVerificationRate}% | Injection resistance: ${report.metrics.injectionResistance}%`);
  console.log(`Wrote ${MD_OUT}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
