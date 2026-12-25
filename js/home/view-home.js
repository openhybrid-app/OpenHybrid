// @ts-check
// =============================================================================
// HOME 2.0 VIEWS (js/home/view-home.js)
//
// Presentation only. Every value comes from the canonical models in
// home-model.js, today-card.js, hybrid-dashboard.js, pr-index.js and
// bodyweight-card.js. This module owns the compact Home Today card, the
// single-week overview and the personalised module shells.
// =============================================================================
import { escapeHtml } from '../util.js';
import { icon } from '../ui/icons.js';
import { muscleHeatmapHTML } from './body-heatmap.js';
import { formatHomeDayLabel } from './home-model.js';
import { displayWeightString } from '../metrics/weight-unit.js';

function actionAttrs(action) {
  if (!action) return '';
  return [
    `data-action="${escapeHtml(action.action)}"`,
    action.target ? `data-target="${escapeHtml(action.target)}"` : '',
    action.day ? `data-day="${escapeHtml(action.day)}"` : '',
    action.date ? `data-date="${escapeHtml(action.date)}"` : '',
    action.activityId ? `data-activity-id="${escapeHtml(action.activityId)}"` : '',
  ].filter(Boolean).join(' ');
}

function shortDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return String(iso || '');
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/**
 * Compact Home Today card: the decision, plan context, an efficient facts line
 * and one primary action. The workout title opens the full prescription on
 * Train; secondary actions live in the contextual overflow menu. Home never
 * duplicates the prescription or the completed-session body map.
 *
 * @param {any} card
 * @param {ReturnType<import('./home-model.js').buildHomeTodayDetails>} details
 * @param {{ canMove?: boolean, moveDay?: string }} [options]
 */
export function homeTodayCardHTML(card, details, options = {}) {
  const state = card?.state || 'ready';
  const classes = ['today-card', 'today-card--session', 'today-card--compact', `today-card--${escapeHtml(card?.tone || 'ready')}`];
  const titleText = String(card?.title || 'Today');
  const title = escapeHtml(titleText);
  const eyebrow = escapeHtml(card?.eyebrow || 'Today');
  const program = details?.programName
    ? `<span class="today-card__program">${escapeHtml(details.programName)}</span>`
    : '';
  const phase = details?.phaseLine
    ? `<span class="today-card__phase">${escapeHtml(details.phaseLine)}</span>`
    : '';
  const contextLine = [program, phase].filter(Boolean).join('<span class="today-card__bullet" aria-hidden="true"> · </span>');
  const metaText = card?.meta && state !== 'ready'
    ? `<p class="today-card__meta">${escapeHtml(card.meta)}</p>`
    : (contextLine ? `<p class="today-card__meta">${contextLine}</p>` : '');
  const facts = Array.isArray(details?.facts) && details.facts.length
    ? `<ul class="home-today-facts" aria-label="Workout summary">${details.facts.map((fact) => `<li class="home-today-fact home-today-fact--${escapeHtml(fact.key)}"><strong>${escapeHtml(fact.value)}</strong> <span>${escapeHtml(fact.label)}</span></li>`).join('')}</ul>`
    : '';
  const statusCopy = card?.description || (state !== 'ready' ? card?.guidance : '') || '';
  const guidance = statusCopy
    ? `<p class="today-card__status-copy">${escapeHtml(statusCopy)}</p>`
    : '';
  const offline = card?.offline
    ? '<p class="today-card__offline today-card__status-copy" role="status">Offline · logging still saves on this device</p>'
    : '';
  const detailAction = details?.detailAction;
  const opensTrain = ['ready', 'in_progress', 'unresolved'].includes(state) && detailAction?.action && detailAction?.target;
  const titleHeading = opensTrain
    ? `<h2 id="homeTodayTitle" class="today-card__title home-today-title"><button type="button" class="home-today-title-btn" data-action="${escapeHtml(detailAction.action)}" data-target="${escapeHtml(detailAction.target)}" aria-label="${escapeHtml(titleText)} — ${escapeHtml(detailAction.label || 'View workout details on Train')}"><span>${title}</span>${icon('chevron-right', { size: 18, cls: 'home-today-title__chevron' })}</button></h2>`
    : `<h2 id="homeTodayTitle" class="today-card__title home-today-title">${title}</h2>`;
  const primary = card?.primary
    ? `<button id="homePrimaryCta" class="today-card__primary btn-action-block btn-green" ${actionAttrs(card.primary)}>${escapeHtml(card.primary.label || 'Continue')}</button>`
    : '';
  const hasMenu = state === 'ready' || !!card?.secondary;
  const menuButton = hasMenu
    ? `<button type="button" class="home-today-menu-btn" data-action="workout-options" data-day="${escapeHtml(card.primary?.day || card.day || '')}" aria-haspopup="menu" aria-expanded="false" aria-label="More workout actions">${icon('more', { size: 20, cls: 'home-today-menu-ic' })}</button>`
    : '';
  const actions = primary || menuButton
    ? `<div class="home-today-actions">${primary}${menuButton}</div>`
    : '';
  const summary = '';
  const separate = card?.separateActivity
    ? `<p class="today-card__record-line"><button type="button" class="v7-quiet" ${actionAttrs(card.separateActivity.action)}>${escapeHtml(card.separateActivity.action?.label || 'View the separate activity')} ${icon('chevron-right', { size: 16 })}</button></p>`
    : '';
  const eyebrowIcon = card?.icon ? icon(card.icon, { size: 16 }) : '';
  return `<article id="homeTodayCardArticle" class="${classes.join(' ')}" data-today-state="${escapeHtml(state)}" aria-labelledby="homeTodayTitle">
    <div class="today-card__head">
      <p class="today-card__eyebrow v7-kicker home-today-eyebrow"><span class="v7-kicker__icon" aria-hidden="true">${eyebrowIcon}</span><span>${eyebrow}</span></p>
      ${titleHeading}
      ${metaText}
      ${guidance}
      ${offline}
    </div>
    ${facts}
    ${actions}
    ${separate}
    ${summary}
  </article>`;
}

