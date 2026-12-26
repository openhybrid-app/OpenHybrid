// @ts-check
// =============================================================================
// HISTORICAL VOLUME RECOVERY UI (js/workout/volume-recovery-ui.js)
//
// Settings → Data & backup → "Check workout volume". Preview-only until the
// athlete confirms; ambiguous conventions must be explicitly chosen; every
// apply/rollback runs through the crash-consistent transaction module and
// stores a verified rollback backup before reporting success.
// =============================================================================
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { confirmModal } from '../ui/confirm-modal.js';
import { saveTextExport } from '../portability/export-service.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { todayKey } from '../dates.js';
import {
  applyVolumeRecovery, previewVolumeRecovery, rollbackVolumeRecovery,
  VOLUME_RECOVERY_CONVENTIONS,
} from './volume-recovery.js';
import {
  VOLUME_RECOVERY_BACKUP_KEY, readCommittedRecoveryBackup,
  classifyVolumeRecoveryBackupLayout,
  readVolumeRecoveryJournal, createVolumeRecoveryApplyJournal,
  writeVolumeRecoveryJournal, commitVolumeRecoveryApplyTransaction,
  abortVolumeRecoveryTransaction, createVolumeRecoveryRollbackJournal,
  commitVolumeRecoveryRollbackTransaction, reconcileVolumeRecoveryTransaction,
} from './volume-recovery-transaction.js';

export { VOLUME_RECOVERY_BACKUP_KEY };

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function formatKg(weightKg, state) {
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const value = unit === 'lbs' ? fromCanonicalWeight(Number(weightKg) || 0, 'lbs') : (Number(weightKg) || 0);
  return `${Math.round((Number(value) || 0)).toLocaleString('en-AU')} ${unit}`;
}

function storageSafe() {
  try { return typeof localStorage !== 'undefined' ? localStorage : undefined; } catch { return undefined; }
}

function ensureRoot() {
  let root = /** @type {HTMLElement|null} */ (document.getElementById('volumeRecoverySheet'));
  if (root) return root;
  root = document.createElement('div');
  root.id = 'volumeRecoverySheet';
  root.className = 'modal-overlay volume-recovery-overlay';
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-open-class', 'active');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'volumeRecoveryTitle');
  root.innerHTML = `
    <div class="modal-content volume-recovery">
      <header class="volume-recovery__bar">
        <div>
          <span class="volume-recovery__eyebrow">Historical calculation review</span>
          <h2 id="volumeRecoveryTitle">Check workout volume</h2>
        </div>
        <button type="button" class="volume-recovery__close" data-vr-close aria-label="Close workout volume check">Close</button>
      </header>
      <div class="volume-recovery__scroll" id="volumeRecoveryBody"></div>
      <footer class="volume-recovery__dock">
        <p class="volume-recovery__status" id="volumeRecoveryStatus" role="status" hidden></p>
        <div class="volume-recovery__backup-row" id="volumeRecoveryBackupRow"></div>
        <div class="volume-recovery__actions">
          <button type="button" class="btn-action-block btn-blue" id="volumeRecoveryApply" data-vr-apply>Apply corrections</button>
          <button type="button" class="btn-action-block btn-ghost" data-vr-close>Not now</button>
        </div>
      </footer>
    </div>`;
  document.body.appendChild(root);
  return root;
}

function reconcileMessage(result) {
  if (!result || result.ok) return '';
  if (result.reason === 'transaction-active-in-other-tab') {
    return 'Another tab has a recovery transaction in progress. Reload or wait for it to finish before continuing.';
  }
  if (result.reason === 'reconcile-conflict') {
    return 'A pending recovery transaction conflicts with current data. Its journal and backup were preserved; reload to investigate.';
  }
  if (result.reason === 'invalid-journal') {
    return 'A pending recovery transaction journal is invalid and was preserved. No workout data or backup was changed.';
  }
  if (result.reason === 'storage-read-failed') {
    return 'Could not read recovery transaction storage. Reload and try again; no data was changed.';
  }
  return 'A pending recovery transaction could not be reconciled; its journal and backup were preserved.';
}

