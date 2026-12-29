// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — portable goals/layout transfer
// -----------------------------------------------------------------------------
// Goals and presentation preferences are additive schema-v24 data. General
// backups exclude device-local layout; this module owns the explicit portable
// export/restore flow, including restore-layout opt-in and rollback-safe apply.
// =============================================================================
import { exportAdditivePayload, importAdditivePayload } from './persistence-contract.js';
import { normalizeUi } from '../ui/customize.js';

/** Export additive goals, legacy targets, and (explicitly) device layout. */
export function exportDashboardTransfer(state, { includeLayout = false } = {}) {
  return exportAdditivePayload(state, { includeLayout: includeLayout === true });
}

/**
 * Parse/validate an additive transfer payload against local state without
 * mutating local state. `restoreLayout` only has an effect in restore mode.
 */
export function importDashboardTransfer(rawPayload, localState, { mode = 'merge', restoreLayout = false } = {}) {
  return importAdditivePayload(rawPayload, localState, {
    mode: mode === 'restore' ? 'restore' : 'merge',
    restoreLayout: restoreLayout === true,
  });
}

/**
 * Apply a successful validated transfer to the live state object. Returns the
 * previous additive snapshot for rollback if the caller's save fails.
 */
export function applyDashboardTransfer(state, result) {
  const previous = {
    strengthGoals: JSON.parse(JSON.stringify(Array.isArray(state?.strengthGoals) ? state.strengthGoals : [])),
    prGoals: JSON.parse(JSON.stringify(state?.prGoals && typeof state.prGoals === 'object' ? state.prGoals : {})),
    dashboard: state?.settings?.ui?.dashboard ? JSON.parse(JSON.stringify(state.settings.ui.dashboard)) : null,
  };
  state.strengthGoals = JSON.parse(JSON.stringify(result.state.strengthGoals || []));
  state.prGoals = JSON.parse(JSON.stringify(result.state.prGoals || {}));
  const incomingDashboard = result.state.settings?.ui?.dashboard;
  if (incomingDashboard && typeof incomingDashboard === 'object') {
    const ui = normalizeUi(state.settings?.ui);
    ui.dashboard = incomingDashboard;
    if (!state.settings || typeof state.settings !== 'object') state.settings = {};
    state.settings.ui = ui;
  }
  return previous;
}

/** Restore the additive snapshot captured by applyDashboardTransfer. */
export function rollbackDashboardTransfer(state, previous) {
  if (!state || !previous) return;
  state.strengthGoals = JSON.parse(JSON.stringify(previous.strengthGoals || []));
  state.prGoals = JSON.parse(JSON.stringify(previous.prGoals || {}));
  if (!state.settings || typeof state.settings !== 'object') state.settings = {};
  const ui = normalizeUi(state.settings.ui);
  if (previous.dashboard) ui.dashboard = JSON.parse(JSON.stringify(previous.dashboard));
  else delete ui.dashboard;
  state.settings.ui = ui;
}
