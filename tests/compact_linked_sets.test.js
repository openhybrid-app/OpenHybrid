// =============================================================================
// COMPACT LINKED STRENGTH TABLE — OWNER UI CORRECTION
//
// Pins the compact per-exercise set table: one row per set, headings once,
// semantic weight/rep/RIR/time/BPM columns, fractional and zero RIR, bodyweight
// and per-hand load conventions, one progressive-disclosure panel, and no
// repeated default labels. Matching, calculation and storage are untouched.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCompactLinkedWorkoutFixture } from '../scripts/lib/connected-athlete-hr-fixture.mjs';
import { buildActivityDetailModel, renderActivityDetailHTML } from '../js/activities/activity-detail.js';

const START = Date.parse('2026-12-14T06:00:00+11:00');

function smallState(lifts) {
  const recordingId = 'fit_compactsmall';
  const state = {
    schemaVersion: 22, currentWeek: '1', activeProgramId: 'p', activeActivationId: 'a',
    settings: { sex: 'male', name: 'Synthetic Athlete', onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km' },
    activityRecordings: {
      [recordingId]: {
        id: recordingId, activityType: 'strength', localDate: '2026-12-14', startTs: START,
        durationSec: 1800, elapsedSec: 1800, endTs: START + 1800_000, timeZoneOffsetMinutes: 660,
        attachmentKind: 'supplementary', attachedWeekKey: '1', attachedDay: 'mon',
        linkedActivityId: 'strength:1:mon', provider: { provider: 'garmin', activityId: '1', sourceDeleted: false },
        streamSummary: {}, warnings: [], notes: '', device: { model: 'Forerunner' },
      },
    },
    weeks: {
      '1': {
        activationId: 'a', programId: 'p', sessionId: 's', dates: { mon: '2026-12-14' },
        lifts: { mon: lifts }, liftOrder: { mon: Object.keys(lifts) }, liftMeta: { mon: {} },
        gymStats: { mon: { time: '30:00', startTs: START, finishedAt: START + 1800_000 } },
        sessionStatus: { mon: 'finished' }, attachedRecordingId: recordingId, runs: {}, runSessions: {},
      },
    },
  };
  return {
    state,
    activity: {
      id: 'strength:1:mon', kind: 'strength', week: '1', day: 'mon', localDate: '2026-12-14',
      title: 'Load conventions', activityType: 'strength', exercises: Object.keys(lifts),
      workingSets: 4, volume: 0, durationSeconds: 1800, recordingId,
    },
    recording: state.activityRecordings[recordingId],
  };
}

test('linked strength workout uses one compact table per exercise with authoritative columns', () => {
  const f = buildCompactLinkedWorkoutFixture();
  const before = JSON.stringify(f.state.weeks['5'].lifts);
  const model = buildActivityDetailModel(f.state, f.activity, f.recording, f.stream);
  assert.equal(model.physiology.strength.workingSets, 10);
  assert.equal(model.physiology.strength.warmupSets, 1);
  assert.equal(model.physiology.recordedSetMatch.matchedCount, 11);
  assert.deepEqual(model.physiology.recordedSetMatch.unassignedActiveSets, []);
  const groups = model.physiology.strength.exerciseBreakdown;
  assert.deepEqual(groups.map((group) => group.exercise), ['Barbell Bench Press', 'Pull-Ups', 'Dumbbell Incline Bench Press']);
  for (const group of groups) {
    assert.deepEqual(group.sets.map((row) => row.recordedDurationSec), f.expected.durations[group.exercise]);
  }
  const rows = groups.flatMap((group) => group.sets);
  assert.equal(rows.length, 11);
  assert.equal(rows[0].kind, 'warmup');
  assert.equal(rows[0].nearbyHR, null, 'warm-up has no genuine HR sample');
  assert.ok(rows.slice(1).every((row) => row.nearbyHR && Number.isFinite(row.nearbyHR.bpm)));
  assert.deepEqual(groups[0].sets.map((row) => row.rir), [null, null, 1, 1.5, 0]);
  assert.deepEqual(groups[1].sets.map((row) => row.weightText), ['BW', 'BW', 'BW']);
  assert.deepEqual(groups[2].sets.map((row) => row.weightText), ['22.5 kg each', '22.5 kg each', '22.5 kg each']);
  assert.equal(JSON.stringify(f.state.weeks['5'].lifts), before, 'presentation never rewrites stored sets');

  const html = renderActivityDetailHTML(model, { chartField: 'hr' });
  const defaultView = html.slice(
    html.indexOf('<section class="actd-section actd-completed-strength'),
    html.indexOf('<details class="actd-fold actd-set-info">'),
  );
  assert.equal((defaultView.match(/<table class="actd-set-table">/g) || []).length, 3);
  assert.equal((defaultView.match(/<thead><tr><th scope="col">Set<\/th>/g) || []).length, 3, 'headings appear once per exercise');
  for (const heading of ['Set', 'Weight', 'Reps', 'RIR', 'Time', 'BPM']) {
    assert.match(defaultView, new RegExp(`<th scope="col"[^>]*>(?:<span aria-hidden="true">♥</span> )?${heading}</th>`));
  }
  assert.equal((defaultView.match(/data-label="Set"/g) || []).length, 11, 'one row per set');
  assert.match(defaultView, /<tr class="is-warmup">/);
  assert.match(defaultView, /<span class="actd-set-badge" aria-label="Warm-up set">W<\/span>/);
  assert.match(defaultView, /<td data-label="Weight">60 kg<\/td>/);
  assert.match(defaultView, /<td data-label="Weight">BW<\/td>/);
  assert.match(defaultView, /<td data-label="Weight">22\.5 kg each<\/td>/);
  assert.match(defaultView, /<td data-label="RIR">1\.5<\/td>/);
  assert.match(defaultView, /<td data-label="RIR">0<\/td>/);
  assert.match(defaultView, /<td data-label="RIR">—<\/td>/);
  assert.doesNotMatch(defaultView, /Nearby HR|Garmin|watch set|Working ·|Completed \d|sample \+/i,
    'repeated labels and annotations are removed from the default view');
  assert.doesNotMatch(defaultView, /4294836239|524286|Category/i, 'raw categories never render');
  assert.match(html, /<details class="actd-fold actd-set-info"><summary>Set details &amp; measurements<\/summary>/);
  assert.match(html, /♥ BPM<\/strong> is the available recorded heart-rate sample nearest set completion within ±\d+ s sampling tolerance/);
  assert.match(html, /not a set average or peak/);
  assert.match(html, /Completed 06:\d{2}:\d{2}/);
  assert.match(html, /Garmin duration 0:36/);
  assert.match(html, /Heart rate \d+ bpm/);
  assert.match(html, /Source: Garmin recording · timestamp, order, reps and load/);
  assert.match(html, /Garmin recording data · \d+ rest intervals/);
});

test('assisted, added-resistance and band conventions stay explicit in the compact table', () => {
  const lifts = {
    'Assisted Pull-Up': [{ c: true, r: '5', loadMode: 'assisted', assistKg: 15, completedAt: START + 60_000 }],
    'Weighted Push-Up': [{ c: true, w: '10', r: '8', bw: true, calc: { loadMode: 'weighted', optionalAddedResistance: true, weightEntry: 'total', implementsMovedPerRep: 1 }, completedAt: START + 180_000 }],
    'Band Pull-Apart': [{ c: true, w: '5', r: '15', loadMode: 'banded', completedAt: START + 300_000 }],
    'Single-Arm Dumbbell Row': [{ c: true, w: '18', r: '10', basis: 'each', completedAt: START + 420_000 }],
  };
  const f = smallState(lifts);
  const model = buildActivityDetailModel(f.state, f.activity, f.recording, { samples: [] });
  const rows = model.physiology.strength.exerciseBreakdown.flatMap((group) => group.sets);
  assert.deepEqual(rows.map((row) => row.weightText), ['A 15 kg', '+10 kg', '5 kg band', '18 kg each']);
  const html = renderActivityDetailHTML(model);
  assert.match(html, /<td data-label="Weight">A 15 kg<\/td>/);
  assert.match(html, /<td data-label="Weight">\+10 kg<\/td>/);
  assert.match(html, /<td data-label="Weight">5 kg band<\/td>/);
  assert.match(html, /<td data-label="Weight">18 kg each<\/td>/);
  // No linked physiological recording: watch-specific columns are hidden.
  assert.doesNotMatch(html, /<th scope="col">Time<\/th>/);
  assert.doesNotMatch(html, /BPM<\/th>/);
});
