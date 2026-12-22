// ==========================================
// SHARE STUDIO MODEL TEST (tests/share_studio_model.test.js)
// buildShareStudioModel/formatShareSet read only the stored/calculated recap.
// These tests pin the display contract for legacy, versioned, bodyweight,
// timed, unilateral and independently logged rows, units and content toggles.
// Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildShareStudioModel, formatShareSet, shareSetSnapshot } from '../js/share/studio-model.js';
import { defaultShareStudioPrefs, normalizeShareStudioPrefs } from '../js/share/studio-prefs.js';

const SNAP = Object.freeze({
  version: 2,
  loadMode: 'weighted',
  loadClass: 'external-load',
  laterality: 'bilateral',
  sideStructure: 'paired',
  implementsMovedPerRep: 1,
  weightEntry: 'combined',
  repEntry: 'standard',
  sideUnit: null,
  e1rmPolicy: 'external',
  sideLogging: 'paired',
});

/** @param {Record<string, any>} over */
const calc = (over = {}) => ({ ...SNAP, ...over });
const versioned = (set, over) => ({ ...set, calcVersion: 2, calc: calc(over) });
const row = (set, index = 1, extra = {}) => ({
  shareSet: shareSetSnapshot(set), index, working: set.c === true, warmup: false, ...extra,
});

function recapOf(lifts, over = {}) {
  const entries = Object.entries(lifts).map(([name, rows]) => ({
    name,
    sets: rows.filter(({ set }) => set.c === true).length,
    setList: rows.map(({ set }, index) => row(set, index + 1)),
  }));
  return {
    empty: false, title: 'Upper A', dateISO: '2026-12-16',
    weightUnit: 'kg', distanceUnit: 'km',
    tonnage: 0, workingSets: entries.reduce((sum, lift) => sum + lift.sets, 0),
    duration: null, lifts: entries, muscleMap: null, prKinds: [],
    ...over,
  };
}

test('a versioned dumbbell pair keeps per-hand meaning, total reps and per-side e1RM labels', () => {
  const bss = versioned({ w: '20', r: '10', c: true }, {
    laterality: 'unilateral', implementsMovedPerRep: 2, weightEntry: 'per-implement',
    repEntry: 'per-side', sideUnit: 'leg', e1rmPolicy: 'per-side-external',
  });
  assert.equal(formatShareSet(bss, 'kg', 'km', 'Bulgarian Split Squat'), '20 kg each × 10/leg');

  const benchEach = versioned({ w: '20', r: '10', c: true }, { implementsMovedPerRep: 2, weightEntry: 'per-implement' });
  assert.equal(formatShareSet(benchEach, 'kg', 'km', 'Dumbbell Bench Press'), '20 kg each × 10');
  const benchTotal = versioned({ w: '40', r: '10', c: true }, { implementsMovedPerRep: 2, weightEntry: 'combined' });
  assert.equal(formatShareSet(benchTotal, 'kg', 'km', 'Dumbbell Bench Press'), '40 kg total × 10', 'combined entry must not be re-multiplied');

  const goblet = versioned({ w: '20', r: '10', c: true }, {});
  assert.equal(formatShareSet(goblet, 'kg', 'km', 'Goblet Squat'), '20 kg × 10');
});

test('a frozen snapshot, not today\u2019s name or defaults, controls the display', () => {
  // The row was recorded as a single-dumbbell goblet movement; even if the
  // exercise name suggests something else, the snapshot decides.
  const frozen = versioned({ w: '20', r: '10', c: true }, { implementsMovedPerRep: 1 });
  assert.equal(formatShareSet(frozen, 'kg', 'km', 'Dumbbell Bench Press'), '20 kg × 10');
});

test('legacy rows retain the published legacy meaning and labels', () => {
  assert.equal(formatShareSet({ w: '100', r: '5', c: true }, 'kg', 'km', 'Bench Press'), '100 kg × 5');
  assert.equal(formatShareSet({ w: '20', r: '10', c: true, basis: 'each' }, 'kg', 'km', 'Curl'), '20 kg each × 10');
  assert.equal(formatShareSet({ w: '', r: '12', c: true }, 'kg', 'km', 'Push-Up'), '12 reps');
  assert.equal(formatShareSet({ w: '0', r: '12', c: true }, 'kg', 'km', 'Reverse Crunch'), '12 reps', '0 kg is never printed for bodyweight work');
});

