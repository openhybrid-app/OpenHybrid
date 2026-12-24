// @ts-check
// =============================================================================
// COMPARE PERIODS SHEET (js/analytics/compare-sheet.js) — Progress 2.0
//
// A managed bottom sheet that compares two date windows or programme
// activations through the pure `period-compare.js` model. Selection changes
// repaint only the results panel, so keyboard focus never leaves the select.
// =============================================================================
import { icon } from '../ui/icons.js';
import { openManagedModal, closeManagedModal } from '../ui/modal-stack.js';
import { escapeHtml } from '../util.js';
import { formatDayMonthShort, localDayKey } from '../dates.js';
import { displayWeightString } from '../metrics/weight-unit.js';
import { resolveExercise } from '../exercises/catalog.js';
import { formatVolume } from './utils.js';
import { recordNavigationData } from './comparability.js';
import {
  buildPeriodComparison, listComparePeriods, resolveCompareWindow,
} from './period-compare.js';

/** @type {HTMLElement|null} */
let _root = null;
/** @type {HTMLElement|null} */
let _backdrop = null;
/** @type {ReturnType<typeof listComparePeriods>} */
let _options = [];
/** @type {any} */
let _activeRange = null;
/** @type {string} */
let _today = '';

function durationText(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '—';
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  return `${minutes}m`;
}

function pctText(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const number = Number(value);
  return `${number > 0 ? '+' : ''}${Math.round(number * 10) / 10}%`;
}

function weightEstimateText(value, unit) {
  const number = Number(value) || 0;
  if (!(number > 0)) return '—';
  return `${displayWeightString(number, unit)} ${unit}`;
}

/** Build the static controls once when the sheet opens. */
function controlsHTML(optionA, optionB, customA, customB) {
  const groups = new Map();
  for (const option of _options) {
    const group = option.group || 'Periods';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(option);
  }
  const renderSelect = (side, selectedId, label) => `<label class="pc-field">
      <span>${escapeHtml(label)}</span>
      <select class="pc-select" data-pc-select="${side}" aria-label="${escapeHtml(label)}">
        ${[...groups.entries()].map(([group, options]) => `<optgroup label="${escapeHtml(group)}">${options.map((option) => `<option value="${escapeHtml(option.id)}"${option.id === selectedId ? ' selected' : ''}>${escapeHtml(option.label)}</option>`).join('')}</optgroup>`).join('')}
        <optgroup label="Custom dates"><option value="custom"${selectedId === 'custom' ? ' selected' : ''}>Custom dates…</option></optgroup>
      </select>
    </label>`;
  const dates = (side, startISO, endISO, hidden) => `<div class="pc-dates" data-pc-dates="${side}"${hidden ? ' hidden' : ''}>
      <label class="pc-field pc-field--date"><span>Start</span><input type="date" data-pc-start="${side}" value="${escapeHtml(startISO)}" max="${escapeHtml(_today)}" aria-label="${side.toUpperCase()} custom start date"></label>
      <label class="pc-field pc-field--date"><span>End</span><input type="date" data-pc-end="${side}" value="${escapeHtml(endISO)}" max="${escapeHtml(_today)}" aria-label="${side.toUpperCase()} custom end date"></label>
    </div>`;
  return `<div class="pc-control">
      <span class="pc-control__badge" aria-hidden="true">A</span>
      ${renderSelect('a', optionA.id, 'Period A')}
      ${dates('a', customA.startISO, customA.endISO, optionA.id !== 'custom')}
    </div>
    <div class="pc-control">
      <span class="pc-control__badge" aria-hidden="true">B</span>
      ${renderSelect('b', optionB.id, 'Period B')}
      ${dates('b', customB.startISO, customB.endISO, optionB.id !== 'custom')}
    </div>`;
}

function metricRow(label, aText, bText, note = '') {
  return `<tr>
    <th scope="row">${escapeHtml(label)}${note ? `<small>${escapeHtml(note)}</small>` : ''}</th>
    <td>${escapeHtml(aText)}</td>
    <td>${escapeHtml(bText)}</td>
  </tr>`;
}

