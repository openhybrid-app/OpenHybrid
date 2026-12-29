// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 — additive persistence contract (production, v24)
// -----------------------------------------------------------------------------
// Pure validation/serialisation owner for actual/estimated strength goals and
// device-local dashboard preferences. Imported by the production state,
// import/merge, dashboard UI and portable transfer paths. Schema stays v24.
//
// Contract invariants:
//   • Schema stays v24 in Phase A.3. `applyAdditiveContract` never bumps it.
//   • Legacy numeric `state.prGoals` and all training history are preserved
//     verbatim; legacy goals are never silently re-typed as actual goals.
//   • Actual goals require observed working sets at the target load/reps; an
//     estimated 1RM never satisfies them (evaluation owner lives elsewhere).
//   • Dashboard preferences are device-local: merge keeps the current device's
//     preferences; same-device mirror retains them. Portable transfer requires opt-in at both ends.
//   • Malformed entries are quarantined with reasons, never crash the app and
//     never delete valid entries. Inputs are never mutated.
//   • Rollback is a plain snapshot restore; Android mirror restore is atomic:
//     either the validated object is returned or the fallback state is kept.
// =============================================================================
import { resolveExercise } from '../exercises/catalog.js';
import { toCanonicalWeight } from '../metrics/weight-unit.js';

export const CONTRACT_SCHEMA_VERSION = 24;
export const CONTRACT_ID = 'openhybrid-athlete-dashboard-additive-v1';
export const MAX_STRENGTH_GOALS = 200;
export const MAX_DASHBOARD_INDICATORS = 16;
export const DASHBOARD_INDICATOR_KINDS = Object.freeze([
  'load', 'lift', 'goal', 'running', 'conditioning', 'cycling',
  'bodyweight', 'recovery', 'consistency', 'motorsport',
]);
export const DASHBOARD_NAV_OPTIONS = Object.freeze(['five', 'four']);
export const DASHBOARD_TODAY_STYLES = Object.freeze(['performance', 'athletic', 'overview']);
export const DASHBOARD_EXPERIENCES = Object.freeze(['classic', 'next']);
export const DASHBOARD_CARD_IDS = Object.freeze(['brief', 'readiness', 'weekStrip', 'indicators', 'upcoming', 'context']);
const GOAL_TYPES = new Set(['actual', 'estimated_1rm']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

const isPlainObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => JSON.parse(JSON.stringify(value));
const cleanText = (value, maxLength = 80) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);

export function defaultDashboardPreferences() {
  const defaultNav = 'five';
  return { performance: { indicators: [] }, presentation: { nav: defaultNav, todayStyle: 'performance', artwork: true } };
}

/**
 * Validate and canonicalise an additive strength-goal list. Legacy prGoals are
 * deliberately not accepted here: they keep their numeric estimated-1RM shape.
 * @param {unknown} input
 * @param {{ limit?: number }} [options]
 */
