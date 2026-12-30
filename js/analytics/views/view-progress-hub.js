// @ts-check
// =============================================================================
// PROGRESS HUB VIEW (analytics/views/view-progress-hub.js) — roadmap §16
//
// The landing is the band list plus three permanent header destinations:
// History, "How this page is calculated" and Customize. There is no trailing
// "More detail" section and no footer list: every destination has exactly one
// home inside the band whose question it answers, in the Reviews row, or in the
// header.
//
// Presentation only — every number comes from the composer and the band models.
// =============================================================================

import { plural } from '../../util.js';
import { esc } from './screen-kit.js';
import { icon } from '../../ui/icons.js';
import { renderPulse } from './view-pulse.js';
import { renderReadiness } from './view-readiness.js';
import { renderBalance } from './view-balance.js';
import { renderMuscles } from './view-muscles.js';
import { renderExercises } from './view-exercises.js';
import { renderEndurance } from './view-endurance.js';
import { hydratePhotoThumbs, renderBody } from './view-body.js';
import { renderFastingBand } from './view-fasting-band.js';
import { renderReviews } from './view-reviews.js';
import { collapsedBandRow, focusBar, rangeBar } from './band-kit.js';
import { RANGE_PRESETS } from '../ranges.js';
import { formatRunDistance } from '../../workout/run-units.js';
import { fromCanonicalWeight } from '../../metrics/weight-unit.js';
import { formatVolume } from '../utils.js';
import { overviewHTML } from './view-progress-overview.js';
import { initInteractiveCharts } from '../charts/interactive-chart.js';
import { addDaysISO, localDayKey } from '../../dates.js';

const BAND_VIEWS = Object.freeze({
  pulse: renderPulse, readiness: renderReadiness, balance: renderBalance, muscles: renderMuscles, exercises: renderExercises,
  endurance: renderEndurance, body: renderBody, fasting: renderFastingBand, reviews: renderReviews,
});

/**
 * The one line a collapsed band still states (§3.5): the headline it would show
 * if expanded, so filtering never hides the number. Values come from the SAME
 * model the band renders; nothing is re-derived here.
 *
 * @param {{ id: string, model?: any }} entry
 * @param {{ weightUnit?: string, distanceUnit?: string }} extras
 */
function collapsedSummary(entry, extras) {
  const model = entry.model || {};
  const weightUnit = extras.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const distanceUnit = extras.distanceUnit === 'mi' ? 'mi' : 'km';
  const sessions = Number(model.sessions) || 0;
  switch (entry.id) {
    case 'pulse':
      return {
        eyebrow: 'Pulse',
        value: model.hasData ? `${sessions} session${sessions === 1 ? '' : 's'}` : 'No training',
        delta: model.hasData ? (model.delta?.text || '') : '',
      };
    case 'readiness':
      return {
        eyebrow: 'Readiness',
        value: model.hasData ? `${model.score}/100` : 'No signals',
        delta: model.status || '',
      };
    case 'exercises': {
      const rows = Array.isArray(model.rows) ? model.rows : [];
      return {
        eyebrow: 'Main exercises',
        value: model.hasData ? `${rows.length} exercise${rows.length === 1 ? '' : 's'}` : 'No lifts',
        delta: model.hasData ? (rows[0]?.lift || '') : '',
      };
    }
    case 'muscles':
      return {
        eyebrow: 'Muscles',
        value: model.hasData ? `${model.totalSets} ${plural(model.totalSets, 'set')}` : 'No sets',
        delta: '',
      };
    case 'balance':
      return {
        eyebrow: 'Balance',
        value: model.hasData ? `${model.strengthSharePct}% strength` : 'No split',
        delta: '',
      };
    case 'endurance':
      return {
        eyebrow: 'Endurance',
        value: model.hasData ? `${formatRunDistance(model.runKm, distanceUnit)} run` : 'No runs',
        delta: '',
      };
    case 'body':
      return {
        eyebrow: 'Body',
        value: model.weight?.latest != null
          ? `${(fromCanonicalWeight(model.weight.latest, weightUnit) ?? 0).toFixed(1)} ${weightUnit}`
          : 'No entries',
        delta: model.range?.spanLabel || '',
      };
    case 'fasting':
      return {
        eyebrow: 'Fasting',
        value: model.hasData ? `${model.averageHours} h average` : 'No fasts',
        delta: '',
      };
    default:
      return { eyebrow: entry.id, value: '', delta: '' };
  }
}

