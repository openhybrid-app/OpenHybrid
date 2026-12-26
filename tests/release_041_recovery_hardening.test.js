// @ts-check
// 0.41.0 review corrections R1/R2/R3/R5 — complete backup integrity,
// reconstructed original-snapshot verification and crash-consistent recovery
// transactions. Synthetic fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVolumeRecovery, rollbackVolumeRecovery, validateVolumeRecoveryBackup,
  computeVolumeRecoveryBackupIntegrity,
  reconstructVolumeRecoveryRow, replaceVolumeRecoveryRows,
  VOLUME_RECOVERY_BACKUP_VERSION,
} from '../js/workout/volume-recovery.js';
import {
  VOLUME_RECOVERY_BACKUP_KEY, VOLUME_RECOVERY_TX_KEY, VOLUME_RECOVERY_TX_LEASE_MS,
  readCommittedRecoveryBackup, classifyVolumeRecoveryBackupLayout, createVolumeRecoveryApplyJournal,
  createVolumeRecoveryRollbackJournal, writeVolumeRecoveryJournal,
  VOLUME_RECOVERY_STATE_KEY, readAuthoritativeVolumeRecoveryState,
  volumeRecoveryStateContentGeneration, readVolumeRecoveryJournal, commitVolumeRecoveryApplyTransaction,
  commitVolumeRecoveryRollbackTransaction, abortVolumeRecoveryTransaction,
  reconcileVolumeRecoveryTransaction, validateVolumeRecoveryJournal,
} from '../js/workout/volume-recovery-transaction.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const BAD_SNAPSHOT = Object.freeze({
  version: 2, loadClass: 'external-load', loadMode: 'weighted',
  laterality: 'bilateral', sideStructure: 'paired', implementsMovedPerRep: 0,
  weightEntry: 'combined', repEntry: 'standard', sideUnit: null,
  defaultShape: 'reps', optionalAddedResistance: false, supportsAssistance: false,
  bodyMassAssistance: false, e1rmPolicy: 'suppress', sideLogging: 'paired',
});
const goodSnapshot = () => ({ ...BAD_SNAPSHOT, implementsMovedPerRep: 1, e1rmPolicy: 'external' });
const badSet = (w, r, extra = {}) => ({
  w: String(w), r: String(r), c: true, calcVersion: 2, calc: { ...BAD_SNAPSHOT }, ...extra,
});
const goodSet = (w, r, extra = {}) => ({
  w: String(w), r: String(r), c: true, calcVersion: 2, calc: goodSnapshot(), ...extra,
});

function fixture() {
  return {
    schemaVersion: 23,
    currentWeek: '2',
    activeActivationId: 'activation-test',
    activeProgramId: 'program-test',
    settings: {
      sex: 'male', name: 'Synthetic Athlete', weightUnit: 'kg', distanceUnit: 'km',
      exercisePrefs: {}, equipmentProfiles: [], activeEquipmentProfileId: null,
    },
    weeks: {
      '1': {
        activationId: 'activation-test',
        dates: { mon: '2026-12-14', tue: '2026-12-15' },
        sessionStatus: { mon: 'finished', tue: 'finished' },
        liftOrder: {
          mon: ['Dumbbell Lateral Raise', 'Dumbbell Incline Rear Fly', 'EZ Barbell Curl', 'Dumbbell Lying Triceps Extension', 'Bench Press'],
        },
        lifts: {
          mon: {
            'Dumbbell Lateral Raise': [goodSet(8, 15), goodSet(8, 15)],
            'Dumbbell Incline Rear Fly': [
              badSet(5, 15, { isPR: true, prKind: 'e1rm', note: 'keep note' }),
              badSet(5, 15),
            ],
            'EZ Barbell Curl': [badSet(40, 10), badSet(40, 8)],
            'Dumbbell Lying Triceps Extension': [badSet(15, 10), badSet(15, 10)],
            'Bench Press': [goodSet(100, 5)],
          },
          tue: { 'Bench Press': [goodSet(100, 5)] },
        },
      },
      '2': {
        activationId: 'activation-test',
        dates: { mon: '2026-12-21' },
        sessionStatus: { mon: 'in_progress' },
        lifts: { mon: { 'Dumbbell Incline Rear Fly': [badSet(5, 15)] } },
      },
    },
  };
}

function applied(now = '2026-12-26T00:00:00.000Z') {
  const state = fixture();
  const original = clone(state);
  const result = applyVolumeRecovery(state, { activeSessionKeys: [], now });
  assert.equal(result.ok, true);
  return { state, original, backup: clone(result.backup) };
}

function recomputeIntegrity(backup) {
  const copy = clone(backup);
  delete copy.integrity;
  copy.integrity = computeVolumeRecoveryBackupIntegrity(copy);
  return copy;
}

function renumber(backup) {
  backup.entries.forEach((entry, index) => { entry.order = index; });
  return backup;
}

