// @ts-check
// =============================================================================
// WEEK IN REVIEW — analytics leaf (js/analytics/views/view-weekly-review.js)
//
// Presenter for the R6 weekly review: the week's story (totals · deltas · PRs
// · plan adherence · one focus) with an image-share action. The data comes from
// the pure builder (js/brain/weekly-review.js); this file only renders and wires
// the Share button.
// =============================================================================
import { icon } from '../../ui/icons.js';
import { showToast, getProgramById } from '../../state.js';
import { weightUnitOf, formatVolume } from '../utils.js';
import { fromCanonicalWeight } from '../../metrics/weight-unit.js';
import { reviewToText, buildWeeklyReview } from '../../brain/weekly-review.js';
import { shareSummaryCard, weeklyReviewShareRows } from '../share-card.js';
import { renderMonthlyReport } from './view-monthly-report.js';
import { renderYearInReview } from './view-year-review.js';
import { renderYearHeatmap } from './view-year-heatmap.js';
import { renderBlockReview } from './view-block-review.js';
import { renderProgressAnalytics, renderStreakDetail, renderGoalProgressDetail } from './view-progress.js';
import { mountScreenTabs } from './screen-kit.js';
import { getSelectedWeekStart } from '../week-nav.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KM_TO_MI = 0.621371;

/**
 * Twelve calendar weeks of sessions. The table below is the exact data; this is
 * the shape. It counts SESSIONS per week (not adherence), because a historical
 * week must never be scored against today's plan.
 * @param {any} data
 */
export function consistencyChartHTML(data) {
  const weeks = Array.isArray(data?.calendarWeeks) ? data.calendarWeeks : [];
  if (weeks.length < 2) return '';
  const labels = Array.isArray(data.calendarWeekLabels) ? data.calendarWeekLabels : [];
  const counts = weeks.map((week) => Number(week.sessions) || 0);
  const max = Math.max(...counts, 1);
  const columns = weeks.map((week, index) => {
    const sessions = counts[index];
    const height = sessions > 0 ? Math.max(4, (sessions / max) * 100) : 0;
    const label = labels[index] || '';
    return `<div class="wrev-bars__col">
      <div class="wrev-bars__track"><span class="wrev-bars__bar" style="height:${height.toFixed(2)}%"></span></div>
      <span class="wrev-bars__label">${esc(label)}</span>
      <span class="sr-only">${esc(`${label || 'week'}: ${sessions} session${sessions === 1 ? '' : 's'}`)}</span>
    </div>`;
  }).join('');
  const aria = `Sessions per calendar week, last ${weeks.length} weeks: ${weeks
    .map((week, index) => `${labels[index] || 'week'} ${counts[index]}`).join(', ')}`;
  return `<div class="wrev-bars" role="img" aria-label="${esc(aria)}">${columns}</div>
    <p class="wrev-bars__caption">Sessions per calendar week · last ${weeks.length} weeks</p>`;
}

// ---- V3: ONE Review surface, Week | Month | Year -------------------------
// The hub's Reviews row already speaks Week | Month | Year; the screen used to
// answer Overview | Stats and made the athlete translate. Each tab is also its
// time scope: Week follows the shared calendar navigator, Month owns the
// Training Report + consistency log, Year owns the seasonal recap + the year
// calendar. Adherence is a claim about the ACTIVE plan and the focus is advice
// for the week ahead, so both are absent for a historical selection (the
// builder owns that rule).
const REVIEW_TABS = Object.freeze([['week', 'Week'], ['month', 'Month'], ['year', 'Year']]);

/** The Review period bar. Role=group + aria-pressed, never a fake tablist. */
export function reviewTabBar(active) {
  return `<div class="an-tabbar" role="group" aria-label="Review period">${REVIEW_TABS.map(([id, label]) =>
    `<button class="an-tab ${active === id ? 'an-tab--active' : ''}" data-an-tab="${id}" aria-pressed="${active === id}">${label}</button>`).join('')}</div>`;
}

let _reviewTab = 'week';
/** Accepts only the three real periods; legacy callers land on Week. */
export function setReviewTab(tab) {
  _reviewTab = tab === 'month' || tab === 'year' ? tab : 'week';
}
/** The active Review tab. Read by the router's week-nav gate (never a second copy). */
export function getReviewTab() { return _reviewTab; }

