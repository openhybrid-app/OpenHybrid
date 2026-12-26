// @ts-check
// =============================================================================
// VOLUME BREAKDOWN (js/workout/volume-breakdown.js)
//
// Interactive per-exercise explanation of the active session's working
// volume. Pure model reads the same canonical accounting owner as the cockpit
// header and Finish review; this module never derives a second tonnage rule.
// Warm-ups, assistance/body mass and partial-side work stay explicitly
// separated instead of inflating working volume.
// =============================================================================
import { accountStrengthSet, accountStrengthSets } from './volume-accounting.js';
import { setCompletedReps } from '../set-utils.js';
import { openFeatureSheet } from '../ui/feature-sheet.js';
import { formatVolumeKg, volumeExplanationHTML } from './volume-explanation.js';

const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;

/**
 * Build the per-exercise working-volume model for one day.
 * @param {any} state
 * @param {string} weekKey
 * @param {string} day
 * @param {{ liftNames?: string[] }} [options]
 */
export function buildVolumeBreakdownModel(state, weekKey, day, options = {}) {
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const week = state?.weeks?.[weekKey] || {};
  const lifts = week?.lifts?.[day] || {};
  const order = Array.isArray(options.liftNames) && options.liftNames.length
    ? options.liftNames.filter((name) => Array.isArray(lifts[name]))
    : [
      ...(Array.isArray(week?.liftOrder?.[day]) ? week.liftOrder[day].filter((name) => Array.isArray(lifts[name])) : []),
      ...Object.keys(lifts).filter((name) => Array.isArray(lifts[name]) && !(week?.liftOrder?.[day] || []).includes(name)),
    ];
  const seen = new Set();
  const names = [];
  for (const name of order) {
    if (seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  const rows = [];
  const totals = accountStrengthSets([]);
  let totalReps = 0;
  for (const liftName of names) {
    const sets = lifts[liftName] || [];
    const account = accountStrengthSets(sets);
    let reps = 0;
    let structuredSets = 0;
    let structuredSegments = 0;
    for (const set of sets) {
      if (!set || typeof set !== 'object') continue;
      const entry = accountStrengthSet(set);
      if (!entry.working) continue;
      reps += setCompletedReps(set);
      if (entry.structured === true) {
        structuredSets += 1;
        structuredSegments += Number(entry.segmentCount) || 0;
      }
    }
    if (account.workingSets + account.partialSets + account.warmupSets === 0) continue;
    rows.push({
      liftName,
      workingSets: account.workingSets,
      partialSets: account.partialSets,
      warmupSets: account.warmupSets,
      structuredSets,
      structuredSegments,
      workingVolumeKg: round1(account.workingVolumeKg),
      partialVolumeKg: round1(account.partialVolumeKg),
      warmupVolumeKg: round1(account.warmupVolumeKg),
      totalReps: reps,
    });
    totals.workingSets += account.workingSets;
    totals.partialSets += account.partialSets;
    totals.warmupSets += account.warmupSets;
    totals.structuredWorkingSets = (Number(totals.structuredWorkingSets) || 0) + structuredSets;
    totals.workingVolumeKg += account.workingVolumeKg;
    totals.partialVolumeKg += account.partialVolumeKg;
    totals.warmupVolumeKg += account.warmupVolumeKg;
    totalReps += reps;
  }
  return {
    unit,
    weekKey: String(weekKey || ''),
    day: String(day || ''),
    rows,
    totalReps,
    totals: {
      ...totals,
      workingVolumeKg: round1(totals.workingVolumeKg),
      partialVolumeKg: round1(totals.partialVolumeKg),
      warmupVolumeKg: round1(totals.warmupVolumeKg),
    },
    hasWork: rows.length > 0,
  };
}

export function formatBreakdownVolume(kg, unit) {
  return formatVolumeKg(kg, unit);
}

/** Sheet body shared by production and tests. */
export function volumeBreakdownHTML(model, options = {}) {
  return volumeExplanationHTML(model, options);
}

/**
 * Open the live volume breakdown sheet. Tapping an exercise jumps to its card.
 * @param {{ state: any, weekKey: string, day: string, liftNames?: string[], onJump?: (liftName: string) => void }} options
 */
export function openVolumeBreakdownSheet(options) {
  const state = options?.state;
  if (!state) return null;
  const model = buildVolumeBreakdownModel(state, options.weekKey, options.day, { liftNames: options.liftNames });
  return openFeatureSheet({
    key: 'volume-breakdown',
    title: 'Volume breakdown',
    eyebrow: 'This session',
    intro: 'Working volume only — tap an exercise to return to its sets.',
    bodyHTML: volumeBreakdownHTML(model),
    onAction: (sheetAction, control, api) => {
      switch (sheetAction) {
        case 'jump': {
          const liftName = control.getAttribute('data-liftname') || '';
          api.close();
          if (liftName) options.onJump?.(liftName);
          break;
        }
        default: break;
      }
    },
  });
}
