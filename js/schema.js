// @ts-check
import { isDeloadLabel } from './programs/phase.js';

// ==========================================
// PROGRAM SCHEMA HELPERS (schema.js)
// ==========================================
// Week-modifier lookup for the v1 program shape (days{} + weeklyVolModifiers{}).
// The cockpit, verifyWeekStorageSchema, reseedActiveProgramIntoWeek and the
// builder all read this shape directly; there is no materialised "v2" form.
// ==========================================

const DEFAULT_MODIFIER = { sets: 3, reps: 10, intensityLabel: 'Working Sets' };

// Safe week-modifier accessor with fallback — use this everywhere instead of
// direct weeklyVolModifiers[wk] access so missing weeks never throw.
export function getWeekModifier(program, weekKey) {
  const mods = program && program.weeklyVolModifiers;
  return (mods && mods[String(weekKey)]) || { ...DEFAULT_MODIFIER };
}

/** True when a week modifier marks a deload by flag or canonical phase label. */
export function isDeloadModifier(modifier) {
  return !!(modifier && (modifier.deload === true || isDeloadLabel(modifier.intensityLabel)));
}

/**
 * Per-exercise prescription for one week. An explicit week override wins over
 * the plan-wide sidecar; absent means "inherit the plan-wide target".
 * Additive optional shape (backups/imports strip unknown/invalid entries):
 *   program.weekOverrides[week].prescriptions[day][lift] = { ...target }
 * @param {any} program
 * @param {string|number|undefined} weekKey
 * @param {string|undefined} dayKey
 * @param {string|undefined} liftName
 */
export function getPrescriptionTarget(program, weekKey, dayKey, liftName) {
  if (!program || !dayKey || !liftName) return null;
  const week = weekKey == null ? null : program.weekOverrides?.[String(weekKey)];
  const weekly = week && typeof week === 'object' ? week.prescriptions?.[dayKey]?.[liftName] : null;
  if (weekly && typeof weekly === 'object' && !Array.isArray(weekly)) return weekly;
  const base = program.prescriptions?.[dayKey]?.[liftName];
  return base && typeof base === 'object' && !Array.isArray(base) ? base : null;
}
