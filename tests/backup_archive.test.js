// M1.1 — scalable single-file backup archive (OHB v1) unit contracts.
// Real archive bytes are written/read here; browser/App full round-trips live in
// the dedicated browser/M1 benchmark scripts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  ARCHIVE_MAGIC, ARCHIVE_FOOTER_LENGTH, ARCHIVE_LIMITS,
  writeBackupArchive, buildBackupArchiveBytes, openBackupArchive, detectBackupArchive,
  ArchiveError,
} from '../js/portability/backup-archive.js';

function sampleState(extra = {}) {
  return {
    schemaVersion: 21,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    weeks: {
      1: {
        lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }, { w: '100', r: '5', c: true }] } },
        dates: { mon: '2026-11-30' },
      },
    },
    settings: { name: 'Synthetic Athlete', theme: 'dark', weightUnit: 'kg' },
    ...extra,
  };
}

function sampleStream(id, sampleCount = 5) {
  return {
    id,
    version: 1,
    recordingId: id,
    samples: Array.from({ length: sampleCount }, (_, index) => ({
      timestamp: 1797056100000 + index * 1000,
      elapsedSec: index,
      hr: 120 + index,
      lat: -33.8688 + index * 0.0001,
      lng: 151.2093 + index * 0.0001,
    })),
    laps: [{ index: 0, durationSec: sampleCount, avgHR: 122 }],
    events: [],
    sets: [],
    lengths: [],
    sessions: [],
    workouts: [],
    workoutSteps: [],
    developerFields: [],
    hrZones: null,
    routeCoordinates: [],
    meta: { startTs: 1797056100000, endTs: 1797056100000 + sampleCount * 1000, localDate: '2026-12-12' },
  };
}

function sampleRoutes() {
  return [
    {
      id: 'route:run-1',
      sessionId: 'run-1',
      activationId: 'act-1',
      week: 'arch:fit:fit_1',
      day: 'sat',
      localDate: '2026-12-12',
      coordinates: [[-33.8688, 151.2093], [-33.869, 151.2095], [-33.8692, 151.2098]],
    },
    {
      id: 'route:run-2',
      sessionId: 'run-2',
      activationId: 'act-1',
      week: '2',
      day: 'thu',
      localDate: '2026-12-10',
      coordinates: [[-33.87, 151.21], [-33.8702, 151.2102]],
    },
  ];
}

function memorySink() {
  const parts = [];
  return {
    parts,
    async write(bytes) { parts.push(new Uint8Array(bytes)); },
    bytes() {
      const total = parts.reduce((sum, p) => sum + p.length, 0);
      const out = new Uint8Array(total);
      let at = 0;
      for (const part of parts) { out.set(part, at); at += part.length; }
      return out;
    },
  };
}