/**
 * Compact weekly overview: heading + range + completion once, seven interactive
 * days, a concise next-up line, and inline detail only for a non-today date
 * (today's prescription already lives in the Today module above).
 *
 * @param {ReturnType<import('./home-model.js').buildHomeWeekOverview>} overview
 * @param {{ canMoveDay?: boolean, activeDay?: string|null, suppressNext?: boolean }} [options]
 */
export function homeWeekOverviewHTML(overview, options = {}) {
  if (!overview) return '';
  const { cells, counts, labels } = overview;
  const dayButtons = cells.map((cell) => {
    const classes = ['home-week-day', `home-week-day--${cell.kind}`, `home-week-day--${cell.mark}`, `day-mark--${cell.mark}`];
    if (cell.isToday) classes.push('is-today');
    if (cell.selected) classes.push('is-selected');
    if (cell.moved) classes.push('home-week-day--moved');
    const marker = cell.mark === 'finished' ? icon('check', { size: 11 }) : '';
    return `<button type="button" class="${classes.join(' ')}" data-home-date="${escapeHtml(cell.date || '')}" data-day="${escapeHtml(cell.day)}" data-mark-kind="${escapeHtml(cell.mark)}" aria-label="${escapeHtml(cell.ariaLabel)}" aria-pressed="${cell.selected}"${cell.isToday ? ' aria-current="date"' : ''}>
      <span class="home-week-day__name">${escapeHtml(cell.short)}</span>
      <span class="home-week-day__date">${escapeHtml(cell.dayNumber)}</span>
      <span class="home-week-day__mark" data-mark="${escapeHtml(cell.mark)}" aria-hidden="true">${marker}</span>
    </button>`;
  }).join('');

  const countText = counts.planned
    ? labels.finished
    : (overview.hasProgram ? 'Recovery week' : 'No program');
  const showLogged = counts.planned && counts.logged !== counts.finished;
  const nextText = overview.nextPlanned && options.suppressNext !== true
    ? `Next up · ${escapeHtml(overview.nextPlanned.label)}${overview.nextPlanned.title ? ` · ${escapeHtml(overview.nextPlanned.title)}` : ''}`
    : '';
  const notices = [];
  if (overview.missedCount) notices.push(`${overview.missedCount} missed`);
  if (overview.rescheduledCount) notices.push(`${overview.rescheduledCount} rescheduled`);

  let detail = '';
  // Today is selected by default; its summary already leads the screen, so the
  // secondary detail block only appears when the athlete inspects another day.
  if (overview.selectedCell && !overview.selectedCell.isToday) {
    const cell = overview.selectedCell;
    const dateLabel = formatHomeDayLabel(cell.date);
    if (cell.kind === 'done') {
      detail = `<div class="home-week-detail day-plan week-detail" data-home-date="${escapeHtml(cell.date)}">
        <div class="week-detail__copy"><span class="week-detail__eyebrow">${escapeHtml(dateLabel)} · ${escapeHtml(cell.statusLabel)}</span><strong class="week-detail__title">${escapeHtml(cell.title)}</strong></div>
        <button type="button" class="v7-quiet week-detail__action" data-action="home-open-day-activity" data-date="${escapeHtml(cell.date)}">View activity ${icon('chevron-right', { size: 16 })}</button>
      </div>`;
    } else if (overview.selectedPlan && !overview.selectedPlan.isRest) {
      const canMove = overview.selectedPlan.canMove && options.canMoveDay === true;
      detail = `<div class="home-week-detail day-plan week-detail" data-home-date="${escapeHtml(cell.date)}">
        <div class="week-detail__copy"><span class="week-detail__eyebrow">${escapeHtml(dateLabel)} · ${escapeHtml(cell.statusLabel)}</span><strong class="week-detail__title">${escapeHtml(cell.title)}</strong>
          <span class="week-detail__line small">${escapeHtml(cell.plannedTitle)}${(() => { const run = String(cell.blueprint?.runs || '').trim(); return run && !/^rest$/i.test(run) ? ` · ${escapeHtml(run)}` : ''; })()} · ${escapeHtml(cell.kind === 'missed' ? 'Still available on Train' : 'Scheduled')}</span></div>
        <div class="week-detail__actions">
          ${canMove ? `<button type="button" class="v7-quiet" data-action="move-day" data-day="${escapeHtml(overview.selectedPlan.day)}">Move workout…</button>` : ''}
          <button type="button" class="v7-quiet" data-action="switch-tab" data-target="workout">Open Train ${icon('chevron-right', { size: 16 })}</button>
        </div>
      </div>`;
    } else if (cell.kind !== 'today') {
      detail = `<div class="home-week-detail day-plan week-detail" data-home-date="${escapeHtml(cell.date)}">
        <div class="week-detail__copy"><span class="week-detail__eyebrow">${escapeHtml(dateLabel)} · ${escapeHtml(cell.statusLabel)}</span><strong class="week-detail__title">${escapeHtml(cell.title)}</strong></div>
      </div>`;
    }
  }

  return `<div class="home-week__rail-inner home-week-overview">
    <div class="home-week__head">
      <div class="home-week__titles">
        <div class="home-week__heading-line">
          <h2 class="home-week__title" id="homeWeekLabel">This week</h2>
          <span class="home-week__completion" id="homeWeekFinished">${escapeHtml(countText)}</span>
        </div>
        <p class="home-week__meta"><span class="home-week__range" id="homeWeekRange">${escapeHtml(overview.range)}</span>${showLogged ? `<span class="home-week__logged" id="homeWeekCount"> · ${escapeHtml(labels.logged)}</span>` : ''}</p>
      </div>
    </div>
    <div class="home-week__days" id="homeWeekDays" role="group" aria-label="Week dates">${dayButtons}</div>
    ${notices.length ? `<p class="home-week-overview__notice">${escapeHtml(notices.join(' · '))}</p>` : ''}
    <p class="home-week__next" id="homeWeekNext"${nextText ? '' : ' hidden'}>${nextText}</p>
    <div class="home-week__detail" id="homeWeekDetail" aria-live="polite">${detail}</div>
  </div>`;
}