export function renderReview(data, getState, getDays, onTabChange) {
  const section = document.getElementById('analytics-weekly-review');
  if (!section) return;
  const state   = getState();
  const program = getProgramById(state.activeProgramId);
  // Follow the shared calendar-week navigator so the Consistency card opens the
  // week it was showing. The monthly report / streak / goal sections below are
  // deliberately NOT week-scoped and stay on their own windows.
  const review  = buildWeeklyReview(state, getDays(), program, { weekStart: getSelectedWeekStart() });

  section.innerHTML = reviewTabBar(_reviewTab) + `<div id="review-tab-body"></div>`;
  const body = document.getElementById('review-tab-body');

  if (_reviewTab === 'year') {
    body.innerHTML = `
      <div id="yearReviewContainer"></div>
      <div id="yearHeatmapContainer"></div>
    `;
    // Seasonal (December/January) and independent of the selected week: the
    // calendar year, not a program week or the navigator. A failure here must
    // not blank the year calendar below it.
    try {
      renderYearInReview(state, getDays());
    } catch (error) {
      console.error('Year in Review failed to render', error);
      const container = document.getElementById('yearReviewContainer');
      if (container) {
        container.hidden = true;
        container.innerHTML = '';
      }
    }
    // The year calendar is always available — unlike Year in Review it is not
    // seasonal — so it renders independently.
    try {
      renderYearHeatmap(state);
    } catch (error) {
      console.error('Year heatmap failed to render', error);
      const container = document.getElementById('yearHeatmapContainer');
      if (container) {
        container.hidden = true;
        container.innerHTML = '';
      }
    }
  } else if (_reviewTab === 'month') {
    body.innerHTML = `
      <div id="blockReviewContainer"></div>

      <h2 class="section-header mt-2">Training Report</h2>
      <div id="monthlyReportContainer"></div>

      <h2 class="section-header mt-4">Consistency Log</h2>
      ${consistencyChartHTML(data)}
      <article class="card-dark p-3 mb-4">
        <div class="table-wrapper" role="region" aria-label="Training History table" tabindex="0">
          <table aria-label="Training History">
            <thead><tr><th scope="col">Week</th><th scope="col">Sessions</th><th scope="col">Volume</th><th scope="col">Distance</th></tr></thead>
            <tbody id="analyticsTimelineTableBody"></tbody>
          </table>
        </div>
      </article>
    `;
    renderBlockReview(state);
    renderMonthlyReport(getState, getDays, () => program);
    renderProgressAnalytics(data, getState);
  } else {
    body.innerHTML = `
      <h2 class="section-header mt-2">Week in Review</h2>
      <div id="weeklyReviewContainer"></div>

      <h2 class="section-header mt-4">Streak</h2>
      <div class="grid-2-col gap-2 mb-4">
        <article class="card-dark flex-col flex-center p-3" style="border:1px solid rgba(245,158,11,0.35);">
          <div class="text-xs text-muted mb-1">Current Streak</div>
          <div id="streakCurrent" class="text-lg font-heavy text-inverse">0 days</div>
        </article>
        <article class="card-dark flex-col flex-center p-3" style="border:1px solid rgba(59,130,246,0.35);">
          <div class="text-xs text-muted mb-1">Longest Streak</div>
          <div id="streakLongest" class="text-lg font-heavy text-inverse">0 days</div>
        </article>
      </div>
      <article class="card-dark p-4 mb-4">
        <div id="streakDetailContainer"><p style="color:var(--text-muted);font-size:0.75rem;">Complete workouts to build your streak.</p></div>
      </article>

      <h2 class="section-header mt-4">Goal Progress</h2>
      <div id="analytics-goal-detail"></div>
    `;
    renderWeeklyReview(review, state);
    // Folded in from the retired progress / streak / goal-progress leaves.
    renderStreakDetail(data, getState, getDays);
    renderGoalProgressDetail(data, getState);
  }

  mountScreenTabs('analytics-weekly-review', (tab) => {
    _reviewTab = tab;
    renderReview(data, getState, getDays, onTabChange);
    // Week is the only Review period that follows the shared week navigator,
    // so its visibility has to be re-resolved on every in-screen switch.
    if (onTabChange) onTabChange();
  });
}

/** Share one calendar week as the same PNG card from either Review tab. */
async function shareWeekCard(review, state) {
  const distUnit = state?.settings?.distanceUnit || 'km';
  await shareSummaryCard(weeklyReviewShareRows(review, state), {
    title: review.isCurrentWeek ? 'This week' : `Week of ${review.label}`,
    subtitle: review.label,
    filename: `openhybrid-week-${review.weekStart}.png`,
    caption: reviewToText(review, distUnit, weightUnitOf(state)),
    toast: showToast,
    savedMessage: 'Week card saved',
  });
}

function wireWeekShare(scope, selector, review, state) {
  const btn = scope.querySelector(selector);
  if (!btn) return;
  btn.addEventListener('click', async () => {
    try { await shareWeekCard(review, state); }
    catch { showToast('Sharing unavailable on this device', true); }
  });
}

