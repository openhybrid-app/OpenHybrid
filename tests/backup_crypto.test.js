// Backup Resilience 2.0 — authenticated encrypted container contracts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEncryptedBackupBytes, openEncryptedBackup, openEncryptedBackupArchive, detectEncryptedBackup,
  readEncryptedBackupHeader, validateNewBackupPassword, backupPasswordHint, encryptionAvailable,
  BackupCryptoError, ENCRYPTED_MAGIC_LENGTH, PBKDF2_DEFAULT_ITERATIONS,
} from '../js/portability/backup-crypto.js';
import { openBackupArchive } from '../js/portability/backup-archive.js';

const KDF = 1000;
const FAST = { minIterations: 1000, maxIterations: 5000 };

function sampleState(extra = {}) {
  return {
    schemaVersion: 21,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    weeks: {
      1: {
        dates: { mon: '2026-12-01' },
        lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
      },
    },
    settings: { name: 'Synthetic Athlete', theme: 'dark', weightUnit: 'kg' },
    customPrograms: [{ id: 'personal-1', name: 'Personal' }],
    customExercises: ['Landmine Row'],
    activityRecordings: {},
    ...extra,
  };
}

const ROUTES = [{
  id: 'route:run-1', sessionId: 'run-1', activationId: 'act-1', week: 'arch:fit:fit_1',
  day: 'sat', localDate: '2026-12-12', coordinates: [[-33.8688, 151.2093], [-33.869, 151.2095]],
}];

test('WebCrypto is available in the Node test runtime and password policy is explicit', () => {
  assert.equal(encryptionAvailable(), true);
  assert.equal(validateNewBackupPassword('short').ok, false);
  assert.equal(validateNewBackupPassword('correct horse battery staple').ok, true);
  assert.equal(validateNewBackupPassword('        ').ok, false);
  assert.match(backupPasswordHint(''), /three or more words|characters/i);
  assert.match(backupPasswordHint('correct horse battery staple'), /cannot recover/i);
  assert.equal(PBKDF2_DEFAULT_ITERATIONS, 600000);
});

test('encrypted OHB v2 round-trips with fresh salt/nonce, authenticated header and no plaintext leak', async () => {
  const password = 'correct horse battery staple';
  const first = await buildEncryptedBackupBytes(sampleState(), password, {
    routes: ROUTES, streams: [], backupKind: 'comprehensive',
    now: '2026-12-21T08:42:00.000Z', appVersion: '0.26.0', iterations: KDF, cryptoLimits: FAST,
  });
  const second = await buildEncryptedBackupBytes(sampleState(), password, {
    routes: ROUTES, streams: [], backupKind: 'comprehensive',
    now: '2026-12-21T08:42:00.000Z', appVersion: '0.26.0', iterations: KDF, cryptoLimits: FAST,
  });
  assert.notDeepEqual(first.encryption.header.kdf.salt, second.encryption.header.kdf.salt);
  assert.notDeepEqual(first.encryption.header.chunk.noncePrefix, second.encryption.header.chunk.noncePrefix);
  assert.equal(await detectEncryptedBackup(first.bytes), true);
  assert.equal(await detectEncryptedBackup(new Uint8Array(10)), false);
  const text = Buffer.from(first.bytes).toString('latin1');
  assert.equal(text.includes('Synthetic Athlete'), false, 'encrypted file must not contain plaintext state');
  assert.equal(text.includes(password), false, 'encrypted file must not contain the password');

  const header = await readEncryptedBackupHeader(first.bytes, { limits: FAST });
  assert.equal(header.preview.appVersion, '0.26.0');
  assert.equal(header.preview.backupKind, 'comprehensive');
  assert.equal(header.preview.workouts, 1);
  assert.equal(header.encrypted, true);
  assert.equal(header.header.cipher.name, 'AES-256-GCM');

  const opened = await openEncryptedBackupArchive(first.bytes, password, { limits: FAST });
  assert.equal(opened.innerVersion, 2);
  assert.equal(opened.archive.version, 2);
  assert.equal(opened.archive.backupKind, 'comprehensive');
  const state = await opened.archive.readState();
  assert.equal(state.settings.name, 'Synthetic Athlete');
  assert.equal((await opened.archive.readRoutes()).length, 1);
  assert.equal(opened.archive.manifest.encryption, undefined);
});

