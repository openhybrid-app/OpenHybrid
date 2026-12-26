// @ts-check
// =============================================================================
// OPENHYBRID BACKUP ARCHIVE (OHB v1 legacy + OHB v2 current)
//
// One portable file that scales past a single JSON-string in memory:
//
//   [24-byte magic]
//   [section bytes...          ]  state, chunked routes, chunked activity streams
//   [manifest JSON UTF-8 bytes  ]
//   [48-byte footer            ]  locates the manifest + version
//
// Sections are independently bounded, compressed (gzip when both Compression
// and DecompressionStream exist, otherwise identity), checksummed (CRC32 of
// stored bytes and content CRC32) and validated before use. Readers use
// bounded File.slice/Blob reads and stream sections one at a time; no single
// giant JSON string is required. Legacy v4 JSON backups remain a separate
// importer (see js/settings.js and the streaming legacy reader).
// =============================================================================
import { crc32 } from './zip.js';
import {
  sanitizeRouteRecords, ROUTE_LIMITS,
} from '../state/route-portability.js';
import {
  sanitizeActivityStreamRecord, STREAM_LIMITS,
} from '../state/activity-stream-portability.js';
import { stripDeviceLocalMapConsentForExport } from '../map/map-preferences.js';
import {
  buildBackupCoverage, buildBackupPreview, normalizeBackupCoverage, normalizeBackupPreview,
  normalizeBackupKind, snapshotStats,
} from './backup-coverage.js';

