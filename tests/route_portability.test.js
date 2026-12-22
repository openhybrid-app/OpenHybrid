// ==========================================
// ROUTE PORTABILITY TEST (tests/route_portability.test.js)
// ------------------------------------------
// GPS routes live in IndexedDB, not appState, so they used to vanish on
// export/import. These prove the versioned envelope carries them, validates
// them, survives round-trips, stays backward-compatible with legacy exports,
// and rejects malformed / oversized / duplicate-prone payloads.
// Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  wrapExport, parseImport, sanitizeRoutes, sanitizeRouteRecords,
  isUnsupportedExportVersion, EXPORT_FORMAT, EXPORT_VERSION, ROUTE_LIMITS,
} from '../js/state/route-portability.js';
import { MIGRATION_META_KEY } from '../js/state/route-identity.js';

const sampleState = () => ({ currentWeek: '3', weeks: { 1: { lifts: {} }, 3: { runs: {} } } });
const sampleRoutes = () => ({
  '1_mon': [[51.5, -0.12], [51.51, -0.13], [51.52, -0.14]],
  '3_wed': [[40.0, -70.0], [40.01, -70.01]],
});
const completeRead = (count) => ({ routeRead: { complete: true, count } });

const sampleRecords = () => ([
  {
    id: 'route:run_one', sessionId: 'run_one', activationId: 'act_1', programId: 'hybrid',
    week: '1', day: 'mon', localDate: '2026-07-13', startTs: 100, updatedTs: 101,
    quality: {
      version: 1, confidence: 'high', rawPointCount: 5, acceptedPointCount: 5,
      rejectedPointCount: 0,
      rejected: { invalid: 0, poorAccuracy: 0, jitter: 0, timestamp: 0, teleport: 0 },
      rawDistanceKm: 0.044, filteredDistanceKm: 0.044, distanceRemovedKm: 0,
      avgAccuracyM: 8, maxObservedSpeedMps: 11.1, segmentBreaks: 0,
    },
    coordinates: [[51.5, -0.12], [51.51, -0.13]],
  },
  {
    id: 'route:run_two', sessionId: 'run_two', activationId: 'act_1', programId: 'hybrid',
    week: '1', day: 'mon', localDate: '2026-07-13', startTs: 200, updatedTs: 201,
    coordinates: [[51.6, -0.22], [51.61, -0.23]],
  },
]);

test('export → import round-trips state AND routes', () => {
  const wrapped = wrapExport(sampleState(), sampleRoutes());
  assert.equal(wrapped.format, EXPORT_FORMAT);
  assert.equal(wrapped.version, EXPORT_VERSION);
  const parsed = parseImport(JSON.parse(JSON.stringify(wrapped)));
  assert.ok(parsed);
  assert.equal(parsed.legacy, false);
  assert.equal(parsed.state.currentWeek, '3');
  assert.deepEqual(parsed.routes['1_mon'], [[51.5, -0.12], [51.51, -0.13], [51.52, -0.14]]);
  assert.equal(Object.keys(parsed.routes).length, 2);
});

test('legacy raw-appState export still imports (no routes)', () => {
  const parsed = parseImport(sampleState()); // pre-v2 shape
  assert.ok(parsed);
  assert.equal(parsed.legacy, true);
  assert.deepEqual(parsed.routes, {});
  assert.deepEqual(parsed.routeRecords, []);
  assert.equal(parsed.state.currentWeek, '3');
});

test('an export with no routes yields an empty routes map, not undefined', () => {
  const wrapped = wrapExport(sampleState(), {});
  const parsed = parseImport(wrapped);
  assert.deepEqual(parsed.routes, {});
  assert.deepEqual(parsed.routeRecords, []);
});

test('v4 rich records preserve same-day routes and quality audit metadata', () => {
  const wrapped = wrapExport(sampleState(), sampleRecords());
  const parsed = parseImport(JSON.parse(JSON.stringify(wrapped)));
  assert.ok(parsed);
  assert.deepEqual(parsed.routes, {});
  assert.equal(parsed.routeRecords.length, 2);
  assert.deepEqual(parsed.routeRecords.map(r => r.id), ['route:run_one', 'route:run_two']);
  assert.deepEqual(parsed.routeRecords.map(r => r.sessionId), ['run_one', 'run_two']);
  assert.equal(parsed.routeRecords[0].slotKey, parsed.routeRecords[1].slotKey);
  assert.equal(parsed.routeRecords[0].quality.confidence, 'high');
  assert.equal(parsed.routeRecords[1].quality, null);
});