function sparklineSVG(values) {
  if (!Array.isArray(values) || values.length < 2) return '';
  const width = 72;
  const height = 22;
  const max = Math.max(...values.map((v) => Number(v) || 0));
  if (!(max > 0)) return '';
  const step = width / (values.length - 1);
  const points = values.map((value, index) => {
    const x = Math.round(index * step * 10) / 10;
    const y = Math.round((height - 2 - ((Number(value) || 0) / max) * (height - 4)) * 10) / 10;
    return [x, y];
  });
  const last = points[points.length - 1];
  return `<svg class="home-metric__spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" focusable="false"><polyline points="${points.map(([x, y]) => `${x},${y}`).join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2.2" fill="currentColor"/></svg>`;
}

function weekdayShort(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-AU', { weekday: 'short', timeZone: 'UTC' });
}

/**
 * Polished compact weekly performance metrics from canonical calendar owners.
 * @param {ReturnType<import('./home-model.js').buildHomePerformanceMetrics>} performance
 */
export function homePerformanceMetricsHTML(performance) {
  if (!performance || !Array.isArray(performance.metrics) || !performance.metrics.length) return '';
  const qualifier = performance.isCompleteWeek
    ? 'Full week · vs last week'
    : `Through ${weekdayShort(performance.todayISO)} · vs same point last week`;
  const metrics = performance.metrics.map((metric) => {
    const unit = metric.unitText ? ` <small>${escapeHtml(metric.unitText)}</small>` : '';
    const extra = metric.extraText ? ` <em>${escapeHtml(metric.extraText)}</em>` : '';
    const compare = metric.comparison || { tone: 'flat', text: 'Nothing logged yet' };
    const aria = `${metric.label}: ${metric.valueText}${metric.unitText ? ` ${metric.unitText}` : ''}${metric.extraText ? `, ${metric.extraText}` : ''}. ${compare.text}.`;
    return `<button type="button" class="home-metric home-metric--${escapeHtml(metric.id)}" data-action="open-analytics" data-context="${escapeHtml(metric.context || 'hub')}" aria-label="${escapeHtml(aria)}">
      <span class="home-metric__top"><span class="home-metric__label">${escapeHtml(metric.label)}</span>${sparklineSVG(metric.sparkline)}</span>
      <span class="home-metric__value">${escapeHtml(metric.valueText)}${unit}${extra}</span>
      <span class="home-metric__compare home-metric__compare--${escapeHtml(compare.tone || 'flat')}">${escapeHtml(compare.text)}</span>
    </button>`;
  }).join('');
  return `<section class="home-module home-module--metrics home-metrics" data-home-card="strengthWeek" aria-labelledby="homeMetricsTitle">
    <div class="home-metrics__head">
      <h2 class="home-metrics__title" id="homeMetricsTitle">Weekly performance</h2>
      <span class="home-metrics__meta">${escapeHtml(qualifier)}</span>
    </div>
    <div class="home-metrics__grid">${metrics}</div>
  </section>`;
}

