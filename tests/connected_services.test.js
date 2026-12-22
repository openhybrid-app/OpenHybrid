// =============================================================================
// CONNECTED SERVICES + PRIVACY-SAFE DIAGNOSTICS TESTS
// Pure builders: provider status, unified fields, conflicts/source priority,
// sanitized export and escaped settings rendering.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConnectedDiagnostics, sanitizeDiagnosticsExport, describeProviderError,
} from '../js/health/connected-diagnostics.js';
import {
  renderConnectedServicesBody, renderConnectedDiagnosticsBody,
  renderGarminDetailBody, renderHealthConnectDetailBody, renderActivityMatchingBody,
} from '../js/health/connected-services-view.js';
import { defaultGarminState } from '../js/health/garmin-model.js';

function sampleState() {
  return {
    settings: { weightUnit: 'kg', distanceUnit: 'km', healthSourcePriority: 'garmin', modules: { health: true } },
    garmin: {
      ...defaultGarminState(),
      configured: true, connected: true, lastSync: 1766200000000, historyFrom: '2026-12-19',
      daily: {
        '2026-12-19': { steps: 7000, hrv: 58, restingHR: 50, sleepHours: 7.1, weightKg: 78.4 },
        '2026-12-20': {
          steps: 9123, restingHR: 48, hrv: 64, sleepHours: 7.5, sleepScore: 82,
          bodyBatteryMin: 35, bodyBatteryMax: 82, stressAvg: 31, vo2max: 52,
        },
      },
      activities: {
        '9001': { id: '9001', state: 'synced', recordingId: 'fit_abcdef12', title: 'Morning Run', startTs: 1766200000000 },
        '9002': { id: '9002', state: 'needs-review', title: '<img src=x onerror=alert(1)> Race', activityType: 'running', startTs: 1766210000000, candidateId: 'run:abc', candidateActivityId: 'run:abc' },
        '9003': { id: '9003', state: 'source-deleted', sourceDeleted: true, title: 'Deleted ride' },
      },
      fieldStatus: {
        hrv: { days: 2, lastDate: '2026-12-20', endpoint: 'hrvSummaries', error: false, updatedAt: 1 },
        restingHR: { days: 2, lastDate: '2026-12-20', endpoint: 'dailySummaries', error: false, updatedAt: 1 },
      },
    },
    healthConnect: {
      connected: true, lastSync: 1766200000000,
      hrv: [{ date: '2026-12-19', rmssd: 58, source: 'com.garmin.android.apps.connectmobile' }],
      restingHR: [{ date: '2026-12-20', bpm: 52, source: 'com.garmin.android.apps.connectmobile' }],
      sleep: [{ date: '2026-12-20', hours: 7.5 }],
      steps: [{ date: '2026-12-20', value: 4000, count: 4000 }],
      syncFields: { steps: true, restingHR: true, hrv: true, sleep: true },
      fieldStatus: {
        steps: { selected: true, permission: 'granted', error: false, days: 1, lastDate: '2026-12-20', updatedAt: 1 },
        restingHR: { selected: true, permission: 'granted', error: false, days: 1, lastDate: '2026-12-20', updatedAt: 1 },
        hrv: { selected: true, permission: 'denied', error: false, days: 0, lastDate: null, updatedAt: 1 },
        sleep: { selected: true, permission: 'granted', error: true, days: 0, lastDate: null, updatedAt: 1 },
      },
      background: { syncedAt: '2026-12-20T08:00:00Z', grantedFields: ['steps', 'restingHR'], fieldCount: 2 },
    },
    weeks: {}, activityTitles: {}, activityRecordings: { fit_abcdef12: { id: 'fit_abcdef12', linkedActivityId: 'run:fit_abcdef12' } }, activityTypeOverrides: {},
  };
}

