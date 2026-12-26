// @ts-check
// =============================================================================
// LEGACY READ ADAPTER (docs/design/advanced-programming-0.41/m1/src/prescription/legacy.js)
//
// Converts stored v23-style programs/weeks/sets into canonical v2 plans in
// memory without mutating or persisting anything. Also derives a non-
// authoritative legacy mirror for export/diagnostics only (never stored beside
// a canonical plan as a competing writable authority).
// =============================================================================
import { liftTarget } from '../../../../../../js/engine.js';
import { getWeekModifier, isDeloadModifier, getPrescriptionTarget } from '../../../../../../js/schema.js';
import { dayBlueprintForWeek } from '../../../../../../js/programs/week-overrides.js';
import { canonicalExerciseId } from '../../../../../../js/exercises/catalog.js';
import { normalizeProgressionPolicy } from '../progression/policy.js';
import { normalizeEffortTarget as normalizeEffortRaw } from '../progression/effort.js';
import {
  DAY_KEYS, normalizeProgramPrescriptionPlan, parseLegacyRepTarget, sanitizeText,
} from './model.js';
import { newId, newUniqueId } from './identity.js';

const STRUCTURED_LEGACY_BLOCK_REASONS = new Set([
  'structured-set-plan', 'duplicate-exercise-name', 'non-working-class', 'multiple-shapes',
]);

function round2(v) {
  return Math.round(Number(v) * 100) / 100;
}
function positive(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function parseDurationLegacy(value) {
  if (value == null) return null;
  const text = String(value).trim();
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    return n > 0 && n <= 86400 ? n : null;
  }
  const match = text.match(/^(\d+):(\d{1,2})$/);
  if (match) {
    const sec = Number(match[1]) * 60 + Number(match[2]);
    return sec > 0 && sec <= 86400 ? sec : null;
  }
  return null;
}

function legacyLoadTarget(target) {
  const loadMode = String(target?.loadMode || '');
  if (loadMode === 'bodyweight' || target?.bw === true) return { kind: 'bodyweight' };
  if (loadMode === 'assisted') {
    const assist = target?.assistKg;
    if (assist != null && assist !== '' && Number.isFinite(Number(assist)) && Number(assist) >= 0) {
      return { kind: 'assisted', assistKg: round2(Number(assist)) };
    }
    if (['L', 'M', 'H'].includes(String(target?.band))) return { kind: 'assisted', band: String(target.band) };
    return { kind: 'assisted', assistKg: 0 };
  }
  if (loadMode === 'banded') {
    const out = { kind: 'banded' };
    if (['L', 'M', 'H'].includes(String(target?.band))) out.band = String(target.band);
    if (positive(target?.weight)) out.resistanceKg = round2(Number(target.weight));
    if (!out.band && out.resistanceKg == null) return null;
    return out;
  }
  if (positive(target?.weight)) return { kind: 'absolute', kg: round2(Number(target.weight)) };
  return { kind: 'unspecified' };
}

function legacyRepText(target) {
  if (target?.reps == null) return '';
  return String(target.reps).trim().slice(0, 24);
}

function repsToLegacyText(reps) {
  if (!reps) return '';
  if (reps.kind === 'fixed') return String(reps.reps);
  if (reps.kind === 'range') return `${reps.min}-${reps.max}`;
  if (reps.kind === 'amrap') return `${reps.min}+`;
  if (reps.kind === 'legacy') return reps.text;
  return '';
}

/**
 * Convert one legacy program snapshot for a selected week into canonical v2 in
 * memory. Uses the existing read-only liftTarget semantics for straight-set,
 * week-override, deload and authored-model parity. Never writes to the program.
 *
 * @param {any} program
 * @param {{ weekKey?: string|number, dayKey?: string|null, idFactory?: Function }} [options]
 * @returns {{ ok:boolean, plan:any|null, adjustments:any[], errors:any[], weekKey:string, deloadApplied:boolean, source:'legacy-adapter' }}
 */
