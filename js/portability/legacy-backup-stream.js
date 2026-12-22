// @ts-check
// =============================================================================
// LEGACY BACKUP STREAM READER (v2–v4 JSON envelopes)
//
// Pre-OHB backups are one JSON string. Small files keep the existing in-memory
// importer; oversized legitimate v4 files (e.g. an older 125 MB 500-FIT export)
// are read here with bounded file slices instead of one giant string. The
// scanner extracts top-level keys and yields `activityStreams` / `routeRecords`
// array elements one at a time so the importer can validate and stage each
// record in IndexedDB before the next arrives. Malformed/truncated JSON fails
// with a specific error and no live data is touched by this module.
// =============================================================================

export class LegacyStreamError extends Error {
  /** @param {string} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = 'LegacyStreamError';
    this.code = code;
  }
}

const DEFAULT_CHUNK_BYTES = 256 * 1024;
const MAX_KEY_CHARS = 512;

function abortError() {
  const error = new Error('The backup read was cancelled.');
  error.name = 'AbortError';
  /** @type {any} */ (error).code = 'aborted';
  return error;
}

async function* sourceByteChunks(source, chunkBytes) {
  if (source instanceof Uint8Array) { yield source; return; }
  if (source instanceof ArrayBuffer) { yield new Uint8Array(source); return; }
  if (typeof source === 'string') { yield new TextEncoder().encode(source); return; }
  if (source && typeof source.stream === 'function') {
    const reader = source.stream().getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) yield value instanceof Uint8Array ? value : new Uint8Array(value);
      }
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
    return;
  }
  if (source && typeof source.slice === 'function' && Number.isFinite(Number(source.size))) {
    const size = Number(source.size);
    for (let at = 0; at < size; at += chunkBytes) {
      const part = source.slice(at, Math.min(size, at + chunkBytes));
      const buffer = part && typeof part.arrayBuffer === 'function' ? await part.arrayBuffer() : part;
      const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      if (bytes.length) yield bytes;
    }
    return;
  }
  if (source && typeof source.arrayBuffer === 'function') {
    yield new Uint8Array(await source.arrayBuffer());
    return;
  }
  throw new LegacyStreamError('unreadable-source', 'This backup file could not be read.');
}

async function* decodedTextChunks(source, options) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const signal = options.signal;
  try {
    for await (const bytes of sourceByteChunks(source, options.chunkBytes || DEFAULT_CHUNK_BYTES)) {
      if (signal?.aborted) throw abortError();
      const text = decoder.decode(bytes, { stream: true });
      if (text) yield text;
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  } catch (error) {
    if (error instanceof LegacyStreamError || /** @type {any} */ (error)?.name === 'AbortError') throw error;
    throw new LegacyStreamError('invalid-encoding', 'That backup file is not valid UTF-8 JSON.');
  }
}

class Cursor {
  constructor(iterator) {
    this.iterator = iterator;
    this.buf = '';
    this.pos = 0;
    this.eof = false;
    this.started = false;
  }
  async refill() {
    for (;;) {
      const next = await this.iterator.next();
      if (next.done) {
        this.eof = true;
        this.buf = '';
        this.pos = 0;
        return false;
      }
      if (typeof next.value === 'string' && next.value.length > 0) {
        this.buf = next.value;
        this.pos = 0;
        this.started = true;
        return true;
      }
      if (next.done) return false;
    }
  }
  async ensure() {
    while (this.pos >= this.buf.length) {
      if (!(await this.refill())) return false;
    }
    return true;
  }
  async peek() {
    return (await this.ensure()) ? this.buf[this.pos] : null;
  }
  consume() {
    if (this.pos < this.buf.length) this.pos += 1;
  }
  async skipWs() {
    for (;;) {
      if (!(await this.ensure())) return;
      let i = this.pos;
      const buf = this.buf;
      while (i < buf.length) {
        const code = buf.charCodeAt(i);
        if (code === 32 || code === 9 || code === 10 || code === 13) i += 1;
        else break;
      }
      this.pos = i;
      if (i < buf.length) return;
    }
  }
}

function failJson(message = 'That backup file is not valid JSON.') {
  return new LegacyStreamError('invalid-json', message);
}

/** Read a complete JSON string token (including quotes), bounded. */
async function readStringRaw(cursor, maxChars = MAX_KEY_CHARS) {
  const start = await cursor.peek();
  if (start !== '"') throw failJson();
  cursor.consume(); // opening quote
  const parts = ['"'];
  let total = 1;
  let escape = false;
  for (;;) {
    if (!(await cursor.ensure())) throw new LegacyStreamError('truncated', 'That backup file ends unexpectedly.');
    const buf = cursor.buf;
    let i = cursor.pos;
    const segStart = i;
    for (; i < buf.length; i += 1) {
      const ch = buf[i];
      total += 1;
      if (total > maxChars) throw new LegacyStreamError('value-too-large', 'A backup key exceeds the supported size.');
      if (escape) { escape = false; continue; }
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') {
        parts.push(buf.slice(segStart, i + 1));
        cursor.pos = i + 1;
        return parts.join('');
      }
    }
    parts.push(buf.slice(segStart, i));
    cursor.pos = i;
  }
}

/**
 * Read one JSON value as raw text (bounded by maxValueBytes characters), leaving
 * the cursor at the delimiter/whitespace after the value.
 */
