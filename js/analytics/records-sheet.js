// @ts-check
// =============================================================================
// RECORDS SHEET (PG6 / A6)
//
// One destination for the Main exercises band's "Records →": the all-time best
// e1RM per lift (with its date and PR count) and the dated PR feed. Both come
// from `buildRecordIndex`, which shares the e1RM PR rule with Year in Review, so
// the table and the feed can never disagree.
//
// Progress 2.0 adds a featured latest achievement, improvement indicators and a
// contextual methodology disclosure so the performance data leads the screen.
// =============================================================================
import { icon } from '../ui/icons.js';
import { openManagedModal, closeManagedModal } from '../ui/modal-stack.js';
import { escapeHtml } from '../util.js';
import { formatDayMonthShort } from '../dates.js';
import { resolveExercise } from '../exercises/catalog.js';
import { buildRecordIndex } from '../strength/pr-index.js';
import { recordNavigationData } from './comparability.js';
import { displayWeightString, fromCanonicalWeight } from '../metrics/weight-unit.js';

/** @type {HTMLElement|null} */
let _root = null;
/** @type {HTMLElement|null} */
let _backdrop = null;

/** @param {any[]} rows @param {string} query */
export function filterRecordRows(rows, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return Array.isArray(rows) ? rows.slice() : [];
  return (Array.isArray(rows) ? rows : []).filter((row) =>
    [row?.lift, row?.setupLabel, row?.conventionLabel]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(q)));
}

/** Display an estimated-1RM value in the athlete's unit (stored canonical kg). */
function estimateText(canonicalKg, unit) {
  const value = Number(canonicalKg) || 0;
  return value > 0 ? `${displayWeightString(value, unit)} ${unit}` : `— ${unit}`;
}

function liftDisplay(lift, setupLabel = '', conventionLabel = '') {
  return [String(lift || ''), setupLabel, conventionLabel].filter(Boolean).join(' · ');
}

function recordContextAttrs(record, fallbackDate = '') {
  const nav = recordNavigationData(record, fallbackDate);
  return ` data-record-setup-key="${escapeHtml(nav.setupKey)}" data-record-cohort="${escapeHtml(nav.cohort)}"`
    + (nav.conventionLabel ? ` data-record-convention-label="${escapeHtml(nav.conventionLabel)}"` : '')
    + (nav.date ? ` data-record-date="${escapeHtml(nav.date)}"` : '');
}

function gainText(previousBest, e1rm, unit) {
  const previous = Number(previousBest) || 0;
  const current = Number(e1rm) || 0;
  if (!(previous > 0) || !(current > previous)) return '';
  const display = fromCanonicalWeight(current - previous, unit);
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  return display != null ? `+${Number(display.toFixed(1))} ${unit} · +${pct}%` : '';
}

function featuredHTML(feed, unit) {
  const event = feed[0];
  if (!event) return '';
  const id = resolveExercise(event.lift)?.id || event.lift;
  const gain = gainText(event.previousBest, event.e1rm, unit);
  const title = liftDisplay(event.lift, event.setupLabel, event.conventionLabel);
  return `<button type="button" class="records-featured" data-action="open-analytics" data-context="exercise"
      data-entity="${escapeHtml(id)}" data-entity-name="${escapeHtml(event.lift)}"${recordContextAttrs(event, event.date)} data-record-row
      aria-label="${escapeHtml(`Latest achievement: ${title}, ${estimateText(event.e1rm, unit)} estimated 1RM${gain ? `, ${gain}` : ''}, ${formatDayMonthShort(event.date)}. Open exercise analytics.`)}">
      <span class="records-featured__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" focusable="false"><path d="M7 4h10v3a5 5 0 0 1-10 0V4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 6H4.5v1.5A3.5 3.5 0 0 0 8 11M17 6h2.5v1.5A3.5 3.5 0 0 1 16 11M12 12v4M8.5 20h7M10 16h4l1 4H9l1-4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </span>
      <span class="records-featured__body">
        <span class="records-featured__kicker">Latest achievement · estimated 1RM</span>
        <span class="records-featured__lift">${escapeHtml(title)}</span>
        <strong class="records-featured__value num">${escapeHtml(estimateText(event.e1rm, unit))}</strong>
        <span class="records-featured__meta">${escapeHtml(formatDayMonthShort(event.date))}${gain ? ` · ${escapeHtml(gain)}` : event.previousBest > 0 ? ` · from ${escapeHtml(estimateText(event.previousBest, unit))}` : ' · baseline'}</span>
      </span>
      <span class="records-featured__arrow" aria-hidden="true">›</span>
    </button>`;
}

