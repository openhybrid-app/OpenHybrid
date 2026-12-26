// =============================================================================
// 0.41.1 — reproducible golden volume evidence for ordinary + canonical flows
// Writes deterministic synthetic JSON only. No real athlete data.
// =============================================================================
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';
import { setCompletedReps } from '../js/set-utils.js';
import { accountStrengthSet, accountStrengthSets } from '../js/workout/volume-accounting.js';
import { buildVolumeBreakdownModel } from '../js/workout/volume-breakdown.js';
import { buildSessionRecap } from '../js/session-recap.js';
import {
  buildSavedWorkoutDraft, commitSavedWorkoutDraft, previewSavedWorkoutCorrection,
} from '../js/workout/edit-saved.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function baseState() {
  return {
    settings: {
      sex: 'male', weightUnit: 'kg', distanceUnit: 'km', exercisePrefs: {},
      equipmentProfiles: [], activeEquipmentProfileId: null,
      activeWorkoutNotification: false,
    },
    weeks: {}, exerciseStats: {}, activityTitles: {}, activityRecordings: {},
  };
}

function benchAndAccessories(state) {
  return {
    bench1: stampCompletedSet({ w: '100', r: '5', c: true }, 'Barbell Bench Press', state),
    bench2: stampCompletedSet({ w: '100', r: '4', c: true }, 'Barbell Bench Press', state),
    warm: stampCompletedSet({ w: '60', r: '8', c: true, type: 'W' }, 'Barbell Bench Press', state),
    db: stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell Bench Press', state),
    squat: stampCompletedSet({ w: '112.5', r: '5', c: true }, 'Barbell Back Squat', state),
  };
}

function canonicalStructuredDay(state) {
  const base = benchAndAccessories(state);
  const lungeConv = catalogueLoadModel('og_3339');
  const lungeDrop = stampCompletedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
    loadModel: lungeConv, loadConvention: lungeConv, c: true,
    segments: [
      { kind: 'drop', w: '20', r: '10', c: true },
      { kind: 'drop', w: '15', r: '8', c: true },
    ],
  }, 'Dumbbell One Arm Lunge', state);
  return {
    lifts: {
      'Barbell Bench Press': [base.warm, base.bench1, base.bench2],
      'Dumbbell Bench Press': [base.db],
      'Dumbbell One Arm Lunge': [lungeDrop],
      'Barbell Back Squat': [base.squat],
    },
    liftOrder: ['Barbell Bench Press', 'Dumbbell Bench Press', 'Dumbbell One Arm Lunge', 'Barbell Back Squat'],
  };
}

function ordinaryLiveDropDay(state) {
  const base = benchAndAccessories(state);
  const lunge = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell One Arm Lunge', state);
  const drop = stampCompletedSet({ w: '15', r: '8', c: true, type: 'D' }, 'Dumbbell One Arm Lunge', state);
  return {
    lifts: {
      'Barbell Bench Press': [base.warm, base.bench1, base.bench2],
      'Dumbbell Bench Press': [base.db],
      'Dumbbell One Arm Lunge': [lunge, drop],
      'Barbell Back Squat': [base.squat],
    },
    liftOrder: ['Barbell Bench Press', 'Dumbbell Bench Press', 'Dumbbell One Arm Lunge', 'Barbell Back Squat'],
  };
}

function summarise(lifts) {
  const all = Object.values(lifts).flat();
  const totals = accountStrengthSets(all);
  const perExercise = {};
  for (const [name, sets] of Object.entries(lifts)) {
    const account = accountStrengthSets(sets);
    perExercise[name] = {
      rows: sets.map((set) => {
        const entry = accountStrengthSet(set);
        return {
          kind: entry.kind,
          workingSets: entry.workingSet,
          workingVolumeKg: entry.workingVolumeKg,
          reps: entry.working ? setCompletedReps(set) : 0,
          warmupVolumeKg: entry.warmupVolumeKg,
          ...(entry.structured ? { structured: true, segments: entry.completedSegmentCount, segmentCount: entry.segmentCount } : {}),
        };
      }),
      workingSets: account.workingSets,
      workingVolumeKg: account.workingVolumeKg,
      workingReps: sets.filter((set) => accountStrengthSet(set).working).reduce((sum, set) => sum + setCompletedReps(set), 0),
      warmupSets: account.warmupSets,
      warmupVolumeKg: account.warmupVolumeKg,
    };
  }
  return {
    perExercise,
    totals: {
      workingVolumeKg: totals.workingVolumeKg,
      workingSets: totals.workingSets,
      workingReps: all.filter((set) => accountStrengthSet(set).working).reduce((sum, set) => sum + setCompletedReps(set), 0),
      warmupSets: totals.warmupSets,
      warmupVolumeKg: totals.warmupVolumeKg,
    },
  };
}

const stateA = baseState();
const dayA = ordinaryLiveDropDay(stateA);
const stateB = baseState();
const dayB = canonicalStructuredDay(stateB);

const structuredDrop = dayB.lifts['Dumbbell One Arm Lunge'][0];
const structuredEdited = structuredClone(structuredDrop);
structuredEdited.segments[1].r = '9';
const structuredRestored = structuredClone(structuredEdited);
structuredRestored.segments[1].r = '8';

