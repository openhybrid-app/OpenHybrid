// @ts-check
// =============================================================================
// STATE MIGRATIONS (js/state/migrations.js)
//
// Versioned, ordered upgrades for the persisted appState blob. Before this
// existed, schema changes were a hand-maintained list of `if (!state.x)`
// backfills with no version stamp, so there was no safe way to transform
// existing data (only add missing keys). This adds:
//
//   • CURRENT_SCHEMA_VERSION — bump when you add a migration.
//   • MIGRATIONS[i] upgrades state FROM version i TO version i+1.
//   • migrateState(state) runs every pending migration as an isolated
//     transaction. A step is cloned, executed, stamped, and validated before
//     it replaces the last-good state. A failure stops immediately and leaves
//     the failed step's input recoverable for a safe retry.
//
// Legacy data (no schemaVersion) is treated as version 0.
// Pure module — no DOM, unit-tested in tests/state_migrations.test.js.
// =============================================================================

import { isInternalLiftId, UNKNOWN_LIFT_NAME } from './lift-id.js';
import { startOfProgramWeek } from '../dates.js';
import { convertStoredWeights } from '../metrics/weight-unit.js';
import { normalizeHomePreviewPreference, normalizeUi } from '../ui/customize.js';
import { reportHandledError } from '../monitoring/report-error.js';
import { hasRunData, migrateLegacyRunSessions } from './run-sessions.js';
import { normalizeSex } from '../profile/sex.js';
import { defaultGarminState } from '../health/garmin-model.js';
import { normalizeTrainingMaxes } from '../progression/training-max-store.js';
import { validateProgramPrescriptionPlan, normalizeProgramPrescriptionPlan } from '../prescription/model.js';

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// A set counts as real, keepable history once it's completed or carries an
// entered weight (mirrors state.liftHasLoggedData). Prescribed-but-untouched
// rows seed w:'' with only a rep target and must never block a merge.
function hasLoggedSets(sets) {
  return Array.isArray(sets) && sets.some(s =>
    s && (s.c === true || s.c === 'true' || s.c === 'on' || s.c === 1 ||
          (s.w !== '' && s.w != null)));
}

// Return `base`, or the first `base N` that isn't already a key of `obj`, so a
// recovered/unknown entry never silently overwrites an existing one.
function uniqueKey(obj, base) {
  if (!(base in obj)) return base;
  let i = 2;
  while (`${base} ${i}` in obj) i++;
  return `${base} ${i}`;
}

// Place an id-keyed set array under its resolved display `name`, merging safely
// with any entry already stored under that name. Returns the final key used.
//   • name free                         → straight rename.
//   • collision, id has history & name empty (fresh prescription) → history wins.
//   • collision, id has no history (empty stub)                    → drop the stub.
//   • collision, BOTH carry history      → never lose data: keep the existing
//     entry and retain the id-keyed history under a distinct, honest key.
function placeSets(dayLifts, name, sets, isUnresolved) {
  const existing = dayLifts[name];
  if (!Array.isArray(existing)) { dayLifts[name] = sets; return name; }
  if (existing === sets) return name;

  const sLogged = hasLoggedSets(sets);
  const eLogged = hasLoggedSets(existing);
  if (sLogged && !eLogged) { dayLifts[name] = sets; return name; }
  if (!sLogged) return name;

  const label = isUnresolved ? name : `${name} (recovered)`;
  const key = uniqueKey(dayLifts, label);
  dayLifts[key] = sets;
  return key;
}