export function normalizeStrengthGoals(input, { limit = MAX_STRENGTH_GOALS } = {}) {
  const quarantined = [];
  const goals = [];
  const seen = new Set();
  if (input == null) return { goals, quarantined };
  if (!Array.isArray(input)) {
    quarantined.push({ index: -1, reason: 'goals-not-array' });
    return { goals, quarantined };
  }
  input.forEach((raw, index) => {
    if (!isPlainObject(raw)) { quarantined.push({ index, reason: 'not-object' }); return; }
    const id = String(raw.id == null ? '' : raw.id).trim();
    if (!ID_PATTERN.test(id)) { quarantined.push({ index, reason: 'invalid-id', id: id.slice(0, 64) }); return; }
    if (seen.has(id)) { quarantined.push({ index, reason: 'duplicate-id', id }); return; }
    const type = String(raw.type == null ? '' : raw.type).trim();
    if (!GOAL_TYPES.has(type)) { quarantined.push({ index, reason: 'invalid-type', id }); return; }
    const exerciseRaw = cleanText(raw.exercise, 80);
    if (!exerciseRaw) { quarantined.push({ index, reason: 'missing-exercise', id }); return; }
    const resolved = resolveExercise(exerciseRaw);
    const exercise = resolved?.name || exerciseRaw;
    let unit = raw.unit == null ? 'kg' : String(raw.unit).trim().toLowerCase();
    if (unit === 'lb' || unit === 'pounds') unit = 'lbs';
    if (unit !== 'kg' && unit !== 'lbs') { quarantined.push({ index, reason: 'invalid-unit', id }); return; }
    const rawWeight = raw.weightKg != null ? Number(raw.weightKg) : Number(raw.weight);
    if (!Number.isFinite(rawWeight) || rawWeight <= 0) { quarantined.push({ index, reason: 'invalid-weight', id }); return; }
    const weightKg = raw.weightKg != null ? Math.round(rawWeight * 100) / 100 : toCanonicalWeight(rawWeight, unit);
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 2000) { quarantined.push({ index, reason: 'invalid-weight', id }); return; }
    const goal = {
      id,
      exercise,
      label: cleanText(raw.label, 80) || (resolved?.name || exerciseRaw),
      type,
      weightKg,
      unit: 'kg',
    };
    if (type === 'actual') {
      const reps = Number(raw.reps);
      if (!Number.isInteger(reps) || reps < 1 || reps > 10000) { quarantined.push({ index, reason: 'invalid-reps', id }); return; }
      goal.reps = reps;
    } else if (raw.reps != null && raw.reps !== '') {
      quarantined.push({ index, reason: 'reps-not-allowed-for-estimated', id });
      return;
    }
    if (goals.length >= limit) { quarantined.push({ index, reason: 'limit-exceeded', id }); return; }
    seen.add(id);
    goals.push(goal);
  });
  return { goals, quarantined };
}

/**
 * Read-only legacy numeric prGoals view. Every legacy entry is preserved,
 * including unrecognised/older values, so reading never rewrites v24 data.
 */
export function inspectLegacyPrGoals(prGoals) {
  const preserved = isPlainObject(prGoals) ? clone(prGoals) : {};
  const numericTargets = [];
  const issues = [];
  if (prGoals != null && !isPlainObject(prGoals)) issues.push({ reason: 'legacy-prGoals-not-object' });
  for (const [rawLift, value] of Object.entries(preserved)) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) {
      const resolved = resolveExercise(rawLift);
      numericTargets.push({ rawLift, exercise: resolved?.name || rawLift, targetKg: numeric, legacy: true, legacyType: 'estimated_1rm' });
    } else {
      issues.push({ rawLift, reason: 'legacy-non-numeric-value-preserved' });
    }
  }
  return { preserved, numericTargets, issues };
}

