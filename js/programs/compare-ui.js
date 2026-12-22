// @ts-check
// =============================================================================
// PROGRAMME COMPARE — UI (js/programs/compare-ui.js)
//
// Two-column decision comparison in Studio typography. Properties with no
// supporting metadata say so honestly instead of inventing a value. Weekly
// muscle volume is projected from the prescription, never presented as logged
// training evidence.
// =============================================================================
import { PROGRAM_CATALOG, CATEGORIES, DIFFICULTY_LABELS } from './catalog.js';
import { buildComparison } from './compare.js';
import { appState, getProgramById } from '../state.js';
import { escapeHtml } from '../util.js';

let _aId = null;

function compareCandidates(query) {
  const q = String(query || '').toLowerCase().trim();
  const custom = Array.isArray(appState?.customPrograms)
    ? appState.customPrograms.filter((p) => p?.id && !p.archived)
    : [];
  const seen = new Set();
  const all = [];
  for (const program of [...custom, ...PROGRAM_CATALOG]) {
    if (!program?.id || seen.has(program.id) || program.id === _aId) continue;
    seen.add(program.id);
    all.push(program);
  }
  return all.filter((program) => {
    if (!q) return true;
    const hay = `${program.name || ''} ${program.category || ''} ${program.subcategory || ''} ${(program.tags || []).join(' ')}`.toLowerCase();
    return hay.includes(q);
  }).slice(0, 60);
}

export function openCompareModal(programAId) {
  if (!programAId) return;
  _aId = programAId;
  openCompareSheet();
}

/** Discover entry point: choose programme A, then B, without needing a row first. */
export function openComparePicker() {
  _aId = null;
  openCompareSheet();
}

function openCompareSheet() {
  const modal = document.getElementById('programCompareModal');
  if (!modal) return;
  const wrap = document.getElementById('compareSearchWrap');
  const input = /** @type {HTMLInputElement|null} */ (document.getElementById('compareSearchInput'));
  if (wrap) wrap.style.display = '';
  if (input) {
    input.value = '';
    input.placeholder = _aId ? 'Pick a program to compare against…' : 'Search programmes…';
  }
  renderComparePicker('');
  modal.classList.add('active');
  setTimeout(() => input?.focus(), 80);
}

export function closeCompareModal() {
  _aId = null;
  document.getElementById('programCompareModal')?.classList.remove('active');
}

export function renderComparePicker(query) {
  const body = document.getElementById('compareBody');
  if (!body) return;
  const list = compareCandidates(query);
  const aName = _aId ? getProgramById(_aId)?.name || 'Programme A' : '';
  body.innerHTML = `
    <p class="studio-compare-intro">${_aId
      ? `Comparing <strong>${escapeHtml(aName)}</strong> against&hellip;`
      : 'Choose the first programme to compare.'}</p>
    <div class="studio-compare-picker">
      ${list.length ? list.map((program) => `
        <button type="button" class="studio-compare-option" data-action="compare-pick" data-program-id="${escapeHtml(program.id)}">
          <span class="studio-compare-option__copy"><strong>${escapeHtml(program.name || 'Plan')}</strong>
            <small>${escapeHtml(CATEGORIES[program.category]?.label || program.category || 'Plan')}${program.difficulty ? ` · ${escapeHtml(DIFFICULTY_LABELS[program.difficulty]?.label || program.difficulty)}` : ''}${program.durationWeeks ? ` · ${program.durationWeeks} wks` : ''}</small></span>
          <span aria-hidden="true">›</span>
        </button>`).join('') : '<p class="studio-detail-note">No programmes match.</p>'}
    </div>`;
}

export function pickCompareB(bId) {
  if (!bId) return;
  // Standalone discovery compare: first tap chooses A, second tap shows A vs B.
  if (!_aId) {
    _aId = bId;
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById('compareSearchInput'));
    if (input) { input.value = ''; input.placeholder = 'Pick a program to compare against…'; }
    renderComparePicker('');
    setTimeout(() => input?.focus(), 60);
    return;
  }
  const wrap = document.getElementById('compareSearchWrap');
  if (wrap) wrap.style.display = 'none';
  renderComparison(_aId, bId);
}

function renderComparison(aId, bId) {
  const body = document.getElementById('compareBody');
  if (!body) return;
  const pa = getProgramById(aId);
  const pb = getProgramById(bId);
  if (!pa || !pb) {
    body.innerHTML = `<p class="studio-detail-note">That programme could not be compared.</p>`;
    return;
  }
  const cmp = buildComparison(pa, pb);
  const diffLabel = (d) => DIFFICULTY_LABELS[d]?.label || d || '—';
  const fmtCell = (row, value) => row.label === 'Level' ? diffLabel(value) : value;

  const statRows = cmp.rows.map((row) => `
    <div class="studio-compare-row${row.wide ? ' studio-compare-row--wide' : ''}">
      <div class="studio-compare-row__label">${escapeHtml(row.label)}</div>
      <div class="studio-compare-row__value"><span class="studio-compare-col studio-compare-col--a">${escapeHtml(String(fmtCell(row, row.a)))}</span></div>
      <div class="studio-compare-row__value"><span class="studio-compare-col studio-compare-col--b">${escapeHtml(String(fmtCell(row, row.b)))}</span></div>
    </div>
  `).join('');

  const pct = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
  const bar = (v, variant) => `
    <div class="studio-compare-bar">
      <span class="studio-compare-bar__track"><i class="studio-compare-bar__fill studio-compare-bar__fill--${variant}" style="width:${pct(v)}%"></i></span>
      <span class="studio-compare-bar__value">${pct(v)}%</span>
    </div>`;
  const metricRows = cmp.metrics.map((m) => `
    <div class="studio-compare-focus" role="group"
         aria-label="${escapeHtml(`${m.label}: ${cmp.a.name} ${pct(m.a)}%, ${cmp.b.name} ${pct(m.b)}%`)}">
      <div class="studio-compare-focus__label">${escapeHtml(m.label)}</div>
      <div class="studio-compare-focus__bars">
        <div>${bar(m.a, 'a')}</div>
        <div>${bar(m.b, 'b')}</div>
      </div>
    </div>
  `).join('');

  body.innerHTML = `
    <div class="studio-compare">
      <div class="studio-compare-head">
        <div class="studio-compare-head__label">Property</div>
        <div class="studio-compare-head__name studio-compare-col--a">${escapeHtml(cmp.a.name)}</div>
        <div class="studio-compare-head__name studio-compare-col--b">${escapeHtml(cmp.b.name)}</div>
      </div>
      ${statRows}
      ${metricRows ? `<div class="studio-compare-section-label">Training focus</div>${metricRows}` : ''}
      <p class="studio-detail-note">Unavailable properties are shown as —. Weekly muscle volume and exercise selection are projected from the programme prescription, not completed training evidence.</p>
      <button type="button" class="studio-btn studio-btn--quiet studio-compare-reset" data-action="compare-reset">← Compare a different programme</button>
    </div>`;
}

export function handleCompareSearch(query) {
  renderComparePicker(query);
}
