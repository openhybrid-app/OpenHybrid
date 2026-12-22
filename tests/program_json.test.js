// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlanFile, parsePlanFile, inspectPlanFile, createImportedProgram, planFilename, findDuplicatePrograms, planImportPreviewLines, planFingerprint } from '../js/programs/program-json.js';

const plan = {
  name: 'Test Block',
  totalWeeks: 4,
  days: {
    mon: { title: 'Push', lifts: ['Bench Press'], runs: 'Rest' },
    tue: { title: 'Rest', lifts: [], runs: 'Rest' },
    wed: { title: 'Pull', lifts: ['Barbell Row'], runs: 'Rest' },
  },
  weeklyVolModifiers: { 1: { sets: 4, reps: 6, intensityLabel: 'Build' } },
};

test('a plan round-trips through the JSON file', () => {
  const file = buildPlanFile(plan);
  assert.equal(file.format, 'openhybrid-plan');
  const parsed = parsePlanFile(JSON.stringify(file));
  assert.equal(parsed.name, 'Test Block');
  assert.equal(parsed.totalWeeks, 4);
  assert.deepEqual(parsed.days.mon.lifts, ['Bench Press']);
  assert.equal(parsed.days.tue.title, 'Rest');
  assert.equal(parsed.weeklyVolModifiers['4'].sets, 3);
  assert.equal(parsed.weeklyVolModifiers['1'].intensityLabel, 'Build');
});

test('import creates a fresh custom id and never claims a source program', () => {
  const parsed = parsePlanFile(JSON.stringify({ plan }));
  const imported = createImportedProgram(parsed, ['prog_import_fixed']);
  assert.match(imported.id, /^prog_import_/);
  assert.equal(imported.id === 'prog_import_fixed', false);
  assert.equal(imported.sourceProgramId, null);
  assert.equal(imported.days.mon.lifts[0], 'Bench Press');
});

test('per-exercise targets round-trip and are bounded', () => {
  const withTargets = {
    ...plan,
    days: { ...plan.days, mon: { ...plan.days.mon, lifts: ['Bench Press', 'Barbell Row'] } },
    prescriptions: {
      mon: {
        'Bench Press': { sets: 4, reps: '6-8', restSec: 150, weight: 80 },
        'Ghost Lift': { sets: 3, reps: '10' },          // not on the day → dropped
        'Barbell Row': { sets: 99, reps: ' 12 ', restSec: 5000, weight: 9999 },
      },
      wed: { 'Barbell Row': { sets: 3, reps: '10' } },
    },
  };
  const parsed = parsePlanFile(JSON.stringify(buildPlanFile(withTargets)));
  assert.deepEqual(parsed.prescriptions.mon['Bench Press'], { sets: 4, reps: '6-8', restSec: 150, weight: 80 });
  assert.equal(parsed.prescriptions.mon['Ghost Lift'], undefined, 'an orphan target is dropped');
  assert.deepEqual(parsed.prescriptions.mon['Barbell Row'], { sets: 20, reps: '12', restSec: 900, weight: 500 });
  assert.deepEqual(parsed.prescriptions.wed, { 'Barbell Row': { sets: 3, reps: '10' } });
});

test('an old plan file without targets imports cleanly', () => {
  const parsed = parsePlanFile(JSON.stringify({ plan }));
  assert.equal(parsed.prescriptions, undefined);
});

test('bad or empty plans are rejected', () => {
  assert.throws(() => parsePlanFile('not json'), /valid JSON/);
  assert.throws(() => parsePlanFile(JSON.stringify({ format: 'something-else' })), /not an openHybrid plan/);
  assert.throws(() => parsePlanFile(JSON.stringify({ plan: { name: 'Empty', days: {} } })), /no training days/);
  assert.throws(() => parsePlanFile(JSON.stringify({ plan: { days: plan.days } })), /no name/);
});

test('a filename is safe and readable', () => {
  assert.equal(planFilename({ name: 'My Plan: 5×5!' }), 'my-plan-5-5.json');
});

test('inspectPlanFile reports no adjustments for a clean v1 round-trip and preserves the plan', () => {
  const file = buildPlanFile({
    ...plan,
    days: { ...plan.days, mon: { ...plan.days.mon, lifts: ['Bench Press', 'Barbell Row'] } },
    prescriptions: { mon: { 'Bench Press': { sets: 4, reps: '6-8', restSec: 150, weight: 80, targetRirMin: 1, targetRirMax: 2 } } },
  });
  const clean = inspectPlanFile(JSON.stringify(file));
  assert.equal(clean.adjustmentCount, 0);
  assert.deepEqual(clean.adjustments, []);
  assert.equal(clean.adjustmentsTruncated, false);
  assert.deepEqual(clean.plan, parsePlanFile(JSON.stringify(file)));
  assert.deepEqual(clean.plan, file.plan);
});

