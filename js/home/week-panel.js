// @ts-check
// =============================================================================
// SHARED WEEK PANEL (js/home/week-panel.js)
//
// One seven-day calendar model and renderer shared by Home and Train. It
// preserves V2/V7 week contracts:
//   • the athlete's week-start preference and local dates;
//   • today is marked with the accent disc and aria-current="date";
//   • selection is independent (aria-pressed + surface-2);
//   • finished (check), logged/incomplete (filled pip), planned (outlined pip),
//     missed (dashed ring) and rest (dash) are distinct semantic markers;
//   • selecting a date NEVER starts, replaces or commits a workout — it shows
//     dated evidence inline in the week area while Today stays stable.
//
// PURE model + HTML strings. No DOM, no storage, no state mutation.
// =============================================================================
import { addDaysISO, localDayKey, startOfProgramWeek, todayKey } from '../dates.js';
import { dayCustomActivityTitle } from '../activities/titles.js';
import { escapeHtml } from '../util.js';
import { icon } from '../ui/icons.js';
import { buildHomeWeekStrip, weekProgressLabels } from './week-strip.js';
import {
  HOME_WEEK_HISTORY, buildPastWeekView, buildDayRecap, dayRecapHTML, plannedDayHTML,
  weekOffsetLabel, weekRecapHTML,
} from './week-view.js';
import { scheduledDayForDate, movableDay, moveOptions, weekMoves, defaultDateFor, undoMove } from '../schedule/week.js';
import { classifyPlannedSession } from '../workout/completion-policy.js';
import { showToast } from '../toast.js';

