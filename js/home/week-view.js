// @ts-check
// =============================================================================
// HOME WEEK VIEW — bounded history for the week surface
//
// Home keeps the CURRENT week as the decision surface. The four previous weeks
// are a recap: which days were trained, how much work, and which muscles. This
// is deliberately not a second Progress/History browser.
//
// Data comes from indexSlotsByDate (date-strict, deduped across activations) and
// is merged per calendar date. It never reads `state.currentWeek` as a calendar
// week — that is a program counter, not a date.
// =============================================================================
import { addDaysISO, indexSlotsByDate, weekdayKeyOf } from '../analytics/weekly-aggregate.js';
import { dayVolume, isValidWorkingSet } from '../set-utils.js';
import { buildSessionMuscles } from './session-muscles.js';
import { muscleHeatmapHTML } from './body-heatmap.js';
import { sessionSummaryHTML, countPrLifts } from './session-summary.js';
import { splitEnduranceSessions } from '../state/run-sessions.js';
import { strengthSessionTitle } from '../workout/planned-session.js';
import { escapeHtml } from '../util.js';
import { formatDurationLong, parseStrengthDurationSeconds } from '../strength/duration.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { icon } from '../ui/icons.js';

/** How many weeks before the current one the Home rail can show. */
export const HOME_WEEK_HISTORY = 4;

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_LABELS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const KM_TO_MI = 0.621371;

function distanceText(km, unit = 'km') {
  const value = unit === 'mi' ? (Number(km) || 0) * KM_TO_MI : (Number(km) || 0);
  return `${Math.round(value * 10) / 10} ${unit}`;
}

/**
 * @param {number} offset 0 = current, -1 = last week, …
 * @returns {string}
 */
export function weekOffsetLabel(offset) {
  const value = Math.max(-HOME_WEEK_HISTORY, Math.min(0, Number(offset) || 0));
  if (value === 0) return 'This week';
  if (value === -1) return 'Last week';
  return `${Math.abs(value)} weeks ago`;
}

/**
 * @param {string} dateISO
 * @returns {string}
 */