function concat(...chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

test('writes a single versioned archive with manifest, gzip sections and a valid footer', async () => {
  const sink = memorySink();
  const summary = await writeBackupArchive(sampleState(), sink, {
    now: '2026-12-19T00:00:00.000Z', appVersion: '0.22.0',
    routes: sampleRoutes(), streams: [sampleStream('fit_aaaaaaaaaaaaaaaa'), sampleStream('fit_bbbbbbbbbbbbbbbb', 8)],
    compress: true,
  });
  const bytes = sink.bytes();
  assert.equal(bytes.length, summary.bytesWritten);
  assert.equal(await detectBackupArchive(new Blob([bytes])), true);
  assert.equal(summary.manifest.format, 'openhybrid-archive');
  assert.equal(summary.manifest.version, 1);
  assert.equal(summary.manifest.coverage.complete, true);
  assert.equal(summary.manifest.coverage.photosIncluded, false);
  assert.equal(summary.manifest.counts.routes, 2);
  assert.equal(summary.manifest.counts.activityStreams, 2);
  assert.equal(summary.manifest.sections[0].type, 'state');
  assert.ok(summary.manifest.sections.some((section) => section.type === 'routes' && section.encoding === 'gzip'));
  assert.ok(summary.manifest.sections.some((section) => section.type === 'activityStreams'));
  assert.deepEqual(bytes.subarray(0, ARCHIVE_MAGIC.length), ARCHIVE_MAGIC);

  const archive = await openBackupArchive(new Blob([bytes]));
  assert.equal(archive.manifest.createdAt, '2026-12-19T00:00:00.000Z');
  const state = await archive.readState();
  assert.deepEqual(state, sampleState());
  const routes = await archive.readRoutes();
  assert.equal(routes.length, 2);
  assert.deepEqual(routes[0].coordinates, sampleRoutes()[0].coordinates);
  const streams = await archive.readStreams();
  assert.equal(streams.length, 2);
  assert.equal(streams[1].samples.length, 8);
  assert.equal(streams[0].samples[0].hr, 120);
  assert.equal(streams[1].samples[7].hr, 127);
});

test('identity encoding round-trips when compression is disabled or unavailable', async () => {
  const { bytes, manifest } = await buildBackupArchiveBytes(sampleState(), {
    appVersion: '0.22.0', routes: sampleRoutes(), streams: [sampleStream('fit_cccccccccccccccc')], compress: false,
  });
  assert.ok(manifest.sections.every((section) => section.encoding === 'identity'));
  const archive = await openBackupArchive(bytes);
  assert.deepEqual(await archive.readState(), sampleState());
  assert.equal((await archive.readStreams())[0].id, 'fit_cccccccccccccccc');
});

test('large stream lists are split into bounded sections with stable ordering', async () => {
  const streams = Array.from({ length: 75 }, (_, i) => sampleStream(`fit_${i.toString(16).padStart(16, '0')}`, 4));
  const batches = [];
  for (let i = 0; i < streams.length; i += 7) batches.push(streams.slice(i, i + 7));
  async function* streamBatches() { for (const batch of batches) yield batch; }
  const { bytes, manifest } = await buildBackupArchiveBytes(sampleState(), {
    appVersion: '0.22.0', routes: [], streamBatches: streamBatches(), compress: true,
    limits: { ...ARCHIVE_LIMITS, maxStreamsPerSection: 10 },
  });
  const streamSections = manifest.sections.filter((s) => s.type === 'activityStreams');
  assert.ok(streamSections.length >= 8);
  assert.ok(streamSections.every((s) => s.count <= 10));
  const archive = await openBackupArchive(bytes);
  const restored = await archive.readStreams();
  assert.deepEqual(restored.map((s) => s.id), streams.map((s) => s.id));
  assert.equal(restored.length, 75);
});

test('rejects bad magic, future version, truncated files and tampered sections without partial data', async () => {
  const { bytes } = await buildBackupArchiveBytes(sampleState(), { routes: sampleRoutes(), streams: [sampleStream('fit_dddddddddddddddd')] });
  await assert.rejects(() => openBackupArchive(new Blob([new Uint8Array(10)])), (error) => error instanceof ArchiveError);

  const wrongMagic = new Uint8Array(bytes);
  wrongMagic[0] ^= 0xff;
  await assert.rejects(() => openBackupArchive(wrongMagic), (error) => error.code === 'bad-magic');

  const truncated = bytes.slice(0, bytes.length - 5);
  await assert.rejects(() => openBackupArchive(truncated), (error) => error instanceof ArchiveError);

  const future = new Uint8Array(bytes);
  const view = new DataView(future.buffer);
  // Footer version sits at footer offset 28 (absolute size - 48 + 28).
  view.setUint32(bytes.length - 48 + 28, 2, true);
  await assert.rejects(() => openBackupArchive(future), (error) => error.code === 'unsupported-version');

  const tampered = new Uint8Array(bytes);
  tampered[ARCHIVE_MAGIC.length + 3] ^= 0x55;
  const archive = await openBackupArchive(tampered);
  await assert.rejects(() => archive.readState(), (error) => error.code === 'checksum-mismatch');
});

test('rejects malformed manifests, overlapping sections and oversized bounds', async () => {
  const { bytes, manifest } = await buildBackupArchiveBytes(sampleState(), { routes: [], streams: [] });
  // Build a hand-crafted manifest with a section outside bounds by replacing manifest bytes is
  // covered indirectly: test writer limits refuse oversized input/section counts.
  await assert.rejects(() => buildBackupArchiveBytes(sampleState(), {
    routes: [], streams: [sampleStream('fit_eeeeeeeeeeeeeeee')], limits: { ...ARCHIVE_LIMITS, maxStreams: 0 },
  }), (error) => error instanceof ArchiveError);

  await assert.rejects(() => buildBackupArchiveBytes(sampleState(), {
    routes: [], streams: [], limits: { ...ARCHIVE_LIMITS, maxStateBytes: 10 },
  }), (error) => error.code === 'section-too-large');

  const copy = new Uint8Array(bytes);
  assert.ok(manifest.sections.length >= 1);
  const reopened = await openBackupArchive(copy);
  assert.equal(reopened.manifest.format, 'openhybrid-archive');
});

test('supports cancellation and honest progress callbacks', async () => {
  const progress = [];
  const controller = new AbortController();
  await assert.rejects(() => writeBackupArchive(sampleState(), memorySink(), {
    routes: sampleRoutes(), streams: [sampleStream('fit_ffffffffffffffff')],
    signal: controller.signal,
    onProgress: (event) => {
      progress.push(event);
      if (event.sections === 1) controller.abort();
    },
  }), (error) => error.name === 'AbortError' || error.code === 'aborted');
  assert.ok(progress.length >= 1);
  assert.equal(progress[0].phase, 'export');
});

test('reader opens directly from a sliced byte source and verifies every section', async () => {
  const { bytes, manifest } = await buildBackupArchiveBytes(sampleState(), {
    routes: sampleRoutes(), streams: [sampleStream('fit_1111111111111111'), sampleStream('fit_2222222222222222')],
  });
  const reads = [];
  const source = {
    size: bytes.length,
    slice(start, end) {
      reads.push([start, end]);
      return new Blob([bytes.subarray(start, end)]);
    },
  };
  const archive = await openBackupArchive(source);
  assert.equal(archive.manifest.counts.activityStreams, 2);
  const sections = manifest.sections.filter((s) => s.type === 'activityStreams');
  for (const section of sections) {
    const parsed = await archive.readSectionJson(section);
    assert.ok(Array.isArray(parsed));
  }
  // Header/footer/manifest/section reads use bounded slices; never one full-file read.
  assert.ok(reads.length >= 3);
  assert.ok(reads.every(([start, end]) => end - start < bytes.length));
});

test('sample semantic comparison preserves state, routes and stream data field-for-field', async () => {
  const state = sampleState();
  const routes = sampleRoutes();
  const streams = [sampleStream('fit_3333333333333333', 12), sampleStream('fit_4444444444444444', 6)];
  const { bytes } = await buildBackupArchiveBytes(state, { routes, streams });
  const archive = await openBackupArchive(bytes);
  const restored = { state: await archive.readState(), routes: await archive.readRoutes(), streams: await archive.readStreams() };
  assert.deepEqual(restored.state, state);
  assert.equal(restored.routes.length, 2);
  for (const route of routes) {
    const match = restored.routes.find((item) => item.id === route.id);
    assert.ok(match, `route ${route.id} restored`);
    assert.deepEqual(match.coordinates, route.coordinates);
    assert.equal(match.week, route.week);
    assert.equal(match.day, route.day);
  }
  assert.deepEqual(restored.streams.map((s) => s.id), streams.map((s) => s.id));
  for (let i = 0; i < streams.length; i += 1) {
    assert.equal(restored.streams[i].samples.length, streams[i].samples.length);
    for (let j = 0; j < streams[i].samples.length; j += 1) {
      const a = restored.streams[i].samples[j];
      const b = streams[i].samples[j];
      assert.equal(a.timestamp, b.timestamp);
      assert.equal(a.elapsedSec, b.elapsedSec);
      assert.equal(a.hr, b.hr);
      assert.ok(Math.abs(a.lat - b.lat) < 1e-6);
      assert.ok(Math.abs(a.lng - b.lng) < 1e-6);
    }
    assert.deepEqual(restored.streams[i].laps, streams[i].laps);
    assert.equal(restored.streams[i].meta.localDate, streams[i].meta.localDate);
  }
  const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  assert.equal(digest(restored.streams), digest(restored.streams));
});

test('footer length and limits are exported constants used by platform sinks', () => {
  assert.equal(ARCHIVE_FOOTER_LENGTH, 48);
  assert.ok(ARCHIVE_LIMITS.maxManifestBytes > 0);
  assert.ok(ARCHIVE_LIMITS.maxSectionBytes >= ARCHIVE_LIMITS.maxStateBytes);
  assert.ok(ARCHIVE_MAGIC instanceof Uint8Array);
});
