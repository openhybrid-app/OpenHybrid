// @ts-check
// =============================================================================
// MUSCLE LOAD — selected-period credited sets, then the current week guide.
//
// The period question is "where did the work go?" and the answer is the ranked
// weighted-set list. The body map and the current-week guide are optional
// evidence below it; they never replace the period numbers or silently borrow
// the current week's dates.
// =============================================================================
import { formatWeekRange, localDayKey } from '../../dates.js';
import { buildMuscleLoadModel } from '../muscle-load.js';
import { buildMuscleModel } from '../muscles.js';
import { muscleHeatmapHTML } from '../../home/body-heatmap.js';
import { resolveProgramForState } from '../../state.js';
import { resolveRange } from '../ranges.js';
import { stateBlock } from './band-kit.js';
import { esc } from './screen-kit.js';

const WEEK_HIDDEN = 'hybrid_engine_ui_volume_guide_return';

/** One decimal maximum, grouped; rows and hero use the same precision. */
function creditText(value) {
  const number = Number(value) || 0;
  return number.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

/** @param {number} value */
function weightedSetsText(value) {
  const number = Number(value) || 0;
  return `${creditText(number)} ${number === 1 ? 'weighted set' : 'weighted sets'}`;
}

/** @param {number|null} days */
function trainedText(days) {
  if (days == null) return 'No recent work';
  if (days === 0) return 'Trained today';
  if (days === 1) return 'Trained yesterday';
  return `${days} days ago`;
}

/** @param {any[]} muscles */
function attentionOrder(muscles) {
  const rank = { low: 0, high: 1, ok: 2, neutral: 3 };
  return [...muscles].sort((a, b) =>
    (rank[a.status?.tone] ?? 9) - (rank[b.status?.tone] ?? 9)
    || b.logged.total - a.logged.total
    || a.name.localeCompare(b.name));
}

/** @param {any} week */
function weekGuideHTML(week) {
  if (!week || !Array.isArray(week.muscles) || !week.muscles.length) return '';
  const focus = attentionOrder(week.muscles.filter((row) => row.priority !== 'track'));
  const tracked = attentionOrder(week.muscles.filter((row) => row.priority === 'track'));
  const summary = week.summary.focusCount > 0
    ? `<p class="ml-week__summary">${week.summary.inRangeCount} of ${week.summary.focusCount} focus muscles in the typical range</p>`
    : '';
  const rowHTML = (row) => `<div class="ml-week-row">
    <div class="ml-week-row__head">
      <strong>${esc(row.name)}</strong>
      <span>${weightedSetsText(row.logged.total)}</span>
    </div>
    ${row.reference ? `<p class="ml-week-row__ref">Typical range ${creditText(row.reference.min)}–${creditText(row.reference.max)} weighted sets this week</p>` : ''}
    <p class="ml-week-row__meta">${esc(row.status?.label || '')}${row.planned?.total > 0 ? ` · ${creditText(row.planned.total)} planned` : ''} · ${esc(trainedText(row.daysSince))}</p>
  </div>`;
  const section = (title, rows) => (rows.length
    ? `<h3 class="ml-week__heading">${esc(title)}</h3>${rows.map(rowHTML).join('')}`
    : '');
  const rowsExist = focus.length || tracked.length;
  return `<details class="ml-disclosure ml-week" id="muscleWeekGuide">
    <summary>
      <span>This week’s volume guide</span>
      <small>${esc(formatWeekRange(week.weekStart, week.weekEnd) || 'Current week')}</small>
    </summary>
    <div class="ml-week__body">
      ${summary}
      ${section('Focus muscles', focus)}
      ${section('Tracked only', tracked)}
      ${rowsExist ? '<button type="button" class="pg-band__action ml-week__open" data-action="open-volume-guide">Open volume guide</button>' : ''}
    </div>
  </details>`;
}

/** @param {any} state @param {{rangeId?:string, rangeSpec?:any, startISO?:string, endISO?:string, todayISO?:string}} [options] */
export function renderMuscleLoad(state, options = {}) {
  const root = document.getElementById('muscleLoadDetail');
  if (!root) return;
  const today = options.todayISO || localDayKey(new Date());
  let range = null;
  let period = null;
  try {
    range = resolveRange(options.rangeSpec ?? options.rangeId ?? '30d', today, {
      startISO: options.startISO,
      endISO: options.endISO,
    });
    if (range) period = buildMuscleModel(state, { range });
  } catch (error) {
    console.error('Muscle volume calculation failed:', error);
  }

  if (!range || !period) {
    root.innerHTML = `<header class="an-detail-head ml-head"><div><span class="an-detail-kicker">Progress</span><h1>Muscle load</h1></div></header>
      ${stateBlock('error', {
        message: 'Couldn’t calculate muscle volume.',
        retry: { label: 'Try again', action: 'retry-muscle-volume' },
      })}`;
    return;
  }

  let week = null;
  try {
    week = buildMuscleLoadModel(state, {
      today,
      program: resolveProgramForState(state, state?.activeProgramId),
    });
  } catch (error) {
    console.error('Current-week volume guide failed:', error);
  }

  const noSets = period.totalWorkingSets === 0;
  const noMapping = !noSets && period.mappedWorkingSets === 0;
  const mixed = period.unmappedWorkingSets > 0 && period.mappedWorkingSets > 0;
  const totalText = creditText(period.totalSets);
  const unit = Number(period.totalSets) === 1 ? 'weighted set' : 'weighted sets';
  const muscleCount = period.muscles.length;

  const rows = period.muscles.map((row, index) => {
    const max = period.muscles[0]?.sets || 0;
    const width = max > 0 ? Math.max(0, Math.min(100, (row.sets / max) * 100)) : 0;
    const days = row.sessions;
    return `<li class="ml-row"${index >= 6 ? ' hidden data-ml-extra' : ''}>
      <div class="ml-row__head">
        <span class="ml-row__name">${esc(row.label)}</span>
        <span class="ml-row__value">${creditText(row.sets)}</span>
      </div>
      <span class="ml-row__days">${days} training ${days === 1 ? 'day' : 'days'}</span>
      <span class="ml-row__track" aria-hidden="true"><span class="ml-row__bar" style="width:${width.toFixed(2)}%"></span></span>
    </li>`;
  }).join('');

  const hiddenCount = Math.max(0, muscleCount - 6);
  const more = hiddenCount
    ? `<button type="button" class="ml-more" data-ml-more aria-expanded="false">Show ${hiddenCount} more muscle${hiddenCount === 1 ? '' : 's'}</button>`
    : '';

  const hiddenPref = Array.isArray(state?.settings?.ui?.progress?.hidden)
    ? state.settings.ui.progress.hidden : [];
  const showDiagram = !hiddenPref.includes('musclesBody') && period.bodyMap?.hasData;

  const periodBody = noSets
    ? stateBlock('empty', { message: 'No working sets logged in this period.' })
    : noMapping
      ? stateBlock('empty', { message: 'No muscle breakdown for the exercises logged in this period.' })
      : `<section class="ml-hero" aria-label="Period muscle volume">
          <p class="ml-hero__value">${esc(totalText)}</p>
          <p class="ml-hero__unit">${esc(unit)}</p>
          <p class="ml-hero__across">Across ${muscleCount} muscle${muscleCount === 1 ? '' : 's'}</p>
        </section>
        <section class="ml-block" aria-labelledby="mlTrainedTitle">
          <h2 id="mlTrainedTitle">Muscles trained</h2>
          <ol class="ml-rows">${rows}</ol>
          ${more}
        </section>
        ${mixed ? '<p class="ml-note">Some logged exercises don’t have a muscle breakdown.</p>' : ''}
        ${showDiagram ? `<details class="ml-disclosure" id="muscleLoadBodyDetails">
          <summary>Body diagram</summary>
          <div id="muscleLoadMap"></div>
        </details>` : ''}
        <details class="ml-disclosure" id="muscleCountMethod">
          <summary>How sets are counted</summary>
          <p>Exercises can count toward more than one muscle. Each muscle gets part or all of a set based on the exercise. The combined total can be higher than your number of logged sets.</p>
        </details>`;

  root.innerHTML = `<header class="an-detail-head ml-head"><div>
      <span class="an-detail-kicker">Progress</span>
      <h1>Muscle load</h1>
    </div></header>
    ${periodBody}
    ${weekGuideHTML(week)}`;

  // Rows beyond the first six stay in the DOM and in the same order; the
  // disclosure only changes their visibility.
  const moreButton = root.querySelector('[data-ml-more]');
  if (moreButton) {
    moreButton.addEventListener('click', () => {
      const expanded = moreButton.getAttribute('aria-expanded') === 'true';
      root.querySelectorAll('[data-ml-extra]').forEach((node) => {
        if (node instanceof HTMLElement) node.hidden = expanded;
      });
      moreButton.setAttribute('aria-expanded', String(!expanded));
      moreButton.textContent = expanded ? `Show ${hiddenCount} more muscle${hiddenCount === 1 ? '' : 's'}` : 'Show fewer muscles';
    });
  }

  // The diagram is optional and mounts only when opened, with the period model
  // that already fed the ranked rows.
  const diagram = /** @type {HTMLDetailsElement|null} */ (root.querySelector('#muscleLoadBodyDetails'));
  if (diagram) {
    diagram.addEventListener('toggle', () => {
      if (!diagram.open) return;
      const host = root.querySelector('#muscleLoadMap');
      if (host && !host.childElementCount) {
        host.innerHTML = muscleHeatmapHTML(period.bodyMap, {
          label: 'Muscles trained in this period',
          caption: 'Shade shows each region’s share of weighted sets in this period.',
        });
      }
    });
  }

  // Returning from the Volume Guide reopens the same disclosure and restores
  // focus without persisting any state.
  const weekDetails = /** @type {HTMLDetailsElement|null} */ (root.querySelector('#muscleWeekGuide'));
  if (weekDetails) {
    let restore = false;
    try {
      restore = sessionStorage.getItem(WEEK_HIDDEN) === '1';
      if (restore) sessionStorage.removeItem(WEEK_HIDDEN);
    } catch { /* storage can be unavailable */ }
    if (restore) {
      setTimeout(() => {
        weekDetails.open = true;
        weekDetails.querySelector('summary')?.focus();
      }, 80);
    }
  }
}