class MemoryStorage {
  constructor(entries = {}) {
    this.map = new Map(Object.entries(entries));
    this.readFail = null;
    this.writeFail = null;
    this.removeFail = null;
    this.afterWrite = null;
    this.afterRead = null;
  }
  getItem(key) {
    if (this.readFail?.(key)) throw new Error('read-failed');
    const value = this.map.has(key) ? this.map.get(key) : null;
    if (this.afterRead) return this.afterRead(key, value);
    return value;
  }
  setItem(key, value) {
    if (this.writeFail?.(key, String(value))) throw new Error('quota-or-write-failed');
    this.map.set(key, String(value));
    if (this.afterWrite) this.afterWrite(key, String(value));
  }
  removeItem(key) {
    if (this.removeFail?.(key)) throw new Error('remove-failed');
    this.map.delete(key);
  }
  raw(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  snapshot() {
    return Object.fromEntries(this.map);
  }
}

function persistAuthoritative(storage, state) {
  storage.map.set(VOLUME_RECOVERY_STATE_KEY, JSON.stringify(state));
}

function previousBackupRaw() {
  const { backup } = applied('2026-12-25T00:00:00.000Z');
  return JSON.stringify(backup);
}

function prepareApply({ txId = 'vrtx_apply', ownerTabId = 'tab_a', baseRaw = null, now = 1000 } = {}) {
  const state = fixture();
  const original = clone(state);
  const appliedResult = applyVolumeRecovery(state, { activeSessionKeys: [], now: '2026-12-26T00:00:00.000Z' });
  assert.equal(appliedResult.ok, true);
  const storage = new MemoryStorage({
    ...(baseRaw ? { [VOLUME_RECOVERY_BACKUP_KEY]: baseRaw } : {}),
    [VOLUME_RECOVERY_STATE_KEY]: JSON.stringify(original),
  });
  const journal = createVolumeRecoveryApplyJournal({
    backup: appliedResult.backup, baseCommittedRaw: baseRaw,
    txId, ownerTabId, now, leaseMs: VOLUME_RECOVERY_TX_LEASE_MS,
  });
  assert.equal(journal.ok, true, JSON.stringify(journal));
  const prepared = writeVolumeRecoveryJournal(journal.journal, storage);
  assert.equal(prepared.ok, true, JSON.stringify(prepared));
  return { original, after: state, backup: appliedResult.backup, storage, journalRaw: prepared.raw };
}

function prepareRollback({ txId = 'vrtx_rollback', ownerTabId = 'tab_a', now = 1000 } = {}) {
  const { state, original, backup } = applied();
  const backupRaw = JSON.stringify(backup);
  const storage = new MemoryStorage({
    [VOLUME_RECOVERY_BACKUP_KEY]: backupRaw,
    [VOLUME_RECOVERY_STATE_KEY]: JSON.stringify(state),
  });
  const start = classifyVolumeRecoveryBackupLayout(state, backup);
  assert.equal(start.ok, true);
  const journal = createVolumeRecoveryRollbackJournal({
    backup, baseCommittedRaw: backupRaw, startLayout: start.layout,
    txId, ownerTabId, now, leaseMs: VOLUME_RECOVERY_TX_LEASE_MS,
  });
  assert.equal(journal.ok, true, JSON.stringify(journal));
  const prepared = writeVolumeRecoveryJournal(journal.journal, storage);
  assert.equal(prepared.ok, true, JSON.stringify(prepared));
  return { original, after: state, backup, backupRaw, storage, startLayout: start.layout, journalRaw: prepared.raw };
}

// =============================================================================
// R1 — COMPLETE BACKUP INTEGRITY
// =============================================================================

test('R1 backup v3 records explicit entry count and complete ordered integrity metadata', () => {
  const { state, backup } = applied();
  assert.equal(backup.version, VOLUME_RECOVERY_BACKUP_VERSION);
  assert.equal(backup.version, 3);
  assert.equal(backup.entryCount, backup.entries.length);
  assert.match(backup.integrity, /^[0-9a-f]{16}$/);
  assert.deepEqual(backup.entries.map((entry) => entry.order), backup.entries.map((_, index) => index));
  assert.equal(validateVolumeRecoveryBackup(backup).ok, true);
  assert.equal(backup.integrity, computeVolumeRecoveryBackupIntegrity(backup));
  const before = clone(state);
  const rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, true);
  assert.equal(rollback.restoredSetCount, 6);
  assert.notDeepEqual(state, before);
});

