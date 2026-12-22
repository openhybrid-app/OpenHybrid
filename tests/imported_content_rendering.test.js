import assert from 'node:assert/strict';
import { test } from 'node:test';
import { safeCssColor } from '../js/util.js';
import { celebrationContentHtml } from '../js/ui/celebration.js';
import { planLinkRowHTML } from '../js/programs/plan-link-row.js';
import { render1RMProgressionChart } from '../js/analytics/charts/strength-charts.js';
import { buildExerciseCard, buildSetRow } from '../js/templates.js';
import { liftTarget } from '../js/engine.js';
import { getWeekModifier } from '../js/schema.js';
import { createImportedProgram, parsePlanFile } from '../js/programs/program-json.js';
import { deleteActivityButtonLabel } from '../js/activities.js';
import { profileAvatarUrl } from '../js/athlete-profile.js';

const HOSTILE = '<img src=x onerror="globalThis.pwned=1">';

// The exact cockpit label path: an imported plan's week modifier feeds
// liftTarget → the `Target: N × reps` string → buildExerciseCard's visible text.
function importedCockpitTargetHtml(reps) {
  const plan = parsePlanFile(JSON.stringify({
    format: 'openhybrid-plan',
    version: 1,
    plan: {
      name: 'Imported target plan',
      totalWeeks: 1,
      days: { mon: { title: 'Day 1', desc: '', lifts: ['Squat'] } },
      weeklyVolModifiers: { '1': { sets: 3, reps } },
    },
  }));
  const program = createImportedProgram(plan);
  if (typeof reps === 'string') {
    assert.equal(program.weeklyVolModifiers['1'].reps, 10,
      'a hostile non-numeric reps value is bounded by the parser');
  }
  // The parser bounds numeric week reps; also force a hostile legacy modifier
  // through the same resolver/renderer path so escaping is still proven.
  const modifier = { ...getWeekModifier(program, '1'), reps };
  const target = liftTarget(plan.days.mon.desc, 'Squat', modifier, {
    program, week: '1', dayKey: 'mon',
  });
  assert.equal(target.sets, 3);
  assert.equal(target.reps, reps);
  const blueprintLabel = `Target: ${target.sets} × ${target.reps}`;
  return buildExerciseCard({
    displaySafeName: 'Squat',
    safeLiftName: 'Squat',
    isCompleted: false,
    diagnostic: { isStalled: false, progression: null },
    blueprintLabel,
    targetLabel: blueprintLabel,
    historicalLineText: '',
    setsMarkup: '',
  });
}

function baseExerciseCardArgs(overrides = {}) {
  return {
    displaySafeName: 'Squat',
    safeLiftName: 'Squat',
    isCompleted: false,
    diagnostic: { isStalled: false, progression: null },
    blueprintLabel: 'Target: 3 × 10',
    targetLabel: 'Target: 3 × 10',
    historicalLineText: '',
    setsMarkup: '',
    ...overrides,
  };
}

test('imported profile copy is escaped before celebration markup is built', () => {
  const html = celebrationContentHtml({ icon: HOSTILE, title: `Welcome, ${HOSTILE}`, subtitle: HOSTILE });
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('&lt;img'), true);
});

test('imported plan link text and attribute values cannot create markup', () => {
  const html = planLinkRowHTML({
    id: `custom\" onmouseover=\"${HOSTILE}`,
    name: HOSTILE,
    category: HOSTILE,
    accentColor: `red; background:url(https://invalid.example/x)`,
    coverGradient: [`\" onmouseover=\"x`, 'javascript:alert(1)'],
    days: {},
  });
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('url(https://invalid.example/x)'), false);
  assert.equal(html.includes('javascript:'), false);
  assert.match(html, /data-program-id="custom&quot;/);
  assert.match(html, /var\(--accent-purple\)/);
});

test('imported lift name is escaped in the empty strength-chart state', () => {
  const container = { innerHTML: '' };
  render1RMProgressionChart(container, [], [], [], [], 0, HOSTILE);
  assert.equal(container.innerHTML.includes('<img'), false);
  assert.equal(container.innerHTML.includes('&lt;img'), true);
});

test('safeCssColor permits app tokens and rejects declarations or URLs', () => {
  assert.equal(safeCssColor('#3b82f6'), '#3b82f6');
  assert.equal(safeCssColor('var(--accent-blue)'), 'var(--accent-blue)');
  assert.equal(safeCssColor('red; background:url(https://invalid.example)'), '#3b82f6');
  assert.equal(safeCssColor('" onmouseover="x', '#111827'), '#111827');
});

test('imported plan reps cannot inject markup into the cockpit target label', () => {
  const html = importedCockpitTargetHtml('<img src=x onerror="globalThis.__pwned=1">');
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('&lt;img'), true);
  assert.match(html, /data-target-label="Target: 3 × &lt;img/);
  assert.match(html, /class="cockpit-ex-target"[^>]*>Target: 3 × &lt;img/);
});

