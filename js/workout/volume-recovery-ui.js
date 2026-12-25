// @ts-check
// =============================================================================
// HISTORICAL VOLUME RECOVERY UI (js/workout/volume-recovery-ui.js)
//
// Settings → Data & backup → "Check workout volume". Preview-only until the
// athlete confirms; ambiguous conventions must be explicitly chosen; every
// apply writes a compact exact rollback backup before saving.
// =============================================================================
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { confirmModal } from '../ui/confirm-modal.js';
import { saveTextExport } from '../portability/export-service.js';
import { showToast } from '../state.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { todayKey } from '../dates.js';
import {
  applyVolumeRecovery, previewVolumeRecovery, rollbackVolumeRecovery,
  validateVolumeRecoveryBackup, VOLUME_RECOVERY_CONVENTIONS,
  VOLUME_RECOVERY_BACKUP_VERSION, VOLUME_RECOVERY_KIND,
} from './volume-recovery.js';

export const VOLUME_RECOVERY_BACKUP_KEY = 'openhybrid_volume_recovery_backup_v1';

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function formatKg(weightKg, state) {
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const value = unit === 'lbs' ? fromCanonicalWeight(Number(weightKg) || 0, 'lbs') : (Number(weightKg) || 0);
  return `${Math.round((Number(value) || 0)).toLocaleString('en-AU')} ${unit}`;
}

function readBackupRaw() {
  try { return localStorage.getItem(VOLUME_RECOVERY_BACKUP_KEY); } catch { return null; }
}

function readBackup() {
  try {
    const raw = localStorage.getItem(VOLUME_RECOVERY_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== VOLUME_RECOVERY_BACKUP_VERSION || parsed?.kind !== VOLUME_RECOVERY_KIND) return null;
    return validateVolumeRecoveryBackup(parsed).ok ? parsed : null;
  } catch {
    return null;
  }
}

