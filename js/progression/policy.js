// @ts-check
// =============================================================================
// PROGRESSION POLICY (docs/design/advanced-programming-0.41/m1/src/progression/policy.js)
//
// Built-in preset defaults, normalization, inheritance and effort/deload
// resolution for the M1 contract. Pure and dormant; production style resolution
// remains unchanged until a reviewed M3 adapter.
// =============================================================================
import { normalizeEffortTarget } from './effort.js';

export const POLICY_METHODS = Object.freeze([
  'manual', 'linear', 'rep', 'double', 'triple', 'autoregulated', 'percentage',
  'training-max', 'top-set-backoff', 'volume-accumulation', 'time', 'distance',
  'bodyweight', 'weighted-calisthenics', 'assisted',
]);
const METHOD_ALIASES = Object.freeze({
  'rep-first': 'rep',
  'autoregulated-rir': 'autoregulated',
  'autoregulated-rpe': 'autoregulated',
  'auto': 'autoregulated',
  'percentage-based': 'percentage',
  'volume': 'volume-accumulation',
});
const SOURCE_LABELS = Object.freeze({
  explicit: 'Explicit policy override',
  set: 'Set override',
  block: 'Block/day override',
  program: 'Program policy',
  exercise: 'Exercise preference',
  global: 'App default',
  default: 'Built-in default',
});
const STEP_GUARDS = Object.freeze(['legacy-ratio', 'absolute', 'total-load-ratio', 'none']);
const AFTER_DELOAD = Object.freeze(['resume-progression', 'resume-same-load']);

export const DEFAULT_POLICY_PRESET = 'double';
export const DEFAULT_DELOAD_RULE = Object.freeze({
  volumeReduce: 'halve', volumePercent: null, loadReduce: 'none', loadPercent: null,
  effortCapRir: null, durationWeeks: 1, cadenceWeeks: null, autoApply: false,
});