test('R1 rejects removed, inserted, duplicated, reordered and modified backup entries without mutating state', () => {
  const variants = [];
  const base = applied().backup;

  const removed = clone(base);
  removed.entries.splice(2, 1);
  variants.push(['removed entry stale count', removed]);

  const removedStaleIntegrity = clone(removed);
  removedStaleIntegrity.entryCount = removedStaleIntegrity.entries.length;
  variants.push(['removed entry stale integrity', removedStaleIntegrity]);

  const removedWithGap = renumber(clone(removed));
  variants.push(['removed entry renumbered integrity stale', removedWithGap]);

  const inserted = clone(base);
  inserted.entries.push(clone(inserted.entries[1]));
  inserted.entryCount = inserted.entries.length;
  variants.push(['inserted duplicate entry', inserted]);

  const duplicateKey = clone(base);
  duplicateKey.entries[1] = clone(duplicateKey.entries[0]);
  variants.push(['duplicate entry replacing another', duplicateKey]);

  const reordered = clone(base);
  [reordered.entries[1], reordered.entries[2]] = [reordered.entries[2], reordered.entries[1]];
  variants.push(['reordered entries', reordered]);

  const reorderedRecomputed = clone(reordered);
  variants.push(['reordered entries recomputed integrity', recomputeIntegrity(reorderedRecomputed)]);

  const modifiedAfter = clone(base);
  modifiedAfter.entries[0].afterFingerprint = '0000000000000000';
  variants.push(['modified fingerprint', modifiedAfter]);

  const modifiedAfterRecomputed = recomputeIntegrity(modifiedAfter);
  variants.push(['modified fingerprint recomputed integrity', modifiedAfterRecomputed, false]);

  const modifiedMetadata = clone(base);
  modifiedMetadata.entries[0].occurrence.date = '2026-12-15';
  variants.push(['modified metadata', modifiedMetadata]);
  variants.push(['modified metadata recomputed integrity', recomputeIntegrity(modifiedMetadata), false]);

  const missingIntegrity = clone(base);
  delete missingIntegrity.integrity;
  variants.push(['missing integrity', missingIntegrity]);

  const wrongCount = clone(base);
  wrongCount.entryCount += 1;
  variants.push(['wrong explicit count', wrongCount]);

  for (const [label, badBackup, expectValidationFailure = true] of variants) {
    const state = applied().state;
    const before = clone(state);
    if (expectValidationFailure) {
      const validation = validateVolumeRecoveryBackup(badBackup);
      assert.equal(validation.ok, false, `${label}: validation must fail`);
    }
    const rollback = rollbackVolumeRecovery(state, badBackup);
    assert.equal(rollback.ok, false, `${label}: rollback must fail`);
    if (expectValidationFailure) assert.equal(rollback.reason, 'invalid-backup', label);
    else assert.equal(rollback.reason, 'rollback-conflict', label);
    assert.equal(rollback.restoredSetCount, 0, label);
    assert.deepEqual(state, before, `${label}: rejected rollback must not mutate state`);
  }
});

test('R1 legacy v2/v1 backups are rejected with explicit version handling and preserved', () => {
  const { state, backup } = applied();
  const before = clone(state);
  const v2 = {
    version: 2,
    kind: backup.kind,
    createdAt: backup.createdAt,
    dataset: backup.dataset,
    entries: backup.entries.map((entry) => {
      const copy = clone(entry);
      delete copy.order;
      return copy;
    }),
  };
  delete v2.integrity;
  const storage = new MemoryStorage({ [VOLUME_RECOVERY_BACKUP_KEY]: JSON.stringify(v2) });
  const committed = readCommittedRecoveryBackup(storage);
  assert.equal(committed.ok, true);
  assert.equal(committed.status, 'legacy');
  assert.equal(committed.version, 2);
  assert.equal(committed.raw, JSON.stringify(v2), 'legacy raw bytes are preserved');
  const checked = validateVolumeRecoveryBackup(v2);
  assert.equal(checked.ok, false);
  assert.equal(checked.detail, 'unsupported-backup-version');
  const rollback = rollbackVolumeRecovery(state, v2);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.reason, 'invalid-backup');
  assert.equal(rollback.detail, 'unsupported-backup-version');
  assert.deepEqual(state, before);
  assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), JSON.stringify(v2), 'rejected backup was not overwritten');

  const v1 = { ...v2, version: 1 };
  const rollbackV1 = rollbackVolumeRecovery(state, v1);
  assert.equal(rollbackV1.ok, false);
  assert.equal(rollbackV1.detail, 'unsupported-backup-version');
  assert.deepEqual(state, before);

  const damagedStorage = new MemoryStorage({ [VOLUME_RECOVERY_BACKUP_KEY]: '{broken-json' });
  const damaged = readCommittedRecoveryBackup(damagedStorage);
  assert.equal(damaged.ok, true);
  assert.equal(damaged.status, 'invalid');
  assert.equal(damaged.raw, '{broken-json');
  assert.equal(damaged.backup, null);
  const invalidJsonStorage = new MemoryStorage({ [VOLUME_RECOVERY_TX_KEY]: '{broken-journal' });
  const invalidJournal = readVolumeRecoveryJournal(invalidJsonStorage);
  assert.equal(invalidJournal.ok, false);
  assert.equal(invalidJournal.reason, 'invalid-journal');
  assert.equal(invalidJournal.raw, '{broken-journal', 'invalid journal bytes are preserved');
});

// =============================================================================
// R2 — ORIGINAL SNAPSHOT VERIFICATION
// =============================================================================

