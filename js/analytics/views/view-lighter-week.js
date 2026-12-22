// @ts-check
// =============================================================================
// LIGHTER WEEK SHEET (TI4)
//
// Renders the preview built by `buildLighterWeekPreview`. It only presents the
// exact effective before/after counts; the transaction and persistence live in
// block-deload.js and the app router.
// =============================================================================
import { esc } from './screen-kit.js';
import { displayWeightString } from '../../metrics/weight-unit.js';

const DAY_LABELS = Object.freeze({
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday',
  fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
});

/** @param {number} value @param {string} unit */
function weight(value, unit) {
  return `${displayWeightString(value, unit, { decimals: 1 })} ${unit}`;
}

/** @type {any|null} */
let activePreview = null;

/** @param {any} lift @param {string} unit */
function evidenceHTML(lift, unit) {
  return `<li class="lw-evidence">
    <span class="lw-evidence__lift">${esc(lift.exercise)}</span>
    <span class="lw-evidence__value">${esc(weight(lift.baseline, unit))} → ${esc(weight(lift.recent, unit))} estimated 1RM · ${Number(lift.hard)} of ${Number(lift.rated)} rated sets within 1 rep of failure</span>
    ${lift.latestActivityId ? `<button type="button" class="pg-block__link lw-evidence__link" data-action="open-activity-detail" data-activity-id="${esc(lift.latestActivityId)}" data-coaching-return="1">View latest workout</button>` : ''}
  </li>`;
}

/** @param {any} preview @param {{ unit?: string }} [options] */
export function lighterWeekHTML(preview, { unit = 'kg' } = {}) {
  const evidence = Array.isArray(preview.evidence) ? preview.evidence : [];
  const visible = evidence.slice(0, 3);
  const rest = evidence.slice(3);
  const visibleRows = visible.map((lift) => evidenceHTML(lift, unit)).join('');
  const folded = rest.length
    ? `<details class="lw-more">
        <summary>Show all ${evidence.length} lifts</summary>
        <ul class="lw-evidence-list">${rest.map((lift) => evidenceHTML(lift, unit)).join('')}</ul>
      </details>`
    : '';
  const days = new Map();
  for (const row of preview.rows || []) {
    if (!days.has(row.dayKey)) days.set(row.dayKey, []);
    days.get(row.dayKey).push(row);
  }
  const rows = [...days.entries()].map(([dayKey, entries]) => `<div class="lw-day">
    <h4 class="lw-day__title">${esc(entries[0]?.dayTitle || DAY_LABELS[dayKey] || dayKey)}</h4>
    ${entries.map((row) => `<p class="lw-row">${esc(row.lift)} · <strong>${row.changed ? `${row.before} → ${row.after}` : `${row.after}`} sets</strong></p>`).join('')}
  </div>`).join('');
  return `<p class="lw-meta">Week ${Number(preview.week)} · ${esc(preview.planName || '')}</p>
    <section class="lw-section" aria-labelledby="lwEvidenceTitle">
      <h4 id="lwEvidenceTitle">Recent workouts</h4>
      <ul class="lw-evidence-list">${visibleRows}</ul>
      ${folded}
    </section>
    <section class="lw-section" aria-labelledby="lwSetsTitle">
      <h4 id="lwSetsTitle">Proposed working sets</h4>
      ${rows}
      <p class="pg-block__note lw-change-note">This changes planned sets for one week.</p>
      <p class="pg-block__note">Reps, load targets and runs stay as planned.</p>
    </section>
    <p id="lighterWeekStatus" class="lw-status" role="status" aria-live="polite"></p>`;
}

/** @param {any} preview @param {{ unit?: string }} [options] */
export function renderLighterWeekSheet(preview, { unit = 'kg' } = {}) {
  const body = document.getElementById('lighterWeekBody');
  const apply = /** @type {HTMLButtonElement|null} */ (document.getElementById('lighterWeekApply'));
  if (!body || !apply) return false;
  activePreview = preview;
  body.innerHTML = lighterWeekHTML(preview, { unit });
  apply.dataset.action = 'apply-lighter-week';
  apply.disabled = false;
  apply.textContent = `Apply to week ${Number(preview.week)}`;
  return true;
}

/** Show the terminal state when the week can no longer be changed. */
export function renderLighterWeekUnavailable() {
  const body = document.getElementById('lighterWeekBody');
  const apply = /** @type {HTMLButtonElement|null} */ (document.getElementById('lighterWeekApply'));
  activePreview = null;
  if (body) {
    body.innerHTML = `<p class="lw-status" role="status">This week is no longer available to change.</p>`;
  }
  if (apply) {
    apply.dataset.action = 'close-lighter-week';
    apply.disabled = false;
    apply.textContent = 'Close';
  }
}

export function clearLighterWeekSheet() {
  activePreview = null;
  const body = document.getElementById('lighterWeekBody');
  if (body) body.innerHTML = '';
  const apply = /** @type {HTMLButtonElement|null} */ (document.getElementById('lighterWeekApply'));
  if (apply) {
    apply.dataset.action = 'apply-lighter-week';
    apply.disabled = true;
    apply.textContent = 'Apply';
  }
}

export function activeLighterWeekPreview() {
  return activePreview;
}

/** @param {string} message */
export function setLighterWeekStatus(message) {
  const status = document.getElementById('lighterWeekStatus');
  if (status) status.textContent = message;
}