export function normalizeLegacyProgram(program, options = {}) {
  const weekKey = String(options.weekKey ?? '1');
  const adjustments = [];
  const errors = [];
  if (!program || typeof program !== 'object' || Array.isArray(program)) {
    return { ok: false, plan: null, adjustments, errors: [{ code: 'invalid-program', message: 'legacy program must be an object' }], weekKey, deloadApplied: false, source: 'legacy-adapter' };
  }
  const modifier = getWeekModifier(program, weekKey);
  const deloadApplied = isDeloadModifier(modifier);
  let counter = 0;
  const makeId = (prefix) => {
    counter += 1;
    if (typeof options.idFactory === 'function') {
      return options.idFactory(prefix, { counter, timestamp: 0, suffix: `legacy${counter}` });
    }
    return newUniqueId(prefix, new Set(), { timestamp: 0, suffix: `legacy${counter}` });
  };
  const daysFilter = options.dayKey ? [options.dayKey] : DAY_KEYS;
  const planDays = {};
  for (const day of DAY_KEYS) planDays[day] = [];
  for (const day of daysFilter) {
    if (!DAY_KEYS.includes(day)) continue;
    const blueprint = dayBlueprintForWeek(program, weekKey, day) || {};
    const lifts = Array.isArray(blueprint.lifts) ? blueprint.lifts : [];
    for (let index = 0; index < lifts.length; index += 1) {
      const rawLift = lifts[index];
      const liftName = typeof rawLift === 'string'
        ? rawLift.trim()
        : (rawLift && typeof rawLift === 'object' && typeof rawLift.name === 'string' ? rawLift.name.trim() : '');
      if (!liftName) {
        adjustments.push({ kind: 'legacy-lift-skipped', day, index, reason: 'blank-lift-name' });
        continue;
      }
      let target;
      try {
        target = liftTarget(blueprint.desc, liftName, modifier, { program, week: weekKey, dayKey: day });
      } catch (error) {
        adjustments.push({ kind: 'legacy-lift-skipped', day, index, liftName, reason: 'matcher-error' });
        continue;
      }
      if (!target || !(Number(target.sets) > 0)) {
        adjustments.push({ kind: 'legacy-lift-skipped', day, index, liftName, reason: 'no-resolvable-target' });
        continue;
      }
      const setCount = Math.max(1, Math.min(20, Math.round(Number(target.sets))));
      const mode = String(target.mode || 'reps');
      const shape = mode === 'time' ? 'time' : mode === 'distance' ? 'distance' : 'reps';
      const repsTarget = shape === 'reps' ? parseLegacyRepTarget(target.reps) : null;
      if (shape === 'reps' && !repsTarget) {
        adjustments.push({ kind: 'legacy-lift-skipped', day, index, liftName, reason: 'unsupported-reps-prose' });
        continue;
      }
      let durationSec = null;
      let distanceM = null;
      if (shape === 'time') {
        durationSec = positive(target.sec) || parseDurationLegacy(target.reps);
        if (durationSec == null) {
          adjustments.push({ kind: 'legacy-lift-skipped', day, index, liftName, reason: 'unsupported-duration' });
          continue;
        }
      }
      if (shape === 'distance') {
        distanceM = positive(target.dist) || positive(target.reps);
        if (distanceM == null) {
          adjustments.push({ kind: 'legacy-lift-skipped', day, index, liftName, reason: 'unsupported-distance' });
          continue;
        }
      }
      const load = legacyLoadTarget(target);
      if (!load) {
        adjustments.push({ kind: 'legacy-lift-skipped', day, index, liftName, reason: 'unsupported-load-convention' });
        continue;
      }
      const effort = normalizeEffortRaw(target);
      const prescribed = getPrescriptionTarget(program, weekKey, day, liftName);
      const progressionStyle = normalizeProgressionPolicy(prescribed?.progressionStyle || target.progressionStyle);
      const blockId = makeId('pxb');
      const sets = [];
      for (let i = 0; i < setCount; i += 1) {
        const rawSet = {
          setId: makeId('pxs'),
          order: i,
          class: 'working',
          shape,
          load: JSON.parse(JSON.stringify(load)),
          reps: repsTarget ? JSON.parse(JSON.stringify(repsTarget)) : null,
          durationSec,
          distanceM,
          restSec: positive(target.restSec) ? Math.min(900, Math.round(Number(target.restSec))) : null,
          tempo: /^\d-\d-\d$/.test(String(target.tempo || '')) ? String(target.tempo) : null,
          effort: effort ? { rirMin: effort.rirMin, rirMax: effort.rirMax } : null,
        };
        if (typeof target.notes === 'string' && target.notes.trim()) rawSet.note = sanitizeText(target.notes, 240);
        if (progressionStyle) rawSet.progression = JSON.parse(JSON.stringify(progressionStyle));
        sets.push(rawSet);
      }
      const block = {
        blockId,
        exerciseId: canonicalExerciseId(liftName) || `custom:${liftName.toLowerCase()}`,
        exerciseName: liftName.slice(0, 80),
        sets,
        notes: typeof target.notes === 'string' && target.notes.trim() ? sanitizeText(target.notes, 240) : undefined,
        alternatives: Array.isArray(target.alternatives) ? target.alternatives.slice(0, 6) : undefined,
        copiedFrom: { kind: 'legacy', sourceId: null },
      };
      const blockStyle = normalizeProgressionPolicy(blueprint.progressionStyle);
      if (blockStyle) block.progression = blockStyle;
      if (target.groupId != null) block.groupId = String(target.groupId);
      planDays[day].push(block);
    }
  }
  const plan = { version: 2, days: planDays };
  const programPolicy = normalizeProgressionPolicy(program.progressionStyle);
  if (programPolicy) plan.progression = programPolicy;
  const normalized = normalizeProgramPrescriptionPlan(plan, { idFactory: makeId });
  if (!normalized.ok) {
    return { ok: false, plan: null, adjustments: [...adjustments, ...normalized.adjustments], errors: [...errors, ...normalized.errors], weekKey, deloadApplied, source: 'legacy-adapter' };
  }
  return {
    ok: true, plan: normalized.plan, adjustments: [...adjustments, ...normalized.adjustments], errors,
    weekKey, deloadApplied, source: 'legacy-adapter',
  };
}

