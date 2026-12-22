// ==========================================
// PLATE MATH TEST (tests/plates.test.js)
// C4b — per-side plate breakdown. Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  KG_PLATES, LB_PLATES, computePlateBreakdown, formatPlates, nearestBuildableTotal,
  plateHint, platePairs, plateShortfallTotal,
} from '../js/workout/plates.js';
import { plateLineText, plateLineVisible, refreshSetPlateLine } from '../js/workout/plate-hint-dom.js';
import { buildExerciseCard } from '../js/templates.js';

test('breaks a standard kg load into plates per side', () => {
  // 100kg on a 20kg bar → 40 per side → 25 + 15
  const bd = computePlateBreakdown(100, 20);
  assert.equal(bd.exact, true);
  assert.deepEqual(bd.perSide, [{ plate: 25, count: 1 }, { plate: 15, count: 1 }]);
  assert.equal(formatPlates(bd), '25 + 15');
});

test('handles a 2.5kg-increment load', () => {
  // 65kg → 22.5 per side → 20 + 2.5
  assert.equal(plateHint(65, 'kg'), '20 + 2.5 / side');
});

test('bar-only and below-bar are stated, not mis-plated', () => {
  assert.equal(computePlateBreakdown(20, 20).barOnly, true);
  assert.equal(formatPlates(computePlateBreakdown(20, 20)), 'bar only');
  assert.equal(plateHint(15, 'kg'), ''); // below the bar → no hint
});

test('flags a load the standard plates cannot hit exactly', () => {
  // 21kg → 0.5 per side, no plate that small → not exact, leftover reported
  const bd = computePlateBreakdown(21, 20);
  assert.equal(bd.exact, false);
  assert.ok(bd.leftover > 0);
});

test('lb bar and plates', () => {
  // 135lb on a 45lb bar → 45 per side → one 45
  assert.equal(plateHint(135, 'lb'), '45 / side');
  // Settings stores the unit as 'lbs'; it must not fall back to kg plates.
  assert.equal(plateHint(135, 'lbs'), '45 / side');
});

test('a profile can use its own bar and plate denominations', () => {
  // 100kg on a 15kg bar → 42.5 per side → 20 + 20 + 2.5
  assert.equal(
    plateHint(100, 'kg', { bar: 15, plates: [20, 10, 5, 2.5] }),
    '20 + 20 + 2.5 / side',
  );
  // A home set without 25s cannot pretend a 25 is available.
  assert.equal(
    plateHint(120, 'kg', { bar: 20, plates: [20, 10, 5] }),
    '20 + 20 + 10 / side',
  );
});

test('owned plate counts limit the breakdown instead of inventing plates', () => {
  // 110kg on a 20kg bar → 45 per side. One 25 and no 20s leaves 20 short.
  const bd = computePlateBreakdown(110, 20, [25, 20], { 25: 1, 20: 0 });
  assert.equal(bd.exact, false);
  assert.equal(bd.limited, true);
  assert.equal(bd.leftover, 20);
  assert.deepEqual(bd.perSide, [{ plate: 25, count: 1 }]);
  assert.match(plateHint(110, 'kg', { bar: 20, plates: [25, 20], counts: { 25: 1, 20: 0 } }), /20 short/);
});

test('reports a shortfall for BOTH sides, not just one end', () => {
  // 110 kg, one 25 and no 20s: per side 45 is capped at 25, so 20 is missing
  // per side and 40 kg in total. The closest buildable total is 70 (one 25 a
  // side on the 20 kg bar), not 90 or 110.
  const bd = computePlateBreakdown(110, 20, [25, 20], { 25: 1, 20: 0 });
  assert.equal(bd.leftover, 20);
  assert.equal(plateShortfallTotal(bd), 40);
  assert.equal(nearestBuildableTotal(110, { bar: 20, plates: [25, 20], counts: { 25: 1, 20: 0 } }), 70);
});