/**
 * Render the bands the composer produced, in its order. A band with an error
 * renders that error through its own view, so one broken model cannot blank
 * the tab. A band the modality filter collapsed becomes one honest row.
 *
 * @param {{ bands?: Array<{ id: string, collapsed?: boolean, model?: any, error?: string }>, hidden?: string[], selectedMuscle?: string, weightUnit?: string, distanceUnit?: string }} extras
 */
function bandsHTML(extras) {
  const list = Array.isArray(extras.bands) ? extras.bands : [];
  return list.map((entry) => {
    if (entry.collapsed) {
      const summary = collapsedSummary(entry, extras);
      return collapsedBandRow({
        id: entry.id,
        eyebrow: summary.eyebrow,
        value: summary.value,
        delta: summary.delta,
      });
    }
    const view = BAND_VIEWS[entry.id];
    if (!view) return '';
    return view(entry.error ? null : entry.model, {
      weightUnit: extras.weightUnit,
      distanceUnit: extras.distanceUnit,
      error: entry.error || null,
      hidden: Array.isArray(extras.hidden) ? extras.hidden : [],
      selected: extras.selectedMuscle,
    });
  }).join('');
}

/** The modality filter, derived from what is actually visible and measured. */
function focusHTML(extras) {
  const available = extras.focusAvailable;
  if (!available?.strength || !available?.endurance) return '';
  return focusBar([
    { id: 'all', label: 'All' },
    { id: 'strength', label: 'Strength' },
    { id: 'endurance', label: 'Endurance' },
  ], extras.focus || 'all');
}

