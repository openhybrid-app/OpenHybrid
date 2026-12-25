#!/usr/bin/env node
// Generate the complete 0.40.1 catalogue load classification report.
// Usage: node scripts/generate-load-classification.mjs [--out-dir docs/hotfix-0.40.1]
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXERCISES } from '../js/exercises/catalog.js';
import { catalogueLoadModel } from '../js/exercises/load-model.js';
import { classifyLoadEntry, classificationLabel } from '../js/exercises/load-classification.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outArg = args.indexOf('--out-dir');
const outDir = path.resolve(ROOT, outArg >= 0 && args[outArg + 1] ? args[outArg + 1] : 'docs/hotfix-0.40.1');

const rows = EXERCISES.map((entry) => {
  const model = catalogueLoadModel(entry.id);
  const classification = classifyLoadEntry(entry, model);
  const equipment = Array.isArray(entry.equipment) ? entry.equipment : [];
  return {
    id: entry.id,
    name: entry.name,
    source: entry.sourceId ? 'imported' : 'core',
    equipment,
    movement: entry.movement,
    category: entry.category,
    primaryCategory: classification.category,
    primaryCategoryLabel: classificationLabel(classification.category),
    tags: classification.tags,
    loadClass: model.loadClass,
    laterality: model.laterality || 'bilateral',
    sideStructure: model.sideStructure || 'paired',
    implementsMovedPerRep: model.implementsMovedPerRep,
    weightEntryDefault: model.weightEntryDefault,
    repEntryDefault: model.repEntryDefault,
    sideUnit: model.sideUnit ?? null,
    defaultShape: model.defaultShape,
    defaultLoadMode: model.defaultLoadMode
      || (model.loadClass === 'external-load' ? 'weighted' : model.loadClass === 'assisted-bodyweight' ? 'assisted' : 'bodyweight'),
    optionalAddedResistance: model.optionalAddedResistance === true,
    supportsAssistance: model.supportsAssistance === true,
    e1rmPolicy: model.e1rmPolicy,
    modelSource: model.modelSource,
    requiresConfirmation: model.requiresConfirmation === true,
  };
});

const countBy = (keyFn) => {
  const out = {};
  for (const row of rows) {
    const key = keyFn(row) || 'unknown';
    out[key] = (out[key] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
};

const summary = {
  generatedBy: 'scripts/generate-load-classification.mjs',
  total: rows.length,
  core: rows.filter((row) => row.source === 'core').length,
  imported: rows.filter((row) => row.source === 'imported').length,
  categories: countBy((row) => row.primaryCategory),
  models: countBy((row) => row.modelSource),
  loadClasses: countBy((row) => row.loadClass),
  shapes: countBy((row) => row.defaultShape),
  defaultLoadModes: countBy((row) => row.defaultLoadMode),
  requiresConfirmation: rows.filter((row) => row.requiresConfirmation).length,
  weightedRepDefaults: rows.filter((row) => row.loadClass === 'external-load'
    && row.defaultShape === 'reps' && row.defaultLoadMode === 'weighted').length,
  bandedDefaults: rows.filter((row) => row.defaultLoadMode === 'banded').length,
  assisted: rows.filter((row) => row.loadClass === 'assisted-bodyweight').length,
  weightedBodyweight: rows.filter((row) => row.loadClass === 'weighted-bodyweight').length,
  bodyweight: rows.filter((row) => row.loadClass === 'bodyweight-only').length,
  timedHolds: rows.filter((row) => row.primaryCategory === 'timed-hold').length,
  loadedCarries: rows.filter((row) => row.primaryCategory === 'loaded-carry').length,
  independentLeftRightCapable: rows.filter((row) => row.tags.includes('independent-left-right')).length,
  dumbbellPairCount: rows.filter((row) => row.primaryCategory === 'paired-dumbbells-per-implement').length,
  dumbbellSingleCount: rows.filter((row) => row.primaryCategory === 'single-dumbbell').length,
  dumbbellUnilateralCount: rows.filter((row) => row.primaryCategory === 'unilateral-dumbbell').length,
  dumbbellAlternatingCount: rows.filter((row) => row.primaryCategory === 'alternating-repetitions').length,
  formerlyZeroBugRuleDerived: rows.filter((row) => row.modelSource === 'catalogue-rule' && row.loadClass === 'external-load').length,
  formerlyZeroBugRepetitionRuleDerived: rows.filter((row) => row.modelSource === 'catalogue-rule'
    && row.loadClass === 'external-load' && row.defaultShape === 'reps').length,
  legacyExternalRepetitionRequiringConfirmation: EXERCISES.filter((entry) => {
    const model = catalogueLoadModel(entry.id);
    if (model.modelSource !== 'catalogue-rule') return false;
    const equipment = Array.isArray(entry.equipment) ? entry.equipment : [];
    const bodyweight = entry.bodyweight === true || equipment.includes('bodyweight');
    return !bodyweight && entry.movement !== 'carry';
  }).length,
  categoryLabels: Object.fromEntries(Object.keys(countBy((row) => row.primaryCategory))
    .map((key) => [key, classificationLabel(key)])),
};

mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'exercise-load-classification.json'), `${JSON.stringify({
  generatedBy: summary.generatedBy,
  total: summary.total,
  summary,
  rows,
}, null, 2)}\n`);