/** Validate device-local dashboard preferences (indicator list + presentation). */
export function normalizeDashboardPreferences(input) {
  const quarantined = [];
  const defaults = defaultDashboardPreferences();
  if (input == null) return { preferences: defaults, quarantined };
  if (!isPlainObject(input)) {
    quarantined.push({ field: 'dashboard', reason: 'not-object' });
    return { preferences: defaults, quarantined };
  }
  const preferences = defaults;
  if (input.experience != null) {
    if (DASHBOARD_EXPERIENCES.includes(input.experience)) preferences.experience = input.experience;
    else quarantined.push({ field: 'experience', reason: 'invalid-experience' });
  }
  if (input.cards != null) {
    if (!isPlainObject(input.cards)) {
      quarantined.push({ field: 'cards', reason: 'not-object' });
    } else {
      const cards = {};
      for (const field of ['order', 'hidden']) {
        if (input.cards[field] == null) continue;
        const rawList = input.cards[field];
        if (!Array.isArray(rawList)) { quarantined.push({ field: `cards.${field}`, reason: 'not-array' }); continue; }
        const seen = new Set();
        const list = [];
        for (const id of rawList) {
          if (typeof id !== 'string' || !DASHBOARD_CARD_IDS.includes(id)) { quarantined.push({ field: `cards.${field}`, reason: 'invalid-card-id', id: String(id) }); continue; }
          if (seen.has(id)) continue;
          seen.add(id);
          list.push(id);
        }
        cards[field] = list;
      }
      if (Object.keys(cards).length) preferences.cards = cards;
    }
  }

  // Presentation: bounded enums/boolean with documented defaults.
  const inputPresentation = isPlainObject(input.presentation) ? input.presentation : {};
  if (input.presentation != null && !isPlainObject(input.presentation)) quarantined.push({ field: 'presentation', reason: 'not-object' });
  if (inputPresentation.nav != null) {
    if (DASHBOARD_NAV_OPTIONS.includes(inputPresentation.nav)) preferences.presentation.nav = inputPresentation.nav;
    else quarantined.push({ field: 'presentation.nav', reason: 'invalid-nav' });
  }
  if (inputPresentation.todayStyle != null) {
    if (DASHBOARD_TODAY_STYLES.includes(inputPresentation.todayStyle)) preferences.presentation.todayStyle = inputPresentation.todayStyle;
    else quarantined.push({ field: 'presentation.todayStyle', reason: 'invalid-today-style' });
  }
  if (inputPresentation.artwork != null) {
    if (typeof inputPresentation.artwork === 'boolean') preferences.presentation.artwork = inputPresentation.artwork;
    else quarantined.push({ field: 'presentation.artwork', reason: 'invalid-artwork' });
  }

  // Indicators: allowlisted kinds only; device-local layout may be empty.
  const inputPerformance = isPlainObject(input.performance) ? input.performance : {};
  if (input.performance != null && !isPlainObject(input.performance)) quarantined.push({ field: 'performance', reason: 'not-object' });
  const rawIndicators = inputPerformance.indicators;
  if (rawIndicators != null) {
    if (!Array.isArray(rawIndicators)) {
      quarantined.push({ field: 'performance.indicators', reason: 'indicators-not-array' });
    } else {
      const seen = new Set();
      rawIndicators.forEach((raw, index) => {
        if (!isPlainObject(raw)) { quarantined.push({ index, field: 'performance.indicators', reason: 'not-object' }); return; }
        const id = String(raw.id == null ? '' : raw.id).trim();
        if (!ID_PATTERN.test(id)) { quarantined.push({ index, field: 'performance.indicators', reason: 'invalid-id' }); return; }
        if (seen.has(id)) { quarantined.push({ index, field: 'performance.indicators', reason: 'duplicate-id', id }); return; }
        const kind = String(raw.kind == null ? '' : raw.kind).trim();
        if (!DASHBOARD_INDICATOR_KINDS.includes(kind)) { quarantined.push({ index, field: 'performance.indicators', reason: 'unknown-kind', id }); return; }
        const indicator = { id, kind, hidden: raw.hidden === true };
        if (kind === 'lift') {
          const lift = cleanText(raw.lift, 80);
          if (!lift) { quarantined.push({ index, field: 'performance.indicators', reason: 'missing-lift', id }); return; }
          const resolved = resolveExercise(lift);
          indicator.lift = resolved?.name || lift;
        }
        if (kind === 'goal') {
          const goalId = cleanText(raw.goalId, 80);
          if (!goalId) { quarantined.push({ index, field: 'performance.indicators', reason: 'missing-goal-id', id }); return; }
          indicator.goalId = goalId;
        }
        if (preferences.performance.indicators.length >= MAX_DASHBOARD_INDICATORS) {
          quarantined.push({ index, field: 'performance.indicators', reason: 'limit-exceeded', id });
          return;
        }
        seen.add(id);
        preferences.performance.indicators.push(indicator);
      });
    }
  }
  return { preferences, quarantined };
}

/**
 * Pure additive contract application over a v24 state copy. Schema remains 24;
 * legacy prGoals and every training-history field are preserved verbatim.
 */
export function applyAdditiveContract(state) {
  if (!isPlainObject(state)) return { ok: false, error: 'state-not-object', state: null, quarantined: { goals: [], preferences: [] } };
  if (state.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
    return { ok: false, error: 'unsupported-schema', state: null, quarantined: { goals: [], preferences: [] } };
  }
  const next = clone(state);
  const goalResult = normalizeStrengthGoals(next.strengthGoals ?? []);
  const prefInput = next.settings?.ui?.dashboard ?? {};
  const prefResult = normalizeDashboardPreferences(prefInput);
  next.strengthGoals = goalResult.goals;
  next.settings = isPlainObject(next.settings) ? next.settings : {};
  next.settings.ui = isPlainObject(next.settings.ui) ? next.settings.ui : {};
  next.settings.ui.dashboard = prefResult.preferences;
  return {
    ok: true,
    schemaVersion: CONTRACT_SCHEMA_VERSION,
    state: next,
    quarantined: { goals: goalResult.quarantined, preferences: prefResult.quarantined },
    legacyPrGoals: clone(state.prGoals ?? {}),
  };
}

