#!/usr/bin/env node
// Exercise load-metadata audit across the whole catalogue. Writes a
// machine-readable JSON report when --out is supplied. This is an audit only:
// it does not alter logger behaviour or completed-set snapshots.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXERCISES, CORE_EXERCISES } from '../js/exercises/catalog.js';
import { catalogueLoadModel, previewSetCalculation } from '../js/exercises/load-model.js';
import { classifyLoadEntry, classificationLabel } from '../js/exercises/load-classification.js';
import { getExerciseTechnique } from '../js/exercises/technique.js';
import { bundledProgramFrequency } from '../js/exercises/program-frequency.js';

/** Classify a resolved load model into one primary user-facing convention. */
export function classifyLoadModel(model) {
  if (model.requiresConfirmation) return 'unresolved';
  if (model.loadClass === 'assisted-bodyweight') return 'confirmed-assisted-bodyweight';
  if (model.loadClass === 'weighted-bodyweight') return 'confirmed-weighted-bodyweight';
  if (model.loadClass === 'bodyweight-only') {
    if (model.defaultShape === 'time') return 'timed';
    if (model.defaultShape === 'distance') return 'distance';
    return 'confirmed-bodyweight';
  }
  if (model.loadClass === 'external-load') {
    if (model.defaultShape === 'distance') return 'distance';
    if (model.defaultShape === 'time') return 'timed';
    if (model.weightEntryDefault === 'per-implement' || Number(model.implementsMovedPerRep) > 1) {
      return 'confirmed-external-per-hand';
    }
    if (Number(model.implementsMovedPerRep) === 1 && model.weightEntryDefault === 'combined') {
      return 'confirmed-external-combined';
    }
    return 'other-convention';
  }
  return 'other-convention';
}

export function loadConventions(model) {
  const tags = [];
  if (model.requiresConfirmation) tags.push('unresolved');
  if (model.loadClass === 'external-load') tags.push('external');
  if (model.loadClass === 'bodyweight-only') tags.push('bodyweight');
  if (model.loadClass === 'weighted-bodyweight') tags.push('weighted-bodyweight');
  if (model.loadClass === 'assisted-bodyweight') tags.push('assisted');
  if (model.loadClass === 'external-load' && model.weightEntryDefault === 'per-implement') tags.push('per-hand');
  if (model.weightEntryDefault === 'combined') tags.push('combined');
  
  if (model.defaultShape === 'time') tags.push('timed');
  if (model.defaultShape === 'distance') tags.push('distance');
  if (model.supportsAssistance) tags.push('supports-assistance');
  if (model.optionalAddedResistance) tags.push('optional-added-resistance');
  if (model.laterality && model.laterality !== 'bilateral') tags.push(`laterality-${model.laterality}`);
  return tags;
}

function simulateVolume(entry, model) {
  const base = { c: true };
  const set = model.defaultShape === 'time'
    ? { ...base, w: 20, sec: 30, mode: 'time' }
    : model.defaultShape === 'distance'
      ? { ...base, w: 20, dist: 20, mode: 'distance' }
      : { ...base, w: 20, r: 10 };
  return previewSetCalculation(set, entry.id, null);
}

