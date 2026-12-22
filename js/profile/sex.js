// @ts-check
// =============================================================================
// SEX — one canonical profile value (js/profile/sex.js)
//
// Sex is required for a completed profile and has exactly two canonical stored
// values: `male` and `female`. Legacy/unknown/missing values are unresolved
// (`null`) only as temporary onboarding or migration state; nothing here ever
// invents or assigns a value. Sex-dependent calculations must consume the
// validated canonical value through this module.
// =============================================================================

export const SEX_VALUES = Object.freeze(['male', 'female']);

/** @type {Readonly<Record<'male'|'female', string>>} */
export const SEX_LABELS = Object.freeze({ male: 'Male', female: 'Female' });

/** Selectable options in display order. */
export const SEX_OPTIONS = Object.freeze([
  Object.freeze({ value: 'male', label: 'Male' }),
  Object.freeze({ value: 'female', label: 'Female' }),
]);

/**
 * Canonicalize a stored/imported value. Exact canonical strings win; harmless
 * surrounding whitespace/case is repaired on migration/import. Every other
 * value (including legacy `other` / `prefer_not_to_say`) is unresolved null.
 * @param {unknown} value
 * @returns {'male'|'female'|null}
 */
export function normalizeSex(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return normalized === 'male' || normalized === 'female' ? normalized : null;
}

/**
 * Strict validation for writes: only the canonical stored values are valid.
 * @param {unknown} value
 * @returns {value is 'male'|'female'}
 */
export function isCanonicalSex(value) {
  return value === 'male' || value === 'female';
}

/**
 * True when stored state still needs the mandatory Sex selection resolved.
 * @param {any} state
 */
export function needsSexSelection(state) {
  return !isCanonicalSex(state?.settings?.sex);
}

/**
 * The validated canonical sex for sex-dependent calculations, or null when
 * unresolved. Callers must not silently assume a value when this returns null.
 * @param {any} state
 * @returns {'male'|'female'|null}
 */
export function getValidatedSex(state) {
  return isCanonicalSex(state?.settings?.sex) ? state.settings.sex : null;
}

/** @param {unknown} value */
export function sexLabel(value) {
  return isCanonicalSex(value) ? SEX_LABELS[value] : '';
}
