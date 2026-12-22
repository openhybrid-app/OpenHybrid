// @ts-check
// =============================================================================
// PER-WEEK PROGRAM LAYOUT OVERRIDES (js/programs/week-overrides.js)
//
// A repeating weekly template (`program.days`) is inherited by every week.
// Individual weeks may override whole day blueprints (sessions/rest/order/lifts/
// activity) plus per-lift prescriptions under:
//   program.weekOverrides[week].days[day] = full day blueprint snapshot
//   program.weekOverrides[week].prescriptions[day][lift] = target override
// Missing day keys inherit the repeating template; deleting an override restores
// inheritance. Completed/historical weeks are never rewritten by reconciliation.
// =============================================================================
import { isDeloadModifier, getWeekModifier } from '../schema.js';
import { normalizeDayActivity } from './hybrid-plan.js';
import { isProgressionStyle } from './progression-style.js';

export const WEEK_DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/** Bounded deep clone for stored blueprint snapshots. */
function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

/** Normalize one day blueprint (base or week override) without unknown keys. */
export function normalizeDayBlueprint(raw) {
  const day = isRecord(raw) ? raw : {};
  const lifts = Array.isArray(day.lifts)
    ? day.lifts.filter((name) => typeof name === 'string' && name.trim()).map((name) => name.trim())
    : [];
  const out = {
    title: typeof day.title === 'string' && day.title.trim() ? day.title.trim().slice(0, 120) : 'Rest',
    badge: typeof day.badge === 'string' ? day.badge.slice(0, 40) : 'Rest',
    color: typeof day.color === 'string' ? day.color.slice(0, 80) : 'var(--text-muted)',
    desc: typeof day.desc === 'string' ? day.desc.slice(0, 500) : '',
    runs: typeof day.runs === 'string' && day.runs.trim() ? day.runs.slice(0, 240) : 'Rest',
    lifts,
  };
  const activity = normalizeDayActivity(day.activity);
  if (activity) out.activity = activity;
  if (isProgressionStyle(day.progressionStyle)) out.progressionStyle = day.progressionStyle;
  return out;
}

/**
 * The effective day blueprint for one program week. A week override wins;
 * otherwise the repeating template is inherited.
 */
export function dayBlueprintForWeek(program, weekKey, dayKey) {
  const override = program?.weekOverrides?.[String(weekKey)]?.days?.[dayKey];
  if (isRecord(override)) return override;
  return program?.days?.[dayKey] || {};
}

/** Effective day map for one program week (overrides applied per day). */
export function weekDays(program, weekKey) {
  const out = {};
  for (const day of WEEK_DAYS) out[day] = dayBlueprintForWeek(program, weekKey, day);
  return out;
}

/** Shallow program view whose days/prescriptions resolve for one program week. */
export function programWeekView(program, weekKey) {
  if (!program) return program;
  const week = String(weekKey);
  return {
    ...program,
    days: weekDays(program, week),
    _baseProgram: program,
    _viewWeek: week,
  };
}

/** True when this week carries an explicit day-layout override. */
export function hasWeekLayoutOverride(program, weekKey) {
  const days = program?.weekOverrides?.[String(weekKey)]?.days;
  return isRecord(days) && Object.keys(days).some((day) => WEEK_DAYS.includes(day) && isRecord(days[day]));
}

/** True when any week carries a layout override. */
export function hasAnyWeekLayoutOverride(program) {
  return WEEK_DAYS.length > 0 && Object.values(program?.weekOverrides || {})
    .some((week) => isRecord(week?.days) && Object.keys(week.days).some((day) => WEEK_DAYS.includes(day)));
}

function ensureOverrides(program) {
  if (!isRecord(program.weekOverrides)) program.weekOverrides = {};
  return program.weekOverrides;
}

/**
 * Write a day blueprint override for one week. The stored value is a complete
 * snapshot so future template edits cannot silently change an overridden week.
 * @returns {any} the stored override
 */
export function setWeekDayOverride(program, weekKey, dayKey, blueprint) {
  if (!program || !WEEK_DAYS.includes(dayKey)) return null;
  const week = String(weekKey);
  const next = normalizeDayBlueprint(blueprint);
  const overrides = ensureOverrides(program);
  if (!isRecord(overrides[week])) overrides[week] = {};
  if (!isRecord(overrides[week].days)) overrides[week].days = {};
  overrides[week].days[dayKey] = clone(next);
  return overrides[week].days[dayKey];
}

