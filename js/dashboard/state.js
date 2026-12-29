// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — production state adapter
// -----------------------------------------------------------------------------
// Read-only view adapter over the existing canonical appState and pure
// dashboard models. No storage writes happen here; mutations remain in the
// existing state/settings owners.
// =============================================================================
import { appState, saveStateToLocalStorage } from '../state.js';
import { buildAthleteDashboard } from './athlete-model.js';
import { dashboardExperience, setDashboardExperience } from '../ui/customize.js';
import { todayKey } from '../dates.js';

export const DASHBOARD_AREAS = Object.freeze([
  'overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency',
]);

/** @param {any} state */
export function isNextDashboard(state = appState) {
  return dashboardExperience(state?.settings, state) === 'next';
}

/**
 * Reversible review/rollback switch. Persists the additive device-local
 * preference on settings.ui.dashboard; classic remains the fallback.
 * @param {'classic'|'next'} value
 */
export async function setDashboardMode(value) {
  setDashboardExperience(appState.settings, value === 'next' ? 'next' : 'classic');
  const saved = await saveStateToLocalStorage(true);
  if (saved === false) {
    setDashboardExperience(appState.settings, value === 'next' ? 'classic' : 'next');
    return { ok: false };
  }
  document.dispatchEvent(new CustomEvent('app:dashboard-experience-changed', { detail: { experience: value } }));
  return { ok: true };
}

function productionModelOptions(state, view = {}) {
  const todayISO = view.todayISO || todayKey();
  return {
    todayISO,
    tz: view.tz,
    baseRange: view.baseRange || state?.settings?.ui?.progress?.range || '30d',
    analyticsRange: view.range || '30d',
    anchorOffset: Number(view.anchorOffset) || 0,
    area: view.area || 'overview',
    exercise: view.exercise || '',
    muscle: view.muscle || '',
    recoveryMetric: view.recoveryMetric || 'sleepHours',
    metric: view.metric || view.strengthMetric || '',
    reps: view.reps ?? view.strengthRepTarget ?? null,
    goalId: view.goalId ?? view.strengthGoalId ?? null,
  };
}

/** Build one read-only production dashboard snapshot for the current state. */
export function buildProductionDashboard(state, view = {}) {
  return buildAthleteDashboard(state, productionModelOptions(state, view));
}

/** Today-only projection: skips inactive Analytics evaluation. */
export function buildProductionToday(state, view = {}) {
  return buildAthleteDashboard(state, { ...productionModelOptions(state, view), todayOnly: true });
}

/** Analytics-only projection: skips inactive Today/base evaluation. */
export function buildProductionAnalytics(state, view = {}) {
  return buildAthleteDashboard(state, { ...productionModelOptions(state, view), analyticsOnly: true });
}

export { buildAthleteDashboard };