function deltaChip(pct) {
  if (pct === null || pct === undefined) return '';
  const up = pct > 0;
  const color = up ? 'var(--color-green)' : pct < 0 ? 'var(--color-red)' : 'var(--text-muted)';
  return `<span class="wrev-delta" style="color:${color}">${up ? '▲' : pct < 0 ? '▼' : '→'} ${Math.abs(pct)}% vs last wk</span>`;
}

/** The live Week coaching row: one action, its recorded evidence, one route. */
function coachingRowHTML(coaching) {
  if (!coaching || !coaching.link) return '';
  const link = coaching.link;
  const attrs = link.action === 'open-activity-detail'
    ? `data-action="open-activity-detail" data-activity-id="${esc(link.activityId)}"`
    : `data-action="open-program-detail" data-program-id="${esc(link.programId)}" data-week="${esc(String(link.week))}"`;
  return `<section class="wrev-coaching">
    <h3>One thing to review</h3>
    <p class="wrev-coaching__action">${esc(coaching.action)}</p>
    <p class="wrev-coaching__evidence">${esc(coaching.evidence)}</p>
    <button type="button" class="wrev-coaching__link" id="wrevCoachingLink" data-coaching-return="1" ${attrs}>${esc(coaching.linkLabel)} <span aria-hidden="true">›</span></button>
  </section>`;
}

export function renderWeeklyReview(review, state) {
  const el = document.getElementById('weeklyReviewContainer');
  if (!el) return;

  const coaching = coachingRowHTML(review.coaching);
  if (!review.hasData) {
    el.innerHTML = `<article class="card-dark p-4 text-center">
      <div class="wrev-empty" aria-hidden="true">${icon('calendar', { size: 28 })}</div>
      <p style="color:var(--text-muted);font-size:0.85rem;line-height:1.5;">${review.isCurrentWeek
        ? 'Nothing logged this week yet.<br>Your review builds itself as you train.'
        : 'Nothing logged that week.<br>No sessions, sets or runs were recorded.'}</p>
    </article>${coaching}`;
    return;
  }

  const distUnit = state?.settings?.distanceUnit || 'km';
  const dist = distUnit === 'mi'
    ? `${Math.round(review.totals.distanceKm * KM_TO_MI * 10) / 10} mi`
    : `${review.totals.distanceKm} km`;

  const stats = [
    { v: formatVolume(review.totals.volume, weightUnitOf(state)), k: 'Lifted', d: deltaChip(review.deltas.volumePct) },
    { v: dist, k: 'Run', d: deltaChip(review.deltas.distancePct) },
    { v: String(review.totals.sessions), k: 'Sessions', d: '' },
    { v: String(review.totals.prCount), k: 'e1RM PR lifts', d: review.totals.prCount > 0 ? '<span class="wrev-delta" style="color:var(--color-amber)">🏆</span>' : '' },
  ].map(s => `<div class="wrev-stat"><div class="wrev-stat__v">${s.v}</div><div class="wrev-stat__k">${s.k}</div>${s.d}</div>`).join('');

  const consHTML = review.consistency.total != null ? `
    <article class="card-dark p-3 mb-3">
      <div class="flex-between mb-1">
        <span class="wrev-label">Planned days logged</span>
        <span class="wrev-arc"><b>${review.consistency.pct}%</b> · ${review.consistency.done} of ${review.consistency.total}</span>
      </div>
      <div class="wrev-bar"><div class="wrev-bar__fill" style="width:${review.consistency.pct}%"></div></div>
    </article>` : '';

  const prsHTML = review.prs.length ? `
    <h3 class="section-header mt-4">New records</h3>
    ${review.prs.map(p => `<article class="card-dark p-3 mb-2 flex-between">
      <span style="font-weight:700;color:var(--text-inverse);">🏆 ${esc(p.lift)}</span>
      <span style="color:var(--text-muted);font-size:0.8rem;">e1RM <b style="color:var(--color-amber);">${Math.round(fromCanonicalWeight(p.e1rm, weightUnitOf(state)) ?? 0)} ${weightUnitOf(state)}</b> (was ${Math.round(fromCanonicalWeight(p.prevBest, weightUnitOf(state)) ?? 0)})</span>
    </article>`).join('')}` : '';


  el.innerHTML = `
    ${review.isCurrentWeek ? '' : `<p style="color:var(--text-muted);font-size:0.75rem;margin:0 0 8px;">Week of ${esc(review.label)}</p>`}
    <div class="wrev-stats mb-3">${stats}</div>
    ${consHTML}
    ${prsHTML}
    ${coaching}
    <button id="wrevShareBtn" class="btn-action-block btn-ghost" aria-label="Share week review as a card">${icon('share', { size: 18 })} Share week</button>
  `;

  wireWeekShare(el, '#wrevShareBtn', review, state);

}
