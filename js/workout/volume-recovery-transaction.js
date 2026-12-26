// @ts-check
// =============================================================================
// CRASH-CONSISTENT HISTORICAL VOLUME RECOVERY TRANSACTIONS
// (js/workout/volume-recovery-transaction.js)
//
// Durable two-record protocol over localStorage:
//   - committed backup key (`openhybrid_volume_recovery_backup_v1`) holds the
//     last durably committed rollback backup;
//   - transaction journal key (`openhybrid_volume_recovery_tx_v1`) holds the
//     previous committed backup raw, the staged next backup raw (apply) or
//     null (rollback), the operation, the starting row layout and ownership.
//
// Protocol:
//   1. Write/verify the journal BEFORE awaiting the workout state save.
//   2. Await saveState() (compact root + split-storage slices).
//   3. Verify the journal is still ours and the committed backup is still the
//      expected base, then commit the backup change and remove the journal.
// Reconciliation on restart inspects the journal, the current rows and the
// committed backup: completed state commits finalize the backup change; state
// that never committed (or partially committed split storage) is repaired back
// to the recorded starting layout and the previous backup is preserved. Any
// newer journal/committed value from another tab fails closed without
// overwriting it. A backup written under a different/older format is never
// silently destroyed.
// =============================================================================
import {
  classifyVolumeRecoveryEntryRow, reconstructVolumeRecoveryRow,
  replaceVolumeRecoveryRows, validateVolumeRecoveryBackup,
  volumeRecoveryDigest,
} from './volume-recovery.js';