function periodSummary(period, letter) {
  return `<article class="pc-period">
    <span class="pc-period__badge">${letter}</span>
    <div class="pc-period__copy">
      <span class="pc-period__label">${escapeHtml(period.window.label)}</span>
      <strong>${escapeHtml(period.window.spanLabel)}</strong>
      <small>${period.days} day${period.days === 1 ? '' : 's'} · ${period.totals.sessions} session${period.totals.sessions === 1 ? '' : 's'}</small>
    </div>
  </article>`;
}

function strengthHTML(model, unit) {
  const rows = model.strengthComparisons || [];
  if (!rows.length) {
    return `<section class="pc-section" aria-labelledby="pcStrengthTitle">
      <div class="pc-section__head"><h3 id="pcStrengthTitle">Comparable strength</h3><span>Same exercise only</span></div>
      <p class="pc-empty">No exercise has at least two dated e1RM sessions in both periods, so no strength change is claimed.</p>
      ${(model.unmatched?.a?.length || model.unmatched?.b?.length) ? `<p class="pc-note">Logged in only one period or too few sessions to compare: ${escapeHtml([
        ...(model.unmatched.a.slice(0, 4).map((name) => `${name} (A)`)),
        ...(model.unmatched.b.slice(0, 4).map((name) => `${name} (B)`)),
      ].join(', '))}</p>` : ''}
    </section>`;
  }
  const rowsHTML = rows.map((row) => `<article class="pc-lift">
    <div class="pc-lift__head">
      <strong>${escapeHtml(row.displayName || row.name)}</strong>
      <span class="pc-lift__change">${escapeHtml(pctText(row.deltaPct))} · ${escapeHtml(row.direction)}</span>
    </div>
    <p class="pc-lift__values"><span>A</span> ${escapeHtml(weightEstimateText(row.a.median, unit))} <small>median · ${row.a.dates} sessions</small> <b aria-hidden="true">→</b> <span>B</span> ${escapeHtml(weightEstimateText(row.b.median, unit))} <small>median · ${row.b.dates} sessions</small></p>
    <details class="pc-lift__details">
      <summary>Show session estimates</summary>
      <div class="pc-lift__sessions">
        <div><p>Period A</p>${row.a.events.map((event) => `<button type="button" class="pc-evidence" data-action="open-activity-detail" data-activity-id="${escapeHtml(event.activityId)}" data-pc-close-nav><span>${escapeHtml(formatDayMonthShort(event.date))}</span><strong>${escapeHtml(weightEstimateText(event.estimate, unit))}</strong></button>`).join('')}</div>
        <div><p>Period B</p>${row.b.events.map((event) => `<button type="button" class="pc-evidence" data-action="open-activity-detail" data-activity-id="${escapeHtml(event.activityId)}" data-pc-close-nav><span>${escapeHtml(formatDayMonthShort(event.date))}</span><strong>${escapeHtml(weightEstimateText(event.estimate, unit))}</strong></button>`).join('')}</div>
      </div>
    </details>
  </article>`).join('');
  return `<section class="pc-section" aria-labelledby="pcStrengthTitle">
    <div class="pc-section__head"><h3 id="pcStrengthTitle">Comparable strength</h3><span>Estimated 1RM · same exercise only</span></div>
    <div class="pc-lifts">${rowsHTML}</div>
  </section>`;
}