test('R2 rejects altered before snapshot, presence flags, calculation versions and known-defect signature', () => {
  const cases = [
    ['altered before calc implementsMovedPerRep', (backup) => {
      backup.entries[0].before.calc.implementsMovedPerRep = 2;
    }],
    ['altered before calc weightEntry', (backup) => {
      backup.entries[0].before.calc.weightEntry = 'per-implement';
    }],
    ['altered before calcVersion', (backup) => {
      backup.entries[0].before.calcVersion = 3;
    }],
    ['altered before content fingerprint', (backup) => {
      backup.entries[0].beforeContentFingerprint = 'eeeeeeeeeeeeeeee';
    }],
    ['altered before fingerprint shape', (backup) => {
      backup.entries[0].beforeFingerprint = 'not-a-hash';
    }],
    ['altered hasCalc flag', (backup) => {
      backup.entries[0].before.hasCalc = false;
    }],
    ['altered hasCalcVersion flag', (backup) => {
      backup.entries[0].before.hasCalcVersion = false;
    }],
    ['altered after recovery signature', (backup) => {
      backup.entries[0].after.calc.implementsMovedPerRep = 0;
    }],
  ];
  for (const [label, mutate] of cases) {
    const { state } = applied();
    const beforeState = clone(state);
    const backup = clone(applied().backup);
    mutate(backup);
    const tampered = recomputeIntegrity(backup);
    const rollback = rollbackVolumeRecovery(state, tampered);
    assert.equal(rollback.ok, false, label);
    assert.equal(rollback.reason, 'invalid-backup', label);
    assert.equal(rollback.restoredSetCount, 0, label);
    assert.deepEqual(state, beforeState, label);
  }
});

test('R2 reconstructs and verifies original fingerprints/content/identity before committing rollback', () => {
  const { state, backup } = applied();
  const mutateAndCheck = (mutate, expectedReason) => {
    const target = clone(state);
    const before = clone(target);
    const tampered = clone(backup);
    mutate(tampered);
    const recomputed = recomputeIntegrity(tampered);
    assert.equal(validateVolumeRecoveryBackup(recomputed).ok, true, 'shape/integrity remains plausible for this test');
    const rollback = rollbackVolumeRecovery(target, recomputed);
    assert.equal(rollback.ok, false);
    assert.equal(rollback.restoredSetCount, 0);
    assert.ok(rollback.conflicts.some((item) => item.reason === expectedReason), JSON.stringify(rollback.conflicts));
    assert.deepEqual(target, before, 'no partial restoration on mismatch');
  };

  mutateAndCheck((backup) => { backup.entries[0].beforeFingerprint = 'ffffffffffffffff'; }, 'original-snapshot-mismatch');
  mutateAndCheck((backup) => {
    backup.entries[0].after.calc.implementsMovedPerRep = 4;
    backup.entries[0].after.calc = { ...backup.entries[0].after.calc };
  }, 'changed-after-recovery');
  mutateAndCheck((backup) => { backup.entries[0].occurrence.date = '2026-12-15'; }, 'identity-or-occurrence-changed');
});

test('R2 preserves legitimate historical defective snapshots for exact rollback', () => {
  const { state, original, backup } = applied();
  assert.equal(backup.entries.every((entry) => entry.before.calc.implementsMovedPerRep === 0), true);
  assert.equal(backup.entries.every((entry) => entry.before.calc.loadClass === 'external-load'), true);
  assert.equal(backup.entries.every((entry) => entry.after.calc.implementsMovedPerRep > 0), true);
  const rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, true);
  assert.equal(rollback.restoredSetCount, 6);
  assert.deepEqual(state, original);
  assert.equal(state.weeks['1'].lifts.mon['Dumbbell Incline Rear Fly'][0].calc.implementsMovedPerRep, 0);
  assert.equal(state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].calc.implementsMovedPerRep, 0);
});

// =============================================================================
// R3 — CRASH-SAFE TRANSACTION PERSISTENCE
// =============================================================================

