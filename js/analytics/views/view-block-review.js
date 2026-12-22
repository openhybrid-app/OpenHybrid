// @ts-check
// =============================================================================
// BLOCK REVIEW — presenter for TI3 (js/analytics/block-review.js)
//
// One flat, divider-separated review: planned capture, saved set scope,
// comparable lifts and at most one observation. The model owns every claim.
// =============================================================================
import { esc } from './screen-kit.js';
import { buildBlockReview } from '../block-review.js';
import { evaluateLighterWeek } from '../lighter-week.js';
import { weightUnitOf } from '../utils.js';
import { getProgramById } from '../../state.js';
import { displayWeightString } from '../../metrics/weight-unit.js';
import { formatDayMonthShort } from '../../dates.js';
import { plural } from '../../util.js';

const DAY_LABELS = Object.freeze({
  mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun',
});

/** @param {number|null} value @param {string} unit */
function weightText(value, unit) {
  return value == null ? '—' : `${displayWeightString(value, unit, { decimals: 1 })} ${unit}`;
}

/** @param {string} startISO @param {string} endISO */
function rangeText(startISO, endISO) {
  const start = formatDayMonthShort(startISO);
  const end = formatDayMonthShort(endISO);
  return start && end ? `${start} – ${end}` : 'Date unavailable';
}

/** @param {string} day */
function dayText(day) {
  return DAY_LABELS[day] || day;
}

/** @param {string} direction */
function directionText(direction) {
  if (direction === 'higher') return 'Higher estimate';
  if (direction === 'lower') return 'Lower estimate';
  return 'Similar estimate';
}

/** @param {any} model */
function scheduledRowsHTML(model) {
  const schedule = model.schedule;
  if (!schedule.rows.length) return '';
  const rows = schedule.rows.map((row, index) => {
    const date = formatDayMonthShort(row.dateISO) || 'Date unavailable';
    const title = row.dayTitle ? ` · ${esc(row.dayTitle)}` : '';
    const logged = row.loggedDate && row.loggedDate !== row.dateISO
      ? `<span class="pg-block__row-note">Logged ${esc(formatDayMonthShort(row.loggedDate))}</span>`
      : '';
    const body = `<span class="pg-block__row-date">${esc(date)}${title}</span>${logged}<span class="pg-block__row-status">${esc(row.label)}</span>`;
    if (!row.activityId) {
      return `<div class="pg-block__row">${body}</div>`;
    }
    return `<button type="button" class="pg-block__row pg-block__row--link" id="blockSession-${index}" data-action="open-activity-detail" data-activity-id="${esc(row.activityId)}" data-coaching-return="1">${body}<span class="pg-block__row-arrow" aria-hidden="true">›</span></button>`;
  }).join('');
  return `<details class="pg-block__details" id="blockScheduledDetails">
    <summary>Show scheduled sessions</summary>
    <div class="pg-block__rows">${rows}</div>
  </details>`;
}

/** @param {any} model */
function plannedHTML(model) {
  const schedule = model.schedule;
  if (schedule.status === 'none') {
    return `<p class="pg-block__state">${esc(schedule.reason || 'No strength sessions scheduled in the available plan weeks.')}</p>`;
  }
  if (schedule.status === 'unavailable') {
    return `<p class="pg-block__state">${esc(schedule.reason || 'Plan schedule unavailable for this period.')}</p>`;
  }
  if (schedule.status === 'incomplete') {
    return `<p class="pg-block__state">${esc(schedule.reason || 'Schedule incomplete for this block')}</p>
      <p class="pg-block__note">Compared with your current schedule for this plan.</p>
      ${scheduledRowsHTML(model)}`;
  }
  return `<p class="pg-block__count"><strong>${schedule.logged} of ${schedule.planned}</strong> had strength work logged</p>
    <p class="pg-block__note">${schedule.finished} finished · ${schedule.loggedNotFinished} logged but not finished · ${schedule.missed} with no strength logged</p>
    <p class="pg-block__note">Compared with your current schedule for this plan.</p>
    ${scheduledRowsHTML(model)}`;
}