test('an exact bounded solve beats greedy on a two-size rack', () => {
  // Greedy took one 25 and declared 15 kg short; 2×20 a side builds 100.
  const counts = { 25: 2, 20: 2 };
  const hundred = computePlateBreakdown(100, 20, [25, 20], counts);
  assert.equal(hundred.exact, true);
  assert.equal(hundred.leftover, 0);
  assert.deepEqual(hundred.perSide, [{ plate: 20, count: 2 }]);
  assert.equal(plateHint(100, 'kg', { bar: 20, plates: [25, 20], counts }), '20 + 20 / side');

  // 150 → 65 a side → 25 + 20 + 20, again not the greedy 25 + 25 + short.
  const hundredFifty = computePlateBreakdown(150, 20, [25, 20], counts);
  assert.equal(hundredFifty.exact, true);
  assert.deepEqual(hundredFifty.perSide, [
    { plate: 25, count: 1 }, { plate: 20, count: 2 },
  ]);
});

test('limited is set when an exhausted or zero-cap size explains the gap', () => {
  // Unlimited, 2×20 a side builds 100 and is 1 kg from 101. With no 20s owned
  // the best is 70, so the empty 20 rack — not the plate sizes — is the reason.
  const bd = computePlateBreakdown(101, 20, [25, 20], { 25: 1, 20: 0 });
  assert.equal(bd.exact, false);
  assert.equal(bd.limited, true);
  assert.equal(plateShortfallTotal(bd), 31);
  assert.equal(nearestBuildableTotal(101, { bar: 20, plates: [25, 20], counts: { 25: 1, 20: 0 } }), 70);
});

test('nearest buildable searches BOTH directions and never names an unbuildable total', () => {
  // 101's closest is 100, one kg down.
  assert.equal(nearestBuildableTotal(101, { bar: 20, plates: KG_PLATES }), 100);
  // 21.5 is 0.5 above 20 but 1.0 below 22.5; the upward build is closer.
  assert.equal(nearestBuildableTotal(21.5, { bar: 20, plates: KG_PLATES }), 22.5);
  // 48 lb is 3 lb above 45 and 2 lb below 50.
  assert.equal(nearestBuildableTotal(48, { bar: 45, plates: LB_PLATES }), 50);

  // Exact and below-bar targets have no "nearest" to offer.
  assert.equal(nearestBuildableTotal(100, { bar: 20, plates: KG_PLATES }), null);
  assert.equal(nearestBuildableTotal(15, { bar: 20, plates: KG_PLATES }), null);
  assert.equal(nearestBuildableTotal('nonsense', { bar: 20, plates: KG_PLATES }), null);

  // Whatever it names must be a real exact solve at or above the bar.
  for (const target of [21, 21.5, 48, 101, 137]) {
    const setup = { bar: 20, plates: KG_PLATES };
    const nearest = nearestBuildableTotal(target, setup);
    assert.ok(nearest == null || nearest >= 20);
    if (nearest != null) {
      assert.equal(computePlateBreakdown(nearest, 20, KG_PLATES).exact, true,
        `${target} named ${nearest}, which is not buildable`);
    }
  }
});

test('pairs count every plate on both ends of the bar', () => {
  assert.deepEqual(platePairs(computePlateBreakdown(62.5, 20)), [
    { plate: 20, count: 2 }, { plate: 1.25, count: 2 },
  ]);
  assert.deepEqual(platePairs(computePlateBreakdown(100, 20)), [
    { plate: 25, count: 2 }, { plate: 15, count: 2 },
  ]);
  assert.deepEqual(platePairs(computePlateBreakdown(20, 20)), []);
  assert.deepEqual(platePairs(null), []);
});

test('a below-bar load has no shortfall and no nearest total', () => {
  const bd = computePlateBreakdown(15, 20);
  assert.equal(bd.belowBar, true);
  assert.equal(plateShortfallTotal(bd), 0);
  assert.equal(nearestBuildableTotal(15, { bar: 20, plates: KG_PLATES }), null);
  assert.deepEqual(platePairs(bd), []);
});