test('R3 apply transaction preserves previous backup across every crash/persistence boundary', async () => {
  const baseRaw = previousBackupRaw();

  // 1. Journal write failure (quota): no backup change.
  {
    const storage = new MemoryStorage({ [VOLUME_RECOVERY_BACKUP_KEY]: baseRaw });
    storage.writeFail = (key) => key === VOLUME_RECOVERY_TX_KEY;
    const { original, after } = prepareApplyStateOnly();
    const journal = createVolumeRecoveryApplyJournal({ backup: after.backup, baseCommittedRaw: baseRaw, txId: 'fail_a', ownerTabId: 'tab_a', now: 1000 });
    const write = writeVolumeRecoveryJournal(journal.journal, storage);
    assert.equal(write.ok, false);
    assert.equal(write.reason, 'journal-write-failed');
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
    assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), null);
    assert.deepEqual(original, fixture());
  }

  // 2. Crash after journal write, before state save commits: abort keeps old backup.
  {
    const { original, storage } = prepareApply({ baseRaw });
    const state = clone(original);
    const reconciled = await reconcileVolumeRecoveryTransaction(state, { storage, tabId: 'tab_a', now: 1100 });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'aborted');
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
    assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // 3. Crash during state save with mixed rows: repair to start layout + keep old backup.
  {
    const { original, backup, storage } = prepareApply({ baseRaw });
    const mixed = clone(original);
    const entry = backup.entries[0];
    const current = mixed.weeks[entry.locator.weekKey].lifts[entry.locator.day][entry.locator.lift][entry.locator.setIndex];
    const afterRow = reconstructVolumeRecoveryRow(current, entry, 'after');
    assert.ok(afterRow);
    replaceVolumeRecoveryRows(mixed, [{ locator: entry.locator, row: afterRow }]);
    persistAuthoritative(storage, mixed);
    let savedState = null;
    const reconciled = await reconcileVolumeRecoveryTransaction(mixed, {
      storage, tabId: 'tab_a', now: 1100,
      saveState: async () => {
        savedState = clone(mixed);
        persistAuthoritative(storage, mixed);
        return true;
      },
    });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'repaired-aborted');
    assert.deepEqual(mixed, original);
    assert.deepEqual(savedState, original);
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
    assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // 4. Crash during state save with mixed rows and failed restoration save:
  //    no success reported; journal and previous backup preserved; retry works.
  {
    const { original, backup, storage } = prepareApply({ baseRaw, txId: 'vrtx_retry' });
    const mixed = clone(original);
    const entry = backup.entries[0];
    const current = mixed.weeks[entry.locator.weekKey].lifts[entry.locator.day][entry.locator.lift][entry.locator.setIndex];
    replaceVolumeRecoveryRows(mixed, [{ locator: entry.locator, row: reconstructVolumeRecoveryRow(current, entry, 'after') }]);
    persistAuthoritative(storage, mixed);
    const mixedSnapshot = clone(mixed);
    const failed = await reconcileVolumeRecoveryTransaction(mixed, {
      storage, tabId: 'tab_a', now: 1100, saveState: async () => false,
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.reason, 'repair-persist-failed');
    assert.deepEqual(mixed, mixedSnapshot, 'failed repair restored in-memory mixed state');
    assert.ok(storage.raw(VOLUME_RECOVERY_TX_KEY));
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
    const retried = await reconcileVolumeRecoveryTransaction(mixed, {
      storage, tabId: 'tab_a', now: 1200,
      saveState: async () => { persistAuthoritative(storage, mixed); return true; },
    });
    assert.equal(retried.ok, true);
    assert.equal(retried.action, 'repaired-aborted');
    assert.deepEqual(mixed, original);
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
    assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // 5. Crash after state save, before backup commit: reconcile finishes commit.
  {
    const { after, backup, storage } = prepareApply({ baseRaw, txId: 'vrtx_after_state' });
    persistAuthoritative(storage, after);
    const stagedRaw = JSON.stringify(backup);
    const reconciled = await reconcileVolumeRecoveryTransaction(after, { storage, tabId: 'tab_a', now: 1100 });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'committed-apply');
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), stagedRaw);
    assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // 6. Commit backup write failure / quota: journal retained, old backup kept,
  //    retry finalizes without losing either backup.
  {
    const { after, backup, storage, journalRaw } = prepareApply({ baseRaw, txId: 'vrtx_quota_commit' });
    persistAuthoritative(storage, after);
    storage.writeFail = (key) => key === VOLUME_RECOVERY_BACKUP_KEY;
    const failedCommit = commitVolumeRecoveryApplyTransaction(journalRaw, after, { storage });
    assert.equal(failedCommit.ok, false);
    assert.equal(failedCommit.reason, 'backup-write-failed');
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
    assert.ok(storage.raw(VOLUME_RECOVERY_TX_KEY));
    storage.writeFail = null;
    const reconciled = await reconcileVolumeRecoveryTransaction(after, { storage, tabId: 'tab_a', now: 1100 });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'committed-apply');
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), JSON.stringify(backup));
    assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // 7. Crash after backup write, before journal removal (remove failure):
  //    journal retained for cleanup; reconcile is idempotent.
  {
    const { after, backup, storage, journalRaw } = prepareApply({ baseRaw, txId: 'vrtx_journal_remove' });
    persistAuthoritative(storage, after);
    storage.removeFail = (key) => key === VOLUME_RECOVERY_TX_KEY;
    const partialCommit = commitVolumeRecoveryApplyTransaction(journalRaw, after, { storage });
    assert.equal(partialCommit.ok, false);
    assert.equal(partialCommit.reason, 'journal-remove-failed');
    assert.equal(partialCommit.detail, 'journal-cleanup-failed');
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), JSON.stringify(backup));
    assert.ok(storage.raw(VOLUME_RECOVERY_TX_KEY));
    storage.removeFail = null;
    const reconciled = await reconcileVolumeRecoveryTransaction(after, { storage, tabId: 'tab_a', now: 1100 });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'committed-apply');
    assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // 8. Restoration failure during backup commit is reported, never success.
  {
    const { after, storage, journalRaw } = prepareApply({ baseRaw, txId: 'vrtx_restore_fail' });
    let writes = 0;
    const originalSet = storage.setItem.bind(storage);
    storage.setItem = (key, value) => {
      if (key === VOLUME_RECOVERY_BACKUP_KEY) {
        writes += 1;
        if (writes === 1) { storage.map.set(key, 'corrupted-write'); return; }
        throw new Error('restore-failed');
      }
      originalSet(key, value);
    };
    const commit = commitVolumeRecoveryApplyTransaction(journalRaw, after, { storage });
    assert.equal(commit.ok, false);
    assert.equal(commit.reason, 'restore-failed');
    assert.ok(storage.raw(VOLUME_RECOVERY_TX_KEY), 'journal retains previous and staged backups after restore failure');
  }

  // 9. Storage read failure during reconciliation never removes the journal.
  {
    const { original, storage } = prepareApply({ baseRaw, txId: 'vrtx_read_fail' });
    storage.readFail = (key) => key === VOLUME_RECOVERY_TX_KEY;
    const failed = await reconcileVolumeRecoveryTransaction(clone(original), { storage, tabId: 'tab_a', now: 1100 });
    assert.equal(failed.ok, false);
    assert.equal(failed.reason, 'storage-read-failed');
    storage.readFail = null;
    assert.ok(storage.raw(VOLUME_RECOVERY_TX_KEY));
    assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
  }
});