function musclesHTML(model) {
  const rows = model.muscleComparison || [];
  if (!rows.length) {
    return `<section class="pc-section" aria-labelledby="pcMusclesTitle">
      <div class="pc-section__head"><h3 id="pcMusclesTitle">Muscle distribution</h3><span>Credit-weighted share</span></div>
      <p class="pc-empty">No mapped muscle credits in either period.</p>
    </section>`;
  }
  const top = rows.slice(0, 8);
  const bars = top.map((row) => `<div class="pc-muscle">
      <div class="pc-muscle__head"><strong>${escapeHtml(row.label)}</strong><span>${row.shareDelta > 0 ? '+' : ''}${row.shareDelta} pp</span></div>
      <div class="pc-muscle__bars" aria-hidden="true">
        <span class="pc-muscle__bar"><i style="width:${Math.max(0, Math.min(100, row.a.sharePct)).toFixed(1)}%"></i></span>
        <span class="pc-muscle__bar pc-muscle__bar--b"><i style="width:${Math.max(0, Math.min(100, row.b.sharePct)).toFixed(1)}%"></i></span>
      </div>
      <p class="pc-muscle__meta"><span>A ${row.a.sharePct}% · ${row.a.sets} credits</span><span>B ${row.b.sharePct}% · ${row.b.sets} credits</span></p>
    </div>`).join('');
  return `<section class="pc-section" aria-labelledby="pcMusclesTitle">
    <div class="pc-section__head"><h3 id="pcMusclesTitle">Muscle distribution</h3><span>Share of credited sets</span></div>
    <div class="pc-muscles">${bars}</div>
    ${rows.length > top.length ? `<p class="pc-note">Showing top ${top.length} of ${rows.length} trained muscles.</p>` : ''}
  </section>`;
}

function prsHTML(model, unit) {
  const block = (period, letter) => {
    const prs = period.prs.slice(0, 4);
    return `<div class="pc-prs__side">
      <p class="pc-prs__kicker">Period ${letter} · ${period.prCount} estimated PR${period.prCount === 1 ? '' : 's'}</p>
      ${prs.length ? prs.map((event) => {
        const entity = resolveExercise(event.lift)?.id || event.lift;
        const eventLift = [event.lift, event.setupLabel, event.conventionLabel].filter(Boolean).join(' · ');
        const nav = recordNavigationData(event, event.date);
        const recordAttrs = ` data-record-setup-key="${escapeHtml(nav.setupKey)}" data-record-cohort="${escapeHtml(nav.cohort)}"`
          + (nav.conventionLabel ? ` data-record-convention-label="${escapeHtml(nav.conventionLabel)}"` : '')
          + (nav.date ? ` data-record-date="${escapeHtml(nav.date)}"` : '');
        return `<button type="button" class="pc-pr" data-action="open-analytics" data-context="exercise" data-entity="${escapeHtml(entity)}" data-entity-name="${escapeHtml(event.lift)}"${recordAttrs} data-pc-close-nav>
          <span class="pc-pr__lift">${escapeHtml(eventLift)}</span>
          <span class="pc-pr__meta">${escapeHtml(formatDayMonthShort(event.date))} · ${escapeHtml(weightEstimateText(event.e1rm, unit))}</span>
        </button>`;
      }).join('') : '<p class="pc-empty">No estimated e1RM PRs dated in this period.</p>'}
    </div>`;
  };
  return `<section class="pc-section" aria-labelledby="pcPrsTitle">
    <div class="pc-section__head"><h3 id="pcPrsTitle">Personal records</h3><span>Estimated 1RM PRs dated inside each period</span></div>
    <div class="pc-prs">${block(model.a, 'A')}${block(model.b, 'B')}</div>
  </section>`;
}