/** Clone the effective day into an editable override object for one week. */
export function prepareWeekDayEdit(program, weekKey, dayKey) {
  if (!program || !WEEK_DAYS.includes(dayKey)) return null;
  const week = String(weekKey);
  const existing = program.weekOverrides?.[week]?.days?.[dayKey];
  if (isRecord(existing)) return existing;
  return setWeekDayOverride(program, week, dayKey, normalizeDayBlueprint(dayBlueprintForWeek(program, week, dayKey)));
}

/** Delete one day's override so it inherits the repeating template again. */
export function clearWeekDayOverride(program, weekKey, dayKey) {
  const week = String(weekKey);
  const entry = program?.weekOverrides?.[week];
  if (!isRecord(entry?.days) || !(dayKey in entry.days)) return false;
  delete entry.days[dayKey];
  if (!Object.keys(entry.days).length) delete entry.days;
  if (!Object.keys(entry).length) delete program.weekOverrides[week];
  return true;
}

/** Remove every day-layout override for one week (prescriptions remain). */
export function clearWeekLayoutOverride(program, weekKey) {
  const week = String(weekKey);
  const entry = program?.weekOverrides?.[week];
  if (!isRecord(entry?.days)) return false;
  delete entry.days;
  if (!Object.keys(entry).length) delete program.weekOverrides[week];
  return true;
}

/**
 * Copy one week's layout overrides to another week (or clear when the source
 * inherits the template). Prescriptions/modifiers are handled by the caller.
 */
export function copyWeekLayoutOverride(program, sourceWeek, targetWeek) {
  if (!program) return false;
  const src = String(sourceWeek);
  const dst = String(targetWeek);
  if (src === dst) return false;
  const srcDays = program.weekOverrides?.[src]?.days;
  if (isRecord(srcDays) && Object.keys(srcDays).length) {
    const overrides = ensureOverrides(program);
    if (!isRecord(overrides[dst])) overrides[dst] = {};
    overrides[dst].days = clone(srcDays);
  } else if (program.weekOverrides?.[dst]?.days) {
    clearWeekLayoutOverride(program, dst);
  }
  return true;
}

/** Apply the effective layout of one week to every week after it (bounded). */
export function applyWeekLayoutToFuture(program, weekKey, totalWeeks) {
  const src = String(weekKey);
  const total = Math.max(1, Math.min(104, Number(totalWeeks) || Number(program?.totalWeeks) || 1));
  const sourceDays = program?.weekOverrides?.[src]?.days;
  let changed = 0;
  if (isRecord(sourceDays) && Object.keys(sourceDays).length) {
    for (let week = Number(src) + 1; week <= total; week += 1) {
      copyWeekLayoutOverride(program, src, week);
      changed += 1;
    }
  }
  return changed;
}

/**
 * Sanitize stored week override layout days after import/boot. Prescription
 * overrides are trimmed by `prunePrescriptions`; this protects day snapshots.
 */
export function sanitizeProgramWeekOverrides(program) {
  if (!isRecord(program) || !isRecord(program.weekOverrides)) return program;
  for (const [weekKey, week] of Object.entries(program.weekOverrides)) {
    if (!isRecord(week)) { delete program.weekOverrides[weekKey]; continue; }
    if (week.days != null && !isRecord(week.days)) {
      delete week.days;
    } else if (isRecord(week.days)) {
      for (const [dayKey, raw] of Object.entries(week.days)) {
        if (!WEEK_DAYS.includes(dayKey) || !isRecord(raw)) { delete week.days[dayKey]; continue; }
        week.days[dayKey] = normalizeDayBlueprint(raw);
      }
      if (!Object.keys(week.days).length) delete week.days;
    }
    if (!Object.keys(week).length) delete program.weekOverrides[weekKey];
  }
  if (!Object.keys(program.weekOverrides).length) delete program.weekOverrides;
  return program;
}

/** True when a week is a deload (flag/label consistent through schema helper). */
export function weekIsDeload(program, weekKey) {
  return isDeloadModifier(getWeekModifier(program, weekKey));
}
