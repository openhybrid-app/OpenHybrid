// Legacy v2–v4 JSON backup streaming scanner contracts (oversized v4 fallback).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLegacyBackupEvents, LegacyStreamError } from '../js/portability/legacy-backup-stream.js';

function bigEnvelope(streamCount = 120) {
  const streams = Array.from({ length: streamCount }, (_, i) => ({
    id: `fit_${i.toString(16).padStart(16, '0')}`,
    version: 1,
    samples: Array.from({ length: 50 }, (_, j) => ({ timestamp: 1797056100000 + j * 1000, hr: 120 + (j % 30) })),
    laps: [], sessions: [], events: [], pauses: [], sets: [], lengths: [], workouts: [], workoutSteps: [], developerFields: [],
    routeCoordinates: [[-33.86 + i * 0.0001, 151.2 - i * 0.0001]],
    meta: { localDate: '2026-12-12' },
  }));
  return {
    format: 'openhybrid-export',
    version: 4,
    schemaVersion: 21,
    exportedAt: '2026-12-19T00:00:00.000Z',
    appVersion: '0.21.0',
    state: { schemaVersion: 21, currentWeek: '1', weeks: { 1: { lifts: {} } }, settings: { sex: 'female', name: 'Synthetic' } },
    routeRecords: [{
      id: 'route:run-1', sessionId: 'run-1', activationId: 'act-1', week: '1', day: 'mon',
      localDate: '2026-12-12', coordinates: [[1, 2], [3, 4]],
    }],
    routes: {},
    routeCoverage: { complete: true, source: 'records', count: 1, reason: 'complete-route-read' },
    activityStreams: streams,
    activityStreamsCoverage: { complete: true, count: streams.length, reason: 'complete-stream-read' },
  };
}

test('streams top-level fields and array items from small chunks with exact order', async () => {
  const envelope = bigEnvelope(5);
  const bytes = new TextEncoder().encode(JSON.stringify(envelope, null, 2));
  const fields = new Map();
  const streams = [];
  const routeRecords = [];
  const arrayCounts = {};
  for await (const event of readLegacyBackupEvents(new Blob([bytes]), { chunkBytes: 1024 })) {
    if (event.type === 'field') fields.set(event.key, event.value);
    else if (event.type === 'stream') streams.push(event.value);
    else if (event.type === 'routeRecord') routeRecords.push(event.value);
    else if (event.type === 'array-count') arrayCounts[event.key] = event.count;
  }
  assert.equal(fields.get('format'), 'openhybrid-export');
  assert.equal(fields.get('version'), 4);
  assert.deepEqual(fields.get('state'), envelope.state);
  assert.deepEqual(fields.get('activityStreamsCoverage'), envelope.activityStreamsCoverage);
  assert.equal(streams.length, 5);
  assert.deepEqual(streams.map((s) => s.id), envelope.activityStreams.map((s) => s.id));
  assert.deepEqual(streams[3].samples, envelope.activityStreams[3].samples);
  assert.deepEqual(routeRecords, envelope.routeRecords);
  assert.deepEqual(arrayCounts, { routeRecords: 1, activityStreams: 5 });
});

test('handles escaped characters, unicode and nested arrays inside objects', async () => {
  const envelope = {
    format: 'openhybrid-export',
    version: 4,
    state: { schemaVersion: 21, currentWeek: '1', weeks: {}, settings: { name: 'Zoë "Quoted" \\ slash\nline', notes: ['a]b', '{c}'] } },
    routes: {},
    routeRecords: [],
    routeCoverage: { complete: true, source: 'records', count: 0 },
    activityStreams: [{ id: 'fit_1', version: 1, samples: [{ timestamp: 1, elapsedSec: 0, hr: 120, developer: { note: 'x}", [y' } }], meta: {} }],
    activityStreamsCoverage: { complete: true, count: 1 },
  };
  const bytes = new TextEncoder().encode(JSON.stringify(envelope));
  const seen = { state: null, streams: [] };
  for await (const event of readLegacyBackupEvents(new Blob([bytes]), { chunkBytes: 17 })) {
    if (event.type === 'field' && event.key === 'state') seen.state = event.value;
    if (event.type === 'stream') seen.streams.push(event.value);
  }
  assert.deepEqual(seen.state, envelope.state);
  assert.deepEqual(seen.streams, envelope.activityStreams);
});

test('rejects truncated, malformed and over-limit values with explicit errors', async () => {
  const valid = new TextEncoder().encode(JSON.stringify(bigEnvelope(2)));
  const truncated = valid.slice(0, valid.length - 40);
  await assert.rejects(async () => {
    for await (const _event of readLegacyBackupEvents(new Blob([truncated]), { chunkBytes: 512 })) { /* drain */ }
  }, (error) => error instanceof LegacyStreamError);

  const bad = new TextEncoder().encode('{"format":"openhybrid-export","version":4,oops}');
  await assert.rejects(async () => {
    for await (const _event of readLegacyBackupEvents(new Blob([bad]), { chunkBytes: 16 })) { /* drain */ }
  }, (error) => error instanceof LegacyStreamError && error.code === 'invalid-json');

  await assert.rejects(async () => {
    for await (const _event of readLegacyBackupEvents(new Blob([valid]), { chunkBytes: 512, maxItemBytes: 100 })) { /* drain */ }
  }, (error) => error instanceof LegacyStreamError && error.code === 'value-too-large');
});

test('supports cancellation via AbortSignal', async () => {
  const bytes = new TextEncoder().encode(JSON.stringify(bigEnvelope(20)));
  const controller = new AbortController();
  await assert.rejects(async () => {
    let n = 0;
    for await (const _event of readLegacyBackupEvents(new Blob([bytes]), { chunkBytes: 256, signal: controller.signal })) {
      n += 1;
      if (n === 3) controller.abort();
    }
  }, (error) => error?.name === 'AbortError' || error?.code === 'aborted');
});
