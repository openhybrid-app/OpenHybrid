// @ts-check
// Plans 3.0 active overview renderer (My plans). Presentational only: all
// numbers come from `buildPlansHomeOverview` and canonical state owners.
import { escapeHtml } from '../util.js';
import { appState, getProgramById, isCustomProgram, setActiveProgramStartDate } from '../state.js';
import { getCatalogEntry } from './catalog.js';
import { buildPlansHomeOverview } from './plans-overview.js';
import { buildDayRecap } from '../home/week-view.js';
import { localDayKey } from '../dates.js';
import { showToast } from '../toast.js';

const DAY_SHORT = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

export function formatPlanDate(dateISO) {
  const key = localDayKey(dateISO);
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-AU', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).replace(',', '');
}

function shortDate(dateISO) {
  const key = localDayKey(dateISO);
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-AU', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  }).replace(',', '');
}

/** Render the overview section under the active hero. */
export function renderPlansOverview() {
  const mount = document.getElementById('plansOverview');
  if (!mount) return;
  const activeId = appState?.activeProgramId;
  const program = activeId ? getProgramById(activeId) : null;
  if (!activeId || !program) {
    mount.hidden = true;
    mount.innerHTML = '';
    return;
  }
  const catalog = getCatalogEntry(activeId) || null;
  const model = buildPlansHomeOverview({ state: appState, program, catalog });
  if (!model) { mount.hidden = true; mount.innerHTML = ''; return; }
  const custom = isCustomProgram(activeId);
  const editAction = custom ? 'open-builder' : 'edit-active-program';
  const editLabel = custom ? 'Edit plan' : 'Edit programme';
  const tw = model.thisWeek;
  const statusText = {
    completed: 'Completed', missed: 'Missed', skipped: 'Skipped', in_progress: 'In progress',
    today: 'Today', planned: 'Planned', moved: 'Moved', postponed: 'Postponed',
  };
  const upcomingHTML = model.upcoming.length
    ? model.upcoming.map((item) => {
      const status = statusText[item.status] || 'Planned';
      return `<li class="plans-ov__upcoming-row" data-status="${escapeHtml(item.status)}">
        <span class="plans-ov__upcoming-date">${escapeHtml(shortDate(item.date))}</span>
        <span class="plans-ov__upcoming-main"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(DAY_SHORT[item.day] || '')} · ${escapeHtml(status)}${item.moved ? ' · moved' : ''}</small></span>
        ${item.isToday ? '<span class="plans-ov__today-pill">Today</span>' : ''}
      </li>`;
    }).join('')
    : '<li class="plans-ov__upcoming-empty">No upcoming planned sessions in this block.</li>';
  mount.hidden = false;
  mount.innerHTML = `
    <div class="plans-ov" aria-label="Active training block overview">
      <div class="plans-ov__head">
        <div>
          <span class="plans-ov__eyebrow">Training block · Week ${model.currentWeek} of ${model.totalWeeks}</span>
          <h2 class="plans-ov__title">${escapeHtml(model.focus)} · ${escapeHtml(model.phase.label)}</h2>
        </div>
      </div>
      <dl class="plans-ov__facts">
        <div><dt>Phase</dt><dd>${escapeHtml(model.phase.isDeload ? 'Deload week' : model.phase.label)}</dd></div>
        <div><dt>Week ${model.currentWeek} status</dt><dd>${tw.finished} of ${tw.planned} finished${tw.missed ? ` · ${tw.missed} missed` : ''}${tw.skipped ? ` · ${tw.skipped} skipped` : ''}</dd></div>
        <div><dt>Block record</dt><dd>${model.block.completed} completed · ${model.block.missed} missed · ${model.block.skipped} skipped</dd></div>
        <div><dt>Weeks finished</dt><dd>${escapeHtml(model.duration.caption)}${model.startDate ? ` · started ${escapeHtml(formatPlanDate(model.startDate))}` : ''}</dd></div>
      </dl>
      <details class="plans-ov__start">
        <summary><span>Start date</span><b>${escapeHtml(model.startDate ? formatPlanDate(model.startDate) : 'Not set')}</b></summary>
        <label class="plans-ov__start-field">
          <span>Programme start date</span>
          <input type="date" data-action="plans-calendar-set-start-date" value="${escapeHtml(model.startDate || '')}" aria-label="Programme start date">
        </label>
        <p class="plans-ov__hint">Changing the start date moves the plan calendar. Logged workouts keep their real dates and history is never rewritten.</p>
      </details>
      <div class="plans-ov__block">
        <h3>Next sessions</h3>
        <ol class="plans-ov__upcoming" aria-label="Upcoming planned sessions">${upcomingHTML}</ol>
      </div>
      <div class="plans-ov__actions">
        <button type="button" class="studio-btn studio-btn--primary" data-action="open-plans-calendar">Training calendar</button>
        <button type="button" class="studio-btn" data-action="open-program-detail" data-program-id="${escapeHtml(activeId)}">Plan analytics</button>
      </div>
    </div>`;
}

let _overviewWired = false;

/** One delegated change handler for the start-date field. */
export function initPlansOverview() {
  if (_overviewWired || typeof document === 'undefined') return;
  _overviewWired = true;
  document.addEventListener('change', (event) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (!target || target.getAttribute('data-action') !== 'plans-calendar-set-start-date') return;
    const input = /** @type {HTMLInputElement} */ (target);
    const result = setActiveProgramStartDate(input.value);
    if (!result.ok) {
      showToast(result.reason || 'Could not change the start date', true);
      renderPlansOverview();
      return;
    }
    try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch (_) { /* no DOM */ }
    showToast('Programme start date updated');
    renderPlansOverview();
    // Refresh the calendar if it is open, and the active hero dates.
    try { document.dispatchEvent(new CustomEvent('plans:start-date-changed')); } catch (_) { /* ignore */ }
    if (typeof window !== 'undefined' && /** @type {any} */ (window).__plansRefresh) { try { /** @type {any} */ (window).__plansRefresh(); } catch (_) { /* ignore */ } }
  });
}
