#!/usr/bin/env node
// Generate the deterministic 0.41.0 catalogue classification review.
// Usage: node scripts/generate-load-classification.mjs [--out-dir docs/release-0.41.0/classification]
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXERCISES } from '../js/exercises/catalog.js';
import { catalogueLoadModel, previewSetCalculation } from '../js/exercises/load-model.js';
import { classifyLoadEntry, classificationLabel } from '../js/exercises/load-classification.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outArg = args.indexOf('--out-dir');
const outDir = path.resolve(ROOT, outArg >= 0 && args[outArg + 1] ? args[outArg + 1] : 'docs/release-0.41.0/classification');

const ONE_ARM_RE = /\b(?:one|single)[\s-]?(?:arm|hand)\b/i;
const DYNAMIC_PLANK_RE = /\b(?:plank|side bridge|side plank)\b/i;

function sampleInputFor(model) {
  if (model.defaultShape === 'time') return { c: true, w: model.loadClass === 'external-load' ? '20' : '', sec: '45', mode: 'time' };
  if (model.defaultShape === 'distance') return { c: true, w: model.loadClass === 'external-load' ? '20' : '', dist: '40', mode: 'distance' };
  if (model.loadClass === 'assisted-bodyweight') return { c: true, w: '', r: '10', mode: 'reps', loadMode: 'assisted', assistKg: '10' };
  if (model.loadClass === 'weighted-bodyweight') return { c: true, w: '20', r: '10', mode: 'reps', loadMode: 'weighted' };
  if (model.loadClass === 'bodyweight-only') return { c: true, w: '', r: '10', mode: 'reps', loadMode: 'bodyweight' };
  return { c: true, w: '20', r: '10', mode: 'reps' };
}

function expectedCalculation(entry, model) {
  const input = sampleInputFor(model);
  const calc = previewSetCalculation(input, entry.id, null);
  const inputLabel = calc.shape === 'time'
    ? '45 s'
    : calc.shape === 'distance'
      ? '40 m (20 kg carried)'
      : model.loadClass === 'weighted-bodyweight'
        ? '20 kg added × 10 reps'
        : model.loadClass === 'assisted-bodyweight'
          ? '10 reps with 10 kg assistance'
          : model.loadClass === 'bodyweight-only'
            ? '10 reps bodyweight'
            : '20 kg × 10 reps';
  return {
    sampleInput: inputLabel,
    sampleReps: calc.shape === 'reps' ? 10 : null,
    sampleDurationSec: calc.shape === 'time' ? 45 : null,
    sampleDistanceM: calc.shape === 'distance' ? 40 : null,
    shape: calc.shape,
    loadMode: calc.model?.loadMode || calc.loadMode || model.defaultLoadMode || 'weighted',
    volumeKg: calc.volumeKg || 0,
    workingSets: calc.workingSets || 0,
    bandVolumeKg: calc.bandVolumeKg || 0,
    totalReps: calc.totalReps || 0,
    e1rmEligible: calc.e1rm?.eligible === true,
    summary: calc.shape === 'time'
      ? '45 s hold → 0 kg external tonnage (time work)'
      : calc.shape === 'distance'
        ? '40 m carry → 0 kg repetition tonnage (distance work)'
        : model.loadClass === 'external-load' && (calc.model?.loadMode || calc.loadMode) === 'banded'
          ? `20 × 10 banded → 0 kg external tonnage; band ${calc.bandVolumeKg || 0}`
          : model.loadClass === 'assisted-bodyweight'
            ? '10 reps assisted → 0 kg external tonnage'
            : model.loadClass === 'bodyweight-only'
              ? '10 reps bodyweight → 0 kg external tonnage'
              : `${inputLabel} → ${calc.volumeKg || 0} kg`,
  };
}