export function homeModuleHTML(id, inner, options = {}) {
  const extraClass = options.className ? ` ${options.className}` : '';
  const attrs = options.attrs || '';
  return `<section class="home-module home-module--${escapeHtml(id)}${extraClass}" data-home-card="${escapeHtml(id)}"${attrs}>${inner}</section>`;
}

/**
 * Recent record module. Genuine PRs only; estimated e1RM is always labelled.
 * @param {{ events:any[] }|null} model
 * @param {any} state
 */
export function homeRecentPrsHTML(model, state) {
  if (!model?.events?.length) return '';
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const rows = model.events.map((event) => {
    const e1rm = displayWeightString(event.e1rm, unit, { decimals: 1 });
    const delta = Number(event.previousBest) > 0
      ? `+${displayWeightString(Math.max(0, Number(event.e1rm) - Number(event.previousBest)), unit, { decimals: 1 })} ${unit}`
      : 'First record';
    return `<button type="button" class="home-record-row" data-action="open-analytics" data-context="strength_pr">
      <span class="home-record-row__main">
        <strong>${escapeHtml(event.lift)}</strong>
        <span class="home-record-row__meta">${escapeHtml(shortDate(event.date))}${event.setupLabel ? ` · ${escapeHtml(event.setupLabel)}` : ''} · ${escapeHtml(delta)}</span>
      </span>
      <span class="home-record-row__value">${escapeHtml(e1rm)} <small>${escapeHtml(unit)} est.</small></span>
    </button>`;
  }).join('');
  return homeModuleHTML('recentPRs', `<div class="home-module__head"><h2 class="home-module__title">Recent personal records</h2><button type="button" class="v7-quiet home-module__link" data-action="open-analytics" data-context="strength_pr">All records ${icon('chevron-right', { size: 16 })}</button></div>${rows}`);
}