test('inspectPlanFile reports original→used and reasons for every clamp/drop/coercion', () => {
  const dirty = {
    ...plan,
    name: '  Dirty Block  ',
    totalWeeks: 200,
    extra: 'unsupported',
    progressionStyle: 'mystery',
    days: {
      ...plan.days,
      mon: { title: 'Push', lifts: ['Bench Press', '__proto__', ''], runs: 'Rest' },
      tue: { title: 5, lifts: [] },
    },
    prescriptions: {
      mon: {
        'Bench Press': { sets: 99, reps: '  12 ', restSec: 5000, weight: 9999, targetRirMin: 9, targetRirMax: 1 },
        'Ghost Lift': { sets: 3, reps: '10' },
      },
    },
    weeklyVolModifiers: {
      1: { sets: 4, reps: 6, intensityLabel: 5, deload: 'yes' },
      120: { sets: 3 },
      bad: { sets: 3 },
    },
  };
  const result = inspectPlanFile(JSON.stringify({ format: 'openhybrid-plan', version: 1, exportedAt: 'x', plan: dirty, extraEnvelope: 1 }));
  const byPath = Object.fromEntries(result.adjustments.map((entry) => [entry.path, entry]));
  assert.equal(result.plan.name, 'Dirty Block');
  assert.equal(result.plan.totalWeeks, 104);
  assert.equal(result.plan.days.mon.lifts.length, 1);
  assert.equal(result.plan.days.mon.lifts[0], 'Bench Press');
  assert.equal(result.plan.prescriptions.mon['Ghost Lift'], undefined);
  assert.deepEqual(result.plan.prescriptions.mon['Bench Press'], { sets: 20, reps: '12', restSec: 900, weight: 500 });
  assert.equal(byPath['name'].original, '  Dirty Block  ');
  assert.equal(byPath['name'].used, 'Dirty Block');
  assert.match(byPath['name'].reason, /trimmed/);
  assert.equal(byPath['totalWeeks'].original, 200);
  assert.equal(byPath['totalWeeks'].used, 104);
  assert.match(byPath['totalWeeks'].reason, /maximum of 104 weeks/);
  assert.match(byPath['file.extraEnvelope'].reason, /unsupported field ignored/);
  assert.match(byPath['plan.extra'].reason, /unsupported field ignored/);
  assert.match(byPath['days.mon.lifts'].reason, /invalid, empty or unsafe exercise names omitted/);
  assert.equal(byPath['prescriptions.mon.Bench Press.sets'].original, 99);
  assert.equal(byPath['prescriptions.mon.Bench Press.sets'].used, 20);
  assert.equal(byPath['prescriptions.mon.Bench Press.reps'].used, '12');
  assert.equal(byPath['prescriptions.mon.Bench Press.restSec'].used, 900);
  assert.equal(byPath['prescriptions.mon.Bench Press.weight'].used, 500);
  assert.equal(byPath['prescriptions.mon.Bench Press.effort'].used, null);
  assert.match(byPath['prescriptions.mon.Bench Press.effort'].reason, /invalid effort target/);
  assert.match(byPath['prescriptions.mon.Ghost Lift'].reason, /exercise is not on this day/);
  assert.equal(byPath['progressionStyle'].used, null);
  assert.equal(byPath['weeklyVolModifiers.1.intensityLabel'].used, '');
  assert.equal(byPath['weeklyVolModifiers.1.deload'].used, true);
  assert.match(byPath['weeklyVolModifiers.120'].reason, /outside totalWeeks/);
  assert.match(byPath['weeklyVolModifiers.bad'].reason, /invalid week key/);
  assert.equal(result.adjustmentCount, result.adjustments.length);
});

test('plan preview shows the summary, original→used adjustments and nothing saved until confirm', () => {
  const dirty = inspectPlanFile(JSON.stringify({
    format: 'openhybrid-plan', version: 1, plan: {
      ...plan,
      prescriptions: { mon: { 'Bench Press': { sets: 99, reps: '8' } } },
      extra: true,
    },
  }));
  const preview = planImportPreviewLines(dirty.plan, dirty, []).join('\n');
  assert.match(preview, /Test Block · 4 weeks · 2 training days/);
  assert.match(preview, /normalization adjustment/);
  assert.match(preview, /prescriptions\.mon\.Bench Press\.sets: 99 → 20 — sets rounded\/clamped to 1–20/);
  assert.match(preview, /plan\.extra: true → \(none\) — unsupported field ignored/);
  assert.match(preview, /Nothing is saved until you confirm\./);
  const clean = inspectPlanFile(JSON.stringify({ plan }));
  const cleanPreview = planImportPreviewLines(clean.plan, clean, []).join('\n');
  assert.match(cleanPreview, /No normalization changes are needed\./);
});

test('duplicate fingerprints match normalized plan content and preview names the existing plan', () => {
  const parsed = inspectPlanFile(JSON.stringify({ plan })).plan;
  const fingerprint = planFingerprint(parsed);
  assert.match(fingerprint, /^plan-[0-9a-f]{8}$/);
  const duplicates = findDuplicatePrograms(parsed, [
    { id: 'prog_existing', ...parsed, importedAt: 'yesterday' },
    { id: 'prog_other', ...plan, name: 'Other', days: { ...plan.days, mon: { ...plan.days.mon, lifts: ['Squat'] } } },
  ]);
  assert.deepEqual(duplicates, [{ id: 'prog_existing', name: 'Test Block' }]);
  const preview = planImportPreviewLines(parsed, { adjustments: [], adjustmentCount: 0 }, duplicates).join('\n');
  assert.match(preview, /Duplicate warning: "Test Block" already matches this plan content/);
  assert.match(preview, /Choose Import another copy to add a second copy/);
  assert.deepEqual(findDuplicatePrograms(parsed, []), []);
});