test('v3 rich-record envelopes remain importable without quality metadata', () => {
  const parsed = parseImport({
    format: EXPORT_FORMAT,
    version: 3,
    state: sampleState(),
    routeRecords: sampleRecords().map(({ quality, ...record }) => record),
  });
  assert.ok(parsed);
  assert.equal(parsed.routeRecords.length, 2);
  assert.ok(parsed.routeRecords.every((record) => record.quality === null));
});

test('v2 route-map envelope remains importable', () => {
  const parsed = parseImport({
    format: EXPORT_FORMAT,
    version: 2,
    state: sampleState(),
    routes: sampleRoutes(),
  });
  assert.ok(parsed);
  assert.equal(parsed.routeRecords.length, 0);
  assert.equal(Object.keys(parsed.routes).length, 2);
});

test('re-importing the same file is idempotent by key (no duplicate routes)', () => {
  const wrapped = wrapExport(sampleState(), sampleRoutes());
  const a = parseImport(wrapped).routes;
  const b = parseImport(wrapped).routes;
  // Same keys, same data — a putRoutes(a) then putRoutes(b) overwrites by key.
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort());
  assert.deepEqual(a, b);
});

test('malformed points/routes are dropped, valid ones kept', () => {
  const { routes, dropped } = sanitizeRoutes({
    '1_mon': [[51.5, -0.1], [51.6, -0.2]],       // ok
    '2_tue': [[999, 0], ['x', 'y'], [10, 10]],    // only 1 valid point → dropped
    '3_bad key!': [[1, 2], [3, 4]],               // bad key → dropped
    '4_wed': 'not-an-array',                       // dropped
    '5_thu': [[1, 2]],                             // <2 points → dropped
  });
  assert.deepEqual(Object.keys(routes), ['1_mon']);
  assert.ok(dropped >= 4);
});

test('route sanitizers retain bounded issue details for the import error log', () => {
  const legacy = sanitizeRoutes({
    '1_mon': [[51.5, -0.1], ['bad', 2], [51.6, -0.2]],
    'bad key': [[1, 2], [3, 4]],
  });
  assert.equal(legacy.dropped, 2, 'a partially repaired route and a rejected route are both reported');
  assert.equal(legacy.issues.length, 2);
  assert.match(legacy.issues[0].reason, /invalid GPS point/);
  assert.equal(legacy.issues[1].id, 'bad key');

  const records = sanitizeRouteRecords([
    { id: 'route:ok', sessionId: 'ok', week: '1', day: 'mon', coordinates: [[1, 2], [3, 4]] },
    { id: 'route:bad', sessionId: 'wrong', week: '1', day: 'tue', coordinates: [[1, 2], [3, 4]] },
  ]);
  assert.equal(records.dropped, 1);
  assert.equal(records.issues[0].id, 'route:bad');
});

test('out-of-range coordinates are rejected', () => {
  const { routes } = sanitizeRoutes({ '1_mon': [[91, 0], [0, 181], [45, 45]] });
  // Only [45,45] is valid → route has <2 points → dropped entirely.
  assert.deepEqual(routes, {});
});

test('oversized route is capped, not accepted wholesale', () => {
  const huge = Array.from({ length: ROUTE_LIMITS.maxPointsPerRoute + 500 }, (_, i) => [10 + i * 1e-6, 10]);
  const { routes } = sanitizeRoutes({ '1_mon': huge });
  assert.equal(routes['1_mon'].length, ROUTE_LIMITS.maxPointsPerRoute);
});

test('too many routes are capped', () => {
  const many = {};
  for (let i = 0; i < ROUTE_LIMITS.maxRoutes + 50; i++) many[`${i}_mon`] = [[10, 10], [11, 11]];
  const { routes } = sanitizeRoutes(many);
  assert.ok(Object.keys(routes).length <= ROUTE_LIMITS.maxRoutes);
});

