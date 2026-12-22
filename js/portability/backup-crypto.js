// @ts-check
// =============================================================================
// OPTIONAL ENCRYPTED BACKUP CONTAINER (OPENHYBRIDENC v1)
//
// Wraps an OHB archive in chunked, authenticated encryption using the
// platform's reviewed WebCrypto primitives:
//   • PBKDF2-HMAC-SHA-256 (600,000 iterations by default — the OWASP current
//     recommendation for PBKDF2-HMAC-SHA256) derives a 256-bit key from the
//     user's backup password with a fresh 16-byte random salt per backup.
//   • AES-256-GCM encrypts fixed-size sequential plaintext chunks (1 MiB).
//     Each chunk uses a unique 96-bit nonce (random 4-byte prefix + 64-bit
//     big-endian chunk index) and authenticates the raw header bytes, chunk
//     index and final-chunk marker as additional authenticated data.
//
// Format:
//   [24-byte magic "OPENHYBRID-ENCRYPT-V1"]
//   [4-byte big-endian header length][header JSON UTF-8 bytes]
//   repeated frames: [4-byte big-endian ciphertext length][ciphertext + 16-byte tag]
//
// The clear header carries only versioned algorithm metadata and a bounded,
// non-secret preview (creation time, app version, kind/counts). All authoritative
// content lives inside the encrypted archive manifest. Because the header is
// authenticated as AAD, modifying any header field makes decryption fail.
//
// No custom cryptography is implemented here. If WebCrypto is unavailable the
// caller must refuse encrypted backups rather than fall back to plaintext.
// =============================================================================
import { writeBackupArchive, openBackupArchive } from './backup-archive.js';
import {
  buildBackupPreview, normalizeBackupPreview,
} from './backup-coverage.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function fixedAscii(text, length) {
  const out = new Uint8Array(length);
  const bytes = encoder.encode(text);
  out.set(bytes.subarray(0, Math.min(bytes.length, length)));
  return out;
}

export const ENCRYPTED_FORMAT = 'openhybrid-encrypted';
export const ENCRYPTED_VERSION = 1;
export const ENCRYPTED_MAGIC = fixedAscii('OPENHYBRID-ENCRYPT-V1', 24);
export const ENCRYPTED_MAGIC_LENGTH = 24;

export const PBKDF2_DEFAULT_ITERATIONS = 600000;
export const PBKDF2_MIN_ITERATIONS = 100000;
export const PBKDF2_MAX_ITERATIONS = 5000000;
export const ENCRYPTED_DEFAULT_CHUNK_SIZE = 1024 * 1024;
export const ENCRYPTED_MIN_CHUNK_SIZE = 64 * 1024;
export const ENCRYPTED_MAX_CHUNK_SIZE = 4 * 1024 * 1024;
export const ENCRYPTED_MIN_PASSWORD_CHARS = 8;
export const ENCRYPTED_MAX_PASSWORD_BYTES = 512;
export const ENCRYPTED_TAG_BYTES = 16;

export const ENCRYPTED_LIMITS = Object.freeze({
  maxHeaderBytes: 16 * 1024,
  maxFileBytes: 4 * 1024 * 1024 * 1024,
  maxPlaintextBytes: 4 * 1024 * 1024 * 1024,
  maxChunks: 65536,
  minIterations: PBKDF2_MIN_ITERATIONS,
  maxIterations: PBKDF2_MAX_ITERATIONS,
  minPasswordBytes: 1,
  maxPasswordBytes: ENCRYPTED_MAX_PASSWORD_BYTES,
});

export class BackupCryptoError extends Error {
  /** @param {string} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = 'BackupCryptoError';
    this.code = code;
  }
}

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function cryptoApi() {
  const api = /** @type {any} */ (globalThis).crypto;
  return api && api.subtle && typeof api.getRandomValues === 'function' ? api : null;
}

/** True when this secure context exposes the WebCrypto APIs backups require. */
export function encryptionAvailable() {
  const api = cryptoApi();
  return !!(api && api.subtle && typeof api.subtle.importKey === 'function'
    && typeof api.subtle.deriveKey === 'function' && typeof api.subtle.encrypt === 'function'
    && typeof api.subtle.decrypt === 'function');
}