export function exportAdditivePayload(state, { includeLayout = false } = {}) {
  const goalResult = normalizeStrengthGoals(state?.strengthGoals ?? []);
  const prefResult = normalizeDashboardPreferences(state?.settings?.ui?.dashboard ?? {});
  return JSON.stringify({
    contract: CONTRACT_ID,
    schemaVersion: CONTRACT_SCHEMA_VERSION,
    strengthGoals: goalResult.goals,
    ...(includeLayout === true ? { dashboardPreferences: prefResult.preferences } : {}),
    legacyPrGoals: isPlainObject(state?.prGoals) ? clone(state.prGoals) : {},
  });
}

/**
 * Import/merge/restore additive payload into a state copy without touching
 * training history or rewriting legacy numeric prGoals.
 * @param {string} rawPayload
 * @param {any} localState
 * @param {{ mode?: 'merge'|'restore', restoreLayout?: boolean }} [options]
 */
export function importAdditivePayload(rawPayload, localState, { mode = 'merge', restoreLayout = false } = {}) {
  const base = isPlainObject(localState) ? clone(localState) : null;
  if (!base) return { ok: false, error: 'local-state-not-object', state: null, quarantined: { goals: [], preferences: [] }, conflicts: [] };
  if (base.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
    return { ok: false, error: 'unsupported-local-schema', state: clone(localState), quarantined: { goals: [], preferences: [] }, conflicts: [] };
  }
  let payload;
  try { payload = JSON.parse(String(rawPayload)); }
  catch { return { ok: false, error: 'invalid-json', state: base, quarantined: { goals: [], preferences: [] }, conflicts: [] }; }
  if (!isPlainObject(payload) || payload.contract !== CONTRACT_ID) {
    return { ok: false, error: 'invalid-contract', state: base, quarantined: { goals: [], preferences: [] }, conflicts: [] };
  }
  if (payload.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
    return { ok: false, error: 'unsupported-payload-schema', state: base, quarantined: { goals: [], preferences: [] }, conflicts: [] };
  }
  const conflicts = [];
  const quarantined = { goals: [], preferences: [] };
  const localGoalsResult = normalizeStrengthGoals(base.strengthGoals ?? []);
  quarantined.goals.push(...localGoalsResult.quarantined.map((entry) => ({ ...entry, source: 'local' })));
  const localGoals = localGoalsResult.goals;
  const incomingGoalsResult = normalizeStrengthGoals(payload.strengthGoals);
  quarantined.goals.push(...incomingGoalsResult.quarantined.map((entry) => ({ ...entry, source: 'payload' })));
  const incomingGoals = incomingGoalsResult.goals;

  let mergedGoals;
  if (mode === 'restore' && Array.isArray(payload.strengthGoals)) {
    mergedGoals = incomingGoals;
  } else if (mode === 'restore') {
    // Older v24 payload without additive goals: keep local additive goals.
    mergedGoals = localGoals;
  } else {
    mergedGoals = [...localGoals];
    const byId = new Map(mergedGoals.map((goal) => [goal.id, goal]));
    for (const incoming of incomingGoals) {
      const existing = byId.get(incoming.id);
      if (existing) {
        if (JSON.stringify(existing) !== JSON.stringify(incoming)) {
          conflicts.push({ id: incoming.id, reason: 'goal-id-conflict-local-preserved' });
        }
        continue;
      }
      if (mergedGoals.length >= MAX_STRENGTH_GOALS) {
        quarantined.goals.push({ source: 'payload', id: incoming.id, reason: 'limit-exceeded' });
        continue;
      }
      byId.set(incoming.id, incoming);
      mergedGoals.push(incoming);
    }
  }
  base.strengthGoals = mergedGoals;

  // Preferences are device-local. Merge preserves the current device's prefs;
  // restore requires explicit consent and a validated incoming layout.
  const localPrefs = normalizeDashboardPreferences(base.settings?.ui?.dashboard ?? {});
  quarantined.preferences.push(...localPrefs.quarantined.map((entry) => ({ ...entry, source: 'local' })));
  const hasIncomingPrefs = isPlainObject(payload.dashboardPreferences);
  const incomingPrefs = normalizeDashboardPreferences(hasIncomingPrefs ? payload.dashboardPreferences : {});
  if (hasIncomingPrefs) quarantined.preferences.push(...incomingPrefs.quarantined.map((entry) => ({ ...entry, source: 'payload' })));
  base.settings = isPlainObject(base.settings) ? base.settings : {};
  base.settings.ui = isPlainObject(base.settings.ui) ? base.settings.ui : {};
  if (mode === 'restore' && restoreLayout === true && hasIncomingPrefs && !incomingPrefs.quarantined.length) {
    base.settings.ui.dashboard = incomingPrefs.preferences;
  } else {
    base.settings.ui.dashboard = localPrefs.preferences;
    if (hasIncomingPrefs) conflicts.push({ field: 'dashboardPreferences', reason: 'device-local-local-preserved' });
  }

  // Legacy numeric prGoals: never rewritten. Local keys win; missing keys from
  // the payload are filled so older backups keep their legacy targets.
  const localLegacy = isPlainObject(base.prGoals) ? clone(base.prGoals) : {};
  const incomingLegacy = isPlainObject(payload.legacyPrGoals) ? clone(payload.legacyPrGoals) : {};
  for (const [lift, value] of Object.entries(incomingLegacy)) {
    if (Object.prototype.hasOwnProperty.call(localLegacy, lift)) {
      if (localLegacy[lift] !== value) conflicts.push({ field: `prGoals.${lift}`, reason: 'legacy-local-preserved' });
    } else {
      localLegacy[lift] = value;
    }
  }
  base.prGoals = localLegacy;
  return { ok: true, mode, state: base, quarantined, conflicts };
}