test('diagnostics reports real provider status, field availability, conflicts and errors without inventing data', () => {
  const diag = buildConnectedDiagnostics(sampleState(), { todayISO: '2026-12-20', now: 1234 });
  const g = diag.providers.garmin;
  assert.equal(g.connected, true);
  assert.equal(g.storedDays, 2);
  assert.equal(g.activitiesTracked, 3);
  assert.equal(g.activityStates.synced, 1);
  assert.equal(g.activityStates['needs-review'], 1);
  assert.equal(g.sourceDeletedCount, 1);
  const hrvField = g.healthFields.find((field) => field.id === 'hrv');
  assert.equal(hrvField.readings, 2);
  assert.equal(hrvField.latestDate, '2026-12-20');
  assert.equal(hrvField.latestValue, 64);
  const respiration = g.healthFields.find((field) => field.id === 'steps');
  assert.equal(respiration.readings, 2);
  const hc = diag.providers.healthConnect;
  assert.equal(hc.connected, true);
  assert.equal(hc.background.fieldCount, 2);
  const hcHrv = hc.healthFields.find((field) => field.id === 'hrv');
  assert.equal(hcHrv.permission, 'denied');
  assert.equal(hcHrv.latestDate, '2026-12-19');
  const hcSleep = hc.healthFields.find((field) => field.id === 'sleep');
  assert.equal(hcSleep.error, true);
  // Unified fields expose a conflict on steps for 2026-12-20 (Garmin preferred).
  const steps = diag.unifiedFields.find((field) => field.id === 'steps');
  assert.equal(steps.latestSource, 'garmin');
  assert.equal(steps.conflictDays, 1);
  assert.equal(steps.readings, 2);
  const missing = diag.unifiedFields.find((field) => field.id === 'bodyFatPct');
  assert.equal(missing.freshness, 'missing');
  assert.equal(missing.readings, 0);
  assert.equal(missing.latestValue, null);
});

test('source priority switches the chosen reading without averaging', () => {
  const state = sampleState();
  state.settings.healthSourcePriority = 'health-connect';
  const diag = buildConnectedDiagnostics(state, { todayISO: '2026-12-20' });
  const steps = diag.unifiedFields.find((field) => field.id === 'steps');
  assert.equal(steps.latestSource, 'health-connect');
  const rhr = diag.unifiedFields.find((field) => field.id === 'restingHR');
  assert.equal(rhr.latestSource, 'health-connect');
  assert.equal(rhr.latestValue, 52);
  // A field Garmin has but Health Connect does not still falls back to Garmin.
  const sleepScore = diag.unifiedFields.find((field) => field.id === 'sleepScore');
  assert.equal(sleepScore.latestSource, 'garmin');
});

test('sanitized diagnostic export strips credentials, values, titles, ids, raw payloads and coordinates', () => {
  const state = sampleState();
  state.garmin.apiKey = 'SHOULD_NOT_EXPORT';
  state.garmin.token = 'TOKEN_SHOULD_NOT_EXPORT';
  state.garmin.activities['9002'].title = 'Secret trail at -33.8688,151.2093';
  const diag = buildConnectedDiagnostics(state, { todayISO: '2026-12-20', appVersion: '0.26.0', buildId: 'b123', now: 1766200000000 });
  const raw = JSON.stringify(diag);
  const clean = sanitizeDiagnosticsExport(diag);
  const text = JSON.stringify(clean);
  assert.equal(clean.kind, 'openhybrid-connected-health-diagnostics');
  assert.equal(clean.version, 1);
  assert.equal(clean.providers.garmin.connected, true);
  assert.equal(clean.providers.garmin.storedDays, 2);
  assert.equal(clean.providers.garmin.healthFields.find((f) => f.id === 'hrv').latestDate, '2026-12-20');
  for (const forbidden of [
    'SHOULD_NOT_EXPORT', 'TOKEN_SHOULD_NOT_EXPORT', 'Secret trail', '-33.8688', '151.2093',
    'Morning Run', 'Raw payload', '64', '9123', '78.4',
  ]) {
    assert.equal(text.includes(forbidden), false, `export must not include ${forbidden}`);
  }
  assert.equal(text.includes('latestValue'), false);
  assert.equal(text.includes('reviewItems'), false);
  // The in-memory diagnostic model never contains credentials either.
  assert.equal(raw.includes('SHOULD_NOT_EXPORT'), false);
  assert.equal(raw.includes('TOKEN_SHOULD_NOT_EXPORT'), false);
});