/** @param {any} model @param {string} unit */
function workingSetsHTML(model, unit) {
  const targets = model.setTargets;
  const recorded = model.recorded;
  const target = targets.available
    ? `<p class="pg-block__count"><strong>${targets.done} of ${targets.planned}</strong> planned sets logged in ${targets.workouts} ${plural(targets.workouts, 'saved workout')}</p>
      <p class="pg-block__note">Set targets at finish. Logged counts reflect saved edits.</p>`
    : '<p class="pg-block__state">Saved set targets unavailable for this period.</p>';
  const incomplete = targets.incomplete > 0
    ? `<p class="pg-block__note">${targets.incomplete} ${plural(targets.incomplete, 'saved workout')} ${targets.incomplete === 1 ? 'has' : 'have'} incomplete set targets.</p>`
    : '';
  const all = `<p class="pg-block__note">${recorded.workingSets} working sets across ${recorded.sessions} strength ${plural(recorded.sessions, 'workout')} in the block</p>`;
  const outside = recorded.outsidePlanSessions > 0
    ? '<p class="pg-block__note">Includes strength workouts outside this plan.</p>'
    : '';
  const volume = recorded.sessions > 0
    ? `<button type="button" class="pg-block__link" data-action="open-analytics" data-context="muscle-load">View muscle volume →</button>`
    : '';
  // The unit is used by the target copy only through the counts; keep it in the
  // signature so a future tonnage line cannot silently drop unit conversion.
  void unit;
  return `${target}${incomplete}${all}${outside}${volume}`;
}

/** @param {any} comparison @param {string} unit @param {number} index */
function evidenceRows(comparison, unit, index) {
  const rows = [];
  for (const [period, half] of [['Earlier', comparison.earlier], ['Later', comparison.later]]) {
    half.dates.forEach((entry, dateIndex) => {
      const date = formatDayMonthShort(entry.date) || 'Date unavailable';
      const setText = `${displayWeightString(entry.weight, unit, { decimals: 1 })} ${unit} × ${entry.reps}`;
      const estimate = `${displayWeightString(entry.estimate, unit, { decimals: 1 })} ${unit}`;
      const dateCell = entry.activityId
        ? `<button type="button" class="pg-block__table-link" id="blockCompare-${index}-${period}-${dateIndex}" data-action="open-activity-detail" data-activity-id="${esc(entry.activityId)}" data-coaching-return="1">${esc(date)}</button>`
        : `${esc(date)}<span class="pg-block__table-missing">Source workout unavailable</span>`;
      rows.push(`<tr><td>${esc(period)}</td><td>${dateCell}</td><td>${esc(setText)}</td><td>${esc(estimate)}</td></tr>`);
    });
  }
  return rows.join('');
}

/** @param {any} comparison @param {string} unit @param {number} index */
function comparisonHTML(comparison, unit, index) {
  const a = displayWeightString(comparison.earlier.median, unit, { decimals: 1 });
  const b = displayWeightString(comparison.later.median, unit, { decimals: 1 });
  return `<article class="pg-block__compare">
    <div class="pg-block__compare-head">
      <strong>${esc(comparison.exercise)}</strong>
      <span>${esc(a)} → ${esc(b)} ${esc(unit)} estimated 1RM</span>
    </div>
    <p class="pg-block__compare-meta">${esc(dayText(comparison.day))} · ${esc(rangeText(comparison.earlier.startISO, comparison.earlier.endISO))} / ${esc(rangeText(comparison.later.startISO, comparison.later.endISO))} · ${esc(directionText(comparison.direction))}</p>
    <details class="pg-block__details" id="blockCompareDetails-${index}">
      <summary>Show comparison data</summary>
      <table class="pg-block__table">
        <thead><tr><th scope="col">Period</th><th scope="col">Date</th><th scope="col">Set</th><th scope="col">Estimate</th></tr></thead>
        <tbody>${evidenceRows(comparison, unit, index)}</tbody>
      </table>
    </details>
  </article>`;
}

/** @param {any} model @param {string} unit */
function comparisonsHTML(model, unit) {
  if (!model.comparisons.length) {
    return `<p class="pg-block__state"><strong>Not enough comparable workouts</strong><br>Log the same lift in at least two workouts in each half to compare.</p>`;
  }
  const first = model.comparisons.slice(0, 3).map((comparison, index) => comparisonHTML(comparison, unit, index)).join('');
  const rest = model.comparisons.slice(3);
  if (!rest.length) return first;
  const later = rest.map((comparison, index) => comparisonHTML(comparison, unit, index + 3)).join('');
  return `${first}<details class="pg-block__details" id="blockAllComparisonsDetails"><summary>Show all comparable lifts</summary>${later}</details>`;
}