export const VOLUME_RECOVERY_BACKUP_KEY = 'openhybrid_volume_recovery_backup_v1';
export const VOLUME_RECOVERY_TX_KEY = 'openhybrid_volume_recovery_tx_v1';
export const VOLUME_RECOVERY_TX_VERSION = 1;
export const VOLUME_RECOVERY_TX_KIND = 'openhybrid-volume-recovery-transaction';
export const VOLUME_RECOVERY_TX_LEASE_MS = 30000;
export const VOLUME_RECOVERY_STATE_KEY = 'hybrid_engine_v2_state';

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function resolveStorage(storage) {
  if (storage) return storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

function safeGet(storage, key) {
  if (!storage) return { ok: false, error: 'storage-unavailable' };
  try { return { ok: true, value: storage.getItem(key) }; } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function safeSet(storage, key, value) {
  if (!storage) return { ok: false, error: 'storage-unavailable' };
  try { storage.setItem(key, value); return { ok: true }; } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function safeRemove(storage, key) {
  if (!storage) return { ok: false, error: 'storage-unavailable' };
  try { storage.removeItem(key); return { ok: true }; } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

let memoryTabId = null;
/** Stable per-tab id (survives reload via sessionStorage where available). */
export function currentRecoveryTabId() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const key = 'openhybrid_volume_recovery_tab_v1';
      let value = sessionStorage.getItem(key);
      if (!value) {
        value = makeId('vrtab');
        sessionStorage.setItem(key, value);
      }
      return value;
    }
  } catch { /* fall through */ }
  if (!memoryTabId) memoryTabId = makeId('vrtab');
  return memoryTabId;
}

let fallbackIdCounter = 0;

function makeId(prefix) {
  try {
    const cryptoApi = globalThis.crypto;
    if (typeof cryptoApi?.randomUUID === 'function') {
      return `${prefix}_${cryptoApi.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    }
    if (typeof cryptoApi?.getRandomValues === 'function') {
      const bytes = new Uint8Array(10);
      cryptoApi.getRandomValues(bytes);
      return `${prefix}_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    }
  } catch { /* fall through to monotonic fallback */ }
  fallbackIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${fallbackIdCounter.toString(36)}`;
}

function parseRaw(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false };
  try { return { ok: true, value: JSON.parse(raw) }; } catch { return { ok: false }; }
}

/**
 * Read the committed recovery backup and classify its format without
 * destroying invalid/legacy bytes.
 */
export function readCommittedRecoveryBackup(storage = undefined) {
  const store = resolveStorage(storage);
  const read = safeGet(store, VOLUME_RECOVERY_BACKUP_KEY);
  if (!read.ok) return { ok: false, reason: 'storage-read-failed', error: read.error };
  const raw = read.value;
  if (raw == null || raw === '') return { ok: true, raw: null, backup: null, status: 'none' };
  const parsed = parseRaw(raw);
  if (!parsed.ok) return { ok: true, raw, backup: null, status: 'invalid', detail: 'invalid-json' };
  const validation = validateVolumeRecoveryBackup(parsed.value);
  if (validation.ok) return { ok: true, raw, backup: parsed.value, status: 'valid' };
  const legacyVersion = isRecord(parsed.value) ? parsed.value.version : null;
  const legacy = validation.detail === 'unsupported-backup-version';
  return {
    ok: true, raw, backup: null,
    status: legacy ? 'legacy' : 'invalid',
    detail: validation.detail || null,
    version: legacyVersion,
  };
}

// --- Authoritative persisted state -------------------------------------------------

function recoveryStateContent(state) {
  return {
    schemaVersion: state?.schemaVersion ?? null,
    activeActivationId: state?.activeActivationId ?? null,
    activeProgramId: state?.activeProgramId ?? null,
    weeks: isRecord(state?.weeks) ? state.weeks : {},
  };
}

/** Deterministic content generation for persisted/in-memory state comparisons. */
export function volumeRecoveryStateContentGeneration(state) {
  return volumeRecoveryDigest(recoveryStateContent(state));
}

/**
 * Read the authoritative persisted workout state from storage, materializing
 * split-storage archived slices when present. Never falls back to an in-memory
 * snapshot. Returns ok:false when storage/state/slices cannot be established.
 */
export async function readAuthoritativeVolumeRecoveryState(options = {}) {
  const store = resolveStorage(options.storage);
  if (!store) return { ok: false, reason: 'authoritative-state-unavailable', detail: 'storage-unavailable' };
  const stateKey = options.stateKey || VOLUME_RECOVERY_STATE_KEY;
  const read = safeGet(store, stateKey);
  if (!read.ok) return { ok: false, reason: 'authoritative-state-unavailable', detail: 'storage-read-failed', error: read.error };
  if (read.value == null || read.value === '') {
    return { ok: false, reason: 'authoritative-state-unavailable', detail: 'state-missing' };
  }
  const parsed = parseRaw(read.value);
  if (!parsed.ok || !isRecord(parsed.value)) {
    return { ok: false, reason: 'authoritative-state-unavailable', detail: 'state-invalid' };
  }
  let state = parsed.value;
  let source = 'full';
  let token = null;
  const hasSplitMarkers = Object.prototype.hasOwnProperty.call(parsed.value, 'storageSplitVersion')
    || Object.prototype.hasOwnProperty.call(parsed.value, 'storageSliceToken');
  if (hasSplitMarkers) {
    try {
      const split = options.splitStorage || await import('../state/split-storage.js');
      const loaded = await split.readSplitSnapshotState(parsed.value);
      if (!loaded || loaded.ok !== true || !isRecord(loaded.state)) {
        return {
          ok: false, reason: 'authoritative-state-unavailable',
          detail: loaded?.reason || 'split-state-unavailable',
        };
      }
      state = loaded.state;
      source = 'split';
      token = loaded.token || null;
    } catch {
      return { ok: false, reason: 'authoritative-state-unavailable', detail: 'split-state-unavailable' };
    }
  }
  if (!isRecord(state) || !isRecord(state.weeks)) {
    return { ok: false, reason: 'authoritative-state-unavailable', detail: 'state-invalid' };
  }
  const contentGeneration = volumeRecoveryStateContentGeneration(state);
  const generation = volumeRecoveryDigest({ source, token, contentGeneration });
  return { ok: true, state, source, token, contentGeneration, generation };
}

// --- Journal -----------------------------------------------------------------------

function journalPayload(journal) {
  return {
    version: journal.version,
    kind: journal.kind,
    txId: journal.txId,
    operation: journal.operation,
    createdAt: journal.createdAt,
    ownerTabId: journal.ownerTabId,
    leaseExpiresAt: journal.leaseExpiresAt,
    baseCommittedRaw: journal.baseCommittedRaw,
    stagedBackupRaw: journal.stagedBackupRaw,
    startLayout: journal.startLayout,
  };
}

export function computeVolumeRecoveryJournalIntegrity(journal) {
  return volumeRecoveryDigest(journalPayload(journal));
}

function backupForJournal(journal) {
  const raw = journal.operation === 'apply' ? journal.stagedBackupRaw : journal.baseCommittedRaw;
  const parsed = parseRaw(raw);
  if (!parsed.ok || !validateVolumeRecoveryBackup(parsed.value).ok) return null;
  return parsed.value;
}

function normalizeLayout(input, backup) {
  if (!isRecord(input)) return null;
  const keys = backup.entries.map((entry) => entry.key);
  if (Object.keys(input).length !== keys.length) return null;
  const layout = {};
  for (const key of keys) {
    const phase = input[key];
    if (phase !== 'before' && phase !== 'after') return null;
    layout[key] = phase;
  }
  return layout;
}

export function validateVolumeRecoveryJournal(value) {
  let journal = value;
  if (typeof value === 'string') {
    const parsed = parseRaw(value);
    if (!parsed.ok) return { ok: false, reason: 'invalid-journal', detail: 'invalid-json' };
    journal = parsed.value;
  }
  if (!isRecord(journal) || journal.version !== VOLUME_RECOVERY_TX_VERSION
    || journal.kind !== VOLUME_RECOVERY_TX_KIND) {
    return { ok: false, reason: 'invalid-journal', detail: 'invalid-shape' };
  }
  if (typeof journal.txId !== 'string' || !journal.txId.trim()) return { ok: false, reason: 'invalid-journal', detail: 'missing-tx-id' };
  if (journal.operation !== 'apply' && journal.operation !== 'rollback') return { ok: false, reason: 'invalid-journal', detail: 'invalid-operation' };
  if (typeof journal.createdAt !== 'string' || !Number.isFinite(Date.parse(journal.createdAt))) {
    return { ok: false, reason: 'invalid-journal', detail: 'invalid-created-at' };
  }
  if (typeof journal.ownerTabId !== 'string' || !journal.ownerTabId.trim()) return { ok: false, reason: 'invalid-journal', detail: 'missing-owner' };
  if (!Number.isFinite(journal.leaseExpiresAt)) return { ok: false, reason: 'invalid-journal', detail: 'invalid-lease' };
  if (journal.baseCommittedRaw !== null && typeof journal.baseCommittedRaw !== 'string') {
    return { ok: false, reason: 'invalid-journal', detail: 'invalid-base-backup' };
  }
  if (journal.operation === 'apply') {
    if (typeof journal.stagedBackupRaw !== 'string') return { ok: false, reason: 'invalid-journal', detail: 'missing-staged-backup' };
  } else if (journal.stagedBackupRaw !== null) {
    return { ok: false, reason: 'invalid-journal', detail: 'unexpected-staged-backup' };
  }
  if (typeof journal.integrity !== 'string' || journal.integrity !== computeVolumeRecoveryJournalIntegrity(journal)) {
    return { ok: false, reason: 'invalid-journal', detail: 'integrity-mismatch' };
  }
  const backup = backupForJournal(journal);
  if (!backup) return { ok: false, reason: 'invalid-journal', detail: 'invalid-backup-reference' };
  const layout = normalizeLayout(journal.startLayout, backup);
  if (!layout) return { ok: false, reason: 'invalid-journal', detail: 'invalid-start-layout' };
  if (journal.operation === 'apply' && backup.entries.some((entry) => layout[entry.key] !== 'before')) {
    return { ok: false, reason: 'invalid-journal', detail: 'invalid-apply-layout' };
  }
  return { ok: true, journal: { ...journal, startLayout: layout }, backup };
}

function buildJournal({
  operation, baseCommittedRaw, stagedBackupRaw, startLayout, backup,
  txId, ownerTabId, now, leaseMs,
}) {
  const at = now != null ? Number(now) : Date.now();
  const journal = {
    version: VOLUME_RECOVERY_TX_VERSION,
    kind: VOLUME_RECOVERY_TX_KIND,
    txId: txId || makeId('vrtx'),
    operation,
    createdAt: new Date(at).toISOString(),
    ownerTabId: ownerTabId || currentRecoveryTabId(),
    leaseExpiresAt: at + (Number.isFinite(leaseMs) ? leaseMs : VOLUME_RECOVERY_TX_LEASE_MS),
    baseCommittedRaw: baseCommittedRaw == null ? null : String(baseCommittedRaw),
    stagedBackupRaw: operation === 'apply' ? JSON.stringify(stagedBackupRaw) : null,
    startLayout: normalizeLayout(startLayout, backup),
  };
  if (!journal.startLayout) return { ok: false, reason: 'invalid-layout' };
  journal.integrity = computeVolumeRecoveryJournalIntegrity(journal);
  const validation = validateVolumeRecoveryJournal(journal);
  if (!validation.ok) return { ok: false, reason: validation.reason, detail: validation.detail };
  return { ok: true, journal, raw: JSON.stringify(journal) };
}

export function createVolumeRecoveryApplyJournal({ backup, baseCommittedRaw = null, txId, ownerTabId, now, leaseMs } = /** @type {any} */ ({})) {
  if (!validateVolumeRecoveryBackup(backup).ok) return { ok: false, reason: 'invalid-backup' };
  const startLayout = Object.fromEntries(backup.entries.map((entry) => [entry.key, 'before']));
  return buildJournal({
    operation: 'apply', baseCommittedRaw, stagedBackupRaw: backup, startLayout, backup,
    txId, ownerTabId, now, leaseMs,
  });
}

export function createVolumeRecoveryRollbackJournal({ backup, baseCommittedRaw, startLayout, txId, ownerTabId, now, leaseMs } = /** @type {any} */ ({})) {
  if (!validateVolumeRecoveryBackup(backup).ok) return { ok: false, reason: 'invalid-backup' };
  if (typeof baseCommittedRaw !== 'string') return { ok: false, reason: 'missing-base-backup' };
  return buildJournal({
    operation: 'rollback', baseCommittedRaw, stagedBackupRaw: null, startLayout,
    backup, txId, ownerTabId, now, leaseMs,
  });
}

export function readVolumeRecoveryJournal(storage = undefined) {
  const store = resolveStorage(storage);
  const read = safeGet(store, VOLUME_RECOVERY_TX_KEY);
  if (!read.ok) return { ok: false, reason: 'storage-read-failed', error: read.error };
  if (read.value == null || read.value === '') return { ok: true, raw: null, journal: null };
  const validation = validateVolumeRecoveryJournal(read.value);
  if (!validation.ok) {
    return { ok: false, reason: validation.reason, detail: validation.detail, raw: read.value };
  }
  return { ok: true, raw: read.value, journal: validation.journal, backup: validation.backup };
}

/** Write and verify the journal if no other journal owns the slot. */
export function writeVolumeRecoveryJournal(journal, storage = undefined) {
  const store = resolveStorage(storage);
  const validation = validateVolumeRecoveryJournal(journal);
  if (!validation.ok) return { ok: false, reason: validation.reason, detail: validation.detail };
  const raw = typeof journal === 'string' ? journal : JSON.stringify(journal);
  const existing = safeGet(store, VOLUME_RECOVERY_TX_KEY);
  if (!existing.ok) return { ok: false, reason: 'storage-read-failed', error: existing.error };
  if (existing.value != null && existing.value !== '') return { ok: false, reason: 'transaction-in-progress' };
  const write = safeSet(store, VOLUME_RECOVERY_TX_KEY, raw);
  if (!write.ok) return { ok: false, reason: 'journal-write-failed', error: write.error };
  const readBack = safeGet(store, VOLUME_RECOVERY_TX_KEY);
  if (!readBack.ok) return { ok: false, reason: 'storage-read-failed', error: readBack.error };
  if (readBack.value !== raw) return { ok: false, reason: 'transaction-conflict' };
  return { ok: true, raw, journal: validation.journal };
}

// --- Layout/classification ---------------------------------------------------------

export function classifyVolumeRecoveryBackupLayout(state, backup) {
  const layout = {};
  const conflicts = [];
  for (const entry of backup.entries) {
    const status = classifyVolumeRecoveryEntryRow(state, entry);
    if (status.phase === 'before' || status.phase === 'after') layout[entry.key] = status.phase;
    else conflicts.push({ key: entry.key, reason: status.reason || 'changed-after-recovery' });
  }
  return { ok: conflicts.length === 0, layout, conflicts };
}

function layoutMatches(layout, expected) {
  const keys = Object.keys(expected);
  if (Object.keys(layout).length !== keys.length) return false;
  return keys.every((key) => layout[key] === expected[key]);
}

function targetLayoutFor(journal, backup) {
  return Object.fromEntries(backup.entries.map((entry) => [
    entry.key, journal.operation === 'apply' ? 'after' : 'before',
  ]));
}

// --- Verified commit/abort ---------------------------------------------------------

function verifyJournalCurrent(store, journalRaw, txId) {
  const read = safeGet(store, VOLUME_RECOVERY_TX_KEY);
  if (!read.ok) return { ok: false, reason: 'storage-read-failed', error: read.error };
  if (read.value !== journalRaw) return { ok: false, reason: 'transaction-conflict' };
  const validation = validateVolumeRecoveryJournal(read.value);
  if (!validation.ok || validation.journal.txId !== txId) {
    return { ok: false, reason: 'transaction-conflict' };
  }
  return { ok: true, journal: validation.journal };
}

function removeJournalVerified(store, journalRaw) {
  const current = safeGet(store, VOLUME_RECOVERY_TX_KEY);
  if (!current.ok) return { ok: false, reason: 'storage-read-failed', error: current.error };
  if (current.value !== journalRaw) return { ok: false, reason: 'transaction-conflict' };
  const removed = safeRemove(store, VOLUME_RECOVERY_TX_KEY);
  if (!removed.ok) return { ok: false, reason: 'journal-remove-failed', error: removed.error };
  const readBack = safeGet(store, VOLUME_RECOVERY_TX_KEY);
  if (!readBack.ok) return { ok: false, reason: 'storage-read-failed', error: readBack.error };
  if (readBack.value != null && readBack.value !== '') return { ok: false, reason: 'journal-remove-failed' };
  return { ok: true };
}

export function abortVolumeRecoveryTransaction(journalRaw, options = {}) {
  const store = resolveStorage(options.storage);
  const validation = validateVolumeRecoveryJournal(journalRaw);
  if (!validation.ok) return { ok: false, reason: validation.reason, detail: validation.detail };
  const current = verifyJournalCurrent(store, journalRaw, validation.journal.txId);
  if (!current.ok) return current;
  const committed = safeGet(store, VOLUME_RECOVERY_BACKUP_KEY);
  if (!committed.ok) return { ok: false, reason: 'storage-read-failed', error: committed.error };
  const expected = validation.journal.baseCommittedRaw;
  if ((committed.value ?? null) !== (expected ?? null)) {
    return { ok: false, reason: 'transaction-conflict' };
  }
  const cleanup = removeJournalVerified(store, journalRaw);
  if (!cleanup.ok) return cleanup;
  return { ok: true, action: 'aborted', operation: validation.journal.operation };
}

export function commitVolumeRecoveryApplyTransaction(journalRaw, state, options = {}) {
  const store = resolveStorage(options.storage);
  const validation = validateVolumeRecoveryJournal(journalRaw);
  if (!validation.ok) return { ok: false, reason: validation.reason, detail: validation.detail };
  const journal = validation.journal;
  if (journal.operation !== 'apply') return { ok: false, reason: 'invalid-operation' };
  const current = verifyJournalCurrent(store, journalRaw, journal.txId);
  if (!current.ok) return current;
  const layout = classifyVolumeRecoveryBackupLayout(state, validation.backup);
  const target = targetLayoutFor(journal, validation.backup);
  if (!layout.ok || !layoutMatches(layout.layout, target)) {
    return { ok: false, reason: 'state-not-committed', conflicts: layout.conflicts };
  }
  const committed = safeGet(store, VOLUME_RECOVERY_BACKUP_KEY);
  if (!committed.ok) return { ok: false, reason: 'storage-read-failed', error: committed.error };
  const currentRaw = committed.value ?? null;
  const previousRaw = journal.baseCommittedRaw;
  if (currentRaw !== previousRaw && currentRaw !== journal.stagedBackupRaw) {
    return { ok: false, reason: 'transaction-conflict' };
  }
  if (currentRaw !== journal.stagedBackupRaw) {
    const write = safeSet(store, VOLUME_RECOVERY_BACKUP_KEY, journal.stagedBackupRaw);
    if (!write.ok) return { ok: false, reason: 'backup-write-failed', error: write.error };
    const readBack = safeGet(store, VOLUME_RECOVERY_BACKUP_KEY);
    if (!readBack.ok) return { ok: false, reason: 'storage-read-failed', error: readBack.error };
    if (readBack.value !== journal.stagedBackupRaw) {
      // Attempt to preserve the previous committed backup explicitly.
      const restore = previousRaw == null
        ? safeRemove(store, VOLUME_RECOVERY_BACKUP_KEY)
        : safeSet(store, VOLUME_RECOVERY_BACKUP_KEY, previousRaw);
      const recheck = safeGet(store, VOLUME_RECOVERY_BACKUP_KEY);
      if (!restore.ok || !recheck.ok || (recheck.value ?? null) !== (previousRaw ?? null)) {
        return { ok: false, reason: 'restore-failed' };
      }
      return { ok: false, reason: 'backup-write-failed' };
    }
  }
  const cleanup = removeJournalVerified(store, journalRaw);
  if (!cleanup.ok) return { ok: false, reason: cleanup.reason, detail: 'journal-cleanup-failed', committed: true };
  return { ok: true, action: 'committed-apply', committedRaw: journal.stagedBackupRaw };
}

export function commitVolumeRecoveryRollbackTransaction(journalRaw, state, options = {}) {
  const store = resolveStorage(options.storage);
  const validation = validateVolumeRecoveryJournal(journalRaw);
  if (!validation.ok) return { ok: false, reason: validation.reason, detail: validation.detail };
  const journal = validation.journal;
  if (journal.operation !== 'rollback') return { ok: false, reason: 'invalid-operation' };
  const current = verifyJournalCurrent(store, journalRaw, journal.txId);
  if (!current.ok) return current;
  const layout = classifyVolumeRecoveryBackupLayout(state, validation.backup);
  const target = targetLayoutFor(journal, validation.backup);
  if (!layout.ok || !layoutMatches(layout.layout, target)) {
    return { ok: false, reason: 'state-not-committed', conflicts: layout.conflicts };
  }
  const committed = safeGet(store, VOLUME_RECOVERY_BACKUP_KEY);
  if (!committed.ok) return { ok: false, reason: 'storage-read-failed', error: committed.error };
  const currentRaw = committed.value ?? null;
  if (currentRaw != null && currentRaw !== journal.baseCommittedRaw) {
    return { ok: false, reason: 'transaction-conflict' };
  }
  if (currentRaw != null) {
    const removed = safeRemove(store, VOLUME_RECOVERY_BACKUP_KEY);
    if (!removed.ok) return { ok: false, reason: 'backup-remove-failed', error: removed.error };
    const readBack = safeGet(store, VOLUME_RECOVERY_BACKUP_KEY);
    if (!readBack.ok) return { ok: false, reason: 'storage-read-failed', error: readBack.error };
    if (readBack.value != null && readBack.value !== '') return { ok: false, reason: 'backup-remove-failed' };
  }
  const cleanup = removeJournalVerified(store, journalRaw);
  if (!cleanup.ok) return { ok: false, reason: cleanup.reason, detail: 'journal-cleanup-failed', cleared: true };
  return { ok: true, action: 'committed-rollback' };
}

// --- Reconciliation ----------------------------------------------------------------

async function persistState(saveState, state) {
  if (typeof saveState !== 'function') return false;
  try { return (await saveState(true, { requireLocal: true, notifyFailure: false })) !== false; } catch { return false; }
}

function locateRow(state, locator) {
  return state?.weeks?.[locator.weekKey]?.lifts?.[locator.day]?.[locator.lift]?.[locator.setIndex];
}

async function repairToStartLayout(state, journal, backup, journalRaw, store, options, authoritative) {
  // Repair mutates the live state and persists it, so require the in-memory
  // snapshot to still match the authoritative persisted state exactly.
  if (volumeRecoveryStateContentGeneration(state) !== authoritative.contentGeneration) {
    return { ok: false, reason: 'stale-in-memory-state', journalPreserved: true };
  }
  const layout = classifyVolumeRecoveryBackupLayout(authoritative.state, backup);
  if (!layout.ok) {
    return { ok: false, reason: 'reconcile-conflict', conflicts: layout.conflicts, journalPreserved: true };
  }
  const replacements = [];
  for (const entry of backup.entries) {
    const startPhase = journal.startLayout[entry.key];
    const currentPhase = layout.layout[entry.key] || null;
    if (currentPhase === startPhase) continue;
    if (currentPhase !== 'before' && currentPhase !== 'after') {
      return { ok: false, reason: 'reconcile-conflict', conflicts: [{ key: entry.key, reason: layout.conflicts.find((c) => c.key === entry.key)?.reason || 'changed-after-recovery' }] };
    }
    const set = locateRow(authoritative.state, entry.locator);
    const row = reconstructVolumeRecoveryRow(set, entry, startPhase);
    if (!row) {
      return { ok: false, reason: 'reconcile-conflict', conflicts: [{ key: entry.key, reason: 'snapshot-reconstruction-failed' }] };
    }
    replacements.push({ locator: entry.locator, row });
  }
  const beforeWeeks = clone(state.weeks);
  replaceVolumeRecoveryRows(state, replacements);
  // The live state must now reflect the authoritative rows; saveState writes it
  // through compact-root/split-storage behavior.
  const saved = await persistState(options.saveState, state);
  if (!saved) {
    state.weeks = beforeWeeks;
    return { ok: false, reason: 'repair-persist-failed', journalPreserved: true };
  }
  const afterAuth = await readAuthoritativeVolumeRecoveryState(options);
  if (!afterAuth.ok) {
    state.weeks = beforeWeeks;
    return { ok: false, reason: 'authoritative-state-unavailable', detail: afterAuth.detail || null, journalPreserved: true };
  }
  const verified = classifyVolumeRecoveryBackupLayout(afterAuth.state, backup);
  if (!verified.ok || !layoutMatches(verified.layout, journal.startLayout)) {
    state.weeks = beforeWeeks;
    return { ok: false, reason: 'reconcile-conflict', journalPreserved: true };
  }
  const abort = abortVolumeRecoveryTransaction(journalRaw, { storage: store });
  if (!abort.ok) return { ok: false, reason: abort.reason, journalPreserved: true };
  return {
    ok: true, action: 'repaired-aborted', operation: journal.operation,
    repairedSetCount: replacements.length, authoritativeSource: afterAuth.source,
  };
}

export async function reconcileVolumeRecoveryTransaction(state, options = /** @type {any} */ ({})) {
  const store = resolveStorage(options.storage);
  const read = readVolumeRecoveryJournal(store);
  if (!read.ok) {
    return {
      ok: false, reason: read.reason || 'invalid-journal', detail: read.detail || null,
      preservedRaw: read.raw ?? null,
    };
  }
  if (!read.journal) return { ok: true, action: 'none' };
  const journal = read.journal;
  const raw = read.raw;
  const owner = options.tabId || currentRecoveryTabId();
  const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now();
  if (options.force !== true && journal.ownerTabId !== owner && now <= journal.leaseExpiresAt) {
    return { ok: false, reason: 'transaction-active-in-other-tab', retryable: true, ownerTabId: journal.ownerTabId };
  }
  const backup = read.backup;
  // Destructive reconciliation decisions MUST use the authoritative persisted
  // workout state (including split-storage archived slices), never a possibly
  // stale in-memory state from another tab.
  const authoritative = await readAuthoritativeVolumeRecoveryState({
    storage: store, stateKey: options.stateKey, splitStorage: options.splitStorage,
  });
  if (!authoritative.ok) {
    return {
      ok: false, reason: authoritative.reason, detail: authoritative.detail || null,
      journalPreserved: true,
    };
  }
  const authState = authoritative.state;
  const authLayout = classifyVolumeRecoveryBackupLayout(authState, backup);
  const memoryLayout = classifyVolumeRecoveryBackupLayout(state, backup);
  const inMemoryStale = !(memoryLayout.ok && authLayout.ok && layoutMatches(memoryLayout.layout, authLayout.layout))
    || volumeRecoveryStateContentGeneration(state) !== authoritative.contentGeneration;
  const target = targetLayoutFor(journal, backup);
  const meta = {
    authoritativeSource: authoritative.source,
    authoritativeGeneration: authoritative.generation,
    inMemoryStale,
  };
  if (authLayout.ok && layoutMatches(authLayout.layout, target)) {
    if (journal.operation === 'apply') {
      return { ...commitVolumeRecoveryApplyTransaction(raw, authState, { storage: store }), ...meta };
    }
    return { ...commitVolumeRecoveryRollbackTransaction(raw, authState, { storage: store }), ...meta };
  }
  if (authLayout.ok && layoutMatches(authLayout.layout, journal.startLayout)) {
    return { ...abortVolumeRecoveryTransaction(raw, { storage: store }), ...meta };
  }
  if (!authLayout.ok) {
    // Any authoritative row that matches neither its before nor after snapshot
    // fails closed; the journal and committed backup remain untouched.
    return {
      ok: false, reason: 'reconcile-conflict', conflicts: authLayout.conflicts,
      journalPreserved: true, ...meta,
    };
  }
  return repairToStartLayout(state, journal, backup, raw, store, options, authoritative);
}