function shortDate(dateISO) {
  const [y, m, d] = String(dateISO || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

/**
 * @param {string} dateISO
 * @returns {string}
 */
function weekdayShort(dateISO) {
  const [y, m, d] = String(dateISO || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { weekday: 'short', timeZone: 'UTC' });
}

/**
 * @param {string} startISO
 * @returns {string}
 */
function rangeLabel(startISO) {
  const end = addDaysISO(startISO, 6);
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const start = new Date(Date.UTC(sy, sm - 1, sd, 12));
  const finish = new Date(Date.UTC(ey, em - 1, ed, 12));
  const sameMonth = sm === em && sy === ey;
  const startText = start.toLocaleDateString('en-AU', { day: 'numeric', month: sameMonth ? undefined : 'short' });
  const endText = finish.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return `${startText} – ${endText}`;
}

/**
 * Sum every stored strength duration on one calendar day. A day can hold more
 * than one session, so assigning the last value would under-report the day.
 * @param {any[]} slots
 * @returns {string}
 */
function durationFromSlots(slots) {
  let seconds = 0;
  for (const slot of slots) seconds += parseStrengthDurationSeconds(slot?.gymStats?.time);
  return formatDurationLong(seconds);
}

/**
 * Merge every stored slot on one calendar date into the shape the completed
 * card already understands. Shared by the week recap and the day drill-down.
 *
 * @param {object} state
 * @param {string} date
 * @param {any[]} slots
 * @param {((id: string) => any)|null} [programLookup]
 */
function summariseSlots(state, date, slots, programLookup = null) {
  /** @type {Record<string, any[]>} */
  const dayLifts = {};
  for (const slot of slots) {
    if (!slot.lifts) continue;
    for (const [name, rows] of Object.entries(slot.lifts)) {
      if (!Array.isArray(rows)) continue;
      dayLifts[name] = [...(dayLifts[name] || []), ...rows];
    }
  }
  let sets = 0;
  for (const rows of Object.values(dayLifts)) {
    for (const set of rows) {
      if (!isValidWorkingSet(set)) continue;
      sets += 1;
    }
  }
  // PR counts are e1RM LIFTS — the same unit and population as Home's session
  // summary and Progress, so three record sets on one lift are one PR and a
  // hold/carry badge does not inflate the count.
  const prs = countPrLifts(dayLifts);
  const volume = dayVolume(dayLifts);
  const muscles = buildSessionMuscles(dayLifts);
  const bodyWeight = (state?.bodyWeightLog || [])
    .find((entry) => entry?.date === date)?.weight;
  const explicitTitle = slots.find((slot) => slot.sessionTitle)?.sessionTitle;
  const customStrengthTitle = slots.map((slot) => slot.customTitle).find(Boolean) || '';
  const customRunTitle = slots.flatMap((slot) => Array.isArray(slot.runCustomTitles) ? slot.runCustomTitles : []).find(Boolean) || '';
  const programSlot = slots.find((slot) => programLookup?.(slot.programId)?.days?.[slot.day]);
  const dayProgram = programSlot ? programLookup(programSlot.programId) : null;
  const blueprint = programSlot ? dayProgram?.days?.[programSlot.day] || null : null;

  // A run-only day IS training. Before this, `hasData` only looked at strength
  // sets, so an imported run (or a tracked run with no lifts) painted its rail
  // cell as done but refused to open a recap. Distance is summed across every
  // session on the date, not taken from the last slot.
  // Runs and walks never merge: the recap's Distance is run-only, and a
  // walk-only day gets its own Walk figure and title.
  let distanceKm = 0;
  let runCount = 0;
  let walkKm = 0;
  let walkCount = 0;
  let firstRunName = '';
  for (const slot of slots) {
    // `slot.run` is the summary projection and is `{}` when there is no run.
    // Treating that as a session made every strength-only day report one run —
    // and then kept the hybrid title ("Push A + Easy Run") on a lifting-only
    // record. Match `slotSessionCount`'s "has run data" test exactly.
    const legacyRun = slot.run && ((parseFloat(slot.run.dist) || 0) > 0 || String(slot.run.time || '').trim())
      ? [slot.run]
      : [];
    const sessions = Array.isArray(slot.runSessions) && slot.runSessions.length
      ? slot.runSessions
      : legacyRun;
    const split = splitEnduranceSessions(sessions);
    distanceKm += split.runKm;
    runCount += split.runCount;
    walkKm += split.walkKm;
    walkCount += split.walkCount;
    if (!firstRunName) firstRunName = String(split.runs[0]?.name || '').trim();
  }
  distanceKm = Math.round(distanceKm * 100) / 100;
  walkKm = Math.round(walkKm * 100) / 100;
  const duration = durationFromSlots(slots);
  const hasStrength = sets > 0 || slots.some((slot) => parseStrengthDurationSeconds(slot.gymStats?.time) > 0);
  return {
    date,
    activities: slots.reduce((count, slot) => count + slotSessionCount(slot), 0),
    // The title says what happened, not what the day prescribed. A hybrid day
    // with both halves keeps its full name; a strength-only half drops the run;
    // a run-only half never claims the lift it did not do.
    title: hasStrength
      ? (customStrengthTitle || explicitTitle || (runCount > 0
        ? (blueprint?.title || 'Completed workout')
        : (strengthSessionTitle(blueprint?.title, blueprint, false) || 'Completed workout')))
      : (customRunTitle || explicitTitle || (runCount > 0
        ? (firstRunName || 'Run')
        : walkCount > 0 ? 'Walk' : 'Completed workout')),
    duration,
    volume,
    sets,
    prs,
    distanceKm,
    runCount,
    walkKm,
    walkCount,
    muscles,
    bodyWeight: bodyWeight && Number(bodyWeight) > 0 ? Number(bodyWeight) : null,
    hasData: sets > 0 || volume > 0 || distanceKm > 0 || runCount > 0 || walkKm > 0 || walkCount > 0 || !!duration,
  };
}

/**
 * Recap for one calendar date, using the same date-strict slot index as the
 * week recap. Works for the current week as well as previous weeks.
 *
 * @param {object} state
 * @param {string} date
 * @param {ReturnType<typeof indexSlotsByDate>} [index]
 */
export function buildDayRecap(state, date, index = undefined, programLookup = undefined) {
  const idx = index || indexSlotsByDate(state);
  return summariseSlots(state, date, idx.allByDate?.get(date) || [], programLookup || null);
}

// One stored slot can hold a strength session AND one or more runs (a hybrid
// day). Count SESSIONS, not days: a two-run day is two sessions, and a
// strength+run day is two as well.
function slotSessionCount(slot) {
  const strength = (slot.stats?.workingSets > 0 || parseStrengthDurationSeconds(slot.gymStats?.time) > 0) ? 1 : 0;
  const runs = Array.isArray(slot.runSessions)
    ? slot.runSessions.length
    : (slot.run && ((parseFloat(slot.run.dist) || 0) > 0 || String(slot.run.time || '').trim()) ? 1 : 0);
  return strength + runs;
}

/**
 * @param {object} state
 * @param {{ startISO: string, offset: number, index?: ReturnType<typeof indexSlotsByDate>, programLookup?: (id: string) => any }} options
 */
export function buildPastWeekView(state, options) {
  const startISO = options.startISO;
  const index = options.index || indexSlotsByDate(state);
  const offset = Math.max(-HOME_WEEK_HISTORY, Math.min(0, Number(options.offset) || 0));
  const cells = [];
  /** @type {Record<string, any[]>} */
  const combinedLifts = {};
  let sessions = 0;
  let volume = 0;
  let sets = 0;
  let prs = 0;
  let distanceKm = 0;

  for (let i = 0; i < 7; i++) {
    const date = addDaysISO(startISO, i);
    // The label is the REAL weekday of the date; the index is only the position
    // inside the athlete's calendar week.
    const day = weekdayKeyOf(date) || DAY_KEYS[i];
    const slots = index.allByDate?.get(date) || [];
    let daySessions = 0;
    let finished = false;
    for (const slot of slots) {
      daySessions += slotSessionCount(slot);
      // A check marks a finished session; a filled pip marks logged/incomplete.
      // The status owner is the week's own sessionStatus (never inferred from a
      // duration or set count).
      if (state?.weeks?.[slot.weekKey]?.sessionStatus?.[slot.day] === 'finished') finished = true;
      if (slot.lifts) {
        for (const [name, rows] of Object.entries(slot.lifts)) {
          if (!Array.isArray(rows)) continue;
          combinedLifts[name] = [...(combinedLifts[name] || []), ...rows];
        }
      }
    }
    const recap = summariseSlots(state, date, slots, options.programLookup || null);
    sessions += daySessions;
    sets += recap.sets;
    volume += recap.volume;
    prs += recap.prs;
    distanceKm += recap.distanceKm || 0;
    const done = slots.length > 0;
    cells.push({
      day,
      label: DAY_LABELS[day],
      date,
      status: done ? 'done' : 'rest',
      planned: false,
      done,
      finished: done && finished,
      logged: done && !finished,
      isToday: false,
      sessions: daySessions,
      recap,
    });
  }

  distanceKm = Math.round(distanceKm * 100) / 100;
  const muscles = buildSessionMuscles(combinedLifts);
  return {
    offset,
    startISO,
    label: weekOffsetLabel(offset),
    range: rangeLabel(startISO),
    cells,
    doneCount: cells.filter((cell) => cell.done).length,
    sessions,
    volume,
    sets,
    prs,
    distanceKm,
    muscles,
    hasData: sessions > 0 || sets > 0 || distanceKm > 0,
  };
}

/**
 * One completed workout inside a past week. The week recap stays the parent;
 * this is the drill-down, with the same heat map as the completed Today card.
 *
 * @param {any} cell a cell from buildPastWeekView (with `.recap`)
 * @param {{ weightUnit?: 'kg'|'lbs', distanceUnit?: 'km'|'mi', backAction?: string, backLabel?: string, statusLabel?: string, hideBack?: boolean, surface?: 'home'|'train' }} [options]
 * @returns {string}
 */
export function dayRecapHTML(cell, options = {}) {
  const summary = cell?.recap;
  if (!summary?.hasData) return '';
  const unit = options.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const distanceUnit = options.distanceUnit === 'mi' ? 'mi' : 'km';
  const backAction = options.backAction || 'home-week-recap';
  const backLabel = options.backLabel || '← Back to week';
  const statusLabel = options.statusLabel || 'Workout recap';
  const titleId = options.surface === 'train' ? 'trainDayRecapTitle' : 'homeDayRecapTitle';
  const title = summary.activities > 1 ? `${summary.activities} activities` : (summary.title || 'Workout');
  const openLabel = summary.activities > 1 ? 'Open all activities' : 'Open full activity';
  return `<div class="home-week__detail-block day-recap" role="group" aria-labelledby="${titleId}" data-home-date="${escapeHtml(cell.date || '')}">
    <p class="week-detail__line small">${escapeHtml(`${weekdayShort(cell.date)} ${shortDate(cell.date)} · ${statusLabel}`)}</p>
    <strong id="${titleId}" class="week-detail__title">${escapeHtml(title)}</strong>
    <div class="week-detail__body">
      ${sessionSummaryHTML(summary, { weightUnit: unit, distanceUnit })}
    </div>
    <div class="week-detail__actions">
      <button type="button" class="v7-quiet" data-action="home-open-day-activity" data-date="${escapeHtml(cell.date || '')}">${openLabel} ${icon('arrow-right', { size: 16 })}</button>
      ${options.hideBack ? '' : `<button type="button" class="v7-quiet" data-action="${escapeHtml(backAction)}">${escapeHtml(backLabel)}</button>`}
    </div>
  </div>`;
}

/**
 * A planned (not yet logged) day selected from the week rail. It is not a
 * recap: it previews the session and offers the one action that changes the
 * plan (HM2) — or, on Train, the explicit scheduled-session preview.
 * @param {{ date: string, day: string, title?: string, lifts?: string[], runs?: string }} cell
 * @param {{ backAction?: string, backLabel?: string, hideBack?: boolean, statusLabel?: string,
 *   surface?: 'home'|'train', scheduledDay?: string, canMove?: boolean, moveDay?: string }} [options]
 */
export function plannedDayHTML(cell, options = {}) {
  const backAction = options.backAction || 'home-week-today';
  const backLabel = options.backLabel || '← Back to today';
  const lifts = Array.isArray(cell.lifts) ? cell.lifts.filter(Boolean) : [];
  const runs = String(cell.runs || '').trim();
  const statusLabel = options.statusLabel || 'Planned';
  const list = lifts.length
    ? `<ol class="today-card__preview week-detail__list" aria-label="Planned lifts">${lifts.map((name, index) => `<li class="today-card__preview-row"><span class="today-card__preview-num" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span> <span class="today-card__preview-name">${escapeHtml(name)}</span></li>`).join('')}</ol>`
    : runs
      ? `<p class="today-card__guidance">${escapeHtml(runs)}</p>`
      : '';
  const actions = [];
  if (options.surface === 'train' && options.scheduledDay) {
    actions.push(`<button type="button" class="v7-quiet" data-action="select-program-workout" data-day="${escapeHtml(options.scheduledDay)}" data-date="${escapeHtml(cell.date)}">Open scheduled session ${icon('arrow-right', { size: 16 })}</button>`);
  } else if (options.canMove && options.moveDay) {
    actions.push(`<button type="button" class="v7-quiet" data-action="move-day" data-day="${escapeHtml(options.moveDay)}">Move to…</button>`);
  }
  if (!options.hideBack) {
    actions.push(`<button type="button" class="v7-quiet" data-action="${escapeHtml(backAction)}">${escapeHtml(backLabel)}</button>`);
  }
  const titleId = options.surface === 'train' ? 'trainDayPlanTitle' : 'homeDayPlanTitle';
  return `<div class="home-week__detail-block day-plan" role="group" aria-labelledby="${titleId}" data-home-date="${escapeHtml(cell.date || '')}">
    <p class="week-detail__line small">${escapeHtml(`${weekdayShort(cell.date)} ${shortDate(cell.date)} · ${statusLabel}`)}</p>
    <strong id="${titleId}" class="week-detail__title">${escapeHtml(cell.title || 'Workout')}</strong>
    <div class="week-detail__body">${list}</div>
    ${actions.length ? `<div class="week-detail__actions">${actions.join('')}</div>` : ''}
  </div>`;
}

/**
 * @param {ReturnType<typeof buildPastWeekView>} view
 * @param {{ weightUnit?: 'kg'|'lbs', distanceUnit?: 'km'|'mi', surface?: 'home'|'train' }} [options]
 * @returns {string}
 */
export function weekRecapHTML(view, options = {}) {
  if (!view) return '';
  const unit = options.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const distanceUnit = options.distanceUnit === 'mi' ? 'mi' : 'km';
  const titleId = options.surface === 'train' ? 'trainWeekRecapTitle' : 'homeWeekRecapTitle';
  const title = view.sessions
    ? `${view.sessions} session${view.sessions === 1 ? '' : 's'}`
    : 'No training logged';
  const statItems = [];
  if (view.sessions > 0) statItems.push(`<div class="session-summary__stat"><b>${view.sessions}</b><span>${view.sessions === 1 ? 'Session' : 'Sessions'}</span></div>`);
  if (view.volume > 0) statItems.push(`<div class="session-summary__stat"><b>${Math.round(fromCanonicalWeight(view.volume, unit) || 0).toLocaleString('en-AU')} ${unit}</b><span>Volume</span></div>`);
  if (view.distanceKm > 0) statItems.push(`<div class="session-summary__stat"><b>${distanceText(view.distanceKm, distanceUnit)}</b><span>Distance</span></div>`);
  if (view.sets > 0) statItems.push(`<div class="session-summary__stat"><b>${view.sets}</b><span>Sets</span></div>`);
  const stats = statItems.length
    ? `<div class="session-summary__stats">${statItems.join('')}</div>`
    : '';
  const prs = view.prs > 0
    ? `<span class="session-summary__pr">🏆 ${view.prs} e1RM PR lift${view.prs === 1 ? '' : 's'}</span>`
    : '';
  const chips = view.muscles.hasData
    ? `<div class="session-summary__muscles" aria-label="Muscles worked">
        ${view.muscles.top.map((muscle) => `<span class="session-summary__chip${muscle.primary ? ' is-primary' : ''}">${escapeHtml(muscle.label)}</span>`).join('')}
      </div>`
    : '';
  const body = view.hasData
    ? `<div class="session-summary">
        ${prs}${stats}
        ${muscleHeatmapHTML(view.muscles, { caption: "Share of this week's work" })}
        ${chips}
      </div>`
    : `<p class="today-card__guidance">No activities were logged this week.</p>`;

  return `<div class="home-week__detail-block week-recap" role="group" aria-labelledby="${titleId}" data-week-offset="${view.offset}">
    <p class="week-detail__line small">${escapeHtml(`${view.range} · Week recap`)}</p>
    <strong id="${titleId}" class="week-detail__title">${escapeHtml(title)}</strong>
    <div class="week-detail__body">
      ${body}
    </div>
    <div class="week-detail__actions">
      <button type="button" class="v7-quiet" data-action="home-week-today">Back to this week</button>
    </div>
  </div>`;
}