export function buildLoadAudit(exercises = EXERCISES) {
  const bundled = bundledProgramFrequency();
  const rows = exercises.map((entry) => {
    const model = catalogueLoadModel(entry.id);
    const technique = getExerciseTechnique(entry.id);
    const calc = simulateVolume(entry, model);
    const validExternalResistance = model.loadClass === 'external-load';
    const externalVolumeKg = Number(calc.externalVolumeKg) || 0;
    const bandDefault = model.defaultLoadMode === 'banded';
    const classification = classifyLoadEntry(entry, model);
    const weightedRepDefault = validExternalResistance && model.defaultShape === 'reps' && !bandDefault;
    return {
      id: entry.id,
      name: entry.name,
      source: entry.sourceId ? 'imported' : 'core',
      category: entry.category,
      movement: entry.movement,
      equipment: entry.equipment || [],
      bundledProgramme: bundled.byId.has(entry.id),
      technique: technique.coverage,
      classification: classifyLoadModel(model),
      loadCategory: classification.category,
      loadCategoryLabel: classificationLabel(classification.category),
      loadTags: classification.tags,
      conventions: loadConventions(model),
      loadClass: model.loadClass,
      laterality: model.laterality || 'bilateral',
      implementsMovedPerRep: model.implementsMovedPerRep,
      weightEntryDefault: model.weightEntryDefault,
      defaultShape: model.defaultShape,
      defaultLoadMode: model.defaultLoadMode || (model.loadClass === 'external-load' ? 'weighted' : model.loadClass),
      e1rmPolicy: model.e1rmPolicy,
      modelSource: model.modelSource,
      requiresConfirmation: model.requiresConfirmation === true,
      zeroVolume: weightedRepDefault && externalVolumeKg === 0,
      timedExternalNoVolume: validExternalResistance && model.defaultShape === 'time' && externalVolumeKg === 0,
      zeroVolumeReason: !validExternalResistance ? 'not-external-load'
        : model.defaultShape === 'time' && externalVolumeKg === 0 ? 'timed-external-volume-not-applicable'
        : model.defaultShape === 'distance' && externalVolumeKg === 0 ? 'distance-external-volume-not-tonnage'
        : bandDefault ? 'banded-resistance-separate-from-tonnage'
        : externalVolumeKg === 0 ? 'unexpected-zero-volume' : 'ok',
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
  const conventionCounts = {};
  for (const row of rows) {
    for (const tag of row.conventions) conventionCounts[tag] = (conventionCounts[tag] || 0) + 1;
  }
  const zeroExternal = rows.filter((row) => row.zeroVolume);
  const common = rows.filter((row) => (row.technique === 'complete') || row.bundledProgramme);
  const core = rows.filter((row) => row.source === 'core');
  const commonLooking = (row) => row.source === 'imported'
    && /^(Barbell|Dumbbell|Cable|Machine|Smith|Kettlebell|EZ|Lever|Sled|Landmine|Trap Bar|Preacher|Hack|Leg Press|Lat Pulldown|Seated|Standing|Incline|Decline|Close Grip|Wide Grip|Reverse|Hammer|Concentration|Bulgarian|Pendlay|T-Bar|Glute Ham|Nordic|Calf|Hip Thrust|Pullover|Shrug|Upright Row|Face Pull|Skull|Farmer|Farmers|Sandbag)\b/i.test(row.name)
    && !/—|\bPov\b|V\.\s*\d|Form Check|Stability Ball|Bosu|Suspender|Yoga|Stretch|Twist|Jack|Pilates|Partner|Vibrate|Wall Slide|Mobility|Assisted|Ring|Battles|Battling|Strongman/i.test(row.name);
  const unresolvedCommonCandidates = zeroExternal.filter((row) => commonLooking(row));

  return {
    generatedAt: new Date().toISOString(),
    scope: {
      total: rows.length,
      core: CORE_EXERCISES.length,
      imported: rows.length - CORE_EXERCISES.length,
      note: 'Audit only. Existing logger calculation and snapshot policy are unchanged; Session 4 owns logger behaviour and downstream tests.',
    },
    summary: {
      total: rows.length,
      classifications: countBy((row) => row.classification),
      conventions: Object.fromEntries(Object.entries(conventionCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
      technique: {
        complete: rows.filter((row) => (row.technique === 'complete')).length,
        reviewedPartial: rows.filter((row) => row.technique.reviewed && !(row.technique === 'complete')).length,
        unavailable: rows.filter((row) => row.technique === 'unavailable').length,
      },
      loadCategories: countBy((row) => row.loadCategory),
      load: {
        confirmedExternal: rows.filter((row) => row.loadClass === 'external-load' && !row.requiresConfirmation).length,
        unresolvedExternal: rows.filter((row) => row.loadClass === 'external-load' && row.requiresConfirmation).length,
        bodyweight: rows.filter((row) => row.loadClass === 'bodyweight-only').length,
        weightedBodyweight: rows.filter((row) => row.loadClass === 'weighted-bodyweight').length,
        assisted: rows.filter((row) => row.loadClass === 'assisted-bodyweight').length,
        timed: rows.filter((row) => row.defaultShape === 'time').length,
        distance: rows.filter((row) => row.defaultShape === 'distance').length,
        bandedDefault: rows.filter((row) => row.defaultLoadMode === 'banded').length,
        recordsZeroVolumeExternal: zeroExternal.length,
        confirmedExternalZeroVolume: zeroExternal.filter((row) => !row.requiresConfirmation).length,
        unresolvedExternalZeroVolume: zeroExternal.filter((row) => row.requiresConfirmation).length,
        legitimateWeightedRepZeroVolume: zeroExternal.filter((row) => row.loadClass === 'external-load'
          && row.defaultShape === 'reps' && row.defaultLoadMode !== 'banded').length,
      },
    },
    findings: {
      core: {
        total: core.length,
        confirmedExternalZeroVolume: core.filter((row) => row.zeroVolume && !row.requiresConfirmation).length,
        unresolvedExternalZeroVolume: core.filter((row) => row.zeroVolume && row.requiresConfirmation).length,
      },
      commonReviewedOrProgramme: {
        total: common.length,
        confirmedExternalZeroVolume: common.filter((row) => row.zeroVolume && !row.requiresConfirmation).length,
        unresolvedExternalZeroVolume: common.filter((row) => row.zeroVolume && row.requiresConfirmation).length,
        unresolvedIds: common.filter((row) => row.requiresConfirmation).map((row) => row.id),
      },
      unresolvedVariableConventions: {
        count: zeroExternal.length,
        repsShape: zeroExternal.filter((row) => row.defaultShape === 'reps').length,
        distanceShape: zeroExternal.filter((row) => row.defaultShape === 'distance').length,
        note: 'All catalogue entries are classified deterministically. Legitimate weighted repetition entries calculate a conservative one-implement or reviewed convention immediately; ambiguity is surfaced in exercise settings, never by silently zeroing volume.',
      },
      remainingUnresolvedCommonCandidates: {
        count: unresolvedCommonCandidates.length,
        sample: unresolvedCommonCandidates.slice(0, 120).map((row) => ({ id: row.id, name: row.name, category: row.category, equipment: row.equipment })),
      },
      zeroVolumeExternalSample: zeroExternal.slice(0, 80).map((row) => ({
        id: row.id,
        name: row.name,
        technique: row.technique,
        reason: row.zeroVolumeReason,
      })),
    },
    rows,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const report = buildLoadAudit(EXERCISES);
  if (outIndex >= 0 && args[outIndex + 1]) {
    const target = path.resolve(args[outIndex + 1]);
    mkdirSync(path.dirname(target), { recursive: true });
    // Keep the summary readable while emitting one compact row per identity.
    const summary = { ...report, rows: undefined };
    delete summary.rows;
    const header = JSON.stringify(summary, null, 2).replace(/\n}$/, ',\n  "rows": [\n');
    const rowLines = report.rows.map((row) => {
      const { conventions: _conventions, ...compact } = row;
      return `    ${JSON.stringify(compact)}`;
    }).join(',\n');
    writeFileSync(target, `${header}${rowLines}\n  ]\n}\n`);
    console.log(`Exercise load audit written to ${target}`);
  }
  console.log(`Identities audited: ${report.summary.total}`);
  console.log(`Classifications: ${JSON.stringify(report.summary.classifications)}`);
  console.log(`External zero-volume risk: ${report.summary.load.recordsZeroVolumeExternal} (confirmed ${report.summary.load.confirmedExternalZeroVolume}, unresolved ${report.summary.load.unresolvedExternalZeroVolume})`);
}