test('error copy explains actionable failures and never echoes credentials', () => {
  assert.match(describeProviderError('key-rejected'), /Garmin rejected the saved key/);
  assert.match(describeProviderError('rate-limited'), /Wait a few minutes/);
  assert.match(describeProviderError('permissions-revoked'), /permissions were revoked/);
  assert.match(describeProviderError('storage-encryption-failed'), /could not be encrypted/);
  assert.match(describeProviderError('storage-iv-unavailable'), /secure encryption value/);
  assert.match(describeProviderError('storage-key-generation-failed'), /create the secure storage key/);
  assert.match(describeProviderError('token-storage-error'), /login token could not be cached/);
  assert.equal(describeProviderError(''), 'No error recorded.');
  assert.equal(describeProviderError('weird-code').includes('weird-code'), true);
});

test('connected services primary page is a concise list of service destinations', () => {
  const html = renderConnectedServicesBody(sampleState());
  assert.match(html, /data-context="connections.garmin"/);
  assert.match(html, /data-context="connections.health-connect"/);
  assert.match(html, /data-context="connections.matching"/);
  assert.match(html, /data-context="connections.diagnostics"/);
  assert.match(html, /data-action="import-fit-files"/);
  assert.match(html, /data-action="open-activities"/);
  assert.match(html, /Data sources &amp; diagnostics/);
  assert.match(html, /Garmin Connect/);
  assert.match(html, /Health Connect/);
  assert.match(html, /Activity matching/);
  assert.match(html, /Connected · Synced/);
  // Provider config, fields and diagnostics live on their detail pages, not here.
  assert.equal(html.includes('data-hc-field='), false);
  assert.equal(html.includes('id="hcStatusCard"'), false);
  assert.equal(html.includes('garminApiKeyInput'), false);
  assert.equal(html.includes('SHOULD_NOT_EXPORT'), false);
});

function withNativeBridges(fn) {
  const prevWindow = globalThis.window;
  globalThis.window = {
    ...(prevWindow || {}),
    HybridGarminBridge: { getAvailabilityStatus: () => 'AVAILABLE' },
    HybridHealthBridge: { getAvailabilityStatus: () => 'AVAILABLE' },
  };
  try { return fn(); } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
}

test('Garmin detail keeps setup, sync scope, measurements and connection management', () => {
  const html = withNativeBridges(() => renderGarminDetailBody(sampleState()));
  assert.match(html, /id="garminProviderCard"/);
  assert.match(html, /id="garminStatusLabel"/);
  assert.match(html, /id="garminSyncNowBtn"|data-action="garmin-sync-now"/);
  assert.match(html, /data-action="garmin-import-history"/);
  assert.match(html, /data-garmin-sync-toggle="health"/);
  assert.match(html, /data-garmin-sync-toggle="activities"/);
  assert.match(html, /Available measurements/);
  assert.match(html, /Stored health data/);
  assert.match(html, /data-action="garmin-disconnect"/);
  assert.match(html, /garminApiKeyInput/);
  const disconnected = sampleState();
  disconnected.garmin.configured = false;
  disconnected.garmin.connected = false;
  const off = withNativeBridges(() => renderGarminDetailBody(disconnected));
  assert.match(off, /id="garminConnectBtn"/);
  assert.match(off, /data-action="garmin-connect"/);
  assert.equal(off.includes('data-action="garmin-sync-now"'), false);
});

