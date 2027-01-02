// @ts-check
// =============================================================================
// ACTIVITIES — full-screen history and exact activity detail/deletion.
// =============================================================================
import {
  activityDestinationForDate, buildActivityHistory, filterActivityHistory, findUniqueActivity, searchActivityHistory,
} from './activities/model.js';
import {
  MONTH_NAMES, buildActivityCalendar, latestActivityMonth, shiftCalendarMonth,
} from './activities/calendar.js';
import {
  deleteRunActivity, deleteStrengthActivity,
  restoreRunActivity, restoreStrengthActivity,
} from './activities/mutations.js';
import { buildSessionRecap, renderSessionRecapHTML } from './session-recap.js';
import { shareWorkoutCard } from './share/workout-share.js';
import { openSavedWorkoutEditor, closeSavedWorkoutEditor, saveSavedWorkoutEditor } from './workout/edit-saved.js';
import { deleteMapFromDB, getActivityStream, deleteActivityStream } from './db.js';
import { markArchivedWeekDirty, markRecordingsDirty } from './state/split-storage.js';
import { renderRunMap } from './workout-map.js';
import { mountRouteMaps, destroyRouteMaps } from './map/route-map.js';
import { confirmModal, datePromptModal } from './ui/confirm-modal.js';
import { dayOccupancy, isValidBackdatedDate, localToday } from './workout/backdated-session.js';
import { getProgramById, selectedDay, showToast } from './state.js';
import { getWeekModifier } from './schema.js';
import { prescribeSetsForLift } from './engine.js';
import { showUndo as showUndoBar, runUndo } from './ui/undo-bar.js';
import { openManagedModal, closeManagedModal, modalStackDepth } from './ui/modal-stack.js';
import { captureReturn, goBack, navigationOrigin, pushNavigation, retireNavigation } from './navigation/history.js';
import { destinationById, TAB_TARGETS } from './navigation/destinations.js';
import { icon } from './ui/icons.js';
import { dashboardExperience } from './ui/customize.js';
import { openActivityRenameModal, openActivityTypeModal } from './activities/rename-dialog.js';
import {
  activeWorkoutTitleKey, dayCustomActivityTitle, getCustomActivityTitle, resetActivityTitle,
  resolveActivityTitle, setActivityTitle,
} from './activities/titles.js';
import { activeOneOffSession, activeWorkoutDay, activeWorkoutWeekKey } from './workout/one-off-session.js';
import { activityTypeLabel, activityTypeOptions } from './activities/classification.js';
import { buildActivityDetailModel, renderActivityDetailHTML } from './activities/activity-detail.js';
import { dayBlueprintForWeek } from './programs/week-overrides.js';
import { openActivityShareSheet } from './activities/activity-share.js';
import {
  findManualActivity, deleteManualActivity, restoreManualActivity, manualActivityRowId,
  plannedActivityLinks, setPlannedActivityLink,
} from './activities/manual-activities.js';
import { openManualActivitySheet, renderManualActivityDetailHTML } from './activities/manual-activity-sheet.js';
import { openRecordingMetadataSheet } from './activities/recording-metadata-sheet.js';
import {
  unlinkGarminWorkoutRecording, prepareGarminRelink, garminMatchSuggestionForRecording,
} from './activities/garmin-ingest.js';
import { initInteractiveCharts } from './analytics/charts/interactive-chart.js';
import {
  getRecording, recordingForActivity, detachRecording, setRecordingActivityType,
  deleteStandaloneRecordingActivity, restoreStandaloneRecordingActivity,
} from './activities/recordings.js';

let _getState = null;
let _saveState = null;
let _filter = 'all';
let _dateFilter = null;
let _origin = 'all';
let _activationFilter = null;
let _activationLabel = null;
let _selected = null;
let _detailTab = 'summary';
let _view = 'list';
let _search = '';
let _calendar = null;
let _dayDate = null;
let _historyOrigin = null;
const _historyEntries = new Set();
let _menuNavigation = null;
let _typeFilter = 'all';
let _selectedDetail = null;
let _detailChartField = null;
let _detailToken = 0;
// Large histories (10 years / 500 FIT ≈ 2,576 rows) stay bounded: the list
// renders one page at a time while filters/search/calendar still operate on
// every activity and "Show more" keeps every row reachable.
export const HISTORY_PAGE_SIZE = 60;
let _listLimit = HISTORY_PAGE_SIZE;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/**
 * The Delete menu item's visible label. Exported because a session title can
 * come from an imported CSV, and this string is interpolated into `innerHTML`:
 * the escape has to be testable without a browser.
 * @param {{ kind?: string, title?: string }|null} activity
 */
export function deleteActivityButtonLabel(activity) {
  if (activity?.kind === 'run' || activity?.kind === 'activity') {
    return `Delete ${esc(String(activity.title || 'activity').toLowerCase())}`;
  }
  return 'Delete strength workout';
}

function activityIcon(rowOrKind) {
  const kind = typeof rowOrKind === 'string' ? rowOrKind : rowOrKind?.kind;
  const candidate = typeof rowOrKind === 'object' ? rowOrKind?.iconName : null;
  const name = candidate || (kind === 'run' ? 'run' : 'dumbbell');
  return icon(name, { size: 20 });
}