/** @param {any} model @param {string} unit @param {string} [query] */
export function recordsHTML(model, unit, query = '') {
  const rows = filterRecordRows(model?.rows || [], query);
  const feed = filterRecordRows(model?.feed || [], query);
  const totalPrs = rows.reduce((sum, row) => sum + (Number(row.prCount) || 0), 0);
  const latest = feed[0]?.date || rows.find((row) => row.bestDate)?.bestDate || null;
  const featured = featuredHTML(feed, unit);
  const table = rows.length
    ? `<div class="records-table" role="table" aria-label="All-time best estimated 1RM per lift">
        <div class="records-table__head" role="row">
          <span role="columnheader">Lift</span><span role="columnheader">Best est. 1RM</span><span role="columnheader">Date</span><span role="columnheader">PRs</span>
        </div>
        ${rows.map((row) => {
          const id = resolveExercise(row.lift)?.id || row.lift;
          return `<button type="button" class="records-table__row" role="row" data-action="open-analytics" data-context="exercise" data-entity="${escapeHtml(id)}" data-entity-name="${escapeHtml(row.lift)}"${recordContextAttrs(row, row.bestDate)} data-record-row>
            <span role="cell" class="records-table__name">${escapeHtml(liftDisplay(row.lift, row.setupLabel, row.conventionLabel))}</span>
            <span role="cell" class="records-table__best">${escapeHtml(estimateText(row.bestE1rm, unit))}</span>
            <span role="cell">${row.bestDate ? escapeHtml(formatDayMonthShort(row.bestDate)) : '—'}</span>
            <span role="cell" class="records-table__prs">${row.prCount > 0 ? `<span class="records-table__pr" aria-label="${row.prCount} estimated PR${row.prCount === 1 ? '' : 's'}">★ ${row.prCount}</span>` : '—'}</span>
          </button>`;
        }).join('')}
      </div>`
    : '<p class="all-lifts__empty">No records match.</p>';

  const feedRows = feed.length
    ? feed.map((event) => {
      const id = resolveExercise(event.lift)?.id || event.lift;
      const gain = gainText(event.previousBest, event.e1rm, unit);
      return `<li class="records-feed__row">
        <button type="button" class="records-feed__hit" data-action="open-analytics" data-context="exercise"
          data-entity="${escapeHtml(id)}" data-entity-name="${escapeHtml(event.lift)}"${recordContextAttrs(event, event.date)} data-record-row>
          <span class="records-feed__date">${escapeHtml(formatDayMonthShort(event.date))}</span>
          <span class="records-feed__lift">${escapeHtml(liftDisplay(event.lift, event.setupLabel, event.conventionLabel))}</span>
          <span class="records-feed__value">${escapeHtml(estimateText(event.e1rm, unit))}</span>
          <span class="records-feed__prev">${event.previousBest > 0 ? `from ${escapeHtml(estimateText(event.previousBest, unit))}` : 'baseline'}${gain ? ` · ${escapeHtml(gain)}` : ''}</span>
        </button>
      </li>`;
    }).join('')
    : '<li class="all-lifts__empty">No PR events match.</li>';

  const hero = `<div class="records-hero" role="group" aria-label="Record book summary">
    <div class="records-hero__stat"><span>Estimated PRs</span><strong class="num">${totalPrs}</strong><small>all-time</small></div>
    <div class="records-hero__stat"><span>Lifts tracked</span><strong class="num">${rows.length}</strong><small>with history</small></div>
    <div class="records-hero__stat"><span>Latest record</span><strong class="num">${latest ? escapeHtml(formatDayMonthShort(latest)) : '—'}</strong><small>${feed.length ? 'in PR feed' : 'none yet'}</small></div>
  </div>`;

  return `
    ${hero}
    ${featured}
    <details class="records-method">
      <summary>How records are estimated</summary>
      <p>Estimated 1RM is projected from your best working sets — it is not a tested single. First-ever lifts are baselines and ties never set a PR. Comparisons and all-time bests stay within the same equipment setup and calculation convention: legacy unstamped sets stay separate from setup-stamped sets, mixed-setup sessions are not counted as records, and opening any record shows that record’s own setup and convention (including archived setups) without changing your active setup. Direct achievement records (heaviest working set at each rep target) live in each exercise’s analytics.</p>
    </details>
    <p class="records__section-label">All-time bests · estimated 1RM</p>
    ${table}
    <p class="records__section-label">Estimated 1RM PR feed${model?.feedTotal > model?.feed?.length ? ` · latest ${model.feed.length} of ${model.feedTotal}` : ''}</p>
    <ul class="records-feed">${feedRows}</ul>`;
}