function randomBytes(length) {
  const api = cryptoApi();
  if (!api) throw new BackupCryptoError('crypto-unavailable', 'Encrypted backups need a secure browser or Android WebView with WebCrypto support.');
  const bytes = new Uint8Array(length);
  api.getRandomValues(bytes);
  return bytes;
}

function bytesToBase64(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode.apply(null, /** @type {any} */ (data.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

function base64ToBytes(text) {
  if (typeof text !== 'string' || !text || text.length > 4096 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  try {
    const binary = atob(text);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function equalsBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

function passwordBytes(password) {
  if (password instanceof Uint8Array) return password.slice();
  if (typeof password !== 'string') return null;
  return encoder.encode(password);
}

/**
 * Validate a NEW backup password before export. Recovery can never bypass this
 * or reset the password: losing it loses access to the encrypted file.
 * @param {unknown} password
 */
export function validateNewBackupPassword(password) {
  if (typeof password !== 'string') {
    return { ok: false, message: 'Enter a backup password.' };
  }
  const bytes = encoder.encode(password);
  if (Array.from(password).length < ENCRYPTED_MIN_PASSWORD_CHARS) {
    return { ok: false, message: `Use at least ${ENCRYPTED_MIN_PASSWORD_CHARS} characters for the backup password.` };
  }
  if (bytes.length > ENCRYPTED_MAX_PASSWORD_BYTES) {
    return { ok: false, message: 'That backup password is too long. Use 512 bytes or fewer.' };
  }
  if (!password.trim()) {
    return { ok: false, message: 'Enter a backup password.' };
  }
  return { ok: true, message: '' };
}

/** Human-readable strength hint; never calls a short password secure. */
export function backupPasswordHint(password) {
  const text = typeof password === 'string' ? password : '';
  if (!text) return 'A long phrase of three or more words is easier to remember and harder to guess.';
  if (Array.from(text).length < ENCRYPTED_MIN_PASSWORD_CHARS) return `Use at least ${ENCRYPTED_MIN_PASSWORD_CHARS} characters.`;
  if (text.length >= 16) return 'Good length. Store it somewhere safe — openHybrid cannot recover it.';
  return 'Store it somewhere safe — openHybrid cannot recover this password.';
}

function normalizeCryptoLimits(overrides = {}) {
  const merged = { ...ENCRYPTED_LIMITS, ...(isRecord(overrides) ? overrides : {}) };
  for (const key of Object.keys(ENCRYPTED_LIMITS)) {
    const value = Number(merged[key]);
    if (!Number.isFinite(value) || value < 0) {
      throw new BackupCryptoError('invalid-limits', `Invalid encryption limit for ${key}.`);
    }
    merged[key] = value;
  }
  return merged;
}

function sourceSize(source) {
  if (source instanceof Uint8Array) return source.byteLength;
  if (source instanceof ArrayBuffer) return source.byteLength;
  if (source && Number.isFinite(Number(source.size))) return Number(source.size);
  if (source && Number.isFinite(Number(source.byteLength))) return Number(source.byteLength);
  return null;
}

async function readRange(source, start, end) {
  if (source instanceof Uint8Array) return source.subarray(start, end);
  if (source instanceof ArrayBuffer) return new Uint8Array(source, start, end - start);
  if (source && typeof source.readRange === 'function') {
    const value = await source.readRange(start, end);
    return value instanceof Uint8Array ? value : new Uint8Array(value);
  }
  if (source && typeof source.slice === 'function') {
    const part = source.slice(start, end);
    if (part && typeof part.arrayBuffer === 'function') {
      return new Uint8Array(await part.arrayBuffer());
    }
  }
  if (source && typeof source.arrayBuffer === 'function') {
    const all = new Uint8Array(await source.arrayBuffer());
    return all.subarray(start, end);
  }
  throw new BackupCryptoError('unreadable-source', 'This backup file could not be read.');
}

function nonceFor(prefix, index) {
  const nonce = new Uint8Array(12);
  nonce.set(prefix, 0);
  const view = new DataView(nonce.buffer);
  view.setBigUint64(4, BigInt(index), false);
  return nonce;
}

function aadFor(headerBytes, index, finalFlag) {
  const out = new Uint8Array(headerBytes.length + 8 + 1);
  out.set(headerBytes, 0);
  new DataView(out.buffer).setBigUint64(headerBytes.length, BigInt(index), false);
  out[headerBytes.length + 8] = finalFlag ? 1 : 0;
  return out;
}

async function deriveKey(password, salt, iterations, usages) {
  if (!encryptionAvailable()) {
    throw new BackupCryptoError('crypto-unavailable', 'This device or browser does not provide the WebCrypto support required for encrypted backups.');
  }
  const bytes = passwordBytes(password);
  if (!bytes || bytes.length === 0) {
    throw new BackupCryptoError('password-required', 'A backup password is required.');
  }
  if (bytes.length > ENCRYPTED_MAX_PASSWORD_BYTES) {
    bytes.fill(0);
    throw new BackupCryptoError('password-too-long', 'That backup password is too long.');
  }
  try {
    const subtle = /** @type {any} */ (globalThis).crypto.subtle;
    const baseKey = await subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      usages,
    );
  } finally {
    bytes.fill(0);
  }
}

function normalizeHeaderPreview(raw) {
  return normalizeBackupPreview(raw, { backupKind: 'comprehensive' });
}

/**
 * Strictly validate an untrusted encrypted header. Throws BackupCryptoError on
 * any malformed field; never allocates from unbounded attacker values.
 */
function validateHeader(header, limits) {
  if (!isRecord(header)) throw new BackupCryptoError('bad-header', 'This encrypted backup header is not valid.');
  if (header.format !== ENCRYPTED_FORMAT) throw new BackupCryptoError('bad-header', 'This is not an openHybrid encrypted backup.');
  if (header.version !== ENCRYPTED_VERSION) {
    if (Number.isInteger(header.version) && header.version > ENCRYPTED_VERSION) {
      throw new BackupCryptoError('unsupported-version', 'This encrypted backup uses a newer format. Update openHybrid, then try again.');
    }
    throw new BackupCryptoError('unsupported-version', 'This encrypted backup version is not supported.');
  }
  if (!isRecord(header.cipher) || header.cipher.name !== 'AES-256-GCM' || header.cipher.tagLength !== 128) {
    throw new BackupCryptoError('unsupported-cipher', 'This backup uses an unsupported encryption method.');
  }
  if (!isRecord(header.kdf) || header.kdf.name !== 'PBKDF2' || header.kdf.hash !== 'SHA-256') {
    throw new BackupCryptoError('unsupported-kdf', 'This backup uses an unsupported password derivation method.');
  }
  const iterations = Number(header.kdf.iterations);
  if (!Number.isInteger(iterations) || iterations < limits.minIterations || iterations > limits.maxIterations) {
    throw new BackupCryptoError('bad-kdf', 'This backup has an unsupported password derivation cost.');
  }
  const salt = base64ToBytes(header.kdf.salt);
  if (!salt || salt.length < 16 || salt.length > 64) {
    throw new BackupCryptoError('bad-header', 'This encrypted backup has an invalid salt.');
  }
  if (!isRecord(header.chunk)) throw new BackupCryptoError('bad-header', 'This encrypted backup is missing its chunk settings.');
  const chunkSize = Number(header.chunk.size);
  if (!Number.isInteger(chunkSize) || chunkSize < ENCRYPTED_MIN_CHUNK_SIZE || chunkSize > ENCRYPTED_MAX_CHUNK_SIZE) {
    throw new BackupCryptoError('bad-header', 'This encrypted backup has an invalid chunk size.');
  }
  const noncePrefix = base64ToBytes(header.chunk.noncePrefix);
  if (!noncePrefix || noncePrefix.length !== 4) {
    throw new BackupCryptoError('bad-header', 'This encrypted backup has an invalid nonce prefix.');
  }
  if (!isRecord(header.content) || header.content.format !== 'openhybrid-archive') {
    throw new BackupCryptoError('bad-header', 'This encrypted backup does not contain a supported archive.');
  }
  const innerVersion = Number(header.content.version);
  if (!Number.isInteger(innerVersion) || innerVersion < 1 || innerVersion > 2) {
    if (Number.isInteger(innerVersion) && innerVersion > 2) {
      throw new BackupCryptoError('unsupported-version', 'This encrypted backup contains a newer archive format. Update openHybrid, then try again.');
    }
    throw new BackupCryptoError('bad-header', 'This encrypted backup contains an unsupported archive version.');
  }
  return {
    header,
    iterations,
    salt,
    chunkSize,
    noncePrefix,
    innerVersion,
    preview: normalizeHeaderPreview(header.preview),
  };
}

/**
 * Read and validate only the clear encrypted-container header. Safe for
 * untrusted local files before the user enters a password; preview values are
 * bounded and never used to authorise a restore.
 * @param {any} source
 * @param {{ limits?: Partial<typeof ENCRYPTED_LIMITS>, signal?: AbortSignal }} [options]
 */
export async function readEncryptedBackupHeader(source, options = {}) {
  const limits = normalizeCryptoLimits(options.limits);
  const size = sourceSize(source);
  if (size == null || !Number.isSafeInteger(size) || size <= ENCRYPTED_MAGIC_LENGTH + 4) {
    throw new BackupCryptoError('truncated', 'That encrypted backup file is empty or truncated.');
  }
  if (size > limits.maxFileBytes) {
    throw new BackupCryptoError('file-too-large', 'That encrypted backup is larger than the supported limit.');
  }
  if (options.signal?.aborted) throw Object.assign(new Error('The backup operation was cancelled.'), { name: 'AbortError', code: 'aborted' });
  const magic = await readRange(source, 0, ENCRYPTED_MAGIC_LENGTH);
  if (!(magic instanceof Uint8Array) || !equalsBytes(magic, ENCRYPTED_MAGIC)) {
    throw new BackupCryptoError('bad-magic', 'That file is not an openHybrid encrypted backup.');
  }
  const lengthBytes = await readRange(source, ENCRYPTED_MAGIC_LENGTH, ENCRYPTED_MAGIC_LENGTH + 4);
  if (!(lengthBytes instanceof Uint8Array) || lengthBytes.length !== 4) {
    throw new BackupCryptoError('truncated', 'That encrypted backup header is incomplete.');
  }
  const headerLength = new DataView(lengthBytes.buffer, lengthBytes.byteOffset, 4).getUint32(0, false);
  if (headerLength <= 0 || headerLength > limits.maxHeaderBytes) {
    throw new BackupCryptoError('bad-header', 'That encrypted backup header has an invalid size.');
  }
  const headerEnd = ENCRYPTED_MAGIC_LENGTH + 4 + headerLength;
  if (headerEnd + 4 + ENCRYPTED_TAG_BYTES > size) {
    throw new BackupCryptoError('truncated', 'That encrypted backup is missing its encrypted payload.');
  }
  const headerBytes = await readRange(source, ENCRYPTED_MAGIC_LENGTH + 4, headerEnd);
  if (!(headerBytes instanceof Uint8Array) || headerBytes.length !== headerLength) {
    throw new BackupCryptoError('truncated', 'That encrypted backup header could not be read completely.');
  }
  let header;
  try { header = JSON.parse(decoder.decode(headerBytes)); }
  catch { throw new BackupCryptoError('bad-header', 'That encrypted backup header is not valid JSON.'); }
  const validated = validateHeader(header, limits);
  const cryptoBytes = size - headerEnd;
  const frameSize = 4 + validated.chunkSize + ENCRYPTED_TAG_BYTES;
  const chunkCount = Math.ceil(cryptoBytes / frameSize);
  if (chunkCount < 1 || chunkCount > limits.maxChunks) {
    throw new BackupCryptoError('truncated', 'That encrypted backup payload has an invalid size.');
  }
  const lastFrameBytes = cryptoBytes - (chunkCount - 1) * frameSize;
  const lastPlainBytes = lastFrameBytes - 4 - ENCRYPTED_TAG_BYTES;
  if (!Number.isInteger(lastPlainBytes) || lastPlainBytes < 1 || lastPlainBytes > validated.chunkSize) {
    throw new BackupCryptoError('truncated', 'That encrypted backup is incomplete or damaged.');
  }
  const plaintextLength = (chunkCount - 1) * validated.chunkSize + lastPlainBytes;
  if (plaintextLength > limits.maxPlaintextBytes) {
    throw new BackupCryptoError('file-too-large', 'That encrypted backup expands beyond the supported size limit.');
  }
  return {
    ...validated,
    limits,
    size,
    headerBytes,
    headerEnd,
    frameSize,
    chunkCount,
    lastPlainBytes,
    plaintextLength,
    encrypted: true,
    formatVersion: ENCRYPTED_VERSION,
    createdAt: validated.preview.generatedAt,
    appVersion: validated.preview.appVersion,
    backupKind: validated.preview.backupKind,
  };
}

/** Quick magic check without validating the rest of the file. */
export async function detectEncryptedBackup(source) {
  const size = sourceSize(source);
  if (size == null || size < ENCRYPTED_MAGIC_LENGTH) return false;
  try {
    const magic = await readRange(source, 0, ENCRYPTED_MAGIC_LENGTH);
    return magic instanceof Uint8Array && equalsBytes(magic, ENCRYPTED_MAGIC);
  } catch {
    return false;
  }
}

/** True when the clear header says the payload is an OHB archive the app knows. */
export function encryptedContentSupported(headerInfo) {
  return !!headerInfo && headerInfo.contentVersion >= 1 && headerInfo.contentVersion <= 2;
}

/**
 * Create the encrypted-container writer around an already-started outer sink.
 * The caller can call `writer.write` with archive bytes and then `finish()`.
 * @param {{
 *   outerSink: { write(bytes: Uint8Array): Promise<void>|void },
 *   password: string,
 *   preview?: any,
 *   state?: any,
 *   options?: { iterations?: number, chunkSize?: number, limits?: Partial<typeof ENCRYPTED_LIMITS>, backupKind?: string, snapshotMs?: number, appVersion?: string, now?: string, createdAt?: string, routeCount?: number, streamCount?: number, recordingCount?: number },
 * }} config
 */
export async function createEncryptedBackupWriter(config) {
  const { outerSink, password } = config;
  if (!outerSink || typeof outerSink.write !== 'function') {
    throw new BackupCryptoError('invalid-sink', 'An encrypted backup destination is required.');
  }
  if (!encryptionAvailable()) {
    throw new BackupCryptoError('crypto-unavailable', 'Encrypted backups are unavailable because this browser or WebView has no WebCrypto support.');
  }
  const limits = normalizeCryptoLimits(config.options?.limits);
  const minChars = ENCRYPTED_MIN_PASSWORD_CHARS;
  if (typeof password !== 'string' || Array.from(password).length < minChars || !password.trim()) {
    throw new BackupCryptoError('weak-password', `Use at least ${minChars} characters for the backup password.`);
  }
  const iterations = Number.isInteger(config.options?.iterations) ? Number(config.options?.iterations) : PBKDF2_DEFAULT_ITERATIONS;
  if (iterations < limits.minIterations || iterations > limits.maxIterations) {
    throw new BackupCryptoError('bad-kdf', 'The encryption cost is outside the supported range.');
  }
  const chunkSize = Number.isInteger(config.options?.chunkSize) ? Number(config.options?.chunkSize) : ENCRYPTED_DEFAULT_CHUNK_SIZE;
  if (chunkSize < ENCRYPTED_MIN_CHUNK_SIZE || chunkSize > ENCRYPTED_MAX_CHUNK_SIZE) {
    throw new BackupCryptoError('bad-header', 'The encryption chunk size is outside the supported range.');
  }
  const salt = randomBytes(16);
  const noncePrefix = randomBytes(4);
  const normalizedPreview = normalizeBackupPreview(
    config.preview || buildBackupPreview(config.state, {
      backupKind: config.options?.backupKind,
      createdAt: config.options?.now || config.options?.createdAt,
      appVersion: config.options?.appVersion,
      routeCount: config.options?.routeCount,
      streamCount: config.options?.streamCount,
      recordingCount: config.options?.recordingCount,
    }),
    { backupKind: config.options?.backupKind || 'comprehensive' },
  );
  if (!normalizedPreview.generatedAt) normalizedPreview.generatedAt = new Date().toISOString();
  const header = {
    format: ENCRYPTED_FORMAT,
    version: ENCRYPTED_VERSION,
    cipher: { name: 'AES-256-GCM', tagLength: 128 },
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: bytesToBase64(salt) },
    chunk: { size: chunkSize, noncePrefix: bytesToBase64(noncePrefix) },
    content: { format: 'openhybrid-archive', version: 2 },
    preview: normalizedPreview,
  };
  const headerBytes = encoder.encode(JSON.stringify(header));
  if (headerBytes.length > limits.maxHeaderBytes) {
    throw new BackupCryptoError('bad-header', 'The encrypted backup header is too large.');
  }
  const key = await deriveKey(password, salt, iterations, ['encrypt']);
  const subtle = /** @type {any} */ (globalThis).crypto.subtle;
  const lengthPrefix = new Uint8Array(4);
  new DataView(lengthPrefix.buffer).setUint32(0, headerBytes.length, false);
  await outerSink.write(ENCRYPTED_MAGIC);
  await outerSink.write(lengthPrefix);
  await outerSink.write(headerBytes);

  let buffer = new Uint8Array(chunkSize);
  let filled = 0;
  let chunkIndex = 0;
  let bytesWritten = ENCRYPTED_MAGIC_LENGTH + 4 + headerBytes.length;
  let finalized = false;

  const flushChunk = async (finalFlag, length) => {
    if (length <= 0) throw new BackupCryptoError('empty-payload', 'An encrypted backup cannot be empty.');
    const plain = new Uint8Array(length);
    plain.set(buffer.subarray(0, length));
    let cipher;
    try {
      const encrypted = await subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: nonceFor(noncePrefix, chunkIndex),
          additionalData: aadFor(headerBytes, chunkIndex, finalFlag),
          tagLength: 128,
        },
        key,
        plain,
      );
      cipher = new Uint8Array(encrypted);
    } catch {
      throw new BackupCryptoError('encryption-failed', 'The backup could not be encrypted on this device.');
    } finally {
      plain.fill(0);
    }
    const frame = new Uint8Array(4 + cipher.length);
    new DataView(frame.buffer).setUint32(0, cipher.length, false);
    frame.set(cipher, 4);
    await outerSink.write(frame);
    bytesWritten += frame.length;
    chunkIndex += 1;
    filled = 0;
  };

  return {
    header,
    preview: normalizedPreview,
    headerBytes,
    get chunks() { return chunkIndex; },
    get bytesWritten() { return bytesWritten; },
    async write(bytes) {
      if (finalized) throw new BackupCryptoError('closed', 'The encrypted backup has already been finished.');
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      let offset = 0;
      if (filled === chunkSize && data.length > 0) {
        await flushChunk(false, chunkSize);
      }
      while (offset < data.length) {
        const space = chunkSize - filled;
        const take = Math.min(space, data.length - offset);
        buffer.set(data.subarray(offset, offset + take), filled);
        filled += take;
        offset += take;
        if (filled === chunkSize && offset < data.length) {
          await flushChunk(false, chunkSize);
        }
      }
    },
    async finish() {
      if (finalized) throw new BackupCryptoError('closed', 'The encrypted backup has already been finished.');
      finalized = true;
      if (filled <= 0) throw new BackupCryptoError('empty-payload', 'The backup archive was empty; no file was written.');
      await flushChunk(true, filled);
      buffer = new Uint8Array(0);
      return {
        header,
        preview: normalizedPreview,
        headerBytes,
        bytesWritten,
        chunks: chunkIndex,
        plaintextLength: bytesWritten - ENCRYPTED_MAGIC_LENGTH - 4 - headerBytes.length - chunkIndex * (4 + ENCRYPTED_TAG_BYTES),
      };
    },
  };
}

/**
 * Write an OHB v2 archive into an encrypted container through an outer sink.
 * `outerSink` must already be prepared (`begin()` handled by the caller).
 * @param {any} state
 * @param {{ write(bytes: Uint8Array): Promise<void>|void }} outerSink
 * @param {string} password
 * @param {any} [deps]
 */
export async function writeEncryptedBackupArchive(state, outerSink, password, deps = {}) {
  const writer = await createEncryptedBackupWriter({
    outerSink,
    password,
    state,
    preview: deps.preview,
    options: {
      iterations: deps.iterations,
      chunkSize: deps.chunkSize,
      limits: deps.cryptoLimits,
      backupKind: deps.backupKind,
      now: deps.now,
      createdAt: deps.now,
      appVersion: deps.appVersion,
      routeCount: deps.routeCount,
      streamCount: deps.streamCount,
      recordingCount: deps.recordingCount,
    },
  });
  try {
    const summary = await writeBackupArchive(state, { write: (bytes) => writer.write(bytes) }, {
      ...deps,
      archiveVersion: 2,
      backupKind: deps.backupKind,
    });
    const finished = await writer.finish();
    return {
      ...summary,
      encryption: {
        header: writer.header,
        preview: writer.preview,
        chunks: finished.chunks,
        bytesWritten: finished.bytesWritten,
        plaintextLength: finished.plaintextLength,
      },
    };
  } catch (error) {
    // The outer sink is a temp file/picker/download and is aborted by the
    // caller; never report a partial encrypted file as a backup.
    throw error;
  }
}

/**
 * In-memory encrypted archive helper for tests and small exports.
 * @param {any} state
 * @param {string} password
 * @param {any} [deps]
 */
export async function buildEncryptedBackupBytes(state, password, deps = {}) {
  const parts = [];
  let bytesWritten = 0;
  const outerSink = {
    async write(bytes) {
      parts.push(new Uint8Array(bytes));
      bytesWritten += bytes.length;
    },
  };
  const summary = await writeEncryptedBackupArchive(state, outerSink, password, deps);
  const bytes = concatBytes(parts);
  return { ...summary, bytes, byteLength: bytes.length };
}

/**
 * Open an encrypted backup for authenticated random-access reading. The
 * returned `source` is a bounded random-access view of the decrypted OHB
 * archive that can be passed to `openBackupArchive`.
 *
 * A wrong password and a tampered file both fail GCM authentication; we never
 * distinguish them in a way that helps an attacker, and no plaintext is exposed
 * before the first chunk authenticates.
 *
 * @param {any} source Blob/File/Uint8Array/ArrayBuffer or {size,readRange}
 * @param {string|Uint8Array} password
 * @param {{ limits?: Partial<typeof ENCRYPTED_LIMITS>, signal?: AbortSignal, cacheChunks?: number }} [options]
 */
export async function openEncryptedBackup(source, password, options = {}) {
  const info = await readEncryptedBackupHeader(source, options);
  const limits = info.limits;
  const pwdBytes = passwordBytes(password);
  if (!pwdBytes || pwdBytes.length === 0) {
    throw new BackupCryptoError('password-required', 'Enter the backup password to open this encrypted backup.');
  }
  if (pwdBytes.length > limits.maxPasswordBytes) {
    pwdBytes.fill(0);
    throw new BackupCryptoError('password-too-long', 'That backup password is too long.');
  }
  const key = await deriveKey(pwdBytes, info.salt, info.iterations, ['decrypt']);
  pwdBytes.fill(0);
  const subtle = /** @type {any} */ (globalThis).crypto.subtle;
  const cacheLimit = Math.max(1, Math.min(6, Number(options.cacheChunks) || 2));
  /** @type {Map<number, Promise<Uint8Array>>} */
  const cache = new Map();
  const chunkPlainLength = (index) => (index === info.chunkCount - 1 ? info.lastPlainBytes : info.chunkSize);

  const decryptChunk = async (index) => {
    if (!Number.isInteger(index) || index < 0 || index >= info.chunkCount) {
      throw new BackupCryptoError('out-of-range', 'The requested backup range is outside the file.');
    }
    const offset = info.headerEnd + index * info.frameSize;
    const plainLength = chunkPlainLength(index);
    const frameBytes = 4 + plainLength + ENCRYPTED_TAG_BYTES;
    const frame = await readRange(source, offset, offset + frameBytes);
    if (!(frame instanceof Uint8Array) || frame.length !== frameBytes) {
      throw new BackupCryptoError('truncated', 'The encrypted backup could not be read completely.');
    }
    const cipherLength = new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, false);
    if (cipherLength !== plainLength + ENCRYPTED_TAG_BYTES) {
      throw new BackupCryptoError('truncated', 'An encrypted backup segment has an invalid length.');
    }
    const cipher = frame.subarray(4);
    try {
      const decrypted = await subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: nonceFor(info.noncePrefix, index),
          additionalData: aadFor(info.headerBytes, index, index === info.chunkCount - 1),
          tagLength: 128,
        },
        key,
        cipher,
      );
      const plain = new Uint8Array(decrypted);
      if (plain.length !== plainLength) {
        throw new BackupCryptoError('authentication-failed', 'Incorrect password, or this backup is damaged or has been modified.');
      }
      return plain;
    } catch (error) {
      if (error instanceof BackupCryptoError) throw error;
      throw new BackupCryptoError('authentication-failed', 'Incorrect password, or this backup is damaged or has been modified.');
    }
  };

  const getChunk = (index) => {
    const existing = cache.get(index);
    if (existing) {
      cache.delete(index);
      cache.set(index, existing);
      return existing;
    }
    const pending = decryptChunk(index);
    cache.set(index, pending);
    while (cache.size > cacheLimit) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    pending.catch(() => { if (cache.get(index) === pending) cache.delete(index); });
    return pending;
  };

  const decryptedSource = {
    size: info.plaintextLength,
    /** @param {number} start @param {number} end */
    async readRange(start, end) {
      if (options.signal?.aborted) {
        throw Object.assign(new Error('The backup operation was cancelled.'), { name: 'AbortError', code: 'aborted' });
      }
      const s = Math.max(0, Math.trunc(Number(start)));
      const e = Math.min(info.plaintextLength, Math.trunc(Number(end)));
      if (!Number.isSafeInteger(s) || !Number.isSafeInteger(e) || s < 0 || e < s) {
        throw new BackupCryptoError('out-of-range', 'The requested backup range is invalid.');
      }
      if (s === e) return new Uint8Array(0);
      const firstChunk = Math.floor(s / info.chunkSize);
      const lastChunk = Math.floor((e - 1) / info.chunkSize);
      const parts = [];
      for (let index = firstChunk; index <= lastChunk; index += 1) {
        const plain = await getChunk(index);
        const chunkStart = index * info.chunkSize;
        const localStart = Math.max(0, s - chunkStart);
        const localEnd = Math.min(plain.length, e - chunkStart);
        parts.push(plain.subarray(localStart, localEnd));
      }
      return parts.length === 1 && parts[0].length === e - s ? parts[0] : concatBytes(parts);
    },
  };

  // Authenticate the first chunk before returning so a wrong password never
  // reaches preview/restore logic and every later read is already past auth.
  await decryptedSource.readRange(0, Math.min(1, info.plaintextLength));

  return {
    source: decryptedSource,
    header: info.header,
    headerBytes: info.headerBytes,
    preview: info.preview,
    encrypted: true,
    formatVersion: ENCRYPTED_VERSION,
    innerVersion: info.innerVersion,
    plaintextLength: info.plaintextLength,
    chunkCount: info.chunkCount,
    iterations: info.iterations,
    createdAt: info.preview.generatedAt,
    appVersion: info.preview.appVersion,
    backupKind: info.preview.backupKind,
  };
}

/**
 * Convenience: authenticate, decrypt and open the inner OHB archive reader.
 * @param {any} source
 * @param {string|Uint8Array} password
 * @param {any} [options]
 */
export async function openEncryptedBackupArchive(source, password, options = {}) {
  const opened = await openEncryptedBackup(source, password, options);
  const archive = await openBackupArchive(opened.source, {
    limits: options.archiveLimits,
    signal: options.signal,
  });
  return { ...opened, archive };
}

/**
 * Verify that a password can decrypt the first and last chunk (full file auth
 * during preview is completed when the archive manifest/footer are read).
 * @param {any} source
 * @param {string} password
 * @param {any} [options]
 */
export async function verifyEncryptedBackupPassword(source, password, options = {}) {
  const info = await readEncryptedBackupHeader(source, options);
  const opened = await openEncryptedBackup(source, password, options);
  // Reading one byte from the last chunk also authenticates the manifest tail.
  await opened.source.readRange(info.plaintextLength - 1, info.plaintextLength);
  return { ok: true, preview: opened.preview };
}
