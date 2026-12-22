// @ts-check
// =============================================================================
// PLANS TRAINING CALENDAR (js/programs/calendar.js)
//
// Mobile-first week surface over the pure plan-calendar model. Day-by-day
// scheduling across program weeks with accessible buttons (no drag required):
// move/reschedule, skip, postpone, copy to another date, restore skipped/copied
// entries and open today's startable session. All mutations go through
// schedule/week.js, state.js persistence and the shared Undo bar.
// =============================================================================
import { escapeHtml } from '../util.js';
import { appState, getProgramById, saveStateToLocalStorage, setActiveProgramStartDate } from '../state.js';
import { getCatalogEntry } from './catalog.js';
import { buildPlanCalendarWeek, defaultCalendarWeek } from './plan-calendar.js';
import { buildPlanAnalytics } from './plan-analytics.js';
import { localDayKey } from '../dates.js';
import {
  skipDay, clearSkip, postponeDay, copyDayToDate, removeExtraSession, restoreScheduleEntry,
  undoMove, movableDay,
} from '../schedule/week.js';
import { openMoveDaySheet } from '../home/move-day-sheet.js';
import { openActionMenu } from '../ui/action-menu.js';
import { openCopySessionSheet } from './copy-session-sheet.js';
import { openManualActivitySheet } from '../activities/manual-activity-sheet.js';
import { buildActivityHistory } from '../activities/model.js';
import { manualActivities, plannedActivityLinks, plannedSessionKey, setPlannedActivityLink } from '../activities/manual-activities.js';
import { confirmModal } from '../ui/confirm-modal.js';
import { showUndo } from '../ui/undo-bar.js';
import { showToast } from '../toast.js';
import { formatPlanDate } from './overview.js';

let _calendarWeek = null;
let _calendarOpen = false;

const DAY_STATUS_LABEL = {
  completed: 'Completed', missed: 'Missed', skipped: 'Skipped', in_progress: 'In progress',
  today: 'Planned today', planned: 'Planned', moved: 'Moved', postponed: 'Postponed', rest: 'Rest',
};

function activeProgram() {
  const id = appState?.activeProgramId;
  return id ? getProgramById(id) : null;
}