// Append-only. Never renumber or reorder existing entries.
/** @type {Array<(state: any) => void>} */
const MIGRATIONS = [
  // v0 → v1: drop corrupt pre-id-map week objects that stored a day's lifts as
  // a bare array instead of a { liftKey: sets[] } map. They can't be rendered
  // and break tonnage/PR maths, so they were already being deleted ad-hoc on
  // every load — now it's a one-time, versioned step.
  (state) => {
    if (!state.weeks) return;
    for (const wk of Object.keys(state.weeks)) {
      const wd = state.weeks[wk];
      if (!wd || !wd.lifts) continue;
      const isLegacy = DAY_KEYS.some(d => Array.isArray(wd.lifts[d]));
      if (isLegacy) delete state.weeks[wk];
    }
  },

  // v1 → v2: repair orphaned lift-identity keys. The removed "lift identity"
  // subsystem stored logged sets under generated ids (`lift_<base36>`) resolved
  // to a display name via `liftNames`/`liftIdMap`. Deleting the subsystem left
  // those id-keyed set arrays in place, so the raw id renders as the exercise
  // name and the completed sets leak into the day's workout as phantom "DONE"
  // rows. Here we rename each id key back to its real exercise name (still
  // recoverable from the persisted maps), merging with any existing name-keyed
  // entry without losing logged history; unresolvable ids fall back to an honest
  // "Unknown exercise" rather than the raw id or a silent delete. liftOrder and
  // liftMeta references are re-pointed, and derived exerciseStats id keys are
  // dropped (they recompute from the now-clean week data). Idempotent: a second
  // run finds no id-shaped keys.
  (state) => {
    const weeks = state.weeks;
    if (!weeks || typeof weeks !== 'object') return;

    // id -> display name, from the still-persisted legacy maps.
    const idToName = (state.liftNames && typeof state.liftNames === 'object') ? state.liftNames : {};
    const nameToId = (state.liftIdMap && typeof state.liftIdMap === 'object') ? state.liftIdMap : {};
    const idFromNameMap = {};
    for (const nm of Object.keys(nameToId)) {
      const id = nameToId[nm];
      if (typeof id === 'string' && !(id in idFromNameMap)) idFromNameMap[id] = nm;
    }
    const resolve = (id) => {
      const a = idToName[id];
      if (typeof a === 'string' && a.trim()) return a.trim();
      const b = idFromNameMap[id];
      if (typeof b === 'string' && b.trim()) return b.trim();
      return null;
    };

    let repaired = 0;
    let unresolved = 0;
    const touchedDays = [];

    for (const wk of Object.keys(weeks)) {
      const week = weeks[wk];
      if (!week || !week.lifts || typeof week.lifts !== 'object') continue;

      for (const day of Object.keys(week.lifts)) {
        const dayLifts = week.lifts[day];
        if (!dayLifts || typeof dayLifts !== 'object' || Array.isArray(dayLifts)) continue;

        const ids = Object.keys(dayLifts).filter(isInternalLiftId);
        if (ids.length === 0) continue;

        const remap = {}; // oldId -> finalKey (or null if the value was dropped)
        for (const id of ids) {
          const sets = dayLifts[id];
          // A non-array value under an id key is malformed leftover, not history.
          if (!Array.isArray(sets)) { delete dayLifts[id]; remap[id] = null; repaired++; continue; }

          let name = resolve(id);
          const isUnresolved = !name;
          if (isUnresolved) { name = UNKNOWN_LIFT_NAME; unresolved++; }

          const finalKey = placeSets(dayLifts, name, sets, isUnresolved);
          if (finalKey !== id) delete dayLifts[id];
          remap[id] = finalKey;
          repaired++;
        }

        // Re-point per-exercise meta (superset grouping) from ids to real names.
        const meta = week.liftMeta && week.liftMeta[day];
        if (meta && typeof meta === 'object') {
          for (const id of Object.keys(remap)) {
            if (meta[id] === undefined) continue;
            const finalKey = remap[id];
            if (finalKey && finalKey !== id && meta[finalKey] === undefined) meta[finalKey] = meta[id];
            if (finalKey !== id) delete meta[id];
          }
        }

        // Rebuild explicit display order against the live keys: map ids to their
        // final names, drop entries that no longer exist, de-dupe, then append
        // any keys the order didn't mention (recovered/unknown entries).
        if (week.liftOrder && Array.isArray(week.liftOrder[day])) {
          const seen = new Set();
          const newOrder = [];
          for (const entry of week.liftOrder[day]) {
            const mapped = (entry in remap) ? remap[entry] : entry;
            if (!mapped || !Array.isArray(dayLifts[mapped]) || seen.has(mapped)) continue;
            seen.add(mapped); newOrder.push(mapped);
          }
          for (const k of Object.keys(dayLifts)) {
            if (Array.isArray(dayLifts[k]) && !seen.has(k)) { seen.add(k); newOrder.push(k); }
          }
          week.liftOrder[day] = newOrder;
        }

        touchedDays.push(`${wk}/${day}`);
      }
    }

    // Derived per-exercise stats are keyed by display name; drop any id-keyed
    // leftovers (they recompute from the repaired week data on next load).
    if (state.exerciseStats && typeof state.exerciseStats === 'object') {
      for (const key of Object.keys(state.exerciseStats)) {
        if (!isInternalLiftId(key)) continue;
        const name = resolve(key);
        if (name && !state.exerciseStats[name]) state.exerciseStats[name] = state.exerciseStats[key];
        delete state.exerciseStats[key];
      }
    }

    // Observable, but not per-record spam and never carrying set contents or raw
    // ids: one summary when a repair actually happened. Visible in dev/CI,
    // scrubbed telemetry in production.
    if (repaired > 0) {
      reportHandledError('migration:v2-lift-id-repair', {
        message: 'Repaired legacy lift-identity-keyed workout entries',
        repaired, unresolved, days: touchedDays.length,
      });
    }
  },

  // v2 → v3: introduce PROGRAM ACTIVATION IDENTITY. Before this, logged training
  // was keyed only by program-week number + weekday, so switching programs reused
  // the previous program's week slots and its completed lifts leaked into the new
  // workout. Existing users have weeks with no owner. Here we adopt all current
  // weeks into ONE legacy activation for the active program and stamp it as the
  // active run, so today's data stays exactly where it is (no archival, no leak)
  // and only a FUTURE program switch begins a new, isolated run. Idempotent: a
  // state that already carries an activeActivationId is repaired in place when
  // its activation record or a week stamp is missing.
  (state) => {
    const legacyId = state.activeActivationId || `act_legacy_${Date.now().toString(36)}`;
    state.activeActivationId = legacyId;
    if (!Array.isArray(state.activations)) state.activations = [];
    if (!state.activations.some((activation) => activation?.id === legacyId)) {
      state.activations.push({
        id: legacyId,
        programId: state.activeProgramId || null,
        startWeek: Math.max(1, parseInt(String(state.currentWeek), 10) || 1),
        startedAt: new Date().toISOString(),
        legacy: true,
      });
    }
    let stamped = 0;
    const weeks = state.weeks;
    if (weeks && typeof weeks === 'object') {
      for (const wk of Object.keys(weeks)) {
        const week = weeks[wk];
        if (!week || typeof week !== 'object') continue;
        if (week.activationId) continue; // an archived key or already-owned slot
        week.activationId = legacyId;
        week.programId = state.activeProgramId || week.programId || null;
        stamped++;
      }
    }
    if (stamped > 0) {
      reportHandledError('migration:v3-activation-identity', {
        message: 'Adopted existing weeks into a legacy program activation',
        weeksStamped: stamped,
      });
    }
  },

  // v3 → v4: give every stored run a stable SESSION identity without changing
  // the legacy cockpit shape. The original `runs[day]` object is preserved as
  // the editable projection; canonical appendable history lives alongside it
  // in `runSessions[day]`. Empty scaffolding becomes an empty list, never a fake
  // session. Deterministic ids make the migration idempotent and export-safe.
  (state) => {
    const migrated = migrateLegacyRunSessions(state, DAY_KEYS);
    if (migrated > 0) {
      reportHandledError('migration:v4-run-session-identity', {
        message: 'Adopted legacy run slots into stable run sessions',
        sessionsMigrated: migrated,
      });
    }
  },

  // v4 → v5: resistance-band load is a fixed product convention, not a user
  // preference. An earlier settings screen allowed the nominal kg values to be
  // edited; that control has since been retired, but its old values can remain
  // in local state forever and make assisted-load calculations wrong.
  // Canonicalise every existing account to Light 10 kg, Medium 20 kg, Heavy
  // 30 kg. Logged sets keep their band identity and workout history untouched.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    state.settings.bandWeights = { L: 10, M: 20, H: 30 };
  },

  // v5 → v6: seed an equipment profile from the existing kit. The profile is
  // the source of truth from here on; `settings.equipment` and
  // `settings.bandWeights` stay as the active profile's projection so every
  // existing caller keeps working. One profile means no visible change until
  // the athlete adds a second location.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    const settings = state.settings;
    const keys = ['barbell', 'rack', 'dumbbells', 'cables', 'pullupBar', 'bands', 'kettlebells', 'ezBar', 'treadmill'];
    const core = new Set(['barbell', 'rack', 'dumbbells', 'cables', 'pullupBar']);
    const sourceEquipment = settings.equipment && typeof settings.equipment === 'object' ? settings.equipment : {};
    const sourceBands = settings.bandWeights && typeof settings.bandWeights === 'object' ? settings.bandWeights : {};
    /** @type {Record<string, boolean>} */
    const equipment = {};
    for (const key of keys) {
      equipment[key] = sourceEquipment[key] == null ? core.has(key) : !!sourceEquipment[key];
    }
    const band = (value, fallback) => {
      const n = parseFloat(value);
      return Number.isFinite(n) && n >= 0 ? n : fallback;
    };
    const bandWeights = { L: band(sourceBands.L, 10), M: band(sourceBands.M, 20), H: band(sourceBands.H, 30) };

    if (!Array.isArray(settings.equipmentProfiles) || settings.equipmentProfiles.length === 0) {
      settings.equipmentProfiles = [{
        id: 'eqp_default',
        name: 'My gym',
        equipment,
        bandWeights,
      }];
    }
    const profiles = settings.equipmentProfiles;
    if (!profiles.some((profile) => profile && profile.id === settings.activeEquipmentProfileId)) {
      settings.activeEquipmentProfileId = profiles[0]?.id || 'eqp_default';
    }
  },

  // v6 → v7: equipment inventory shape. Plate counts are optional (absent =
  // unlimited), so existing profiles keep their current plate math exactly;
  // dumbbell ladders and machine stacks start empty (current increment-based
  // behaviour). The gain is a stable place to persist the inventory the next
  // Settings edits write.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    const profiles = Array.isArray(state.settings.equipmentProfiles)
      ? state.settings.equipmentProfiles
      : [];
    for (const profile of profiles) {
      if (!profile || typeof profile !== 'object') continue;
      if (!profile.dumbbells || typeof profile.dumbbells !== 'object' || Array.isArray(profile.dumbbells)) {
        profile.dumbbells = { kg: [], lb: [] };
      }
      if (!profile.machineStacks || typeof profile.machineStacks !== 'object' || Array.isArray(profile.machineStacks)) {
        profile.machineStacks = {};
      }
      if (profile.plateSetup && typeof profile.plateSetup === 'object') {
        for (const unit of ['kg', 'lb']) {
          const setup = profile.plateSetup[unit];
          if (setup && typeof setup === 'object' && (!setup.counts || typeof setup.counts !== 'object' || Array.isArray(setup.counts))) {
            setup.counts = {};
          }
        }
      }
    }
  },
  // v7 → v8: optional body-weight goal and weekly-rate corridor. Absent values
  // mean "not set"; the graph and rate verdict stay out of the way until the
  // athlete chooses a target.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    if (!('targetWeight' in state.settings)) state.settings.targetWeight = null;
    if (!('rateGoal' in state.settings)) state.settings.rateGoal = null;
  },
  // v8 → v9: the warm-up ramp is opt-in. Existing sessions must not suddenly
  // gain warm-up rows when the app updates.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    if (state.settings.autoWarmupRamp == null) state.settings.autoWarmupRamp = false;
  },
  // v9 → v10: icon-derived default palette. Existing Light/System choices are
  // untouched; dark profiles get the new Midnight surfaces by default.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    if (!('palette' in state.settings)) state.settings.palette = 'midnight';
  },
  // v10 → v11: program slots are Monday-indexed. Older builds stored the
  // activation day (often Friday) as weekStartedAt, so "Monday 20 Nov" could be
  // highlighted on Friday 20 Nov. Normalise the anchor to that week's Monday.
  (state) => {
    if (!state.weekStartedAt) return;
    const anchor = startOfProgramWeek(state.weekStartedAt);
    if (anchor) state.weekStartedAt = anchor;
  },
  // v11 → v12: Home/Progress card preferences. Existing users see every card;
  // hiding is opt-in and never removes data.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    state.settings.ui = normalizeUi(state.settings.ui);
  },
  // v12 → v13: body measurements are additive and stored in centimetres. The
  // display unit follows the athlete's existing kg/lb choice until they change
  // it; nothing is written back in inches.
  (state) => {
    if (!Array.isArray(state.bodyMeasurements)) state.bodyMeasurements = [];
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    if (state.settings.measurementUnit !== 'cm' && state.settings.measurementUnit !== 'in') {
      state.settings.measurementUnit = state.settings.weightUnit === 'lbs' ? 'in' : 'cm';
    }
  },
  // v13 → v14: routines are reusable SESSION TEMPLATES and live in their own root
  // arrays. They are not programs, so they never enter `customPrograms` and
  // every existing program, week and logged set is untouched. Both arrays are
  // seeded (and repaired if a snapshot carried a non-array) so readers can rely
  // on `.length` without guarding.
  (state) => {
    if (!Array.isArray(state.routines)) state.routines = [];
    if (!Array.isArray(state.libraryFolders)) state.libraryFolders = [];
  },
  // v14 → v15: hybrid training is on for everyone who already has the app.
  // It only controls hybrid-only Home surfaces; the Running/Fasting/Health/
  // Recovery modules keep their own stored choices.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    if (state.settings.hybridTraining == null) state.settings.hybridTraining = true;
  },

  // v15 → v16: progress-photo METADATA. The image bytes live in IndexedDB
  // (`photos` store) and never in this blob — a base64 photo in localStorage
  // would blow the quota and slow every save. This step only guarantees the
  // array exists, so a render can never crash on a missing list.
  (state) => {
    if (!Array.isArray(state.progressPhotos)) state.progressPhotos = [];
  },

  // v16 → v17: optional Profile fields. They are additive and null by default;
  // no current calculation fabricates a value from them.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) state.settings = {};
    if (!('heightCm' in state.settings)) state.settings.heightCm = null;
    if (!('birthDate' in state.settings)) state.settings.birthDate = null;
    if (!('sex' in state.settings)) state.settings.sex = null;
    if (!('trainingStartDate' in state.settings)) state.settings.trainingStartDate = null;
  },

  // v17 → v18: CANONICAL WEIGHT STORAGE (ST6). From here on every stored weight
  // is kilograms and `settings.weightUnit` is a DISPLAY preference only — a
  // unit change rewrites nothing.
  //
  // An existing lbs state is converted EXACTLY once (no rounding, so the stored
  // kilogram value is the athlete's real mass and a display round-trip cannot
  // drift). `unitBasis` records what the store is in, so this step is
  // idempotent and restoring an older backup upgrades it safely.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    if (state.unitBasis === 'kg') return;
    const display = state.settings.weightUnit === 'lbs' ? 'lbs' : 'kg';
    if (display === 'lbs') convertStoredWeights(state, 'lbs', 'kg', { exact: true });
    // The athlete's chosen unit is preserved — it now only decides display.
    state.settings.weightUnit = display;
    state.unitBasis = 'kg';
  },

  // v18 → v19: mandatory Sex selection. Only canonical `male`/`female` are
  // valid completed-profile values. Missing/null/legacy (`other`,
  // `prefer_not_to_say`) and any other value become unresolved null so the
  // mandatory prompt asks for an explicit choice; no value is ever invented.
  (state) => {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      state.settings = {};
    }
    state.settings.sex = normalizeSex(state.settings.sex);
  },
  // v19 → v20: versioned workout calculation snapshots. A legacy set keeps
  // every stored field and its original calculation. Import validation owns
  // the optional new fields at the file boundary.
  () => {},
  // v20 → v21: activity history metadata (custom workout titles, FIT recording
  // links/uploads and user activity-type overrides). Purely additive: existing
  // weeks, runs, sets, routes and photos are never rewritten. Import validation
  // owns sanitising each entry at the file boundary.
  (state) => {
    if (!state.activityTitles || typeof state.activityTitles !== 'object' || Array.isArray(state.activityTitles)) {
      state.activityTitles = {};
    }
    if (!state.activityRecordings || typeof state.activityRecordings !== 'object' || Array.isArray(state.activityRecordings)) {
      state.activityRecordings = {};
    }
    if (!state.activityTypeOverrides || typeof state.activityTypeOverrides !== 'object' || Array.isArray(state.activityTypeOverrides)) {
      state.activityTypeOverrides = {};
    }
  },
  // v21 → v22: additive Garmin Connect Personal API provider store. Credentials
  // NEVER live in appState — only bounded daily health summaries, per-field
  // status and provider activity matching metadata. Existing weeks, runs, sets,
  // Health Connect rows, routes and photos are untouched.
  (state) => {
    if (!state.garmin || typeof state.garmin !== 'object' || Array.isArray(state.garmin)) {
      state.garmin = defaultGarminState();
    }
  },
  // v22 → v23: additive Plans 3.0 scheduling/versioning roots. Existing moves,
  // weeks, programs and history are untouched; missing maps are created empty
  // and non-object legacy values are repaired to empty maps.
  (state) => {
    const isObj = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
    if (!isObj(state.weekScheduleMeta)) state.weekScheduleMeta = {};
    if (!isObj(state.weekScheduleExtras)) state.weekScheduleExtras = {};
    if (!isObj(state.planRevisions)) state.planRevisions = {};
    if (!Array.isArray(state.manualActivities)) state.manualActivities = [];
    if (!isObj(state.plannedActivityLinks)) state.plannedActivityLinks = {};
    if (Array.isArray(state.customPrograms)) {
      for (const program of state.customPrograms) {
        if (!isObj(program)) continue;
        if (program.weekOverrides != null && !isObj(program.weekOverrides)) delete program.weekOverrides;
      }
    }
  },
  // v23 → v24: add the canonical training-max store and validate any canonical
  // v2 prescription plans already present. Historical weeks, archived weeks,
  // logged sets, PRs, e1RM, routes, photos, health data and plans that were not
  // deliberately upgraded stay byte-identical. No session/snapshot data is
  // invented for old weeks; new fields are written only by new user actions.
  (state) => {
    const isObj = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
    let tmCounter = 0;
    const tmFactory = (prefix) => `${prefix}_v24mig_${(tmCounter += 1).toString(36)}`;
    const tm = normalizeTrainingMaxes(state.trainingMaxes, { idFactory: tmFactory, timestamp: 0 });
    state.trainingMaxes = tm.records;
    if (tm.dropped.length || tm.repaired.length) {
      reportHandledError('migration:v24-training-max-repair', {
        message: 'Repaired training-max records during schema v24 upgrade',
        kept: tm.records.length,
        dropped: tm.dropped.length,
        repaired: tm.repaired.length,
      });
    }
    if (state.trainingMaxesTrash == null) delete state.trainingMaxesTrash;
    if (Array.isArray(state.customPrograms)) {
      for (const program of state.customPrograms) {
        if (!isObj(program) || !isObj(program.prescriptionPlan)) continue;
        if (program.prescriptionPlan.version !== 2) {
          reportHandledError('migration:v24-plan-dropped', { message: 'Dropped unsupported prescription plan version' });
          delete program.prescriptionPlan;
          continue;
        }
        const check = validateProgramPrescriptionPlan(program.prescriptionPlan);
        if (!check.ok) {
          reportHandledError('migration:v24-plan-dropped', {
            message: 'Dropped invalid canonical prescription plan; legacy fields remain',
            errors: check.errors?.length || 0,
          });
          delete program.prescriptionPlan;
          continue;
        }
        const normalized = normalizeProgramPrescriptionPlan(program.prescriptionPlan, {
          idFactory: (prefix) => `${prefix}_v24mig_${(++tmCounter).toString(36)}`,
        });
        if (normalized.ok) program.prescriptionPlan = normalized.plan;
      }
    }
  },

];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS.length; // 24