test('extra per-point fields are stripped to [lat,lng]', () => {
  const { routes } = sanitizeRoutes({ '1_mon': [[51.5, -0.1, 5, 12345], [51.6, -0.2, 3, 12346]] });
  assert.deepEqual(routes['1_mon'], [[51.5, -0.1], [51.6, -0.2]]);
});

test('rich record sanitizer strips point extras and rejects duplicate or malformed identities', () => {
  const records = sampleRecords();
  records[0].coordinates = [[51.5, -0.1, 123], [51.6, -0.2, 456]];
  records.push({ ...records[0] }); // duplicate id
  records.push({ ...records[1], id: '', coordinates: [[1, 2], [3, 4]] });
  records.push({ ...records[1], id: 'route:bad-day', day: 'bad day' });
  const { routeRecords, dropped } = sanitizeRouteRecords(records);
  assert.equal(routeRecords.length, 2);
  assert.deepEqual(routeRecords[0].coordinates, [[51.5, -0.1], [51.6, -0.2]]);
  assert.ok(dropped >= 3);
});

test('garbage / non-object payloads import as null (rejected)', () => {
  assert.equal(parseImport(null), null);
  assert.equal(parseImport('nope'), null);
  assert.equal(parseImport({ format: EXPORT_FORMAT, state: { junk: true } }), null);
  assert.equal(parseImport({ random: 1 }), null);
});

// ── Section 0: the envelope names the STATE version, not just its own ──────

test('the envelope carries schemaVersion so the importer knows what to migrate', () => {
  const wrapped = wrapExport({ ...sampleState(), schemaVersion: 18 }, {});
  assert.equal(wrapped.schemaVersion, 18);
  assert.equal(wrapped.version, EXPORT_VERSION, 'the envelope version is separate from the state version');
  const parsed = parseImport(JSON.parse(JSON.stringify(wrapped)));
  assert.equal(parsed.meta.schemaVersion, 18);
  assert.equal(parsed.meta.formatVersion, EXPORT_VERSION);
  assert.equal(typeof parsed.meta.exportedAt, 'string');
});

test('an envelope without schemaVersion still imports and reports null', () => {
  const wrapped = wrapExport(sampleState(), {});
  const stripped = { ...wrapped };
  delete stripped.schemaVersion;
  const parsed = parseImport(stripped);
  assert.ok(parsed);
  assert.equal(parsed.meta.schemaVersion, null);
});

test('parseImport carries route sanitizer drops to the caller', () => {
  const parsed = parseImport({
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    schemaVersion: 18,
    state: sampleState(),
    routeRecords: [
      { id: 'route:bad', sessionId: 'wrong', week: '1', day: 'mon', coordinates: [[1, 2], [3, 4]] },
    ],
    routes: { 'invalid key': [[1, 2], [3, 4]] },
  });
  assert.equal(parsed.routeDropCount, 2);
  assert.equal(parsed.routeDrops.length, 2);
  assert.ok(parsed.routeDrops.every((entry) => entry.kind === 'route'));
});

test('an unsupported future envelope version is refused before route repair', () => {
  const future = { ...wrapExport(sampleState(), {}), version: EXPORT_VERSION + 1 };
  assert.equal(isUnsupportedExportVersion(future), true);
  assert.equal(parseImport(future), null);
  assert.equal(isUnsupportedExportVersion({ format: 'other', version: 99 }), false);
});

test('a legacy raw state whose currentWeek is 0 is a valid backup', () => {
  // `0` is a real program-week value (a plan that has not advanced yet). The old
  // truthiness check refused the file as "unrecognised".
  const state = { currentWeek: 0, weeks: { 1: { lifts: {} } } };
  const parsed = parseImport(state);
  assert.ok(parsed, 'currentWeek 0 is accepted');
  assert.equal(parsed.legacy, true);
  assert.equal(parsed.state.currentWeek, 0);
});

test('the legacy raw-state meta is explicit rather than missing', () => {
  const parsed = parseImport({ ...sampleState(), schemaVersion: 12 });
  assert.deepEqual(parsed.meta, {
    schemaVersion: 12, appVersion: null, exportedAt: null, formatVersion: null,
  });
});