/** Results panel; pure HTML over the comparison model. */
export function compareResultsHTML(model, unit = 'kg') {
  const a = model.a;
  const b = model.b;
  const adherence = (period) => (period.adherence?.available
    ? `${period.adherence.pct}% · ${period.adherence.logged} of ${period.adherence.planned} planned days`
    : '—');
  const rows = [
    metricRow('Sessions', String(a.totals.sessions), String(b.totals.sessions), 'strength + runs + walks'),
    metricRow('Sessions / week', `${a.perWeek.sessions}`, `${b.perWeek.sessions}`, 'normalised rate'),
    metricRow('Strength sessions', String(a.totals.strengthSessions), String(b.totals.strengthSessions)),
    metricRow('Working sets', String(a.totals.workingSets), String(b.totals.workingSets)),
    metricRow('Working sets / week', String(a.perWeek.workingSets), String(b.perWeek.workingSets), 'normalised rate'),
    metricRow('Time trained', durationText(a.totals.durationSec), durationText(b.totals.durationSec), 'recorded time only'),
    metricRow('Time / week', `${a.perWeek.durationMinutes} min`, `${b.perWeek.durationMinutes} min`),
    metricRow('Avg session', durationText(a.avgSessionDurationSec), durationText(b.avgSessionDurationSec), 'sessions with a recorded duration'),
    metricRow('Active days / week', String(a.perWeek.activeDays), String(b.perWeek.activeDays)),
    metricRow('Lifted', a.totals.volumeKg > 0 ? formatVolume(a.totals.volumeKg, unit) : '—', b.totals.volumeKg > 0 ? formatVolume(b.totals.volumeKg, unit) : '—', 'working sets only'),
    metricRow('Run distance', `${a.totals.runKm.toFixed(1)} km`, `${b.totals.runKm.toFixed(1)} km`),
    metricRow('Programme adherence', adherence(a), adherence(b), 'activation periods only · current schedule projected'),
  ].join('');
  return `<div class="pc-results__inner">
    <div class="pc-periods">${periodSummary(a, 'A')}${periodSummary(b, 'B')}</div>
    <p class="pc-note">${escapeHtml(model.normalization.note)}</p>
    ${model.mixedSetupExcluded > 0 ? `<p class="pc-note">${escapeHtml(`${model.mixedSetupExcluded} lift entr${model.mixedSetupExcluded === 1 ? 'y' : 'ies'} with mixed or malformed equipment setup stamps ${model.mixedSetupExcluded === 1 ? 'was' : 'were'} excluded from comparable strength.`)}</p>` : ''}
    <section class="pc-section" aria-labelledby="pcMetricsTitle">
      <div class="pc-section__head"><h3 id="pcMetricsTitle">Training load</h3><span>Totals and per-week rates</span></div>
      <div class="pc-table__wrap">
        <table class="pc-table" aria-label="Period comparison metrics">
          <colgroup><col class="pc-table__measure"><col class="pc-table__period"><col class="pc-table__period"></colgroup>
          <thead><tr><th scope="col">Measure</th><th scope="col">A</th><th scope="col">B</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
    ${strengthHTML(model, unit)}
    ${musclesHTML(model)}
    ${prsHTML(model, unit)}
    <details class="pc-notes">
      <summary>How this comparison is calculated</summary>
      <ul>${model.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>
    </details>
  </div>`;
}