const independent = (() => {
  const state = baseState();
  const both = stampCompletedSet({
    c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '8', c: true }, right: { w: '20', r: '8', c: true } },
  }, 'Bulgarian Split Squat', state);
  const partial = stampCompletedSet({
    c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '8', c: true }, right: { w: '20', r: '4', c: false } },
  }, 'Bulgarian Split Squat', state);
  const bothAccount = accountStrengthSet(both);
  const partialAccount = accountStrengthSet(partial);
  return {
    bothSides: { workingSets: bothAccount.workingSet, workingVolumeKg: bothAccount.workingVolumeKg, partialVolumeKg: bothAccount.partialVolumeKg },
    oneSideCompleted: { workingSets: partialAccount.workingSet, partial: partialAccount.partial, workingVolumeKg: partialAccount.workingVolumeKg, partialVolumeKg: partialAccount.partialVolumeKg },
    combinedTotals: accountStrengthSets([both, partial]),
  };
})();

const historicalEditing = (() => {
  const state = baseState();
  const day = canonicalStructuredDay(state);
  state.weeks = {
    '1': {
      dates: { mon: '2026-12-21' },
      lifts: { mon: JSON.parse(JSON.stringify(day.lifts)) },
      liftOrder: { mon: [...day.liftOrder] },
      notes: { mon: '' }, gymRpe: { mon: '' }, gymStats: { mon: {} }, bodyWeight: { mon: '' }, runs: {},
    },
  };
  const draft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  const baseline = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  draft.lifts['Barbell Back Squat'][0].r = '6';
  const squatEdit = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  draft.lifts['Barbell Back Squat'][0].r = '5';
  draft.lifts['Dumbbell One Arm Lunge'][0].segments[1].r = '9';
  const structuredEdit = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  const beforeCommitCopy = JSON.parse(JSON.stringify(state.weeks['1'].lifts.mon));
  commitSavedWorkoutDraft(state.weeks['1'], 'mon', draft);
  const committed = accountStrengthSets(Object.values(state.weeks['1'].lifts.mon).flat());
  return {
    baseline: baseline.before,
    squatRepEdit: { before: squatEdit.before, after: squatEdit.after },
    structuredSegmentEdit: { before: structuredEdit.before, after: structuredEdit.after },
    storedSegmentBeforeCommit: beforeCommitCopy['Dumbbell One Arm Lunge'][0].segments[1].r,
    committedStructuredSegment: state.weeks['1'].lifts.mon['Dumbbell One Arm Lunge'][0].segments[1].r,
    committedStructuredClass: state.weeks['1'].lifts.mon['Dumbbell One Arm Lunge'][0].class,
    committedTotals: { workingVolumeKg: committed.workingVolumeKg, workingSets: committed.workingSets },
  };
})();

const stateBreakdown = baseState();
stateBreakdown.weeks = { '1': { lifts: { mon: canonicalStructuredDay(stateBreakdown).lifts }, liftOrder: { mon: canonicalStructuredDay(stateBreakdown).liftOrder } } };
const breakdown = buildVolumeBreakdownModel(stateBreakdown, '1', 'mon');
const recap = buildSessionRecap(stateBreakdown, '1', 'mon', null, 'strength');

const report = {
  generatedBy: 'scripts/release-0411-accounting-evidence.mjs',
  note: 'Deterministic synthetic data. Stored rows are produced by the production stampCompletedSet/accountStrengthSets path.',
  ordinaryLiveDrop: {
    workflow: 'Ordinary live logging: 20 kg × 10/leg lunge row, then + Drop seeds a separate ordinary type-D row at 15 kg (25% lighter, rounded from the 20% target) × 8/leg.',
    stored: dayA,
    ...summarise(dayA.lifts),
  },
  canonicalStructured: {
    workflow: 'Canonical structured drop programming: one class=drop parent with two completed segments (20 kg × 10/leg, 15 kg × 8/leg).',
    stored: dayB,
    ...summarise(dayB.lifts),
  },
  structuredDropCheck: {
    expression: '20 kg × 10 per leg + 15 kg × 8 per leg',
    expectedVolumeKg: 640,
    storedVolumeKg: accountStrengthSet(structuredDrop).workingVolumeKg,
    workingSetEquivalent: accountStrengthSet(structuredDrop).workingSet,
    completedSegments: accountStrengthSet(structuredDrop).completedSegmentCount,
    reps: setCompletedReps(structuredDrop),
    editSecondSegmentTo9RepsKg: accountStrengthSet(structuredEdited).workingVolumeKg,
    restoredKg: accountStrengthSet(structuredRestored).workingVolumeKg,
  },
  independentSides: independent,
  historicalEditing,
  activeBreakdown: {
    totals: breakdown.totals,
    rows: breakdown.rows,
    totalReps: breakdown.totalReps,
  },
  recap: {
    tonnageDisplayRoundedKg: recap.tonnage,
    workingSets: recap.workingSets,
    totalReps: recap.totalReps,
    lifts: recap.lifts.map((lift) => ({
      name: lift.name, sets: lift.sets, structuredSets: lift.structuredSets,
      structuredSegments: lift.structuredSegments, volume: lift.volume,
    })),
  },
};
mkdirSync(path.join(ROOT, 'docs/release-0.41.1'), { recursive: true });
writeFileSync(path.join(ROOT, 'docs/release-0.41.1/golden-volume-evidence.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({
  ordinary: report.ordinaryLiveDrop.totals,
  canonical: report.canonicalStructured.totals,
  structuredDrop: report.structuredDropCheck,
  independent: report.independentSides,
  historical: report.historicalEditing,
}, null, 2));