export function createRollbackSnapshot(state) {
  return JSON.stringify(state);
}

export function restoreRollbackSnapshot(snapshot, expectedSchemaVersion = CONTRACT_SCHEMA_VERSION) {
  try {
    const parsed = JSON.parse(String(snapshot));
    if (!isPlainObject(parsed) || parsed.schemaVersion !== expectedSchemaVersion) {
      return { ok: false, error: 'invalid-snapshot', state: null };
    }
    return { ok: true, state: parsed };
  } catch {
    return { ok: false, error: 'invalid-snapshot-json', state: null };
  }
}

/**
 * Android app-private mirror contract: atomic validated JSON round-trip. A
 * corrupt mirror never partially applies; callers keep the fallback state.
 */
export function androidMirrorRoundTrip(state) {
  if (!isPlainObject(state) || state.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
    return { ok: false, error: 'unsupported-schema', serialized: null, state: null };
  }
  const normalized = applyAdditiveContract(state);
  if (!normalized.ok) return { ok: false, error: normalized.error, serialized: null, state: null };
  const serialized = JSON.stringify(normalized.state);
  try {
    const restored = JSON.parse(serialized);
    if (!isPlainObject(restored) || restored.schemaVersion !== CONTRACT_SCHEMA_VERSION) throw new Error('invalid');
    return { ok: true, serialized, state: restored };
  } catch {
    return { ok: false, error: 'mirror-roundtrip-failed', serialized: null, state: null };
  }
}

export function restoreAndroidMirror(serialized, fallbackState) {
  try {
    const parsed = JSON.parse(String(serialized));
    if (!isPlainObject(parsed) || parsed.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
      return { ok: false, error: 'unsupported-schema', state: fallbackState };
    }
    const normalized = applyAdditiveContract(parsed);
    if (!normalized.ok) return { ok: false, error: normalized.error, state: fallbackState };
    return { ok: true, state: normalized.state };
  } catch {
    return { ok: false, error: 'invalid-mirror-json', state: fallbackState };
  }
}

/** Reset only device-local dashboard preferences; training data and goals remain. */
export function resetDeviceLocalDashboardPreferences(state) {
  if (!isPlainObject(state) || state.schemaVersion !== CONTRACT_SCHEMA_VERSION) return { ok: false, error: 'unsupported-schema', state: null };
  const next = clone(state);
  next.settings = isPlainObject(next.settings) ? next.settings : {};
  next.settings.ui = isPlainObject(next.settings.ui) ? next.settings.ui : {};
  next.settings.ui.dashboard = defaultDashboardPreferences();
  return { ok: true, state: next };
}
