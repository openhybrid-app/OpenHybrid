// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — portable goals/layout transfer
// -----------------------------------------------------------------------------
// Goals and presentation preferences are additive schema-v24 data. General
// backups exclude device-local layout; this module owns the explicit portable
// export/restore flow, including restore-layout opt-in and rollback-safe apply.
// =============================================================================
import { exportAdditivePayload, importAdditivePayload } from './persistence-contract.js';

/** Export additive goals, legacy targets, and (explicitly) device layout. */
export function exportDashboardTransfer(state, { includeLayout = false } = {}) {
  return exportAdditivePayload(state, { includeLayout: includeLayout === true });
}

/**
 * Parse/validate an additive transfer payload against local state without
 * mutating local state. `restoreLayout` only has an effect in restore mode.
 */
export function importDashboardTransfer(rawPayload, localState, { mode = 'merge', restoreLayout = false, confirmClearGoals = false } = {}) {
  return importAdditivePayload(rawPayload, localState, {
    mode: mode === 'restore' ? 'restore' : 'merge',
    restoreLayout: restoreLayout === true,
    confirmClearGoals: confirmClearGoals === true,
  });
}

/**
 * Apply a successful validated transfer to the live state object. Returns the
 * previous additive snapshot for rollback if the caller's save fails.
 */
export function applyDashboardTransfer(state, result) {
  if (!state || typeof state !== 'object') return null;
  const rawUi = state.settings?.ui && typeof state.settings.ui === 'object' && !Array.isArray(state.settings.ui)
    ? state.settings.ui : null;
  const previous = {
    strengthGoals: JSON.parse(JSON.stringify(Array.isArray(state?.strengthGoals) ? state.strengthGoals : [])),
    prGoals: JSON.parse(JSON.stringify(state?.prGoals && typeof state.prGoals === 'object' ? state.prGoals : {})),
    dashboard: rawUi && Object.prototype.hasOwnProperty.call(rawUi, 'dashboard') ? JSON.parse(JSON.stringify(rawUi.dashboard)) : null,
    hadDashboard: !!(rawUi && Object.prototype.hasOwnProperty.call(rawUi, 'dashboard')),
  };
  state.strengthGoals = JSON.parse(JSON.stringify(result.state.strengthGoals || []));
  state.prGoals = JSON.parse(JSON.stringify(result.state.prGoals || {}));
  const incomingDashboard = result.state.settings?.ui?.dashboard;
  if (incomingDashboard && typeof incomingDashboard === 'object') {
    if (!state.settings || typeof state.settings !== 'object') state.settings = {};
    // Mutate only the additive dashboard key; unrelated UI preferences keep
    // their exact stored shape (no broad normalizeUi write on apply).
    const existingUi = state.settings.ui && typeof state.settings.ui === 'object' && !Array.isArray(state.settings.ui)
      ? state.settings.ui : {};
    state.settings.ui = { ...existingUi, dashboard: JSON.parse(JSON.stringify(incomingDashboard)) };
  }
  return previous;
}

/** Restore the additive snapshot captured by applyDashboardTransfer. */
export function rollbackDashboardTransfer(state, previous) {
  if (!state || !previous) return;
  state.strengthGoals = JSON.parse(JSON.stringify(previous.strengthGoals || []));
  state.prGoals = JSON.parse(JSON.stringify(previous.prGoals || {}));
  if (!state.settings || typeof state.settings !== 'object') state.settings = {};
  const existingUi = state.settings.ui && typeof state.settings.ui === 'object' && !Array.isArray(state.settings.ui)
    ? state.settings.ui : {};
  const nextUi = { ...existingUi };
  if (previous.hadDashboard && previous.dashboard != null) nextUi.dashboard = JSON.parse(JSON.stringify(previous.dashboard));
  else delete nextUi.dashboard;
  state.settings.ui = nextUi;
}

/**
 * Apply a validated transfer and persist it atomically. On a storage/quota/save
 * failure (false, throw or rejected promise) the complete additive snapshot is
 * restored and the result reports rollbackPerformed/saveFailed explicitly.
 * @param {any} state
 * @param {any} result
 * @param {{ save: () => boolean | Promise<boolean> }} options
 */
export async function commitDashboardTransfer(state, result, { save } = /** @type {any} */ ({})) {
  if (!result?.ok || !result.state) {
    return {
      ...(result || { ok: false, error: 'rejected-result' }),
      ok: false,
      error: result?.error || 'rejected-result',
      rollbackPerformed: false,
      saveFailed: false,
      layoutApplied: false,
      layoutPreserved: true,
      layoutRejected: true,
    };
  }
  const previous = applyDashboardTransfer(state, result);
  let saved = false;
  try {
    if (typeof save === 'function') saved = (await save()) === true;
  } catch {
    saved = false;
  }
  if (!saved) {
    rollbackDashboardTransfer(state, previous);
    return {
      ...result,
      ok: false,
      error: 'save-failed',
      saveFailed: true,
      rollbackPerformed: true,
      layoutApplied: false,
      layoutPreserved: true,
      layoutRejected: true,
      layout: { ...(result.layout || {}), applied: false, preserved: true, rejected: true, reason: 'save-failed-rolled-back' },
      state: result.state,
    };
  }
  return {
    ...result,
    ok: true,
    saveFailed: false,
    rollbackPerformed: false,
  };
}
