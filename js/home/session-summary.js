// @ts-check
// =============================================================================
// SESSION SUMMARY — the completed-work evidence shown under Today
//
// One pure model over the stored day (no new persisted fields) plus its view.
// Duration comes from the finish modal's confirmed `gymStats[day].time`, so old
// sessions without one simply omit the tile rather than inventing a number.
// =============================================================================
import { dayVolume, isValidWorkingSet } from '../set-utils.js';
import { canonicalExerciseId } from '../exercises/catalog.js';
import { runSessionsForDay, splitEnduranceSessions } from '../state/run-sessions.js';
import { buildSessionMuscles } from './session-muscles.js';
import { muscleHeatmapHTML } from './body-heatmap.js';
import { escapeHtml } from '../util.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';

const KM_TO_MI = 0.621371;

function distanceText(km, unit = 'km') {
  const value = unit === 'mi' ? (Number(km) || 0) * KM_TO_MI : (Number(km) || 0);
  return `${Math.round(value * 10) / 10} ${unit}`;
}

/**
 * "42:00" → "42 min", "1:02:30" → "1 hr 2 min", "0:45" → "45 s".
 * @param {string|number|null|undefined} value
 * @returns {string}
 */
export function formatGymDuration(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const parts = raw.split(':').map(Number);
  if (!parts.length || parts.some((part) => !Number.isFinite(part))) return '';
  let seconds = 0;
  if (parts.length === 3) seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
  else if (parts.length === 2) seconds = parts[0] * 60 + parts[1];
  else seconds = parts[0];
  if (!(seconds > 0)) return '';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

/**
 * PR count in e1RM LIFTS — the population Home and Progress share.
 *
 * One unit: three record sets on one lift are one PR lift, not three PRs.
 * Explicit catalogue aliases collapse to one identity, and the set must be
 * completed working work (a warm-up stamp from an old import must not count).
 *
 * One population: only `prKind: 'e1rm'` counts. Hold, carry and rep records are
 * real achievements and keep their badges in the session recap, but Progress
 * computes its count from the e1RM history (`calendarStrengthSummary.prCount`),
 * so counting a Hold PR here would make the two surfaces disagree. A legacy
 * stamp with no `prKind` predates shape-aware records and was always an e1RM,
 * so it still counts.
 *
 * @param {Record<string, any[]>} lifts
 * @returns {number}
 */
export function countPrLifts(lifts) {
  const prLifts = new Set();
  for (const [name, rows] of Object.entries(lifts || {})) {
    if (!Array.isArray(rows)) continue;
    const e1rmPr = rows.some((set) => set?.isPR === true
      && (set.prKind == null || set.prKind === 'e1rm')
      && isValidWorkingSet(set));
    if (e1rmPr) prLifts.add(canonicalExerciseId(name) || name);
  }
  return prLifts.size;
}

/**
 * @param {any} state
 * @param {string|number} weekKey
 * @param {string} day
 */
export function buildSessionSummary(state, weekKey, day) {
  const week = state?.weeks?.[weekKey];
  const lifts = week?.lifts?.[day] || {};
  const sets = Object.values(lifts).flat().filter(isValidWorkingSet);
  const exercises = Object.values(lifts).filter((arr) => Array.isArray(arr) && arr.some(isValidWorkingSet)).length;
  const volume = dayVolume(lifts);
  const prs = countPrLifts(lifts);
  const duration = formatGymDuration(week?.gymStats?.[day]?.time);
  const finishedAt = week?.sessionSummary?.[day]?.finishedAt || null;
  const date = week?.dates?.[day] || null;
  const weighIn = date
    ? (state?.bodyWeightLog || []).find((entry) => entry?.date === date)
    : null;
  const bodyWeight = weighIn && Number(weighIn.weight) > 0 ? Number(weighIn.weight) : null;
  const muscles = buildSessionMuscles(lifts);
  // Runs and walks never merge: `distanceKm` is run-only, `walkKm` is separate.
  const endurance = splitEnduranceSessions(runSessionsForDay(week, day));
  const distanceKm = endurance.runKm;
  const runCount = endurance.runCount;
  const walkKm = endurance.walkKm;
  const walkCount = endurance.walkCount;

  return {
    day,
    sets: sets.length,
    exercises,
    volume,
    prs,
    duration,
    distanceKm: Math.round(distanceKm * 100) / 100,
    runCount,
    walkKm,
    walkCount,
    finishedAt,
    bodyWeight,
    muscles,
    hasData: sets.length > 0 || volume > 0 || distanceKm > 0 || walkKm > 0,
  };
}

/**
 * @param {ReturnType<typeof buildSessionSummary>|null|undefined} summary
 * @param {{ weightUnit?: 'kg'|'lbs', distanceUnit?: 'km'|'mi' }} [options]
 * @returns {string}
 */
export function sessionSummaryHTML(summary, options = {}) {
  if (!summary?.hasData) return '';
  const unit = options.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const distanceUnit = options.distanceUnit === 'mi' ? 'mi' : 'km';
  const stats = [];
  if (summary.duration) stats.push({ value: summary.duration, label: 'Duration' });
  if (summary.volume > 0) {
    stats.push({
      value: `${Math.round(fromCanonicalWeight(summary.volume, unit) || 0).toLocaleString('en-AU')} ${unit}`,
      label: 'Volume',
    });
  }
  if (summary.sets > 0) stats.push({ value: String(summary.sets), label: 'Sets' });
  if (summary.distanceKm > 0) stats.push({ value: distanceText(summary.distanceKm, distanceUnit), label: 'Distance' });
  if (summary.walkKm > 0) stats.push({ value: distanceText(summary.walkKm, distanceUnit), label: 'Walk' });

  const prs = summary.prs > 0
    ? `<span class="session-summary__pr">🏆 ${summary.prs} e1RM PR lift${summary.prs === 1 ? '' : 's'}</span>`
    : '';
  const chips = summary.muscles.hasData
    ? `<div class="session-summary__muscles" aria-label="Muscles worked">
        ${summary.muscles.top.map((muscle) => `<span class="session-summary__chip${muscle.primary ? ' is-primary' : ''}">${escapeHtml(muscle.label)}</span>`).join('')}
      </div>`
    : '';
  const bodyWeight = summary.bodyWeight != null
    ? `<p class="session-summary__body">⚖ <b>${escapeHtml(String(summary.bodyWeight))} ${unit}</b> today</p>`
    : '';

  return `<section class="session-summary" aria-label="Session summary">
    ${prs}
    ${stats.length ? `<div class="session-summary__stats">
      ${stats.map((stat) => `<div class="session-summary__stat"><b>${escapeHtml(stat.value)}</b><span>${escapeHtml(stat.label)}</span></div>`).join('')}
    </div>` : ''}
    ${muscleHeatmapHTML(summary.muscles, { caption: "Share of this session's work" })}
    ${chips}
    ${bodyWeight}
  </section>`;
}
