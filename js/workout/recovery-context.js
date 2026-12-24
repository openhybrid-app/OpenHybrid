// @ts-check
// =============================================================================
// RECOVERY CONTEXT (js/workout/recovery-context.js)
//
// One small bridge from the existing readiness/risk owners to the progression
// evaluator's optional `recoverySignal` ('high' | 'watch' | null). It adds no
// score, no store and no new threshold: it only reads the established
// `buildReadinessSnapshot` and `assessOvertrainingRisk` results. Missing data
// stays null; low-confidence readiness never raises risk because the risk owner
// already refuses it.
//
// Two risk signals are deliberately excluded from *progression* caution:
//   • highRpeStreak — session RPE reflects the training just performed (and
//     may be intentionally near failure). Penalising it here would hold the
//     next load after any hard week, double-counting hard effort and creating
//     feedback between the advice and the sessions it generates.
//   • scoreSlide — a composite Hybrid Score trend partly driven by training
//     load; weak single-lift evidence and similarly circular.
// Both remain part of the ordinary Home risk card. Setting
// `settings.recoveryAwareProgression` to false disables this progression
// bridge entirely while leaving ordinary readiness and risk information on.
// =============================================================================
import { buildReadinessSnapshot } from '../analytics/readiness.js';
import { assessOvertrainingRisk } from '../brain/risk.js';

const DEFAULT_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const RECOVERY_PROGRESSION_IGNORED_SIGNALS = Object.freeze(['highRpeStreak', 'scoreSlide']);

/**
 * Derive the evaluator caution from existing owners. Pure/read-only.
 * @param {any} state
 * @param {{ todayISO?: string, program?: any }} [options]
 * @returns {'high'|'watch'|null}
 */
export function recoverySignalForState(state, options = {}) {
  if (!state || typeof state !== 'object') return null;
  if (state.settings?.recoveryAwareProgression === false) return null;
  try {
    const snapshot = buildReadinessSnapshot(state, options.todayISO ? { todayISO: options.todayISO } : {});
    const baseline = snapshot.baseline;
    const lm = state.loadMetrics || {};
    const atl = Number(lm.atl) || 0;
    const ctl = Number(lm.ctl) || 0;
    const hasLoad = ctl > 0 && baseline?.sufficient === true;
    const acwr = hasLoad && ctl > 0 ? Math.round((atl / ctl) * 100) / 100 : 0;
    const risk = assessOvertrainingRisk({
      load: { atl, ctl, tsb: hasLoad ? ctl - atl : 0, acwr, hasData: hasLoad },
      ready: snapshot.ready,
      baseline,
    }, state, DEFAULT_DAYS, {
      ignoreSignals: RECOVERY_PROGRESSION_IGNORED_SIGNALS,
      todayISO: options.todayISO,
      baseline,
      program: options.program,
    });
    if (risk.level === 'high') return 'high';
    if (risk.level === 'watch') return 'watch';
    return null;
  } catch {
    return null;
  }
}