function prepareApplyStateOnly() {
  const original = fixture();
  const state = clone(original);
  const appliedResult = applyVolumeRecovery(state, { activeSessionKeys: [], now: '2026-12-26T00:00:00.000Z' });
  return { original, after: { state, backup: appliedResult.backup } };
}

test('R3 rollback transaction preserves backup across every crash/persistence boundary', async () => {
  const { after, original, backup, backupRaw, storage, journalRaw } = prepareRollback();

  // Before state save (state still corrected): reconcile aborts, keeps backup.
  {
    const pre = prepareRollback({ txId: 'rb_before_state' });
    const current = clone(pre.after);
    const reconciled = await reconcileVolumeRecoveryTransaction(current, { storage: pre.storage, tabId: 'tab_a', now: 1100 });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'aborted');
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), pre.backupRaw);
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_TX_KEY), null);
    assert.deepEqual(current, pre.after);
  }

  // After state save commits original rows: reconcile finalizes rollback (clears backup).
  {
    const pre = prepareRollback({ txId: 'rb_after_state' });
    const rolled = clone(pre.original);
    persistAuthoritative(pre.storage, rolled);
    const reconciled = await reconcileVolumeRecoveryTransaction(rolled, { storage: pre.storage, tabId: 'tab_a', now: 1100 });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'committed-rollback');
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), null);
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_TX_KEY), null);
    assert.deepEqual(rolled, pre.original);
  }

  // Partial rollback state during save: repair to start layout (corrected), keep backup.
  {
    const pre = prepareRollback({ txId: 'rb_mixed_state' });
    const mixed = clone(pre.after);
    const entry = pre.backup.entries[0];
    const current = mixed.weeks[entry.locator.weekKey].lifts[entry.locator.day][entry.locator.lift][entry.locator.setIndex];
    const beforeRow = reconstructVolumeRecoveryRow(current, entry, 'before');
    assert.ok(beforeRow);
    replaceVolumeRecoveryRows(mixed, [{ locator: entry.locator, row: beforeRow }]);
    persistAuthoritative(pre.storage, mixed);
    let saved = null;
    const reconciled = await reconcileVolumeRecoveryTransaction(mixed, {
      storage: pre.storage, tabId: 'tab_a', now: 1100,
      saveState: async () => {
        saved = clone(mixed);
        persistAuthoritative(pre.storage, mixed);
        return true;
      },
    });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'repaired-aborted');
    assert.deepEqual(mixed, pre.after);
    assert.deepEqual(saved, pre.after);
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), pre.backupRaw);
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // Backup remove failure during commit: backup retained, journal retained, retry succeeds.
  {
    const pre = prepareRollback({ txId: 'rb_remove_fail' });
    const rolled = clone(pre.original);
    pre.storage.removeFail = (key) => key === VOLUME_RECOVERY_BACKUP_KEY;
    const failed = commitVolumeRecoveryRollbackTransaction(pre.journalRaw, rolled, { storage: pre.storage });
    assert.equal(failed.ok, false);
    assert.equal(failed.reason, 'backup-remove-failed');
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), pre.backupRaw);
    assert.ok(pre.storage.raw(VOLUME_RECOVERY_TX_KEY));
    pre.storage.removeFail = null;
    persistAuthoritative(pre.storage, rolled);
    const reconciled = await reconcileVolumeRecoveryTransaction(rolled, { storage: pre.storage, tabId: 'tab_a', now: 1100 });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'committed-rollback');
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), null);
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // Journal remove failure after backup removed: reconcile cleans journal idempotently.
  {
    const pre = prepareRollback({ txId: 'rb_journal_remove' });
    const rolled = clone(pre.original);
    pre.storage.removeFail = (key) => key === VOLUME_RECOVERY_TX_KEY;
    const partial = commitVolumeRecoveryRollbackTransaction(pre.journalRaw, rolled, { storage: pre.storage });
    assert.equal(partial.ok, false);
    assert.equal(partial.reason, 'journal-remove-failed');
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), null);
    assert.ok(pre.storage.raw(VOLUME_RECOVERY_TX_KEY));
    pre.storage.removeFail = null;
    persistAuthoritative(pre.storage, rolled);
    const reconciled = await reconcileVolumeRecoveryTransaction(rolled, { storage: pre.storage, tabId: 'tab_a', now: 1100 });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'committed-rollback');
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_TX_KEY), null);
  }

  // Successful rollback state save kept exact original rows.
  const targetState = clone(after);
  const result = rollbackVolumeRecovery(targetState, backup);
  assert.equal(result.ok, true);
  assert.deepEqual(targetState, original);
  assert.equal(journalRaw.length > 0, true);
  assert.equal(backupRaw.length > 0, true);
  assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), journalRaw);
});