test('compact encrypted backups omit routes/streams and declare that coverage explicitly', async () => {
  const built = await buildEncryptedBackupBytes(sampleState(), 'correct horse battery staple', {
    routes: ROUTES, streams: [], backupKind: 'compact', now: '2026-12-21T08:42:00.000Z',
    iterations: KDF, cryptoLimits: FAST,
  });
  const opened = await openEncryptedBackupArchive(built.bytes, 'correct horse battery staple', { limits: FAST });
  assert.equal(opened.archive.backupKind, 'compact');
  assert.equal(opened.archive.manifest.coverage.includes.gpsRoutes, false);
  assert.equal(opened.archive.manifest.coverage.includes.sensorStreams, false);
  assert.equal((await opened.archive.readRoutes()).length, 0);
  assert.equal(opened.preview.routes, 0);
});

test('wrong passwords, tampered ciphertext and modified authenticated header fields are rejected safely', async () => {
  const password = 'correct horse battery staple';
  const built = await buildEncryptedBackupBytes(sampleState(), password, {
    routes: ROUTES, streams: [], iterations: KDF, cryptoLimits: FAST,
    now: '2026-12-21T08:42:00.000Z', appVersion: '0.26.0',
  });
  await assert.rejects(() => openEncryptedBackup(built.bytes, 'wrong password entirely', { limits: FAST }),
    (error) => error instanceof BackupCryptoError && error.code === 'authentication-failed' && /Incorrect password/i.test(error.message));

  const cipherTamper = new Uint8Array(built.bytes);
  cipherTamper[cipherTamper.length - 2] ^= 0x20;
  await assert.rejects(() => openEncryptedBackup(cipherTamper, password, { limits: FAST }),
    (error) => error.code === 'authentication-failed');

  // Flip a character inside the clear preview metadata while keeping valid JSON;
  // the raw header bytes are authenticated as AAD so decryption must fail.
  const headerBytes = built.encryption.header && built.encryption.headerBytes;
  void headerBytes;
  const idx = Buffer.from(built.bytes).indexOf(Buffer.from('0.26.0'));
  assert.ok(idx > ENCRYPTED_MAGIC_LENGTH);
  const metaTamper = new Uint8Array(built.bytes);
  metaTamper[idx] = '9'.charCodeAt(0);
  await assert.rejects(() => openEncryptedBackup(metaTamper, password, { limits: FAST }),
    (error) => error.code === 'authentication-failed' || error.code === 'bad-header');

  // Truncation is rejected before any plaintext is returned.
  const truncated = built.bytes.slice(0, built.bytes.length - 30);
  await assert.rejects(() => openEncryptedBackup(truncated, password, { limits: FAST }),
    (error) => ['truncated', 'authentication-failed'].includes(error.code));

  // Wrong password must not be accepted even if the file is small/empty-looking.
  await assert.rejects(() => openEncryptedBackup(new Uint8Array(5), password, { limits: FAST }),
    (error) => error.code === 'truncated');
});