function dateHeading(localDate) {
  if (!localDate) return 'Date unavailable';
  const date = new Date(`${localDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return localDate;
  return date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

function replacementPrescription(state, weekKey, day) {
  const week = state.weeks?.[weekKey];
  const activeSlot = /^\d+$/.test(String(weekKey))
    && (!week?.activationId || week.activationId === state.activeActivationId);
  if (!activeSlot) return { lifts: {}, liftOrder: [] };
  const program = getProgramById(state.activeProgramId);
  const blueprint = program ? dayBlueprintForWeek(program, weekKey, day) : null;
  const names = (blueprint?.lifts || []).filter((name) => typeof name === 'string' && name.trim());
  if (!program || !names.length) return { lifts: {}, liftOrder: [] };
  const lifts = {};
  const modifier = getWeekModifier(program, weekKey);
  for (const name of names) {
    try { lifts[name] = prescribeSetsForLift(weekKey, day, name, blueprint.desc, modifier, { program, week: weekKey, dayKey: day, state }); }
    catch (_) { /* a deleted log must not invent a broken prescription */ }
  }
  return { lifts, liftOrder: Object.keys(lifts) };
}

export function initActivities(getStateFn, saveStateFn) {
  _getState = getStateFn;
  _saveState = saveStateFn;

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || modalStackDepth()) return;
    if (requestActivitiesBack()) event.preventDefault();
  });

  // Keep an open History list/detail in sync when an import, rename or detach
  // changes the underlying state while History is mounted.
  const refreshVisibleHistory = () => {
    if (!isActivitiesOpen()) return;
    if (_selected) {
      _selected = findUniqueActivity(activityRows(), _selected.id, _selected) || _selected;
      paintDetail();
    } else renderList();
  };
  document.addEventListener('app:storage-loaded', refreshVisibleHistory);
  document.addEventListener('app:garmin-synced', refreshVisibleHistory);
  if (typeof window !== 'undefined' && window.matchMedia) {
    const media = window.matchMedia('(min-width: 1120px)');
    media.addEventListener?.('change', () => {
      if (isActivitiesOpen()) refreshVisibleHistory();
    });
  }

  document.addEventListener('change', (event) => {
    const select = /** @type {HTMLSelectElement|null} */ (event.target);
    if (!select) return;
    if (select.id === 'historySourceFilter') {
      _origin = select.value === 'app' || select.value === 'imported' ? select.value : 'all';
      _listLimit = HISTORY_PAGE_SIZE;
      renderList();
      return;
    }
    if (select.id === 'historyTypeFilter') {
      _typeFilter = select.value === 'all' || /^[a-z_]{2,30}$/.test(select.value) ? select.value : 'all';
      _listLimit = HISTORY_PAGE_SIZE;
      renderList();
    }
  });

  // Search is client-side and instant. Re-render preserves the caret so typing
  // never jumps to the end or loses focus.
  document.addEventListener('input', (event) => {
    const input = /** @type {HTMLInputElement|null} */ (event.target);
    if (!input || input.id !== 'historySearchInput') return;
    _search = input.value;
    _listLimit = HISTORY_PAGE_SIZE;
    renderList();
    const next = /** @type {HTMLInputElement|null} */ (document.getElementById('historySearchInput'));
    if (next) {
      next.focus();
      const end = next.value.length;
      try { next.setSelectionRange(end, end); } catch { /* some input types */ }
    }
  });
}

// One row source for the list, detail lookup and date deep links. The program
// lookup resolves a programmed week's day title (Home's title) instead of the
// generic "Strength Workout".
function activityRows(state = _getState?.()) {
  return buildActivityHistory(state, { programLookup: getProgramById });
}

export function isActivitiesOpen() {
  const screen = document.getElementById('activitiesScreen');
  return !!screen && screen.style.display !== 'none';
}

/** The New five-item shell promotes History to a genuine persistent root destination. */
export function historyPrimaryMode() {
  const state = _getState?.();
  if (!state || dashboardExperience(state.settings, state) !== 'next') return false;
  return state.settings?.ui?.dashboard?.presentation?.nav !== 'four';
}

export function closeActivityMenu(traverse = true) {
  const menu = document.getElementById('activityActionMenu');
  if (!menu || menu.hidden) return false;
  menu.hidden = true;
  retireNavigation(_menuNavigation, traverse);
  _menuNavigation = null;
  const trigger = document.querySelector('#activitiesScreen [data-action="toggle-activity-menu"]');
  trigger?.setAttribute('aria-expanded', 'false');
  if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
  return true;
}

/** Escape and native Back use the same Back action as the History header. */
export function requestActivitiesBack() {
  if (!isActivitiesOpen()) return false;
  if (!closeActivityMenu()) document.getElementById('activitiesBack')?.click();
  return true;
}

function focusHistoryBack() {
  const primary = historyPrimaryMode();
  const rootList = primary && document.getElementById('activitiesScreen')?.getAttribute('data-view') !== 'detail';
  const target = rootList ? document.getElementById('activitiesTitle') : document.getElementById('activitiesBack');
  if (target instanceof HTMLElement) {
    if (rootList && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }
}

/** The History destination keeps its own list/detail Back and shared sheets. */
function presentActivities(screen, trigger) {
  const primary = historyPrimaryMode();
  if (!isActivitiesOpen()) {
    if (primary) {
      // Primary destination: hide the previous root panel without inerting the
      // persistent bottom navigation. History stays a normal page under the dock.
      const activeView = document.querySelector('.view-container.active');
      _historyOrigin = {
        primary: true,
        trigger: trigger || document.activeElement,
        pageScroll: window.scrollY,
        activeView,
      };
      if (activeView) activeView.classList.remove('active');
      document.documentElement.dataset.dashboardHistory = 'open';
    } else {
      const background = [...document.querySelectorAll('#app-root, .bottom-nav')];
      _historyOrigin = {
        trigger: trigger || document.activeElement,
        scroll: window.scrollY,
        background: background.map((element) => ({ element, inert: element.hasAttribute('inert') })),
      };
      for (const element of background) element.setAttribute('inert', '');
    }
  }
  screen.removeAttribute('inert');
  screen.setAttribute('aria-hidden', 'false');
  screen.style.display = 'block';
  if (primary) {
    screen.scrollTop = 0;
    window.scrollTo(0, 0);
    document.documentElement.dataset.dashboardHistory = 'open';
  } else {
    screen.scrollTop = 0;
  }
  renderActivities();
  document.dispatchEvent(new CustomEvent('app:history-changed', { detail: { open: true } }));
  focusHistoryBack();
}

function activeHistorySource(trigger) {
  const root = document.querySelector('.view-container.active');
  const action = trigger?.closest('[data-coaching-return]') || trigger;
  const tab = root?.id.slice(5);
  const label = destinationById(TAB_TARGETS[tab])?.label || 'Home';
  return { label, restore: captureReturn(root, action || document.activeElement) };
}

function listSnapshot() {
  const filter = _filter, date = _dateFilter, origin = _origin, activation = _activationFilter;
  const label = _activationLabel, view = _view, search = _search, calendar = _calendar;
  const typeFilter = _typeFilter;
  const listLimit = _listLimit;
  return () => {
    _filter = filter; _dateFilter = date; _origin = origin; _activationFilter = activation;
    _activationLabel = label; _view = view; _search = search; _calendar = calendar;
    _typeFilter = typeFilter;
    _listLimit = listLimit;
    _selected = null;
    _selectedDetail = null;
    _detailToken += 1;
  };
}

export function openActivities(options = {}, trigger = null) {
  const screen = document.getElementById('activitiesScreen');
  if (!screen || !_getState) return;
  // History is an app overlay; a link from a Settings leaf must close Settings
  // first or it would present underneath the still-active Settings overlay.
  const settingsOverlay = document.getElementById('settingsOverlay');
  if (settingsOverlay?.classList.contains('active')) {
    document.dispatchEvent(new CustomEvent('app:dismiss-settings'));
  }
  closeHistoryDaySheet();
  if (isActivitiesOpen() && historyPrimaryMode() && !options.date && !options.exact && !options.filter && !options.view) {
    // Re-tapping the selected History tab returns to the exact-record list top
    // instead of stacking a duplicate Back entry.
    closeActivityMenu(false);
    _selected = null;
    _selectedDetail = null;
    _detailToken += 1;
    _dateFilter = null;
    _activationFilter = null;
    _activationLabel = null;
    _filter = 'all';
    _typeFilter = 'all';
    _view = 'list';
    _search = '';
    _listLimit = HISTORY_PAGE_SIZE;
    renderActivities();
    window.scrollTo(0, 0);
    focusHistoryBack();
    return;
  }
  const source = activeHistorySource(trigger);
  let restoreList;
  let restoreListPosition;
  const entry = pushNavigation({
    owner: 'history', label: source.label,
    back: () => {
      restoreList = listSnapshot();
      restoreListPosition = captureReturn(screen, document.activeElement, screen);
      _historyEntries.delete(entry);
      closeActivities({ restoreFocus: false });
      source.restore();
    },
    forward: () => {
      _historyEntries.add(entry);
      restoreList();
      presentActivities(screen, trigger);
      restoreListPosition();
    },
  });
  _historyEntries.add(entry);
  _selected = null;
  _detailTab = 'summary';
  _dateFilter = options.date || null;
  _activationFilter = options.activationId || null;
  _activationLabel = options.label || null;
  _filter = options.filter || 'all';
  _typeFilter = options.type || 'all';
  _view = options.view === 'calendar' ? 'calendar' : 'list';
  _search = '';
  _calendar = null;
  _listLimit = HISTORY_PAGE_SIZE;
  _selectedDetail = null;
  _detailChartField = null;
  _detailToken += 1;
  if (_dateFilter) {
    const [year, month] = _dateFilter.split('-').map(Number);
    if (year && month) _calendar = { year, month: month - 1 };
  }
  let activity;
  if (options.exact) {
    const { week, day, kind, sessionId } = options.exact;
    const matches = activityRows().filter(row => row.week === week && row.day === day && row.kind === kind && (!sessionId || row.sessionId === sessionId));
    if (matches.length === 1) activity = matches[0];
    else showToast('Source workout unavailable', true);
  } else if (options.directIfSingle && _dateFilter) {
    activity = activityDestinationForDate(activityRows(), _dateFilter).activity;
  }
  presentActivities(screen, trigger);
  if (activity) openActivityDetail(activity, document.getElementById('activitiesBack'));
}

export function closeActivities(options = {}) {
  if (!options.force && options.restoreFocus !== false) {
    // The route header is outside the inline menu. Treat its tap as outside
    // dismissal and traverse to the History parent in the same action.
    closeActivityMenu(false);
    if (goBack('history')) return;
  }
  closeHistoryDaySheet();
  closeActivityMenu();
  const screen = document.getElementById('activitiesScreen');
  if (!screen || !isActivitiesOpen()) return;
  // Programmatic departures (such as Repeat) dismiss the whole History stack.
  if (!options.keepNavigation) {
    for (const entry of _historyEntries) retireNavigation(entry);
  }
  _historyEntries.clear();
  _selected = null;
  _selectedDetail = null;
  _detailToken += 1;
  const master = document.getElementById('activitiesMaster');
  if (master) master.innerHTML = '';
  screen.style.display = 'none';
  screen.setAttribute('aria-hidden', 'true');
  screen.setAttribute('inert', '');
  delete document.documentElement.dataset.dashboardHistory;
  const origin = _historyOrigin;
  _historyOrigin = null;
  if (!origin) {
    document.dispatchEvent(new CustomEvent('app:history-changed', { detail: { open: false } }));
    return;
  }
  if (origin.primary) {
    if (!options.keepNavigation && origin.activeView?.isConnected) origin.activeView.classList.add('active');
  } else {
    for (const { element, inert } of origin.background) element.toggleAttribute('inert', inert);
  }
  document.dispatchEvent(new CustomEvent('app:history-changed', { detail: { open: false } }));
  const restoreFocus = options.restoreFocus !== false;
  // Programmatic departures normally suppress focus return; a notification
  // return needs the originating surface's scroll restored without moving
  // focus to the History trigger.
  if (!restoreFocus && options.restoreScroll !== true) return;
  if (restoreFocus && origin.trigger instanceof HTMLElement) origin.trigger.focus({ preventScroll: true });
  window.scrollTo(0, origin.primary ? origin.pageScroll : origin.scroll);
}

function renderRow(row) {
  const showBadge = row.provenance && row.provenance !== row.subtitle;
  return `<button class="activity-history-row activity-history-row--${row.kind}" data-action="open-activity-detail" data-activity-id="${esc(row.id)}" data-week="${esc(row.week)}" data-day="${esc(row.day)}">
    <span class="activity-history-icon" aria-hidden="true">${activityIcon(row)}</span>
    <span class="activity-history-main">
      <span class="activity-history-title">${esc(row.title)}${showBadge ? ` <span class="activity-source-badge">${esc(row.provenance)}</span>` : ''}</span>
      <span class="activity-history-sub">${esc(row.subtitle || row.dateLabel)}</span>
      <span class="activity-history-date">${esc(row.dateLabel)}</span>
    </span>
    <span class="activity-history-metrics">${row.metrics.map((metric) => `<span>${esc(metric)}</span>`).join('')}</span>
    <span class="activity-history-chevron" aria-hidden="true">›</span>
  </button>`;
}

function monthLabel(monthKey) {
  const [year, month] = String(monthKey || '').split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) return 'Undated';
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function historyViewToggle() {
  const button = (value, label) => `<button type="button" class="history-view-btn${_view === value ? ' is-active' : ''}" data-action="set-history-view" data-view="${value}" aria-pressed="${_view === value}">${label}</button>`;
  return `<div class="history-view-toggle" role="group" aria-label="History view">${button('list', 'List')}${button('calendar', 'Calendar')}</div>`;
}

function fullDayLabel(date) {
  if (!date) return 'Day';
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

async function promptPastSession() {
  const state = _getState?.();
  if (!state) return;
  const today = localToday();
  const date = await datePromptModal({
    title: 'Log a past session',
    message: 'Choose the day you trained. Your plan and the current week are not changed.',
    label: 'Date',
    value: today,
    max: today,
  });
  if (!date) return;
  const valid = isValidBackdatedDate(date, today);
  if (!valid.ok) { showToast(valid.reason || 'Choose a real date.', true); return; }
  const occupied = dayOccupancy(state, date);
  if (occupied.total > 0) {
    const keepBoth = await confirmModal({
      title: 'That day already has training',
      message: `${occupied.total} session${occupied.total === 1 ? '' : 's'} already logged on ${fullDayLabel(date)}. Keep both?`,
      confirmLabel: 'Keep both',
      cancelLabel: 'Cancel',
    });
    if (!keepBoth) return;
  }
  document.dispatchEvent(new CustomEvent('app:backdate-session', { detail: { date } }));
}

function dayRowsFor(date) {
  const all = activityRows();
  const typed = filterActivityHistory(all, _filter, null, _activationFilter, _origin, _typeFilter);
  return typed.filter((row) => row.localDate === date);
}

/** Open one calendar day's sessions without leaving the month. */
export function openHistoryDaySheet(date) {
  const sheet = document.getElementById('historyDaySheet');
  const body = document.getElementById('historyDayBody');
  const title = document.getElementById('historyDayTitle');
  if (!sheet || !body || !date) return false;
  const rows = dayRowsFor(date);
  _dayDate = date;
  if (title) title.textContent = fullDayLabel(date);
  body.innerHTML = rows.length
    ? `<div class="activity-history-list">${rows.map(renderRow).join('')}</div>`
    : `<div class="activity-history-empty"><span>○</span><strong>No activities on this day</strong><p>Training logged on this date with the current filters would appear here.</p></div>`;
  const full = sheet.querySelector('[data-action="history-day-full"]');
  if (full) full.toggleAttribute('hidden', rows.length === 0);
  sheet.classList.add('active');
  document.getElementById('historyDayBackdrop')?.classList.add('active');
  openManagedModal(sheet, { initialFocus: sheet.querySelector('[data-action="close-history-day"]') });
  return true;
}

export function closeHistoryDaySheet() {
  const sheet = document.getElementById('historyDaySheet');
  if (!sheet || !sheet.classList.contains('active')) return false;
  sheet.classList.remove('active');
  document.getElementById('historyDayBackdrop')?.classList.remove('active');
  closeManagedModal(sheet);
  _dayDate = null;
  return true;
}

function historyCalendarHTML(state, rows) {
  if (!_calendar) _calendar = latestActivityMonth(rows);
  const cal = buildActivityCalendar(rows, _calendar.year, _calendar.month, state?.settings?.weekStartDay);
  const sunStart = cal.weekStartDay === 'sun';
  const headers = sunStart ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const today = todayISO();
  const cells = cal.cells.map((cell) => {
    if (!cell.date) return '<div class="cal-cell" aria-hidden="true"></div>';
    const dots = [
      cell.strength ? '<span class="cal-dot cal-dot-gym"></span>' : '',
      cell.runs ? '<span class="cal-dot cal-dot-run"></span>' : '',
      cell.activities ? '<span class="cal-dot cal-dot-activity"></span>' : '',
    ].join('');
    const count = cell.rows.length;
    const classes = ['cal-cell'];
    if (cell.date === today) classes.push('cal-today');
    if (count) classes.push('cal-has-activity');
    return `<button type="button" class="${classes.join(' ')}" data-action="history-calendar-day" data-date="${cell.date}" aria-label="${esc(`${cell.date}: ${count} ${count === 1 ? 'activity' : 'activities'}`)}">
      <span class="cal-num">${cell.day}</span>${dots ? `<div class="cal-dots">${dots}</div>` : ''}
    </button>`;
  }).join('');
  return `<div class="history-calendar">
    <div class="history-calendar-head">
      <button type="button" class="history-calendar-nav" data-action="history-calendar-prev" aria-label="Previous month">‹</button>
      <strong>${esc(cal.label)}</strong>
      <button type="button" class="history-calendar-nav" data-action="history-calendar-next" aria-label="Next month">›</button>
    </div>
    <div class="cal-grid history-calendar-grid">
      ${headers.map((label) => `<div class="cal-hdr">${label}</div>`).join('')}
      ${cells}
    </div>
    ${cal.hasActivity ? '' : '<p class="history-calendar-empty">No training logged in this month.</p>'}
    <p class="history-calendar-hint">Tap a day to see its sessions.</p>
  </div>`;
}

function historyRowsHTML(rows) {
  let lastMonth = '';
  return rows.map((row) => {
    const month = row.localDate ? row.localDate.slice(0, 7) : '';
    const header = month && month !== lastMonth
      ? `<div class="activity-month-header">${esc(monthLabel(month))}</div>`
      : '';
    lastMonth = month || lastMonth;
    return header + renderRow(row);
  }).join('');
}

function historyEmptyHTML() {
  if (_search) {
    return `<div class="activity-history-empty"><span>○</span><strong>No matching training</strong><p>Nothing matches “${esc(_search)}”. Try a workout, run or exercise name.</p></div>`;
  }
  if (_dateFilter) {
    return `<div class="activity-history-empty"><span>○</span><strong>No training on this date</strong><p>Pick another day or clear the date filter.</p></div>`;
  }
  return `<div class="activity-history-empty"><span>○</span><strong>No training logged here</strong><p>Completed strength workouts and runs will appear as separate activities.</p></div>`;
}

function renderHistoryMaster(state) {
  const master = typeof document !== 'undefined' ? document.getElementById('activitiesMaster') : null;
  if (!master) return;
  const desktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 1120px)').matches;
  if (!state || !_selected || !desktop) { master.innerHTML = ''; return; }
  const typed = filterActivityHistory(activityRows(state), _filter, _view === 'list' ? _dateFilter : null, _activationFilter, _origin, _typeFilter);
  const rows = searchActivityHistory(typed, _search);
  const shown = rows.slice(0, 80);
  master.innerHTML = `<div class="activities-master__head">
      <span class="activity-history-eyebrow">Training history</span>
      <h2>${rows.length} ${rows.length === 1 ? 'activity' : 'activities'}</h2>
    </div>
    <div class="activity-history-list">${shown.length ? shown.map((row) => {
      const html = renderRow(row);
      return row.id === _selected.id ? html.replace('class="activity-history-row ', 'class="activity-history-row is-current ') : html;
    }).join('') : '<p class="activities-master__empty">No activities match these filters.</p>'}</div>
    ${rows.length > shown.length ? `<p class="activities-master__more">+ ${rows.length - shown.length} more in the full History list</p>` : ''}`;
}

function renderList() {
  // Machine-readable mode for the tap-map audit: History shows either the list
  // or one activity, and the crawler must not mistake the second for the first.
  document.getElementById('activitiesScreen')?.setAttribute('data-view', 'list');
  const state = _getState?.();
  const content = document.getElementById('activitiesContent');
  const master = typeof document !== 'undefined' ? document.getElementById('activitiesMaster') : null;
  if (master) master.innerHTML = '';
  const title = document.getElementById('activitiesTitle');
  const back = document.getElementById('activitiesBack');
  const actions = document.getElementById('activitiesHeaderActions');
  if (!state || !content) return;
  if (title) title.textContent = 'History';
  if (back) {
    back.textContent = '‹';
    if (historyPrimaryMode()) {
      back.style.display = 'none';
      back.setAttribute('aria-hidden', 'true');
      back.setAttribute('tabindex', '-1');
    } else {
      back.style.display = '';
      back.removeAttribute('aria-hidden');
      back.removeAttribute('tabindex');
      back.setAttribute('aria-label', 'Close history');
    }
  }
  if (actions) {
    actions.innerHTML = `<button type="button" class="history-view-btn" data-action="open-manual-activity-log" aria-label="Log a non-strength activity">Log activity</button><button type="button" class="history-view-btn" data-action="log-past-session" aria-label="Log a past session">Log past</button>`;
  }

  const all = activityRows(state);
  const typed = filterActivityHistory(all, _filter, _view === 'list' ? _dateFilter : null, _activationFilter, _origin, _typeFilter);
  const rows = _view === 'list' ? searchActivityHistory(typed, _search) : typed;
  const typeCounts = new Map();
  for (const row of all) {
    if (!row.activityType) continue;
    typeCounts.set(row.activityType, (typeCounts.get(row.activityType) || 0) + 1);
  }
  if (_typeFilter !== 'all' && !typeCounts.has(_typeFilter)) typeCounts.set(_typeFilter, 0);
  const typeOptions = [...typeCounts.entries()].sort((a, b) => activityTypeLabel(a[0]).localeCompare(activityTypeLabel(b[0])))
    .map(([value]) => `<option value="${esc(value)}"${_typeFilter === value ? ' selected' : ''}>${esc(activityTypeLabel(value))}</option>`).join('');
  const filterLabel = _typeFilter !== 'all' ? activityTypeLabel(_typeFilter)
    : _view === 'calendar' ? 'All training history'
    : _search ? 'Search results'
      : _dateFilter ? dateHeading(_dateFilter)
        : _activationFilter ? (_activationLabel || 'Previous program run')
          : 'All training history';

  const primaryList = historyPrimaryMode();
  const showContext = !primaryList || filterLabel !== 'All training history';
  const filters = `<div class="activity-filter-row">
    <div class="activity-filter-bar" role="group" aria-label="Activity type">
      ${[['all', 'All'], ['strength', 'Strength'], ['run', 'Runs & walks'], ['activity', 'Other']].map(([value, label]) =>
        `<button class="activity-filter${_filter === value ? ' activity-filter--active' : ''}" data-action="filter-activities" data-filter="${value}" aria-pressed="${_filter === value}">${label}</button>`
      ).join('')}
    </div>
    <div class="history-filter-selects">
      <label class="activity-source-filter">
        <span>Activity type</span>
        <select id="historyTypeFilter" aria-label="Specific activity type">
          <option value="all"${_typeFilter === 'all' ? ' selected' : ''}>All activity types</option>
          ${typeOptions}
        </select>
      </label>
      <label class="activity-source-filter">
        <span>Source</span>
        <select id="historySourceFilter" aria-label="Activity source">
          <option value="all"${_origin === 'all' ? ' selected' : ''}>All sources</option>
          <option value="app"${_origin === 'app' ? ' selected' : ''}>Logged in app</option>
          <option value="imported"${_origin === 'imported' ? ' selected' : ''}>Imported</option>
        </select>
      </label>
    </div>
  </div>`;

  const search = `<label class="history-search">
    <span aria-hidden="true">⌕</span>
    <input id="historySearchInput" type="search" value="${esc(_search)}" aria-label="Search history" placeholder="Search history" autocomplete="off">
  </label>`;

  const visibleRows = _view === 'list' ? rows.slice(0, Math.max(0, _listLimit)) : rows;
  const remainingRows = _view === 'list' ? Math.max(0, rows.length - visibleRows.length) : 0;
  const showMore = remainingRows > 0
    ? `<div class="activity-history-more">
        <p class="activity-history-more__count">Showing ${visibleRows.length} of ${rows.length} activities</p>
        <button type="button" class="activity-history-more__btn" data-action="history-show-more" aria-label="Show more activities, ${remainingRows} remaining">Show ${Math.min(remainingRows, HISTORY_PAGE_SIZE)} more</button>
      </div>`
    : '';
  const body = _view === 'calendar'
    ? historyCalendarHTML(state, typed)
    : `${filters}${search}<div class="activity-history-list">${visibleRows.length ? historyRowsHTML(visibleRows) : (_origin !== 'all'
      ? `<div class="activity-history-empty"><span>○</span><strong>No ${_origin === 'imported' ? 'imported' : 'logged-in-app'} activities</strong><p>Change the source filter or clear the search.</p></div>`
      : historyEmptyHTML())}</div>${showMore}`;

  content.innerHTML = `
    <div class="activity-history-hero">
      <div class="activity-history-hero-top">
        <div>
          ${primaryList ? '' : '<span class="activity-history-eyebrow">Training history</span>'}
          ${showContext ? `<h2>${esc(filterLabel)}</h2>` : ''}
          <p>${rows.length} ${rows.length === 1 ? 'activity' : 'activities'}</p>
        </div>
        ${historyViewToggle()}
      </div>
      ${_dateFilter || _activationFilter ? '<button class="activity-date-clear" data-action="clear-activity-date">View all history</button>' : ''}
    </div>
    ${body}`;
}

function openActivityDetail(activity, trigger, { returnToOrigin = false } = {}) {
  if (!activity) { showToast('Source workout unavailable', true); return; }
  const screen = document.getElementById('activitiesScreen');
  if (!screen) return;
  const calendarDay = trigger?.closest('#historyDaySheet') ? _dayDate : null;
  closeHistoryDaySheet();
  // Desktop master-detail: choosing another record in the persistent master
  // list swaps the open record in place without stacking another History step.
  const fromMaster = isActivitiesOpen() && screen.getAttribute('data-view') === 'detail'
    && trigger instanceof Element && !!trigger.closest('#activitiesMaster');
  if (fromMaster) {
    const next = findUniqueActivity(activityRows(), activity.id, activity);
    if (!next) { showToast('Source workout unavailable', true); return; }
    closeActivityMenu();
    _selected = next;
    _selectedDetail = null;
    _detailChartField = null;
    _detailToken += 1;
    _detailTab = 'summary';
    paintDetail();
    const current = document.querySelector('#activitiesMaster .activity-history-row.is-current');
    if (current instanceof HTMLElement) current.focus({ preventScroll: true });
    return;
  }
  if (!isActivitiesOpen() && !returnToOrigin) openActivities({}, trigger);
  const fromList = isActivitiesOpen();
  const source = activeHistorySource(trigger);
  const previousList = listSnapshot();
  const sourceRow = calendarDay
    ? [...screen.querySelectorAll('[data-action="history-calendar-day"]')].find((el) => el.getAttribute('data-date') === calendarDay)
    : fromList && !screen.contains(trigger) ? document.getElementById('activitiesBack') : trigger;
  const restore = fromList ? captureReturn(screen, sourceRow, screen) : source.restore;
  let returnTab = 'summary';
  const enter = () => {
    _selected = findUniqueActivity(activityRows(), activity.id, activity);
    _selectedDetail = null;
    _detailChartField = null;
    _detailToken += 1;
    _detailTab = returnTab;
    if (!_selected) showToast('Source workout unavailable', true);
    presentActivities(screen, trigger);
  };
  const entry = pushNavigation({
    owner: 'history', label: fromList ? 'History' : source.label,
    back: () => {
      returnTab = _detailTab;
      _historyEntries.delete(entry);
      if (fromList) {
        previousList();
        renderList();
      } else closeActivities({ restoreFocus: false });
      restore();
    },
    forward: () => {
      _historyEntries.add(entry);
      enter();
    },
  });
  _historyEntries.add(entry);
  enter();
}

function resolveSelectedRecording(state, activity) {
  if (!state || !activity) return null;
  if (activity.recordingId) {
    const direct = getRecording(state, activity.recordingId);
    if (direct) return direct;
  }
  const linked = recordingForActivity(state, activity.id);
  if (linked) return linked;
  return null;
}

function recordingOriginText(recording) {
  if (recording.attachmentKind === 'standalone') return 'FIT sensor recording';
  if (recording.attachmentKind === 'legacy') return 'FIT enrichment of imported activity';
  if (recording.attachmentKind === 'supplementary') return 'FIT sensor recording attached to workout';
  return 'FIT sensor recording';
}

function garminContextHTML(state, activity, recording) {
  if (!state || !activity || !state.garmin) return '';
  const metas = state.garmin.activities || {};
  const providerId = recording?.provider?.provider === 'garmin' ? String(recording.provider.activityId || '') : '';
  const myMeta = providerId ? metas[providerId] : null;
  const reviewEntries = Object.entries(metas).filter(([, meta]) => meta && meta.state === 'needs-review'
    && ((meta.candidateActivityId && meta.candidateActivityId === activity.id)
      || (recording && meta.recordingId === recording.id)));
  const review = reviewEntries[0] ? { id: reviewEntries[0][0], meta: reviewEntries[0][1] } : null;
  const candidateLabel = (meta) => {
    const row = activityRows().find((entry) => entry.id === meta.candidateActivityId)
      || (meta.candidateWeekKey ? activityRows().find((entry) => entry.week === meta.candidateWeekKey && entry.day === meta.candidateDay) : null);
    if (row) return row.title;
    const week = meta.candidateWeekKey ? state.weeks?.[meta.candidateWeekKey] : null;
    return week?.sessionTitle || (meta.candidateKind === 'run' ? 'OpenHybrid run' : 'OpenHybrid workout');
  };
  if (review) {
    const target = review.meta;
    return `<section class="garmin-context garmin-context--review" data-state="review" aria-label="Garmin recording needs review">
      <div class="garmin-context__copy">
        <span class="garmin-context__kicker">Garmin recording · review suggested match</span>
        <strong>${esc(candidateLabel(target))}</strong>
        <p>${esc(target.title || 'A Garmin recording')} looks like the same session. Linking keeps your logged sets and adds the Garmin heart rate, duration and sensor recording to this one History entry. Nothing changes until you choose.</p>
      </div>
      <div class="garmin-context__actions">
        <button type="button" class="cs-primary" data-action="garmin-review-link" data-activity-id="${esc(review.id)}">Link recording</button>
        <button type="button" class="cs-secondary" data-action="garmin-review-separate" data-activity-id="${esc(review.id)}">Keep separate</button>
        <button type="button" class="cs-quiet" data-action="garmin-review-ignore" data-activity-id="${esc(review.id)}">Ignore</button>
      </div>
    </section>`;
  }
  if (recording && recording.attachmentKind !== 'standalone' && (providerId || recording.supplementary || recording.legacyEnriched)) {
    // Compact provenance indicator only: the linked detail hierarchy carries the
    // strength performance, physiology summary and recording management.
    const linkedLabel = providerId ? 'Garmin recording linked' : 'Sensor recording linked';
    return `<div class="garmin-indicator garmin-indicator--linked" data-state="linked" role="status" aria-label="${esc(linkedLabel)}">
      <span class="garmin-indicator__dot" aria-hidden="true"></span>
      <span class="garmin-indicator__label">${esc(linkedLabel)}</span>
    </div>`;
  }
  if (recording && recording.attachmentKind === 'standalone' && providerId) {
    const meta = myMeta;
    if (meta?.state === 'ignored') {
      return `<section class="garmin-context garmin-context--waiting" data-state="ignored" aria-label="Ignored Garmin recording">
        <div class="garmin-context__copy"><span class="garmin-context__kicker">Garmin recording</span><strong>Ignored for automatic matching</strong><p>This standalone activity is kept in History. Restore it to include it in future automatic matching.</p></div>
        <div class="garmin-context__actions"><button type="button" class="cs-secondary" data-action="garmin-review-restore" data-activity-id="${esc(providerId)}">Restore</button></div>
      </section>`;
    }
    const suggestion = garminMatchSuggestionForRecording(state, recording);
    const canSuggest = suggestion?.match && suggestion.decision !== 'separate';
    if (meta?.state === 'unlinked' || canSuggest) {
      const targetLabel = canSuggest
        ? candidateLabel({ candidateActivityId: suggestion.match.activityId, candidateWeekKey: suggestion.match.weekKey, candidateDay: suggestion.match.day, candidateKind: suggestion.match.kind })
        : '';
      const evidence = canSuggest ? (suggestion.match.reasonLabels || suggestion.match.reasons || []).slice(0, 3).join(' · ') : '';
      return `<section class="garmin-context garmin-context--review" data-state="relink" aria-label="Garmin recording match">
        <div class="garmin-context__copy">
          <span class="garmin-context__kicker">${meta?.state === 'unlinked' ? 'Previously unlinked Garmin recording' : 'Garmin recording · suggested match'}</span>
          <strong>${canSuggest ? esc(targetLabel) : 'Standalone Garmin activity'}</strong>
          <p>${canSuggest ? `${esc(evidence || 'Matched by session evidence')}. Relinking moves this recording into that OpenHybrid workout without duplicating history.` : 'This recording is a separate activity. It will remain its own History entry unless it matches a logged OpenHybrid workout.'}</p>
        </div>
        ${canSuggest ? `<div class="garmin-context__actions"><button type="button" class="cs-secondary" data-action="garmin-relink-recording" data-activity-id="${esc(providerId)}">${meta?.state === 'unlinked' ? 'Relink Garmin recording' : 'Match to workout'}</button></div>` : ''}
      </section>`;
    }
  }
  if (!recording) {
    const pending = Array.isArray(state.garmin.pendingRecordings)
      ? state.garmin.pendingRecordings.some((entry) => entry && entry.weekKey === String(activity.week) && entry.day === activity.day)
      : false;
    if (pending) {
      return `<div class="garmin-context garmin-context--waiting" data-state="waiting" role="status" aria-label="Waiting for Garmin recording">
        <span class="garmin-context__kicker">Garmin recording</span><strong>Waiting for Garmin</strong>
        <p>This workout is saved. The Garmin recording will link automatically when it arrives — no manual import needed.</p>
      </div>`;
    }
  }
  return '';
}

function detailActionButtons(recording) {
  const attached = !!recording && recording.attachmentKind !== 'standalone';
  const source = `data-activity-id="${esc(_selected.id)}" data-week="${esc(_selected.week)}" data-day="${esc(_selected.day)}"`;
  const canEdit = _selected.kind === 'run' || _selected.kind === 'strength' || !recording;
  return [
    _selected.kind === 'strength'
      ? `<button type="button" data-action="copy-past-workout" ${source}>Repeat</button>`
      : '',
    '<button type="button" data-action="rename-activity">Rename</button>',
    '<button type="button" data-action="share-activity">Share</button>',
    canEdit ? `<button type="button" data-action="edit-activity">Edit ${_selected.kind === 'run' ? 'run' : 'workout'}</button>` : '',
    attached ? '<button type="button" data-action="detach-recording">Detach sensor</button>' : '',
  ].filter(Boolean).join('');
}

function actionMenuHTML(recording) {
  const attached = !!recording && recording.attachmentKind !== 'standalone';
  const source = `data-activity-id="${esc(_selected.id)}" data-week="${esc(_selected.week)}" data-day="${esc(_selected.day)}"`;
  if (_selected?.manualId) {
    return `<div class="activity-action-menu" id="activityActionMenu" hidden>
      <button type="button" data-action="rename-activity" ${source}>Rename activity</button>
      <button type="button" data-action="edit-activity" ${source}>Edit activity</button>
      <button type="button" data-action="delete-activity" class="activity-action-delete">${deleteActivityButtonLabel(_selected)}</button>
    </div>`;
  }
  if (recording) {
    const canEdit = _selected.kind === 'run' || _selected.kind === 'strength';
    const items = [];
    if (_selected.kind === 'strength') items.push(`<button type="button" data-action="copy-past-workout" ${source}>Repeat workout</button>`);
    items.push(`<button type="button" data-action="rename-activity" ${source}>Rename workout</button>`);
    if (canEdit) items.push(`<button type="button" data-action="edit-activity" ${source}>Edit ${_selected.kind === 'run' ? 'run' : 'workout'}</button>`);
    items.push('<button type="button" data-action="edit-recording-details">Edit RPE, notes &amp; focus</button>');
    items.push('<button type="button" data-action="change-activity-type">Change activity type</button>');
    if (_selected.kind === 'strength') items.push(`<button type="button" data-action="save-as-routine" ${source}>Save as routine</button>`);
    if (attached && recording.provider?.provider === 'garmin') items.push('<button type="button" data-action="unlink-garmin-recording">Unlink Garmin recording</button>');
    if (attached) items.push('<button type="button" data-action="detach-recording">Detach sensor recording</button>');
    items.push(`<button type="button" data-action="delete-activity" class="activity-action-delete">${deleteActivityButtonLabel(_selected)}</button>`);
    return `<div class="activity-action-menu" id="activityActionMenu" hidden>${items.join('')}</div>`;
  }
  return `<div class="activity-action-menu" id="activityActionMenu" hidden>
      <button data-action="rename-activity" ${source}>Rename workout</button>
      ${_selected.kind === 'strength' ? `<button data-action="save-as-routine" ${source}>Save as routine</button>` : ''}
      <button data-action="delete-activity" class="activity-action-delete">${deleteActivityButtonLabel(_selected)}</button>
    </div>`;
}

function recordingDetailShellHTML(state, recording, detail) {
  const model = detail?.model || null;
  const loading = !detail || detail.status === 'loading';
  const body = loading
    ? '<div class="actd-loading" role="status">Loading activity data…</div>'
    : model
      ? renderActivityDetailHTML(model, { chartField: _detailChartField })
      : '';
  const dateText = _selected.dateLabel || dateHeading(_selected.localDate);
  const startClock = model?.startClock || '';
  const typeLabel = model?.typeLabel || _selected.activityTypeLabel || activityTypeLabel(_selected.activityType || 'other');
  const typeIcon = model?.typeIcon || _selected.iconName || 'activity';
  const deviceText = model?.deviceLabel || recording.device?.model || recording.device?.productName || recordingOriginText(recording);
  const metaParts = [];
  if (dateText) metaParts.push(`<span class="actd-meta-date">${esc(startClock ? `${dateText} · ${startClock}` : dateText)}</span>`);
  const subtypeLabel = model?.activitySubtypeLabel || '';
  metaParts.push(`<span class="actd-meta-type">${icon(typeIcon, { size: 13 })}${esc(typeLabel)}${subtypeLabel ? ` · ${esc(subtypeLabel)}` : ''}</span>`);
  if (deviceText) metaParts.push(`<span class="actd-meta-device">${esc(deviceText)}</span>`);
  return `<div class="activity-detail-shell actd-shell">
      <header class="actd-head">
        <div class="actd-head-top">
          <h2 class="recap-title actd-title">${esc(_selected.title)}</h2>
          <div class="actd-head-actions" role="group" aria-label="Activity actions">
            <button type="button" class="actd-head-share" data-action="share-activity">Share</button>
            <div class="actd-head-menu">
              <button type="button" class="activity-menu-btn actd-head-more" data-action="toggle-activity-menu" aria-label="More activity actions" aria-expanded="false">•••</button>
              ${actionMenuHTML(recording)}
            </div>
          </div>
        </div>
        <p class="actd-meta">${metaParts.join('')}</p>
      </header>
      ${garminContextHTML(state, _selected, recording)}
      ${body}
    </div>`;
}

function paintRecordingDetail(state, recording) {
  const content = document.getElementById('activitiesContent');
  if (!content || !_selected) return;
  destroyRouteMaps();
  const key = `${_selected.id}:${recording.id}`;
  if (!_selectedDetail || _selectedDetail.key !== key) {
    const detail = { key, recordingId: recording.id, status: 'loading', stream: null, model: null };
    _selectedDetail = detail;
    const token = ++_detailToken;
    content.innerHTML = recordingDetailShellHTML(state, recording, detail);
    const finish = (stream) => {
      if (token !== _detailToken || _selectedDetail !== detail) return;
      const current = _getState?.();
      const selected = _selected;
      if (!current || !selected) return;
      const currentRecording = getRecording(current, recording.id) || recording;
      detail.stream = stream || null;
      detail.status = stream ? 'ready' : 'missing';
      detail.model = buildActivityDetailModel(current, selected, currentRecording, detail.stream);
      if (_selectedDetail === detail && isActivitiesOpen() && selected.id === _selected?.id) {
        paintRecordingDetail(current, currentRecording);
      }
    };
    getActivityStream(recording.id).then((stream) => finish(stream)).catch(() => finish(null));
    return;
  }
  content.innerHTML = recordingDetailShellHTML(state, recording, _selectedDetail);
  if (_selectedDetail.status !== 'loading' && _selectedDetail.model) {
    initInteractiveCharts(content);
    mountRouteMaps(content, {
      getState: _getState,
      saveState: _saveState,
      model: _selectedDetail.model.routeMap,
      rerender: () => {
        const current = _getState?.();
        const cached = _selectedDetail;
        const selected = _selected;
        if (!current || !cached || !cached.stream || !selected) { _selectedDetail = null; paintDetail(); return; }
        const latestRecording = resolveSelectedRecording(current, selected);
        if (!latestRecording) { _selectedDetail = null; paintDetail(); return; }
        // Preferences changed on the current detail: rebuild the model from the
        // already-loaded local stream instead of refetching it.
        const model = buildActivityDetailModel(current, selected, latestRecording, cached.stream);
        _selectedDetail = { key: cached.key, recordingId: latestRecording.id, status: 'ready', stream: cached.stream, model };
        paintRecordingDetail(current, latestRecording);
      },
    });
  }
}

function paintDetail() {
  closeActivityMenu();
  document.getElementById('activitiesScreen')?.setAttribute('data-view', 'detail');
  const state = _getState?.();
  const content = document.getElementById('activitiesContent');
  const title = document.getElementById('activitiesTitle');
  const back = document.getElementById('activitiesBack');
  const actions = document.getElementById('activitiesHeaderActions');
  if (!state || !_selected || !content) return;
  renderHistoryMaster(state);
  // The sticky bar names the destination; the session title is the first thing
  // in the content, so a long imported name cannot grow the bar over the screen.
  if (title) title.textContent = 'History';
  if (back) {
    back.textContent = '‹';
    back.style.display = '';
    back.removeAttribute('aria-hidden');
    back.removeAttribute('tabindex');
    back.setAttribute('aria-label', `Back to ${navigationOrigin('history') || 'History'}`);
  }
  const recording = resolveSelectedRecording(state, _selected);
  // Recording detail keeps the sticky destination bar compact and places
  // Share + overflow in the content header beside the workout title.
  if (actions) {
    actions.innerHTML = recording ? '' : `<button class="activity-menu-btn" data-action="toggle-activity-menu" aria-label="Activity actions" aria-expanded="false">•••</button>`;
  }
  if (recording) {
    paintRecordingDetail(state, recording);
    return;
  }
  _selectedDetail = null;
  _detailToken += 1;

  if (_selected.manualId) {
    if (actions) actions.innerHTML = `<button class="activity-menu-btn" data-action="toggle-activity-menu" aria-label="Activity actions" aria-expanded="false">•••</button>`;
    const manualState = state;
    const model = renderManualActivityDetailHTML(manualState, _selected, plannedActivityLinks(manualState)[_selected.plannedRef] || null);
    content.innerHTML = `
      ${actionMenuHTML(null)}
      <div class="activity-detail-shell actd-shell manual-activity-shell">
        <header class="actd-head">
          <div class="actd-head-top">
            <h2 class="recap-title actd-title">${esc(_selected.title)}</h2>
            <div class="actd-head-actions"><span class="actd-provenance-chip">${esc(_selected.provenance || 'Manually logged')}</span></div>
          </div>
          <p class="actd-meta"><span class="actd-meta-date">${esc(_selected.dateLabel)}</span><span class="actd-meta-type">${esc(_selected.activityTypeLabel || 'Activity')}</span></p>
        </header>
        ${model}
      </div>`;
    return;
  }

  const recap = buildSessionRecap(
    state, _selected.week, _selected.day,
    _selected.kind === 'run' ? _selected.sessionId : null,
    _selected.kind,
  );
  // Quiet, one-tap actions sit under the date. Repeat used to be a filled
  // full-width button ABOVE the date; Share/Edit lived only behind •••, which
  // now keeps Save as routine and Delete.
  const source = `data-activity-id="${esc(_selected.id)}" data-week="${esc(_selected.week)}" data-day="${esc(_selected.day)}"`;
  const detailActions = detailActionButtons(null);
  content.innerHTML = `
    ${actionMenuHTML(null)}
    <div class="activity-detail-shell">${garminContextHTML(state, _selected, null)}${renderSessionRecapHTML(recap, [], state.thresholdPaceSeconds || null, _detailTab, {
      share: false,
      title: _selected.title,
      provenance: _selected.provenance || '',
      subtitle: _selected.kind === 'strength' ? _selected.subtitle : '',
      actions: detailActions,
      mapCollapsed: true,
    })}</div>`;
  content.querySelectorAll('[data-recap-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      _detailTab = button.getAttribute('data-recap-tab') || 'summary';
      paintDetail();
    });
  });
  if (_detailTab === 'summary' && recap.run?.distKm > 0 && (recap.run.splits?.length || recap.run.gpsQuality)) {
    renderRunMap(_selected.week, _selected.day, recap.run.distKm, {
      containerId: 'recapMapContainer',
      splits: recap.run.splits,
      thresholdSec: state.thresholdPaceSeconds,
      activationId: state.weeks?.[_selected.week]?.activationId || state.activeActivationId,
      sessionId: _selected.sessionId,
      state,
    });
  }
}

export function renderActivities() {
  if (_selected) paintDetail(); else renderList();
}

// The bar itself is owned by ./ui/undo-bar.js — Activities and the workout
// cockpit share one DOM element, so they must share one pending-change owner or
// they race for the same timer and strand each other's finalize().
//
// Each caller owns its own post-undo messaging and re-render. The shared handler
// cannot: a discarded workout restored from the cockpit must not announce
// "Activity restored" or try to repaint the Activities list.
function showUndo(label, undoFn, finalizeFn) {
  showUndoBar(`${label} deleted`, async () => {
    await Promise.resolve(undoFn());
    renderList();
    if (isActivitiesOpen()) focusHistoryBack();
    document.dispatchEvent(new CustomEvent('session:deleted', { detail: { restored: true } }));
    showToast('Activity restored');
  }, finalizeFn);
}

async function deleteSelectedActivity() {
  const state = _getState?.();
  const activity = _selected;
  const week = activity && state?.weeks?.[activity.week];
  if (!state || !activity) return;
  if (activity.manualId) {
    closeActivityMenu();
    const confirmed = await confirmModal({
      title: `Delete “${activity.title}”?`,
      message: 'Only this manual activity will be removed from History, load and plan adherence. Other training stays.',
      confirmLabel: 'Delete activity', danger: true,
    });
    if (!confirmed) return;
    const snapshot = deleteManualActivity(state, activity.manualId);
    if (!snapshot) { showToast('Activity could not be found', true); return; }
    const saved = await Promise.resolve(_saveState?.(true));
    if (saved === false) { restoreManualActivity(state, snapshot); return; }
    showUndo(activity.title, async () => {
      restoreManualActivity(state, snapshot);
      await Promise.resolve(_saveState?.(true));
      if (isActivitiesOpen()) { renderList(); document.dispatchEvent(new Event('app:storage-loaded')); }
    }, () => {});
    _selected = null;
    _selectedDetail = null;
    _detailToken += 1;
    renderList();
    if (isActivitiesOpen()) focusHistoryBack();
    document.dispatchEvent(new Event('app:storage-loaded'));
    return;
  }
  if (!week) return;
  const recording = resolveSelectedRecording(state, activity);
  const standalone = !!(recording && recording.attachmentKind === 'standalone' && week.recordingId === recording.id);
  const label = activity.kind === 'run' || activity.kind === 'activity' ? activity.title : 'Strength workout';
  if (standalone) {
    const confirmed = await confirmModal({
      title: `Delete “${activity.title}”?`,
      message: `Only this activity will be removed, including its local sensor stream and recorded sets. Other activities from ${activity.dateLabel} will stay.`,
      confirmLabel: 'Delete activity',
      danger: true,
    });
    closeActivityMenu();
    if (!confirmed) return;
    markRecordingsDirty();
    markArchivedWeekDirty(activity.week);
    const removed = deleteStandaloneRecordingActivity(state, activity.week, activity.day, activity.id);
    if (!removed.ok) { showToast('Activity could not be found', true); return; }
    const saved = await Promise.resolve(_saveState?.(true));
    if (saved === false) return;
    showUndo(activity.title, async () => {
      restoreStandaloneRecordingActivity(state, removed.snapshot);
      await Promise.resolve(_saveState?.(true));
    }, () => deleteActivityStream(removed.recordingId));
    _selected = null;
    _selectedDetail = null;
    _detailToken += 1;
    renderList();
    if (isActivitiesOpen()) focusHistoryBack();
    document.dispatchEvent(new CustomEvent('session:deleted', { detail: {
      week: activity.week, day: activity.day, sessionId: activity.sessionId, kind: activity.kind,
    } }));
    return;
  }
  const confirmed = await confirmModal({
    title: `Delete this ${activity.kind === 'run' ? activity.title.toLowerCase() : 'workout'}?`,
    message: activity.kind === 'run'
      ? `Only this ${activity.title.toLowerCase()} will be removed. Other runs and strength work from ${activity.dateLabel} will stay.`
      : `Only this workout will be removed. Runs and body-weight data from ${activity.dateLabel} will stay.`,
    confirmLabel: `Delete ${activity.kind === 'run' ? activity.title.toLowerCase() : 'workout'}`,
    danger: true,
  });
  closeActivityMenu();
  if (!confirmed) return;

  const activationId = week.activationId || state.activeActivationId;
  const attached = recording && recording.attachmentKind !== 'standalone' ? recording : null;
  const attachedSnapshot = attached ? JSON.parse(JSON.stringify(attached)) : null;
  const attachedTitleKey = attached ? activity.id : null;
  const attachedTitleEntry = attached && state.activityTitles?.[attachedTitleKey] ? JSON.parse(JSON.stringify(state.activityTitles[attachedTitleKey])) : null;
  const attachedWeekLink = !!(attached && week.attachedRecordingId === attached.id);
  const removeAttached = () => {
    if (!attached) return;
    markRecordingsDirty();
    markArchivedWeekDirty(activity.week);
    if (week.attachedRecordingId === attached.id) delete week.attachedRecordingId;
    delete state.activityRecordings[attached.id];
  };
  const restoreAttached = () => {
    if (!attachedSnapshot) return;
    markRecordingsDirty();
    markArchivedWeekDirty(activity.week);
    state.activityRecordings[attachedSnapshot.id] = JSON.parse(JSON.stringify(attachedSnapshot));
    if (attachedWeekLink) week.attachedRecordingId = attachedSnapshot.id;
    if (attachedTitleKey && attachedTitleEntry) state.activityTitles[attachedTitleKey] = JSON.parse(JSON.stringify(attachedTitleEntry));
  };

  if (activity.kind === 'run') {
    const snapshot = deleteRunActivity(week, activity.day, activity.sessionId);
    if (!snapshot) { showToast('Run could not be found', true); return; }
    markArchivedWeekDirty(activity.week);
    removeAttached();
    const saved = await Promise.resolve(_saveState?.(true));
    if (saved === false) return;
    showUndo(label, async () => {
      markArchivedWeekDirty(activity.week);
      restoreRunActivity(week, activity.day, snapshot);
      restoreAttached();
      await Promise.resolve(_saveState?.(true));
      // The route is intentionally retained during the Undo window.
    }, () => {
      deleteMapFromDB(activity.week, activity.day, {
        activationId, sessionId: activity.sessionId,
      });
      if (attached) void deleteActivityStream(attached.id);
    });
  } else {
    const snapshot = deleteStrengthActivity(week, activity.day, replacementPrescription(state, activity.week, activity.day));
    if (!snapshot) { showToast('Workout could not be found', true); return; }
    markArchivedWeekDirty(activity.week);
    removeAttached();
    const saved = await Promise.resolve(_saveState?.(true));
    if (saved === false) return;
    showUndo(label, async () => {
      markArchivedWeekDirty(activity.week);
      restoreStrengthActivity(week, activity.day, snapshot);
      restoreAttached();
      await Promise.resolve(_saveState?.(true));
    }, () => { if (attached) void deleteActivityStream(attached.id); });
  }

  _selected = null;
  _selectedDetail = null;
  _detailToken += 1;
  renderList();
  if (isActivitiesOpen()) focusHistoryBack();
  document.dispatchEvent(new CustomEvent('session:deleted', { detail: {
    week: activity.week, day: activity.day, sessionId: activity.sessionId, kind: activity.kind,
  } }));
}

async function detachSelectedRecording() {
  const state = _getState?.();
  const activity = _selected;
  if (!state || !activity) return;
  const recording = resolveSelectedRecording(state, activity);
  if (!recording || recording.attachmentKind === 'standalone') return;
  const confirmed = await confirmModal({
    title: 'Detach sensor recording?',
    message: 'The FIT sensor stream and recorded data will be removed from this workout. Your logged sets, notes and dates stay as they are.',
    confirmLabel: 'Detach recording',
    danger: true,
  });
  closeActivityMenu();
  if (!confirmed) return;
  const result = detachRecording(state, recording.id);
  if (!result.ok) { showToast('Recording could not be detached', true); return; }
  const saved = await Promise.resolve(_saveState?.(true));
  if (saved === false) return;
  try { await deleteActivityStream(recording.id); } catch (_) { /* stream cleanup best-effort after state link removed */ }
  _selectedDetail = null;
  _detailToken += 1;
  document.dispatchEvent(new Event('app:storage-loaded'));
  const updated = findUniqueActivity(activityRows(), activity.id, activity);
  if (updated) _selected = updated;
  if (isActivitiesOpen()) paintDetail();
  showToast('Sensor recording detached. Workout kept.');
}

function refreshActiveWorkoutTitleDom(state, weekKey, day, fallbackTitle) {
  const resolved = dayCustomActivityTitle(state, weekKey, day) || fallbackTitle;
  for (const id of ['cockpitWorkoutTitle', 'cockpitActiveTitle', 'workoutSettingsActivityTitle', 'summaryWorkoutName']) {
    const node = document.getElementById(id);
    if (!node) continue;
    node.textContent = resolved;
    if (id === 'cockpitActiveTitle') node.setAttribute('title', resolved);
  }
  return resolved;
}

async function renameActivityRow(row) {
  if (!row) return;
  const state = _getState?.();
  if (!state) return;
  const result = await openActivityRenameModal({
    title: 'Rename workout',
    value: row.customTitle || row.title,
    originalTitle: row.baseTitle,
    message: 'Only this activity uses this name. Your program, imports and other sessions keep their own titles.',
    canReset: true,
    hasCustomTitle: !!row.customTitle,
  });
  if (!result) return;
  const renameAction = result?.action;
  if (renameAction === 'save') {
    const currentBase = String(row.baseTitle || '').trim();
    if (result.title === currentBase) resetActivityTitle(state, row.id);
    else setActivityTitle(state, row.id, result.title);
  } else if (renameAction === 'reset') {
    resetActivityTitle(state, row.id);
  } else return;
  const saved = await Promise.resolve(_saveState?.(true));
  if (saved === false) return;
  const updated = findUniqueActivity(activityRows(), row.id, row);
  if (updated) _selected = updated;
  _selectedDetail = null;
  _detailToken += 1;
  if (isActivitiesOpen()) {
    if (_selected) paintDetail(); else renderList();
  }
  document.dispatchEvent(new CustomEvent('app:activity-renamed', { detail: { activityKey: row.id } }));
  document.dispatchEvent(new Event('app:storage-loaded'));
}

async function renameActiveWorkout() {
  const state = _getState?.();
  if (!state) return;
  const weekKey = activeWorkoutWeekKey(state);
  const day = activeWorkoutDay(state, selectedDay || 'mon');
  const week = state.weeks?.[weekKey] || {};
  const oneOff = activeOneOffSession(state);
  const blueprint = oneOff ? null : getProgramById(state.activeProgramId)?.days?.[day];
  const baseTitle = (oneOff?.week?.sessionTitle) || week.sessionTitle || blueprint?.title || 'Workout';
  const customKey = activeWorkoutTitleKey(state, weekKey, day);
  const existingCustom = getCustomActivityTitle(state, customKey);
  const effectiveBase = dayCustomActivityTitle(state, weekKey, day) && !existingCustom
    ? dayCustomActivityTitle(state, weekKey, day)
    : baseTitle;
  const result = await openActivityRenameModal({
    title: 'Rename workout',
    value: existingCustom || effectiveBase,
    originalTitle: baseTitle,
    message: 'Only this workout uses this name. Your program and other sessions keep their own titles.',
    canReset: true,
    hasCustomTitle: !!existingCustom,
  });
  if (!result) return;
  const renameAction = result?.action;
  if (renameAction === 'save') {
    if (result.title === String(baseTitle || '').trim()) resetActivityTitle(state, customKey);
    else setActivityTitle(state, customKey, result.title);
  } else if (renameAction === 'reset') {
    resetActivityTitle(state, customKey);
  } else return;
  const saved = await Promise.resolve(_saveState?.(true));
  if (saved === false) return;
  const resolved = refreshActiveWorkoutTitleDom(state, weekKey, day, baseTitle);
  document.dispatchEvent(new CustomEvent('app:activity-renamed', { detail: { activityKey: customKey, title: resolved } }));
  document.dispatchEvent(new Event('app:storage-loaded'));
}

async function changeSelectedRecordingType() {
  const state = _getState?.();
  const activity = _selected;
  if (!state || !activity) return;
  const recording = resolveSelectedRecording(state, activity);
  if (!recording) return;
  const selected = await openActivityTypeModal({
    title: 'Change activity type',
    value: recording.activityType || activity.activityType || 'other',
    options: activityTypeOptions(),
    message: 'Choose what this recording was. The recorded FIT sport stays preserved separately, and your logged sets, notes and dates stay untouched.',
  });
  if (!selected) return;
  let stream = _selectedDetail?.recordingId === recording.id ? _selectedDetail.stream : null;
  if (!stream) {
    try { stream = await getActivityStream(recording.id); } catch (_) { stream = null; }
  }
  const result = setRecordingActivityType(state, recording.id, selected, { stream });
  if (!result?.ok) { showToast('The activity type could not be changed.', true); return; }
  const outcome = /** @type {any} */ (result);
  const saved = await Promise.resolve(_saveState?.(true));
  if (saved === false) return;
  const rows = activityRows();
  const next = rows.find((row) => row.id === outcome.activityId)
    || rows.find((row) => row.recordingId === recording.id)
    || findUniqueActivity(rows, outcome.activityId, activity);
  if (next) _selected = next;
  _selectedDetail = null;
  _detailToken += 1;
  document.dispatchEvent(new Event('app:storage-loaded'));
  if (isActivitiesOpen()) paintDetail();
  showToast(`Activity type changed to ${activityTypeLabel(outcome.recording?.activityType || selected)}.`);
}

async function unlinkSelectedGarminRecording() {
  const state = _getState?.();
  const activity = _selected;
  if (!state || !activity) return;
  const recording = resolveSelectedRecording(state, activity);
  if (!recording || recording.attachmentKind === 'standalone') return;
  const confirmed = await confirmModal({
    title: 'Unlink Garmin recording?',
    message: 'The Garmin sensor recording becomes its own History activity and this OpenHybrid workout keeps its logged sets unchanged. Automatic matching will not link it again unless you choose to.',
    confirmLabel: 'Unlink recording',
  });
  closeActivityMenu();
  if (!confirmed) return;
  const result = unlinkGarminWorkoutRecording(state, recording.id);
  if (!result.ok) { showToast('The Garmin recording could not be unlinked.', true); return; }
  const saved = await Promise.resolve(_saveState?.(true));
  if (saved === false) return;
  _selectedDetail = null;
  _detailToken += 1;
  const updated = findUniqueActivity(activityRows(), activity.id, activity);
  if (updated) _selected = updated;
  if (isActivitiesOpen()) paintDetail();
  try { document.dispatchEvent(new CustomEvent('app:garmin-synced', { detail: { reason: 'unlink', ok: true } })); } catch (_) { /* best effort */ }
  showToast('Garmin recording unlinked — kept as a separate activity');
}

async function relinkSelectedGarminRecording(garminActivityId) {
  const state = _getState?.();
  if (!state || !garminActivityId) return;
  const outcome = await prepareGarminRelink(state, garminActivityId, { acceptHighConfidence: true });
  if (!outcome.ok) {
    showToast(outcome.reason === 'no-candidate'
      ? 'No matching OpenHybrid workout was found for this recording.'
      : 'That Garmin recording could not be matched.', true);
    return;
  }
  const saved = await Promise.resolve(_saveState?.(true));
  if (saved === false) return;
  _selectedDetail = null;
  _detailToken += 1;
  if (outcome.state === 'synced' && outcome.recordingId) {
    const linked = activityRows().find((row) => row.recordingId === outcome.recordingId && row.id !== _selected?.id);
    if (linked) _selected = linked;
  } else if (_selected) {
    _selected = findUniqueActivity(activityRows(), _selected.id, _selected) || _selected;
  }
  if (isActivitiesOpen()) paintDetail();
  try { document.dispatchEvent(new CustomEvent('app:garmin-synced', { detail: { reason: 'relink', ok: true } })); } catch (_) { /* best effort */ }
  showToast(outcome.state === 'synced' ? 'Garmin recording linked to workout' : 'Review the suggested match');
}

export function handleActivityAction(action, element) {
  if (action === 'open-manual-activity-log') {
    const state = _getState?.();
    if (state) {
      closeActivityMenu();
      void openManualActivitySheet({
        state,
        saveState: _saveState,
        onSaved: () => {
          if (isActivitiesOpen()) renderList();
          try { document.dispatchEvent(new Event('app:storage-loaded')); } catch (_) { /* optional */ }
        },
      });
    }
    return true;
  }
  if (action === 'rename-activity') {
    if (_selected) { closeActivityMenu(); void renameActivityRow(_selected).catch(() => showToast('The workout could not be renamed.', true)); }
    return true;
  }
  if (action === 'rename-active-workout') {
    void renameActiveWorkout().catch(() => showToast('The workout could not be renamed.', true));
    return true;
  }
  if (action === 'edit-recording-details') {
    closeActivityMenu();
    const state = _getState?.();
    const activity = _selected;
    if (state && activity) {
      const recording = resolveSelectedRecording(state, activity);
      if (recording) {
        void openRecordingMetadataSheet({
          state,
          saveState: _saveState,
          recording,
          onSaved: () => {
            _selectedDetail = null;
            _detailToken += 1;
            if (isActivitiesOpen()) paintDetail();
            try { document.dispatchEvent(new Event('app:storage-loaded')); } catch (_) { /* optional */ }
            showToast('Activity details saved');
          },
        });
      }
    }
    return true;
  }
  if (action === 'change-activity-type') {
    closeActivityMenu();
    if (_selected?.manualId) {
      const state = _getState?.();
      const existing = state ? findManualActivity(state, _selected.manualId) : null;
      if (state && existing) {
        void openManualActivitySheet({
          state, saveState: _saveState, existing,
          onSaved: () => {
            if (_selected) _selected = findUniqueActivity(activityRows(), _selected.id, _selected) || _selected;
            _selectedDetail = null;
            if (isActivitiesOpen()) paintDetail();
            try { document.dispatchEvent(new Event('app:storage-loaded')); } catch (_) { /* optional */ }
          },
        });
      }
      return true;
    }
    void changeSelectedRecordingType().catch(() => showToast('The activity type could not be changed.', true));
    return true;
  }
  if (action === 'share-activity') {
    const state = _getState?.();
    const activity = _selected;
    if (state && activity) {
      const recording = resolveSelectedRecording(state, activity);
      if (recording) {
        void (async () => {
          let stream = _selectedDetail?.recordingId === recording.id ? _selectedDetail.stream : null;
          if (!stream) {
            try { stream = await getActivityStream(recording.id); } catch (_) { stream = null; }
          }
          openActivityShareSheet({
            state,
            activity,
            recording: getRecording(state, recording.id) || recording,
            stream,
            showToast,
          });
        })();
      } else {
        const recap = buildSessionRecap(
          state, _selected.week, _selected.day,
          _selected.kind === 'run' ? _selected.sessionId : null,
          _selected.kind,
        );
        shareWorkoutCard(recap, { title: _selected.title, showToast });
      }
    }
    return true;
  }
  if (action === 'unlink-garmin-recording') {
    void unlinkSelectedGarminRecording().catch(() => showToast('The Garmin recording could not be unlinked.', true));
    return true;
  }
  if (action === 'garmin-relink-recording') {
    void relinkSelectedGarminRecording(element.getAttribute('data-activity-id') || '')
      .catch(() => showToast('The Garmin recording could not be relinked.', true));
    return true;
  }
  if (action === 'set-activity-chart') {
    const field = element.getAttribute('data-chart-field') || '';
    if (_selected && _selectedDetail?.model) {
      _detailChartField = field;
      paintDetail();
    }
    return true;
  }
  if (action === 'detach-recording') {
    void detachSelectedRecording().catch(() => showToast('The recording could not be detached.', true));
    return true;
  }
  if (action === 'open-activities') { openActivities({}, element); return true; }
  // G3: a past strength session. The date prompt and the day-collision choice
  // happen here; app.js owns creating the one-off session and opening the
  // cockpit, so the plan and the active week are never touched.
  if (action === 'log-past-session') { void promptPastSession(); return true; }
  // G4: any dated cell (the year heatmap) opens History filtered to that day.
  if (action === 'open-activities-day') {
    const date = element.getAttribute('data-date');
    openActivities({ date: date || null }, element);
    return true;
  }
  if (action === 'close-activities') { closeActivities(); return true; }
  if (action === 'filter-activities') {
    _filter = element.getAttribute('data-filter') || 'all';
    _listLimit = HISTORY_PAGE_SIZE;
    renderList(); return true;
  }
  if (action === 'set-history-view') {
    _view = element.getAttribute('data-view') === 'calendar' ? 'calendar' : 'list';
    if (_view === 'calendar') {
      _search = '';
      _calendar = _calendar || latestActivityMonth(activityRows());
    }
    _listLimit = HISTORY_PAGE_SIZE;
    renderList(); return true;
  }
  if (action === 'history-show-more') {
    const screen = document.getElementById('activitiesScreen');
    const scrollTop = screen?.scrollTop || 0;
    const previousLimit = _listLimit;
    _listLimit += HISTORY_PAGE_SIZE;
    renderList();
    if (screen) screen.scrollTop = scrollTop;
    const more = document.querySelector('[data-action="history-show-more"]');
    if (more instanceof HTMLElement) {
      more.focus({ preventScroll: true });
    } else {
      const nextRow = document.querySelectorAll('#activitiesContent .activity-history-row')[previousLimit];
      if (nextRow instanceof HTMLElement) nextRow.focus({ preventScroll: true });
    }
    return true;
  }
  if (action === 'history-calendar-prev' || action === 'history-calendar-next') {
    if (!_calendar) _calendar = latestActivityMonth(activityRows());
    _calendar = shiftCalendarMonth(_calendar.year, _calendar.month, action === 'history-calendar-next' ? 1 : -1);
    renderList(); return true;
  }
  if (action === 'history-calendar-day') {
    const date = element.getAttribute('data-date');
    if (date) openHistoryDaySheet(date);
    return true;
  }
  if (action === 'close-history-day') { closeHistoryDaySheet(); return true; }
  if (action === 'history-day-full') {
    const date = _dayDate;
    closeHistoryDaySheet();
    if (date) {
      _dateFilter = date;
      _search = '';
      _view = 'list';
      _listLimit = HISTORY_PAGE_SIZE;
      renderList();
    }
    return true;
  }
  if (action === 'clear-activity-date') {
    _dateFilter = null; _activationFilter = null; _activationLabel = null; _typeFilter = 'all';
    _listLimit = HISTORY_PAGE_SIZE;
    renderList(); return true;
  }
  if (action === 'open-activity-detail') {
    const slot = { week: element.getAttribute('data-week'), day: element.getAttribute('data-day') };
    const fromHistory = element.classList.contains('activity-history-row');
    const found = findUniqueActivity(activityRows(), element.getAttribute('data-activity-id'), fromHistory ? slot : undefined);
    const matchesSlot = found && (slot.week == null || found.week === slot.week)
      && (slot.day == null || found.day === slot.day);
    openActivityDetail(matchesSlot ? found : null, element, { returnToOrigin: !!element.closest('[data-coaching-return]') });
    return true;
  }
  if (action === 'open-session-detail') {
    const week = element.getAttribute('data-week');
    const day = element.getAttribute('data-day');
    const found = activityRows().find((row) =>
      row.kind === 'strength' && String(row.week) === String(week) && row.day === day
    );
    openActivityDetail(found, element, { returnToOrigin: true });
    return true;
  }
  if (action === 'toggle-activity-menu') {
    const menu = document.getElementById('activityActionMenu');
    if (menu && !closeActivityMenu()) {
      menu.hidden = false;
      _menuNavigation = pushNavigation({ back: () => { closeActivityMenu(); } });
      element.setAttribute('aria-expanded', 'true');
    }
    return true;
  }
  if (action === 'edit-activity') {
    const activity = _selected;
    const state = _getState?.();
    if (activity?.manualId && state) {
      closeActivityMenu();
      const existing = findManualActivity(state, activity.manualId);
      void openManualActivitySheet({
        state, saveState: _saveState, existing,
        onSaved: () => {
          _selected = findUniqueActivity(activityRows(), activity.id, activity) || activity;
          _selectedDetail = null;
          _detailToken += 1;
          if (isActivitiesOpen()) paintDetail();
          try { document.dispatchEvent(new Event('app:storage-loaded')); } catch (_) { /* optional */ }
        },
      });
      return true;
    }
    if (activity && state) {
      closeActivityMenu();
      openSavedWorkoutEditor({
        state,
        weekKey: activity.week,
        day: activity.day,
        kind: activity.kind === 'run' ? 'run' : 'strength',
        sessionId: activity.sessionId,
        save: async (suppress) => {
          markArchivedWeekDirty(activity.week);
          return _saveState?.(suppress);
        },
        onSaved: () => {
          _selected = activity;
          _selectedDetail = null;
          _detailToken += 1;
          paintDetail();
          document.dispatchEvent(new Event('app:storage-loaded'));
        },
      });
    }
    return true;
  }
  if (action === 'close-edit-saved') {
    closeSavedWorkoutEditor();
    return true;
  }
  if (action === 'save-edit-saved') {
    saveSavedWorkoutEditor().catch((error) => {
      console.warn('Saved activity edit failed:', error);
      showToast('Changes could not be saved', true);
    });
    return true;
  }
  if (action === 'delete-activity') {
    deleteSelectedActivity().catch((error) => {
      console.warn('Activity deletion failed:', error);
      showToast('Activity could not be deleted', true);
    });
    return true;
  }
  // Generic: the bar is shared with the workout cockpit's discard, so this only
  // runs whatever change is pending — the caller that opened it owns the
  // messaging.
  if (action === 'undo-activity-delete') { runUndo().catch(() => showToast('That could not be restored', true)); return true; }
  return false;
}
