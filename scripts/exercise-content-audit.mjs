#!/usr/bin/env node
// Exercise technique/content coverage audit. Writes a JSON report when --out is
// supplied; otherwise prints a concise summary. No network or external data.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  EXERCISES, CORE_EXERCISES, EQUIPMENT, MOVEMENT_PATTERNS,
} from '../js/exercises/catalog.js';
import { getExerciseTechnique, techniqueCoverageReport, TECHNIQUE_CONTENT } from '../js/exercises/technique.js';
import { bundledProgramFrequency } from '../js/exercises/program-frequency.js';

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const report = techniqueCoverageReport(EXERCISES);
const byId = new Map(EXERCISES.map((item) => [item.id, item]));
const complete = EXERCISES.filter((item) => getExerciseTechnique(item.id).coverage === 'complete');
const reviewed = EXERCISES.filter((item) => item.instructions.length > 0);
const bundled = bundledProgramFrequency();

const grouped = (items, keyFn) => {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item) || 'other';
    if (!map.has(key)) map.set(key, { total: 0, complete: 0 });
    const row = map.get(key);
    row.total += 1;
    if (getExerciseTechnique(item.id).coverage === 'complete') row.complete += 1;
  }
  return [...map.entries()].map(([key, value]) => ({ key, ...value })).sort((a, b) => a.key.localeCompare(b.key));
};

const bundledIds = [...bundled.byId.keys()];
const commonIds = new Set([...reviewed.map((item) => item.id), ...bundledIds]);
const commonExercises = [...commonIds].map((id) => byId.get(id)).filter(Boolean);

const equipment = EQUIPMENT.map((key) => {
  const matching = EXERCISES.filter((item) => (item.equipment || []).includes(key));
  const reviewedMatching = reviewed.filter((item) => (item.equipment || []).includes(key));
  return {
    key,
    total: matching.length,
    reviewed: reviewedMatching.length,
    complete: matching.filter((item) => getExerciseTechnique(item.id).coverage === 'complete').length,
  };
});

const movements = MOVEMENT_PATTERNS.map((key) => {
  const matching = EXERCISES.filter((item) => item.movement === key);
  const reviewedMatching = reviewed.filter((item) => item.movement === key);
  return {
    key,
    total: matching.length,
    reviewed: reviewedMatching.length,
    complete: matching.filter((item) => getExerciseTechnique(item.id).coverage === 'complete').length,
  };
});

const full = {
  generatedAt: new Date().toISOString(),
  catalogue: {
    core: CORE_EXERCISES.length,
    reviewed: reviewed.length,
    total: EXERCISES.length,
  },
  summary: {
    complete: report.complete,
    partial: report.partial,
    unavailable: report.unavailable,
    pertotal: report.pertotal,
    reviewedComplete: reviewed.filter((item) => getExerciseTechnique(item.id).coverage === 'complete').length,
    reviewedTotal: reviewed.length,
    authoredEntries: Object.keys(TECHNIQUE_CONTENT).length,
  },
  bundledProgramme: {
    programs: bundled.programs,
    references: bundled.references,
    uniqueExercises: bundledIds.length,
    complete: bundledIds.filter((id) => getExerciseTechnique(id).coverage === 'complete').length,
    partial: bundledIds.filter((id) => getExerciseTechnique(id).coverage === 'partial').length,
    unavailable: bundledIds.filter((id) => getExerciseTechnique(id).coverage === 'unavailable').length,
  },
  commonMovement: {
    definition: 'Unique exercises used by bundled programmes plus reviewed core catalogue entries',
    uniqueExercises: commonExercises.length,
    complete: commonExercises.filter((item) => getExerciseTechnique(item.id).coverage === 'complete').length,
    partial: commonExercises.filter((item) => getExerciseTechnique(item.id).coverage === 'partial').length,
    byMovement: grouped(commonExercises, (item) => item.movement),
  },
  movements,
  equipment,
  reviewedGaps: report.gaps.filter((entry) => entry.reviewed),
  remainingGaps: {
    unavailableCount: report.unavailable,
    byCategory: grouped(EXERCISES.filter((item) => getExerciseTechnique(item.id).coverage === 'unavailable'), (item) => item.category),
    byMovement: grouped(EXERCISES.filter((item) => getExerciseTechnique(item.id).coverage === 'unavailable'), (item) => item.movement),
    sample: report.gaps.filter((entry) => !entry.reviewed).slice(0, 40),
  },
  // Kept for backwards compatibility with early 2.0 consumers.
  unavailableCount: report.unavailable,
  unavailableSample: report.gaps.filter((entry) => !entry.reviewed).slice(0, 40),
  completeImported: complete.filter((item) => !CORE_EXERCISES.some((core) => core.id === item.id)).map((item) => item.id),
};

if (outIndex >= 0 && args[outIndex + 1]) {
  const target = path.resolve(args[outIndex + 1]);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(full, null, 2)}\n`);
  console.log(`Exercise content audit written to ${target}`);
} else {
  console.log(`Exercises: ${full.catalogue.total} (${full.catalogue.core} core, ${full.catalogue.reviewed} reviewed)`);
  console.log(`Complete structured technique: ${report.complete}`);
  console.log(`Partial (reviewed instructions only): ${report.partial}`);
  console.log(`Unavailable (metadata only): ${report.unavailable}`);
  console.log(`Bundled programme exercises complete: ${full.bundledProgramme.complete}/${full.bundledProgramme.uniqueExercises}`);
}