/** Error raised when a state upgrade cannot safely commit. */
export class StateMigrationError extends Error {
  /**
   * @param {number} fromVersion
   * @param {number} toVersion
   * @param {unknown} cause
   */
  constructor(fromVersion, toVersion, cause) {
    const detail = cause instanceof Error ? cause.message : String(cause || 'Unknown migration failure');
    super(`State migration v${fromVersion} → v${toVersion} failed: ${detail}`);
    this.name = 'StateMigrationError';
    this.fromVersion = fromVersion;
    this.toVersion = toVersion;
    this.cause = cause;
  }
}

/** @param {unknown} error */
export function isStateMigrationError(error) {
  return error instanceof StateMigrationError;
}

function cloneState(state) {
  // Persisted app state is a JSON blob. Using its actual serialization boundary
  // here also rejects values that could not be recovered after a reload.
  return JSON.parse(JSON.stringify(state));
}

function replaceState(target, candidate) {
  for (const key of Object.keys(target)) delete target[key];
  // Define own properties instead of assigning: a JSON payload can carry an own
  // `__proto__` key, and `Object.assign`/`target[key] = value` would hit the
  // prototype setter and give the live state an attacker-chosen prototype.
  for (const key of Object.keys(candidate)) {
    Object.defineProperty(target, key, {
      value: candidate[key], writable: true, enumerable: true, configurable: true,
    });
  }
}

function assertObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
}

/** Validate the invariants introduced by one completed schema version. */
function validateStep(state, version) {
  assertObject(state, 'State');
  if (state.schemaVersion !== version) {
    throw new Error(`Expected schemaVersion ${version}`);
  }
  if (state.weeks !== undefined) assertObject(state.weeks, 'weeks');

  if (version === 1) {
    for (const week of Object.values(state.weeks || {})) {
      if (!week || typeof week !== 'object' || !week.lifts) continue;
      if (DAY_KEYS.some((day) => Array.isArray(week.lifts[day]))) {
        throw new Error('Legacy array-shaped lift data remains');
      }
    }
  }

  if (version === 2) {
    for (const week of Object.values(state.weeks || {})) {
      if (!week || typeof week !== 'object' || !week.lifts) continue;
      for (const dayLifts of Object.values(week.lifts)) {
        if (!dayLifts || typeof dayLifts !== 'object' || Array.isArray(dayLifts)) continue;
        if (Object.keys(dayLifts).some(isInternalLiftId)) {
          throw new Error('Internal lift identity remains in workout history');
        }
      }
    }
    if (state.exerciseStats && Object.keys(state.exerciseStats).some(isInternalLiftId)) {
      throw new Error('Internal lift identity remains in exercise stats');
    }
  }

  if (version === 3) {
    if (!state.activeActivationId || typeof state.activeActivationId !== 'string') {
      throw new Error('Active program activation identity is missing');
    }
    if (!Array.isArray(state.activations) ||
        !state.activations.some((activation) => activation?.id === state.activeActivationId)) {
      throw new Error('Active program activation record is missing');
    }
    for (const week of Object.values(state.weeks || {})) {
      if (!week || typeof week !== 'object') continue;
      if (!week.activationId || typeof week.activationId !== 'string') {
        throw new Error('Workout week activation identity is missing');
      }
    }
  }

  if (version === 4) {
    for (const week of Object.values(state.weeks || {})) {
      if (!week || typeof week !== 'object') continue;
      assertObject(week.runSessions, 'week.runSessions');
      for (const day of DAY_KEYS) {
        const sessions = week.runSessions[day];
        if (!Array.isArray(sessions)) throw new Error(`runSessions.${day} must be an array`);
        const realSessions = sessions.filter(hasRunData);
        if (realSessions.some((session) =>
            (!session.sessionId || typeof session.sessionId !== 'string'))) {
          throw new Error(`runSessions.${day} contains a session without identity`);
        }
        const ids = realSessions.map((session) => session.sessionId);
        if (new Set(ids).size !== ids.length) {
          throw new Error(`runSessions.${day} contains duplicate identities`);
        }
        if (hasRunData(week.runs?.[day]) && realSessions.length === 0) {
          throw new Error(`Legacy run data for ${day} was not adopted`);
        }
      }
    }
  }

  if (version === 5) {
    const bands = state.settings?.bandWeights;
    if (!bands || bands.L !== 10 || bands.M !== 20 || bands.H !== 30) {
      throw new Error('Resistance-band weights are not canonical');
    }
  }

  if (version === 16) {
    if (!Array.isArray(state.progressPhotos)) throw new Error('Progress photos must be an array');
  }

  if (version === 14) {
    if (!Array.isArray(state.routines)) throw new Error('Routine library must be an array');
    if (!Array.isArray(state.libraryFolders)) throw new Error('Routine folders must be an array');
  }

  if (version === 19) {
    if (!state.settings || typeof state.settings !== 'object' || Array.isArray(state.settings)) {
      throw new Error('Settings must be an object');
    }
    if (state.settings.sex !== null && state.settings.sex !== 'male' && state.settings.sex !== 'female') {
      throw new Error('Sex must be canonical male, female or unresolved null');
    }
  }

  if (version === 22) {
    if (!state.garmin || typeof state.garmin !== 'object' || Array.isArray(state.garmin)) {
      throw new Error('Garmin provider state must be an object');
    }
  }

  if (version === 23) {
    for (const key of ['weekScheduleMeta', 'weekScheduleExtras', 'planRevisions', 'plannedActivityLinks']) {
      if (!state[key] || typeof state[key] !== 'object' || Array.isArray(state[key])) {
        throw new Error(`${key} must be an object`);
      }
    }
    if (!Array.isArray(state.manualActivities)) throw new Error('manualActivities must be an array');
  }

  if (version === 24) {
    if (!Array.isArray(state.trainingMaxes)) throw new Error('trainingMaxes must be an array');
    for (const week of Object.values(state.weeks || {})) {
      if (!week || typeof week !== 'object') continue;
      for (const key of ['sessions', 'sessionSnapshots', 'sessionOverrides', 'sessionContexts']) {
        if (week[key] != null && (typeof week[key] !== 'object' || Array.isArray(week[key]))) {
          throw new Error(`week.${key} must be an occurrence-keyed object`);
        }
      }
      if (week.sessionSnapshots && typeof week.sessionSnapshots === 'object') {
        for (const [sessionId, snapshot] of Object.entries(week.sessionSnapshots)) {
          if (!snapshot || typeof snapshot !== 'object' || snapshot.sessionOccurrenceId !== sessionId) {
            throw new Error('session snapshot must be keyed by its own sessionOccurrenceId');
          }
        }
      }
      if (week.sessions && typeof week.sessions === 'object') {
        for (const [sessionId, session] of Object.entries(week.sessions)) {
          if (!session || typeof session !== 'object' || session.sessionOccurrenceId !== sessionId) {
            throw new Error('session must be keyed by its own sessionOccurrenceId');
          }
        }
      }
    }
  }
}

