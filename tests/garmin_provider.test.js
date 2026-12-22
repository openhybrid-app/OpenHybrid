// =============================================================================
// GARMIN CONNECT PERSONAL API PROVIDER CONTRACT TESTS
// Pure mapping, idempotent application, credential isolation boundary, bounded
// import/merge, migration v22 and unified health source selection.
// These are synthetic fixtures; live Garmin authentication is a device gate.
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  defaultGarminState, sanitizeGarminState, applyGarminSyncResult,
  mapDailySummaries, mapSleepSummaries, mapHrvSummaries, mapBodyBattery,
  mapWeight, mapStress, mapVo2Max, GARMIN_MAX_DAYS, describeGarminFieldStatus,
} from '../js/health/garmin-model.js';
import {
  syncGarmin, saveGarminApiKey, clearGarminCredentials, deleteGarminImportedHealthData,
  isGarminBridgeAvailable, getGarminBridgeAvailability, decodeGarminFitBase64,
} from '../js/health/garmin-bridge.js';
import {
  collectHealthReadings, healthSeries, latestHealthReading, buildConnectedHealthSummary,
  sourceSwitchCount, formatHealthValue,
} from '../js/health/health-sources.js';
import { migrateState, CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';

function garminPayload() {
  return {
    ok: true,
    keyExpiresAt: null,
    results: [
      {
        endpoint: 'dailySummaries', status: 200,
        body: JSON.stringify({
          userSummaries: [
            {
              calendarDate: '2026-12-20', totalSteps: 9123, totalDistanceMeters: 7840,
              restingHeartRate: 48, activeKilocalories: 640, totalKilocalories: 2310,
              moderateIntensityMinutes: 20, vigorousIntensityMinutes: 10,
              averageStressLevel: 31, maxHeartRate: 166, minHeartRate: 45,
            },
            {
              calendarDate: '2026-12-19', totalSteps: 4000, restingHeartRate: 51,
              activeKilocalories: 310, totalCalories: 2000,
            },
          ],
        }),
      },
      {
        endpoint: 'sleepSummaries', status: 200,
        body: JSON.stringify({
          sleepSummaries: [{
            calendarDate: '2026-12-20', sleepTimeSeconds: 7.5 * 3600,
            deepSleepSeconds: 5400, lightSleepSeconds: 14400, remSleepSeconds: 7200, awakeTimeSeconds: 900,
            sleepScores: { overall: { value: 82 } },
          }],
        }),
      },
      {
        endpoint: 'hrvSummaries', status: 200,
        body: JSON.stringify([{ calendarDate: '2026-12-20', lastNightAvg: 64, status: 'BALANCED', weeklyAvg: 61 }]),
      },
      {
        endpoint: 'bodyBattery', status: 200,
        body: JSON.stringify({
          reports: [{ date: '2026-12-20', bodyBatteryValuesArray: [[1766200000000, 35], [1766240000000, 82]], charged: 61 }],
        }),
      },
      {
        endpoint: 'stress', status: 200,
        body: JSON.stringify([{ calendarDate: '2026-12-20', avgStressLevel: 29, maxStressLevel: 71 }]),
      },
      {
        endpoint: 'weight', status: 200,
        body: JSON.stringify({
          dateWeightList: [{ calendarDate: '2026-12-20', weight: 78500, bodyFat: 17.4, timestampGMT: 1766240000000 }],
        }),
      },
      {
        endpoint: 'vo2max', status: 200,
        body: JSON.stringify([{ calendarDate: '2026-12-20', vo2MaxValue: 52.4, sport: 'RUNNING' }]),
      },
      {
        endpoint: 'dailyHeartRate', status: 200,
        body: JSON.stringify({ calendarDate: '2026-12-20', restingHeartRate: 47, maxHeartRate: 164 }),
      },
      {
        endpoint: 'spo2', status: 200,
        body: JSON.stringify({ calendarDate: '2026-12-20', averageSpO2: 97, lowestSpO2: 92 }),
      },
      { endpoint: 'steps', status: 401, body: null },
    ],
  };
}

test('Garmin endpoint mappers extract documented fields and ignore malformed values', () => {
  assert.deepEqual(Object.keys(mapDailySummaries({ userSummaries: [{ calendarDate: '2026-12-20', totalSteps: 10 }] })), ['2026-12-20']);
  assert.equal(mapDailySummaries({ userSummaries: [{ date: 'bad', totalSteps: 10 }] })['bad'], undefined);
  const sleep = mapSleepSummaries({ sleepSummaries: [{ calendarDate: '2026-12-20', sleepTimeSeconds: -5 }] });
  assert.deepEqual(sleep, { '2026-12-20': {} });
  assert.equal(mapHrvSummaries({ data: [{ calendarDate: '2026-12-20', lastNightAvg: 0 }] })['2026-12-20'].hrv, undefined);
  assert.equal(mapWeight({ dateWeightList: [{ calendarDate: '2026-12-20', weight: 78500 }] })['2026-12-20'].weightKg, 78.5);
  assert.equal(mapWeight({ dateWeightList: [{ calendarDate: '2026-12-20', weight: 78.5 }] })['2026-12-20'].weightKg, 78.5);
  assert.equal(mapBodyBattery({ reports: [{ date: '2026-12-20', bodyBatteryValuesArray: [[1, -1], [2, 40], [3, 77]] }] })['2026-12-20'].bodyBatteryMin, 40);
  assert.equal(mapStress([{ calendarDate: '2026-12-20', avgStressLevel: 25 }])['2026-12-20'].stressAvg, 25);
  assert.equal(mapVo2Max([{ calendarDate: '2026-12-20', vo2MaxValue: 51 }])['2026-12-20'].vo2max, 51);
});

test('applyGarminSyncResult maps all supported health fields into bounded daily summaries idempotently', () => {
  const state = { garmin: defaultGarminState() };
  const result = applyGarminSyncResult(state, garminPayload(), { now: 1000 });
  assert.equal(result.ok, true);
  const day = state.garmin.daily['2026-12-20'];
  assert.equal(day.steps, 9123);
  assert.equal(day.distanceM, 7840);
  assert.equal(day.restingHR, 47, 'daily heart-rate endpoint refreshes resting HR');
  assert.equal(day.activeCalories, 640);
  assert.equal(day.totalCalories, 2310);
  assert.equal(day.intensityMinutes, 40, 'vigorous minutes count double per Garmin convention');
  assert.equal(day.stressAvg, 29, 'stress endpoint overrides daily summary stress');
  assert.equal(day.hrv, 64);
  assert.equal(day.hrvStatus, 'balanced');
  assert.equal(day.sleepHours, 7.5);
  assert.equal(day.sleepScore, 82);
  assert.equal(day.sleepStages.deepMin, 90);
  assert.equal(day.bodyBatteryMin, 35);
  assert.equal(day.bodyBatteryMax, 82);
  assert.equal(day.bodyBatteryAtWake, 61);
  assert.equal(day.weightKg, 78.5);
  assert.equal(day.bodyFatPct, 17.4);
  assert.equal(day.vo2max, 52.4);
  assert.equal(day.spo2Avg, 97);
  assert.equal(day.spo2Min, 92);
  assert.equal(state.garmin.daily['2026-12-19'].steps, 4000);
  assert.equal(state.garmin.connected, true);
  assert.equal(state.garmin.lastSync, 1000);
  // per-field status is computed from real values; the optional steps fallback
  // endpoint failing does not invalidate the successful daily-summary steps.
  assert.equal(state.garmin.fieldStatus.steps.days, 2);
  assert.equal(state.garmin.fieldStatus.steps.error, false);
  assert.equal(state.garmin.fieldStatus.hrv.lastDate, '2026-12-20');
  assert.equal(describeGarminFieldStatus('hrv', state.garmin.fieldStatus.hrv).tone, 'ok');
  assert.equal(describeGarminFieldStatus('steps', state.garmin.fieldStatus.steps).text, '2 days · latest 2026-12-20');

  // Re-sync same range is idempotent and updates in place.
  applyGarminSyncResult(state, garminPayload(), { now: 2000 });
  assert.equal(Object.keys(state.garmin.daily).length, 2);
  assert.equal(state.garmin.lastSync, 2000);
  assert.ok(Object.keys(state).every((key) => key !== 'apiKey'));
});

test('failed endpoint preserves previous readings and records error; overall auth failure disconnects', () => {
  const state = { garmin: defaultGarminState() };
  applyGarminSyncResult(state, garminPayload(), { now: 1000 });
  const second = {
    ok: true,
    results: [{ endpoint: 'hrvSummaries', status: 500, body: null }],
  };
  applyGarminSyncResult(state, second, { now: 2000 });
  assert.equal(state.garmin.daily['2026-12-20'].hrv, 64, 'old value stays; never deleted on read failure');
  assert.equal(state.garmin.fieldStatus.hrv.error, true);
  assert.equal(state.garmin.fieldStatus.hrv.days, 1);

  const authFail = applyGarminSyncResult(state, { ok: false, code: 'key-rejected' }, { now: 3000 });
  assert.equal(authFail.ok, false);
  assert.equal(state.garmin.connected, false);
  assert.equal(state.garmin.lastError, 'key-rejected');
  assert.equal(state.garmin.daily['2026-12-20'].hrv, 64);
});

test('daily summaries are bounded to GARMIN_MAX_DAYS and sanitizer rejects credentials/oversized maps', () => {
  const daily = {};
  for (let i = 0; i < GARMIN_MAX_DAYS + 15; i += 1) {
    const date = new Date(Date.UTC(2025, 0, 1) + i * 86400000).toISOString().slice(0, 10);
    daily[date] = { steps: 1000 + i };
  }
  const clean = sanitizeGarminState({ daily, apiKey: 'secret', token: 'secret-token', configured: true, connected: true });
  assert.equal(Object.keys(clean.daily).length, GARMIN_MAX_DAYS);
  assert.equal(clean.configured, false);
  assert.equal(clean.connected, false);
  assert.equal(JSON.stringify(clean).includes('secret'), false);
  // invalid day shape is dropped
  const dropped = sanitizeGarminState({ daily: { '2026-12-20': { nonsense: 1, steps: 'NaN' } } });
  assert.deepEqual(dropped.daily, {});
});

test('migration v22 seeds Garmin provider state without touching existing data', () => {
  const state = {
    schemaVersion: 21,
    weeks: { '1': { lifts: { mon: { Squat: [{ w: '100', r: '5', c: true }] } } } },
    healthConnect: { hrv: [{ date: '2026-12-20', rmssd: 60 }] },
    activityRecordings: { fit_abcdef12: { id: 'fit_abcdef12' } },
  };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(state.garmin.connected, false);
  assert.equal(state.garmin.syncHealth, true);
  assert.deepEqual(state.garmin.daily, {});
  assert.equal(state.weeks['1'].lifts.mon.Squat[0].w, '100');
  assert.equal(state.healthConnect.hrv[0].rmssd, 60);
  assert.ok(state.activityRecordings.fit_abcdef12);
});

test('import validation strips Garmin credentials; merge keeps device connection and fills missing dates', () => {
  const detailed = sanitizeImportedStateDetailed({
    garmin: { apiKey: 'LEAK', token: 'LEAK2', configured: true, connected: true, daily: { '2026-12-20': { steps: 8000, restingHR: 50 } } },
  });
  assert.equal(JSON.stringify(detailed.state.garmin).includes('LEAK'), false);
  assert.equal(detailed.state.garmin.connected, false);
  assert.equal(detailed.state.garmin.daily['2026-12-20'].steps, 8000);

  const current = {
    schemaVersion: 22, settings: {},
    garmin: {
      ...defaultGarminState(), configured: true, connected: true,
      daily: { '2026-12-20': { steps: 9000 } },
    },
  };
  const imported = {
    schemaVersion: 22, settings: {},
    garmin: {
      ...defaultGarminState(), configured: true, connected: true,
      daily: { '2026-12-20': { steps: 100 }, '2026-12-19': { steps: 7000 } },
    },
  };
  const merged = mergeStates(current, imported).state;
  assert.equal(merged.garmin.configured, true);
  assert.equal(merged.garmin.connected, true);
  assert.equal(merged.garmin.daily['2026-12-20'].steps, 9000, 'local reading wins on shared date');
  assert.equal(merged.garmin.daily['2026-12-19'].steps, 7000, 'missing date is added');
});

test('connected health reader prefers Garmin, falls back to Health Connect, and surfaces conflicts without averaging', () => {
  const state = {
    garmin: { daily: { '2026-12-20': { steps: 9000, hrv: 64, restingHR: 48, sleepHours: 7.5 } } },
    healthConnect: {
      steps: [{ date: '2026-12-20', value: 4000, source: 'com.garmin.android.apps.connectmobile' }],
      hrv: [{ date: '2026-12-19', rmssd: 58 }],
      restingHR: [{ date: '2026-12-20', bpm: 48 }],
      sleep: [{ date: '2026-12-20', hours: 7.5 }],
    },
  };
  const steps = healthSeries(state, 'steps', { todayISO: '2026-12-20', days: 7 });
  assert.equal(steps.length, 1);
  assert.equal(steps[0].source, 'garmin');
  assert.equal(steps[0].value, 9000, 'never averaged to 6500');
  assert.equal(steps[0].conflicting, true);
  assert.equal(steps[0].alternatives[0].source, 'health-connect');
  const hrv = healthSeries(state, 'hrv', { todayISO: '2026-12-20', days: 7 });
  assert.deepEqual(hrv.map((row) => [row.date, row.value, row.source]), [
    ['2026-12-19', 58, 'health-connect'],
    ['2026-12-20', 64, 'garmin'],
  ]);
  assert.equal(sourceSwitchCount(hrv), 1);
  const latest = latestHealthReading(state, 'sleepHours', { todayISO: '2026-12-20', maxAgeDays: 2 });
  assert.equal(latest.status, 'current');
  assert.equal(latest.source, 'garmin');
  const stale = latestHealthReading({ garmin: { daily: { '2026-12-10': { steps: 9000 } } } }, 'steps', { todayISO: '2026-12-20', maxAgeDays: 2 });
  assert.equal(stale.status, 'stale');
  assert.equal(stale.stale, true);
  const missing = latestHealthReading({}, 'steps', { todayISO: '2026-12-20' });
  assert.equal(missing.value, null);
  assert.equal(missing.status, 'missing');
  const conflict = collectHealthReadings(state, 'restingHR', { todayISO: '2026-12-20', days: 7 });
  assert.equal(conflict[0].conflicting, false, 'same RHR from both providers is not a conflict');
  const summary = buildConnectedHealthSummary(state, { todayISO: '2026-12-20' });
  assert.equal(summary.metrics.find((m) => m.id === 'steps').latestValue, 9000);
  assert.equal(formatHealthValue('sleepHours', 7.5), '7.5 h');
});

async function withGarminBridge(handler, fn) {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.window = {
    __gmCB: {},
    HybridGarminBridge: {
      getAvailabilityStatus: () => 'AVAILABLE',
      ...handler,
    },
  };
  try { await fn(); }
  finally {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
    else delete globalThis.window;
  }
}

test('Garmin JS bridge keeps the API key out of state and only uses native status/sync payloads', async () => {
  assert.equal(isGarminBridgeAvailable(), false);
  assert.equal(getGarminBridgeAvailability(), 'NOT_SUPPORTED');
  const state = { garmin: defaultGarminState() };
  const seen = [];
  await withGarminBridge({
    getStatus: (id) => globalThis.window.__gmCB[id](JSON.stringify({ ok: true, configured: true, keyExpiresAt: null })),
    saveApiKey: (key, id) => {
      seen.push(key);
      globalThis.window.__gmCB[id](JSON.stringify({ ok: true, configured: true, connected: true, keyExpiresAt: null }));
    },
    clearCredentials: (id) => globalThis.window.__gmCB[id](JSON.stringify({ ok: true })),
    sync: (requestJson, id) => {
      const request = JSON.parse(requestJson);
      seen.push(request);
      globalThis.window.__gmCB[id](JSON.stringify(garminPayload()));
    },
    downloadActivity: (id, cb) => globalThis.window.__gmCB[cb](JSON.stringify({
      ok: true, fileName: 'activity.fit', size: 3, fitBase64: Buffer.from([1, 2, 3]).toString('base64'),
    })),
  }, async () => {
    assert.equal(isGarminBridgeAvailable(), true);
    assert.equal(getGarminBridgeAvailability(), 'AVAILABLE');
    await saveGarminApiKey(state, 'MY-PRIVATE-KEY', async () => true);
    assert.equal(seen[0], 'MY-PRIVATE-KEY');
    assert.equal(state.garmin.configured, true);
    assert.equal(JSON.stringify(state).includes('MY-PRIVATE-KEY'), false, 'key never enters app state');
    let saved = 0;
    const result = await syncGarmin(state, async () => { saved += 1; }, { today: '2026-12-20', days: 90, activityStart: 0, activityLimit: 25 });
    assert.equal(result.ok, true);
    assert.equal(saved, 1);
    assert.equal(seen[1].startDate, '2026-09-22');
    assert.equal(seen[1].endDate, '2026-12-20');
    assert.equal(seen[1].recentDays, 7);
    assert.equal(seen[1].activityLimit, 25);
    assert.equal(state.garmin.daily['2026-12-20'].steps, 9123);
    assert.equal(state.garmin.connected, true);

    await clearGarminCredentials(state, async () => true);
    assert.equal(state.garmin.configured, false);
    assert.equal(state.garmin.connected, false);
    assert.equal(state.garmin.daily['2026-12-20'].steps, 9123, 'disconnect keeps recorded health history');

    deleteGarminImportedHealthData(state);
    assert.deepEqual(state.garmin.daily, {});
    assert.deepEqual(state.garmin.fieldStatus, {});
  });
});

test('Garmin JS bridge surfaces sanitized storage failure categories without credentials', async () => {
  const state = { garmin: defaultGarminState() };
  let saveResult = { ok: false, code: 'storage-error', category: 'iv-unavailable' };
  await withGarminBridge({
    getStatus: (id) => globalThis.window.__gmCB[id](JSON.stringify({ ok: true, configured: false, tokenCached: false })),
    saveApiKey: (_key, id) => globalThis.window.__gmCB[id](JSON.stringify(saveResult)),
    sync: (requestJson, id) => globalThis.window.__gmCB[id](JSON.stringify({
      ok: false, code: 'storage-error', category: 'decryption-failed', results: [],
    })),
  }, async () => {
    await assert.rejects(
      saveGarminApiKey(state, 'SYNTHETIC-PRIVATE-KEY', async () => true),
      (err) => err.message === 'storage-iv-unavailable',
    );
    assert.equal(state.garmin.lastError, 'storage-iv-unavailable');
    assert.equal(state.garmin.configured, false);
    assert.equal(JSON.stringify(state).includes('SYNTHETIC-PRIVATE-KEY'), false);

    saveResult = { ok: false, configured: true, code: 'token-storage-error', category: 'preferences-write-failed' };
    await assert.rejects(
      saveGarminApiKey(state, 'SYNTHETIC-PRIVATE-KEY', async () => true),
      (err) => err.message === 'token-storage-error',
    );
    assert.equal(state.garmin.lastError, 'token-storage-error');
    assert.equal(state.garmin.configured, true);
    assert.equal(state.garmin.connected, false);

    saveResult = { ok: false, code: 'storage-error', category: 'NOT A SAFE CODE!' };
    await assert.rejects(
      saveGarminApiKey(state, 'SYNTHETIC-PRIVATE-KEY', async () => true),
      (err) => err.message === 'storage-error',
    );

    const synced = await syncGarmin(state, async () => true, { today: '2026-12-20', days: 1 });
    assert.equal(synced.ok, false);
    assert.equal(state.garmin.lastError, 'storage-decryption-failed');
    assert.equal(JSON.stringify(state).includes('SYNTHETIC-PRIVATE-KEY'), false);
  });
});

test('native base64 FIT payload decodes to bytes for the existing FIT engine', () => {
  const bytes = decodeGarminFitBase64(Buffer.from('FITDATA').toString('base64'));
  assert.equal(Buffer.from(bytes).toString(), 'FITDATA');
});