test('an empty weeks map is still an openHybrid state', () => {
  // A freshly set-up device exports an empty week map. The old check required at
  // least one week, so "export on the old phone, import on the new one" failed
  // for anyone who had not logged yet — with "unrecognised file".
  const parsed = parseImport({ currentWeek: '1', weeks: {} });
  assert.ok(parsed);
  assert.deepEqual(parsed.state.weeks, {});
  assert.equal(parsed.meta.schemaVersion, null);
});

test('wrapExport records complete coverage only from affirmative route-read evidence', () => {
  assert.deepEqual(wrapExport(sampleState(), [], completeRead(0)).routeCoverage, {
    complete: true, source: 'records', count: 0, reason: 'complete-route-read',
  });
  assert.deepEqual(wrapExport(sampleState(), sampleRecords(), completeRead(2)).routeCoverage, {
    complete: true, source: 'records', count: 2, reason: 'complete-route-read',
  });
  assert.deepEqual(wrapExport(sampleState(), sampleRoutes(), completeRead(2)).routeCoverage, {
    complete: true, source: 'routes', count: 2, reason: 'complete-route-read',
  });

  // No evidence, a failed read, a count mismatch or a sanitizer repair must
  // never produce a complete marker.
  assert.equal(wrapExport(sampleState(), sampleRecords()).routeCoverage.complete, false);
  assert.equal(wrapExport(sampleState(), [], { routeRead: { complete: false, count: 0 } }).routeCoverage.complete, false);
  assert.equal(wrapExport(sampleState(), sampleRecords(), completeRead(3)).routeCoverage.complete, false);
  const repaired = wrapExport(sampleState(), [
    ...sampleRecords(),
    { id: 'route:bad', week: '1', day: 'mon', coordinates: [[1, 2]] },
  ], completeRead(3));
  assert.equal(repaired.routeCoverage.complete, false);
  assert.equal(repaired.routeCoverage.count, 2);
});

test('an incomplete export cannot authorise destructive GPS replacement', () => {
  const repaired = wrapExport(sampleState(), [
    ...sampleRecords(),
    { id: 'route:bad', week: '1', day: 'mon', coordinates: [[1, 2]] },
  ], completeRead(3));
  const repairedParsed = parseImport(repaired);
  assert.equal(repairedParsed.routeScope.verified, false);

  const truncated = wrapExport(sampleState(), sampleRecords(), completeRead(3));
  assert.equal(parseImport(truncated).routeScope.verified, false);

  const unavailable = wrapExport(sampleState(), [], { routeRead: { complete: false, count: 0 } });
  assert.equal(parseImport(unavailable).routeScope.verified, false);
});

test('route scope is verified only with a supported version, required fields and a matching marker', () => {
  const emptyV4 = parseImport(wrapExport(sampleState(), [], completeRead(0)));
  assert.deepEqual(emptyV4.routeScope, {
    verified: true, source: 'records', count: 0, reason: 'rich-records',
  });

  const richV4 = parseImport(wrapExport(sampleState(), sampleRecords(), completeRead(2)));
  assert.deepEqual(richV4.routeScope, {
    verified: true, source: 'records', count: 2, reason: 'rich-records',
  });

  // A v4 map-only export follows the payload that is actually written.
  const mapV4 = parseImport(wrapExport(sampleState(), sampleRoutes(), completeRead(2)));
  assert.deepEqual(mapV4.routeScope, {
    verified: true, source: 'routes', count: 2, reason: 'legacy-route-map',
  });

  const richV3 = parseImport({
    format: EXPORT_FORMAT,
    version: 3,
    state: sampleState(),
    routeRecords: sampleRecords(),
    routeCoverage: { complete: true, source: 'records', count: 2 },
  });
  assert.equal(richV3.routeScope.verified, true);
  assert.equal(richV3.routeScope.count, 2);

  const emptyV2 = parseImport({
    format: EXPORT_FORMAT,
    version: 2,
    state: sampleState(),
    routes: {},
    routeCoverage: { complete: true, source: 'routes', count: 0 },
  });
  assert.deepEqual(emptyV2.routeScope, {
    verified: true, source: 'routes', count: 0, reason: 'legacy-route-map',
  });

  const mapV2 = parseImport({
    format: EXPORT_FORMAT,
    version: 2,
    state: sampleState(),
    routes: sampleRoutes(),
    routeCoverage: { complete: true, source: 'routes', count: 2 },
  });
  assert.deepEqual(mapV2.routeScope, {
    verified: true, source: 'routes', count: 2, reason: 'legacy-route-map',
  });
});