test('R3 concurrent tabs and stale transactions cannot overwrite newer journal or backup', async () => {
  const baseRaw = previousBackupRaw();
  const pre = prepareApply({ baseRaw, txId: 'vrtx_old', ownerTabId: 'tab_a' });
  const storage = pre.storage;

  // A different tab opening fresh must not abort another tab's unexpired transaction.
  const freshOtherTab = await reconcileVolumeRecoveryTransaction(clone(pre.original), {
    storage, tabId: 'tab_b', now: 1200,
  });
  assert.equal(freshOtherTab.ok, false);
  assert.equal(freshOtherTab.reason, 'transaction-active-in-other-tab');
  assert.ok(storage.raw(VOLUME_RECOVERY_TX_KEY));
  assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);

  // A newer tab-prepared journal replaces the slot; stale tab A cannot commit/abort.
  const newerBackup = applied('2026-12-28T00:00:00.000Z').backup;
  const newerJournal = createVolumeRecoveryApplyJournal({
    backup: newerBackup, baseCommittedRaw: baseRaw,
    txId: 'vrtx_newer', ownerTabId: 'tab_b', now: 2000,
  });
  assert.equal(newerJournal.ok, true);
  storage.map.set(VOLUME_RECOVERY_TX_KEY, newerJournal.raw);
  const staleCommit = commitVolumeRecoveryApplyTransaction(pre.journalRaw, pre.after, { storage });
  assert.equal(staleCommit.ok, false);
  assert.equal(staleCommit.reason, 'transaction-conflict');
  assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), newerJournal.raw, 'newer journal preserved');
  assert.equal(storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw, 'newer transaction not overwritten');
  const staleAbort = abortVolumeRecoveryTransaction(pre.journalRaw, { storage });
  assert.equal(staleAbort.ok, false);
  assert.equal(staleAbort.reason, 'transaction-conflict');
  assert.equal(storage.raw(VOLUME_RECOVERY_TX_KEY), newerJournal.raw);

  // After the lease expires, a stale other tab can reconcile the orphan safely.
  const orphanStorage = prepareApply({ baseRaw, txId: 'vrtx_orphan', ownerTabId: 'tab_a', now: 1000 }).storage;
  const expired = await reconcileVolumeRecoveryTransaction(clone(fixture()), {
    storage: orphanStorage, tabId: 'tab_b', now: 1000 + VOLUME_RECOVERY_TX_LEASE_MS + 1,
  });
  assert.equal(expired.ok, true);
  assert.equal(expired.action, 'aborted');
  assert.equal(orphanStorage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
  assert.equal(orphanStorage.raw(VOLUME_RECOVERY_TX_KEY), null);

  // Tampered journal integrity is rejected and preserved without touching backup.
  const corruptStorage = prepareApply({ baseRaw, txId: 'vrtx_corrupt' }).storage;
  const corruptRaw = corruptStorage.raw(VOLUME_RECOVERY_TX_KEY).replace('"operation":"apply"', '"operation":"rollback"');
  corruptStorage.map.set(VOLUME_RECOVERY_TX_KEY, corruptRaw);
  assert.equal(validateVolumeRecoveryJournal(corruptRaw).ok, false);
  const corruptResult = await reconcileVolumeRecoveryTransaction(clone(fixture()), {
    storage: corruptStorage, tabId: 'tab_a', now: 1100, force: true,
  });
  assert.equal(corruptResult.ok, false);
  assert.equal(corruptResult.reason, 'invalid-journal');
  assert.equal(corruptStorage.raw(VOLUME_RECOVERY_TX_KEY), corruptRaw, 'invalid journal preserved');
  assert.equal(corruptStorage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
});

