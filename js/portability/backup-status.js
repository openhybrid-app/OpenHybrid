// @ts-check
// =============================================================================
// BACKUP STATUS (ST9)
//
// One honest reading of "when did I last take a manual backup?". The date is
// metadata, not a setting: it lives at the root of state (`lastBackupAt`), is
// written only after a successful export, and is displayed on Settings → Data.
//
// A stale warning is advisory, never a modal or a nag: seven days is the point
// where a fresh backup copy is worth making.
// =============================================================================
import { daysBetween, localDayKey } from '../dates.js';

export const BACKUP_STALE_DAYS = 7;
/** Home asks only after this long without a manual backup (browser/PWA). */
export const BACKUP_NUDGE_DAYS = 14;
/** An athlete who has never exported gets this long of real use first. */
export const BACKUP_NUDGE_FIRST_DAYS = 21;
/** A dismissed nudge stays quiet for this long. */
export const BACKUP_NUDGE_REPEAT_DAYS = 30;

/**
 * @param {unknown} value ISO timestamp or date key
 * @param {{ todayISO?: string }} [options]
 * @returns {{ hasBackup: boolean, stale: boolean, days: number|null, label: string, detail: string }}
 */
export function describeLastBackup(value, { todayISO } = {}) {
  const today = localDayKey(todayISO || new Date());
  const date = typeof value === 'string' ? localDayKey(value) : null;
  if (!today || !date) {
    return {
      hasBackup: false,
      stale: true,
      days: null,
      label: 'Never',
      detail: 'No export recorded yet — create a backup copy when you are ready.',
    };
  }
  const days = Math.max(0, daysBetween(date, today) ?? 0);
  const when = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
  const stale = days >= BACKUP_STALE_DAYS;
  return {
    hasBackup: true,
    stale,
    days,
    label: when,
    detail: stale
      ? `${when} — worth refreshing.`
      : `${when}.`,
  };
}

/**
 * A timestamp is recorded for a confirmed save AND for a browser download that
 * has only started. Both are export activity, never a claim that a file landed.
 * Cancelled and failed exports leave the previous timestamp untouched.
 * @param {{ status?: string }|null|undefined} result
 */
export function exportActivityRecorded(result) {
  return result?.status === 'saved' || result?.status === 'started';
}

/**
 * One honest reading of the Android automatic-backup folder. The native bridge
 * clears a folder whose permission was withdrawn, so "not configured" is the
 * observable access-lost state; never invent a separate stored status.
 *
 * @param {any} status native getStatus payload
 * @param {{ supported?: boolean, todayISO?: string }} [options]
 * @returns {{
 *   state: 'browser'|'unavailable'|'not-configured'|'configured'|'configured-error'|'error'|'unknown',
 *   reason?: string,
 *   label: string,
 *   detail: string,
 *   profile: string,
 *   indicatorOn: boolean,
 *   showFolder: boolean,
 *   showNow: boolean,
 *   showDisable: boolean,
 *   folderAction: string,
 * }}
 */