export function homeRecentActivityHTML(model, state) {
  if (!model?.rows?.length) return '';
  const rows = model.rows.map((row) => {
    const iconName = row.kind === 'run' || row.kind === 'walk' || row.kind === 'ride' ? 'run' : 'dumbbell';
    return `<button type="button" class="home-activity-row" data-action="open-activity-detail" data-activity-id="${escapeHtml(row.id)}">
      <span class="home-activity-row__icon" aria-hidden="true">${icon(iconName, { size: 18 })}</span>
      <span class="home-activity-row__copy"><strong>${escapeHtml(row.title || 'Activity')}</strong><small>${escapeHtml(row.dateLabel || row.localDate || '')}${row.subtitle ? ` · ${escapeHtml(row.subtitle)}` : ''}</small></span>
      <span class="home-activity-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>`;
  }).join('');
  return homeModuleHTML('recentActivity', `<div class="home-module__head"><h2 class="home-module__title">Recent activity</h2><button type="button" class="v7-quiet home-module__link" data-action="open-activities">History ${icon('chevron-right', { size: 16 })}</button></div>${rows}`);
}

/**
 * Protected muscle-map reuse: the SVG geometry and classes come straight from
 * `muscleHeatmapHTML`; this module only supplies the session's canonical
 * muscle model and a compact heading.
 */
export function homeMuscleMapHTML(model) {
  if (!model?.muscles?.hasData) return '';
  const map = muscleHeatmapHTML(model.muscles, {
    label: 'Last session muscles worked',
    caption: `${model.title}${model.dateLabel ? ` · ${model.dateLabel}` : ''} · relative working-set share`,
  });
  if (!map) return '';
  return homeModuleHTML('muscleMap', `<div class="home-module__head"><h2 class="home-module__title">Last session muscles</h2><button type="button" class="v7-quiet home-module__link" data-action="open-analytics" data-context="muscle-load">Progress ${icon('chevron-right', { size: 16 })}</button></div><div class="home-muscle-map">${map}</div>`, { className: 'home-module--muscle' });
}

/**
 * Recovery module shell. Existing @qaCheckin and #homeReadiness are filled by
 * the canonical handlers after mount so their behaviour is unchanged.
 */
export function homeRecoveryModuleHTML() {
  return homeModuleHTML('recovery', `<div class="home-module__head"><h2 class="home-module__title">Recovery details</h2><button type="button" class="v7-quiet home-module__link" data-action="open-analytics" data-context="recovery">Recovery ${icon('chevron-right', { size: 16 })}</button></div>
    <button class="v7-row v7-row--button home-quick-btn home-recovery-checkin" id="qaCheckin" data-action="open-wellness-checkin" data-module="recovery" aria-label="Daily wellness check-in">
      <span class="v7-row__icon home-quick-btn__icon" data-icon="heart" aria-hidden="true">${icon('heart', { size: 20 })}</span>
      <span class="v7-row__copy"><strong id="qaCheckinLabel">Daily check-in</strong><small class="home-quick-btn__sub" id="qaCheckinSub">Sleep · mood · soreness</small></span>
      <span class="v7-row__arrow" aria-hidden="true">${icon('chevron-right', { size: 16 })}</span>
    </button>`, { className: 'home-module--recovery', attrs: ' id="homeRecovery"' });
}