/** @param {any} model @param {{ editable?: boolean, programId?: string|null, currentWeek?: number|null, lighter?: any }} [options] */
function actionHTML(model, { editable = false, programId = null, currentWeek = null, lighter = null } = {}) {
  if (lighter?.eligible && lighter.nextWeek && editable) {
    return `<p class="pg-block__note">${esc(lighter.summary)}</p>
      <button type="button" class="pg-block__action" data-action="open-lighter-week" data-week="${lighter.nextWeek}">Review a lighter week</button>`;
  }
  if (lighter?.eligible && lighter.nextWeek) {
    return `<p class="pg-block__note">${esc(lighter.summary)}</p>
      <p class="pg-block__note">A lighter week can be previewed on a personal plan.</p>
      ${programId && currentWeek ? `<button type="button" class="pg-block__link" id="blockPlanLink" data-action="open-program-detail" data-program-id="${esc(programId)}" data-week="${esc(String(currentWeek))}" data-coaching-return="1">View plan →</button>` : ''}`;
  }
  if (lighter?.reason === 'already-deload' && lighter.nextWeek) {
    return `<p class="pg-block__note">Week ${lighter.nextWeek} is already a deload.</p>`;
  }
  if (programId && currentWeek) {
    return `<button type="button" class="pg-block__link" id="blockPlanLink" data-action="open-program-detail" data-program-id="${esc(programId)}" data-week="${esc(String(currentWeek))}" data-coaching-return="1">View this week’s plan →</button>`;
  }
  return '';
}

/** @param {any} model @param {{ unit?: string, deload?: { editable?: boolean }, programId?: string|null, currentWeek?: number|null, lighter?: any }} [options] */
export function blockReviewHTML(model, { unit = 'kg', deload = null, programId = null, currentWeek = null, lighter = null } = {}) {
  if (!model) return '';
  return `<section class="pg-block" aria-labelledby="blockReviewTitle">
    <h2 class="pg-block__title" id="blockReviewTitle">Block Review</h2>
    <p class="pg-block__range">${esc(model.label)} · ${model.weeks} completed calendar weeks</p>
    ${model.planName ? `<p class="pg-block__plan">${esc(model.planName)}${model.activationLabel ? ` · ${esc(model.activationLabel)}` : ''}</p>` : ''}

    <section class="pg-block__section" aria-labelledby="blockPlannedTitle">
      <h3 id="blockPlannedTitle">Planned strength sessions</h3>
      ${plannedHTML(model)}
    </section>

    <section class="pg-block__section" aria-labelledby="blockSetsTitle">
      <h3 id="blockSetsTitle">Working sets</h3>
      ${workingSetsHTML(model, unit)}
    </section>

    <section class="pg-block__section" aria-labelledby="blockComparableTitle">
      <h3 id="blockComparableTitle">Comparable lifts</h3>
      ${comparisonsHTML(model, unit)}
    </section>

    <section class="pg-block__section" aria-labelledby="blockReviewActionTitle">
      <h3 id="blockReviewActionTitle">What to review</h3>
      <p class="pg-block__observation">${esc(model.observation)}</p>
      ${actionHTML(model, { editable: !!deload?.editable, programId, currentWeek, lighter })}
    </section>
  </section>`;
}

/**
 * Mount on Review → Month. A failure leaves the calendar report available and
 * offers a local retry; it never blanks the surrounding Month view.
 * @param {any} state
 */
/** @param {any} state @param {{ todayISO?: string }} [options] */
export function renderBlockReview(state, { todayISO } = {}) {
  const host = document.getElementById('blockReviewContainer');
  if (!host) return false;
  try {
    const program = getProgramById(state?.activeProgramId);
    const model = buildBlockReview(state, { program, todayISO });
    const editable = Array.isArray(state?.customPrograms)
      && state.customPrograms.some((entry) => entry?.id === program?.id);
    const currentWeek = Number.parseInt(String(state?.currentWeek), 10) || null;
    const lighter = evaluateLighterWeek(model, { program, state, todayISO });
    host.innerHTML = blockReviewHTML(model, {
      unit: weightUnitOf(state),
      deload: { editable },
      programId: program?.id || state?.activeProgramId || null,
      currentWeek,
      lighter,
    });
    host.hidden = false;
    return true;
  } catch (error) {
    console.error('Block review failed to render', error);
    host.hidden = false;
    host.innerHTML = `<section class="pg-block" aria-labelledby="blockReviewErrorTitle">
      <h2 class="pg-block__title" id="blockReviewErrorTitle">Block Review</h2>
      <p class="pg-block__state">Couldn’t calculate Block Review.</p>
      <button type="button" class="pg-block__link" data-block-retry="1">Try again</button>
    </section>`;
    const retry = host.querySelector('[data-block-retry="1"]');
    if (retry instanceof HTMLElement) retry.addEventListener('click', () => renderBlockReview(state));
    return false;
  }
}