/**
 * Keep the pre-migration bytes beside the live blob. A failed or surprising
 * upgrade must leave the user's original document recoverable; this is the
 * migration counterpart of the import backup.
 * @param {Storage|null|undefined} storage
 * @param {string} storageKey
 * @param {string|null|undefined} raw
 */
export function snapshotBeforeMigration(storage, storageKey, raw) {
  if (!storage || !raw) return false;
  try {
    storage.setItem(`${storageKey}_pre_migration`, raw);
    return true;
  } catch {
    return false;
  }
}

/**
 * Apply every pending migration as an independently validated transaction.
 * `afterStep` is a fault-injection seam used by the migration tests; production
 * callers should omit it.
 * @param {any} state
 * @param {{afterStep?: (context: {fromVersion: number, toVersion: number, state: any}) => void}} [options]
 * @returns {any} the same (mutated) state
 * @throws {StateMigrationError} with the state left at its last-good version
 */
export function migrateState(state, options = {}) {
  if (!state || typeof state !== 'object') return state;
  let from = Number.isInteger(state.schemaVersion) ? state.schemaVersion : 0;
  if (from < 0) from = 0;
  if (from > CURRENT_SCHEMA_VERSION) {
    const error = new StateMigrationError(from, from, new Error('Schema is newer than this app supports'));
    reportHandledError('migration:unsupported-future-schema', {
      message: error.message,
      fromVersion: from,
      currentVersion: CURRENT_SCHEMA_VERSION,
    });
    throw error;
  }
  for (let v = from; v < CURRENT_SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) {
      throw new StateMigrationError(v, v + 1, new Error('Migration step is missing'));
    }
    try {
      const candidate = cloneState(state);
      step(candidate);
      options.afterStep?.({ fromVersion: v, toVersion: v + 1, state: candidate });
      candidate.schemaVersion = v + 1;
      validateStep(candidate, v + 1);
      replaceState(state, candidate);
    } catch (err) {
      const migrationError = err instanceof StateMigrationError
        ? err
        : new StateMigrationError(v, v + 1, err);
      console.error('State migration failed; keeping previous version:', { from: v, to: v + 1 }, err);
      reportHandledError('migration:step-failed', {
        message: migrationError.message,
        fromVersion: v,
        toVersion: v + 1,
        errorName: err instanceof Error ? err.name : typeof err,
      });
      throw migrationError;
    }
  }
  // Current backups can already carry a density. Validate this one optional
  // field without re-normalizing sibling preferences or writing to storage.
  if (state.settings?.ui) {
    state.settings.ui = normalizeHomePreviewPreference(state.settings.ui);
  }
  return state;
}