const rows = EXERCISES.map((entry) => {
  const model = catalogueLoadModel(entry.id);
  const classification = classifyLoadEntry(entry, model);
  const equipment = Array.isArray(entry.equipment) ? entry.equipment : [];
  const expected = expectedCalculation(entry, model);
  const confidence = model.modelSource === 'reviewed-override' || model.modelSource === 'core-reviewed'
    ? 'reviewed-high'
    : model.requiresConfirmation === true
      ? 'needs-confirmation'
      : model.modelSource === 'catalogue-rule'
        ? 'rule-high'
        : 'fallback-review';
  const exceptionReasons = [];
  if (model.modelSource === 'reviewed-override') exceptionReasons.push('reviewed-override');
  if (model.requiresConfirmation === true) exceptionReasons.push('requires-confirmation');
  if (ONE_ARM_RE.test(entry.name)) exceptionReasons.push('one-arm-or-single-hand');
  if (classification.category === 'single-dumbbell' || (equipment.includes('dumbbells') && model.implementsMovedPerRep === 1)) {
    exceptionReasons.push('single-implement-dumbbell');
  }
  if (classification.laterality !== 'bilateral') exceptionReasons.push(`${classification.laterality}-sides`);
  if (equipment.includes('kettlebells')) exceptionReasons.push('kettlebell-family');
  if (classification.defaultLoadMode === 'banded') exceptionReasons.push('banded-mode');
  if (classification.loadClass === 'assisted-bodyweight') exceptionReasons.push('assisted-bodyweight');
  if (classification.loadClass === 'weighted-bodyweight') exceptionReasons.push('weighted-bodyweight');
  if (classification.shape !== 'reps') exceptionReasons.push(`${classification.shape}-shape`);
  if (classification.category === 'plate-loaded-machine') exceptionReasons.push('plate-loaded-machine');
  if (equipment.includes('other') && classification.loadClass === 'bodyweight-only') exceptionReasons.push('support-equipment-bodyweight');
  if (DYNAMIC_PLANK_RE.test(entry.name) && classification.shape === 'reps') exceptionReasons.push('dynamic-plank-reps');
  return {
    id: entry.id,
    name: entry.name,
    source: entry.sourceId ? 'imported' : 'core',
    equipment,
    movement: entry.movement,
    category: entry.category,
    primaryCategory: classification.category,
    primaryCategoryLabel: classificationLabel(classification.category),
    classification,
    tags: classification.tags,
    loadClass: model.loadClass,
    laterality: classification.laterality,
    sideStructure: classification.sideStructure,
    sideLogging: classification.sideLogging,
    sidesPerformed: classification.sidesPerformed,
    independentSideCompletion: classification.independentSideCompletion,
    implementsMovedPerRep: model.implementsMovedPerRep,
    weightEntryDefault: model.weightEntryDefault,
    repEntryDefault: model.repEntryDefault,
    sideUnit: model.sideUnit ?? null,
    defaultShape: model.defaultShape,
    defaultLoadMode: classification.defaultLoadMode,
    optionalAddedResistance: model.optionalAddedResistance === true,
    supportsAssistance: model.supportsAssistance === true,
    externalLoadEligible: classification.externalLoadEligible,
    e1rmPolicy: model.e1rmPolicy,
    e1rmEligibleByDefault: classification.e1rmEligibleByDefault,
    modelSource: model.modelSource,
    classificationSource: model.modelSource,
    confidence,
    requiresConfirmation: model.requiresConfirmation === true,
    remainingAmbiguity: model.requiresConfirmation === true
      ? (model.requiresConfirmationReason || 'explicit confirmation required')
      : '',
    exceptionReasons,
    expectedCalculation: expected,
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

const legacyExternalRepetitionCount = EXERCISES.filter((entry) => {
  const model = catalogueLoadModel(entry.id);
  if (model.modelSource !== 'catalogue-rule') return false;
  const equipment = Array.isArray(entry.equipment) ? entry.equipment : [];
  const bodyweight = entry.bodyweight === true || equipment.includes('bodyweight');
  return !bodyweight && entry.movement !== 'carry';
}).length;

const exceptions = rows.filter((row) => row.exceptionReasons.length > 0);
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
  exceptionRows: exceptions.length,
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
  legacyExternalRepetitionRequiringConfirmation: legacyExternalRepetitionCount,
  weightedRepetitionZeroDefaults: rows.filter((row) => row.loadClass === 'external-load'
    && row.defaultShape === 'reps' && row.defaultLoadMode !== 'banded'
    && row.expectedCalculation.volumeKg <= 0).length,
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
writeFileSync(path.join(outDir, 'load-classification-exceptions.json'), `${JSON.stringify({
  generatedBy: summary.generatedBy,
  total: summary.total,
  exceptionCount: exceptions.length,
  summary: {
    requiresConfirmation: summary.requiresConfirmation,
    exceptionReasons: countBy((row) => row.exceptionReasons.join('+') || 'none'),
  },
  exceptions,
}, null, 2)}\n`);

const esc = (value) => String(value == null ? '' : value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const md = [];
md.push('# Catalogue load classification review — 0.41.0');
md.push('');
md.push(`Generated deterministically by \`scripts/generate-load-classification.mjs\` from all **${summary.total}** catalogue entries (${summary.core} reviewed core + ${summary.imported} imported). Synthetic/public catalogue metadata only; no athlete data.`);
md.push('');
md.push('This review separates physical implements moved, weight-entry convention, rep-entry convention, sides performed, independent-side completion, external-load eligibility and PR/e1RM policy. It never treats unilateral movement as automatically one implement, or dumbbell equipment as automatically two implements.');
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
md.push(`| Explicit confirmation prompts (\`requiresConfirmation\`) | ${summary.requiresConfirmation} |`);
md.push(`| Exception-register rows | ${summary.exceptionRows} |`);
md.push(`| Legitimate weighted repetition defaults | ${summary.weightedRepDefaults} |`);
md.push(`| Resistance-band defaults (banded, no fabricated external tonnage) | ${summary.bandedDefaults} |`);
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
md.push(`| Rule-derived external entries | ${summary.formerlyZeroBugRuleDerived} |`);
md.push(`| Rule-derived external repetition entries | ${summary.formerlyZeroBugRepetitionRuleDerived} |`);
md.push(`| Legacy metadata-only external repetition count | ${summary.legacyExternalRepetitionRequiringConfirmation} |`);
md.push(`| Weighted repetition defaults that calculate zero | ${summary.weightedRepetitionZeroDefaults} |`);
md.push('');
md.push('## Convention-family golden calculations');
md.push('');
md.push('| Family | Representative calculation |');
md.push('|---|---|');
md.push('| Barbell / EZ bar combined | 20 kg × 10 reps × 1 implement = 200 kg |');
md.push('| Paired dumbbells per hand | 20 kg per hand × 2 implements × 10 reps = 400 kg |');
md.push('| Single dumbbell (goblet/pullover/one-arm) | 20 kg × 1 implement × 10 (× 2 sides when per-side) = 200 / 400 kg |');
md.push('| Unilateral paired dumbbells | 20 kg per hand × 2 implements × 10 reps per side × 2 sides = 800 kg |');
md.push('| Single-arm unilateral dumbbell | 20 kg × 1 implement × 10 reps per side × 2 sides = 400 kg |');
md.push('| Alternating one implement | 20 kg × 10 reps per side × 2 sides = 400 kg |');
md.push('| Alternating paired dumbbells | 20 kg per hand × 2 implements × 10 per side × 2 sides = 800 kg |');
md.push('| Kettlebell double / two-arm | 20 kg per kettlebell × 2 × 10 = 400 kg |');
md.push('| Single kettlebell | 20 kg × 1 × 10 = 200 kg |');
md.push('| Cable/machine/plate-loaded combined | 20 kg × 10 = 200 kg |');
md.push('| Banded resistance | 20 × 10 = 0 kg external tonnage; 200 band-resistance units tracked separately |');
md.push('| Bodyweight reps | 10 reps = 1 working set, 0 kg external tonnage |');
md.push('| Weighted bodyweight (added load) | 20 kg added × 10 = 200 kg (body mass excluded) |');
md.push('| Assisted bodyweight | 10 reps = 1 working set, 0 kg external tonnage |');
md.push('| Timed hold | 45 s = 1 working set, 0 kg repetition tonnage |');
md.push('| Distance carry | 40 m = 1 working set, 0 kg repetition tonnage |');
md.push('');
md.push('## Exception register');
md.push('');
md.push(`Machine-readable register: [\`load-classification-exceptions.json\`](load-classification-exceptions.json) — **${exceptions.length}** rows with one or more review flags. Flags: reviewed override, explicit confirmation, one-arm/single-hand, single-implement dumbbell, unilateral/alternating sides, kettlebell family, banded mode, assisted/weighted bodyweight, timed/distance shape, plate-loaded machine, support-equipment bodyweight, dynamic plank reps.`);
md.push('');
md.push('Rows needing explicit convention confirmation:');
md.push('');
for (const row of rows.filter((item) => item.requiresConfirmation)) {
  md.push(`- \`${row.id}\` **${esc(row.name)}** — ${esc(row.primaryCategoryLabel)}; implements ${row.implementsMovedPerRep}; weight ${esc(row.weightEntryDefault)}; reps ${esc(row.repEntryDefault)}; source ${esc(row.classificationSource)}; ambiguity: ${esc(row.remainingAmbiguity)}`);
}
md.push('');
md.push('## Full classification review (all entries)');
md.push('');
md.push('| ID | Exercise | Classification | Impl. | Weight entry | Rep entry | Sides | Source & confidence | Expected calculation | Remaining ambiguity |');
md.push('|---|---|---|---:|---|---|---|---|---|---|');
for (const row of rows) {
  md.push(`| \`${esc(row.id)}\` | ${esc(row.name)} | ${esc(row.primaryCategoryLabel)} | ${row.implementsMovedPerRep} | ${esc(row.weightEntryDefault)} | ${esc(row.repEntryDefault)} | ${esc(`${row.laterality}/${row.sideStructure}; ${row.sidesPerformed}${row.independentSideCompletion ? '; independent completion' : ''}`)} | ${esc(row.classificationSource)}/${esc(row.confidence)} | ${esc(row.expectedCalculation.summary)} | ${esc(row.remainingAmbiguity || '—')} |`);
}
md.push('');
writeFileSync(path.join(outDir, 'LOAD-CLASSIFICATION-REVIEW.md'), md.join('\n'));

console.log(JSON.stringify({
  outDir: path.relative(ROOT, outDir),
  total: summary.total,
  categories: summary.categories,
  models: summary.models,
  requiresConfirmation: summary.requiresConfirmation,
  exceptionRows: summary.exceptionRows,
  weightedRepDefaults: summary.weightedRepDefaults,
  weightedRepetitionZeroDefaults: summary.weightedRepetitionZeroDefaults,
  legacyExternalRepetitionRequiringConfirmation: summary.legacyExternalRepetitionRequiringConfirmation,
}, null, 2));