function isDateLogged(date) {
  if (!date) return false;
  for (const week of Object.values(appState?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    for (const value of Object.values(week.dates || {})) {
      if (localDayKey(value) === date) return true;
    }
    for (const list of Object.values(week.runSessions || {})) {
      if (!Array.isArray(list)) continue;
      for (const run of list) {
        if (localDayKey(run?.localDate) === date) return true;
      }
    }
  }
  return false;
}

function shortDate(dateISO) {
  const key = localDayKey(dateISO);
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-AU', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  }).replace(',', '');
}

function fullDate(dateISO) {
  const key = localDayKey(dateISO);
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-AU', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  }).replace(',', '');
}

export function openPlansCalendar({ week = null } = {}) {
  const program = activeProgram();
  const targetWeek = Number.isInteger(Number(week)) && Number(week) >= 1
    ? Number(week)
    : defaultCalendarWeek(appState, program);
  _calendarWeek = targetWeek;
  _calendarOpen = true;
  const library = document.getElementById('programLibraryScreen');
  const detail = document.getElementById('programDetailScreen');
  const builder = document.getElementById('builderViewContainer');
  const calendar = document.getElementById('plansCalendarScreen');
  if (library) library.style.display = 'none';
  if (detail) detail.style.display = 'none';
  if (builder) builder.style.display = 'none';
  if (calendar) calendar.style.display = 'block';
  renderPlansCalendar();
  try { window.scrollTo(0, 0); } catch (_) { /* best effort */ }
}

export function closePlansCalendar() {
  _calendarOpen = false;
  const calendar = document.getElementById('plansCalendarScreen');
  if (calendar) calendar.style.display = 'none';
  const library = document.getElementById('programLibraryScreen');
  if (library) library.style.display = 'block';
  try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
  try { document.dispatchEvent(new CustomEvent('app:library-updated')); } catch (_) { /* no DOM */ }
}

export function isPlansCalendarOpen() {
  return _calendarOpen && document.getElementById('plansCalendarScreen')?.style.display !== 'none';
}

/** Restore the calendar week when returning to the Plans tab. */
export function capturePlansCalendar() {
  const screen = document.getElementById('plansCalendarScreen');
  if (!screen || screen.style.display === 'none') return null;
  const week = _calendarWeek;
  return () => {
    openPlansCalendar({ week });
  };
}

function sessionStatusBadge(session) {
  const badges = [];
  const label = DAY_STATUS_LABEL[session.status] || 'Planned';
  badges.push(`<span class="plans-cal__badge plans-cal__badge--${escapeHtml(session.status)}">${escapeHtml(label)}</span>`);
  if (session.postponed) badges.push('<span class="plans-cal__badge plans-cal__badge--moved">Postponed</span>');
  else if (session.moved && session.status !== 'missed') badges.push('<span class="plans-cal__badge plans-cal__badge--moved">Moved</span>');
  if (session.copied) badges.push('<span class="plans-cal__badge plans-cal__badge--copied">Copied session</span>');
  return badges.join('');
}

function sessionActionsHTML(session, weekStart, weekNumber) {
  const attrs = `data-day="${escapeHtml(session.day)}" data-date="${escapeHtml(session.date)}" data-week-start="${escapeHtml(session.sourceWeekStart || weekStart)}" data-week="${session.weekNumber || weekNumber}" data-planned-key="${escapeHtml(session.plannedKey || '')}"`;
  const buttons = [];
  if (session.copied) {
    const base = `data-week-start="${escapeHtml(session.sourceWeekStart || weekStart)}" data-extra-id="${escapeHtml(session.extraId || '')}" data-date="${escapeHtml(session.date)}" data-week="${session.weekNumber || weekNumber}" data-planned-key="${escapeHtml(session.plannedKey || '')}"`;
    if (session.canStart && session.copyHasStrength) {
      buttons.push(`<button type="button" class="plans-cal__action plans-cal__action--primary" data-action="plans-calendar-start-copy" ${base} data-day="${escapeHtml(session.day)}">Start copied workout</button>`);
    }
    if (session.canResumeCopy && session.copyHasStrength) {
      buttons.push(`<button type="button" class="plans-cal__action plans-cal__action--primary" data-action="plans-calendar-start-copy" ${base} data-day="${escapeHtml(session.day)}">Resume copied workout</button>`);
    }
    if (session.canLogActivity) {
      buttons.push(`<button type="button" class="plans-cal__action${session.copyHasStrength ? '' : ' plans-cal__action--primary'}" data-action="plans-calendar-log-activity" ${base} data-activity-modality="${escapeHtml(session.activity?.modality || '')}" data-activity-title="${escapeHtml(session.title.replace(/^Copy · /, ''))}" data-activity-min="${escapeHtml(String(session.activity?.durationMin || ''))}" data-activity-km="${escapeHtml(String(session.activity?.distanceKm || ''))}">Log activity</button>`);
    }
    if (session.canMatchActivity) {
      buttons.push(`<button type="button" class="plans-cal__action" data-action="plans-calendar-match-activity" ${base}>Match activity…</button>`);
    }
    if (session.canEditCopy) {
      buttons.push(`<button type="button" class="plans-cal__action" data-action="plans-calendar-edit-copy" ${base}>Edit copy…</button>`);
    }
    buttons.push(`<button type="button" class="plans-cal__action plans-cal__action--danger" data-action="plans-calendar-remove-copy" ${base}>Remove copy</button>`);
    return `<div class="plans-cal__actions">${buttons.join('')}</div>`;
  }
  if (session.canStart && session.weekNumber === weekNumber && session.hasStrength) {
    buttons.push(`<button type="button" class="plans-cal__action plans-cal__action--primary" data-action="select-program-workout" data-day="${escapeHtml(session.day)}">Start today</button>`);
  }
  if (session.canLogActivity) {
    buttons.push(`<button type="button" class="plans-cal__action${session.canStart && session.hasStrength ? '' : ' plans-cal__action--primary'}" data-action="plans-calendar-log-activity" ${attrs} data-activity-modality="${escapeHtml(session.activity?.modality || '')}" data-activity-title="${escapeHtml(session.title)}" data-activity-min="${escapeHtml(String(session.activity?.durationMin || ''))}" data-activity-km="${escapeHtml(String(session.activity?.distanceKm || ''))}">${session.hasStrength ? 'Log activity' : 'Log planned activity'}</button>`);
  }
  if (session.canMatchActivity && session.hasConditioning) {
    buttons.push(`<button type="button" class="plans-cal__action" data-action="plans-calendar-match-activity" ${attrs}>Match activity…</button>`);
  }
  if (session.skipped) {
    buttons.push(`<button type="button" class="plans-cal__action" data-action="plans-calendar-unskip" ${attrs}>Restore skipped workout</button>`);
  } else {
    if (session.canMove) {
      buttons.push(`<button type="button" class="plans-cal__action" data-action="plans-calendar-move" ${attrs}>Move…</button>`);
    }
    if (session.canPostpone) {
      buttons.push(`<button type="button" class="plans-cal__action" data-action="plans-calendar-postpone" ${attrs}>Postpone</button>`);
    }
    if (session.canSkip) {
      buttons.push(`<button type="button" class="plans-cal__action" data-action="plans-calendar-skip" ${attrs}>Skip</button>`);
    }
    if (session.canCopy) {
      buttons.push(`<button type="button" class="plans-cal__action" data-action="plans-calendar-copy" ${attrs}>Copy to…</button>`);
    }
  }
  return buttons.length ? `<div class="plans-cal__actions">${buttons.join('')}</div>` : '';
}

/** Render the full Plans calendar screen. */
export function renderPlansCalendar() {
  const root = document.getElementById('plansCalendarContent');
  if (!root) return;
  const program = activeProgram();
  if (!program) {
    root.innerHTML = `
      <div class="plans-cal__topbar"><button type="button" class="subview-back-btn" data-action="close-plans-calendar">← Plans</button></div>
      <h1 class="plans-cal__title">Training calendar</h1>
      <div class="plans-cal__empty">
        <strong>No active plan yet</strong>
        <p>Activate a plan in Plans to schedule weeks, move sessions and track adherence on the calendar.</p>
        <button type="button" class="studio-btn studio-btn--primary" data-action="close-plans-calendar">Back to Plans</button>
      </div>`;
    return;
  }
  const today = localDayKey(new Date()) || '';
  const totalWeeks = Math.max(1, parseInt(String(program.totalWeeks || program.durationWeeks || 1), 10) || 1);
  const current = defaultCalendarWeek(appState, program);
  const weekNumber = Math.min(totalWeeks, Math.max(1, Math.round(Number(_calendarWeek) || current)));
  _calendarWeek = weekNumber;
  const model = buildPlanCalendarWeek({ state: appState, program, weekNumber, today });
  if (!model) {
    root.innerHTML = `<div class="plans-cal__topbar"><button type="button" class="subview-back-btn" data-action="close-plans-calendar">← Plans</button></div><div class="plans-cal__empty"><strong>Calendar unavailable</strong><p>This plan has no dated weeks yet. Set a start date in Plans and try again.</p></div>`;
    return;
  }
  const catalog = getCatalogEntry(appState.activeProgramId);
  const rangeLabel = `${shortDate(model.weekStart)} – ${shortDate(model.weekEnd)}`;
  const daysHTML = model.days.map((cell) => {
    const sessionsHTML = cell.sessions.length
      ? cell.sessions.map((session) => {
        const metaBits = [
          session.summary,
          session.completion?.progressLabel,
        ].filter(Boolean).join(' · ');
        const typeLabel = session.type === 'rest' ? 'Recovery / rest'
          : session.type === 'hybrid' ? 'Strength + conditioning'
            : session.type === 'conditioning' ? 'Conditioning'
              : session.type === 'strength' ? 'Strength' : '';
        return `<article class="plans-cal__session plans-cal__session--${escapeHtml(session.status)}${session.copied ? ' plans-cal__session--copied' : ''}" data-session-status="${escapeHtml(session.status)}" data-session-day="${escapeHtml(session.day)}">
          <div class="plans-cal__session-head">
            <h3 class="plans-cal__session-title">${escapeHtml(session.title)}</h3>
            <div class="plans-cal__badges">${sessionStatusBadge(session)}</div>
          </div>
          <p class="plans-cal__session-meta">${escapeHtml(typeLabel)}${metaBits ? ` · ${escapeHtml(metaBits)}` : ''}</p>
          ${session.status === 'skipped' ? '<p class="plans-cal__session-note">Skipped for this week — your plan and history are unchanged.</p>' : ''}
          ${sessionActionsHTML(session, model.weekStart, weekNumber)}
        </article>`;
      }).join('')
      : `<p class="plans-cal__rest-note">${cell.isToday ? 'Recovery day today' : 'Rest day'}${cell.isPast ? ' · no session logged' : ''}</p>`;
    return `<section class="plans-cal__day${cell.isToday ? ' is-today' : ''}${cell.isPast ? ' is-past' : ''}${cell.rest ? ' is-rest' : ''}" data-cal-date="${escapeHtml(cell.date)}" data-cal-day="${escapeHtml(cell.day)}" aria-label="${escapeHtml(`${cell.label} ${formatPlanDate(cell.date)}`)}">
      <header class="plans-cal__day-head">
        <div class="plans-cal__day-date"><span class="plans-cal__day-name">${escapeHtml(cell.short)}</span><span class="plans-cal__day-full">${escapeHtml(cell.label)}</span><strong>${escapeHtml(shortDate(cell.date))}</strong></div>
        ${cell.isToday ? '<span class="plans-cal__today">Today</span>' : ''}
      </header>
      <div class="plans-cal__day-body">${sessionsHTML}</div>
    </section>`;
  }).join('');

  const analytics = buildPlanAnalytics({ state: appState, program, weekNumber });
  const focusWeekRow = analytics.available ? analytics.weeks.find((row) => row.weekNumber === weekNumber) : null;
  root.innerHTML = `
    <div class="plans-cal__topbar">
      <button type="button" class="subview-back-btn plans-cal__back" data-action="close-plans-calendar">← Plans</button>
    </div>
    <header class="plans-cal__head">
      <span class="plans-ov__eyebrow">Training calendar</span>
      <h1 class="plans-cal__title">${escapeHtml(catalog?.name || program.name || 'Active programme')}</h1>
      <p class="plans-cal__sub">${escapeHtml(model.isDeload ? 'Deload week' : model.phaseLabel)} · Week ${weekNumber} of ${totalWeeks} · ${escapeHtml(rangeLabel)}</p>
    </header>
    <div class="plans-cal__weeknav" role="group" aria-label="Programme week navigation">
      <button type="button" class="plans-cal__nav-btn" data-action="plans-calendar-week" data-delta="-1" aria-label="Previous week" ${weekNumber <= 1 ? 'disabled' : ''}>‹</button>
      <div class="plans-cal__weeklabel">
        <strong>Week ${weekNumber} of ${totalWeeks}</strong>
        <span>${escapeHtml(rangeLabel)}</span>
      </div>
      <button type="button" class="plans-cal__nav-btn" data-action="plans-calendar-week" data-delta="1" aria-label="Next week" ${weekNumber >= totalWeeks ? 'disabled' : ''}>›</button>
    </div>
    <div class="plans-cal__summary" role="status" aria-label="Week summary">
      <span><b>${model.summary.sessions}</b> sessions</span>
      <span><b>${model.summary.completed}</b> completed</span>
      <span><b>${model.summary.missed}</b> missed</span>
      <span><b>${model.summary.skipped}</b> skipped</span>
      <span><b>${model.summary.moved}</b> rescheduled</span>
    </div>
    <div class="plans-cal__week-tools">
      <button type="button" class="plans-cal__tool" data-action="plans-calendar-week" data-week="${current}">Current week</button>
      ${weekNumber === current ? '' : `<button type="button" class="plans-cal__tool" data-action="open-program-detail" data-program-id="${escapeHtml(appState.activeProgramId)}">Open plan</button>`}
      <details class="plans-cal__start-edit">
        <summary><span>Start date</span><b>${escapeHtml(model.activationStartDate ? formatPlanDate(model.activationStartDate) : 'Not set')}</b></summary>
        <label>
          <span>Programme start date</span>
          <input type="date" data-action="plans-calendar-set-start-date" value="${escapeHtml(model.activationStartDate || '')}" aria-label="Programme start date">
        </label>
        <p>Moving the start date shifts the calendar; logged workouts keep their real dates.</p>
      </details>
    </div>
    <p class="plans-cal__hint">Tap a session to move, postpone, skip or copy it. Changes affect the plan only and never rewrite logged training.</p>
    ${focusWeekRow ? `<div class="plans-cal__analytics" aria-label="Week analytics">
      <span><small>Planned vs logged sets</small><b>${focusWeekRow.plannedSets} planned · ${focusWeekRow.actualSets} logged</b></span>
      <span><small>Session estimate vs logged time</small><b>~${focusWeekRow.estimatedMinutes} min est. · ${focusWeekRow.actualMinutes} min logged</b></span>
      <span><small>Block trend</small><b>${escapeHtml(analytics.trend.label)}</b></span>
    </div>` : ''}
    <div class="plans-cal__days" aria-label="Week days">${daysHTML}</div>
    ${model.summary.sessions === 0 && model.summary.skipped === 0 ? '<p class="plans-cal__empty-week">No training sessions scheduled this week.</p>' : ''}`;
}

function refreshAfterChange() {
  saveStateToLocalStorage(true);
  try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
  renderPlansCalendar();
}

function findSession(day, date, weekStart) {
  const program = activeProgram();
  if (!program) return null;
  const weekNumber = defaultCalendarWeek(appState, program);
  const model = buildPlanCalendarWeek({ state: appState, program, weekNumber, today: localDayKey(new Date()) }) || null;
  // Search both the visible model and the selected week directly.
  const visible = buildPlanCalendarWeek({ state: appState, program, weekNumber: _calendarWeek || weekNumber, today: localDayKey(new Date()) });
  const list = [visible, model].filter(Boolean);
  for (const m of list) {
    for (const cell of m.days) {
      const found = cell.sessions.find((s) => s.day === day && s.date === date && (!weekStart || s.sourceWeekStart === weekStart));
      if (found) return found;
    }
  }
  return null;
}

/** Route Plans calendar actions. Called by app.js for the whitelisted actions. */
export async function handleCalendarAction(action, el) {
  const program = activeProgram();
  const day = el?.getAttribute('data-day') || '';
  const date = el?.getAttribute('data-date') || '';
  const weekStart = el?.getAttribute('data-week-start') || '';
  const weekAttr = parseInt(el?.getAttribute('data-week') || '', 10);
  const today = localDayKey(new Date()) || '';
  if (action === 'plans-calendar-week') {
    const delta = parseInt(el?.getAttribute('data-delta') || '0', 10);
    const totalWeeks = Math.max(1, parseInt(String(program?.totalWeeks || program?.durationWeeks || 1), 10) || 1);
    if (el?.hasAttribute('data-week')) {
      _calendarWeek = Math.max(1, Math.min(totalWeeks, parseInt(el.getAttribute('data-week') || '1', 10) || 1));
    } else {
      _calendarWeek = Math.max(1, Math.min(totalWeeks, (_calendarWeek || 1) + delta));
    }
    renderPlansCalendar();
    return;
  }
  if (action === 'plans-calendar-set-start-date') {
    if (!program) return;
    const input = /** @type {HTMLInputElement} */ (el);
    const result = setActiveProgramStartDate(input?.value || '');
    if (!result.ok) { showToast(result.reason || 'Could not change the start date', true); renderPlansCalendar(); return; }
    showToast('Programme start date updated');
    try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* ignore */ }
    renderPlansCalendar();
    return;
  }
  if (!program) return;
  if (action === 'plans-calendar-move') {
    if (!day || !weekStart) return;
    if (!movableDay(appState, program, day, weekStart).ok) { showToast('That workout can no longer be moved', true); renderPlansCalendar(); return; }
    const opened = openMoveDaySheet({
      state: appState, program, day, allowFuture: true, weekStart,
      isDateLogged,
      onMoved: (result, movedDate) => {
        saveStateToLocalStorage(true);
        try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
        renderPlansCalendar();
        showUndo(`Workout moved to ${fullDate(movedDate)}`, () => {
          if (result.snapshot) restoreScheduleEntry(appState, day, result.weekStart || weekStart, result.snapshot);
          else undoMove(appState, day, result.weekStart || weekStart, result.previous);
          refreshAfterChange();
        }, () => {});
      },
    });
    if (!opened) showToast('No free dates in that week', true);
    return;
  }
  if (action === 'plans-calendar-skip') {
    if (!day || !weekStart) return;
    const exactWeek = weekStart;
    const result = skipDay(appState, program, day, { today });
    if (!result.ok) { showToast(result.reason || 'Could not skip this workout', true); renderPlansCalendar(); return; }
    refreshAfterChange();
    showUndo('Workout skipped for this week', () => {
      clearSkip(appState, day, exactWeek);
      refreshAfterChange();
    }, () => {});
    return;
  }
  if (action === 'plans-calendar-unskip') {
    if (!day || !weekStart) return;
    if (!clearSkip(appState, day, weekStart)) { showToast('Nothing to restore', true); return; }
    refreshAfterChange();
    showToast('Workout restored');
    return;
  }
  if (action === 'plans-calendar-postpone') {
    if (!day || !weekStart) return;
    const result = postponeDay(appState, program, day, { today, isDateLogged });
    if (!result.ok) { showToast(result.reason || 'No free day to postpone to', true); renderPlansCalendar(); return; }
    refreshAfterChange();
    showUndo(`Workout postponed to ${fullDate(result.date)}`, () => {
      if (result.snapshot) restoreScheduleEntry(appState, day, result.weekStart || weekStart, result.snapshot);
      refreshAfterChange();
    }, () => {});
    return;
  }
  if (action === 'plans-calendar-copy') {
    if (!day || !program) return;
    const sourceWeek = weekAttr || _calendarWeek || defaultCalendarWeek(appState, program);
    void openCopySessionSheet({
      state: appState, program, day, weekStart: weekStart || modelFromCurrent()?.weekStart || '', weekNumber: sourceWeek,
      mode: 'copy',
      onCopied: (_result, copiedDate) => {
        saveStateToLocalStorage(true);
        try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
        renderPlansCalendar();
        showToast(`Session copied to ${fullDate(copiedDate)}`);
      },
    });
    return;
  }
  if (action === 'plans-calendar-copy-to') {
    if (!day || !date) return;
    const result = copyDayToDate(appState, program, day, date, { today, weekStart: weekStart || undefined, weekNumber: weekAttr || _calendarWeek || 1 });
    if (!result.ok) { showToast(result.reason || 'Could not copy this session', true); return; }
    refreshAfterChange();
    showToast(`Session copied to ${fullDate(date)}`);
    return;
  }
  if (action === 'plans-calendar-edit-copy') {
    const extraId = el?.getAttribute('data-extra-id') || '';
    const list = appState.weekScheduleExtras?.[weekStart] || [];
    const extra = Array.isArray(list) ? list.find((item) => item?.id === extraId) : null;
    if (!extra) { showToast('Copied session could not be found', true); return; }
    void openCopySessionSheet({
      state: appState, program, day: extra.sourceDay, weekStart, weekNumber: extra.sourceWeekNumber || weekAttr || _calendarWeek || 1,
      mode: 'edit', extra,
      onSaved: () => {
        saveStateToLocalStorage(true);
        try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
        renderPlansCalendar();
        showToast('Copied session updated');
      },
    });
    return;
  }
  if (action === 'plans-calendar-log-activity') {
    const plannedKey = el?.getAttribute('data-planned-key') || plannedSessionKey({ extraId: el?.getAttribute('data-extra-id') || '', activationId: appState.activeActivationId || '', week: weekAttr || _calendarWeek || '', day });
    const modalityMap = { run: 'running', cycle: 'cycling', cardio: 'cardio', hiit: 'hiit', conditioning: 'functional', sport: 'other', motocross: 'motocross', recovery: 'mobility' };
    const modality = el?.getAttribute('data-activity-modality') || '';
    const inferred = modality && modalityMap[modality] ? modalityMap[modality] : 'functional';
    const plannedTitle = el?.getAttribute('data-activity-title') || 'Activity';
    void openManualActivitySheet({
      state: appState,
      saveState: saveStateToLocalStorage,
      prefill: {
        activityType: inferred,
        localDate: date || today,
        label: plannedTitle,
        durationMin: Number(el?.getAttribute('data-activity-min')) || undefined,
        distanceKm: Number(el?.getAttribute('data-activity-km')) || undefined,
        plannedRef: plannedKey,
      },
      onSaved: () => {
        try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
        try { document.dispatchEvent(new Event('app:storage-loaded')); } catch (_) { /* no DOM */ }
        renderPlansCalendar();
        showToast('Activity logged');
      },
    });
    return;
  }
  if (action === 'plans-calendar-match-activity') {
    if (!program || !el) return;
    const plannedKey = el?.getAttribute('data-planned-key') || plannedSessionKey({ activationId: appState.activeActivationId || '', week: weekAttr || _calendarWeek || '', day });
    const target = date || today;
    const rows = buildActivityHistory(appState).filter((row) => {
      if (row.source === 'manual' || row.kind === 'strength') return false;
      const diff = Math.abs(Date.parse(`${row.localDate}T12:00:00`) - Date.parse(`${target}T12:00:00`));
      return Number.isFinite(diff) && diff <= 3 * 86400000;
    }).slice(0, 8);
    if (!rows.length) { showToast('No imported or logged activities within 3 days to match', true); return; }
    openActionMenu(el, rows.map((row) => ({
      label: `${row.title} · ${row.dateLabel} · ${row.activityTypeLabel || row.kind}`,
      action: 'plans-calendar-link-activity',
      dataset: { plannedKey, kind: 'recording', id: row.recordingId || row.sessionId || row.id, rowId: row.id, date: target },
    })), { label: 'Match an existing activity' });
    return;
  }
  if (action === 'plans-calendar-link-activity') {
    const plannedKey = el?.getAttribute('data-planned-key') || '';
    const kind = el?.getAttribute('data-kind') || '';
    const id = el?.getAttribute('data-id') || '';
    const rowId = el?.getAttribute('data-row-id') || '';
    if (!plannedKey || !kind || !id) return;
    const manual = manualActivities(appState).find((activity) => activity?.plannedRef === plannedKey);
    if (manual) {
      const confirmed = await confirmModal({
        title: 'Use the imported activity instead?',
        message: 'A manual activity is already linked to this planned session. Matching the imported activity removes the manual entry so it appears and counts once.',
        confirmLabel: 'Use imported instead', cancelLabel: 'Keep manual entry', danger: true,
      });
      if (!confirmed) return;
      appState.manualActivities = appState.manualActivities.filter((activity) => activity.id !== manual.id);
    } else {
      const confirmed = await confirmModal({
        title: 'Match this activity to the planned session?',
        message: 'The imported activity stays one History entry and counts once toward load and adherence. Nothing is duplicated or rewritten.',
        confirmLabel: 'Match activity', cancelLabel: 'Cancel',
      });
      if (!confirmed) return;
    }
    setPlannedActivityLink(appState, plannedKey, { kind, id, rowId, linkedAt: new Date().toISOString() });
    refreshAfterChange();
    try { document.dispatchEvent(new Event('app:storage-loaded')); } catch (_) { /* no DOM */ }
    showToast('Activity matched to the planned session');
    return;
  }
  if (action === 'plans-calendar-remove-copy') {
    const extraId = el?.getAttribute('data-extra-id') || '';
    if (!weekStart || !extraId) return;
    if (removeExtraSession(appState, weekStart, extraId)) {
      refreshAfterChange();
      showToast('Copied session removed');
    }
    return;
  }
}

function modelFromCurrent() {
  const program = activeProgram();
  if (!program) return null;
  return buildPlanCalendarWeek({
    state: appState, program, weekNumber: _calendarWeek || defaultCalendarWeek(appState, program),
    today: localDayKey(new Date()),
  });
}

// Expose overview date changes to an open calendar render without cross-module state.
if (typeof document !== 'undefined') {
  document.addEventListener('plans:start-date-changed', () => {
    if (isPlansCalendarOpen()) renderPlansCalendar();
  });
}