test('untrusted headers with unsupported algorithms, excessive cost or malformed fields fail closed', async () => {
  const built = await buildEncryptedBackupBytes(sampleState(), 'correct horse battery staple', {
    routes: ROUTES, streams: [], iterations: KDF, cryptoLimits: FAST,
  });
  const fs = await import('node:fs');
  void fs;
  const bytes = new Uint8Array(built.bytes);
  const headerLen = new DataView(bytes.buffer).getUint32(ENCRYPTED_MAGIC_LENGTH, false);
  const headerStart = ENCRYPTED_MAGIC_LENGTH + 4;
  const original = JSON.parse(new TextDecoder().decode(bytes.subarray(headerStart, headerStart + headerLen)));

  const rebuild = (headerObj) => {
    const headerBytes = new TextEncoder().encode(JSON.stringify(headerObj));
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, headerBytes.length, false);
    const out = new Uint8Array(ENCRYPTED_MAGIC_LENGTH + 4 + headerBytes.length + (bytes.length - headerStart - headerLen));
    out.set(bytes.subarray(0, ENCRYPTED_MAGIC_LENGTH), 0);
    out.set(length, ENCRYPTED_MAGIC_LENGTH);
    out.set(headerBytes, ENCRYPTED_MAGIC_LENGTH + 4);
    out.set(bytes.subarray(headerStart + headerLen), ENCRYPTED_MAGIC_LENGTH + 4 + headerBytes.length);
    return out;
  };

  const weak = rebuild({ ...original, kdf: { ...original.kdf, iterations: 1 } });
  await assert.rejects(() => readEncryptedBackupHeader(weak, { limits: FAST }), (error) => error.code === 'bad-kdf');

  const future = rebuild({ ...original, version: 2 });
  await assert.rejects(() => readEncryptedBackupHeader(future), (error) => error.code === 'unsupported-version');

  const badCipher = rebuild({ ...original, cipher: { name: 'XOR', tagLength: 128 } });
  await assert.rejects(() => readEncryptedBackupHeader(badCipher), (error) => error.code === 'unsupported-cipher');

  const hugeChunk = rebuild({ ...original, chunk: { ...original.chunk, size: 99 * 1024 * 1024 } });
  await assert.rejects(() => readEncryptedBackupHeader(hugeChunk, { limits: FAST }), (error) => error.code === 'bad-header');

  const hugeCost = rebuild({ ...original, kdf: { ...original.kdf, iterations: 100000000 } });
  await assert.rejects(() => readEncryptedBackupHeader(hugeCost, { limits: FAST }), (error) => error.code === 'bad-kdf');

  // Replacing the header with valid JSON but a different iteration count must
  // also fail authentication when opened (AAD binds the header bytes).
  const alteredCost = rebuild({ ...original, kdf: { ...original.kdf, iterations: 2000 } });
  await assert.rejects(() => openEncryptedBackupAltered(alteredCost), (error) => error.code === 'authentication-failed');
});

async function openEncryptedBackupAltered(bytes) {
  // The header parser limits allow 2000; key changes so GCM rejects.
  return openEncryptedBackup(bytes, 'correct horse battery staple', { limits: { minIterations: 1000, maxIterations: 5000 } });
}

test('multi-chunk encryption crosses the chunk boundary and supports random-access decryption', async () => {
  const state = sampleState({ weeks: { 1: { lifts: { mon: { 'Back Squat': Array.from({ length: 3000 }, (_, i) => ({ w: String(60 + (i % 80)), r: String(5 + (i % 3)), c: true, note: `${String(i).padStart(5, '0')}-${'x'.repeat(48)}` })) } } } } });
  const built = await buildEncryptedBackupBytes(state, 'correct horse battery staple', {
    routes: ROUTES, streams: [], iterations: KDF, cryptoLimits: FAST, chunkSize: 64 * 1024, compress: false,
  });
  assert.ok(built.encryption.chunks >= 2, `expected multiple chunks, got ${built.encryption.chunks}`);
  const opened = await openEncryptedBackup(built.bytes, 'correct horse battery staple', {
    limits: FAST, cacheChunks: 1,
  });
  assert.ok(opened.plaintextLength > 64 * 1024);
  const middle = await opened.source.readRange(64 * 1024 - 10, 64 * 1024 + 10);
  assert.equal(middle.length, 20);
  const full = await openBackupArchive(opened.source);
  const restored = await full.readState();
  assert.equal(restored.weeks[1].lifts.mon['Back Squat'].length, 3000);
});
