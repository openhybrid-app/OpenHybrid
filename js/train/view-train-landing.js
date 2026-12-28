// @ts-check
// =============================================================================
// TRAIN LANDING VIEW (js/train/view-train-landing.js) — Train 2.0
//
// Train is the workout preparation and execution destination. It keeps the
// complete prescription preview (exercise, sets × reps, previous performance),
// then offers preparation context (setup, duration estimate, target muscles,
// effort/rest targets) and a clearly secondary "More ways to train" group:
// choose another workout, start empty, repeat a previous session, or start a
// saved routine. The active workout remains the one primary action.
// =============================================================================

import { esc } from '../analytics/views/screen-kit.js';
import { icon } from '../ui/icons.js';
import { todayCardHTML } from '../home/today-card.js';
import { observeWeekRail, weekPanelHTML } from '../home/week-panel.js';

let _trainExpanded = false;
let _trainExpandedDate = null;

function fullDateLabel(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

function humanRecoveryStatus(status) {
  const map = {
    'Rest Advised': 'Needs rest', 'Needs rest': 'Needs rest', Peak: 'Peak', Ready: 'Ready',
    Moderate: 'Moderate', Low: 'Low', 'Developing read': 'Developing read', 'Limited signal': 'Limited signal',
    'Building your baseline': 'Building your usual range', 'Not up to date': 'Not up to date',
  };
  const value = String(status || 'Recovery');
  return map[value] || value;
}

function todayDateISO(model) {
  const todayCell = model?.week?.days?.find((cell) => cell.isToday);
  if (todayCell?.date) return todayCell.date;
  return '';
}

function secondaryHTML(today) {
  const secondary = today?.secondary;
  if (!secondary) return '';
  if (secondary.action === today.primary?.action && secondary.action === 'open-program-workout-picker') return '';
  const attrs = [
    `data-action="${esc(secondary.action)}"`,
    secondary.target ? `data-target="${esc(secondary.target)}"` : '',
    secondary.day ? `data-day="${esc(secondary.day)}"` : '',
    secondary.date ? `data-date="${esc(secondary.date)}"` : '',
  ].filter(Boolean).join(' ');
  return `<div class="v7-alt-links"><button type="button" class="v7-quiet tl-today__secondary" ${attrs}>${esc(secondary.label)} ${icon('chevron-right', { size: 16 })}</button></div>`;
}

function prepHTML(today, model) {
  const prep = model.prep || {};
  const hasStrength = (prep.exerciseCount || 0) > 0;
  const setupRows = [];
  if (prep.equipmentName) setupRows.push(`<div class="tl-prep-row"><span>Equipment profile</span><strong>${esc(prep.equipmentName)}</strong></div>`);
  if (prep.durationLabel) setupRows.push(`<div class="tl-prep-row"><span>Estimated time</span><strong>${esc(prep.durationLabel)}</strong></div>`);
  if (hasStrength) {
    setupRows.push(`<div class="tl-prep-row"><span>Planned work</span><strong>${prep.exerciseCount} exercise${prep.exerciseCount === 1 ? '' : 's'} · ${prep.workingSets} working set${prep.workingSets === 1 ? '' : 's'}</strong></div>`);
  }
  const muscles = Array.isArray(prep.targetMuscles) && prep.targetMuscles.length
    ? `<ul class="tl-target-chips" aria-label="Target muscles">${prep.targetMuscles.map((label) => `<li>${esc(label)}</li>`).join('')}</ul>`
    : `<p class="tl-workspace-note">${today.state === 'rest' ? 'Recovery day — no target muscles are scheduled.' : 'No mapped muscle groups for this session.'}</p>`;
  const effortRows = (model.exercises || [])
    .filter((exercise) => exercise.effort || exercise.restSec)
    .map((exercise) => {
      const bits = [];
      if (exercise.effort) bits.push(exercise.effort);
      if (exercise.restSec) bits.push(`Rest ${Math.round(Number(exercise.restSec))}s`);
      return `<div class="tl-prep-row"><span>${esc(exercise.name)}</span><strong>${esc(bits.join(' · '))}</strong></div>`;
    }).join('');
  const effortBlock = effortRows || `<p class="tl-workspace-note">No RIR/RPE range or rest target is prescribed here — use your exercise preference or rate effort as you log.</p>`;
  const recovery = prep.recovery || null;
  const recoveryStatus = recovery ? humanRecoveryStatus(recovery.status) : '';
  const recoveryObservations = recovery && Array.isArray(recovery.observations) ? recovery.observations.slice(0, 2) : [];
  const recoverySection = recovery?.available
    ? `<div class="tl-prep-section tl-prep-recovery" id="trainRecoveryContext" data-decision-kind="${esc(recovery.decision?.kind || '')}">
        <div class="tl-prep-recovery__head">
          <p class="tl-prep-section__label">Recovery</p>
          <span class="tl-prep-recovery__updated">${esc(recovery.updatedText || '')}</span>
        </div>
        <div class="tl-prep-recovery__summary">
          ${recovery.score != null
            ? `<div class="tl-prep-recovery__score"><strong>${esc(String(recovery.score))}</strong><span>/ 100</span></div>`
            : ''}
          <div class="tl-prep-recovery__status">
            <strong>${esc(recoveryStatus)}</strong>
            ${recoveryObservations.length ? `<span>${esc(recoveryObservations.join(' · '))}</span>` : ''}
          </div>
        </div>
        <p class="tl-prep-recovery__decision">${esc(recovery.sentence)}</p>
      </div>
      <div id="trainAdjustmentSlot" class="tl-adjust-slot" hidden aria-hidden="true"></div>`
    : '';
  return `<details class="tl-prep-details"${recovery?.meaningful ? ' open' : ''}>
    <summary><span>Preparation &amp; targets</span></summary>
    <div class="tl-prep-body">
      ${recoverySection}
      ${setupRows.length ? `<div class="tl-prep-section"><p class="tl-prep-section__label">Session setup</p>${setupRows.join('')}</div>` : ''}
      <div class="tl-prep-section"><p class="tl-prep-section__label">Target muscles</p>${muscles}</div>
      <div class="tl-prep-section"><p class="tl-prep-section__label">Effort &amp; rest targets</p>${effortBlock}</div>
      <div class="tl-prep-section"><p class="tl-prep-section__label">Substitutions</p><p class="tl-workspace-note">Swap an exercise inside the workout if needed; already-completed sets keep the exercise you performed.</p></div>
    </div>
  </details>`;
}

function moreWaysHTML(model) {
  const today = model?.today;
  const routines = Array.isArray(model?.routines) ? model.routines : [];
  const resumable = !!model?.resumable;
  const chooseDuplicate = today?.primary?.action === 'open-program-workout-picker'
    || today?.secondary?.action === 'open-program-workout-picker';
  const routineRows = routines.map((routine) => {
    const summary = routine.summary || {};
    const meta = [`${summary.exercises || 0} exercise${summary.exercises === 1 ? '' : 's'}`, `${summary.workingSets || 0} ${summary.workingSets === 1 ? 'set' : 'sets'}`];
    if (summary.minutes != null) meta.push(`~${summary.minutes} min`);
    return `<div class="tl-routine-quick">
      <span class="tl-routine-quick__copy"><strong>${esc(routine.name)}</strong><small>${esc(meta.join(' · '))}</small></span>
      <button type="button" class="tl-routine-quick__start" data-action="start-routine" data-routine-id="${esc(routine.id)}">Start routine</button>
    </div>`;
  }).join('');
  const yesterday = model?.lastWorkoutId
    ? `<button type="button" class="tl-way-row" data-action="show-copy-workouts">
        <span class="tl-way-row__icon" aria-hidden="true">${icon('copy', { size: 18 })}</span>
        <span class="tl-way-row__copy"><strong>Repeat a previous workout</strong><small>Copy a completed strength session</small></span>
        <span class="tl-way-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
      </button>`
    : `<button type="button" class="tl-way-row" disabled aria-disabled="true">
        <span class="tl-way-row__icon" aria-hidden="true">${icon('copy', { size: 18 })}</span>
        <span class="tl-way-row__copy"><strong>Repeat a previous workout</strong><small>Complete a strength session first</small></span>
        <span class="tl-way-row__arrow" aria-hidden="true"></span>
      </button>`;
  return `<section class="tl-more-ways" aria-labelledby="trainMoreWaysTitle">
    <h2 id="trainMoreWaysTitle" class="tl-more-ways__title">More ways to train</h2>
    ${resumable ? '<p class="tl-workspace-note tl-workspace-note--resume">Resume your active workout first — starting another will ask before anything changes.</p>' : ''}
    ${!chooseDuplicate ? `<button type="button" class="tl-way-row" data-action="open-program-workout-picker">
      <span class="tl-way-row__icon" aria-hidden="true">${icon('calendar', { size: 18 })}</span>
      <span class="tl-way-row__copy"><strong>Choose another workout</strong><small>Pick a different scheduled day</small></span>
      <span class="tl-way-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>` : ''}
    <button type="button" class="tl-way-row" data-action="start-empty-workout">
      <span class="tl-way-row__icon" aria-hidden="true">${icon('plus', { size: 18 })}</span>
      <span class="tl-way-row__copy"><strong>Start empty workout</strong><small>Log a spontaneous session, exercise by exercise</small></span>
      <span class="tl-way-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>
    <button type="button" class="tl-way-row" data-action="open-quick-builder">
      <span class="tl-way-row__icon" aria-hidden="true">${icon('sparkle', { size: 18 })}</span>
      <span class="tl-way-row__copy"><strong>Build a workout</strong><small>Time, focus and equipment — local and offline</small></span>
      <span class="tl-way-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>
    <button type="button" class="tl-way-row" data-action="open-schedule-sheet">
      <span class="tl-way-row__icon" aria-hidden="true">${icon('calendar', { size: 18 })}</span>
      <span class="tl-way-row__copy"><strong>Schedule &amp; missed sessions</strong><small>Availability, fixed activities and undecided sessions</small></span>
      <span class="tl-way-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>
    <button type="button" class="tl-way-row" data-action="open-environment-sheet">
      <span class="tl-way-row__icon" aria-hidden="true">${icon('dumbbell', { size: 18 })}</span>
      <span class="tl-way-row__copy"><strong>Gym &amp; equipment</strong><small>Switch environments, machine setup notes and increments</small></span>
      <span class="tl-way-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>
    ${model?.returnAfterBreak?.available ? `<button type="button" class="tl-way-row" data-action="open-return-sheet">
      <span class="tl-way-row__icon" aria-hidden="true">${icon('activity', { size: 18 })}</span>
      <span class="tl-way-row__copy"><strong>Returning after a break?</strong><small>${esc(model.returnAfterBreak.summary)}</small></span>
      <span class="tl-way-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>` : ''}
    <div class="tl-routines-inline" aria-label="Saved routines">
      <p class="tl-prep-section__label">Saved routines</p>
      ${routineRows || '<p class="tl-workspace-note">No saved routines yet. Save a day from Plans or a finished workout to reuse it here.</p>'}
    </div>
    ${yesterday}
  </section>`;
}

function quickStartHTML(actions) {
  const list = Array.isArray(actions) ? actions : [];
  if (!list.length) return '';
  const conditioning = { action: 'open-conditioning-timer', label: 'Conditioning', icon: 'bolt', hint: 'Start a timed HIIT, F45 or conditioning session' };
  const items = [...list, conditioning];
  return `<section class="tl-section v7-train-tools" aria-labelledby="trainQuickStartTitle">
    <h2 id="trainQuickStartTitle" class="v7-support-title tl-section__title">Log an activity</h2>
    <p class="tl-section__intro">Unplanned run, walk, fast or timed conditioning — separate from your strength plan.</p>
    <div class="tl-quick v7-quick-start">
      ${items.map((item) => `<button type="button" class="tl-quick__item v7-quick-link" data-action="${esc(item.action)}" aria-label="${esc(item.hint)}">
        <span class="tl-quick__icon v7-quick-link__icon">${icon(item.icon, { size: 20 })}</span>
        <span class="tl-quick__label">${esc(item.label)}</span>
      </button>`).join('')}
    </div>
  </section>`;
}

function libraryHTML() {
  return `<section class="tl-section v7-train-library" aria-labelledby="trainLibraryTitle">
    <h2 id="trainLibraryTitle" class="v7-support-title">Exercise library</h2>
    <button type="button" class="v7-row v7-row--button tl-section__more tl-library-row" data-action="open-exercise-library">
      <span class="v7-row__icon" aria-hidden="true">${icon('book', { size: 20 })}</span>
      <span class="v7-row__copy"><strong>Exercise library</strong><small>Find a lift or view technique</small></span>
      <span class="v7-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>
  </section>`;
}

function recentHTML(recent) {
  if (!recent?.length) {
    return `<section class="tl-section tl-recent-section" aria-labelledby="trainRecentTitle">
      <div class="v7-section-head"><h2 id="trainRecentTitle" class="v7-support-title">Recent</h2><button type="button" class="v7-quiet tl-section__more" data-action="open-activities">History ${icon('chevron-right', { size: 16 })}</button></div>
      <p class="v7-empty-line small">No dated activities yet. Logged workouts and runs appear here.</p>
    </section>`;
  }
  return `<section class="tl-section tl-recent-section" aria-labelledby="trainRecentTitle">
    <div class="v7-section-head"><h2 id="trainRecentTitle" class="v7-support-title">Recent</h2><button type="button" class="v7-quiet tl-section__more" data-action="open-activities">History ${icon('chevron-right', { size: 16 })}</button></div>
    ${recent.map((row) => `<button type="button" class="tl-recent__row v7-row v7-row--button" data-action="open-activity-detail" data-activity-id="${esc(row.id)}">
      <span class="v7-row__icon" aria-hidden="true">${icon(row.kind === 'run' ? 'run' : 'dumbbell', { size: 20 })}</span>
      <span class="v7-row__copy tl-recent__body">
        <strong class="tl-recent__title">${esc(row.title)}</strong>
        <small class="tl-recent__meta">${esc(row.dateLabel)}${row.subtitle ? ` · ${esc(row.subtitle)}` : ''}</small>
      </span>
      <span class="v7-row__arrow tl-recent__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>`).join('')}
  </section>`;
}

function toggleTrainSheet(container, button) {
  const card = button.closest('.today-card');
  if (!card || !card.classList.contains('is-collapsible')) return false;
  const expanded = card.classList.contains('is-collapsed');
  _trainExpanded = !!expanded;
  card.classList.toggle('is-collapsed', !_trainExpanded);
  for (const control of card.querySelectorAll('[data-action="toggle-today-card"]')) {
    control.setAttribute('aria-expanded', String(_trainExpanded));
  }
  if (!_trainExpanded && button.getBoundingClientRect().top < 0) {
    try { button.scrollIntoView({ block: 'nearest' }); } catch (_) { /* ignore */ }
  }
  const status = container.querySelector('.v7-week-status');
  if (status) status.textContent = _trainExpanded ? 'All exercises shown' : 'Exercise preview collapsed';
  return true;
}

/**
 * @param {HTMLElement|null} container
 * @param {ReturnType<import('./train-landing.js').buildTrainLanding>} model
 */
export function renderTrainLanding(container, model) {
  if (!container || !model) return;
  const dateISO = todayDateISO(model);
  if (_trainExpandedDate !== dateISO) {
    _trainExpandedDate = dateISO;
    _trainExpanded = false;
  }
  const today = model.today;
  const expanded = (today.state === 'ready') && _trainExpanded;
  const sheet = todayCardHTML(today, {
    surface: 'train',
    expanded,
    previewDensity: 'standard',
    trainSetup: { equipmentName: model.prep?.equipmentName || '', durationLabel: model.prep?.durationLabel || '' },
  });
  const weekHtml = model.weekPanel
    ? weekPanelHTML(model.weekPanel)
    : '';
  container.innerHTML = `
    <header class="tl-head v7-header">
      <h1 class="tl-title">Train</h1>
    </header>
    <div class="v7-context"><strong id="trainDateLabel">${esc(fullDateLabel(dateISO))}</strong></div>
    <div class="v7-layout-wrap">
    <div class="v7-layout">
      <div class="v7-session-col">
        <div class="tl-today-mount">${sheet}</div>
        ${secondaryHTML(today)}
        ${prepHTML(today, model)}
        ${moreWaysHTML(model)}
      </div>
      <aside class="v7-aside-col" aria-label="Schedule and quick starts">
        <section class="home-week v7-week" id="trainWeek" aria-labelledby="trainWeekLabel">
          <div class="home-week__rail" id="trainWeekRail">${weekHtml}</div>
        </section>
        ${quickStartHTML(model.quickStart)}
      </aside>
      <div class="v7-tail-col">
        ${libraryHTML()}
        ${recentHTML(model.recent)}
      </div>
    </div>
    </div>
    <span class="v7-week-status sr-only" role="status" aria-live="polite"></span>`;

  observeWeekRail(container);

  container.onclick = (event) => {
    const target = /** @type {HTMLElement|null} */ (event.target instanceof Element ? event.target : null);
    const toggle = target?.closest?.('[data-action="toggle-today-card"]');
    if (toggle) {
      event.preventDefault();
      toggleTrainSheet(container, toggle);
    }
  };
}