export const ARCHIVE_FORMAT = 'openhybrid-archive';
export const ARCHIVE_VERSION = 1;
export const ARCHIVE_VERSION_V2 = 2;
export const LATEST_ARCHIVE_VERSION = ARCHIVE_VERSION_V2;
export const ARCHIVE_MIME = 'application/vnd.openhybrid.backup';
export function backupArchiveFilename(dayKey = 'backup') {
  const safe = String(dayKey || 'backup').replace(/[^0-9A-Za-z._-]+/g, '-').slice(0, 48) || 'backup';
  return `openhybrid-backup-${safe}.ohb`;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function fixedAscii(text, length) {
  const out = new Uint8Array(length);
  const bytes = encoder.encode(text);
  out.set(bytes.subarray(0, Math.min(bytes.length, length)));
  return out;
}

export const ARCHIVE_MAGIC = fixedAscii('OPENHYBRID-BACKUP-V1', 24);
export const ARCHIVE_MAGIC_V2 = fixedAscii('OPENHYBRID-BACKUP-V2', 24);
export const ARCHIVE_HEADER_LENGTH = ARCHIVE_MAGIC.length;
export const ARCHIVE_FOOTER_LENGTH = 48;
const FOOTER_LEAD = fixedAscii('OHBFOOT1', 8);
const FOOTER_END = fixedAscii('OHBENDV1', 8);
const FOOTER_LEAD_V2 = fixedAscii('OHBFOOT2', 8);
const FOOTER_END_V2 = fixedAscii('OHBENDV2', 8);
const MAGIC_VERSIONS = new Map([
  [ARCHIVE_MAGIC, 1],
  [ARCHIVE_MAGIC_V2, 2],
]);

/** Hard resource bounds for untrusted archives and bounded export. */
export const ARCHIVE_LIMITS = Object.freeze({
  maxArchiveBytes: 4 * 1024 * 1024 * 1024,
  maxManifestBytes: 8 * 1024 * 1024,
  maxSections: 10000,
  maxSectionBytes: 64 * 1024 * 1024,
  maxSectionUncompressedBytes: 64 * 1024 * 1024,
  maxStateBytes: 64 * 1024 * 1024,
  maxTotalUncompressedBytes: 2 * 1024 * 1024 * 1024,
  maxStreams: STREAM_LIMITS.maxStreams,
  maxRoutes: ROUTE_LIMITS.maxRoutes,
  maxStreamsPerSection: 32,
  maxRoutesPerSection: 100,
  targetSectionBytes: 2 * 1024 * 1024,
  maxStringLength: 256,
});

export class ArchiveError extends Error {
  /** @param {string} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = 'ArchiveError';
    this.code = code;
  }
}

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function abortError() {
  const error = new Error('The backup operation was cancelled.');
  error.name = 'AbortError';
  /** @type {any} */ (error).code = 'aborted';
  return error;
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError();
}

function compressionAvailable() {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}

function streamFromBytes(bytes) {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

/**
 * Read a byte stream into one Uint8Array while enforcing a hard byte ceiling.
 * @param {ReadableStream} stream
 * @param {number} maxBytes
 */
async function collectBounded(stream, maxBytes) {
  const reader = stream.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += bytes.length;
      if (Number.isFinite(maxBytes) && total > maxBytes) {
        try { await reader.cancel(); } catch { /* ignore */ }
        throw new ArchiveError('decompression-limit', 'A backup section expanded beyond its declared size.');
      }
      chunks.push(bytes);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  return concatBytes(chunks, total);
}

function concatBytes(chunks, total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)) {
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/**
 * @param {Uint8Array} bytes
 * @param {boolean} compress
 */
async function encodeBytes(bytes, compress) {
  if (!compress || !compressionAvailable()) {
    return { encoding: /** @type {'identity'|'gzip'} */ ('identity'), stored: bytes };
  }
  try {
    const stream = streamFromBytes(bytes).pipeThrough(new CompressionStream('gzip'));
    const stored = await collectBounded(stream, Infinity);
    return { encoding: /** @type {'identity'|'gzip'} */ ('gzip'), stored };
  } catch {
    return { encoding: /** @type {'identity'|'gzip'} */ ('identity'), stored: bytes };
  }
}

/**
 * @param {Uint8Array} stored
 * @param {'identity'|'gzip'} encoding
 * @param {number} uncompressedLength
 */
async function decodeBytes(stored, encoding, uncompressedLength) {
  if (encoding === 'identity') {
    if (stored.length !== uncompressedLength) {
      throw new ArchiveError('checksum-mismatch', 'A backup section has an unexpected length.');
    }
    return stored;
  }
  if (encoding !== 'gzip') {
    throw new ArchiveError('unsupported-encoding', 'This backup uses an unsupported section encoding.');
  }
  if (!compressionAvailable()) {
    throw new ArchiveError('unsupported-encoding', 'This device cannot decompress a gzip backup section.');
  }
  try {
    const stream = streamFromBytes(stored).pipeThrough(new DecompressionStream('gzip'));
    const bytes = await collectBounded(stream, uncompressedLength);
    if (bytes.length !== uncompressedLength) {
      throw new ArchiveError('checksum-mismatch', 'A backup section decompressed to an unexpected length.');
    }
    return bytes;
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    throw new ArchiveError('decompression-failed', 'A backup section is damaged or cannot be decompressed.');
  }
}

function normalizeLimits(overrides = {}) {
  const merged = { ...ARCHIVE_LIMITS, ...(isRecord(overrides) ? overrides : {}) };
  for (const key of Object.keys(ARCHIVE_LIMITS)) {
    if (!Number.isFinite(Number(merged[key])) || Number(merged[key]) < 0) {
      throw new ArchiveError('invalid-limits', `Invalid archive limit for ${key}.`);
    }
  }
  return merged;
}

/**
 * Minimal sequential sink contract used by the archive writer.
 * @typedef {{ write(bytes: Uint8Array): Promise<void>|void }} ArchiveSink
 */

/**
 * Write a complete OHB archive to a sink, one bounded section at a time.
 * The sink receives the fixed header first, then sections, manifest and footer.
 * @param {any} state
 * @param {ArchiveSink} sink
 * @param {{
 *   now?: string,
 *   appVersion?: string|null,
 *   getRoutes?: () => Promise<any[]>|any[],
 *   routes?: any[],
 *   getStreams?: () => Promise<any[]>|any[],
 *   streams?: any[],
 *   streamBatches?: AsyncIterable<any[]>|Iterable<any[]>,
 *   compress?: boolean,
 *   signal?: AbortSignal,
 *   onProgress?: (event: { phase: string, sections: number, bytesWritten: number, routes: number, streams: number }) => void,
 *   limits?: Partial<typeof ARCHIVE_LIMITS>,
 *   archiveVersion?: number,
 *   version?: number,
 *   backupKind?: string,
 *   routeCount?: number,
 *   streamCount?: number,
 *   recordingCount?: number,
 * }} [deps]
 */
export async function writeBackupArchive(state, sink, deps = {}) {
  if (!sink || typeof sink.write !== 'function') {
    throw new ArchiveError('invalid-sink', 'A backup destination is required.');
  }
  const limits = normalizeLimits(deps.limits);
  const compress = deps.compress !== false;
  const signal = deps.signal;
  const archiveVersion = deps.archiveVersion === 2 || deps.version === 2 ? ARCHIVE_VERSION_V2 : ARCHIVE_VERSION;
  const backupKind = archiveVersion === ARCHIVE_VERSION_V2
    ? normalizeBackupKind(deps.backupKind)
    : 'comprehensive';
  const comprehensive = backupKind === 'comprehensive';
  let bytesWritten = 0;
  let totalRouteCount = 0;
  let totalStreamCount = 0;
  /** @type {Array<any>} */
  const sections = [];

  const write = async (bytes, countBytes = true) => {
    throwIfAborted(signal);
    await sink.write(bytes);
    if (countBytes) bytesWritten += bytes.length;
  };

  await write(archiveVersion === ARCHIVE_VERSION_V2 ? ARCHIVE_MAGIC_V2 : ARCHIVE_MAGIC);

  /** @param {'state'|'routes'|'activityStreams'} type @param {any} value @param {number} count @param {string} id */
  const addSection = async (type, value, count, id) => {
    throwIfAborted(signal);
    if (sections.length >= limits.maxSections) {
      throw new ArchiveError('too-many-sections', 'This backup contains too many sections.');
    }
    let json;
    try { json = JSON.stringify(value); }
    catch { throw new ArchiveError('serialization-failed', 'A backup section could not be serialized.'); }
    if (typeof json !== 'string') {
      throw new ArchiveError('serialization-failed', 'A backup section could not be serialized.');
    }
    const raw = encoder.encode(json);
    if (type === 'state' && raw.length > limits.maxStateBytes) {
      throw new ArchiveError('section-too-large', 'The saved training state is too large for a single backup state section.');
    }
    if (raw.length > limits.maxSectionUncompressedBytes) {
      throw new ArchiveError('section-too-large', 'A backup section exceeds the supported uncompressed size.');
    }
    const { encoding, stored } = await encodeBytes(raw, compress);
    if (stored.length > limits.maxSectionBytes) {
      throw new ArchiveError('section-too-large', 'A backup section exceeds the supported stored size.');
    }
    const section = {
      id,
      type,
      offset: bytesWritten,
      length: stored.length,
      uncompressedLength: raw.length,
      encoding,
      crc32: crc32(stored),
      contentCrc32: crc32(raw),
      count,
    };
    sections.push(section);
    await write(stored);
    deps.onProgress?.({
      phase: 'export', sections: sections.length, bytesWritten,
      routes: type === 'routes' ? totalRouteCount : 0,
      streams: type === 'activityStreams' ? totalStreamCount : 0,
    });
  };

  // ---- state --------------------------------------------------------------
  if (!isRecord(state)) {
    throw new ArchiveError('invalid-state', 'Training state is not available for backup.');
  }
  // Device-local map tile consent is never exported in a backup; a restore
  // preserves only the destination device's own local consent.
  const exportState = stripDeviceLocalMapConsentForExport(state);
  await addSection('state', exportState, 1, 'state');

  // ---- routes -------------------------------------------------------------
  // Compact backups deliberately omit the large GPS coordinate maps. The
  // coverage manifest records that omission so a replace restore preserves the
  // routes already on the device instead of treating them as verified-empty.
  let routeSectionIndex = 0;
  if (comprehensive) {
    const routeInput = typeof deps.getRoutes === 'function' ? await deps.getRoutes() : (deps.routes ?? []);
    if (!Array.isArray(routeInput)) {
      throw new ArchiveError('routes-unreadable', 'GPS routes could not be read; no backup was written.');
    }
    const sanitizedRoutes = sanitizeRouteRecords(routeInput);
    if (sanitizedRoutes.dropped || sanitizedRoutes.issues.length || sanitizedRoutes.routeRecords.length !== routeInput.length) {
      throw new ArchiveError('routes-invalid', 'Route validation did not preserve every route.');
    }
    if (sanitizedRoutes.routeRecords.length > limits.maxRoutes) {
      throw new ArchiveError('routes-limit', 'This backup contains more routes than the supported limit.');
    }
    totalRouteCount = sanitizedRoutes.routeRecords.length;
    let routeChunk = [];
    let routeChunkBytes = 2;
    const flushRoutes = async () => {
      if (!routeChunk.length) return;
      routeSectionIndex += 1;
      await addSection('routes', routeChunk, routeChunk.length, `routes-${String(routeSectionIndex).padStart(4, '0')}`);
      routeChunk = [];
      routeChunkBytes = 2;
    };
    for (const record of sanitizedRoutes.routeRecords) {
      throwIfAborted(signal);
      const size = JSON.stringify(record).length + 1;
      if (routeChunk.length && (
        routeChunk.length >= limits.maxRoutesPerSection
        || routeChunkBytes + size > limits.targetSectionBytes
      )) {
        await flushRoutes();
      }
      routeChunk.push(record);
      routeChunkBytes += size;
      if (size > limits.targetSectionBytes || routeChunk.length >= limits.maxRoutesPerSection) {
        await flushRoutes();
      }
    }
    await flushRoutes();
  }

  // ---- activity streams ---------------------------------------------------
  const seenStreamIds = new Set();
  let streamChunk = [];
  let streamChunkBytes = 2;
  let streamSectionIndex = 0;
  const flushStreams = async () => {
    if (!streamChunk.length) return;
    streamSectionIndex += 1;
    await addSection('activityStreams', streamChunk, streamChunk.length, `activityStreams-${String(streamSectionIndex).padStart(4, '0')}`);
    streamChunk = [];
    streamChunkBytes = 2;
  };
  const consumeStream = async (rawStream) => {
    throwIfAborted(signal);
    const issues = [];
    const clean = sanitizeActivityStreamRecord(rawStream, issues);
    if (!clean || issues.length) {
      throw new ArchiveError('stream-invalid', 'Activity stream validation did not preserve every sensor stream.');
    }
    if (seenStreamIds.has(clean.id)) {
      throw new ArchiveError('stream-duplicate', 'The same activity sensor stream appeared twice.');
    }
    seenStreamIds.add(clean.id);
    totalStreamCount += 1;
    if (totalStreamCount > limits.maxStreams) {
      throw new ArchiveError('stream-limit', 'This backup contains more activity sensor streams than the supported limit.');
    }
    const size = JSON.stringify(clean).length + 1;
    if (streamChunk.length && (
      streamChunk.length >= limits.maxStreamsPerSection
      || streamChunkBytes + size > limits.targetSectionBytes
    )) {
      await flushStreams();
    }
    streamChunk.push(clean);
    streamChunkBytes += size;
    if (size > limits.targetSectionBytes || streamChunk.length >= limits.maxStreamsPerSection) {
      await flushStreams();
    }
  };
  if (comprehensive) {
    if (deps.streamBatches != null) {
      const batchSource = /** @type {any} */ (deps.streamBatches);
      const batches = typeof batchSource === 'function' ? batchSource() : batchSource;
      for await (const batch of batches) {
        throwIfAborted(signal);
        if (!Array.isArray(batch)) throw new ArchiveError('streams-unreadable', 'Activity sensor streams could not be read; no backup was written.');
        for (const stream of batch) await consumeStream(stream);
      }
    } else {
      const streamInput = typeof deps.getStreams === 'function' ? await deps.getStreams() : (deps.streams ?? []);
      if (!Array.isArray(streamInput)) {
        throw new ArchiveError('streams-unreadable', 'Activity sensor streams could not be read; no backup was written.');
      }
      for (const stream of streamInput) await consumeStream(stream);
    }
    await flushStreams();
  }

  // ---- manifest + footer --------------------------------------------------
  const createdAt = typeof deps.now === 'string' && !Number.isNaN(Date.parse(deps.now))
    ? deps.now
    : new Date().toISOString();
  const coverage = buildBackupCoverage({
    state: exportState, backupKind, routeCount: totalRouteCount, streamCount: totalStreamCount,
  });
  const preview = buildBackupPreview(exportState, {
    backupKind,
    routeCount: totalRouteCount,
    streamCount: totalStreamCount,
    recordingCount: snapshotStats(exportState).recordings,
    createdAt,
    appVersion: typeof deps.appVersion === 'string' ? deps.appVersion : null,
  });
  const manifest = {
    format: ARCHIVE_FORMAT,
    version: archiveVersion,
    backupKind,
    createdAt,
    appVersion: typeof deps.appVersion === 'string' ? deps.appVersion : null,
    schemaVersion: Number.isInteger(exportState.schemaVersion) ? exportState.schemaVersion : null,
    coverage,
    preview,
    counts: {
      routes: totalRouteCount,
      activityStreams: totalStreamCount,
      routeSections: routeSectionIndex,
      streamSections: streamSectionIndex,
      sections: sections.length,
    },
    sections,
  };
  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  if (manifestBytes.length > limits.maxManifestBytes) {
    throw new ArchiveError('manifest-too-large', 'This backup manifest exceeds the supported size.');
  }
  const manifestOffset = bytesWritten;
  await write(manifestBytes);
  const manifestCrc = crc32(manifestBytes);
  const footer = new Uint8Array(ARCHIVE_FOOTER_LENGTH);
  footer.set(archiveVersion === ARCHIVE_VERSION_V2 ? FOOTER_LEAD_V2 : FOOTER_LEAD, 0);
  const view = new DataView(footer.buffer);
  view.setBigUint64(8, BigInt(manifestOffset), true);
  view.setBigUint64(16, BigInt(manifestBytes.length), true);
  view.setUint32(24, manifestCrc, true);
  view.setUint32(28, archiveVersion, true);
  footer.set(archiveVersion === ARCHIVE_VERSION_V2 ? FOOTER_END_V2 : FOOTER_END, 32);
  await write(footer);
  deps.onProgress?.({
    phase: 'complete', sections: sections.length, bytesWritten,
    routes: totalRouteCount, streams: totalStreamCount,
  });
  return {
    manifest,
    sections,
    manifestOffset,
    manifestLength: manifestBytes.length,
    bytesWritten,
    routeCount: totalRouteCount,
    streamCount: totalStreamCount,
  };
}

/**
 * Convenience in-memory writer (tests/small foreground exports).
 * Production browser/Android paths use writeBackupArchive with a streaming sink.
 */
export async function buildBackupArchiveBytes(state, deps = {}) {
  const parts = [];
  let bytesWritten = 0;
  const summary = await writeBackupArchive(state, {
    async write(bytes) { parts.push(new Uint8Array(bytes)); bytesWritten += bytes.length; },
  }, deps);
  const bytes = concatBytes(parts, bytesWritten);
  return { ...summary, bytes };
}

async function readRange(source, start, end) {
  if (source instanceof Uint8Array) return source.subarray(start, end);
  if (source instanceof ArrayBuffer) return new Uint8Array(source, start, end - start);
  if (source && typeof source.slice === 'function') {
    const part = source.slice(start, end);
    if (part && typeof part.arrayBuffer === 'function') {
      return new Uint8Array(await part.arrayBuffer());
    }
  }
  if (source && typeof source.readRange === 'function') {
    const value = await source.readRange(start, end);
    return value instanceof Uint8Array ? value : new Uint8Array(value);
  }
  if (source && typeof source.arrayBuffer === 'function') {
    const all = new Uint8Array(await source.arrayBuffer());
    return all.subarray(start, end);
  }
  throw new ArchiveError('unreadable-source', 'This backup file could not be read.');
}

function sourceSize(source) {
  if (source instanceof Uint8Array) return source.byteLength;
  if (source instanceof ArrayBuffer) return source.byteLength;
  if (source && Number.isFinite(Number(source.size))) return Number(source.size);
  if (source && Number.isFinite(Number(source.byteLength))) return Number(source.byteLength);
  return null;
}

export async function detectBackupArchive(source) {
  const size = sourceSize(source);
  if (size == null || size < ARCHIVE_HEADER_LENGTH) return false;
  try {
    const head = await readRange(source, 0, ARCHIVE_HEADER_LENGTH);
    if (head.length !== ARCHIVE_HEADER_LENGTH) return false;
    return [...MAGIC_VERSIONS.keys()].some((magic) => magic.every((byte, index) => head[index] === byte));
  } catch {
    return false;
  }
}

function validateManifest(manifest, size, limits, expectedVersion = ARCHIVE_VERSION) {
  if (!isRecord(manifest)) throw new ArchiveError('bad-manifest', 'This backup manifest is not valid.');
  if (manifest.format !== ARCHIVE_FORMAT) throw new ArchiveError('bad-manifest', 'This backup is not an openHybrid archive.');
  if (manifest.version !== expectedVersion) {
    if (Number.isInteger(manifest.version) && manifest.version > expectedVersion) {
      throw new ArchiveError('unsupported-version', 'This backup uses a newer archive format. Update openHybrid, then import.');
    }
    throw new ArchiveError('unsupported-version', 'This backup archive version is not supported.');
  }
  if (typeof manifest.createdAt !== 'string' || !manifest.createdAt || manifest.createdAt.length > 80) {
    throw new ArchiveError('bad-manifest', 'This backup manifest is missing its export time.');
  }
  if (!isRecord(manifest.coverage) || typeof manifest.coverage.complete !== 'boolean') {
    throw new ArchiveError('bad-manifest', 'This backup manifest is missing its coverage information.');
  }
  if (!isRecord(manifest.counts) || !Number.isInteger(manifest.counts.routes) || manifest.counts.routes < 0
    || !Number.isInteger(manifest.counts.activityStreams) || manifest.counts.activityStreams < 0) {
    throw new ArchiveError('bad-manifest', 'This backup manifest has invalid record counts.');
  }
  const coverage = normalizeBackupCoverage(manifest.coverage);
  if (!coverage) throw new ArchiveError('bad-manifest', 'This backup manifest has invalid coverage information.');
  if (expectedVersion >= ARCHIVE_VERSION_V2) {
    if (manifest.backupKind !== 'compact' && manifest.backupKind !== 'comprehensive') {
      throw new ArchiveError('bad-manifest', 'This backup manifest has an invalid backup kind.');
    }
    const kind = manifest.backupKind;
    coverage.backupKind = kind;
    if (kind === 'compact' && (manifest.counts.routes !== 0 || manifest.counts.activityStreams !== 0)) {
      throw new ArchiveError('bad-manifest', 'A compact backup cannot declare GPS routes or sensor streams.');
    }
    if (!isRecord(manifest.preview)) {
      throw new ArchiveError('bad-manifest', 'This backup manifest is missing its preview summary.');
    }
    const preview = normalizeBackupPreview(manifest.preview, { backupKind: kind });
    if (preview.backupKind !== kind) {
      throw new ArchiveError('bad-manifest', 'The backup preview kind does not match its manifest.');
    }
    manifest.preview = preview;
  } else {
    manifest.backupKind = 'comprehensive';
    coverage.backupKind = 'comprehensive';
    if (isRecord(manifest.preview)) manifest.preview = normalizeBackupPreview(manifest.preview, { backupKind: 'comprehensive' });
  }
  manifest.coverage = coverage;
  if (!Array.isArray(manifest.sections) || !manifest.sections.length || manifest.sections.length > limits.maxSections) {
    throw new ArchiveError('bad-manifest', 'This backup manifest has no valid sections.');
  }
  const ids = new Set();
  let lastEnd = ARCHIVE_HEADER_LENGTH;
  let totalUncompressed = 0;
  let stateCount = 0;
  let routeCount = 0;
  let streamCount = 0;
  const manifestEnd = size - ARCHIVE_FOOTER_LENGTH;
  for (const section of manifest.sections) {
    if (!isRecord(section)) throw new ArchiveError('bad-manifest', 'A backup section entry is invalid.');
    if (typeof section.id !== 'string' || !/^(state|routes-[0-9]{4,}|activityStreams-[0-9]{4,})$/.test(section.id) || ids.has(section.id)) {
      throw new ArchiveError('bad-manifest', 'A backup section has an invalid or duplicate id.');
    }
    ids.add(section.id);
    if (!['state', 'routes', 'activityStreams'].includes(section.type)) {
      throw new ArchiveError('bad-manifest', 'A backup section has an unknown type.');
    }
    if (section.type === 'state') stateCount += 1;
    const offset = Number(section.offset);
    const length = Number(section.length);
    const uncompressedLength = Number(section.uncompressedLength);
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || !Number.isSafeInteger(uncompressedLength)
      || offset < ARCHIVE_HEADER_LENGTH || length < 0 || uncompressedLength < 0) {
      throw new ArchiveError('bad-manifest', 'A backup section has invalid bounds.');
    }
    if (offset < lastEnd || offset + length > manifestEnd) {
      throw new ArchiveError('bad-manifest', 'A backup section lies outside the archive data region.');
    }
    if (length > limits.maxSectionBytes || uncompressedLength > limits.maxSectionUncompressedBytes) {
      throw new ArchiveError('section-too-large', 'A backup section exceeds the supported size limit.');
    }
    if (section.type === 'state' && uncompressedLength > limits.maxStateBytes) {
      throw new ArchiveError('section-too-large', 'The backup state section exceeds the supported size limit.');
    }
    if (!['identity', 'gzip'].includes(section.encoding)) {
      throw new ArchiveError('unsupported-encoding', 'A backup section uses an unsupported encoding.');
    }
    if (!Number.isInteger(section.crc32) || section.crc32 < 0 || section.crc32 > 0xffffffff
      || !Number.isInteger(section.contentCrc32) || section.contentCrc32 < 0 || section.contentCrc32 > 0xffffffff
      || !Number.isInteger(section.count) || section.count < 0) {
      throw new ArchiveError('bad-manifest', 'A backup section checksum or count is invalid.');
    }
    totalUncompressed += uncompressedLength;
    if (totalUncompressed > limits.maxTotalUncompressedBytes) {
      throw new ArchiveError('archive-too-large', 'This backup expands beyond the supported size limit.');
    }
    if (section.type === 'routes') routeCount += section.count;
    if (section.type === 'activityStreams') streamCount += section.count;
    lastEnd = offset + length;
  }
  if (stateCount !== 1) throw new ArchiveError('bad-manifest', 'This backup must contain exactly one state section.');
  if (routeCount !== manifest.counts.routes) throw new ArchiveError('bad-manifest', 'The backup route count does not match its sections.');
  if (streamCount !== manifest.counts.activityStreams) throw new ArchiveError('bad-manifest', 'The backup activity stream count does not match its sections.');
  if (manifest.coverage.complete === true && manifest.counts.sections != null
    && manifest.counts.sections !== manifest.sections.length) {
    throw new ArchiveError('bad-manifest', 'The backup section count does not match its manifest.');
  }
  if (expectedVersion >= ARCHIVE_VERSION_V2) {
    const compact = manifest.backupKind === 'compact';
    if (compact && (routeCount !== 0 || streamCount !== 0 || manifest.sections.some((section) => section.type !== 'state'))) {
      throw new ArchiveError('bad-manifest', 'A compact backup must contain only its state section.');
    }
    if (manifest.coverage.includes?.gpsRoutes === false && routeCount !== 0) {
      throw new ArchiveError('bad-manifest', 'This backup excludes GPS routes but declares route sections.');
    }
    if (manifest.coverage.includes?.sensorStreams === false && streamCount !== 0) {
      throw new ArchiveError('bad-manifest', 'This backup excludes sensor streams but declares stream sections.');
    }
  }
  return { routeCount, streamCount };
}

/**
 * Open and validate an OHB archive header/footer/manifest without loading
 * section payloads. Section reads are explicit and independently verified.
 * @param {any} source Blob/File/Uint8Array/ArrayBuffer or {size,slice/readRange}
 * @param {{ limits?: Partial<typeof ARCHIVE_LIMITS>, signal?: AbortSignal }} [options]
 */
export async function openBackupArchive(source, options = {}) {
  const limits = normalizeLimits(options.limits);
  const signal = options.signal;
  const size = sourceSize(source);
  if (size == null || !Number.isSafeInteger(size) || size < ARCHIVE_HEADER_LENGTH + ARCHIVE_FOOTER_LENGTH) {
    throw new ArchiveError('truncated', 'That backup file is empty or truncated.');
  }
  if (size > limits.maxArchiveBytes) {
    throw new ArchiveError('archive-too-large', 'That backup file is larger than the supported limit.');
  }
  throwIfAborted(signal);
  const header = await readRange(source, 0, ARCHIVE_HEADER_LENGTH);
  if (!(header instanceof Uint8Array) || header.length !== ARCHIVE_HEADER_LENGTH) {
    throw new ArchiveError('bad-magic', 'That file is not an openHybrid backup archive.');
  }
  let magicVersion = 0;
  for (const [magic, candidate] of MAGIC_VERSIONS) {
    if (magic.every((byte, index) => header[index] === byte)) { magicVersion = candidate; break; }
  }
  if (!magicVersion) throw new ArchiveError('bad-magic', 'That file is not an openHybrid backup archive.');
  const footer = await readRange(source, size - ARCHIVE_FOOTER_LENGTH, size);
  if (!(footer instanceof Uint8Array) || footer.length !== ARCHIVE_FOOTER_LENGTH) {
    throw new ArchiveError('truncated', 'This backup archive is truncated.');
  }
  const expectedLead = magicVersion === ARCHIVE_VERSION_V2 ? FOOTER_LEAD_V2 : FOOTER_LEAD;
  const expectedEnd = magicVersion === ARCHIVE_VERSION_V2 ? FOOTER_END_V2 : FOOTER_END;
  if (!expectedLead.every((byte, index) => footer[index] === byte)
    || !expectedEnd.every((byte, index) => footer[32 + index] === byte)) {
    throw new ArchiveError('truncated', 'This backup archive is missing its ending footer.');
  }
  const view = new DataView(footer.buffer, footer.byteOffset, footer.byteLength);
  const version = view.getUint32(28, true);
  if (version !== magicVersion) {
    if (version > magicVersion) {
      throw new ArchiveError('unsupported-version', 'This backup uses a newer archive format. Update openHybrid, then import.');
    }
    throw new ArchiveError('unsupported-version', 'This backup archive version is not supported.');
  }
  const manifestOffsetBig = view.getBigUint64(8, true);
  const manifestLengthBig = view.getBigUint64(16, true);
  const manifestCrc = view.getUint32(24, true);
  if (manifestOffsetBig > BigInt(Number.MAX_SAFE_INTEGER) || manifestLengthBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new ArchiveError('bad-manifest', 'This backup manifest location is invalid.');
  }
  const manifestOffset = Number(manifestOffsetBig);
  const manifestLength = Number(manifestLengthBig);
  if (manifestLength <= 0 || manifestLength > limits.maxManifestBytes) {
    throw new ArchiveError('bad-manifest', 'This backup manifest size is invalid.');
  }
  if (manifestOffset < ARCHIVE_HEADER_LENGTH
    || manifestOffset + manifestLength !== size - ARCHIVE_FOOTER_LENGTH) {
    throw new ArchiveError('truncated', 'This backup manifest location does not match the file length.');
  }
  throwIfAborted(signal);
  const manifestBytes = await readRange(source, manifestOffset, manifestOffset + manifestLength);
  if (!(manifestBytes instanceof Uint8Array) || manifestBytes.length !== manifestLength) {
    throw new ArchiveError('truncated', 'The backup manifest could not be read completely.');
  }
  if (crc32(manifestBytes) !== manifestCrc) {
    throw new ArchiveError('checksum-mismatch', 'The backup manifest is damaged (checksum mismatch).');
  }
  let manifest;
  try { manifest = JSON.parse(decoder.decode(manifestBytes)); }
  catch { throw new ArchiveError('bad-manifest', 'The backup manifest is not valid JSON.'); }
  const counts = validateManifest(manifest, size, limits, magicVersion);
  const sectionsById = new Map(manifest.sections.map((section) => [section.id, section]));
  const totalUncompressedBytes = manifest.sections.reduce((sum, section) => sum + Number(section.uncompressedLength || 0), 0);

  /** @param {any} section @param {{ signal?: AbortSignal }} [readOptions] */
  const readSectionBytes = async (section, readOptions = {}) => {
    if (!section || !isRecord(section) || !sectionsById.has(section.id)
      || sectionsById.get(section.id).offset !== section.offset) {
      throw new ArchiveError('bad-section', 'That backup section is not part of this archive manifest.');
    }
    throwIfAborted(readOptions.signal || signal);
    const stored = await readRange(source, section.offset, section.offset + section.length);
    if (!(stored instanceof Uint8Array) || stored.length !== section.length) {
      throw new ArchiveError('truncated', 'A backup section could not be read completely.');
    }
    throwIfAborted(readOptions.signal || signal);
    if (crc32(stored) !== section.crc32) {
      throw new ArchiveError('checksum-mismatch', 'A backup section is damaged (checksum mismatch).');
    }
    const raw = await decodeBytes(stored, section.encoding, section.uncompressedLength);
    if (crc32(raw) !== section.contentCrc32) {
      throw new ArchiveError('checksum-mismatch', 'A backup section content is damaged (checksum mismatch).');
    }
    return raw;
  };

  /** @param {any} section @param {{ signal?: AbortSignal }} [readOptions] */
  const readSectionJson = async (section, readOptions = {}) => {
    const raw = await readSectionBytes(section, readOptions);
    let parsed;
    try { parsed = JSON.parse(decoder.decode(raw)); }
    catch { throw new ArchiveError('invalid-json', 'A backup section is not valid JSON.'); }
    if (section.type === 'state') {
      if (!isRecord(parsed)) throw new ArchiveError('invalid-section', 'The backup state section is not an object.');
      if (section.count !== 1) throw new ArchiveError('invalid-section', 'The backup state section has an invalid count.');
    } else {
      if (!Array.isArray(parsed)) throw new ArchiveError('invalid-section', 'A backup data section is not a list.');
      if (parsed.length !== section.count) throw new ArchiveError('invalid-section', 'A backup section count does not match its manifest.');
    }
    return parsed;
  };

  const sectionsOfType = (type) => manifest.sections.filter((section) => section.type === type);

  async function* routeBatches(readOptions = {}) {
    for (const section of sectionsOfType('routes')) {
      yield await readSectionJson(section, readOptions);
    }
  }

  async function* streamBatches(readOptions = {}) {
    for (const section of sectionsOfType('activityStreams')) {
      yield await readSectionJson(section, readOptions);
    }
  }

  return {
    manifest,
    version: magicVersion,
    backupKind: manifest.backupKind,
    preview: manifest.preview || null,
    size,
    totalUncompressedBytes,
    limits,
    sections: manifest.sections,
    counts,
    sectionsOfType,
    readSectionBytes,
    readSectionJson,
    readState: () => readSectionJson(sectionsOfType('state')[0]),
    routeBatches,
    streamBatches,
    async readRoutes() {
      const out = [];
      for await (const batch of routeBatches()) out.push(...batch);
      return out;
    },
    async readStreams() {
      const out = [];
      for await (const batch of streamBatches()) out.push(...batch);
      return out;
    },
  };
}