test('historical, missing, ambiguous or repaired payloads never prove GPS coverage', () => {
  const legacy = parseImport(sampleState());
  assert.deepEqual(legacy.routeScope, {
    verified: false, source: 'none', count: 0, reason: 'legacy-state',
  });

  // The old state-only snapshot was wrapped as an empty v4 envelope.
  const historicalEmpty = parseImport({
    format: EXPORT_FORMAT, version: 4, state: sampleState(), routeRecords: [], routes: {},
  });
  assert.equal(historicalEmpty.routeScope.verified, false);
  assert.equal(historicalEmpty.routeScope.reason, 'missing-coverage');

  // A non-empty payload without the marker is still not allowed to delete.
  const historicalRich = parseImport({
    format: EXPORT_FORMAT, version: 4, state: sampleState(), routeRecords: sampleRecords(), routes: {},
  });
  assert.equal(historicalRich.routeScope.verified, false);
  assert.equal(historicalRich.routeScope.reason, 'missing-coverage');

  const missingField = parseImport({
    format: EXPORT_FORMAT,
    version: 4,
    state: sampleState(),
    routeRecords: sampleRecords(),
    routeCoverage: { complete: true, source: 'records', count: 2 },
  });
  assert.equal(missingField.routeScope.verified, false);
  assert.equal(missingField.routeScope.reason, 'incomplete-payload');

  const countMismatch = parseImport({
    format: EXPORT_FORMAT,
    version: 4,
    state: sampleState(),
    routeRecords: sampleRecords(),
    routes: {},
    routeCoverage: { complete: true, source: 'records', count: 1 },
  });
  assert.equal(countMismatch.routeScope.verified, false);
  assert.equal(countMismatch.routeScope.reason, 'coverage-mismatch');

  // Both rich records and a legacy map cannot be one unambiguous scope.
  const mixed = parseImport({
    format: EXPORT_FORMAT,
    version: 4,
    state: sampleState(),
    routeRecords: sampleRecords(),
    routes: sampleRoutes(),
    routeCoverage: { complete: true, source: 'records', count: 2 },
  });
  assert.equal(mixed.routeScope.verified, false);
  assert.equal(mixed.routeScope.reason, 'ambiguous-payload');

  const repaired = parseImport({
    format: EXPORT_FORMAT,
    version: 4,
    state: sampleState(),
    routeRecords: [
      { id: 'route:bad', sessionId: 'wrong', week: '1', day: 'mon', coordinates: [[1, 2], [3, 4]] },
    ],
    routes: {},
    routeCoverage: { complete: true, source: 'records', count: 1 },
  });
  assert.equal(repaired.routeScope.verified, false);
  assert.equal(repaired.routeScope.reason, 'route-repairs');

  const unsupported = parseImport({
    format: EXPORT_FORMAT,
    version: 1,
    state: sampleState(),
    routeRecords: sampleRecords(),
    routes: {},
    routeCoverage: { complete: true, source: 'records', count: 2 },
  });
  assert.equal(unsupported.routeScope.verified, false);
  assert.equal(unsupported.routeScope.reason, 'unsupported-version');
});

test('reserved migration ids are dropped before they can establish coverage', () => {
  const reserved = sanitizeRouteRecords([{
    id: MIGRATION_META_KEY, week: '1', day: 'mon', coordinates: [[1, 2], [3, 4]],
  }]);
  assert.deepEqual(reserved.routeRecords, []);
  assert.equal(reserved.dropped, 1);
  assert.match(reserved.issues[0].reason, /reserved/i);

  const parsed = parseImport({
    format: EXPORT_FORMAT,
    version: 4,
    state: sampleState(),
    routeRecords: [{
      id: MIGRATION_META_KEY, week: '1', day: 'mon', coordinates: [[1, 2], [3, 4]],
    }],
    routes: {},
    routeCoverage: { complete: true, source: 'records', count: 1 },
  });
  assert.equal(parsed.routeScope.verified, false);
  assert.equal(parsed.routeScope.reason, 'route-repairs');
  assert.equal(parsed.routeDropCount, 1);
});