test('R3 reconciliation uses authoritative persisted state, not stale in-memory state (apply and rollback)', async () => {
  const baseRaw = previousBackupRaw();

  // Apply: authoritative persisted state is corrected; stale tab memory is original.
  {
    const pre = prepareApply({ baseRaw, txId: 'stale_apply', ownerTabId: 'tab_a', now: 1000 });
    persistAuthoritative(pre.storage, pre.after);
    const stale = clone(pre.original);
    const beforeLease = await reconcileVolumeRecoveryTransaction(stale, {
      storage: pre.storage, tabId: 'tab_b', now: 1500,
    });
    assert.equal(beforeLease.ok, false);
    assert.equal(beforeLease.reason, 'transaction-active-in-other-tab');
    assert.ok(pre.storage.raw(VOLUME_RECOVERY_TX_KEY));
    const afterLease = await reconcileVolumeRecoveryTransaction(stale, {
      storage: pre.storage, tabId: 'tab_b', now: 1000 + VOLUME_RECOVERY_TX_LEASE_MS + 1,
    });
    assert.equal(afterLease.ok, true, JSON.stringify(afterLease));
    assert.equal(afterLease.action, 'committed-apply');
    assert.equal(afterLease.authoritativeSource, 'full');
    assert.equal(afterLease.inMemoryStale, true);
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), JSON.stringify(pre.backup));
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_TX_KEY), null);
    assert.deepEqual(stale, pre.original, 'stale in-memory state is not mutated');
    const next = await reconcileVolumeRecoveryTransaction(clone(pre.after), {
      storage: pre.storage, tabId: 'tab_b', now: 2000,
    });
    assert.equal(next.ok, true);
    assert.equal(next.action, 'none');
  }

  // Rollback: authoritative persisted state is original; stale tab memory is corrected.
  {
    const pre = prepareRollback({ txId: 'stale_rollback', ownerTabId: 'tab_a', now: 1000 });
    persistAuthoritative(pre.storage, pre.original);
    const stale = clone(pre.after);
    const beforeLease = await reconcileVolumeRecoveryTransaction(stale, {
      storage: pre.storage, tabId: 'tab_b', now: 1500,
    });
    assert.equal(beforeLease.ok, false);
    assert.equal(beforeLease.reason, 'transaction-active-in-other-tab');
    const afterLease = await reconcileVolumeRecoveryTransaction(stale, {
      storage: pre.storage, tabId: 'tab_b', now: 1000 + VOLUME_RECOVERY_TX_LEASE_MS + 1,
    });
    assert.equal(afterLease.ok, true, JSON.stringify(afterLease));
    assert.equal(afterLease.action, 'committed-rollback');
    assert.equal(afterLease.inMemoryStale, true);
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), null);
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_TX_KEY), null);
    assert.deepEqual(stale, pre.after, 'stale in-memory state is not mutated');
    const next = await reconcileVolumeRecoveryTransaction(clone(pre.original), {
      storage: pre.storage, tabId: 'tab_b', now: 2000,
    });
    assert.equal(next.ok, true);
    assert.equal(next.action, 'none');
  }
});

test('R3 reconciliation fails closed when authoritative state is unavailable or stale in-memory repair is unsafe', async () => {
  const baseRaw = previousBackupRaw();

  // Authoritative persisted state unreadable -> journal + backup preserved.
  {
    const pre = prepareApply({ baseRaw, txId: 'state_unavailable' });
    pre.storage.readFail = (key) => key === VOLUME_RECOVERY_STATE_KEY;
    const result = await reconcileVolumeRecoveryTransaction(clone(pre.original), {
      storage: pre.storage, tabId: 'tab_a', now: 1100,
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'authoritative-state-unavailable');
    assert.ok(pre.storage.raw(VOLUME_RECOVERY_TX_KEY));
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
    pre.storage.readFail = null;
    // Restored authoritative state reconciles normally.
    const retry = await reconcileVolumeRecoveryTransaction(clone(pre.original), {
      storage: pre.storage, tabId: 'tab_a', now: 1200,
    });
    assert.equal(retry.ok, true);
    assert.equal(retry.action, 'aborted');
  }

  // Authoritative split-storage state is materialized before reconciliation.
  {
    const pre = prepareApply({ baseRaw, txId: 'split_state' });
    const materialized = { ...pre.original, weeks: { ...pre.original.weeks } };
    const root = { storageSplitVersion: 1, storageSliceToken: 'tok_test', weeks: { '1': pre.original.weeks['1'] } };
    pre.storage.map.set(VOLUME_RECOVERY_STATE_KEY, JSON.stringify(root));
    const authoritative = await readAuthoritativeVolumeRecoveryState({
      storage: pre.storage,
      splitStorage: { readSplitSnapshotState: async () => ({ ok: true, token: 'tok_test', state: materialized }) },
    });
    assert.equal(authoritative.ok, true);
    assert.equal(authoritative.source, 'split');
    assert.equal(authoritative.token, 'tok_test');
    assert.equal(authoritative.contentGeneration, volumeRecoveryStateContentGeneration(materialized));
    const reconciled = await reconcileVolumeRecoveryTransaction(clone(pre.original), {
      storage: pre.storage, tabId: 'tab_a', now: 1100,
      splitStorage: { readSplitSnapshotState: async () => ({ ok: true, token: 'tok_test', state: materialized }) },
    });
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.action, 'aborted');
    assert.equal(reconciled.authoritativeSource, 'split');
  }

  // Mixed authoritative state needs repair, but stale in-memory state differs:
  // fail closed without aborting/repairing or removing the journal/backup.
  {
    const pre = prepareApply({ baseRaw, txId: 'mixed_authority' });
    const mixed = clone(pre.after);
    const entry = pre.backup.entries[0];
    const current = mixed.weeks[entry.locator.weekKey].lifts[entry.locator.day][entry.locator.lift][entry.locator.setIndex];
    replaceVolumeRecoveryRows(mixed, [{ locator: entry.locator, row: reconstructVolumeRecoveryRow(current, entry, 'before') }]);
    persistAuthoritative(pre.storage, mixed);
    const staleMemory = clone(pre.after);
    const result = await reconcileVolumeRecoveryTransaction(staleMemory, {
      storage: pre.storage, tabId: 'tab_a', now: 1100,
      saveState: async () => { throw new Error('must not persist stale repair'); },
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'stale-in-memory-state');
    assert.ok(pre.storage.raw(VOLUME_RECOVERY_TX_KEY));
    assert.equal(pre.storage.raw(VOLUME_RECOVERY_BACKUP_KEY), baseRaw);
    assert.deepEqual(staleMemory, pre.after);
  }
});