function paintResults() {
  if (!_root) return;
  const results = _root.querySelector('#pcResults');
  const errorEl = /** @type {HTMLElement|null} */ (_root.querySelector('#pcError'));
  if (!results) return;
  const readOption = (side) => {
    const select = /** @type {HTMLSelectElement|null} */ (_root.querySelector(`[data-pc-select="${side}"]`));
    const id = select?.value || 'selected';
    if (id !== 'custom') {
      const found = _options.find((option) => option.id === id) || _options[0];
      return found;
    }
    const start = /** @type {HTMLInputElement|null} */ (_root.querySelector(`[data-pc-start="${side}"]`))?.value || '';
    const end = /** @type {HTMLInputElement|null} */ (_root.querySelector(`[data-pc-end="${side}"]`))?.value || '';
    return { id: `custom-${side}`, label: 'Custom dates', kind: 'custom', startISO: start, endISO: end };
  };
  for (const side of ['a', 'b']) {
    const select = /** @type {HTMLSelectElement|null} */ (_root.querySelector(`[data-pc-select="${side}"]`));
    const dates = /** @type {HTMLElement|null} */ (_root.querySelector(`[data-pc-dates="${side}"]`));
    if (dates) dates.hidden = select?.value !== 'custom';
  }
  try {
    const state = /** @type {any} */ (_root).__pcState;
    const model = buildPeriodComparison(state, {
      todayISO: _today,
      activeRange: _activeRange,
      a: readOption('a'),
      b: readOption('b'),
    });
    if (errorEl) { errorEl.hidden = true; errorEl.textContent = ''; }
    results.innerHTML = compareResultsHTML(model, state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg');
  } catch (error) {
    if (errorEl) {
      errorEl.hidden = false;
      errorEl.textContent = error instanceof Error ? error.message : 'Choose two valid periods to compare.';
    }
    results.innerHTML = '<p class="pc-empty">Adjust the periods above to see a comparison.</p>';
  }
}

export function closeProgressCompareSheet() {
  if (!_root && !_backdrop) return;
  _root?.classList.remove('active');
  _backdrop?.classList.remove('active');
  if (_root) closeManagedModal(_root);
  _root?.remove();
  _backdrop?.remove();
  _root = null;
  _backdrop = null;
}

/**
 * @param {any} state
 * @param {{ todayISO?: string, activeRange?: any, initialA?: string, initialB?: string }} [options]
 */
export function openProgressCompareSheet(state, options = {}) {
  closeProgressCompareSheet();
  if (!state) return false;
  _today = options.todayISO || localDayKey(new Date());
  _activeRange = options.activeRange || null;
  _options = listComparePeriods(state, { todayISO: _today, activeRange: _activeRange });
  if (!_options.length) return false;
  const defaultA = _options.find((option) => option.id === (options.initialA || 'selected')) || _options[0];
  const defaultB = _options.find((option) => option.id === (options.initialB || 'previous'))
    || _options.find((option) => option.id !== defaultA.id)
    || defaultA;
  const windowA = resolveCompareWindow(state, defaultA, { todayISO: _today, activeRange: _activeRange });
  const windowB = resolveCompareWindow(state, defaultB, { todayISO: _today, activeRange: _activeRange });
  const customA = { startISO: windowA.startISO, endISO: windowA.endISO };
  const customB = { startISO: windowB.startISO, endISO: windowB.endISO };

  _backdrop = document.createElement('div');
  _backdrop.className = 'all-lifts__backdrop';
  _backdrop.setAttribute('aria-hidden', 'true');
  _root = document.createElement('section');
  _root.className = 'bottom-sheet progress-compare-sheet';
  _root.id = 'progressCompareSheet';
  _root.setAttribute('role', 'dialog');
  _root.setAttribute('aria-modal', 'true');
  _root.setAttribute('aria-labelledby', 'progressCompareTitle');
  _root.dataset.modalCompanion = '.all-lifts__backdrop';
  /** @type {any} */ (_root).__pcState = state;
  _root.innerHTML = `
    <div class="all-lifts__head pc-head">
      <div>
        <p class="all-lifts__eyebrow">Training intelligence</p>
        <h2 class="all-lifts__title" id="progressCompareTitle">Compare periods</h2>
      </div>
      <button type="button" class="sheet-close-btn" data-action="close-progress-compare" aria-label="Close compare periods">${icon('close', { size: 18 })}</button>
    </div>
    <div class="pc__scroll">
      <div class="pc-controls" aria-label="Comparison periods">${controlsHTML(defaultA, defaultB, customA, customB)}</div>
      <p class="pc-error" id="pcError" role="alert" hidden></p>
      <div id="pcResults" aria-live="polite"></div>
    </div>`;
  document.body.append(_backdrop, _root);
  _root.classList.add('active');
  _backdrop.classList.add('active');
  openManagedModal(_root, { initialFocus: '[data-pc-select="a"]', onRequestClose: closeProgressCompareSheet });
  _backdrop.addEventListener('click', closeProgressCompareSheet);
  _root.addEventListener('change', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target.matches('[data-pc-select], [data-pc-start], [data-pc-end]')) paintResults();
  });
  _root.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target.closest('[data-action="close-progress-compare"]')) { closeProgressCompareSheet(); return; }
    if (target.closest('[data-pc-close-nav]')) setTimeout(closeProgressCompareSheet, 0);
  });
  paintResults();
  return true;
}