test('bodyweight, added resistance, assisted and timed shapes stay honest', () => {
  const bw = versioned({ w: '', r: '12', c: true }, {
    loadMode: 'bodyweight', loadClass: 'bodyweight-only', implementsMovedPerRep: 0,
    e1rmPolicy: 'suppress',
  });
  assert.equal(formatShareSet(bw, 'kg', 'km', 'Reverse Crunch'), '12 reps');

  const added = versioned({ w: '10', r: '5', c: true }, {
    loadMode: 'weighted', loadClass: 'weighted-bodyweight', implementsMovedPerRep: 0,
    optionalAddedResistance: true, e1rmPolicy: 'suppress',
  });
  assert.equal(formatShareSet(added, 'kg', 'km', 'Pull-Up'), 'BW + 10 kg × 5');

  const assisted = versioned({ w: '20', r: '8', c: true }, {
    loadMode: 'assisted', loadClass: 'assisted-bodyweight', implementsMovedPerRep: 0,
    optionalAddedResistance: false, e1rmPolicy: 'suppress',
  });
  assert.match(formatShareSet(assisted, 'kg', 'km', 'Assisted Pull-Up'), /^Assisted × 8/);

  const hold = versioned({ sec: '45', c: true, mode: 'time' }, {
    loadMode: 'bodyweight', loadClass: 'bodyweight-only', implementsMovedPerRep: 0, e1rmPolicy: 'suppress',
  });
  assert.equal(formatShareSet(hold, 'kg', 'km', 'Plank'), '45 s');
  assert.equal(formatShareSet({ ...hold, sec: '60' }, 'kg', 'km', 'Plank'), '1:00', 'a full minute stays in clock form');

  const carry = versioned({ dist: '40', c: true, mode: 'distance' }, {});
  assert.equal(formatShareSet(carry, 'kg', 'km', 'Farmer Carry'), '40 m');
});

test('independent sides show only the sides that were actually completed', () => {
  const independent = {
    version: 2,
    ...calc({ laterality: 'unilateral', implementsMovedPerRep: 1, repEntry: 'per-side', sideUnit: 'leg', sideLogging: 'independent' }),
  };
  const partial = versioned({
    c: false,
    sides: { left: { w: '20', r: '10', c: true }, right: { w: '20', r: '10', c: false } },
  }, independent);
  assert.equal(formatShareSet(partial, 'kg', 'km', 'Bulgarian Split Squat'), 'L 20 kg × 10');

  const uneven = versioned({
    c: true,
    sides: { left: { w: '20', r: '10', c: true }, right: { w: '24', r: '8', c: true } },
  }, independent);
  assert.equal(formatShareSet(uneven, 'kg', 'km', 'Bulgarian Split Squat'), 'L 20 kg × 10 · R 24 kg × 8');
});

test('metric and imperial display convert once and keep the recorded convention', () => {
  const bss = versioned({ w: '20', r: '10', c: true }, {
    laterality: 'unilateral', implementsMovedPerRep: 2, weightEntry: 'per-implement',
    repEntry: 'per-side', sideUnit: 'leg', e1rmPolicy: 'per-side-external',
  });
  assert.equal(formatShareSet(bss, 'lbs', 'km', 'Bulgarian Split Squat'), '44.1 lb each × 10/leg');

  const model = buildShareStudioModel(recapOf({ 'Bulgarian Split Squat': [{ set: bss }] }, {
    weightUnit: 'lbs', tonnage: 2400,
  }), defaultShareStudioPrefs());
  assert.equal(model.stats[0].label, 'Volume');
  assert.equal(model.stats[0].value, '5,291 lb');
  assert.equal(model.lifts[0].details[0], '44.1 lb each × 10/leg');
});

test('a long workout keeps every completed exercise and exposes a best set per loading shape', () => {
  const bench = versioned({ w: '80', r: '5', c: true }, { implementsMovedPerRep: 2, weightEntry: 'combined' });
  const plank = versioned({ sec: '60', c: true, mode: 'time' }, {
    loadMode: 'bodyweight', loadClass: 'bodyweight-only', implementsMovedPerRep: 0, e1rmPolicy: 'suppress',
  });
  const longName = 'Single-Arm Cable Lateral Raise With A Very Long Descriptive Exercise Name';
  const recap = recapOf({
    'Barbell Bench Press': [{ set: bench }, { set: versioned({ w: '85', r: '5', c: true }, { implementsMovedPerRep: 2, weightEntry: 'combined' }) }],
    Plank: [{ set: plank }],
    [longName]: [{ set: versioned({ w: '5', r: '15', c: true }, {}) }],
  }, { tonnage: 2400, duration: '52 min' });

  const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), exerciseMode: 'all' });
  const model = buildShareStudioModel(recap, prefs);
  assert.deepEqual(model.lifts.map((lift) => lift.name), ['Barbell Bench Press', 'Plank', longName]);
  assert.equal(model.omittedLifts, 0);
  assert.equal(model.lifts[1].count, 1);
  assert.equal(model.lifts[1].details[0], '1:00', 'a hold is not compared with rep tonnage');
  // The heaviest completed set is shown for the rep lift, not the first row.
  assert.equal(model.lifts[0].details[0], '85 kg total × 5');

  const topPrefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), exerciseMode: 'top', exerciseLimit: 3 });
  const top = buildShareStudioModel(recap, topPrefs);
  assert.equal(top.lifts.length, 3);
  assert.equal(top.omittedLifts, 0);
  const limited = buildShareStudioModel(recapOf({
    ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`Lift ${i + 1}`, [{ set: versioned({ w: '10', r: '5', c: true }, {}) }]])),
  }), normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), exerciseMode: 'top', exerciseLimit: 3 }));
  assert.equal(limited.lifts.length, 3);
  assert.equal(limited.omittedLifts, 3, 'the omission count is explicit, never silent');
});

