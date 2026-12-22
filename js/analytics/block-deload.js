// @ts-check
// =============================================================================
// LIGHTER WEEK TRANSACTION (TI4)
//
// The preview and the single stored write. A deload is a WEEK instruction:
// clone the target modifier, halve its stored week volume once (floor 2),
// mark it as a deload and derive every effective count through the same
// `liftTarget` resolver used by the preview, plan detail and Train. The stored
// week modifier is the final planned week volume (see engine.js `liftTarget`),
// so a lighter week must lower `sets` itself; inline/prescribed targets are
// halved once at read time by `liftTarget` from the deload flag.
//
// `applyLighterWeekPreview` re-resolves the exact plan and evidence before
// writing one modifier; Undo restores it only while the target still matches.
// No DOM, persistence or toast here — the router owns those.
// =============================================================================
import { liftTarget } from '../engine.js';
import { isDeloadWeek } from '../programs/progression.js';
import { isTargetWeekTouched } from './lighter-week.js';

/** @param {any} value */
function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

/** @param {any} a @param {any} b */
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** @param {any} program @param {string} dayKey */
function liftsFor(program, dayKey) {
  const day = program?.days?.[dayKey];
  const lifts = day?.lifts;
  if (!Array.isArray(lifts)) return [];
  return lifts.map((entry) => (typeof entry === 'string' ? entry : entry?.name)).filter(Boolean);
}

/**
 * @param {any} program
 * @param {number} week
 * @param {{ activationId?: string|null, evidence?: any[] }} [options]
 * @returns {null | any}
 */
export function buildLighterWeekPreview(program, week, { activationId = null, evidence = [] } = {}) {
  if (!program || !Number.isInteger(week) || week < 1) return null;
  const modifier = program.weeklyVolModifiers?.[String(week)];
  if (!modifier) return null;
  if (isDeloadWeek(modifier)) return null;

  const baseSets = Math.max(2, Math.round(Number(modifier.sets) || 4));
  const draft = {
    ...clone(modifier),
    sets: Math.max(2, Math.round(baseSets / 2)),
    intensityLabel: 'Deload week',
    deload: true,
  };
  const rows = [];
  let changed = 0;
  for (const dayKey of Object.keys(program.days || {})) {
    for (const lift of liftsFor(program, dayKey)) {
      const before = liftTarget(program.days[dayKey]?.desc, lift, modifier, {
        program, week: String(week), dayKey,
      });
      const after = liftTarget(program.days[dayKey]?.desc, lift, draft, {
        program, week: String(week), dayKey,
      });
      const beforeSets = Number(before?.sets);
      const afterSets = Number(after?.sets);
      if (!Number.isFinite(beforeSets) || !Number.isFinite(afterSets)) return null;
      // A one-set prescription would grow to the floor of two; never offer it.
      if (afterSets > beforeSets) return null;
      if (afterSets < beforeSets) changed++;
      rows.push({
        dayKey,
        dayTitle: program.days[dayKey]?.title || '',
        lift,
        before: beforeSets,
        after: afterSets,
        changed: afterSets < beforeSets,
      });
    }
  }
  if (!changed) return null;
  return {
    programId: program.id,
    activationId,
    week,
    planName: program.name || '',
    original: clone(modifier),
    draft,
    rows,
    evidence: clone(evidence),
  };
}

/**
 * Re-resolve the preview against the current program and write ONLY the target
 * modifier's label. Returns an undo handle or null when the preview is stale or
 * the target week has any athlete input.
 *
 * @param {any} program
 * @param {any} preview
 * @param {{ state?: any }} [options]
 * @returns {null | { week:number, undo:() => boolean }}
 */
export function applyLighterWeekPreview(program, preview, { state = null } = {}) {
  if (!program || !preview || program.id !== preview.programId) return null;
  if (state && isTargetWeekTouched(state, preview.week)) return null;
  const key = String(preview.week);
  const modifier = program.weeklyVolModifiers?.[key];
  if (!modifier || !same(modifier, preview.original)) return null;
  if (isDeloadWeek(modifier)) return null;

  const baseSets = Math.max(2, Math.round(Number(modifier.sets) || 4));
  const draft = {
    ...clone(modifier),
    sets: Math.max(2, Math.round(baseSets / 2)),
    intensityLabel: 'Deload week',
    deload: true,
  };
  const current = [];
  for (const dayKey of Object.keys(program.days || {})) {
    for (const lift of liftsFor(program, dayKey)) {
      const before = liftTarget(program.days[dayKey]?.desc, lift, modifier, {
        program, week: key, dayKey,
      });
      const after = liftTarget(program.days[dayKey]?.desc, lift, draft, {
        program, week: key, dayKey,
      });
      current.push({ dayKey, lift, before: Number(before?.sets), after: Number(after?.sets) });
    }
  }
  if (!same(current, preview.rows.map(({ dayKey, lift, before, after }) => ({ dayKey, lift, before, after })))) {
    return null;
  }

  const applied = clone(draft);
  Object.keys(modifier).forEach((field) => { delete modifier[field]; });
  Object.assign(modifier, clone(applied));

  return {
    week: preview.week,
    undo: () => {
      if (state && isTargetWeekTouched(state, preview.week)) return false;
      const live = program.weeklyVolModifiers?.[key];
      if (!same(live, applied)) return false;
      Object.keys(live).forEach((field) => { delete live[field]; });
      Object.assign(live, clone(preview.original));
      return same(live, preview.original);
    },
  };
}