function legacyPrescriptionFromBlock(block) {
  const sets = Array.isArray(block?.sets) ? block.sets : [];
  const first = sets[0];
  if (!first) return { ok: false, reason: 'empty-block' };
  if (sets.some((set) => set.class !== 'working')) return { ok: false, reason: 'non-working-class' };
  if (sets.some((set) => Array.isArray(set.segments) && set.segments.length)) return { ok: false, reason: 'structured-set-plan' };
  const shape = first.shape;
  if (sets.some((set) => set.shape !== shape)) return { ok: false, reason: 'multiple-shapes' };
  const signature = (set) => JSON.stringify([set.shape, set.load, set.reps, set.durationSec, set.distanceM, set.restSec, set.tempo, set.effort, set.progressionEligible, set.progressionRole]);
  if (sets.some((set) => signature(set) !== signature(first))) return { ok: false, reason: 'structured-set-plan' };
  if (!['absolute', 'unspecified', 'bodyweight'].includes(first.load?.kind)) {
    return { ok: false, reason: 'unsupported-load-target' };
  }
  const out = {
    sets: sets.length,
    reps: shape === 'reps' ? repsToLegacyText(first.reps) : (shape === 'time' ? String(first.durationSec) : String(first.distanceM)),
  };
  if (shape === 'time') out.mode = 'time';
  if (shape === 'distance') out.mode = 'distance';
  if (first.load?.kind === 'absolute') out.weight = first.load.kg;
  if (first.load?.kind === 'bodyweight') out.loadMode = 'bodyweight';
  if (first.restSec != null) out.restSec = first.restSec;
  if (first.tempo) out.tempo = first.tempo;
  if (first.effort) {
    out.targetRirMin = first.effort.rirMin;
    out.targetRirMax = first.effort.rirMax;
  }
  if (block.notes) out.notes = block.notes;
  if (Array.isArray(block.alternatives) && block.alternatives.length) out.alternatives = [...block.alternatives];
  if (block.groupId) out.groupId = block.groupId;
  return { ok: true, value: out };
}

/**
 * Derive a read-only legacy mirror for export/diagnostics. Advanced structures
 * that legacy v23 maps cannot truthfully represent are omitted with a report;
 * the canonical plan is never mutated and no mirror is persisted.
 * @param {any} plan
 */
export function deriveLegacyProgramMirror(plan) {
  const omitted = [];
  const mirror = { days: {}, prescriptions: {} };
  for (const day of DAY_KEYS) {
    const blocks = Array.isArray(plan?.days?.[day]) ? plan.days[day] : [];
    const lifts = [];
    const prescriptions = {};
    const names = new Set();
    for (const block of blocks) {
      const name = String(block?.exerciseName || '').trim().slice(0, 80);
      if (!name) {
        omitted.push({ day, blockId: block?.blockId || null, reason: 'blank-exercise-name' });
        continue;
      }
      if (names.has(name)) {
        omitted.push({ day, blockId: block.blockId, exerciseName: name, reason: 'duplicate-exercise-name' });
        continue;
      }
      const derived = legacyPrescriptionFromBlock(block);
      if (!derived.ok) {
        omitted.push({ day, blockId: block.blockId, exerciseName: name, reason: derived.reason });
        continue;
      }
      names.add(name);
      lifts.push(name);
      prescriptions[name] = derived.value;
    }
    mirror.days[day] = { lifts };
    mirror.prescriptions[day] = prescriptions;
  }
  return { ok: true, mirror, report: { omitted } };
}