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
export const DASHBOARD_INTRO_STATES = Object.freeze(['pending', 'accepted', 'declined', 'dismissed']);
export const DASHBOARD_CARD_IDS = Object.freeze(['brief', 'readiness', 'weekStrip', 'indicators', 'upcoming', 'context']);
const GOAL_TYPES = new Set(['actual', 'estimated_1rm']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

const isPlainObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => JSON.parse(JSON.stringify(value));
const cleanText = (value, maxLength = 80) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
const NUMERIC_INPUT_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * Strictly parse a numeric goal field before conversion. Numbers and clean
 * decimal numeric strings (documented legacy compatibility) are accepted;
 * booleans, arrays, objects, blank/whitespace strings, hex/Infinity/NaN and
 * other coercible non-numeric inputs are rejected. Returns null when invalid.
 * @param {unknown} value
 * @returns {number | null}
 */
function parseFiniteNumericInput(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || !NUMERIC_INPUT_PATTERN.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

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
  if (input === null) {
    quarantined.push({ index: -1, reason: 'goals-null' });
    return { goals, quarantined };
  }
  if (input === undefined) {
    quarantined.push({ index: -1, reason: 'goals-missing' });
    return { goals, quarantined };
  }
  if (!Array.isArray(input)) {
    quarantined.push({ index: -1, reason: 'goals-not-array' });
    return { goals, quarantined };
  }
  input.forEach((raw, index) => {
    if (!isPlainObject(raw)) { quarantined.push({ index, reason: 'not-object' }); return; }
    if (typeof raw.id !== 'string') { quarantined.push({ index, reason: 'invalid-id' }); return; }
    const id = raw.id.trim();
    if (!ID_PATTERN.test(id)) { quarantined.push({ index, reason: 'invalid-id', id: id.slice(0, 64) }); return; }
    if (seen.has(id)) { quarantined.push({ index, reason: 'duplicate-id', id }); return; }
    if (typeof raw.type !== 'string') { quarantined.push({ index, reason: 'invalid-type', id }); return; }
    const type = raw.type.trim();
    if (!GOAL_TYPES.has(type)) { quarantined.push({ index, reason: 'invalid-type', id }); return; }
    if (typeof raw.exercise !== 'string') { quarantined.push({ index, reason: 'invalid-exercise', id }); return; }
    const exerciseRaw = cleanText(raw.exercise, 80);
    if (!exerciseRaw) { quarantined.push({ index, reason: 'missing-exercise', id }); return; }
    const resolved = resolveExercise(exerciseRaw);
    const exercise = resolved?.name || exerciseRaw;
    /** @type {string} */
    let rawLabel = '';
    if (raw.label != null) {
      if (typeof raw.label !== 'string') { quarantined.push({ index, reason: 'invalid-label', id }); return; }
      rawLabel = raw.label;
    }
    /** @type {string} */
    let unit = 'kg';
    if (raw.unit != null) {
      if (typeof raw.unit !== 'string') { quarantined.push({ index, reason: 'invalid-unit', id }); return; }
      unit = raw.unit.trim().toLowerCase();
      if (unit === 'lb' || unit === 'pounds') unit = 'lbs';
      if (unit !== 'kg' && unit !== 'lbs') { quarantined.push({ index, reason: 'invalid-unit', id }); return; }
    }
    const hasWeightKg = raw.weightKg != null;
    const rawWeight = hasWeightKg ? parseFiniteNumericInput(raw.weightKg) : parseFiniteNumericInput(raw.weight);
    if (rawWeight == null || rawWeight <= 0) { quarantined.push({ index, reason: 'invalid-weight', id }); return; }
    const weightKg = hasWeightKg ? Math.round(rawWeight * 100) / 100 : toCanonicalWeight(rawWeight, unit);
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 2000) { quarantined.push({ index, reason: 'invalid-weight', id }); return; }
    const goal = {
      id,
      exercise,
      label: cleanText(rawLabel, 80) || (resolved?.name || exerciseRaw),
      type,
      weightKg,
      unit: 'kg',
    };
    if (type === 'actual') {
      const reps = parseFiniteNumericInput(raw.reps);
      if (reps == null || !Number.isInteger(reps) || reps < 1 || reps > 10000) { quarantined.push({ index, reason: 'invalid-reps', id }); return; }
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
 * Distinguish an absent additive field from a present-but-invalid value.
 * Missing is the legacy/older-v24 shape: callers preserve local goals and never
 * treat the absence as an explicit clear. Null and malformed values keep the
 * accurate quarantine reason so destructive replacement paths can fail closed.
 * @param {unknown} source
 */
export function normalizeStrengthGoalsField(source) {
  if (!isPlainObject(source) || !Object.prototype.hasOwnProperty.call(source, 'strengthGoals')) {
    return { present: false, goals: [], quarantined: [] };
  }
  const record = /** @type {Record<string, any>} */ (source);
  return { present: true, ...normalizeStrengthGoals(record.strengthGoals) };
}

/**
 * Inspect additive fields on any stored/imported state without mutating it.
 * Used by the Android recovery mirror path, which must reject malformed goals
 * or device preferences instead of silently normalising them away.
 * @param {unknown} state
 */
export function validateAdditiveStateFields(state) {
  const quarantined = { goals: [], preferences: [] };
  if (!isPlainObject(state)) return { ok: false, error: 'state-not-object', quarantined };
  const record = /** @type {Record<string, any>} */ (state);
  if (Object.prototype.hasOwnProperty.call(record, 'strengthGoals')) {
    const goals = normalizeStrengthGoals(record.strengthGoals);
    quarantined.goals = goals.quarantined;
  }
  const ui = isPlainObject(record.settings) && isPlainObject(record.settings.ui) ? record.settings.ui : null;
  if (ui && Object.prototype.hasOwnProperty.call(ui, 'dashboard')) {
    const prefs = normalizeDashboardPreferences(ui.dashboard);
    quarantined.preferences = prefs.quarantined;
  }
  const ok = quarantined.goals.length === 0 && quarantined.preferences.length === 0;
  return { ok, error: ok ? null : 'malformed-additive-state', quarantined };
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
  if (input.introduction != null) {
    if (DASHBOARD_INTRO_STATES.includes(input.introduction)) preferences.introduction = input.introduction;
    else quarantined.push({ field: 'introduction', reason: 'invalid-introduction' });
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
  const goalField = normalizeStrengthGoalsField(next);
  const prefInput = next.settings?.ui?.dashboard ?? {};
  const prefResult = normalizeDashboardPreferences(prefInput);
  if (goalField.present) next.strengthGoals = goalField.goals;
  else delete next.strengthGoals;
  next.settings = isPlainObject(next.settings) ? next.settings : {};
  next.settings.ui = isPlainObject(next.settings.ui) ? next.settings.ui : {};
  next.settings.ui.dashboard = prefResult.preferences;
  return {
    ok: true,
    schemaVersion: CONTRACT_SCHEMA_VERSION,
    state: next,
    quarantined: { goals: goalField.quarantined, preferences: prefResult.quarantined },
    legacyPrGoals: clone(state.prGoals ?? {}),
  };
}

export function exportAdditivePayload(state, { includeLayout = false } = {}) {
  const goalField = normalizeStrengthGoalsField(state);
  const prefResult = normalizeDashboardPreferences(state?.settings?.ui?.dashboard ?? {});
  return JSON.stringify({
    contract: CONTRACT_ID,
    schemaVersion: CONTRACT_SCHEMA_VERSION,
    strengthGoals: goalField.present ? goalField.goals : [],
    ...(includeLayout === true ? { dashboardPreferences: prefResult.preferences } : {}),
    legacyPrGoals: isPlainObject(state?.prGoals) ? clone(state.prGoals) : {},
  });
}

function goalSemanticKey(goal) {
  return [goal.exercise, goal.type, goal.type === 'actual' ? goal.reps : '', Number(goal.weightKg).toFixed(2)].join('|');
}

function baseImportResult(base, mode, error = null) {
  const localGoals = normalizeStrengthGoalsField(base).goals;
  const localPrefs = normalizeDashboardPreferences(base?.settings?.ui?.dashboard ?? {}).preferences;
  const result = {
    ok: error == null,
    mode,
    state: base,
    conflicts: [],
    quarantined: { goals: [], preferences: [] },
    goals: {
      added: 0, replaced: 0, preserved: localGoals.length, rejected: 0, cleared: 0,
      before: localGoals.length, after: localGoals.length,
    },
    layout: {
      applied: false, preserved: true, rejected: false,
      reason: error ? 'import-rejected' : 'preserved',
      // Kept internal for callers that want to inspect the local layout without
      // mutating live state.
      local: localPrefs,
    },
    layoutApplied: false,
    layoutPreserved: true,
    layoutRejected: false,
    rollbackPerformed: false,
    saveFailed: false,
    requiresConfirmation: null,
  };
  if (error) result.error = error;
  return result;
}

function failImport(base, mode, error, extra = {}) {
  const out = baseImportResult(base, mode, error);
  Object.assign(out, extra);
  out.ok = false;
  out.error = error;
  return out;
}

function finalizeImportResult(result, base) {
  const layout = result.layout;
  result.layoutApplied = layout.applied === true;
  result.layoutPreserved = layout.preserved === true;
  result.layoutRejected = layout.rejected === true;
  result.state = result.state || base;
  result.rollbackPerformed = false;
  result.saveFailed = false;
  return result;
}

/**
 * Import/merge/restore additive payload into a state copy without touching
 * training history or rewriting legacy numeric prGoals.
 *
 * Structured result (always present, including rejected restores):
 *   goals    { added, replaced, preserved, rejected, cleared, before, after }
 *   conflicts [{ id?, field?, reason }]
 *   layout   { applied, preserved, rejected, reason }
 *   quarantined { goals[], preferences[] }
 *   rollbackPerformed / saveFailed (populated by the commit wrapper)
 *
 * Restore is fail-closed: malformed/partially invalid incoming goal data,
 * invalid incoming layout when layout restore is requested, or an empty goal
 * list without explicit confirmation leaves every byte of local state intact.
 * Merge keeps valid local entries and reports every rejected/conflicting row.
 * @param {string} rawPayload
 * @param {any} localState
 * @param {{ mode?: 'merge'|'restore', restoreLayout?: boolean, confirmClearGoals?: boolean }} [options]
 */
export function importAdditivePayload(rawPayload, localState, { mode = 'merge', restoreLayout = false, confirmClearGoals = false } = {}) {
  const effectiveMode = mode === 'restore' ? 'restore' : 'merge';
  const base = isPlainObject(localState) ? clone(localState) : null;
  if (!base) return failImport(null, effectiveMode, 'local-state-not-object');
  if (base.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
    return failImport(base, effectiveMode, 'unsupported-local-schema');
  }
  let payload;
  try { payload = JSON.parse(String(rawPayload)); }
  catch { return failImport(base, effectiveMode, 'invalid-json'); }
  if (!isPlainObject(payload) || payload.contract !== CONTRACT_ID) {
    return failImport(base, effectiveMode, 'invalid-contract');
  }
  if (payload.schemaVersion !== CONTRACT_SCHEMA_VERSION) {
    return failImport(base, effectiveMode, 'unsupported-payload-schema');
  }

  const conflicts = [];
  const quarantined = { goals: [], preferences: [] };
  const localGoalsResult = normalizeStrengthGoalsField(base);
  quarantined.goals.push(...localGoalsResult.quarantined.map((entry) => ({ ...entry, source: 'local' })));
  const localGoals = localGoalsResult.goals;

  const goalFieldPresent = Object.prototype.hasOwnProperty.call(payload, 'strengthGoals');
  if (goalFieldPresent && !Array.isArray(payload.strengthGoals)) {
    const reason = payload.strengthGoals === null ? 'goals-null'
      : payload.strengthGoals === undefined ? 'goals-missing' : 'goals-not-array';
    quarantined.goals.push({ source: 'payload', index: -1, reason });
    return failImport(base, effectiveMode, 'invalid-goal-data', {
      quarantined,
      goals: { ...baseImportResult(base, effectiveMode).goals, rejected: 1 },
      conflicts: [{ field: 'strengthGoals', reason }],
      reason,
    });
  }
  const incomingGoalsResult = goalFieldPresent
    ? normalizeStrengthGoals(payload.strengthGoals)
    : { goals: [], quarantined: [] };
  quarantined.goals.push(...incomingGoalsResult.quarantined.map((entry) => ({ ...entry, source: 'payload' })));
  const incomingGoals = incomingGoalsResult.goals;

  // Restore is a replacement operation. Any invalid incoming goal makes the
  // replacement ambiguous, so reject the whole restore before touching state.
  if (effectiveMode === 'restore' && goalFieldPresent && incomingGoalsResult.quarantined.length > 0) {
    return failImport(base, effectiveMode, 'invalid-goal-data', {
      quarantined,
      reason: incomingGoalsResult.quarantined[0].reason,
      goals: { ...baseImportResult(base, effectiveMode).goals, rejected: incomingGoalsResult.quarantined.length },
      conflicts: incomingGoalsResult.quarantined.map((entry) => ({ field: 'strengthGoals', reason: entry.reason, id: entry.id || null })),
    });
  }

  const summary = baseImportResult(base, effectiveMode);
  summary.conflicts = conflicts;
  summary.quarantined = quarantined;

  // Validate the incoming layout before any state is constructed so a repair
  // can never be reported as an applied layout.
  const prefsFieldPresent = Object.prototype.hasOwnProperty.call(payload, 'dashboardPreferences');
  const hasIncomingPrefs = isPlainObject(payload.dashboardPreferences);
  if (prefsFieldPresent && !hasIncomingPrefs) {
    quarantined.preferences.push({ source: 'payload', field: 'dashboardPreferences', reason: 'not-object' });
  }
  const incomingPrefsResult = hasIncomingPrefs
    ? normalizeDashboardPreferences(payload.dashboardPreferences)
    : { preferences: null, quarantined: [] };
  if (hasIncomingPrefs) {
    quarantined.preferences.push(...incomingPrefsResult.quarantined.map((entry) => ({ ...entry, source: 'payload' })));
  }

  if (effectiveMode === 'restore' && restoreLayout === true && prefsFieldPresent) {
    const invalidLayout = !hasIncomingPrefs || incomingPrefsResult.quarantined.length > 0;
    if (invalidLayout) {
      summary.ok = false;
      summary.error = 'invalid-layout-data';
      summary.layout = {
        applied: false, preserved: true, rejected: true, reason: 'invalid-incoming-layout',
        local: normalizeDashboardPreferences(base.settings?.ui?.dashboard ?? {}).preferences,
      };
      summary.goals.rejected = Math.max(summary.goals.rejected, incomingGoalsResult.quarantined.length);
      conflicts.push({ field: 'dashboardPreferences', reason: 'invalid-layout-data' });
      return finalizeImportResult(summary, base);
    }
  }

  // ── Goals ─────────────────────────────────────────────────────────────────
  if (effectiveMode === 'merge') {
    for (const entry of incomingGoalsResult.quarantined) {
      conflicts.push({ field: 'strengthGoals', reason: entry.reason, id: entry.id || null });
    }
  }
  let finalGoals;
  if (effectiveMode === 'restore' && goalFieldPresent) {
    if (incomingGoals.length === 0 && localGoals.length > 0 && confirmClearGoals !== true) {
      summary.ok = false;
      summary.error = 'clear-goals-confirmation-required';
      summary.requiresConfirmation = { type: 'clear-goals', count: localGoals.length };
      summary.goals.preserved = localGoals.length;
      return finalizeImportResult(summary, base);
    }
    finalGoals = incomingGoals;
    summary.goals.replaced = incomingGoals.length;
    summary.goals.preserved = 0;
    summary.goals.cleared = incomingGoals.length === 0 ? localGoals.length : 0;
  } else if (effectiveMode === 'restore') {
    // Older v24 payload without additive goals: keep local additive goals.
    finalGoals = localGoals;
    summary.goals.preserved = localGoals.length;
  } else {
    finalGoals = [...localGoals];
    const byId = new Map(finalGoals.map((goal) => [goal.id, goal]));
    const byIdentity = new Map();
    for (const goal of finalGoals) {
      const key = goalSemanticKey(goal);
      if (!byIdentity.has(key)) byIdentity.set(key, goal.id);
    }
    summary.goals.rejected += incomingGoalsResult.quarantined.length;
    for (const incoming of incomingGoals) {
      const existing = byId.get(incoming.id);
      if (existing) {
        if (JSON.stringify(existing) !== JSON.stringify(incoming)) {
          conflicts.push({ id: incoming.id, reason: 'goal-id-conflict-local-preserved' });
          summary.goals.rejected += 1;
        }
        continue;
      }
      const identity = goalSemanticKey(incoming);
      const identityHit = byIdentity.get(identity);
      if (identityHit) {
        conflicts.push({ id: incoming.id, field: 'strengthGoals', reason: 'goal-identity-conflict-local-preserved', existingId: identityHit });
        summary.goals.rejected += 1;
        continue;
      }
      if (finalGoals.length >= MAX_STRENGTH_GOALS) {
        quarantined.goals.push({ source: 'payload', id: incoming.id, reason: 'limit-exceeded' });
        conflicts.push({ id: incoming.id, field: 'strengthGoals', reason: 'goal-limit-local-preserved' });
        summary.goals.rejected += 1;
        continue;
      }
      byId.set(incoming.id, incoming);
      byIdentity.set(identity, incoming.id);
      finalGoals.push(incoming);
      summary.goals.added += 1;
    }
    summary.goals.preserved = localGoals.length;
  }
  summary.goals.before = localGoals.length;
  summary.goals.after = finalGoals.length;

  // ── Layout (device-local) ─────────────────────────────────────────────────
  const localPrefs = normalizeDashboardPreferences(base.settings?.ui?.dashboard ?? {});
  quarantined.preferences.push(...localPrefs.quarantined.map((entry) => ({ ...entry, source: 'local' })));
  let nextPrefs = localPrefs.preferences;
  if (effectiveMode === 'restore' && restoreLayout === true) {
    if (!prefsFieldPresent) {
      summary.layout = { applied: false, preserved: true, rejected: false, reason: 'layout-not-in-payload', local: localPrefs.preferences };
    } else if (!hasIncomingPrefs || incomingPrefsResult.quarantined.length > 0) {
      summary.layout = { applied: false, preserved: true, rejected: true, reason: 'invalid-incoming-layout', local: localPrefs.preferences };
    } else {
      nextPrefs = incomingPrefsResult.preferences;
      summary.layout = { applied: true, preserved: false, rejected: false, reason: 'incoming-layout-applied', local: localPrefs.preferences };
    }
  } else if (hasIncomingPrefs || prefsFieldPresent) {
    const invalid = prefsFieldPresent && (!hasIncomingPrefs || incomingPrefsResult.quarantined.length > 0);
    summary.layout = {
      applied: false, preserved: true, rejected: invalid,
      reason: invalid ? 'invalid-incoming-layout'
        : effectiveMode === 'merge' ? 'device-local-layout-preserved' : 'restore-layout-not-requested',
      local: localPrefs.preferences,
    };
    if (!invalid) conflicts.push({ field: 'dashboardPreferences', reason: 'device-local-local-preserved' });
    else conflicts.push({ field: 'dashboardPreferences', reason: 'invalid-incoming-layout-preserved-local' });
  } else {
    summary.layout = {
      applied: false, preserved: true, rejected: false,
      reason: effectiveMode === 'restore' && restoreLayout === true ? 'layout-not-in-payload' : 'no-incoming-layout',
      local: localPrefs.preferences,
    };
  }

  // ── Construct the validated state (never mutate caller input) ─────────────
  const next = clone(base);
  next.strengthGoals = finalGoals;
  next.settings = isPlainObject(next.settings) ? next.settings : {};
  next.settings.ui = isPlainObject(next.settings.ui) ? next.settings.ui : {};
  next.settings.ui.dashboard = clone(nextPrefs);

  // Legacy numeric prGoals: never rewritten or re-typed. Local keys win; valid
  // missing numeric targets from the payload are filled; invalid incoming
  // values are reported and ignored while existing legacy values stay verbatim.
  const localLegacy = isPlainObject(next.prGoals) ? clone(next.prGoals) : {};
  const rawIncomingLegacy = payload.legacyPrGoals;
  let incomingLegacy = {};
  if (rawIncomingLegacy != null && !isPlainObject(rawIncomingLegacy)) {
    conflicts.push({ field: 'prGoals', reason: 'legacy-prGoals-not-object-ignored' });
  } else if (isPlainObject(rawIncomingLegacy)) {
    incomingLegacy = clone(rawIncomingLegacy);
  }
  for (const [lift, value] of Object.entries(incomingLegacy)) {
    if (Object.prototype.hasOwnProperty.call(localLegacy, lift)) {
      if (localLegacy[lift] !== value) conflicts.push({ field: `prGoals.${lift}`, reason: 'legacy-local-preserved' });
    } else {
      const numeric = Number(value);
      if (typeof value === 'number' && Number.isFinite(numeric) && numeric > 0) localLegacy[lift] = value;
      else conflicts.push({ field: `prGoals.${lift}`, reason: 'legacy-invalid-ignored' });
    }
  }
  next.prGoals = localLegacy;

  summary.ok = true;
  summary.state = next;
  delete summary.layout.local;
  return finalizeImportResult(summary, base);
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
    const additive = validateAdditiveStateFields(parsed);
    if (!additive.ok) {
      const reason = additive.quarantined.goals[0]?.reason
        || additive.quarantined.preferences[0]?.reason
        || additive.error;
      return { ok: false, error: 'invalid-additive-snapshot', reason, state: null, quarantined: additive.quarantined };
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
  if (normalized.quarantined.goals.length || normalized.quarantined.preferences.length) {
    return { ok: false, error: 'malformed-additive-state', serialized: null, state: null, quarantined: normalized.quarantined };
  }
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
    // A recovery mirror is an exact same-device snapshot. If its additive
    // payload is malformed/quarantined, fail closed to the fallback rather than
    // silently rewriting goals or preferences during recovery.
    if (normalized.quarantined.goals.length || normalized.quarantined.preferences.length) {
      const reason = normalized.quarantined.goals[0]?.reason || normalized.quarantined.preferences[0]?.reason || null;
      return { ok: false, error: 'malformed-additive-mirror', reason, state: fallbackState, quarantined: normalized.quarantined };
    }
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