/** Compact "8h 20m" for the period summary. */
function durationLabel(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '—';
  const minutes = Math.round(total / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

/**
 * The selected period's supporting metrics, kept to four cells and never
 * repeating the headline figure: the metric chosen in the overview is omitted
 * from the strip. Volume detail remains a 44px destination inside the strip.
 */
function summaryHTML(summary, extras) {
  if (!summary?.hasData) return '';
  const unit = extras.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const metric = extras.storyMetric === 'sets' || extras.storyMetric === 'sessions' ? extras.storyMetric : 'volume';
  const timeText = durationLabel(summary.durationSec);
  const volumeText = summary.volumeKg > 0 ? formatVolume(summary.volumeKg, unit) : '—';
  const breakdown = [
    `${summary.strengthSessions} strength`,
    `${summary.runSessions} run${summary.runSessions === 1 ? '' : 's'}`,
    summary.walkSessions ? `${summary.walkSessions} walk${summary.walkSessions === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(', ');
  const aria = `${summary.range?.spanLabel || 'Selected period'}: ${summary.sessions} sessions (${breakdown}), ${timeText} training time, ${volumeText} lifted, ${summary.workingSets} working sets, ${summary.activeDays} active days`;
  const cell = (value, label) => `<div class="pg-summary__cell"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
  const volumeCell = summary.volumeKg > 0
    ? `<button type="button" class="pg-summary__cell pg-summary__cell--action" data-action="open-analytics" data-context="strength-volume" data-parent-context="hub" aria-label="${esc(`${volumeText} lifted — open volume detail`)}"><b>${esc(volumeText)}</b><span>Volume</span></button>`
    : cell('—', 'Volume');
  /** @type {Record<string, string>} */
  const cells = {
    sessions: cell(String(summary.sessions), summary.sessions === 1 ? 'Session' : 'Sessions'),
    time: cell(timeText, 'Time'),
    volume: volumeCell,
    sets: cell(String(summary.workingSets), summary.workingSets === 1 ? 'Set' : 'Sets'),
    active: cell(String(summary.activeDays), summary.activeDays === 1 ? 'Active day' : 'Active days'),
  };
  const order = metric === 'volume'
    ? ['sessions', 'time', 'sets', 'active']
    : metric === 'sets'
      ? ['sessions', 'time', 'volume', 'active']
      : ['time', 'volume', 'sets', 'active'];
  const detail = metric === 'volume'
    ? `<button type="button" class="pg-summary__detail" data-action="open-analytics" data-context="strength-volume" data-parent-context="hub" aria-label="Open volume detail">Volume detail <span aria-hidden="true">→</span></button>`
    : '';
  return `<div class="pg-summary" role="group" aria-label="${esc(aria)}">
      ${order.map((id) => cells[id]).join('')}
      ${detail}
    </div>
    ${summary.durationMissing > 0 ? `<p class="pg-summary__note">Time recorded for ${summary.sessions - summary.durationMissing} of ${summary.sessions} sessions.</p>` : ''}`;
}

function calendarIcon() {
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
    <rect x="3.5" y="5" width="17" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/>
    <path d="M3.5 9.5h17M8 3v4M16 3v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`;
}

/**
 * The standard range chips plus a discreet calendar control for a custom
 * inclusive range. Applying validates local calendar keys and the inclusive
 * order before persisting.
 */
function rangeControlsHTML(extras) {
  const presets = extras.dashboardLabels ? RANGE_PRESETS.map((entry) => ({
    ...entry, label: entry.id === '7d' ? '1W' : entry.id === '30d' ? '1M' : entry.label,
  })) : RANGE_PRESETS;
  const range = extras.range || null;
  const rangeId = range?.id || extras.rangeId || '30d';
  const today = localDayKey(new Date());
  const customActive = rangeId === 'custom';
  const fallbackStart = /** @type {string} */ (addDaysISO(today, -29));
  const startValue = range?.startISO || fallbackStart;
  const endValue = range?.endISO || today;
  return `<div class="pg-range-row">
      ${rangeBar(presets, rangeId)}
      <details class="pg-custom${customActive ? ' is-active' : ''}" data-pg-custom>
        <summary class="pg-custom__toggle" data-pg-custom-toggle aria-label="${esc(customActive && range?.spanLabel ? `Custom date range: ${range.spanLabel}` : 'Choose custom date range')}" title="Custom date range">${calendarIcon()}</summary>
        <div class="pg-custom__panel">
          <div class="pg-custom__head"><strong>Custom range</strong><span>Inclusive local dates</span></div>
          <label class="pg-custom__field"><span>Start</span>
            <input type="date" id="pgCustomStart" data-pg-custom-start value="${esc(startValue)}" max="${esc(today)}" aria-label="Custom range start date">
          </label>
          <label class="pg-custom__field"><span>End</span>
            <input type="date" id="pgCustomEnd" data-pg-custom-end value="${esc(endValue)}" max="${esc(today)}" aria-label="Custom range end date">
          </label>
          <p class="pg-custom__error" role="alert" hidden></p>
          <div class="pg-custom__actions">
            <button type="button" class="pg-custom__apply" data-pg-custom-apply>Apply</button>
            <button type="button" class="pg-custom__cancel" data-pg-custom-cancel>Cancel</button>
          </div>
        </div>
      </details>
    </div>`;
}

/** The two header icons are destinations, not decoration. */
function headerActions(extras) {
  return `<div class="hub-head__actions">
    <button type="button" class="hub-icon-btn" data-action="open-activities"
      aria-label="History" title="History">${icon('history', { size: 20 })}</button>
    <!-- A SCALE, not a gear: the control opens the Units page (ST4), and a
         gear must always mean the Settings destination on this app. -->
    <button type="button" class="hub-icon-btn" data-action="open-settings" data-page="once.units"
      aria-label="Units settings" title="Units settings">${icon('scale', { size: 20 })}</button>
    <details class="pg-method">
      <summary class="hub-icon-btn" aria-label="How this page is calculated"
        title="How this page is calculated">${icon('info', { size: 20 })}</summary>
      <div class="pg-method__panel">
        <p>Every band covers the <strong>range you selected</strong> above, attributed by the real date each session was logged — not by your program week counter, so an archived program's sessions still count towards the period they happened in. <strong>Pulse</strong> is always the current calendar week (as set by your week start), and <strong>Readiness</strong> is always today's read — both ignore the range on purpose, and their labels say so.</p>
        <p>A part-finished period is compared only with the same elapsed days of the previous one, so a Tuesday is never measured against a full seven days. Strength comparisons are same-exercise only. Estimates are labelled as estimates.</p>
      </div>
    </details>
    ${(extras.bands || []).some((entry) => entry && entry.id !== 'reviews' && entry.model?.hasData) ? '<button type="button" class="hub-customize-btn" data-action="share-progress" aria-label="Share a summary of this page">Share</button>' : ''}
    <button type="button" class="hub-customize-btn" data-action="open-customize" data-surface="progress" aria-label="Customize Progress cards">Customize</button>
  </div>`;
}

/**
 * @param {HTMLElement|null} container
 * @param {ReturnType<import('../progress-landing.js').buildProgressLanding>} model
 * @param {string[]} [hidden]
 * @param {{
 *   bands?: Array<{ id: string, collapsed?: boolean, model?: any, error?: string }>,
 *   summary?: any,
 *   dashboardLabels?: boolean,
 *   rangeId?: string,
 *   focus?: string,
 *   focusAvailable?: { strength: boolean, endurance: boolean },
 *   visibleCount?: number,
 *   renderableCount?: number,
 *   hasAnyData?: boolean,
 *   hidden?: string[],
 *   story?: any,
 *   storyMetric?: 'volume'|'sets'|'sessions',
 *   range?: any,
 *   weightUnit?: string,
 *   distanceUnit?: string,
 *   selectedMuscle?: string,
 *   mapMuscle?: string,
 *   muscleFilter?: string,
 * }} [extras]
 */
export function renderProgressHub(container, model, hidden = [], extras = {}) {
  if (!container || !model) return;
  const bands = bandsHTML(extras);
  const visibleCount = Number.isFinite(Number(extras.visibleCount))
    ? Number(extras.visibleCount)
    : Number(extras.bands?.length || 0);
  const summaryHtml = summaryHTML(extras.summary, extras);
  const hiddenIds = Array.isArray(extras.hidden) ? extras.hidden : hidden;
  const overview = overviewHTML(extras.story, {
    metric: extras.storyMetric || 'volume',
    unit: extras.weightUnit || 'kg',
    summaryHtml,
    hidden: hiddenIds,
    selectedMuscle: extras.mapMuscle,
    muscleFilter: extras.muscleFilter,
  });

  // "Nothing is logged yet" is only true when NO band has any data. A weigh-in
  // or a check-in is real data, and saying otherwise above a filled Body or
  // Readiness band read as a bug.
  const intro = model.allEmpty && !extras.hasAnyData
    ? `<div class="ph-empty">
        <p>Nothing is logged yet. Finish a workout or a run and this page starts explaining what changed, and why.</p>
        <button type="button" class="ph-empty__cta" data-action="switch-tab" data-target="workout">Start a workout</button>
      </div>`
    : '';

  container.innerHTML = `
    <div class="hub-head">
      <div>
        <h2 class="hub-title">Progress</h2>
        <p class="hub-sub">Your training, in motion.</p>
      </div>
      ${headerActions(extras)}
    </div>
    <div class="pg-controls">
      ${rangeControlsHTML(extras)}
      <div class="pg-control-row">
        ${focusHTML(extras)}
        <button type="button" class="pg-compare-btn" data-action="open-progress-compare" aria-label="Compare training periods">Compare periods</button>
      </div>
    </div>
    ${overview || summaryHtml}
    ${intro}
    ${visibleCount === 0
      ? `<div class="ph-empty">
          <p>All Progress sections are hidden. Your data is still here — open Customize to bring one back.</p>
          <button type="button" class="ph-empty__cta" data-action="open-customize" data-surface="progress">Customize</button>
        </div>`
      : (Number(extras.renderableCount) === 0
        ? `<div class="ph-empty">
            <p>Nothing to show for this range yet. Widen the range, switch a module on, or log a session.</p>
            <button type="button" class="ph-empty__cta" data-action="open-customize" data-surface="progress">Customize</button>
          </div>`
        : bands)}`;

  // Charts bind pointer/keyboard exploration once; thumbnails read a blob,
  // which is async, so the band must not wait on the disk.
  initInteractiveCharts(container);
  hydratePhotoThumbs(container);
}