async function readValueRaw(cursor, maxValueBytes = 64 * 1024 * 1024) {
  if (!(await cursor.ensure())) throw new LegacyStreamError('truncated', 'That backup file ends unexpectedly.');
  const first = cursor.buf[cursor.pos];
  const parts = [];
  let total = 0;
  const push = (text) => {
    if (!text) return;
    total += text.length;
    if (total > maxValueBytes) throw new LegacyStreamError('value-too-large', 'A backup value exceeds the supported size.');
    parts.push(text);
  };
  if (first === '{' || first === '[') {
    let depth = 0;
    let inString = false;
    let escape = false;
    for (;;) {
      if (!(await cursor.ensure())) throw new LegacyStreamError('truncated', 'That backup file ends unexpectedly.');
      const buf = cursor.buf;
      const segStart = cursor.pos;
      let i = cursor.pos;
      for (; i < buf.length; i += 1) {
        const ch = buf[i];
        if (inString) {
          if (escape) escape = false;
          else if (ch === '\\') escape = true;
          else if (ch === '"') inString = false;
          continue;
        }
        if (ch === '"') { inString = true; continue; }
        if (ch === '{' || ch === '[') depth += 1;
        else if (ch === '}' || ch === ']') {
          depth -= 1;
          if (depth === 0) {
            parts.push(buf.slice(segStart, i + 1));
            total += (i + 1 - segStart);
            if (total > maxValueBytes) throw new LegacyStreamError('value-too-large', 'A backup value exceeds the supported size.');
            cursor.pos = i + 1;
            return parts.join('');
          }
        }
      }
      parts.push(buf.slice(segStart, i));
      total += (i - segStart);
      if (total > maxValueBytes) throw new LegacyStreamError('value-too-large', 'A backup value exceeds the supported size.');
      cursor.pos = i;
    }
  }
  if (first === '"') return readStringRaw(cursor, maxValueBytes);
  // Scalar number/true/false/null.
  for (;;) {
    if (!(await cursor.ensure())) break;
    const buf = cursor.buf;
    const segStart = cursor.pos;
    let i = cursor.pos;
    for (; i < buf.length; i += 1) {
      const ch = buf[i];
      if (ch === ',' || ch === '}' || ch === ']' || ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') {
        parts.push(buf.slice(segStart, i));
        cursor.pos = i;
        return parts.join('');
      }
    }
    parts.push(buf.slice(segStart, i));
    cursor.pos = i;
  }
  return parts.join('');
}

function parseRaw(raw) {
  try { return JSON.parse(raw); }
  catch { throw failJson(); }
}

/** Stream elements of a top-level array, yielding each parsed item. */
async function* streamArrayElements(cursor, maxItemBytes) {
  await cursor.skipWs();
  let ch = await cursor.peek();
  if (ch !== '[') throw failJson();
  cursor.consume();
  await cursor.skipWs();
  ch = await cursor.peek();
  if (ch === ']') { cursor.consume(); return; }
  for (;;) {
    await cursor.skipWs();
    const raw = await readValueRaw(cursor, maxItemBytes);
    if (!raw) throw failJson();
    yield parseRaw(raw);
    await cursor.skipWs();
    ch = await cursor.peek();
    if (ch === ',') { cursor.consume(); continue; }
    if (ch === ']') { cursor.consume(); return; }
    throw failJson();
  }
}

/**
 * Incrementally read a JSON backup object. Yields:
 *   { type:'field', key, value } — small top-level fields (state, routes, coverage…)
 *   { type:'routeRecord', value } / { type:'stream', value } — array elements one by one
 *   { type:'field-absent', key } — recognized streaming arrays absent (not needed)
 * @param {any} source Blob/File/Uint8Array/ArrayBuffer/string or sliceable object
 * @param {{ chunkBytes?: number, maxValueBytes?: number, maxItemBytes?: number, signal?: AbortSignal }} [options]
 */
export async function* readLegacyBackupEvents(source, options = {}) {
  const limits = {
    chunkBytes: Math.max(16 * 1024, Number(options.chunkBytes) || DEFAULT_CHUNK_BYTES),
    maxValueBytes: Math.max(1024, Number(options.maxValueBytes) || 64 * 1024 * 1024),
    maxItemBytes: Math.max(1024, Number(options.maxItemBytes) || 64 * 1024 * 1024),
    signal: options.signal,
  };
  const cursor = new Cursor(decodedTextChunks(source, limits));
  await cursor.skipWs();
  const first = await cursor.peek();
  if (first !== '{') throw failJson('That file is not an openHybrid JSON backup.');
  cursor.consume();
  await cursor.skipWs();
  let ch = await cursor.peek();
  if (ch === '}') { cursor.consume(); return; }
  for (;;) {
    if (limits.signal?.aborted) throw abortError();
    await cursor.skipWs();
    const keyRaw = await readStringRaw(cursor);
    const key = parseRaw(keyRaw);
    if (typeof key !== 'string') throw failJson();
    await cursor.skipWs();
    if ((await cursor.peek()) !== ':') throw failJson();
    cursor.consume();
    await cursor.skipWs();
    if (key === 'activityStreams') {
      let count = 0;
      for await (const value of streamArrayElements(cursor, limits.maxItemBytes)) {
        if (limits.signal?.aborted) throw abortError();
        count += 1;
        yield { type: 'stream', value };
      }
      yield { type: 'array-count', key, count };
    } else if (key === 'routeRecords') {
      let count = 0;
      for await (const value of streamArrayElements(cursor, limits.maxItemBytes)) {
        if (limits.signal?.aborted) throw abortError();
        count += 1;
        yield { type: 'routeRecord', value };
      }
      yield { type: 'array-count', key, count };
    } else {
      const raw = await readValueRaw(cursor, limits.maxValueBytes);
      yield { type: 'field', key, value: parseRaw(raw) };
    }
    await cursor.skipWs();
    ch = await cursor.peek();
    if (ch === ',') { cursor.consume(); continue; }
    if (ch === '}') { cursor.consume(); break; }
    throw failJson();
  }
  await cursor.skipWs();
  if ((await cursor.peek()) !== null) throw failJson('That file has unexpected data after the backup object.');
}