const md = [];
md.push('# Exercise load classification — 0.40.1 catalogue audit');
md.push('');
md.push(`Generated deterministically by \`scripts/generate-load-classification.mjs\` from all **${summary.total}** catalogue entries (${summary.core} reviewed core + ${summary.imported} imported). Synthetic/public catalogue metadata only; no athlete data.`);
md.push('');
md.push('## Primary convention categories');
md.push('');
md.push('| Category | Count |');
md.push('|---|---:|');
for (const [key, count] of Object.entries(summary.categories)) md.push(`| ${summary.categoryLabels[key]} (\`${key}\`) | ${count} |`);
md.push('');
md.push('## Model and safety counts');
md.push('');
md.push('| Fact | Count |');
md.push('|---|---:|');
md.push(`| Reviewed core (\`core-reviewed\`) | ${summary.models['core-reviewed'] || 0} |`);
md.push(`| Hand-reviewed imported overrides (\`reviewed-override\`) | ${summary.models['reviewed-override'] || 0} |`);
md.push(`| Deterministic catalogue rules (\`catalogue-rule\`) | ${summary.models['catalogue-rule'] || 0} |`);
md.push(`| Explicitly prompted ambiguous entries (\`requiresConfirmation\`) | ${summary.requiresConfirmation} |`);
md.push(`| Legitimate weighted repetition defaults | ${summary.weightedRepDefaults} |`);
md.push(`| Resistance-band defaults (banded, never fabricated external tonnage) | ${summary.bandedDefaults} |`);
md.push(`| Bodyweight-only | ${summary.bodyweight} |`);
md.push(`| Bodyweight + added load | ${summary.weightedBodyweight} |`);
md.push(`| Assisted bodyweight | ${summary.assisted} |`);
md.push(`| Timed holds | ${summary.timedHolds} |`);
md.push(`| Loaded carries | ${summary.loadedCarries} |`);
md.push(`| Independent L/R capable | ${summary.independentLeftRightCapable} |`);
md.push(`| Paired dumbbells per implement | ${summary.dumbbellPairCount} |`);
md.push(`| Single dumbbell | ${summary.dumbbellSingleCount} |`);
md.push(`| Unilateral dumbbell | ${summary.dumbbellUnilateralCount} |`);
md.push(`| Alternating repetitions | ${summary.dumbbellAlternatingCount} |`);
md.push(`| Rule-derived external entries repaired from the old zero-snapshot path | ${summary.formerlyZeroBugRuleDerived} |`);
md.push(`| Legacy zero-snapshot external repetition entries (old requiresConfirmation path) | ${summary.legacyExternalRepetitionRequiringConfirmation} |`);
md.push(`| Rule-derived external repetition entries repaired | ${summary.formerlyZeroBugRepetitionRuleDerived} |`);
md.push('');
md.push('## Remediation');
md.push('');
md.push('Before 0.40.1, metadata-only external entries with `requiresConfirmation: true` were stamped with `implementsMovedPerRep: 0`, silently zeroing legitimate weighted work. 0.40.1 replaces that fallback with deterministic reviewed/rule conventions, calculates the conservative convention immediately where metadata is enough, defaults resistance-band-only entries to banded mode (separate band work, no fabricated external tonnage), and still exposes the accessible exercise settings convention selector for any override or ambiguous entry. Every row above records its category, tags and resolved metadata in the companion JSON.');
md.push('');
writeFileSync(path.join(outDir, 'LOAD-CLASSIFICATION.md'), md.join('\n'));

console.log(JSON.stringify({
  outDir: path.relative(ROOT, outDir),
  total: summary.total,
  categories: summary.categories,
  models: summary.models,
  weightedRepDefaults: summary.weightedRepDefaults,
  bandedDefaults: summary.bandedDefaults,
  requiresConfirmation: summary.requiresConfirmation,
  formerlyZeroBugRepetitionRuleDerived: summary.formerlyZeroBugRepetitionRuleDerived,
}, null, 2));
