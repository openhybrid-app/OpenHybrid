// @ts-check
// =============================================================================
// DEMO MODE CONTROLS (js/demo/ui.js)
//
// Persistent, compact "Demo mode" indicator and its controls sheet. Only
// injected when demo isolation is active. The panel explains the fictional
// dataset, resets the demo namespace, or exits to the real application.
//
// All interactive demo controls use `data-demo-action` so they never collide
// with the application's declared data-action destination registry.
// =============================================================================
import { icon } from '../ui/icons.js';
import { isDemoActive, resetDemo, exitDemo, isDemoLocation } from './isolation.js';
import { openManagedModal, closeManagedModal } from '../ui/modal-stack.js';
import { showToast } from '../toast.js';

/** Real-service / destructive actions that stay disabled in demo mode. */
const BLOCKED_ACTIONS = new Set([
  // Backup, restore, import/export and device reset
  'export-data', 'export-compact-data', 'export-encrypted-data', 'open-encrypted-export-sheet',
  'open-import-sheet', 'trigger-import', 'ob-import-backup', 'export-photos', 'import-photos',
  'export-training-context', 'trigger-external-csv-import', 'trigger-fit-import',
  'import-fit-files', 'import-routine-json', 'open-reset-modal', 'reset-all-data',
  'execute-reset', 'ob-notif-enable', 'request-notifications', 'request-rest-alert-permissions',
  // Automatic / remote backup
  'auto-backup-folder', 'auto-backup-now', 'auto-backup-disable',
  'open-remote-backup-sheet', 'remote-backup-now', 'remote-backup-retry',
  'open-remote-backups-sheet', 'remote-backup-disconnect', 'open-backup-contents-sheet',
  'open-storage-diagnostics-sheet', 'download-connected-diagnostics',
  // Connected services and credentials
  'garmin-connect', 'garmin-disconnect', 'garmin-sync-now', 'garmin-delete-health-data',
  'garmin-import-history', 'garmin-review-separate', 'garmin-review-ignore',
  'garmin-toggle-sync-scope',
  'hc-toggle-connect', 'hc-sync-now', 'hc-delete-data',
  // Native GPS background recording and real location permissions
  'gps-start', 'qs-run', 'qs-walk', 'qs-retry',
  // Native device asset selection
  'pick-avatar', 'open-avatar-picker',
]);

const BLOCK_MESSAGES = Object.freeze({
  backup: 'Demo mode is temporary. Backups, imports and data resets are disabled here.',
  device: 'Demo mode uses a fictional profile. Device photos and avatars are disabled.',
  gps: 'Live GPS recording is disabled in demo mode. You can still explore the sample runs.',
  services: 'Connected services and sync are disabled in demo mode. Sample readings are simulated.',
});

let _installed = false;
let _sheet = null;
let _backdrop = null;

function messageFor(action) {
  if (/backup|export|import|reset|restore|diagnostics/.test(action)) return BLOCK_MESSAGES.backup;
  if (/avatar|photo/.test(action)) return BLOCK_MESSAGES.device;
  if (/gps|qs-run|qs-walk|qs-retry/.test(action)) return BLOCK_MESSAGES.gps;
  return BLOCK_MESSAGES.services;
}

function markup() {
  return `
  <button type="button" class="demo-chip" id="demoModeChip" data-demo-action="open"
    aria-haspopup="dialog" aria-controls="demoModeSheet"
    aria-label="Demo mode — open sample data controls">
    <span class="demo-chip__dot" aria-hidden="true"></span><span>Demo mode</span>
  </button>
  <div class="demo-sheet-backdrop" id="demoModeBackdrop" data-demo-action="close" aria-hidden="true"></div>
  <div class="demo-sheet" id="demoModeSheet" role="dialog" aria-modal="true"
    aria-labelledby="demoSheetTitle" aria-describedby="demoSheetIntro"
    data-modal-root data-modal-open-class="active" data-modal-dialog=".demo-sheet__panel"
    data-modal-companion="#demoModeBackdrop" data-modal-close-action="demo-close" inert aria-hidden="true">
    <section class="demo-sheet__panel">
      <header class="demo-sheet__head">
        <div>
          <p class="demo-sheet__eyebrow">Explore OpenHybrid</p>
          <h2 id="demoSheetTitle">Demo mode</h2>
        </div>
        <button type="button" class="demo-sheet__close" data-demo-action="close" aria-label="Close demo controls">${icon('close', { size: 18 })}</button>
      </header>
      <p class="demo-sheet__intro" id="demoSheetIntro">
        You are exploring a <strong>fictional athlete with synthetic training history</strong>.
        Changes here are temporary and stay in this demo tab — your real training data is untouched.
      </p>
      <ul class="demo-sheet__facts">
        <li>65+ sampled sessions across a 16-week hybrid plan, plus an archived foundation block.</li>
        <li>Sample routes, runs, measurements, recovery readings and progress photos are generated.</li>
        <li>Try Gym &amp; equipment, Fit to time, Build a workout and Schedule &amp; missed sessions inside the demo. Gyms, substitutions and shortened workouts stay isolated to this demo tab.</li>
        <li>Try Settings → Modules → Experience to switch Strength, Hybrid, Running or Custom, and Workout settings for Standard, Focus or Compact logging.</li>
        <li>Connected-service readings are marked as simulated. Live sync and GPS are off.</li>
      </ul>
      <div class="demo-sheet__actions">
        <button type="button" class="demo-btn demo-btn--secondary" data-demo-action="reset">Reset demo</button>
        <button type="button" class="demo-btn demo-btn--ghost" data-demo-action="exit">Exit demo</button>
        <button type="button" class="demo-btn demo-btn--primary" data-demo-action="start">Get started with OpenHybrid</button>
      </div>
      <p class="demo-sheet__hint">Reset restores the original sample athlete. Exit returns to your own app, or to Welcome if this device has no profile yet.</p>
    </section>
  </div>`;
}