export const WEEK_DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export const DAY_SHORT = Object.freeze({ mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' });
export const DAY_FULL = Object.freeze({ mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' });

export const WEEK_MARK_LABEL = Object.freeze({
  finished: 'Finished',
  logged: 'Logged · not finished',
  planned: 'Planned',
  missed: 'Planned · no workout logged',
  rest: 'Rest',
  empty: 'No scheduled session',
});

const DAY_KEYS = WEEK_DAYS;

function shortDate(dateISO) {
  const [y, m, d] = String(dateISO || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function weekdayOf(dateISO, fallbackKey = 'mon') {
  const [y, m, d] = String(dateISO || '').split('-').map(Number);
  if (!y || !m || !d) return fallbackKey;
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  return DAY_KEYS[(dow + 6) % 7];
}

function markForCurrentCell(cell, program) {
  if (cell.done) return cell.finished ? 'finished' : 'logged';
  if (cell.hasActivity) return 'logged';
  if (!program) return 'empty';
  if (cell.status === 'missed') return 'missed';
  if (cell.planned) return 'planned';
  return 'rest';
}

function titleForCurrentCell(cell, program, state = null) {
  const custom = state ? dayCustomActivityTitle(state, String(state.currentWeek || '1'), cell.day) : '';
  if (custom) return custom;
  if (cell.hasActivity && !cell.done) return 'Activity logged';
  if (!program) return 'No scheduled session';
  const blueprint = cell.programDay ? program.days?.[cell.programDay] : null;
  const title = String(blueprint?.title || '').trim();
  if (title) return title;
  if (cell.planned || cell.done) return 'Workout';
  return 'Rest day';
}

function cellAriaLabel({ fullDay, date, title, markLabel, isToday }) {
  return `${fullDay} ${shortDate(date)}, ${title === markLabel ? title : `${title}, ${markLabel}`}${isToday ? ', today' : ''}`;
}

function findMoveUndo(state, weekStart, date) {
  if (!state || !weekStart || !date) return null;
  const moves = weekMoves(state, weekStart);
  for (const [day, movedDate] of Object.entries(moves)) {
    if (!movedDate) continue;
    const defaultDate = defaultDateFor(weekStart, day);
    if (movedDate === date || defaultDate === date) {
      return { day, date: movedDate, defaultDate };
    }
  }
  return null;
}

/**
 * Build the shared week panel model for Home or Train.
 *
 * @param {{
 *   state: any, program?: any, today: string|Date, offset?: number, selectedDate?: string|null,
 *   surface?: 'home'|'train', programLookup?: (id: string) => any, suppressNext?: boolean,
 *   weightUnit?: string, distanceUnit?: string, pastView?: any, strip?: any, suppressTodayDetail?: boolean,
 * }} options
 */
export function buildWeekPanel(options) {
  const {
    state, program = null, today,
    surface = 'home',
    programLookup = undefined,
    suppressNext = false,
  } = options || {};
  const todayISO = localDayKey(today) || localDayKey(new Date());
  const requestedOffset = Math.max(-HOME_WEEK_HISTORY, Math.min(0, Number(options?.offset) || 0));
  const strip = options?.strip || buildHomeWeekStrip({ state, program, days: [...DAY_KEYS], today: todayISO });
  const offset = requestedOffset;
  const pastView = offset < 0
    ? (options?.pastView || buildPastWeekView(state, {
      startISO: addDaysISO(strip.weekStart, offset * 7),
      offset,
      programLookup: programLookup || undefined,
    }))
    : null;

  /** @type {any[]} */
  let cells = [];
  if (pastView) {
    cells = pastView.cells.map((cell) => {
      const mark = cell.done ? (cell.finished ? 'finished' : 'logged') : 'empty';
      const title = cell.done ? (cell.recap?.title || 'Workout') : 'No activity logged';
      const markLabel = cell.done ? WEEK_MARK_LABEL[mark] : 'No activity logged';
      const dayKey = cell.day;
      return {
        day: dayKey,
        label: DAY_SHORT[dayKey] || cell.label,
        fullDay: DAY_FULL[dayKey] || cell.label,
        date: cell.date,
        dayNumber: String(Number(String(cell.date || '').slice(-2)) || ''),
        mark,
        markLabel,
        title,
        status: cell.done ? 'done' : 'rest',
        planned: false,
        moved: false,
        logged: !!cell.logged,
        finished: !!cell.finished,
        isToday: false,
        selected: false,
        disabled: false,
        ariaLabel: cellAriaLabel({
          fullDay: DAY_FULL[dayKey] || cell.label,
          date: cell.date,
          title,
          markLabel,
          isToday: false,
        }),
        raw: cell,
      };
    });
  } else {
    cells = strip.days.map((cell) => {
      const dayKey = cell.day;
      const mark = markForCurrentCell(cell, program);
      const markLabel = cell.hasActivity && !cell.done
        ? (cell.status === 'missed' ? 'Planned session unlogged'
          : cell.planned ? 'Session planned' : 'Activity logged')
        : WEEK_MARK_LABEL[mark];
      const title = titleForCurrentCell(cell, program, state);
      const isToday = cell.date === todayISO;
      return {
        day: dayKey,
        label: DAY_SHORT[dayKey] || cell.label,
        fullDay: DAY_FULL[dayKey] || cell.label,
        date: cell.date,
        dayNumber: String(Number(String(cell.date || '').slice(-2)) || ''),
        mark,
        markLabel,
        title,
        status: cell.hasActivity ? 'done' : cell.status,
        planned: !!cell.planned,
        moved: !!cell.moved,
        logged: !!cell.logged,
        finished: !!cell.finished,
        isToday,
        selected: false,
        disabled: false,
        ariaLabel: cellAriaLabel({
          fullDay: DAY_FULL[dayKey] || cell.label,
          date: cell.date,
          title,
          markLabel,
          isToday,
        }),
        raw: cell,
      };
    });
  }

  const hasCell = (date) => !!date && cells.some((cell) => cell.date === date);
  const explicitSelected = hasCell(options?.selectedDate) ? options.selectedDate : null;
  const selectedDate = offset === 0
    ? (explicitSelected || todayISO)
    : (explicitSelected || null);
  for (const cell of cells) cell.selected = !!selectedDate && cell.date === selectedDate;

  const labels = !pastView ? weekProgressLabels(strip) : { logged: '', finished: '' };
  const doneCount = pastView ? pastView.doneCount : 0;
  const counts = pastView
    ? {
      finished: '',
      logged: doneCount ? `${doneCount} day${doneCount === 1 ? '' : 's'}` : 'No training',
      showLogged: true,
      showFinished: false,
    }
    : {
      finished: labels.finished,
      logged: program ? labels.logged : 'No planned sessions',
      showFinished: !!labels.finished,
      showLogged: !(!!labels.finished && strip.loggedCount === strip.finishedCount),
    };

  const nextPlanned = !pastView && program ? strip.nextPlanned : null;
  const nextText = nextPlanned
    ? `Next up: ${DAY_SHORT[weekdayOf(nextPlanned.date, nextPlanned.day)]} ${shortDate(nextPlanned.date)}${nextPlanned.title ? ` · ${nextPlanned.title}` : ''}`
    : (program ? 'No more planned sessions this week' : '');
  const showNext = !pastView && !!nextText && !suppressNext;

  // ── Inline dated detail ───────────────────────────────────────────────────
  const weightUnit = options?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const distanceUnit = options?.distanceUnit === 'mi' ? 'mi' : 'km';
  let detailKind = 'none';
  let detailHTML = '';

  const suppressToday = options?.suppressTodayDetail === true && selectedDate === todayISO && !pastView && !explicitSelected;
  if (pastView && !selectedDate) {
    detailKind = 'weekRecap';
    detailHTML = weekRecapHTML(pastView, { weightUnit, distanceUnit, surface });
  } else if (selectedDate && !suppressToday) {
    const cell = cells.find((entry) => entry.date === selectedDate);
    const isToday = selectedDate === todayISO;
    const isPast = selectedDate < todayISO;
    const programWeekStart = startOfProgramWeek(todayISO);
    const actionable = !pastView && !isPast;
    const canChangeSchedule = actionable && startOfProgramWeek(selectedDate) === programWeekStart;
    const move = canChangeSchedule ? findMoveUndo(state, programWeekStart, selectedDate) : null;
    const moveUndo = move && movableDay(state, program, move.day, programWeekStart).ok;
    const undoHTML = moveUndo
      ? `<button type="button" class="v7-quiet" data-action="undo-move" data-day="${escapeHtml(move.day)}" data-week-start="${escapeHtml(programWeekStart)}">Undo move</button>`
      : '';
    // The date disc defaults to Today. Its full recap opens on explicit inspection.
    const recap = pastView ? cell?.raw?.recap
      : (isToday && !explicitSelected ? null : buildDayRecap(state, selectedDate, undefined, programLookup));
    const scheduled = !pastView && program ? scheduledDayForDate(state, program, selectedDate) : null;
    const markLabel = cell?.markLabel || WEEK_MARK_LABEL.rest;
    const backAction = pastView ? 'home-week-recap' : 'home-week-today';
    const backLabel = pastView ? 'Back to week' : 'Back to today';
    const backHTML = isToday ? '' : `<button type="button" class="v7-quiet" data-action="${backAction}">${backLabel}</button>`;
    const currentWeekHTML = pastView
      ? '<button type="button" class="v7-quiet" data-action="home-week-today">Back to this week</button>'
      : '';

    if (recap?.hasData) {
      detailKind = 'dayRecap';
      detailHTML = dayRecapHTML({ date: selectedDate, recap }, {
        weightUnit, distanceUnit, surface, statusLabel: markLabel, backAction, backLabel, hideBack: isToday,
      });
    } else if (scheduled && !isToday) {
      detailKind = 'planned';
      const blueprint = program?.days?.[scheduled.day] || {};
      const planned = classifyPlannedSession(blueprint);
      const gatedRun = surface === 'train' && planned.hasRun && !planned.hasGym
        && state?.settings?.modules?.running === false;
      const canMove = surface === 'home' && canChangeSchedule && movableDay(state, program, scheduled.day, programWeekStart).ok
        && moveOptions(state, program, scheduled.day, {
          today: todayISO,
          isDateLogged: (date) => strip.days.find((day) => day.date === date)?.hasActivity
            ?? !!buildDayRecap(state, date, undefined, programLookup)?.hasData,
          weekStart: programWeekStart,
        }).some((choice) => !choice.disabled);
      detailHTML = plannedDayHTML({
        date: selectedDate,
        day: scheduled.day,
        title: blueprint.title || (scheduled.moved ? 'Moved workout' : 'Workout'),
        lifts: blueprint.lifts,
        runs: blueprint.runs,
      }, {
        statusLabel: gatedRun && !isPast ? 'Running module off' : markLabel,
        surface,
        scheduledDay: actionable && !gatedRun ? scheduled.day : null,
        canMove,
        moveDay: scheduled.day,
        backAction,
        backLabel,
      });
    } else {
      detailKind = isToday ? 'today' : (pastView ? 'empty' : 'rest');
      const dateLabel = isToday ? 'Today' : `${DAY_SHORT[cell?.day || weekdayOf(selectedDate)]} ${shortDate(selectedDate)}`;
      detailHTML = `<div class="home-week__detail-block week-detail" data-home-date="${escapeHtml(selectedDate)}">
        <p class="week-detail__line small">${escapeHtml(`${dateLabel} · ${markLabel}`)}</p>
        ${cell?.title && cell.title !== markLabel ? `<strong class="week-detail__title">${escapeHtml(cell.title)}</strong>` : ''}
        ${backHTML ? `<div class="week-detail__actions">${backHTML}</div>` : ''}
      </div>`;
    }
    if (undoHTML || currentWeekHTML) {
      detailHTML += `<div class="week-detail__actions">${undoHTML}${currentWeekHTML}</div>`;
    }
  }

  return {
    surface,
    offset,
    label: weekOffsetLabel(offset),
    range: pastView ? pastView.range : (strip.range || 'Your seven-day plan'),
    streak: strip,
    pastView,
    cells,
    counts,
    nextPlanned,
    nextText,
    showNext,
    selectedDate,
    detailKind,
    detailHTML,
    canPrev: offset > -HOME_WEEK_HISTORY,
    canNext: offset < 0,
    weekStart: strip.weekStart,
  };
}

function weekCellHTML(cell) {
  const classes = ['home-week-day', `home-week-day--${escapeHtml(cell.status)}`, `day-mark--${escapeHtml(cell.mark)}`];
  if (cell.isToday) classes.push('is-today');
  if (cell.selected) classes.push('is-selected');
  if (cell.surface === 'train') classes.push('tl-week__day');
  const marker = cell.mark === 'finished' ? icon('check', { size: 14 }) : '';
  return `<button type="button" class="${classes.join(' ')}" data-home-date="${escapeHtml(cell.date || '')}" data-day="${escapeHtml(cell.day)}" data-mark-kind="${escapeHtml(cell.mark)}" aria-label="${escapeHtml(cell.ariaLabel)}" aria-pressed="${cell.selected}"${cell.isToday ? ' aria-current="date"' : ''}>
      <span class="home-week-day__name">${escapeHtml(cell.label)}</span>
      <span class="home-week-day__date">${escapeHtml(cell.dayNumber)}</span>
      <span class="home-week-day__mark" data-mark="${escapeHtml(cell.mark)}" aria-hidden="true">${marker}</span>
    </button>`;
}

/**
 * Render the full inner content of the week rail mount.
 * @param {ReturnType<typeof buildWeekPanel>} panel
 */
export function weekPanelHTML(panel) {
  if (!panel) return '';
  const prefix = panel.surface === 'train' ? 'train' : '';
  const id = (name) => (prefix ? `${prefix}${String(name).replace(/^home/, '')}` : name);
  const cells = panel.cells.map((cell) => weekCellHTML({ ...cell, surface: panel.surface })).join('');
  const prevDisabled = panel.canPrev ? '' : 'disabled';
  const nextDisabled = panel.canNext ? '' : 'disabled';
  return `<div class="home-week__rail-inner">
    <div class="home-week__head">
      <div class="home-week__titles">
        <h2 class="home-week__title" id="${id('homeWeekLabel')}">${escapeHtml(panel.label)}</h2>
        <p class="home-week__meta">
          <span class="home-week__range" id="${id('homeWeekRange')}">${escapeHtml(panel.range)}</span>
          <span class="home-week__count home-week__count--finished" id="${id('homeWeekFinished')}"${panel.counts.showFinished ? '' : ' hidden'}>${escapeHtml(panel.counts.finished)}</span>
          <span class="home-week__count" id="${id('homeWeekCount')}"${panel.counts.showLogged ? '' : ' hidden'}>${escapeHtml(panel.counts.logged)}</span>
        </p>
      </div>
      <div class="home-week__nav" role="group" aria-label="Week navigation">
        <button type="button" class="home-week__nav-btn" data-action="home-week-prev" aria-label="Previous week" ${prevDisabled}>${icon('chevron-left', { size: 20 })}</button>
        <button type="button" class="home-week__nav-btn" data-action="home-week-next" aria-label="Next week" ${nextDisabled}>${icon('chevron-right', { size: 20 })}</button>
      </div>
    </div>
    <div class="home-week__days" id="${id('homeWeekDays')}" role="group" aria-label="Week dates">${cells}</div>
    <p class="home-week__next" id="${id('homeWeekNext')}"${panel.showNext ? '' : ' hidden'}>${escapeHtml(panel.showNext ? panel.nextText : '')}</p>
    <div class="home-week__detail" id="${id('homeWeekDetail')}" aria-live="polite">${panel.detailHTML}</div>
  </div>`;
}

const railObservers = new WeakMap();

/** Keep the selected date in view locally after render and text-size changes. */
export function observeWeekRail(mount) {
  const rail = mount?.querySelector('.home-week__days');
  if (!rail) return;
  function centerSelection() {
    if (rail.scrollWidth <= rail.clientWidth + 1) return;
    const selected = rail.querySelector('.is-selected') || rail.querySelector('.is-today');
    if (!selected) return;
    const { left, width } = selected.getBoundingClientRect();
    rail.scrollLeft += left - rail.getBoundingClientRect().left - (rail.clientWidth - width) / 2;
  }
  centerSelection();
  if (typeof ResizeObserver === 'undefined') return;
  railObservers.get(mount)?.disconnect();
  const observer = new ResizeObserver(centerSelection);
  observer.observe(rail);
  // Root text changes the cell size without necessarily resizing the rail.
  const cell = rail.querySelector('.home-week-day');
  if (cell) observer.observe(cell);
  railObservers.set(mount, observer);
}

// =============================================================================
// In-document week state and interactions (shared by Home and Train).
// Presentation only: never enters appState, an export or a training record.
// =============================================================================
const WEEK_UI = {
  home: { day: null, offset: 0, selectedDate: null },
  train: { day: null, offset: 0, selectedDate: null },
};

/** @param {'home'|'train'} surface */
export function getWeekPanelUi(surface, todayISO = todayKey()) {
  const key = surface === 'train' ? 'train' : 'home';
  const state = WEEK_UI[key];
  if (state.day !== todayISO) {
    state.day = todayISO;
    state.offset = 0;
    state.selectedDate = null;
  }
  return { offset: state.offset, selectedDate: state.selectedDate };
}

/** @param {'home'|'train'} surface */
export function resetWeekPanelUi(surface, todayISO = todayKey()) {
  const key = surface === 'train' ? 'train' : 'home';
  WEEK_UI[key] = { day: todayISO, offset: 0, selectedDate: null };
}

/** @param {'home'|'train'} surface */
export function setWeekPanelUi(surface, patch, todayISO = todayKey()) {
  const key = surface === 'train' ? 'train' : 'home';
  const state = WEEK_UI[key];
  if (state.day !== todayISO) {
    state.day = todayISO;
    state.offset = 0;
    state.selectedDate = null;
  }
  if (patch && typeof patch === 'object') {
    if ('offset' in patch) {
      state.offset = Math.max(-HOME_WEEK_HISTORY, Math.min(0, Number(patch.offset) || 0));
    }
    if ('selectedDate' in patch) {
      state.selectedDate = patch.selectedDate || null;
    }
  }
  return { offset: state.offset, selectedDate: state.selectedDate };
}

const WEEK_ACTIONS = new Set([
  'home-week-prev', 'home-week-next', 'home-week-today', 'home-week-recap',
  'undo-move', 'home-open-day-activity',
]);

let _weekWiring = null;

/**
 * Restore keyboard focus after a week-panel re-render. Prefer the explicit
 * selection/action target; if that control is now disabled or gone, fall back
 * to the selected date cell, the first date cell or the heading.
 * @param {'home'|'train'} surface
 * @param {{ action?: string, date?: string }} [focus]
 */
export function focusWeekPanel(surface, focus = {}) {
  if (typeof document === 'undefined') return;
  const root = document.querySelector(surface === 'train' ? '#trainLanding' : '#view-home');
  if (!root) return;
  let target = null;
  if (focus?.date) {
    target = root.querySelector(`.home-week-day[data-home-date="${String(focus.date).replace(/[^0-9-]/g, '')}"]`);
  }
  if (!target && focus?.action) {
    target = root.querySelector(`[data-action="${String(focus.action).replace(/[^a-z0-9-]/g, '')}"]:not(:disabled)`);
  }
  if (!target || target.hasAttribute?.('disabled')) {
    target = root.querySelector('.home-week-day[aria-pressed="true"]')
      || root.querySelector('.home-week-day')
      || root.querySelector('.home-week__title');
  }
  if (!target) return;
  try { /** @type {HTMLElement} */ (target).focus({ preventScroll: true }); } catch (_) { /* ignore */ }
  const targetEl = /** @type {HTMLElement} */ (target);
  if (targetEl.classList?.contains('home-week-day')) {
    try { targetEl.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) { /* ignore */ }
  }
}

/**
 * Wire the shared week interactions once at boot. Home and Train each supply a
 * render callback; selecting a date, paging weeks and Undo never start, replace
 * or commit a workout by themselves.
 *
 * @param {{
 *   getState: () => any,
 *   programLookup: (id: string) => any,
 *   saveState: (suppress?: boolean) => any,
 *   rerender: (surface: 'home'|'train', focus?: { action?: string, date?: string }) => void,
 * }} deps
 */
export function initWeekPanelInteractions(deps) {
  if (typeof document === 'undefined' || _weekWiring) {
    _weekWiring = deps;
    return;
  }
  _weekWiring = deps;

  const surfaceFor = (target) => {
    if (target?.closest?.('#view-home')) return 'home';
    if (target?.closest?.('#trainLanding')) return 'train';
    return null;
  };

  document.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement|null} */ (event.target instanceof Element ? event.target : null);
    if (!target) return;
    const surface = surfaceFor(target);
    if (!surface) return;
    const today = todayKey();

    const actionEl = target.closest('[data-action]');
    const action = actionEl?.getAttribute('data-action') || '';
    const cell = target.closest('.home-week-day[data-home-date]');

    if (cell && !cell.hasAttribute('disabled')) {
      const date = cell.getAttribute('data-home-date');
      if (!date) return;
      event.preventDefault();
      setWeekPanelUi(surface, { selectedDate: date }, today);
      deps.rerender(surface, { date });
      return;
    }
    if (!action || !WEEK_ACTIONS.has(action)) return;
    if (action === 'home-open-day-activity') {
      const date = actionEl?.getAttribute('data-date');
      if (!date) return;
      event.preventDefault();
      document.dispatchEvent(new CustomEvent('app:open-activities', { detail: { date, trigger: actionEl } }));
      return;
    }
    event.preventDefault();
    const current = getWeekPanelUi(surface, today);
    if (action === 'home-week-prev') {
      setWeekPanelUi(surface, { offset: current.offset - 1, selectedDate: null }, today);
      deps.rerender(surface, { action });
    } else if (action === 'home-week-next') {
      setWeekPanelUi(surface, { offset: current.offset + 1, selectedDate: null }, today);
      deps.rerender(surface, { action });
    } else if (action === 'home-week-today') {
      setWeekPanelUi(surface, { offset: 0, selectedDate: null }, today);
      deps.rerender(surface, { date: today });
    } else if (action === 'home-week-recap') {
      setWeekPanelUi(surface, { selectedDate: null }, today);
      deps.rerender(surface, { action: 'home-week-recap' });
    } else if (action === 'undo-move') {
      const state = deps.getState?.();
      const day = actionEl?.getAttribute('data-day') || '';
      const weekStart = actionEl?.getAttribute('data-week-start') || '';
      if (!state || !day || !weekStart) return;
      const undone = undoMove(state, day, weekStart, null);
      if (!undone) { showToast('The move could not be undone', true); return; }
      deps.saveState?.(true);
      try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
      deps.rerender(surface, { date: defaultDateFor(weekStart, day) || today });
      showToast('Workout move undone');
    }
  });
}