function isRecord(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function num(v) {
  if (v == null || v === '' || Array.isArray(v) || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function int(v, min, max) {
  const n = num(v);
  if (n == null || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}
function round2(v) {
  return Math.round(v * 100) / 100;
}

function presetName(raw) {
  const id = String(raw ?? '').trim().toLowerCase();
  if (POLICY_METHODS.includes(id)) return /** @type {any} */ (id);
  return METHOD_ALIASES[/** @type {keyof typeof METHOD_ALIASES} */ (id)] || null;
}

const PRESET_DEFAULTS = Object.freeze({
  manual: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  linear: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  rep: { repRule: { extraReps: 2, maxExtra: 2 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  double: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: true, effort: { advanceOnEasy: false } },
  triple: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'addSet', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  autoregulated: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: true, effort: { advanceOnEasy: true } },
  percentage: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  'training-max': { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  'top-set-backoff': { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  'volume-accumulation': { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'addSet', everyNSuccesses: 3, maxSets: 8, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  time: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  distance: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
  bodyweight: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, maxReps: 20, effort: { advanceOnEasy: false } },
  'weighted-calisthenics': { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, stepGuard: 'total-load-ratio', effort: { advanceOnEasy: false } },
  assisted: { repRule: { extraReps: 0, maxExtra: 0 }, loadRule: { mode: 'equipment' }, volumeRule: { mode: 'none', everyNSuccesses: 1, maxSets: 5, baseSets: 3 }, useGoalBuffer: false, effort: { advanceOnEasy: false } },
});

const DEFAULT_GUARDS = Object.freeze({
  respectRecoveryCaution: true,
  excludeTechniqueSets: true,
  requireFinishedSession: true,
  requireCompletePrescription: true,
  allowLegacySetup: false,
  allowLegacyEnvironment: false,
  allowLegacyTarget: false,
  stepGuard: 'legacy-ratio',
  onSubstitution: 'incomparable',
  afterDeload: 'resume-progression',
  adaptedEvidence: 'exclude',
});

/**
 * Normalize a policy reference or object. Invalid values return null so the
 * inheritance resolver can skip them while keeping a report chain.
 * @param {unknown} raw
 */
export function normalizeProgressionPolicy(raw) {
  if (raw == null) return null;
  let preset = null;
  const source = typeof raw === 'string' ? { preset: raw } : (isRecord(raw) ? /** @type {Record<string, any>} */ (raw) : null);
  if (!source) return null;
  preset = presetName(source.preset ?? source.method);
  if (!preset) return null;
  const defaults = /** @type {any} */ (PRESET_DEFAULTS[/** @type {keyof typeof PRESET_DEFAULTS} */ (preset)]);
  const out = {
    preset,
    version: 1,
    label: typeof source.label === 'string' && source.label.trim() ? source.label.trim().slice(0, 60) : null,
    anchorScope: source.anchorScope === 'all-working' ? 'all-working' : 'default',
    repRule: { ...defaults.repRule },
    loadRule: {
      mode: 'equipment', stepKg: null, stepPercent: null,
      resetAfterMisses: null, resetPercent: null,
      ...(source.loadRule && isRecord(source.loadRule) ? source.loadRule : {}),
    },
    volumeRule: { ...defaults.volumeRule },
    effortRule: {
      advanceOnEasy: defaults.effort.advanceOnEasy,
      holdOnHard: true,
      target: null,
    },
    guards: {
      ...DEFAULT_GUARDS,
      stepGuard: defaults.stepGuard || DEFAULT_GUARDS.stepGuard,
      ...(isRecord(source.guards) ? source.guards : {}),
    },
    useGoalBuffer: source.useGoalBuffer === true ? true : source.useGoalBuffer === false ? false : defaults.useGoalBuffer,
    maxReps: source.maxReps == null ? (defaults.maxReps ?? 20) : source.maxReps,
    atEquipmentCap: source.atEquipmentCap === 'repProgression' ? 'repProgression' : 'hold',
  };

  // repRule overrides
  if (source.repRule !== undefined) {
    if (!isRecord(source.repRule)) return null;
    const extra = source.repRule.extraReps;
    const maxExtra = source.repRule.maxExtra;
    if (extra != null) {
      const n = int(extra, 0, 10);
      if (n == null) return null;
      out.repRule.extraReps = n;
    }
    if (maxExtra != null) {
      const n = int(maxExtra, 0, 10);
      if (n == null) return null;
      out.repRule.maxExtra = n;
    }
  }
  if (out.repRule.extraReps > out.repRule.maxExtra) out.repRule.maxExtra = out.repRule.extraReps;

  // loadRule overrides
  const lr = source.loadRule;
  if (lr !== undefined) {
    if (!isRecord(lr)) return null;
    if (lr.mode != null) {
      if (!['equipment', 'trainingMaxCycle'].includes(String(lr.mode))) return null;
      out.loadRule.mode = String(lr.mode);
    }
    if (lr.stepKg != null) {
      const n = num(lr.stepKg);
      if (n == null || n < 0.25 || n > 20) return null;
      out.loadRule.stepKg = round2(n);
    }
    if (lr.stepPercent != null) {
      const n = num(lr.stepPercent);
      if (n == null || n <= 0 || n > 100) return null;
      out.loadRule.stepPercent = round2(n);
    }
    if (lr.resetAfterMisses != null) {
      const n = int(lr.resetAfterMisses, 2, 10);
      if (n == null) return null;
      out.loadRule.resetAfterMisses = n;
    }
    if (lr.resetPercent != null) {
      const n = num(lr.resetPercent);
      if (n == null || n <= 0 || n > 50) return null;
      out.loadRule.resetPercent = round2(n);
    }
    if (out.loadRule.resetAfterMisses != null && out.loadRule.resetPercent == null) out.loadRule.resetPercent = 10;
    if (out.loadRule.resetPercent != null && out.loadRule.resetAfterMisses == null) return null;
  }
  if (out.loadRule.stepPercent != null && out.loadRule.stepKg == null) {
    // Percent steps are resolved by the evaluator's rounding owner only when
    // the policy supplies an explicit base step; reject an unusable config.
    return null;
  }

  // volumeRule overrides
  if (source.volumeRule !== undefined) {
    if (!isRecord(source.volumeRule)) return null;
    const vr = source.volumeRule;
    if (vr.mode != null) {
      if (!['none', 'addSet'].includes(String(vr.mode))) return null;
      out.volumeRule.mode = String(vr.mode);
    }
    if (vr.everyNSuccesses != null) {
      const n = int(vr.everyNSuccesses, 1, 20);
      if (n == null) return null;
      out.volumeRule.everyNSuccesses = n;
    }
    if (vr.maxSets != null) {
      const n = int(vr.maxSets, 1, 20);
      if (n == null) return null;
      out.volumeRule.maxSets = n;
    }
    if (vr.baseSets != null) {
      const n = int(vr.baseSets, 1, 20);
      if (n == null) return null;
      out.volumeRule.baseSets = n;
    }
    if (out.volumeRule.baseSets > out.volumeRule.maxSets) return null;
  }

  // effortRule overrides
  if (source.effortRule !== undefined) {
    if (!isRecord(source.effortRule)) return null;
    const er = source.effortRule;
    if (er.advanceOnEasy != null) out.effortRule.advanceOnEasy = er.advanceOnEasy === true;
    if (er.holdOnHard != null) out.effortRule.holdOnHard = er.holdOnHard !== false;
    if (er.target !== undefined) {
      if (er.target == null) out.effortRule.target = null;
      else {
        const target = normalizeEffortTarget(er.target);
        if (!target) return null;
        out.effortRule.target = { rirMin: target.rirMin, rirMax: target.rirMax };
      }
    }
  }

  // guards
  if (source.guards !== undefined) {
    if (!isRecord(source.guards)) return null;
    const g = source.guards;
    for (const key of ['respectRecoveryCaution', 'excludeTechniqueSets', 'requireFinishedSession',
      'requireCompletePrescription', 'allowLegacySetup', 'allowLegacyEnvironment', 'allowLegacyTarget']) {
      if (g[key] != null) {
        if (typeof g[key] !== 'boolean') return null;
        out.guards[key] = g[key];
      }
    }
    if (g.stepGuard != null) {
      if (!STEP_GUARDS.includes(String(g.stepGuard))) return null;
      out.guards.stepGuard = String(g.stepGuard);
    }
    if (g.onSubstitution != null) {
      if (!['incomparable', 'transferByPolicy'].includes(String(g.onSubstitution))) return null;
      out.guards.onSubstitution = String(g.onSubstitution);
    }
    if (g.afterDeload != null) {
      if (!AFTER_DELOAD.includes(String(g.afterDeload))) return null;
      out.guards.afterDeload = String(g.afterDeload);
    }
    if (g.adaptedEvidence != null) {
      if (String(g.adaptedEvidence) !== 'exclude') return null;
      out.guards.adaptedEvidence = 'exclude';
    }
  }

  if (source.maxReps !== undefined) {
    const n = int(source.maxReps, 1, 100);
    if (n == null) return null;
    out.maxReps = n;
  }
  return out;
}

/**
 * First valid policy candidate wins without field-level merging across scopes.
 * @param {{ explicit?: unknown, set?: unknown, block?: unknown, program?: unknown, exercise?: unknown, global?: unknown }} [candidates]
 */
export function resolvePolicy(candidates = {}) {
  const order = [
    ['explicit', candidates?.explicit],
    ['set', candidates?.set],
    ['block', candidates?.block],
    ['program', candidates?.program],
    ['exercise', candidates?.exercise],
    ['global', candidates?.global],
  ];
  const chain = [];
  for (const [source, raw] of order) {
    if (raw == null || raw === '') continue;
    const policy = normalizeProgressionPolicy(raw);
    if (!policy) {
      chain.push({ source, valid: false, reason: 'invalid-policy-ignored' });
      continue;
    }
    chain.push({ source, valid: true });
    return {
      ok: true,
      policy,
      source,
      sourceLabel: SOURCE_LABELS[/** @type {keyof typeof SOURCE_LABELS} */ (source)],
      chain,
    };
  }
  const policy = normalizeProgressionPolicy(DEFAULT_POLICY_PRESET);
  chain.push({ source: 'default', valid: true });
  return { ok: true, policy, source: 'default', sourceLabel: SOURCE_LABELS.default, chain };
}

export function policySummary(policy, sourceLabel = null) {
  const labels = {
    manual: 'Manual', linear: 'Linear', rep: 'Rep progression', double: 'Double progression',
    triple: 'Triple progression', autoregulated: 'Autoregulated (RIR/RPE)',
    percentage: 'Percentage', 'training-max': 'Training max', 'top-set-backoff': 'Top set + back-offs',
    'volume-accumulation': 'Volume accumulation', time: 'Time', distance: 'Distance',
    bodyweight: 'Bodyweight', 'weighted-calisthenics': 'Weighted calisthenics', assisted: 'Assisted',
  };
  const preset = policy?.preset || DEFAULT_POLICY_PRESET;
  return `${labels[/** @type {keyof typeof labels} */ (preset)] || 'Double progression'}${sourceLabel ? ` · ${sourceLabel}` : ''}`;
}

/**
 * Effort target precedence: set > block > plan > exercise preference > policy
 * target > none. Invalid candidates are skipped and reported in chain.
 */
/** @param {any} [input] */
export function resolveEffortTarget(input = {}) {
  const { set, block, plan, exercise, policy } = input || {};
  const candidates = [
    ['set', set?.effort ?? set?.effortTarget],
    ['block', block?.effortTarget ?? block?.effort],
    ['plan', plan?.effortTarget ?? plan?.effort],
    ['exercise', exercise],
    ['policy', policy?.effortRule?.target],
  ];
  const chain = [];
  for (const [source, raw] of candidates) {
    if (raw == null) continue;
    const target = normalizeEffortTarget(raw);
    if (!target) {
      chain.push({ source, valid: false, reason: 'invalid-effort-target-ignored' });
      continue;
    }
    chain.push({ source, valid: true });
    return { target, source, chain };
  }
  return { target: null, source: null, chain };
}

/** @param {unknown} raw */
export function normalizeDeloadRule(raw) {
  if (raw == null) return null;
  if (!isRecord(raw)) return null;
  const source = /** @type {Record<string, any>} */ (raw);
  const volumeReduce = source.volumeReduce == null ? 'halve' : String(source.volumeReduce);
  if (!['none', 'halve', 'percent'].includes(volumeReduce)) return null;
  let volumePercent = null;
  if (volumeReduce === 'percent') {
    const n = num(source.volumePercent);
    if (n == null || n <= 0 || n > 80) return null;
    volumePercent = round2(n);
  }
  const loadReduce = source.loadReduce == null ? 'none' : String(source.loadReduce);
  if (!['none', 'percent'].includes(loadReduce)) return null;
  let loadPercent = null;
  if (loadReduce === 'percent') {
    const n = num(source.loadPercent);
    if (n == null || n <= 0 || n > 50) return null;
    loadPercent = round2(n);
  }
  let effortCapRir = null;
  if (source.effortCapRir != null) {
    const n = Number(source.effortCapRir);
    if (!Number.isFinite(n) || n < 0 || n > 4 || Math.abs(n * 2 - Math.round(n * 2)) > 1e-9) return null;
    effortCapRir = n;
  }
  const durationWeeks = source.durationWeeks == null ? 1 : int(source.durationWeeks, 1, 4);
  if (durationWeeks == null) return null;
  let cadenceWeeks = null;
  if (source.cadenceWeeks != null) {
    cadenceWeeks = int(source.cadenceWeeks, 2, 12);
    if (cadenceWeeks == null) return null;
  }
  return {
    volumeReduce, volumePercent, loadReduce, loadPercent, effortCapRir,
    durationWeeks, cadenceWeeks, autoApply: false,
  };
}

export function effectiveDeloadRule(blockRule, planRule, fallback = DEFAULT_DELOAD_RULE) {
  return normalizeDeloadRule(blockRule) || normalizeDeloadRule(planRule) || normalizeDeloadRule(fallback) || { ...DEFAULT_DELOAD_RULE };
}