function openSheet() {
  if (!_sheet) return;
  _sheet.classList.add('active');
  _backdrop?.classList.add('active');
  _backdrop?.setAttribute('aria-hidden', 'false');
  openManagedModal(_sheet, { initialFocus: '#demoModeSheet .demo-sheet__close', onRequestClose: closeSheet });
}

function closeSheet() {
  if (!_sheet) return;
  _sheet.classList.remove('active');
  _backdrop?.classList.remove('active');
  _backdrop?.setAttribute('aria-hidden', 'true');
  closeManagedModal(_sheet);
  try { document.getElementById('demoModeChip')?.focus({ preventScroll: true }); } catch { /* ignore */ }
}

async function handleDemoCommand(command, button) {
  if (command === 'open') { openSheet(); return; }
  if (command === 'close') { closeSheet(); return; }
  if (command === 'reset') {
    if (button) button.disabled = true;
    closeSheet();
    showToast('Resetting demo data…');
    await resetDemo();
    return;
  }
  if (command === 'exit') { exitDemo(window); return; }
  if (command === 'start') { exitDemo(window); return; }
}

function installListeners() {
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const demoControl = target.closest('[data-demo-action]');
    if (demoControl) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const command = demoControl.getAttribute('data-demo-action') || '';
      void handleDemoCommand(command, /** @type {HTMLButtonElement|null} */ (demoControl));
      return;
    }
    if (!isDemoActive()) return;
    const blocked = target.closest('[data-action]');
    if (!blocked) return;
    const action = blocked.getAttribute('data-action') || '';
    if (!BLOCKED_ACTIONS.has(action) && !action.startsWith('garmin-') && !action.startsWith('hc-')
        && !action.startsWith('remote-backup-') && !action.startsWith('auto-backup-')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showToast(messageFor(action), true);
  }, true);
}

/**
 * Mount the demo chrome after the app DOM already contains its root elements.
 * Safe no-op in normal mode and outside demo routes.
 */
export function initDemoUi() {
  if (_installed || typeof document === 'undefined') return;
  if (!isDemoActive() && !isDemoLocation(window.location)) return;
  _installed = true;
  installListeners();
  if (!isDemoActive()) return;
  const host = document.createElement('div');
  host.id = 'demoModeChrome';
  host.className = 'demo-mode-chrome';
  host.innerHTML = markup();
  document.body.appendChild(host);
  _sheet = document.getElementById('demoModeSheet');
  _backdrop = document.getElementById('demoModeBackdrop');
  // Keep the indicator unobtrusive during the first onboarding paint.
  const chip = document.getElementById('demoModeChip');
  if (chip) chip.hidden = false;
}

/** Exposed for tests and fail-closed boot messaging. */
export function showDemoUnavailable(message) {
  if (typeof document === 'undefined') return;
  const host = document.createElement('div');
  host.className = 'demo-unavailable';
  host.setAttribute('role', 'alert');
  host.innerHTML = `<div class="demo-unavailable__panel">
    <p class="demo-sheet__eyebrow">Demo unavailable</p>
    <h1>We couldn't start the sample demo safely.</h1>
    <p>${String(message || 'The isolated demo storage could not be prepared on this device. Your real training data has not been changed.')}</p>
    <p><a href="../">Return to OpenHybrid</a></p>
  </div>`;
  document.body.appendChild(host);
}