test('lb targets use the lb bar and plates', () => {
  const exact = computePlateBreakdown(135, 45, LB_PLATES);
  assert.deepEqual(exact.perSide, [{ plate: 45, count: 1 }]);
  assert.deepEqual(platePairs(exact), [{ plate: 45, count: 2 }]);
  assert.equal(plateShortfallTotal(exact), 0);

  const short = computePlateBreakdown(137, 45, LB_PLATES); // 46 per side
  assert.equal(plateShortfallTotal(short), 2);
  assert.equal(nearestBuildableTotal(137, { bar: 45, plates: LB_PLATES }), 135);
});

test('blank or absent counts keep the historical unlimited behaviour', () => {
  const unlimited = computePlateBreakdown(100, 20, [25, 15, 10, 5], {});
  assert.equal(unlimited.exact, true);
  assert.equal(unlimited.limited, false);
  assert.equal(computePlateBreakdown(100, 20, [25, 15, 10, 5], null).exact, true);
});

test('the focus block never repeats the row-owned plate math', () => {
  const html = buildExerciseCard({
    displaySafeName: 'Back Squat', safeLiftName: 'Back Squat', isCompleted: false,
    diagnostic: { progression: { weight: 100, reps: 5, rationale: 'Add load.' } },
    blueprintLabel: '3 × 5', historicalLineText: 'Last: 95 × 5', setsMarkup: '',
  });
  assert.doesNotMatch(html, /data-plate-hint|set-plate-hint/);
  assert.doesNotMatch(html, /20 \+ 20 \/ side/);
});

test('a row plate line is written as text, never parsed as markup', () => {
  const host = { textContent: '', hidden: true, innerHTML: '' };
  const input = { value: '100', getAttribute: () => null };
  const row = {
    classList: { contains: () => false },
    getAttribute: (key) => (key === 'data-load-mode' ? 'weighted' : null),
    parentElement: { querySelectorAll: () => [] },
    querySelector: (selector) => (
      selector === '[data-set-plate]' ? host
        : selector === '.input-weight-node' ? input
          : null
    ),
  };
  const shown = refreshSetPlateLine(row, {
    settingOn: true,
    unit: 'kg',
    setup: { bar: 20, plates: [25, 15], counts: {} },
  });
  assert.equal(shown, true);
  assert.equal(host.textContent, '25 + 15 / side');
  assert.equal(host.innerHTML, '', 'the plate line must never write markup');
  assert.equal(host.hidden, false);
});

test('per-side plate breakdown is not rendered in the workout logger', () => {
  const html = buildExerciseCard({
    displaySafeName: 'Bench Press',
    safeLiftName: 'Bench Press',
    isCompleted: false,
    diagnostic: { progression: { weight: 72.5, reps: 5 }, isStalled: false },
    blueprintLabel: '3 × 5',
    historicalLineText: 'Last: 70 × 5',
    setsMarkup: '',
    plates: '25 + 1.25 / side',
  });
  assert.doesNotMatch(html, /per side|\/ side|cct-plates|🍩/i);
  assert.match(html, /Suggested next set/);
  assert.match(html, /72\.5 kg × 5/);
  assert.match(html, /Use 72\.5 kg/);
});

test('logger uses a neutral progress check instead of branding a plateau', () => {
  const html = buildExerciseCard({
    displaySafeName: 'Bench Press', safeLiftName: 'Bench Press', isCompleted: false,
    diagnostic: { progression: { weight: 80, reps: 5 }, isStalled: true },
    blueprintLabel: 'Hold 80kg', historicalLineText: 'Previous session', setsMarkup: '',
  });
  assert.match(html, /PROGRESS CHECK/);
  assert.doesNotMatch(html, /PLATEAU|plateauing/i);
});