test('Health Connect detail keeps field controls, sync, delivery and deletion separated', () => {
  const html = renderHealthConnectDetailBody(sampleState());
  assert.match(html, /id="hcStatusCard"/);
  assert.match(html, /id="hcSyncNowBtn"/);
  assert.match(html, /id="settingsStepGoal"/);
  assert.ok((html.match(/data-hc-field=/g) || []).length === 4, 'exactly four Health Connect field switches');
  assert.match(html, /Measurements/);
  assert.match(html, /data-action="hc-delete-data"/);
  assert.match(html, /Disconnect Health Connect/);
  const disconnected = sampleState();
  disconnected.healthConnect.connected = false;
  const off = renderHealthConnectDetailBody(disconnected);
  assert.match(off, /Connect Health Connect first/);
  assert.match(off, /Not connected/);
  assert.match(off, /openHybrid Android app/);
  assert.equal(off.includes('id="hcConnectBtn"'), false, 'no dead Connect button without the Android bridge');
  assert.equal(off.includes('data-action="hc-toggle-connect"'), false);
  assert.equal((off.match(/Connect Health Connect first/g) || []).length, 1, 'disabled reason is stated once, not repeated per row');
  assert.equal(off.includes('id="hcSyncNowBtn"'), false);

  const available = withHealthBridge(() => renderHealthConnectDetailBody(disconnected));
  assert.match(available, /id="hcConnectBtn"/);
  assert.match(available, /data-action="hc-toggle-connect"/);
  assert.doesNotMatch(available, /Android app only/);
});

function withHealthBridge(fn) {
  const prevWindow = globalThis.window;
  globalThis.window = {
    ...(prevWindow || {}),
    HybridHealthBridge: { getAvailabilityStatus: () => 'AVAILABLE' },
  };
  try { return fn(); } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
}

test('Health Connect delete and matching empty states do not duplicate or lie', () => {
  const empty = sampleState();
  empty.healthConnect = { connected: false, syncFields: { steps: true, restingHR: false, hrv: false, sleep: false }, fieldStatus: {} };
  const html = renderHealthConnectDetailBody(empty);
  assert.match(html, /No stored readings/);
  assert.equal(html.includes('data-action="hc-delete-data"'), false);

  const clean = sampleState();
  clean.garmin.activities = { '9001': { id: '9001', state: 'synced' } };
  const matching = renderActivityMatchingBody(clean);
  assert.equal((matching.match(/No recordings need review/g) || []).length, 1);
  assert.equal(matching.includes('id="activityMatchingSummary"'), false);
});

test('activity matching compares candidates, escapes review text and offers clear actions', () => {
  const state = sampleState();
  state.garmin.activities['9002'] = {
    id: '9002', state: 'needs-review', title: '<img src=x onerror=alert(1)>', activityType: 'running',
    startTs: Date.parse('2026-12-20T07:00:00+11:00'), durationSec: 2400, avgHR: 150,
  };
  const html = renderActivityMatchingBody(state);
  assert.match(html, /Garmin Connect/);
  assert.match(html, /OpenHybrid/);
  assert.match(html, /data-action="garmin-review-separate"/);
  assert.match(html, /data-action="garmin-review-ignore"/);
  assert.match(html, /waiting for your decision/);
  assert.equal(html.includes('<img src=x onerror=alert(1)>'), false);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.equal(html.includes('SHOULD_NOT_EXPORT'), false);
});

test('diagnostics page renders field availability, errors and sanitized export controls', () => {
  const html = renderConnectedDiagnosticsBody(sampleState());
  assert.match(html, /Connection status/);
  assert.match(html, /Field availability/);
  assert.match(html, /Garmin fields/);
  assert.match(html, /Health Connect fields/);
  assert.match(html, /Download diagnostics/);
  assert.match(html, /What is excluded/);
  assert.match(html, /2 stored days/);
  assert.match(html, /last read failed/i);
  assert.match(html, /No credentials, tokens/);
});