/**
 * Reconcile any pending recovery transaction at application startup.
 * Safe to call when no transaction exists.
 */
export async function reconcileVolumeRecoveryOnStartup({ state, saveState } = /** @type {any} */ ({})) {
  if (!state) return { ok: true, action: 'none' };
  try {
    return await reconcileVolumeRecoveryTransaction(state, { storage: storageSafe(), saveState });
  } catch {
    return { ok: false, reason: 'storage-read-failed' };
  }
}

/**
 * Open the read-only preview and explicit recovery workflow.
 * @param {{ state: any, saveState?: (suppress?: boolean, options?: any) => Promise<boolean>|boolean, onChanged?: () => void, activeSessionKeys?: string[] }} options
 */
export async function openVolumeRecoverySheet(options) {
  if (typeof document === 'undefined') return;
  const { state, saveState, onChanged } = options;
  const activeSessionKeys = Array.isArray(options.activeSessionKeys) ? options.activeSessionKeys : [];
  const root = ensureRoot();
  const body = /** @type {HTMLElement} */ (root.querySelector('#volumeRecoveryBody'));
  const status = /** @type {HTMLElement} */ (root.querySelector('#volumeRecoveryStatus'));
  const backupRow = /** @type {HTMLElement} */ (root.querySelector('#volumeRecoveryBackupRow'));
  const applyBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-vr-apply]'));
  /** @type {Record<string,string>} */
  let choices = {};
  let busy = false;
  let message = '';
  let messageTone = '';
  let displayedPreview = null;

  const setStatus = (text, tone = '') => {
    message = text;
    messageTone = tone;
    if (!status) return;
    status.textContent = text;
    status.hidden = !text;
    status.dataset.tone = tone;
  };

  // Reconcile any pending transaction (including from an interrupted tab) before
  // displaying preview or backup controls.
  /** @type {{ ok: boolean, action?: string, reason?: string }} */
  let startup = { ok: true, action: 'none' };
  try {
    startup = await reconcileVolumeRecoveryTransaction(state, { storage: storageSafe(), saveState });
  } catch {
    startup = { ok: false, reason: 'storage-read-failed' };
  }
  if (!startup.ok) {
    setStatus(reconcileMessage(startup), 'error');
  } else if (['committed-apply', 'committed-rollback', 'aborted', 'repaired-aborted'].includes(startup.action)) {
    setStatus('Recovered a pending recovery transaction safely.', 'ok');
    if (['committed-apply', 'committed-rollback'].includes(startup.action)) onChanged?.();
  }

  const render = () => {
    const preview = previewVolumeRecovery(state, { choices, activeSessionKeys });
    displayedPreview = preview;
    const committed = readCommittedRecoveryBackup(storageSafe());
    const backup = committed.ok ? committed.backup : null;
    const hasIncompatibleBackup = committed.ok && (committed.status === 'legacy' || committed.status === 'invalid');
    const backupUnavailable = !committed.ok;
    const ambiguousSets = preview.workouts.flatMap((workout) => workout.sets
      .filter((entry) => entry.confidence === 'ambiguous').map((entry) => ({ ...entry, date: workout.date })));
    const actionable = preview.workouts.some((workout) => workout.sets.some((entry) => entry.resolved && !entry.keep));
    const unresolved = preview.unresolvedAmbiguousCount;

    body.innerHTML = `
      <p class="volume-recovery__intro">Older saved sets may have been recorded at the time with a loading-convention bug that counted <strong>zero</strong> for legitimate weighted exercises. This check only repairs affected completed historical snapshots. Logged weights, reps, dates, notes and exercise names are never changed. PR and e1RM eligibility is preserved, and active drafts or in-progress sessions are skipped.</p>
      ${preview.affectedSetCount === 0
        ? `<div class="volume-recovery__empty" role="note"><strong>No affected historical sets found.</strong><span>Nothing needs correcting. Any future sets use the corrected loading conventions automatically.</span></div>`
        : `<div class="volume-recovery__summary">
            <div><span>Affected sets</span><strong>${preview.affectedSetCount}</strong></div>
            <div><span>Workouts</span><strong>${preview.workoutCount}</strong></div>
            <div><span>Before</span><strong>${esc(formatKg(preview.totalBeforeKg, state))}</strong></div>
            <div><span>After</span><strong>${esc(formatKg(preview.totalAfterKg, state))}</strong></div>
          </div>
          <p class="volume-recovery__delta">Working volume from affected workouts: <strong>${esc(formatKg(preview.totalBeforeKg, state))} → ${esc(formatKg(preview.totalAfterKg, state))}</strong> (+${esc(formatKg(preview.deltaKg, state))}). ${preview.knownSafeSetCount} known-safe · ${preview.ambiguousSetCount} need a convention choice.</p>
          <div class="volume-recovery__workouts">
            ${preview.workouts.map((workout) => `
              <section class="volume-recovery__workout">
                <header><strong>${esc(workout.date || `${workout.weekKey} · ${workout.day}`)}</strong><span>${esc(formatKg(workout.beforeKg, state))} → ${esc(formatKg(workout.afterKg, state))}</span></header>
                <ul>
                  ${workout.sets.map((entry) => `
                    <li>
                      <div class="volume-recovery__setline">
                        <span><strong>${esc(entry.lift)}</strong> · set ${entry.setIndex + 1} · ${esc(entry.setSummary || '')}</span>
                        <span>${esc(formatKg(entry.oldVolumeKg, state))} → ${esc(formatKg(entry.newVolumeKg, state))}</span>
                      </div>
                      <small>${esc(entry.classification?.label || entry.confidence)}${entry.confidence === 'ambiguous' ? ' · needs confirmation' : entry.source === 'user-convention' ? ' · your saved convention' : ''}</small>
                    </li>`).join('')}
                </ul>
              </section>`).join('')}
          </div>
          ${ambiguousSets.length ? `<section class="volume-recovery__ambiguous">
            <h3>Confirm these loading conventions</h3>
            <p>These rows cannot be classified safely from the exercise name. Choose the convention you actually used; nothing is changed until every choice is confirmed.</p>
            ${ambiguousSets.map((entry) => `
              <label class="volume-recovery__choice">
                <span>${esc(entry.lift)} · set ${entry.setIndex + 1}${entry.date ? ` · ${esc(entry.date)}` : ''}${entry.ambiguousReason ? `<small>${esc(entry.ambiguousReason)}</small>` : ''}</span>
                <select data-vr-choice="${esc(entry.key)}" aria-label="Loading convention for ${esc(entry.lift)} set ${entry.setIndex + 1}">
                  <option value="">Choose convention…</option>
                  ${VOLUME_RECOVERY_CONVENTIONS.map((convention) => `<option value="${esc(convention.id)}"${choices[entry.key] === convention.id ? ' selected' : ''}>${esc(convention.label)}</option>`).join('')}
                </select>
              </label>`).join('')}
          </section>` : ''}`
      }`;
    if (!committed.ok) {
      backupRow.innerHTML = '<span>Could not read the stored recovery backup. It was not changed.</span>';
    } else if (backup?.entries?.length) {
      backupRow.innerHTML = `<span>Rollback backup ready · ${backup.entries.length} set${backup.entries.length === 1 ? '' : 's'} · ${esc(String(backup.createdAt || '').slice(0, 16).replace('T', ' '))}</span>
        <div><button type="button" class="volume-recovery__link" data-vr-download-backup>Download backup</button><button type="button" class="volume-recovery__link volume-recovery__link--warn" data-vr-rollback>Restore before-recovery snapshots</button></div>`;
    } else if (hasIncompatibleBackup) {
      backupRow.innerHTML = `<span>Stored recovery backup preserved but cannot be restored (${committed.status === 'legacy' ? `older format${committed.version != null ? ` v${esc(committed.version)}` : ''}` : 'damaged'}).</span>
        <div><button type="button" class="volume-recovery__link" data-vr-download-backup>Download backup</button><button type="button" class="volume-recovery__link volume-recovery__link--warn" data-vr-discard-backup>Discard old backup</button></div>`;
    } else {
      backupRow.innerHTML = '<span>No recovery backup is stored on this device yet.</span>';
    }
    if (status) {
      status.textContent = message;
      status.hidden = !message;
      status.dataset.tone = messageTone;
    }
    applyBtn.disabled = busy || unresolved > 0 || !actionable || hasIncompatibleBackup || backupUnavailable;
    applyBtn.textContent = busy ? 'Saving…' : unresolved > 0 ? 'Confirm conventions to continue' : (hasIncompatibleBackup || backupUnavailable) ? 'Resolve stored backup first' : 'Apply corrections';
    applyBtn.hidden = preview.affectedSetCount === 0;
    // Preserve select focus after re-render.
    if (document.activeElement && document.activeElement.getAttribute('data-vr-choice')) {
      const key = document.activeElement.getAttribute('data-vr-choice');
      const select = /** @type {HTMLElement|null} */ (root.querySelector(`select[data-vr-choice="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(key || '') : key || ''}"]`));
      select?.focus({ preventScroll: true });
    }
  };

  const close = () => {
    root.classList.remove('active');
    closeManagedModal(root);
  };

  root.onclick = async (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target === root || target.closest('[data-vr-close]')) { close(); return; }
    if (target.closest('[data-vr-download-backup]')) {
      const committed = readCommittedRecoveryBackup(storageSafe());
      if (!committed.ok || !committed.raw) {
        setStatus('Could not read the stored recovery backup.', 'error');
        render();
        return;
      }
      let content = committed.raw;
      try { content = JSON.stringify(JSON.parse(committed.raw), null, 2); } catch { /* keep raw */ }
      try {
        await saveTextExport({
          filename: `openhybrid-volume-recovery-backup-${todayKey()}.json`,
          content,
          mime: 'application/json',
        });
        setStatus('Recovery backup downloaded.', 'ok');
      } catch {
        setStatus('Could not download the backup on this device.', 'error');
      }
      render();
      return;
    }
    if (target.closest('[data-vr-discard-backup]')) {
      if (busy) return;
      const committed = readCommittedRecoveryBackup(storageSafe());
      if (!committed.ok || !committed.raw || (committed.status !== 'legacy' && committed.status !== 'invalid')) {
        render();
        return;
      }
      const pending = readVolumeRecoveryJournal(storageSafe());
      if (!pending.ok || pending.journal) {
        setStatus('A recovery transaction is pending; resolve it before discarding the old backup.', 'error');
        render();
        return;
      }
      const ok = await confirmModal({
        title: 'Discard old recovery backup?',
        message: 'The stored backup uses an older format or is damaged and cannot be restored automatically. Discard it only if you have downloaded it or do not need it; this cannot be undone.',
        confirmLabel: 'Discard old backup',
        cancelLabel: 'Cancel',
      });
      if (!ok) return;
      const store = storageSafe();
      try {
        if (!store) throw new Error('unavailable');
        const raw = store.getItem(VOLUME_RECOVERY_BACKUP_KEY);
        if (raw === committed.raw) store.removeItem(VOLUME_RECOVERY_BACKUP_KEY);
        if (store.getItem(VOLUME_RECOVERY_BACKUP_KEY) != null) throw new Error('not cleared');
        setStatus('Old incompatible recovery backup discarded.', 'ok');
      } catch {
        setStatus('Could not discard the old backup — it was preserved.', 'error');
      }
      render();
      return;
    }
    if (target.closest('[data-vr-rollback]')) {
      if (busy) return;
      const pre = await reconcileVolumeRecoveryTransaction(state, { storage: storageSafe(), saveState });
      if (!pre.ok) { setStatus(reconcileMessage(pre), 'error'); render(); return; }
      if (pre.action !== 'none') {
        setStatus('Recovered a pending recovery transaction; review the refreshed state.', 'ok');
        render();
        return;
      }
      const committed = readCommittedRecoveryBackup(storageSafe());
      if (!committed.ok) {
        setStatus('Could not read the stored recovery backup. No rows were restored.', 'error');
        render();
        return;
      }
      if (committed.status === 'legacy' || committed.status === 'invalid') {
        setStatus('The stored backup cannot be restored and was preserved. Download or discard it first; no rows were restored.', 'error');
        render();
        return;
      }
      if (!committed.backup || !committed.raw) {
        setStatus('The stored recovery backup is missing — reload the check and try again.', 'error');
        render();
        return;
      }
      const backup = committed.backup;
      const backupRawBefore = committed.raw;
      const ok = await confirmModal({
        title: 'Restore before-recovery snapshots?',
        message: 'This reverses the last volume correction only if every affected row and its context is unchanged. Restore is all-or-nothing; conflicts leave all rows untouched.',
        confirmLabel: 'Restore snapshots',
        cancelLabel: 'Cancel',
      });
      if (!ok) return;
      busy = true;
      render();
      const beforeRollbackWeeks = clone(state.weeks || {});
      let pendingRaw = null;
      let stateSaveAttempted = false;
      try {
        const start = classifyVolumeRecoveryBackupLayout(state, backup);
        if (!start.ok) {
          setStatus(`${start.conflicts.length} row${start.conflicts.length === 1 ? '' : 's'} changed or no longer match the recovery backup. No rows were restored.`, 'error');
          return;
        }
        const result = rollbackVolumeRecovery(state, backup, { activeSessionKeys });
        if (!result.ok) {
          state.weeks = beforeRollbackWeeks;
          setStatus(result.conflicts?.length
            ? `${result.conflicts.length} row${result.conflicts.length === 1 ? '' : 's'} changed or no longer match the recovery backup. No rows were restored.`
            : 'The backup is missing or invalid. No rows were restored.', 'error');
          return;
        }
        const journal = createVolumeRecoveryRollbackJournal({
          backup,
          baseCommittedRaw: backupRawBefore,
          startLayout: start.layout,
        });
        if (!journal.ok) {
          state.weeks = beforeRollbackWeeks;
          setStatus('Could not prepare the recovery transaction. No rows were restored.', 'error');
          return;
        }
        const prepared = writeVolumeRecoveryJournal(journal.journal, storageSafe());
        if (!prepared.ok) {
          state.weeks = beforeRollbackWeeks;
          setStatus(prepared.reason === 'transaction-in-progress'
            ? 'Another recovery transaction is in progress. Reload before restoring snapshots.'
            : 'Could not record the recovery transaction. No rows were restored and the backup was kept.', 'error');
          return;
        }
        pendingRaw = prepared.raw;
        let saved = true;
        if (result.restoredSetCount > 0 && saveState) {
          stateSaveAttempted = true;
          try { saved = (await saveState(true, { requireLocal: true, notifyFailure: false })) !== false; } catch { saved = false; }
        }
        if (saved === false) {
          state.weeks = beforeRollbackWeeks;
          const abort = abortVolumeRecoveryTransaction(pendingRaw, { storage: storageSafe() });
          pendingRaw = null;
          setStatus(abort.ok
            ? 'Could not save the rollback — the recovered data and backup were kept; no rows were restored.'
            : 'Could not save the rollback or clear the pending transaction. Reload to reconcile; no rows were restored.', 'error');
          return;
        }
        const commit = commitVolumeRecoveryRollbackTransaction(pendingRaw, state, { storage: storageSafe() });
        if (!commit.ok) {
          setStatus(commit.reason === 'transaction-conflict'
            ? 'Another tab changed recovery data; the newer transaction was left intact. Reload to review.'
            : 'The rollback was saved but the recovery transaction could not be finalized. Reload to reconcile.', 'error');
          return;
        }
        pendingRaw = null;
        choices = {};
        setStatus(`Restored ${result.restoredSetCount} historical snapshot${result.restoredSetCount === 1 ? '' : 's'}.`, 'ok');
        onChanged?.();
      } catch {
        if (!stateSaveAttempted) state.weeks = beforeRollbackWeeks;
        if (pendingRaw) {
          const abort = abortVolumeRecoveryTransaction(pendingRaw, { storage: storageSafe() });
          if (!abort.ok) {
            setStatus('Rollback failed without saving; the pending transaction was preserved for reconciliation. Reload to review.', 'error');
            return;
          }
        }
        setStatus('Rollback failed safely; your data was not changed.', 'error');
      } finally {
        busy = false;
        render();
      }
      return;
    }
    if (target.closest('[data-vr-apply]')) {
      if (busy) return;
      const pre = await reconcileVolumeRecoveryTransaction(state, { storage: storageSafe(), saveState });
      if (!pre.ok) { setStatus(reconcileMessage(pre), 'error'); render(); return; }
      if (pre.action !== 'none') {
        setStatus('Recovered a pending recovery transaction; review the refreshed preview before applying.', 'ok');
        render();
        return;
      }
      const preview = previewVolumeRecovery(state, { choices, activeSessionKeys });
      if (!displayedPreview || preview.planFingerprint !== displayedPreview.planFingerprint) {
        setStatus('Your data changed while reviewing. Preview refreshed — review the updated totals before applying.', 'error');
        render();
        return;
      }
      if (preview.unresolvedAmbiguousCount > 0) {
        setStatus('Confirm every ambiguous loading convention first.', 'error');
        render();
        return;
      }
      const existingJournal = readVolumeRecoveryJournal(storageSafe());
      if (!existingJournal.ok || existingJournal.journal) {
        setStatus('A recovery transaction is already pending. Reload to reconcile before applying.', 'error');
        render();
        return;
      }
      const committedBefore = readCommittedRecoveryBackup(storageSafe());
      if (!committedBefore.ok) {
        setStatus('Could not read the stored recovery backup. No data was changed.', 'error');
        render();
        return;
      }
      if (committedBefore.status === 'legacy' || committedBefore.status === 'invalid') {
        setStatus('An existing recovery backup could not be validated (older format or damaged) and was preserved. Download or discard it before applying new corrections.', 'error');
        render();
        return;
      }
      const reviewed = preview;
      const confirm = await confirmModal({
        title: 'Apply volume corrections?',
        message: `${reviewed.affectedSetCount} historical set${reviewed.affectedSetCount === 1 ? '' : 's'} in ${reviewed.workoutCount} workout${reviewed.workoutCount === 1 ? '' : 's'} will be corrected (${formatKg(reviewed.totalBeforeKg, state)} → ${formatKg(reviewed.totalAfterKg, state)} across those workouts). Weights, reps, dates, notes and PR flags are preserved. A rollback backup is stored first.`,
        confirmLabel: 'Apply corrections',
        cancelLabel: 'Cancel',
      });
      if (!confirm) return;
      busy = true;
      render();
      const beforeWeeks = clone(state.weeks || {});
      let pendingRaw = null;
      let stateSaveAttempted = false;
      try {
        const committedNow = readCommittedRecoveryBackup(storageSafe());
        if (!committedNow.ok || committedNow.status === 'legacy' || committedNow.status === 'invalid') {
          setStatus('An existing recovery backup could not be validated and was preserved. No data was changed.', 'error');
          return;
        }
        const result = applyVolumeRecovery(state, {
          choices, activeSessionKeys,
          expectedPreviewFingerprint: reviewed.planFingerprint,
        });
        if (!result.ok) {
          state.weeks = beforeWeeks;
          setStatus(result.reason === 'ambiguous-conventions-unconfirmed'
            ? 'Confirm every ambiguous loading convention first.'
            : 'Your data changed while reviewing. Preview refreshed — review the updated totals before applying.', 'error');
          return;
        }
        if (result.changedSetCount === 0) {
          state.weeks = beforeWeeks;
          setStatus('No snapshots needed changing.', 'ok');
          return;
        }
        if (result.beforeKg !== reviewed.totalBeforeKg || result.afterKg !== reviewed.totalAfterKg
          || result.changedSetCount !== reviewed.workouts.flatMap((workout) => workout.sets).filter((entry) => entry.resolved && !entry.keep).length) {
          state.weeks = beforeWeeks;
          setStatus('The correction plan did not match the reviewed totals. No data was changed.', 'error');
          return;
        }
        const journal = createVolumeRecoveryApplyJournal({
          backup: result.backup,
          baseCommittedRaw: committedNow.raw,
        });
        if (!journal.ok) {
          state.weeks = beforeWeeks;
          setStatus('Could not prepare the recovery transaction. No data was changed.', 'error');
          return;
        }
        const prepared = writeVolumeRecoveryJournal(journal.journal, storageSafe());
        if (!prepared.ok) {
          state.weeks = beforeWeeks;
          setStatus(prepared.reason === 'transaction-in-progress'
            ? 'Another recovery transaction is in progress. Reload before applying.'
            : 'Could not record the recovery transaction. No data was changed and the previous backup was kept.', 'error');
          return;
        }
        pendingRaw = prepared.raw;
        let saved = true;
        if (saveState) {
          stateSaveAttempted = true;
          try { saved = (await saveState(true, { requireLocal: true, notifyFailure: false })) !== false; } catch { saved = false; }
        }
        if (saved === false) {
          state.weeks = beforeWeeks;
          const abort = abortVolumeRecoveryTransaction(pendingRaw, { storage: storageSafe() });
          pendingRaw = null;
          setStatus(abort.ok
            ? 'Could not save changes — your original data and previous backup were kept.'
            : 'Could not save changes or clear the pending transaction. Reload to reconcile; no success was recorded.', 'error');
          return;
        }
        const commit = commitVolumeRecoveryApplyTransaction(pendingRaw, state, { storage: storageSafe() });
        if (!commit.ok) {
          setStatus(commit.reason === 'transaction-conflict'
            ? 'Another tab changed recovery data; the newer transaction and backup were left intact. Reload to review.'
            : 'Corrections were saved, but the rollback backup could not be finalized. Reload to reconcile the pending transaction.', 'error');
          return;
        }
        pendingRaw = null;
        choices = {};
        setStatus(`Corrected ${result.changedSetCount} historical set${result.changedSetCount === 1 ? '' : 's'} (${formatKg(result.beforeKg, state)} → ${formatKg(result.afterKg, state)}). PR flags and logged values are unchanged.`, 'ok');
        onChanged?.();
      } catch {
        if (!stateSaveAttempted) state.weeks = beforeWeeks;
        if (pendingRaw) {
          const abort = abortVolumeRecoveryTransaction(pendingRaw, { storage: storageSafe() });
          if (!abort.ok) {
            setStatus('Apply failed; the pending recovery transaction was preserved for reconciliation. Reload to review.', 'error');
            return;
          }
          if (!stateSaveAttempted) state.weeks = beforeWeeks;
        }
        setStatus('Could not apply corrections — your data was kept.', 'error');
      } finally {
        busy = false;
        render();
      }
    }
  };
  root.oninput = (event) => {
    const target = /** @type {HTMLSelectElement} */ (event.target);
    if (target?.getAttribute?.('data-vr-choice')) {
      const key = target.getAttribute('data-vr-choice') || '';
      choices[key] = target.value;
      setStatus('');
      render();
    }
  };

  render();
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '[data-vr-close]', onRequestClose: close });
}

export function closeVolumeRecoverySheet() {
  const root = document.getElementById('volumeRecoverySheet');
  if (!root) return;
  root.classList.remove('active');
  closeManagedModal(root);
}

export function hasStoredVolumeRecoveryBackup() {
  const committed = readCommittedRecoveryBackup(storageSafe());
  return committed.ok && committed.status === 'valid';
}

export function removeStoredVolumeRecoveryBackup() {
  const store = storageSafe();
  if (!store) return false;
  try {
    const raw = store.getItem(VOLUME_RECOVERY_BACKUP_KEY);
    if (raw != null) store.removeItem(VOLUME_RECOVERY_BACKUP_KEY);
    return store.getItem(VOLUME_RECOVERY_BACKUP_KEY) == null;
  } catch {
    return false;
  }
}