// ---------------------------------------------------------------------------
// P4 — typing a total answers the per-side build at the weight field.
// ---------------------------------------------------------------------------

test('the plate line is visible while the set is being entered', () => {
  const typed = { enteredWeight: 100 };
  assert.equal(plateLineVisible(typed), true, 'a typed total shows its build without the setting');
  assert.equal(plateLineVisible({ ...typed, focused: true }), true);
  assert.equal(plateLineVisible({ enteredWeight: 100, complete: true }), false,
    'a ticked set is history unless the persistent hint is on');
  assert.equal(plateLineVisible({ enteredWeight: 100, complete: true, focused: true }), true,
    'editing a ticked set still answers');
  assert.equal(plateLineVisible({ enteredWeight: 100, complete: true, settingOn: true }), true,
    'the persistent setting keeps every set');
});

test('a ghost target answers on focus or when the setting is on', () => {
  assert.equal(plateLineVisible({ ghostWeight: 62.5 }), false,
    'an untouched row does not decorate itself');
  assert.equal(plateLineVisible({ ghostWeight: 62.5, focused: true }), true,
    'focusing the field answers for the suggestion');
  assert.equal(plateLineVisible({ ghostWeight: 62.5, settingOn: true }), true,
    'the persistent setting answers before typing');
  assert.equal(plateLineVisible({ enteredWeight: 0, ghostWeight: 0, settingOn: true, focused: true }), false,
    'no weight means no build');
  assert.equal(plateLineVisible({ enteredWeight: NaN, ghostWeight: undefined }), false);
});

test('a non-weighted load on a barbell lift never borrows bar math', () => {
  // Bodyweight / assisted / banded sets store a different kind of load; a plate
  // split would describe a bar that is not carrying it.
  assert.equal(plateLineVisible({ enteredWeight: 100, weighted: false }), false);
  assert.equal(plateLineVisible({ enteredWeight: 100, weighted: false, settingOn: true }), false);
  assert.equal(plateLineVisible({ enteredWeight: 100, weighted: true, settingOn: true }), true);
});

test('plate line text covers imperial, short and large builds', () => {
  assert.equal(plateLineText({ weight: 100, unit: 'kg' }), '25 + 15 / side');
  assert.equal(plateLineText({ weight: 135, unit: 'lbs' }), '45 / side');
  assert.equal(plateLineText({ weight: 100, unit: 'kg', setup: { bar: 15, plates: [20, 10, 5, 2.5] } }),
    '20 + 20 + 2.5 / side');
  // A huge total is still a real, readable list rather than an empty string.
  const large = plateLineText({ weight: 300, unit: 'kg' });
  assert.match(large, /\/ side$/);
  assert.ok(large.length > 10);
  // Below the bar has no loading plan to show.
  assert.equal(plateLineText({ weight: 15, unit: 'kg' }), '');
  assert.equal(plateLineText({ weight: 0 }), '');
  assert.equal(plateLineText({ weight: 'nonsense' }), '');
});

test('plate line text names the shortfall and the load change', () => {
  const capped = plateLineText({
    weight: 110,
    unit: 'kg',
    setup: { bar: 20, plates: [25, 20], counts: { 25: 1, 20: 0 } },
  });
  assert.match(capped, /20 short \/ side/);
  assert.equal(plateLineText({ weight: 100, previousWeight: 95 }), '25 + 15 / side · +5kg');
  assert.equal(plateLineText({ weight: 95, previousWeight: 100 }), '25 + 10 + 2.5 / side · -5kg');
  assert.equal(plateLineText({ weight: 100, previousWeight: 100 }), '25 + 15 / side');
  // A non-numeric previous row must not print "NaN".
  assert.doesNotMatch(plateLineText({ weight: 100, previousWeight: 'x' }), /NaN/);
  assert.equal(plateLineText({ weight: 100, previousWeight: 0.1 }), '25 + 15 / side · +99.9kg');
});