export function closeRecordsSheet() {
  if (!_root && !_backdrop) return;
  _root?.classList.remove('active');
  _backdrop?.classList.remove('active');
  if (_root) closeManagedModal(_root);
  _root?.remove();
  _backdrop?.remove();
  _root = null;
  _backdrop = null;
}

/** @param {any} state */
export function openRecordsSheet(state) {
  closeRecordsSheet();
  const model = buildRecordIndex(state);
  if (!model?.hasData) return false;
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';

  _backdrop = document.createElement('div');
  _backdrop.className = 'all-lifts__backdrop';
  _backdrop.setAttribute('aria-hidden', 'true');
  _root = document.createElement('section');
  _root.className = 'bottom-sheet all-lifts-sheet records-sheet';
  _root.setAttribute('role', 'dialog');
  _root.setAttribute('aria-modal', 'true');
  _root.setAttribute('aria-labelledby', 'recordsTitle');
  _root.dataset.modalCompanion = '.all-lifts__backdrop';
  _root.innerHTML = `
    <div class="all-lifts__head">
      <div>
        <p class="all-lifts__eyebrow">Record book</p>
        <h2 class="all-lifts__title" id="recordsTitle">Records</h2>
      </div>
      <button type="button" class="sheet-close-btn" data-action="close-records" aria-label="Close">${icon('close', { size: 18 })}</button>
    </div>
    <label class="all-lifts__search">
      <span class="sr-only">Search records</span>
      <input type="search" inputmode="search" enterkeyhint="done" id="recordsSearch" placeholder="Search lifts" autocomplete="off">
    </label>
    <div class="records__scroll" id="recordsBody"></div>`;

  document.body.append(_backdrop, _root);
  _root.classList.add('active');
  _backdrop.classList.add('active');
  openManagedModal(_root, { initialFocus: '#recordsSearch', onRequestClose: closeRecordsSheet });

  const body = _root.querySelector('#recordsBody');
  const search = /** @type {HTMLInputElement|null} */ (_root.querySelector('#recordsSearch'));
  const paint = () => { if (body) body.innerHTML = recordsHTML(model, unit, search?.value || ''); };
  paint();
  search?.addEventListener('input', paint);
  _backdrop.addEventListener('click', closeRecordsSheet);
  _root.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target.closest('[data-action="close-records"]')) { closeRecordsSheet(); return; }
    if (target.closest('[data-record-row]')) setTimeout(closeRecordsSheet, 0);
  });
  return true;
}