test('a normal imported target still renders as Target: 3 × 10', () => {
  const html = importedCockpitTargetHtml(10);
  assert.equal(html.includes('<img'), false);
  assert.match(html, /class="cockpit-ex-target"[^>]*>Target: 3 × 10<\/div>/);
});

test('superset group id is escaped in the exercise card badge', () => {
  const html = buildExerciseCard(baseExerciseCardArgs({ groupId: HOSTILE, ssColor: '#3b82f6' }));
  assert.equal(html.includes('<img'), false);
  assert.match(html, /SS &lt;img/);
});

// Stored set fields are copied verbatim by a backup/CSV import (the import
// validator only checks that each set is an object), so the row's start-tag
// attributes must never let a value close the tag.
function cockpitSetRowHtml(set) {
  return buildSetRow(set, 0, 'Squat', null, 'kg', 'Squat', 75, 5, 5, null, null, null);
}

test('a hostile stored RIR cannot break out of a cockpit set-row attribute', () => {
  const html = cockpitSetRowHtml({ w: '100', r: '5', c: true, rir: HOSTILE });
  assert.equal(html.includes('<img'), false);
  assert.match(html, /data-rir="&lt;img/);
});

test('a hostile stored set type cannot break out of a cockpit set-row attribute', () => {
  const html = cockpitSetRowHtml({ w: '100', r: '5', c: true, type: HOSTILE });
  assert.equal(html.includes('<img'), false);
  assert.match(html, /data-set-type="&lt;img/);
});

test('a stored mode or load mode outside the closed vocabulary falls back safely', () => {
  const html = cockpitSetRowHtml({ w: '100', r: '5', mode: HOSTILE, loadMode: HOSTILE });
  assert.equal(html.includes('<img'), false);
  assert.match(html, /data-set-mode="reps"/);
  assert.match(html, /data-load-mode="weighted"/);
});

test('a normal set row still carries the attributes the cockpit reads', () => {
  const html = cockpitSetRowHtml({ w: '100', r: '5', c: true, rir: 2, type: 'W' });
  assert.match(html, /data-rir="2"/);
  assert.match(html, /data-set-mode="reps"/);
  assert.match(html, /data-set-type="W"/);
  assert.match(html, /data-load-mode="weighted"/);
});

test('a stalled exercise renders its evidence line, not just a badge', () => {
  const html = buildExerciseCard({
    ...baseExerciseCardArgs(),
    diagnostic: {
      isStalled: true,
      progression: null,
      message: 'Squat has not meaningfully improved across 3 comparable sessions over 21 days. Hold the load and review recovery.',
    },
  });
  assert.match(html, /PROGRESS CHECK/);
  assert.match(html, /data-diagnostic-note/);
  assert.match(html, /3 comparable sessions over 21 days/);
  assert.match(html, /Hold the load and review recovery/);
});

test('an empty diagnostic message renders no empty note', () => {
  const html = buildExerciseCard({
    ...baseExerciseCardArgs(),
    diagnostic: { isStalled: false, progression: null, message: '' },
  });
  assert.doesNotMatch(html, /data-diagnostic-note/);
});

// ── untrusted session titles / avatars ───────────────────────────────────────
test('a hostile imported session title is escaped in the History delete label', () => {
  const label = deleteActivityButtonLabel({ kind: 'run', title: HOSTILE });
  assert.doesNotMatch(label, /<img/i);
  assert.match(label, /&lt;img/i);
  assert.equal(deleteActivityButtonLabel({ kind: 'strength', title: HOSTILE }), 'Delete strength workout');
});

test('the profile avatar only renders a safe raster data URL', () => {
  assert.equal(profileAvatarUrl({ settings: { avatarDataUrl: HOSTILE } }), null);
  assert.equal(profileAvatarUrl({ settings: { avatarDataUrl: 'javascript:alert(1)' } }), null);
  const valid = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(profileAvatarUrl({ settings: { avatarDataUrl: valid } }), valid);
  assert.equal(profileAvatarUrl({}), null);
});


test('the first-time why line and the history line are printed once', () => {
  const why = 'First time logging this — today sets your baseline.';
  const html = buildExerciseCard(baseExerciseCardArgs({
    targetWhy: why,
    historicalLineText: why.replace(/\.$/, ''),
  }));
  assert.equal((html.match(/First time logging this/g) || []).length, 1,
    'the same baseline sentence is rendered twice');
});

test('distinct why and history lines both render', () => {
  const html = buildExerciseCard(baseExerciseCardArgs({
    targetWhy: 'Program prescription for week 2 — 3 × 8.',
    historicalLineText: 'Last session: [ 100kg × 5 ]',
  }));
  assert.match(html, /Program prescription for week 2/);
  assert.match(html, /Last session: \[ 100kg × 5 \]/);
});

test('the ungrouped superset control is an icon with an accessible name', () => {
  const html = buildExerciseCard(baseExerciseCardArgs({ groupId: null }));
  assert.doesNotMatch(html, />SS\+</, 'the unexplained SS+ label is still visible');
  assert.match(html, /aria-label="Add this exercise to a superset circuit"/);
  assert.match(html, /class="btn-ss-link"[^>]*><svg class="ic"/);
});