function restoreBackupRaw(raw) {
  try {
    if (raw == null) localStorage.removeItem(VOLUME_RECOVERY_BACKUP_KEY);
    else localStorage.setItem(VOLUME_RECOVERY_BACKUP_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

function storeBackup(backup) {
  try {
    localStorage.setItem(VOLUME_RECOVERY_BACKUP_KEY, JSON.stringify(backup));
    return true;
  } catch {
    return false;
  }
}

function clearBackup() {
  try { localStorage.removeItem(VOLUME_RECOVERY_BACKUP_KEY); } catch { /* storage unavailable */ }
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

/**
 * Open the read-only preview and explicit recovery workflow.
 * @param {{ state: any, saveState?: (suppress?: boolean, options?: any) => Promise<boolean>|boolean, onChanged?: () => void, activeSessionKeys?: string[] }} options
 */
export function openVolumeRecoverySheet(options) {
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
  let displayedPreview = null;

  const setStatus = (text, tone = '') => {
    message = text;
    if (!status) return;
    status.textContent = text;
    status.hidden = !text;
    status.dataset.tone = tone;
  };

  const render = () => {
    const preview = previewVolumeRecovery(state, { choices, activeSessionKeys });
    displayedPreview = preview;
    const backup = readBackup();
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
    if (backup?.entries?.length) {
      backupRow.innerHTML = `<span>Rollback backup ready · ${backup.entries.length} set${backup.entries.length === 1 ? '' : 's'} · ${esc(String(backup.createdAt || '').slice(0, 16).replace('T', ' '))}</span>
        <div><button type="button" class="volume-recovery__link" data-vr-download-backup>Download backup</button><button type="button" class="volume-recovery__link volume-recovery__link--warn" data-vr-rollback>Restore before-recovery snapshots</button></div>`;
    } else {
      backupRow.innerHTML = '<span>No recovery backup is stored on this device yet.</span>';
    }
    if (status) {
      status.textContent = message;
      status.hidden = !message;
    }
    applyBtn.disabled = busy || unresolved > 0 || !actionable;
    applyBtn.textContent = busy ? 'Saving…' : unresolved > 0 ? 'Confirm conventions to continue' : 'Apply corrections';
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
      const backup = readBackup();
      if (!backup) return;
      try {
        await saveTextExport({
          filename: `openhybrid-volume-recovery-backup-${todayKey()}.json`,
          content: JSON.stringify(backup, null, 2),
          mime: 'application/json',
        });
        setStatus('Recovery backup downloaded.', 'ok');
      } catch {
        setStatus('Could not download the backup on this device.', 'error');
      }
      return;
    }
    if (target.closest('[data-vr-rollback]')) {
      if (busy) return;
      const backup = readBackup();
      if (!backup) {
        setStatus('The stored recovery backup is missing or invalid — reload the check and try again.', 'error');
        render();
        return;
      }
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
      const backupRawBefore = readBackupRaw();
      try {
        const result = rollbackVolumeRecovery(state, backup, { activeSessionKeys });
        if (!result.ok) {
          state.weeks = beforeRollbackWeeks;
          setStatus(result.conflicts?.length
            ? `${result.conflicts.length} row${result.conflicts.length === 1 ? '' : 's'} changed or no longer match the recovery backup. No rows were restored.`
            : 'The backup is missing or invalid. No rows were restored.', 'error');
          return;
        }
        if (result.restoredSetCount > 0 && saveState) {
          const saved = await saveState(true, { requireLocal: true, notifyFailure: false });
          if (saved === false) {
            state.weeks = beforeRollbackWeeks;
            restoreBackupRaw(backupRawBefore);
            setStatus('Could not save the rollback — the recovered data and backup were kept; no rows were restored.', 'error');
            return;
          }
        }
        clearBackup();
        choices = {};
        setStatus(`Restored ${result.restoredSetCount} historical snapshot${result.restoredSetCount === 1 ? '' : 's'}.`, 'ok');
        onChanged?.();
      } catch {
        state.weeks = beforeRollbackWeeks;
        restoreBackupRaw(backupRawBefore);
        setStatus('Rollback failed safely; your data was not changed.', 'error');
      } finally {
        busy = false;
        render();
      }
      return;
    }
    if (target.closest('[data-vr-apply]')) {
      if (busy) return;
      const preview = previewVolumeRecovery(state, { choices, activeSessionKeys });
      if (!displayedPreview || preview.planFingerprint !== displayedPreview.planFingerprint) {
        setStatus('Your data changed while reviewing. Preview refreshed — review the updated totals before applying.', 'error');
        render();
        return;
      }
      if (preview.unresolvedAmbiguousCount > 0) {
        setStatus('Confirm every ambiguous loading convention first.', 'error');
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
      const previousBackupRaw = readBackupRaw();
      try {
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
          restoreBackupRaw(previousBackupRaw);
          setStatus('The correction plan did not match the reviewed totals. No data was changed.', 'error');
          return;
        }
        if (!storeBackup(result.backup)) {
          state.weeks = beforeWeeks;
          restoreBackupRaw(previousBackupRaw);
          setStatus('Could not store the rollback backup on this device — no data was changed.', 'error');
          return;
        }
        let saved = true;
        if (saveState) {
          saved = await saveState(true, { requireLocal: true, notifyFailure: false });
        }
        if (saved === false) {
          state.weeks = beforeWeeks;
          restoreBackupRaw(previousBackupRaw);
          setStatus('Could not save changes — your original data and previous backup were kept.', 'error');
          return;
        }
        choices = {};
        setStatus(`Corrected ${result.changedSetCount} historical set${result.changedSetCount === 1 ? '' : 's'} (${formatKg(result.beforeKg, state)} → ${formatKg(result.afterKg, state)}). PR flags and logged values are unchanged.`, 'ok');
        onChanged?.();
      } catch {
        state.weeks = beforeWeeks;
        restoreBackupRaw(previousBackupRaw);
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
  return !!readBackup();
}

export function removeStoredVolumeRecoveryBackup() {
  clearBackup();
}