test('full-set mode lists every completed set in workout order and labels partial rows', () => {
  const independent = {
    version: 2,
    ...calc({ laterality: 'unilateral', implementsMovedPerRep: 1, repEntry: 'per-side', sideUnit: 'leg', sideLogging: 'independent' }),
  };
  const recap = recapOf({
    'Bulgarian Split Squat': [
      { set: versioned({ c: false, sides: { left: { w: '20', r: '10', c: true }, right: { w: '20', r: '10', c: false } } }, independent) },
      { set: versioned({ w: '20', r: '10', c: true }, { laterality: 'unilateral', implementsMovedPerRep: 2, weightEntry: 'per-implement', repEntry: 'per-side', sideUnit: 'leg', e1rmPolicy: 'per-side-external' }) },
    ],
    'Reverse Crunch': [
      { set: versioned({ w: '', r: '12', c: true }, { loadMode: 'bodyweight', loadClass: 'bodyweight-only', implementsMovedPerRep: 0, e1rmPolicy: 'suppress' }) },
    ],
  });
  const model = buildShareStudioModel(recap, normalizeShareStudioPrefs({
    ...defaultShareStudioPrefs(), exerciseMode: 'sets',
  }));
  assert.deepEqual(model.lifts.map((lift) => lift.name), ['Bulgarian Split Squat', 'Reverse Crunch']);
  assert.deepEqual(model.lifts[0].sets.map((set) => set.label), ['Set 1 · partial', 'Set 2']);
  assert.match(model.lifts[0].sets[0].detail, /^L 20 kg × 10$/);
  assert.match(model.lifts[0].sets[1].detail, /20 kg each × 10\/leg/);
  assert.equal(model.lifts[1].sets[0].detail, '12 reps');
});

test('content toggles only ever remove genuine data, never invent it', () => {
  const recap = recapOf({ 'Bench Press': [{ set: versioned({ w: '80', r: '5', c: true }, {}) }] }, {
    tonnage: 400, duration: '40 min', gymHR: 132, streak: undefined,
  });
  const prefs = normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), content: {
    title: false, date: false, duration: false, volume: false, sets: false, prs: false,
    exercises: false, muscleMap: false, streak: true, heartRate: false, logo: false,
  } });
  const model = buildShareStudioModel(recap, prefs, { title: 'Ignored' });
  assert.equal(model.title, '', 'title toggle removes the title');
  assert.equal(model.dateISO, null);
  assert.deepEqual(model.stats, [], 'no metric survives a full opt-out');
  assert.deepEqual(model.lifts, []);
  assert.equal(model.caption.includes('Ignored'), false);
  assert.equal(model.caption.includes('#openHybrid'), false, 'logo toggle removes the wordmark');

  const hr = buildShareStudioModel(recap, normalizeShareStudioPrefs({ ...defaultShareStudioPrefs(), content: {
    title: true, date: true, duration: true, volume: true, sets: true, prs: true,
    exercises: true, muscleMap: true, streak: true, heartRate: true, logo: true,
  } }));
  assert.deepEqual(hr.stats.map(({ label }) => label), ['Volume', 'Sets', 'Time', 'Strength avg HR']);
  assert.equal(hr.stats.some(({ label }) => label === 'Streak'), false, 'a missing streak is omitted');
});

test('the caption carries the same privacy choices as the image', () => {
  const recap = recapOf({ 'Bench Press': [{ set: versioned({ w: '80', r: '5', c: true }, {}) }] }, {
    tonnage: 400, title: 'Push Day',
  });
  const model = buildShareStudioModel(recap, defaultShareStudioPrefs());
  assert.match(model.caption, /Push Day/);
  assert.match(model.caption, /#openHybrid/);
  assert.doesNotMatch(model.caption, /80 kg/, 'the caption does not leak per-set loads');
  assert.equal(buildShareStudioModel({ empty: true }, defaultShareStudioPrefs()), null);
  assert.equal(buildShareStudioModel(null, defaultShareStudioPrefs()), null);
});

test('a PR is claimed only for a lift the recap actually marked', () => {
  const recap = recapOf({ 'Bench Press': [{ set: versioned({ w: '80', r: '5', c: true }, {}) }] }, {
    tonnage: 400,
  });
  recap.lifts[0].pr = true;
  const model = buildShareStudioModel(recap, defaultShareStudioPrefs());
  assert.deepEqual(model.prNames, ['Bench Press']);
  const noPrs = buildShareStudioModel(recap, normalizeShareStudioPrefs({
    ...defaultShareStudioPrefs(), content: { ...defaultShareStudioPrefs().content, prs: false },
  }));
  assert.deepEqual(noPrs.prNames, []);
  assert.equal(noPrs.lifts[0].pr, false);
});