export function describeAutomaticBackupStatus(status, { supported = true, todayISO } = {}) {
  if (!supported) {
    return {
      state: 'browser',
      label: 'Available in the Android app',
      detail: 'Manual backup export remains available in this browser.',
      profile: 'All data stays on this phone',
      indicatorOn: false,
      showFolder: false,
      showNow: false,
      showDisable: false,
      folderAction: 'Choose',
    };
  }
  if (status?.available === false || status?.status === 'unavailable') {
    return {
      state: 'unavailable',
      label: 'Automatic backup unavailable',
      detail: status?.message || 'Android did not expose folder backup. Manual backup export remains available.',
      profile: 'All data stays on this phone',
      indicatorOn: false,
      showFolder: true,
      showNow: false,
      showDisable: false,
      folderAction: 'Choose',
    };
  }
  const configured = status?.configured;
  if (configured === false) {
    return {
      state: 'not-configured',
      label: 'Automatic backup not configured',
      detail: 'Choose a folder once. If a folder was already selected, Android may have withdrawn access; choose it again.',
      profile: 'All data stays on this phone',
      indicatorOn: false,
      showFolder: true,
      showNow: false,
      showDisable: false,
      folderAction: 'Choose',
    };
  }
  if (configured !== true) {
    // A timeout, malformed response or native exception can produce status:error
    // without a configured field. That is an unknown configuration state, not a
    // confirmed empty one; never imply that an existing folder was lost.
    const message = status?.message || 'Android did not report whether a folder is configured.';
    return {
      state: 'unknown',
      reason: status?.status === 'error' ? 'request-failed' : 'missing-status',
      label: 'Couldn’t check automatic backup',
      detail: `${message} Your folder setting was not changed. Reopen Settings to try again.`,
      profile: 'Automatic backup status unavailable',
      indicatorOn: false,
      showFolder: false,
      showNow: false,
      showDisable: false,
      folderAction: 'Choose',
    };
  }

  const folder = status?.folderName || 'Selected folder';
  const last = describeLastBackup(status?.lastBackupAt, { todayISO });
  const lastCopy = last.hasBackup ? `Last saved ${last.label.toLowerCase()}` : 'No backup written yet';
  if (status?.lastError) {
    return {
      state: 'error',
      label: 'Automatic backup needs attention',
      detail: `${folder} · ${status.lastError}${last.hasBackup ? ` · ${lastCopy}` : ''}`,
      profile: `${folder} · backup needs attention`,
      indicatorOn: false,
      showFolder: true,
      showNow: true,
      showDisable: true,
      folderAction: 'Change',
    };
  }
  if (status?.status === 'error') {
    return {
      state: 'configured-error',
      label: 'Automatic backup configured · status needs attention',
      detail: `${folder} · ${status.message || 'The status check did not complete.'} Your folder setting was not changed.`,
      profile: `${folder} · status needs attention`,
      indicatorOn: false,
      showFolder: true,
      showNow: true,
      showDisable: true,
      folderAction: 'Change',
    };
  }
  return {
    state: 'configured',
    label: 'Automatic backup on',
    detail: `${folder} · ${lastCopy}`,
    profile: `${folder} · ${lastCopy}`,
    indicatorOn: true,
    showFolder: true,
    showNow: true,
    showDisable: true,
    folderAction: 'Change',
  };
}

/**
 * Should Home ask for a manual backup?
 *
 * Only where a manual export is the ONLY path — the Android app has automatic
 * backups, so it is never nagged. It also waits for real data to exist, gives a
 * first-time exporter three weeks of use, requires a stale or missing backup,
 * and respects a dismissal for a month.
 *
 * @param {{
 *   lastBackupAt?: string|null,
 *   firstTrainingDate?: string|null,
 *   dismissedAt?: string|null,
 *   todayISO?: string,
 *   autoBackupSupported?: boolean,
 * }} input
 * @returns {{ show: boolean, reason: string, days: number|null }}
 */
export function backupNudgeFor(input = {}) {
  const todayISO = input.todayISO || localDayKey(new Date());
  if (input.autoBackupSupported) return { show: false, reason: 'automatic-backup', days: null };
  if (!input.firstTrainingDate) return { show: false, reason: 'no-training', days: null };
  const trainingDays = daysBetween(input.firstTrainingDate, todayISO);
  if (trainingDays == null || trainingDays < 0) return { show: false, reason: 'no-training', days: null };

  const backup = describeLastBackup(input.lastBackupAt, { todayISO });
  if (backup.hasBackup) {
    if (!backup.stale || backup.days == null || backup.days < BACKUP_NUDGE_DAYS) {
      return { show: false, reason: 'recent', days: backup.days };
    }
  } else if (trainingDays < BACKUP_NUDGE_FIRST_DAYS) {
    return { show: false, reason: 'new-athlete', days: null };
  }

  if (input.dismissedAt) {
    const dismissed = describeLastBackup(input.dismissedAt, { todayISO });
    if (dismissed.days != null && dismissed.days < BACKUP_NUDGE_REPEAT_DAYS) {
      return { show: false, reason: 'dismissed', days: backup.days };
    }
  }

  return { show: true, reason: backup.hasBackup ? 'stale' : 'never', days: backup.days };
}
