// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — production Today + nine-area Analytics renderer
// -----------------------------------------------------------------------------
// Reversible experience: rendered only when the additive device-local flag
// settings.ui.dashboard.experience === 'next'. Classic Home/Analytics remain
// untouched and are restored losslessly when the flag is switched back.
//
// All numbers come from the read-only production model (js/dashboard/), which
// composes canonical owners. This module owns DOM rendering and ephemeral
// interaction state only; it never writes training data.
// =============================================================================
import { appState, saveStateToLocalStorage } from '../state.js';
import { icon } from '../ui/icons.js';
import { anatomyFigureHTML } from '../analytics/anatomy.js';
import { escapeHtml as esc } from '../util.js';
import { todayKey } from '../dates.js';
import { showToast } from '../toast.js';
import { normalizeUi, normalizeDashboardUi } from '../ui/customize.js';
import { MAX_STRENGTH_GOALS, inspectLegacyPrGoals, normalizeStrengthGoals } from './persistence-contract.js';
import {
  exportDashboardTransfer, importDashboardTransfer, applyDashboardTransfer, rollbackDashboardTransfer,
} from './layout-transfer.js';
import { setDashboardMode, buildProductionDashboard, isNextDashboard, DASHBOARD_AREAS } from './state.js';

const SHEET_ID = 'dshDialog';
/** @type {any} */
const state = {
  area: 'overview',
  range: '30d',
  anchorOffset: 0,
  exercise: '',
  muscle: '',
  recoveryMetric: 'sleepHours',
  chartSeries: new Map(),
  chartPoint: new Map(),
  compare: new Map(),
  dialog: null,
  lastContext: null,
  preserveAreaOnce: false,
  transferPayload: '',
  transferStatus: '',
  transferError: false,
  strengthRepTarget: 'all',
};
let classicHomeMarkup = '';
let classicAnalyticsMarkup = '';
let capturedClassic = false;
let dialogHistoryEntry = false;
let bound = false;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function shortDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  const [, m, d] = String(iso).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}
function longDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${d} ${MONTHS_LONG[m - 1]} ${y}`;
}
function datesLabel(point) {
  if (!point) return '—';
  if (point.startISO && point.endISO) {
    return point.startISO === point.endISO
      ? longDate(point.startISO)
      : `${longDate(point.startISO)} – ${longDate(point.endISO)}`;
  }
  return point.fullLabel || point.label || '—';
}
function formatNumber(value, decimals = 0) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-AU', { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}
function svgIcon(name, size = 20) { return icon(name, { size }); }

function captureClassic() {
  if (typeof document === 'undefined') return;
  const home = document.getElementById('view-home');
  const analytics = document.getElementById('view-analytics');
  if (home && home.dataset.dshNext !== '1') classicHomeMarkup = home.innerHTML;
  if (analytics && analytics.dataset.dshNext !== '1') classicAnalyticsMarkup = analytics.innerHTML;
  capturedClassic = !!(home || analytics);
}
function restoreClassicMarkup() {
  if (!capturedClassic) return;
  const home = document.getElementById('view-home');
  const analytics = document.getElementById('view-analytics');
  if (home && home.dataset.dshNext === '1') { home.innerHTML = classicHomeMarkup; delete home.dataset.dshNext; }
  if (analytics && analytics.dataset.dshNext === '1') { analytics.innerHTML = classicAnalyticsMarkup; delete analytics.dataset.dshNext; }
  document.querySelectorAll(`#${SHEET_ID}`).forEach((node) => node.remove());
}

/* ── Artwork + readiness helpers ───────────────────────────────────────────── */
function activityArt(topic = 'strength') {
  const key = ['strength', 'running', 'cycling', 'conditioning', 'recovery', 'enduro'].includes(topic) ? topic : 'strength';
  const labels = {
    strength: 'Strength workout illustration', running: 'Running workout illustration', cycling: 'Cycling workout illustration',
    conditioning: 'Conditioning workout illustration', recovery: 'Recovery illustration', enduro: 'Motorsport illustration',
  };
  let art = '';
  if (key === 'strength') {
    art = `<ellipse cx="244" cy="112" rx="104" ry="72" fill="var(--accent-subtle)"/>
      <path d="M24 196h312" stroke="currentColor" stroke-width="3" opacity=".25"/>
      <g transform="rotate(-10 220 112)">
        <rect x="54" y="103" width="270" height="16" rx="8" fill="currentColor" opacity=".8"/>
        <rect x="72" y="96" width="20" height="30" rx="5" fill="var(--accent)"/>
        <rect x="96" y="78" width="30" height="66" rx="10" fill="var(--accent)"/>
        <rect x="130" y="88" width="18" height="46" rx="7" fill="var(--accent-pressed)"/>
        <rect x="256" y="88" width="18" height="46" rx="7" fill="var(--accent-pressed)"/>
        <rect x="280" y="78" width="30" height="66" rx="10" fill="var(--accent)"/>
        <rect x="314" y="96" width="20" height="30" rx="5" fill="var(--accent)"/>
      </g>`;
  } else if (key === 'running') {
    art = `<circle cx="286" cy="60" r="36" fill="currentColor" opacity=".2"/>
      <path d="M-20 220C80 120 160 114 220 150S330 150 400 84" fill="none" stroke="currentColor" stroke-width="42" opacity=".14"/>
      <g transform="translate(196 88)" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="24" cy="10" r="7" fill="currentColor" stroke="none"/>
        <path d="M20 22l-8 28 14 10-6 24M12 50l20-12 14 12M32 40l14-18M8 28l-10 14M42 24l12 6"/>
      </g>`;
  } else if (key === 'cycling') {
    art = `<circle cx="210" cy="52" r="30" fill="currentColor" opacity=".18"/>
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="92" cy="150" r="42" stroke-width="6"/><circle cx="266" cy="150" r="42" stroke-width="6"/>
        <path d="M92 150l52-68h62l24 68M144 82l36 68h86" stroke-width="7" opacity=".85"/>
        <circle cx="180" cy="150" r="10" fill="currentColor"/>
      </g>`;
  } else if (key === 'conditioning') {
    art = `<circle cx="116" cy="146" r="42" fill="currentColor" opacity=".18"/>
      <circle cx="258" cy="164" r="28" fill="var(--accent)" opacity=".65"/>
      <path d="M24 190h312" stroke="currentColor" stroke-width="4" opacity=".25"/>
      <g stroke="currentColor" stroke-width="6" stroke-linecap="round" opacity=".8"><path d="M24 84h48M24 108h66M24 132h34M292 70h36"/></g>`;
  } else if (key === 'enduro') {
    art = `<circle cx="290" cy="58" r="30" fill="currentColor" opacity=".2"/>
      <path d="M-10 192h380" stroke="currentColor" stroke-width="5" opacity=".25"/>
      <g transform="translate(70 70)" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round">
        <circle cx="64" cy="90" r="40"/><circle cx="64" cy="90" r="12" fill="currentColor"/>
        <path d="M100 90l34-34h44l22 34M164 56l-8-20h-26" stroke="var(--accent)"/>
      </g>`;
  } else {
    art = `<path d="M232 58a56 56 0 1 0 48 86 48 48 0 0 1-48-86z" fill="currentColor" opacity=".24"/>
      <path d="M24 190h312" stroke="currentColor" stroke-width="4" opacity=".2"/>
      <g fill="var(--accent)" opacity=".75"><circle cx="92" cy="56" r="3"/><circle cx="146" cy="36" r="2"/><circle cx="184" cy="72" r="2.5"/></g>`;
  }
  return `<svg class="dsh-art" viewBox="0 0 360 220" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(labels[key])}" data-art-topic="${key}">${art}</svg>`;
}

function readinessRing(readiness) {
  const score = readiness.score;
  const active = score != null ? Math.round((Math.max(0, Math.min(100, Number(score))) / 100) * 60) : 0;
  const ticks = Array.from({ length: 60 }, (_, index) => {
    const rotation = (-140 + (index * 280) / 59).toFixed(2);
    return `<path transform="rotate(${rotation} 70 70)" d="M70 7V18" stroke="${index < active ? 'var(--accent)' : 'var(--divider)'}" stroke-width="3.2"/>`;
  }).join('');
  let statusText = readiness.status || '';
  if (readiness.baselineBuilding) statusText = 'Baseline';
  else if (/not up to date/i.test(statusText)) statusText = 'Stale';
  else if (/limited/i.test(statusText)) statusText = 'Limited';
  else if (!score && !statusText) statusText = 'No signal';
  const aria = score != null ? `${score} out of 100. ${readiness.status}. ${readiness.confidence} confidence.` : `${statusText || 'No readiness score'}.`;
  return `<div class="dsh-ring"><svg viewBox="0 0 140 140" role="img" aria-label="${esc(aria)}">${ticks}<text x="70" y="83" text-anchor="middle" font-size="47" font-weight="700" fill="var(--text)">${score != null ? esc(score) : '—'}</text><text x="70" y="106" text-anchor="middle" font-size="${statusText.length > 8 ? 10.5 : 15}" font-weight="600" fill="${score != null ? 'var(--accent)' : 'var(--text-3)'}">${esc(statusText)}</text></svg></div>`;
}

function shortOutcomeLabel(outcome) {
  if (outcome === 'Completed') return 'Done';
  if (outcome === 'Recorded') return 'Rec';
  if (outcome === 'Planned') return 'Plan';
  return outcome || '';
}

function primaryActionButton(decision, today) {
  if (today.activeResume?.active) {
    return `<button type="button" class="dsh-cta" data-action="start-today-workout">Resume workout ${svgIcon('arrow-right')}</button>`;
  }
  const action = decision.primary?.action || 'switch-tab';
  const day = decision.primary?.day ? ` data-day="${esc(decision.primary.day)}"` : '';
  const target = decision.primary?.target ? ` data-target="${esc(decision.primary.target)}"` : '';
  const label = decision.primary?.label || 'Start workout';
  return `<button type="button" class="dsh-cta" data-action="${esc(action)}"${day}${target}>${esc(label)} ${svgIcon('arrow-right')}</button>`;
}

const TODAY_CARD_CATALOG = Object.freeze([
  { id: 'brief', label: 'Training Brief', note: 'Pinned beside Today · show/hide only', pinned: true },
  { id: 'readiness', label: 'Readiness & 28-day baseline', note: 'Today compared with your usual range' },
  { id: 'weekStrip', label: 'Last 7 completed days', note: 'Recorded, planned, missed and rest days' },
  { id: 'indicators', label: 'Performance indicators', note: 'Your configurable indicator cards' },
  { id: 'upcoming', label: 'Upcoming training', note: 'Next planned session and programme target' },
  { id: 'context', label: 'Recovery & load context', note: 'Readiness source and hybrid balance' },
]);
const TODAY_CARD_IDS = TODAY_CARD_CATALOG.map((entry) => entry.id);
const TODAY_CARD_BY_ID = new Map(TODAY_CARD_CATALOG.map((entry) => [entry.id, entry]));

function todayCardPrefs() {
  const dashboard = normalizeDashboardUi(appState.settings?.ui?.dashboard);
  const stored = dashboard?.cards?.order || [];
  const order = ['brief'];
  for (const id of stored) {
    if (id !== 'brief' && TODAY_CARD_BY_ID.has(id) && !order.includes(id)) order.push(id);
  }
  for (const id of TODAY_CARD_IDS) if (!order.includes(id)) order.push(id);
  const hidden = new Set((dashboard?.cards?.hidden || []).filter((id) => TODAY_CARD_BY_ID.has(id)));
  return { order, hidden };
}

function renderToday(stateObj, model) {
  const today = model.today;
  const brief = today.brief;
  const readiness = today.readiness;
  const dashboard = /** @type {any} */ (normalizeDashboardUi(stateObj.settings?.ui?.dashboard)) || {};
  const prefs = dashboard.presentation || {};
  const todayStyle = prefs.todayStyle || 'performance';
  const artworkOn = prefs.artwork !== false;
  const navFive = prefs.nav !== 'four';
  const decision = today.decision;
  const showArt = artworkOn && todayStyle !== 'overview';
  const facts = (brief.reasons || []).slice(0, 3).map((reason) => `<span class="dsh-fact"><b>${esc(reason.label)}</b> ${esc(reason.value)}</span>`).join('');
  const next = brief.programmeTarget?.nextSession;
  const programme = [brief.programmeTarget?.programName, brief.programmeTarget?.weekLabel, brief.programmeTarget?.phaseLabel].filter(Boolean).join(' · ');
  const baselineRows = (readiness.baselineRows || []).map((row) => `<div class="dsh-signal-row" role="row">
      <span role="rowheader">${esc(row.label)}</span><strong role="cell">${esc(row.todayText || '—')}</strong><span role="cell" class="dsh-muted">${esc(row.baselineText || '—')}</span>
    </div>`).join('');
  const days = (today.last7.days || []).map((day) => {
    const recorded = (day.sessions || []).length > 0;
    const outcome = day.outcomeLabel || (recorded ? 'Recorded' : (day.pendingItems?.length ? 'Planned' : 'Rest'));
    const title = recorded ? day.sessions[0].title : (day.pendingItems?.[0]?.title || (outcome === 'Rest' ? 'Rest' : 'Planned'));
    const mod = day.modality || (recorded ? day.sessions[0].category : 'rest');
    const iconName = mod === 'running' ? 'run' : mod === 'walking' ? 'walk' : mod === 'conditioning' ? 'activity' : mod === 'motorised' ? 'mountain' : mod === 'rest' ? 'moon' : 'dumbbell';
    return `<button type="button" class="dsh-day${day.dateISO === todayKey() ? ' is-today' : ''}${outcome === 'Missed' ? ' is-missed' : ''}" data-dsh-action="day" data-date="${esc(day.dateISO)}" aria-label="${esc(`${day.weekday} ${day.dayNumber} ${day.monthShort}: ${outcome}. ${title}`)}">
      <span class="dsh-day__name">${esc(day.weekday)} <b>${esc(day.dayNumber)}</b></span>
      <span class="dsh-day__icon">${svgIcon(iconName, 18)}</span>
      <span class="dsh-day__title">${esc(title)}</span>
      <span class="dsh-day__meta">${day.minutes ? `${Math.round(day.minutes)}m` : ''}</span>
      <span class="dsh-day__state" title="${esc(outcome)}">${esc(shortOutcomeLabel(outcome))}</span>
    </button>`;
  }).join('');
  const metrics = today.metrics || [];
  const indicators = metrics.map((metric) => {
    const area = metric.kind === 'load' ? 'load' : metric.kind === 'running' ? 'running' : metric.kind === 'conditioning' ? 'conditioning'
      : metric.kind === 'bodyweight' ? 'body' : metric.kind === 'recovery' ? 'recovery' : metric.kind === 'motorsport' ? 'motorsport' : 'strength';
    return `<button type="button" class="dsh-panel dsh-indicator" data-dsh-action="open-area" data-area="${esc(area)}">
      <span class="dsh-eyebrow">${esc(metric.label)}</span>
      <strong>${esc(metric.valueText)}${metric.unit ? ` <small>${esc(metric.unit)}</small>` : ''}</strong>
      <span class="dsh-muted">${esc(metric.sub || metric.detail || '')}</span>
    </button>`;
  }).join('');
  const resume = today.activeResume?.active ? `<div class="dsh-banner"><b>${esc(today.activeResume.title)}</b> — ${esc(today.activeResume.detail || 'Resume where you left off.')}</div>` : '';
  const reduced = today.trainingMode?.reduced ? `<div class="dsh-banner dsh-banner--warn"><b>${esc(today.trainingMode.label)}.</b> ${esc(today.trainingMode.note)}</div>` : '';
  const balance = today.hybridBalance?.balance || null;
  const balanceText = balance?.hasData
    ? `Strength ${esc(Math.round(Number(balance.strengthSharePct) || 0))}% · Endurance ${esc(Math.round(Number(balance.enduranceSharePct) || 0))}%`
    : 'No rated balance in the last 7 completed days';
  const cards = todayCardPrefs();
  const isVisible = (id) => !cards.hidden.has(id);
  const cardHtml = {
    brief: `<section class="dsh-panel dsh-brief" data-dsh-card="brief" aria-labelledby="dshBriefTitle">
        <div class="dsh-row"><div><div class="dsh-eyebrow">Training Brief</div><h2 id="dshBriefTitle">${esc(brief.title)}</h2></div><button type="button" class="dsh-link" data-dsh-action="why">Why this brief ↗</button></div>
        <p>${esc(brief.summary)}</p>
        ${facts ? `<div class="dsh-facts">${facts}</div>` : ''}
        <p class="dsh-meta">${esc(programme)}${next ? ` · Next: ${esc(next.title)} · ${esc(shortDate(next.dateISO))}` : ''}</p>
        <div class="dsh-actions"><button type="button" class="dsh-ghost" data-action="switch-tab" data-target="program">Programme</button><button type="button" class="dsh-ghost" data-action="open-settings" data-page="training.reminders">Reminders</button></div>
      </section>`,
    readiness: `<section class="dsh-panel" data-dsh-card="readiness" aria-labelledby="dshReadyTitle">
        <div class="dsh-row"><div><h2 id="dshReadyTitle">Readiness</h2><p class="dsh-muted dsh-small">${esc(readiness.freshnessShort || '')}</p></div><button type="button" class="dsh-link" data-dsh-action="readiness">${readiness.hasScore ? `Why ${esc(readiness.score)}?` : 'Why this read?'} ↗</button></div>
        <div class="dsh-ready">${readinessRing(readiness)}<div class="dsh-signals" role="table" aria-label="Recovery signals today compared with 28-day baseline">
          <div class="dsh-signal-head"><span>Today</span><span>28-day baseline</span></div>${baselineRows}
        </div></div>
        ${!readiness.hasScore && !readiness.baselineBuilding ? '<p class="dsh-muted dsh-small">No recent reading — missing stays missing, never scored as poor recovery.</p>' : ''}
      </section>`,
    weekStrip: `<section class="dsh-panel" data-dsh-card="weekStrip" aria-labelledby="dshStripTitle">
        <div class="dsh-row"><h2 id="dshStripTitle">Last 7 completed days</h2><button type="button" class="dsh-link" data-action="open-activities">View in History →</button></div>
        <div class="dsh-strip">${days}</div>
        <p class="dsh-muted dsh-small">Missing RPE stays effort-unknown; planned and missed days are never shown as completed.</p>
      </section>`,
    indicators: `<section class="dsh-card--indicators" data-dsh-card="indicators" aria-label="Performance indicators">
        ${indicators ? `<div class="dsh-indicators">${indicators}</div>` : `<div class="dsh-panel dsh-empty"><strong>No performance indicators selected</strong>Choose, reorder or hide indicators in Personalise. Training data is never deleted. <button type="button" class="dsh-link" data-dsh-action="open-customise">Personalise</button></div>`}
      </section>`,
    upcoming: `<section class="dsh-panel" data-dsh-card="upcoming"><div class="dsh-eyebrow">Upcoming</div><h3>${next ? `${esc(next.title)} · ${esc(shortDate(next.dateISO))}` : 'No next session scheduled'}</h3><p class="dsh-muted">${esc(programme || 'No active plan')}</p></section>`,
    context: `<section class="dsh-panel" data-dsh-card="context"><div class="dsh-eyebrow">Recovery &amp; load context</div><h3>${balanceText}</h3><p class="dsh-muted">${esc(today.readiness?.sourceSummary || 'Local wellness check-ins')}</p></section>`,
  };
  const briefVisible = isVisible('brief');
  const orderedCards = cards.order.filter((id) => id !== 'brief' && isVisible(id)).map((id) => cardHtml[id]).join('');
  return `<div class="dsh dsh-home" data-today-style="${esc(todayStyle)}" data-artwork="${artworkOn ? 'on' : 'off'}">
    <header class="dsh-header">
      <div><div class="dsh-eyebrow">${esc(today.dateLabel || todayKey())}</div><h1>${esc(model.today.greeting || 'Today')}</h1></div>
      <div class="dsh-header__actions">
        ${navFive ? '' : `<button type="button" class="dsh-iconbtn" data-action="open-activities" aria-label="History">${svgIcon('history')}</button>`}
        <button type="button" class="dsh-iconbtn" data-dsh-action="open-customise" aria-label="Personalise dashboard">${svgIcon('sliders')}</button>
        <button type="button" class="dsh-iconbtn" data-action="open-settings" aria-label="Open Settings">${svgIcon('gear')}</button>
      </div>
    </header>
    ${resume}${reduced}
    <div class="dsh-home-grid${briefVisible ? '' : ' no-brief'}">
      <section class="dsh-hero${showArt ? ' has-art' : ''} dsh-hero--${esc(todayStyle)}" aria-labelledby="dshHeroTitle">
        ${showArt ? activityArt(today.artworkTopic) : ''}
        <div class="dsh-hero__copy">
          <div class="dsh-pill">${svgIcon('dumbbell', 16)}<span>${esc(decision.state === 'rest' ? 'Recovery day' : today.activeResume?.active ? 'Workout in progress' : 'Today’s workout')}</span></div>
          <h2 id="dshHeroTitle">${esc(decision.title || 'Today')}</h2>
          <p>${esc(decision.subtitle || decision.guidance || '')}</p>
          ${todayStyle === 'athletic' ? `<div class="dsh-hero__stats"><span><b>${readiness.hasScore ? readiness.score : '—'}</b> Readiness</span><span><b>${esc(programme.split(' · ').pop() || '—')}</b> Phase</span></div>` : ''}
          <div class="dsh-hero__actions">${primaryActionButton(decision, today)}</div>
        </div>
      </section>
      ${briefVisible ? cardHtml.brief : ''}
    </div>
    <div class="dsh-cards-grid">${orderedCards}</div>
  </div>`;
}

/* ── Analytics rendering ───────────────────────────────────────────────────── */
function formatMetricSummary(value, series) {
  if (value == null) return '—';
  if (series?.format === 'minutes') return `${formatNumber(value, 1)} min`;
  if (series?.format === 'distance') return `${formatNumber(value, 1)} ${series.unit || 'km'}`;
  return `${formatNumber(value, 2)}${series?.unit ? ` ${series.unit}` : ''}`;
}

function chartField(point, field) {
  if (!point) return null;
  const raw = point[field];
  return raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw);
}
function chartDisplay(point, field) {
  if (!point) return '—';
  if (field === 'value') return point.display ?? '—';
  if (field === 'value2') return point.display2 ?? '—';
  if (field === 'value3') return point.display3 ?? '—';
  return '—';
}
function seriesField(series, index) { return series?.field || (index === 0 ? 'value' : index === 1 ? 'value2' : 'value3'); }
function renderChartSvg(chart, activeIndex, compare) {
  const series = chart.series || [];
  const active = series[activeIndex] || series[0] || { label: chart.title, field: 'value' };
  const field = seriesField(active, activeIndex);
  const points = chart.points || [];
  const prev = chart.previous?.points || [];
  const overlaySeries = activeIndex === 0 ? series.find((entry, index) => index > 0 && entry.axis === 'primary') : null;
  const overlayField = overlaySeries ? seriesField(overlaySeries, series.indexOf(overlaySeries)) : null;
  const primary = points.map((p) => chartField(p, field));
  const secondary = overlayField ? points.map((p) => chartField(p, overlayField)) : points.map(() => null);
  const previous = compare && chart.previous ? points.map((_, i) => chartField(prev[i], field)) : points.map(() => null);
  const all = [...primary, ...secondary, ...previous].filter((v) => v != null);
  if (!points.length || !all.length) return `<div class="dsh-empty"><strong>${esc(chart.emptyHeadline || 'No data in this range')}</strong></div>`;
  const W = 640; const H = 240; const left = 56; const right = 18; const top = 22; const bottom = 40;
  const plotW = W - left - right; const plotH = H - top - bottom;
  let min = Math.min(...all); let max = Math.max(...all);
  if (min === max) { const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1; min -= pad; max += pad; }
  const pad = (max - min) * 0.12; min -= pad; max += pad;
  const xAt = (i) => points.length === 1 ? left + plotW / 2 : left + (i * plotW) / (points.length - 1);
  const yAt = (v) => Math.max(top + 18, Math.min(top + plotH - 18, top + plotH - ((v - min) / (max - min)) * plotH));
  const ticks = Array.from({ length: 4 }, (_, i) => min + ((max - min) * i) / 3);
  const grid = ticks.map((tick) => `<line x1="${left}" y1="${yAt(tick).toFixed(1)}" x2="${W - right}" y2="${yAt(tick).toFixed(1)}" class="dsh-grid-line"/><text x="${left - 8}" y="${(yAt(tick) + 4).toFixed(1)}" text-anchor="end" class="dsh-tick">${esc(formatNumber(tick, 1))}</text>`).join('');
  const pathFor = (values, cls, attrs = '') => {
    const segments = []; let current = [];
    values.forEach((value, index) => {
      if (value == null) { if (current.length) segments.push(current); current = []; }
      else current.push([xAt(index), yAt(value)]);
    });
    if (current.length) segments.push(current);
    return segments.map((segment) => segment.length === 1
      ? `<circle cx="${segment[0][0].toFixed(1)}" cy="${segment[0][1].toFixed(1)}" r="4" class="dsh-dot ${cls}" ${attrs}/>`
      : `<path d="M${segment.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')}" class="dsh-line ${cls}" ${attrs}/>`).join('');
  };
  const dots = (values, cls, attrs = '') => values.map((value, index) => value == null ? '' : `<circle cx="${xAt(index).toFixed(1)}" cy="${yAt(value).toFixed(1)}" r="3" class="dsh-dot ${cls}" ${attrs}/>`).join('');
  const selected = Number.isInteger(state.chartPoint.get(chart.id)) ? state.chartPoint.get(chart.id) : points.length - 1;
  const labelIdx = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  const xLabels = labelIdx.map((i) => `<text x="${xAt(i).toFixed(1)}" y="${H - 14}" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}" class="dsh-tick">${esc(points[i].label || '')}</text>`).join('');
  const gapMarks = primary.map((v, i) => v == null ? `<line x1="${xAt(i).toFixed(1)}" y1="${top}" x2="${xAt(i).toFixed(1)}" y2="${top + plotH}" class="dsh-gap-line"/>` : '').join('');
  return `<svg class="dsh-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${chart.title}. ${active.label}. ${chart.previous ? 'Solid current period and dashed previous period.' : ''} Use point buttons for exact values.`)}" data-dsh-chart="${esc(chart.id)}">
    ${grid}
    <line x1="${left}" y1="${top}" x2="${left}" y2="${top + plotH}" class="dsh-axis"/><line x1="${left}" y1="${top + plotH}" x2="${W - right}" y2="${top + plotH}" class="dsh-axis"/>
    ${overlaySeries ? pathFor(secondary, 'dsh-line--overlay', 'data-series="overlay"') : ''}
    ${pathFor(primary, 'dsh-line--primary', 'data-series="primary"')}${dots(primary, 'dsh-dot--primary')}
    ${chart.previous && compare ? pathFor(previous, 'dsh-line--previous', 'data-series="previous"') + dots(previous, 'dsh-dot--previous') : ''}
    ${gapMarks}${xLabels}
  </svg>`;
}

function chartReadout(chart, activeIndex, compare) {
  const points = chart.points || [];
  const index = Number.isInteger(state.chartPoint.get(chart.id)) ? state.chartPoint.get(chart.id) : points.length - 1;
  const point = points[index] || null;
  const series = chart.series || [];
  const active = series[activeIndex] || series[0] || { label: chart.title, field: 'value' };
  const field = seriesField(active, activeIndex);
  const previousPoint = chart.previous?.points?.[index] || null;
  const currentValue = point ? chartField(point, field) : null;
  const previousValue = previousPoint ? chartField(previousPoint, field) : null;
  const delta = currentValue != null && previousValue != null ? currentValue - previousValue : null;
  const allowPct = active.format !== 'percent' && active.format !== 'signed' && chart.id !== 'load-form' && previousValue > 0;
  const deltaText = delta == null ? (previousValue == null ? 'No previous value' : '—') : delta === 0 ? 'No change' : `${delta > 0 ? '+' : '−'}${esc(formatNumber(Math.abs(delta), 2))}${allowPct ? ` (${delta > 0 ? '+' : '−'}${esc(formatNumber(Math.abs((delta / previousValue) * 100), 1))}%)` : ''}`;
  const extra = series.filter((_, i) => i !== activeIndex).map((entry) => {
    const f = seriesField(entry, series.indexOf(entry));
    return `<span><small>${esc(entry.label)}</small> <b>${esc(point ? chartDisplay(point, f) : '—')}</b></span>`;
  }).join('');
  return `<div class="dsh-readout" data-dsh-readout data-chart="${esc(chart.id)}">
    <div class="dsh-readout__head"><small>Selected period</small><b>${esc(datesLabel(point))}</b></div>
    <strong class="dsh-readout__value">${esc(point ? (currentValue == null ? '— (gap, not zero)' : chartDisplay(point, field)) : '—')}</strong>
    <span class="dsh-muted dsh-small">${esc(active.label || chart.title)}${active.unit ? ` · ${esc(active.unit)}` : ''}</span>
    ${extra ? `<div class="dsh-readout__extra">${extra}</div>` : ''}
    ${chart.previous && compare ? `<div class="dsh-compare">
      <div><small>Previous period</small><b>${esc(previousPoint ? datesLabel(previousPoint) : chart.previous.label || '—')}</b></div>
      <div><small>Current</small><b>${esc(currentValue == null ? '—' : chartDisplay(point, field))}</b></div>
      <div><small>Previous</small><b>${esc(previousValue == null ? '—' : chartDisplay(previousPoint, field))}</b></div>
      <div><small>Change</small><b>${esc(deltaText)}</b></div>
    </div>` : ''}
  </div>`;
}

function chartTableRows(chart, activeIndex) {
  const series = chart.series || [];
  const active = series[activeIndex] || series[0] || { field: 'value' };
  const field = seriesField(active, activeIndex);
  const points = chart.points || [];
  const prev = chart.previous?.points || [];
  return points.map((point, index) => {
    const previous = prev[index] || null;
    const cur = chartField(point, field);
    const prevV = chartField(previous, field);
    const delta = cur != null && prevV != null ? cur - prevV : null;
    const cells = series.map((entry) => {
      const f = seriesField(entry, series.indexOf(entry));
      return `<td>${esc(chartField(point, f) == null ? '—' : chartDisplay(point, f))}</td>`;
    }).join('');
    return `<tr><td>${esc(datesLabel(point))}${previous ? `<br><small>vs ${esc(datesLabel(previous))}</small>` : ''}</td>${cells}<td>${esc(prevV == null ? '—' : chartDisplay(previous, field))}</td><td>${esc(delta == null ? '—' : `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta), 2)}`)}</td></tr>`;
  }).join('');
}

function renderChart(chart) {
  const series = chart.series || [];
  const stored = state.chartSeries.get(chart.id);
  const activeIndex = Number.isInteger(stored) && stored >= 0 && stored < series.length ? stored : 0;
  const compare = state.compare.get(chart.id) !== false;
  const points = chart.points || [];
  const selected = Number.isInteger(state.chartPoint.get(chart.id)) && state.chartPoint.get(chart.id) >= 0 && state.chartPoint.get(chart.id) < points.length
    ? state.chartPoint.get(chart.id) : Math.max(0, points.length - 1);
  const seriesButtons = series.map((entry, index) => `<button type="button" class="dsh-chip${index === activeIndex ? ' is-active' : ''}" data-dsh-action="series" data-chart="${esc(chart.id)}" data-index="${index}" aria-pressed="${index === activeIndex}">${esc(entry.label)}</button>`).join('');
  const xButtons = points.map((point, index) => `<button type="button" class="dsh-xbtn${index === selected ? ' is-active' : ''}" data-dsh-action="point" data-chart="${esc(chart.id)}" data-index="${index}" aria-pressed="${index === selected}">${esc(point.label || index + 1)}</button>`).join('');
  const legend = `<span class="dsh-legend-item"><i class="dsh-swatch"></i>${esc(series[activeIndex]?.label || chart.title)}</span>${chart.previous ? `<span class="dsh-legend-item${chart.previous.hasData && compare ? '' : ' is-muted'}"><i class="dsh-swatch dsh-swatch--dashed"></i>Previous period${chart.previous.label ? ` · ${esc(chart.previous.label)}` : ''}${chart.previous.hasData ? '' : ' · no data'}</span>` : ''}${chart.gaps ? `<span class="dsh-legend-item dsh-muted">${chart.gaps} gap${chart.gaps === 1 ? '' : 's'}</span>` : ''}`;
  const head = `<tr><th>Period</th>${series.map((entry) => `<th>${esc(entry.label)}</th>`).join('')}<th>Previous</th><th>Change</th></tr>`;
  return `<article class="dsh-panel dsh-chart" data-dsh-chart-wrap="${esc(chart.id)}">
    <h3 class="dsh-chart-title">${esc(chart.title)}</h3>
    <div class="dsh-actions dsh-chart-actions">
      ${chart.previous ? `<button type="button" class="dsh-chip${compare ? ' is-active' : ''}" data-dsh-action="compare" data-chart="${esc(chart.id)}" aria-pressed="${compare}">${compare ? 'Compare previous ✓' : 'Compare previous'}</button>` : ''}
      <button type="button" class="dsh-chip" data-dsh-action="drilldown" data-chart="${esc(chart.id)}">Open period detail</button>
    </div>
    <p class="dsh-muted dsh-small dsh-chart-desc">${esc(chart.description || '')}</p>
    <div class="dsh-chips dsh-chart-series" role="group" aria-label="Select metric">${seriesButtons}</div>
    <div class="dsh-legend dsh-chart-legend" aria-label="Legend">${legend}</div>
    <div class="dsh-chart-stage">${renderChartSvg(chart, activeIndex, compare)}</div>
    <div class="dsh-xstrip dsh-chart-x" role="group" aria-label="Data points">${xButtons}</div>
    ${chartReadout(chart, activeIndex, compare)}
    <details class="dsh-details dsh-chart-details"><summary>All values, previous-period table &amp; method</summary><div class="dsh-scroll-x"><table class="dsh-table"><thead>${head}</thead><tbody>${chartTableRows(chart, activeIndex)}</tbody></table></div></details>
  </article>`;
}

function muscleMapHtml(map) {
  if (!map || !map.rows?.length) return `<section class="dsh-panel"><h3>Muscle map</h3><div class="dsh-empty"><strong>No strength working sets in this range</strong></div></section>`;
  const selected = map.selected || map.rows.find((row) => row.id === map.selectedId) || map.rows[0];
  const figure = (view) => anatomyFigureHTML({
    view, intensities: (view === 'front' ? map.frontIntensities : map.backIntensities) || {},
    labels: map.labels || {}, valueText: map.valueText || {}, selected: map.selectedId, interactive: true,
    ariaLabel: `${view === 'front' ? 'Front' : 'Back'} interactive muscle map. Select a muscle from the accessible list.`,
  });
  const chips = map.rows.map((row) => `<button type="button" class="dsh-chip${row.id === map.selectedId ? ' is-active' : ''}" data-dsh-action="muscle" data-muscle="${esc(row.id)}" aria-pressed="${row.id === map.selectedId}">${esc(row.label)} ${esc(row.total)}</button>`).join('');
  return `<section class="dsh-panel dsh-muscle" data-dsh-muscle-map>
    <div class="dsh-row"><h3>Muscle map</h3><span class="dsh-muted dsh-small">${esc(selected?.total || 0)} credits selected</span></div>
    <div class="dsh-muscle-grid">
      <figure>${figure('front')}<figcaption>Front</figcaption></figure>
      <figure>${figure('back')}<figcaption>Back</figcaption></figure>
      <div><div class="dsh-chips">${chips}</div>
        ${selected ? `<div class="dsh-muscle-detail"><h4>${esc(selected.label)}</h4><p><b>${esc(selected.total)}</b> total credits · <b>${esc(selected.direct)}</b> direct · <b>${esc(selected.indirect)}</b> indirect</p>
        ${(selected.exercises || []).map((ex) => `<div class="dsh-kv"><span>${esc(ex.name)}</span><strong>${esc(ex.workingSets)} set${ex.workingSets === 1 ? '' : 's'}${ex.volumeKg ? ` · ${formatNumber(ex.volumeKg, 1)} kg` : ''}</strong></div>`).join('')}
        ${(selected.sessionDates || []).length ? `<div class="dsh-muscle-sessions"><p><b>Contributing sessions (${esc(selected.sessionCount ?? selected.sessionDates.length)})</b></p><div class="dsh-actions">${selected.sessionDates.slice(-8).reverse().map((date) => `<button type="button" class="dsh-chip" data-dsh-action="open-history-day" data-date="${esc(date)}">${esc(shortDate(date))}${date === selected.lastDate ? ' · latest' : ''}</button>`).join('')}</div>${selected.sessionDates.length > 8 ? `<p class="dsh-muted dsh-small">+ ${selected.sessionDates.length - 8} earlier sessions in range</p>` : ''}</div>` : ''}
        <p class="dsh-muted dsh-small">Credits are a transparent heuristic from exercise classification, not measured muscle stimulus or damage. Select a date to open that day in History.</p></div>` : ''}
      </div>
    </div>
    <details class="dsh-details"><summary>Accessible muscle table</summary><div class="dsh-scroll-x"><table class="dsh-table"><thead><tr><th>Muscle</th><th>Total</th><th>Direct</th><th>Indirect</th><th>Exercises</th></tr></thead><tbody>${map.rows.map((row) => `<tr><td>${esc(row.label)}</td><td>${esc(row.total)}</td><td>${esc(row.direct)}</td><td>${esc(row.indirect)}</td><td>${esc((row.exercises || []).map((ex) => `${ex.name} (${ex.workingSets})`).join(', ') || '—')}</td></tr>`).join('')}</tbody></table></div></details>
  </section>`;
}

function renderArea(area, model) {
  const analytics = model.analytics;
  const primaryChart = area.chart || area.charts?.[0] || null;
  const extraCharts = (area.charts || []).filter((chart) => chart.id !== primaryChart?.id);
  const comparison = (area.comparisons || [])[0] || null;
  let heroValue = area.headline;
  let heroLabel = area.headlineLabel || '';
  let heroChange = comparison?.text || '';
  // Owner requirement: an actual rep-specific goal leads observed performance;
  // estimated 1RM remains supporting context and never satisfies the goal.
  const actualGoal = area.id === 'strength'
    ? (area.goalRows || []).find((goal) => goal.goalType === 'actual')
    : null;
  if (actualGoal) {
    const current = actualGoal.currentActual;
    heroValue = current ? `${current.weight} ${actualGoal.unit} × ${current.reps}` : 'No observed set';
    const remaining = current && Number(actualGoal.targetWeight) - Number(current.weight);
    heroLabel = `${actualGoal.targetReps}-rep observed · target ${actualGoal.targetWeight} ${actualGoal.unit} × ${actualGoal.targetReps}${actualGoal.achieved ? ' · achieved' : remaining > 0 ? ` · ${formatNumber(remaining, 2)} ${actualGoal.unit} remaining` : ''}`;
  }
  const controls = [];
  let observedPanel = '';
  let goalsPanel = '';
  if (area.id === 'strength') {
    const options = (area.exerciseOptions || []).map((option) => `<option value="${esc(option.name)}"${option.name === area.selectedExercise ? ' selected' : ''}>${esc(option.name)}</option>`).join('');
    controls.push(`<label class="dsh-select-label">Exercise<select class="dsh-select" data-dsh-change="exercise" aria-label="Strength exercise">${options}</select></label>`);
    const repTargets = area.setRecords?.repTargets || (area.repRows || []).map((row) => ({ target: row.reps, weight: row.weight, reps: null, date: row.date }));
    const targets = [...new Set(repTargets.map((row) => Number(row.target)).filter((value) => Number.isFinite(value) && value > 0))].sort((a, b) => a - b);
    let selectedTarget = String(state.strengthRepTarget || 'all');
    if (selectedTarget !== 'all' && !targets.includes(Number(selectedTarget))) selectedTarget = 'all';
    state.strengthRepTarget = selectedTarget;
    if (targets.length) {
      const repSelect = `<label class="dsh-select-label">Observed rep target<select class="dsh-select" data-dsh-change="strength-reps" aria-label="Observed rep target">`
        + `<option value="all"${selectedTarget === 'all' ? ' selected' : ''}>All observed rep targets</option>`
        + targets.map((target) => `<option value="${target}"${selectedTarget === String(target) ? ' selected' : ''}>${target}+ rep target</option>`).join('')
        + `</select></label>`;
      const rows = selectedTarget === 'all' ? repTargets : repTargets.filter((row) => Number(row.target) === Number(selectedTarget));
      observedPanel = `<section class="dsh-panel dsh-observed" data-dsh-observed-reps>
        <div class="dsh-row dsh-row--wrap"><div><div class="dsh-eyebrow">Observed performance</div><h3>Actual working sets at ${selectedTarget === 'all' ? 'tracked rep targets' : `${esc(selectedTarget)}+ reps`}</h3></div><span class="dsh-muted dsh-small">Estimated 1RM is separate context</span></div>
        <div class="dsh-controls">${repSelect}</div>
        <div class="dsh-observed__rows">${rows.map((row) => `<div class="dsh-kv"><span>${row.target}+ rep target${row.date ? ` · ${esc(shortDate(row.date))}` : ''}</span><strong>${esc(formatNumber(row.weight, 2))} kg${row.reps ? ` × ${esc(row.reps)}` : ''}</strong></div>`).join('')}</div>
        <p class="dsh-muted dsh-small">Observed sets are compared within the current exercise setup and convention. Estimated 1RM never satisfies an actual rep goal.</p>
      </section>`;
    } else {
      observedPanel = `<section class="dsh-panel dsh-observed" data-dsh-observed-reps><div class="dsh-eyebrow">Observed performance</div><h3>No observed rep targets in range</h3><p class="dsh-muted dsh-small">Log completed working sets for this exercise to see actual performance and rep-specific goals.</p></section>`;
    }
    const goalRows = area.goalRows || [];
    if (goalRows.length) {
      goalsPanel = `<section class="dsh-panel dsh-goals-panel" data-dsh-strength-goals>
        <div class="dsh-row dsh-row--wrap"><div><div class="dsh-eyebrow">Strength goals</div><h3>Actual rep performance leads; estimated 1RM stays separate</h3></div><span class="dsh-muted dsh-small">${goalRows.filter((goal) => goal.achieved).length} of ${goalRows.length} achieved</span></div>
        <div class="dsh-goal-list">${goalRows.map((goal) => {
          const isActual = goal.goalType === 'actual';
          const current = isActual
            ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps} observed${goal.currentActual.date ? ` on ${shortDate(goal.currentActual.date)}` : ''}` : `No observed working set at ${goal.targetReps}+ reps`)
            : (goal.hasData ? `${goal.currentE1rm} ${goal.unit} estimated 1RM` : 'No comparable working-set evidence');
          return `<div class="dsh-goal-row" data-dsh-goal="${esc(goal.id)}" data-goal-type="${esc(goal.goalType)}" data-goal-achieved="${goal.achieved ? 'true' : 'false'}">
            <div class="dsh-goal-row__head"><b>${esc(goal.label)}</b><span class="dsh-chip${goal.achieved ? ' is-active' : ''}">${esc(goal.statusLabel || (goal.achieved ? 'Achieved' : 'Not achieved'))}</span></div>
            <span class="dsh-muted dsh-small">${esc(isActual ? 'Actual rep goal' : (goal.legacy ? 'Legacy numeric target · estimated 1RM' : 'Estimated 1RM goal'))} · target ${esc(goal.targetText || '')}</span>
            <span class="dsh-small"><strong>${esc(current)}</strong>${goal.periodNote ? ` · ${esc(goal.periodNote)}` : ''}</span>
            ${goal.actualNote ? `<span class="dsh-muted dsh-small">${esc(goal.actualNote)}</span>` : ''}
            ${goal.e1rmNote ? `<span class="dsh-muted dsh-small">${esc(goal.e1rmNote)}</span>` : ''}
          </div>`;
        }).join('')}</div>
      </section>`;
    }
  }
  if (area.id === 'recovery') {
    const options = (area.metricOptions || []).map((option) => `<option value="${esc(option.id)}"${option.id === area.selectedMetric ? ' selected' : ''}>${esc(option.label)}</option>`).join('');
    controls.push(`<label class="dsh-select-label">Metric<select class="dsh-select" data-dsh-change="recovery-metric" aria-label="Recovery metric">${options}</select></label>`);
  }
  const supporting = (area.metrics || []).filter((row) => {
    if (!primaryChart) return true;
    if (area.id === 'strength' && row.label === 'Estimated 1RM') return true; // supporting context for actual goals
    const first = primaryChart.series?.[0]?.label || '';
    return row.label !== first && row.label !== area.headline;
  }).map((row) => `<div class="dsh-panel dsh-support"><span class="dsh-eyebrow">${esc(row.label)}</span><strong>${esc(row.value)}</strong><span class="dsh-muted dsh-small">${esc(row.note || '')}</span></div>`).join('');
  const tables = (area.tables || []).filter((table) => table && (table.rows?.length || table.empty)).map((table) => `<details class="dsh-details"><summary>${esc(table.title)}${table.rows?.length ? ` (${table.rows.length})` : ''}</summary><div class="dsh-table-rows">${(table.rows || []).map((row) => `<div class="dsh-kv"><span>${esc(row.label)}${row.note ? ` <small class="dsh-muted">${esc(row.note)}</small>` : ''}</span><strong>${esc(row.value)}</strong></div>`).join('') || `<p class="dsh-muted">${esc(table.empty || 'No rows in range')}</p>`}</div></details>`).join('');
  const details = (area.details || []).length ? `<details class="dsh-details"><summary>Details &amp; context (${area.details.length})</summary><div class="dsh-table-rows">${area.details.map((row) => `<div class="dsh-kv"><span>${esc(row.label)}${row.note ? ` <small class="dsh-muted">${esc(row.note)}</small>` : ''}</span><strong>${esc(row.value)}</strong></div>`).join('')}</div></details>` : '';
  const moreComparisons = (area.comparisons || []).slice(1).map((row) => `<div class="dsh-kv"><span>${esc(row.label)}</span><strong>${esc(row.text || '—')}</strong></div>`).join('');
  const disclosure = area.disclosure || {};
  const method = `<details class="dsh-details"><summary>How this is calculated &amp; data notes</summary><div class="dsh-method">
    ${area.summary ? `<p><b>Summary:</b> ${esc(area.summary)}</p>` : ''}
    ${(area.insights || []).length ? `<ul>${area.insights.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
    <p><b>Sources:</b> ${esc(disclosure.source || 'Not stated')}</p>
    <p><b>Calculation:</b> ${esc(disclosure.calculation || 'Not stated')}</p>
    <p><b>Aggregate:</b> ${esc(disclosure.aggregate || 'Not stated')}</p>
    <p><b>Freshness:</b> ${esc(disclosure.freshness || 'Not recorded')} · <b>Coverage:</b> ${esc(disclosure.coverage || 'Not available')}</p>
    ${(disclosure.limitations || []).length ? `<p><b>Limitations:</b></p><ul>${disclosure.limitations.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
    ${(disclosure.missing || []).length ? `<p><b>Missing:</b></p><ul>${disclosure.missing.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
  </div></details>`;
  const areaTabs = (analytics.areaList || []).map((entry) => `<button type="button" class="dsh-area-tab${entry.id === area.id ? ' is-active' : ''}${entry.disabled ? ' is-disabled' : ''}" data-dsh-action="area" data-area="${esc(entry.id)}" aria-pressed="${entry.id === area.id}"${entry.disabled ? ' disabled' : ''}>${esc(entry.label)}</button>`).join('');
  const rangeButtons = (analytics.rangeOptions || []).map((option) => `<button type="button" class="dsh-chip${analytics.range.id === option.id ? ' is-active' : ''}" data-dsh-action="range" data-range="${esc(option.id)}" aria-pressed="${analytics.range.id === option.id}">${esc(option.label)}</button>`).join('');
  const partial = analytics.partial || analytics.range?.isPartial;
  return `<div class="dsh dsh-analytics" data-selected-area="${esc(area.id)}" data-range-id="${esc(analytics.range.id)}">
    <header class="dsh-analytics-head">
      <div><h1>Analytics</h1><div class="dsh-range-title"><b>${esc(analytics.range.label)}</b> <span>${esc(analytics.range.spanLabel)}</span>${partial ? '<span class="dsh-chip is-warn">Partial week</span>' : ''}</div></div>
      <div class="dsh-range-nav">${state.anchorOffset !== 0 ? '<button type="button" class="dsh-ghost" data-dsh-action="latest">Latest</button>' : ''}<button type="button" class="dsh-iconbtn" data-dsh-action="prev" aria-label="Previous range period">${svgIcon('chevron-left')}</button><button type="button" class="dsh-iconbtn" data-dsh-action="next" aria-label="Next range period"${analytics.canGoNext ? '' : ' disabled'}>${svgIcon('chevron-right')}</button></div>
    </header>
    <div class="dsh-chips dsh-range-chips" role="group" aria-label="Analytics date range">${rangeButtons}</div>
    ${partial ? `<p class="dsh-muted dsh-small">${esc(analytics.periodNote || '')}</p>` : ''}
    <nav class="dsh-area-tabs" aria-label="Analytics areas">${areaTabs}</nav>
    ${area.disabled ? `<section class="dsh-panel"><div class="dsh-empty"><strong>${esc(area.label)} is gated off</strong>${esc(area.disabledReason || '')}</div></section>` : `
    <section class="dsh-area-hero">
      <div class="dsh-eyebrow">${esc(area.label)}</div>
      <strong class="dsh-hero-value">${esc(heroValue)}</strong>
      ${heroLabel ? `<div class="dsh-muted">${esc(heroLabel)}</div>` : ''}
      ${heroChange ? `<div class="dsh-change">${esc(heroChange)}</div>` : ''}
      ${controls.length ? `<div class="dsh-controls">${controls.join('')}</div>` : ''}
    </section>
    ${area.empty ? `<div class="dsh-panel dsh-empty"><strong>No data in this range</strong>Try another range. Missing data is never replaced with zero.</div>` : ''}
    ${primaryChart ? renderChart(primaryChart) : ''}
    ${supporting ? `<section class="dsh-support-grid">${supporting}</section>` : ''}
    ${observedPanel}${goalsPanel}
    ${area.id === 'strength' ? muscleMapHtml(area.muscleMap) : ''}
    ${extraCharts.map(renderChart).join('')}
    ${moreComparisons ? `<details class="dsh-details"><summary>More period comparisons</summary><div class="dsh-table-rows">${moreComparisons}</div></details>` : ''}
    ${details}${tables}${method}`}
  </div>`;
}

function renderAnalytics(stateObj, model) {
  return renderArea(model.analytics.selectedArea || model.analytics.areas.overview, model);
}

/* ── Public render hooks + interaction ─────────────────────────────────────── */
export function renderDashboardHome() {
  captureClassic();
  const root = document.getElementById('view-home');
  if (!root || !isNextDashboard(appState)) return false;
  const model = buildProductionDashboard(appState, { area: DASHBOARD_AREAS.includes(state.area) ? state.area : 'overview', range: state.range, anchorOffset: state.anchorOffset, exercise: state.exercise, muscle: state.muscle, recoveryMetric: state.recoveryMetric });
  root.dataset.dshNext = '1';
  root.innerHTML = renderToday(appState, model);
  syncDashboardNavigation();
  return true;
}

const ANALYTICS_CONTEXT_AREAS = Object.freeze({
  hub: 'overview', overview: 'overview', progress: 'overview', streak: 'overview',
  strength: 'strength', strength_pr: 'strength', 'weekly-volume': 'strength', 'strength-volume': 'strength',
  'strength-volume-trends': 'strength', 'gym-performance': 'strength', 'set-effort': 'strength', 'muscle-load': 'strength',
  running: 'running', 'run-performance': 'running', 'running-metric': 'running', projections: 'running', vdot: 'running', 'avg-pace': 'running', 'run-crossref': 'running',
  recovery: 'recovery', 'recovery-metric': 'recovery', 'recovery-performance': 'recovery', 'recovery-metrics': 'recovery', 'recovery-score': 'recovery',
  'training-load': 'load', 'load-focus': 'load', 'stress-balance': 'load', 'training-status': 'load',
  bodyweight: 'body', measures: 'body',
  'weekly-review': 'consistency', 'monthly-report': 'consistency', 'weekly-summary': 'consistency', 'year-review': 'consistency', 'goal-progress': 'consistency',
});

function mapAnalyticsContext(context) {
  if (context == null) return null;
  return ANALYTICS_CONTEXT_AREAS[String(context)] || null;
}

export function syncDashboardAnalyticsContext(context) {
  if (context === state.lastContext) return true;
  state.lastContext = context;
  const area = mapAnalyticsContext(context);
  if (!area) return false;
  state.area = area;
  state.anchorOffset = 0;
  state.exercise = '';
  state.muscle = '';
  return true;
}

export function renderDashboardAnalytics(context = undefined) {
  captureClassic();
  const root = document.getElementById('view-analytics');
  if (!root || !isNextDashboard(appState)) return false;
  if (context !== undefined) {
    const area = mapAnalyticsContext(context);
    if (!area) {
      restoreClassicMarkup();
      return false;
    }
    if (context !== state.lastContext) {
      state.lastContext = context;
      if (!state.preserveAreaOnce) {
        state.area = area;
        state.anchorOffset = 0;
      }
    }
    state.preserveAreaOnce = false;
  }
  const model = buildProductionDashboard(appState, {
    area: DASHBOARD_AREAS.includes(state.area) ? state.area : 'overview',
    range: state.range, anchorOffset: state.anchorOffset, exercise: state.exercise, muscle: state.muscle, recoveryMetric: state.recoveryMetric,
  });
  root.dataset.dshNext = '1';
  root.innerHTML = renderAnalytics(appState, model);
  syncDashboardNavigation();
  return true;
}

/** Sync the reversible five-item navigation to the active experience. */
export function syncDashboardNavigation() {
  if (typeof document === 'undefined') return;
  const next = isNextDashboard(appState);
  document.documentElement.dataset.dashboardExperience = next ? 'next' : 'classic';
  const prefs = appState?.settings?.ui?.dashboard?.presentation || {};
  const fiveNav = prefs.nav !== 'four';
  const historyBtn = document.getElementById('navHistoryItem');
  if (historyBtn) {
    const showHistory = next && fiveNav;
    historyBtn.hidden = !showHistory;
    historyBtn.classList.toggle('nav-item', showHistory);
  }
  const analyticsNav = document.querySelector('.bottom-nav .nav-item[data-target="analytics"]');
  if (analyticsNav) {
    const label = analyticsNav.querySelector('span:last-child');
    if (label) label.textContent = next ? 'Analytics' : 'Progress';
    analyticsNav.setAttribute('aria-label', next ? 'Analytics' : 'Progress');
  }
  document.documentElement.dataset.dashboardNav = next && fiveNav ? 'five' : 'four';
}

/** Restore classic markup before the legacy renderer runs after a rollback. */
export function restoreClassicDashboardViews() {
  if (isNextDashboard(appState)) return;
  restoreClassicMarkup();
  syncDashboardNavigation();
}

function restoreDialogFocus() {
  const trigger = state.dialogTrigger;
  state.dialogTrigger = null;
  if (trigger && trigger.isConnected) {
    try { trigger.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
}

function closeDialog({ fromHistory = false } = {}) {
  const dialog = document.getElementById(SHEET_ID);
  if (!dialog) { state.dialog = null; restoreDialogFocus(); return; }
  if (dialog instanceof HTMLDialogElement && dialog.open) dialog.close();
  else dialog.remove();
  state.dialog = null;
  if (dialogHistoryEntry) {
    dialogHistoryEntry = false;
    if (!fromHistory) {
      try { history.back(); } catch { /* no history in tests */ }
    }
  }
  restoreDialogFocus();
}

function openDialog(title, body, eyebrow = '') {
  let dialog = /** @type {HTMLDialogElement|null} */ (document.getElementById(SHEET_ID));
  const wasOpen = !!dialog && dialog.open;
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = SHEET_ID;
    dialog.className = 'dsh-dialog';
    document.body.appendChild(dialog);
  }
  if (!dialog.dataset.dshBound) {
    dialog.dataset.dshBound = '1';
    dialog.addEventListener('close', () => {
      if (dialogHistoryEntry) {
        dialogHistoryEntry = false;
        try { history.back(); } catch { /* no history in tests */ }
      }
      if (state.dialog === dialog) state.dialog = null;
      restoreDialogFocus();
    });
  }
  if (!wasOpen) {
    state.dialogTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  dialog.innerHTML = `<div class="dsh-dialog__head"><div>${eyebrow ? `<div class="dsh-eyebrow">${esc(eyebrow)}</div>` : ''}<h2>${esc(title)}</h2></div><button type="button" class="dsh-iconbtn" data-dsh-action="close-dialog" aria-label="Close">${svgIcon('close')}</button></div><div class="dsh-dialog__body">${body}</div>`;
  state.dialog = dialog;
  if (dialog instanceof HTMLDialogElement && !dialog.open) {
    dialog.showModal();
    if (!dialogHistoryEntry) {
      dialogHistoryEntry = true;
      try { history.pushState({ ...(history.state || {}), dshDialog: true }, '', location.href); } catch { /* file/test */ }
    }
  }
}

function closeDialogThen(callback) {
  const hadEntry = dialogHistoryEntry;
  closeDialog();
  if (!hadEntry) { callback(); return; }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.removeEventListener('popstate', finish);
    callback();
  };
  window.addEventListener('popstate', finish, { once: true });
  setTimeout(finish, 120);
}

function openWhyDialog() {
  const model = buildProductionDashboard(appState, { area: state.area, range: state.range, anchorOffset: state.anchorOffset, exercise: state.exercise, muscle: state.muscle, recoveryMetric: state.recoveryMetric });
  const brief = model.today.brief;
  const reasons = (brief.reasons || []).map((reason) => `<div class="dsh-reason"><b>${esc(reason.label)} · ${esc(reason.value)}</b><p>${esc(reason.note || '')}</p><small class="dsh-muted">${esc(reason.sourceLabel || '')}</small></div>`).join('');
  const next = brief.programmeTarget?.nextSession;
  openDialog('Training Brief · why today', `
    <p><strong>${esc(brief.title)}.</strong> ${esc(brief.summary)}</p>
    <h3>Why today looks like this</h3>${reasons || '<p>No automatic readiness/load alarms; local plan and recorded history determine today.</p>'}
    <h3>Programme target</h3><div class="dsh-kv"><span>Active plan</span><strong>${esc(brief.programmeTarget?.programName || 'No active plan')}</strong></div>
    <div class="dsh-kv"><span>Week / phase</span><strong>${esc([brief.programmeTarget?.weekLabel, brief.programmeTarget?.phaseLabel].filter(Boolean).join(' · ') || '—')}</strong></div>
    <div class="dsh-kv"><span>Next planned session</span><strong>${next ? `${esc(next.title)} · ${esc(next.dateISO)}` : 'None in next 10 days'}</strong></div>
    <h3>Data &amp; provenance</h3><div class="dsh-kv"><span>Brief generator</span><strong>${esc(brief.provenance?.source || '')}</strong></div>
    <div class="dsh-kv"><span>AI / cloud</span><strong>${esc(brief.provenance?.noAi || '')}</strong></div>
    <details class="dsh-details"><summary>Technical provenance</summary><p>${esc(brief.provenance?.technicalSource || '')}</p></details>
  `, model.today.dateLabel || '');
}
function openReadinessDialog() {
  const model = buildProductionDashboard(appState, { area: state.area, range: state.range, anchorOffset: state.anchorOffset, exercise: state.exercise, muscle: state.muscle, recoveryMetric: state.recoveryMetric });
  const r = model.today.readiness;
  const rows = (r.baselineRows || []).map((row) => `<div class="dsh-kv"><span>${esc(row.label)}</span><strong>${esc(row.todayText || '—')} · 28-day baseline ${esc(row.baselineText || '—')}</strong></div>`).join('');
  openDialog('Readiness — scale, freshness & confidence', `
    <p><strong>${r.hasScore ? `${r.score} / 100` : 'No score'}${r.status ? ` · ${esc(r.status)}` : ''}</strong>${r.confidence ? ` · ${esc(r.confidence)} confidence` : ''}</p>
    <p>${esc(r.sentence || r.summaryLine || '')}</p>
    <h3>Today vs 28-day baseline</h3>${rows}
    <h3>Freshness &amp; sources</h3><div class="dsh-kv"><span>Updated</span><strong>${esc(r.updatedText || 'No recent reading')}</strong></div>
    <div class="dsh-kv"><span>Last provider sync</span><strong>${esc(r.lastSyncText || 'No provider sync')}</strong></div>
    <div class="dsh-kv"><span>Sources</span><strong>${esc(r.sourceSummary || 'Local wellness check-ins')}</strong></div>
    <p class="dsh-muted dsh-small">Readiness is a descriptive product heuristic, not a diagnosis. Missing or stale inputs are excluded, never scored as poor recovery.</p>
  `, 'Readiness');
}
function openDayDialog(date) {
  const model = buildProductionDashboard(appState, { area: state.area, range: state.range, anchorOffset: state.anchorOffset, exercise: state.exercise, muscle: state.muscle, recoveryMetric: state.recoveryMetric });
  const day = model.today.last7.days.find((entry) => entry.dateISO === date);
  if (!day) return;
  const sessions = (day.sessions || []).map((session) => `<div class="dsh-kv"><span>${esc(session.title)}</span><strong>${esc(Math.round(session.minutes || 0))} min</strong></div>`).join('');
  const planned = (day.plannedItems || []).map((item) => `<div class="dsh-kv"><span>${esc(item.title)}</span><strong>${esc(item.statusLabel)}</strong></div>`).join('');
  openDialog(`${day.weekdayLong || day.weekday} ${day.dayNumber} ${day.monthShort}`, `
    <h3>Recorded sessions</h3>${sessions || '<p class="dsh-muted">No recorded activity on this day.</p>'}
    <h3>Planned sessions</h3>${planned || '<p class="dsh-muted">No planned session on this day.</p>'}
    <div class="dsh-actions"><button type="button" class="dsh-ghost" data-dsh-action="open-history-day" data-date="${esc(date)}">Open in History</button></div>
  `, esc(day.outcomeLabel || ''));
}
function openChartDialog(chartId) {
  const model = buildProductionDashboard(appState, { area: state.area, range: state.range, anchorOffset: state.anchorOffset, exercise: state.exercise, muscle: state.muscle, recoveryMetric: state.recoveryMetric });
  const chart = (model.analytics.selectedArea.charts || []).find((entry) => entry.id === chartId);
  if (!chart) return;
  const index = Number.isInteger(state.chartPoint.get(chartId)) ? state.chartPoint.get(chartId) : (chart.points?.length || 1) - 1;
  const point = chart.points?.[index];
  const detail = point?.detail || { lines: [], rows: [] };
  const rows = (detail.rows || []).map((row) => `<div class="dsh-kv"><span>${esc(row.label)}</span><strong>${esc(row.value)}</strong></div>`).join('');
  const sessions = (detail.sessionIds || point?.sessionIds || []);
  const date = detail.date || point?.startISO || '';
  openDialog(chart.title, `
    ${chartReadout(chart, Number.isInteger(state.chartSeries.get(chartId)) ? state.chartSeries.get(chartId) : 0, state.compare.get(chartId) !== false)}
    <h3>What this point means</h3><ul>${(detail.lines || []).map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
    <h3>Contributing records</h3>${rows || '<p class="dsh-muted">No supporting rows recorded for this bucket.</p>'}
    ${sessions.length && date ? `<div class="dsh-actions"><button type="button" class="dsh-ghost" data-dsh-action="open-history-day" data-date="${esc(date)}">Open ${sessions.length > 1 ? `${sessions.length} sessions` : 'session'} in History</button></div>` : ''}
  `, getAreaLabel(model.analytics.selectedArea));
}
function getAreaLabel(area) { return area.label || area.id || ''; }
async function saveStateOrRollback(undo, errorMessage) {
  let ok = false;
  try { ok = await saveStateToLocalStorage(true) === true; } catch { ok = false; }
  if (!ok) {
    try { undo?.(); } catch { /* best effort rollback */ }
    showToast(errorMessage || 'Could not save dashboard preference', true);
    return false;
  }
  return true;
}

async function commitDashboardUiMutation(mutator, { reopen = false } = {}) {
  const previousUi = JSON.stringify(appState.settings?.ui ?? {});
  const ui = normalizeUi(appState.settings?.ui);
  const working = normalizeDashboardUi(ui.dashboard) || {};
  mutator(working);
  const nextDashboard = normalizeDashboardUi(working);
  if (nextDashboard) ui.dashboard = nextDashboard;
  else delete ui.dashboard;
  if (!appState.settings || typeof appState.settings !== 'object') appState.settings = {};
  appState.settings.ui = ui;
  const ok = await saveStateOrRollback(() => { appState.settings.ui = previousUi ? JSON.parse(previousUi) : {}; });
  if (!ok) return false;
  document.dispatchEvent(new CustomEvent('app:dashboard-preference-changed'));
  if (reopen) openCustomiseDialog();
  return true;
}

async function commitStrengthGoals(goals, { reopen = false } = {}) {
  const previous = JSON.stringify(Array.isArray(appState.strengthGoals) ? appState.strengthGoals : []);
  appState.strengthGoals = goals;
  const ok = await saveStateOrRollback(() => { appState.strengthGoals = JSON.parse(previous); }, 'Could not save strength goal');
  if (!ok) return false;
  document.dispatchEvent(new CustomEvent('app:dashboard-preference-changed'));
  if (reopen) openCustomiseDialog();
  return true;
}

function currentGoals() {
  return normalizeStrengthGoals(appState.strengthGoals ?? []).goals;
}

function nextGoalId(type) {
  const prefix = type === 'actual' ? 'goal-actual' : 'goal-est';
  const ids = new Set(currentGoals().map((goal) => goal.id));
  let index = ids.size + 1;
  while (ids.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}

function saveIndicators(indicators, reopen = true) {
  return commitDashboardUiMutation((dashboard) => {
    dashboard.performance = { ...(dashboard.performance || {}), indicators };
  }, { reopen });
}

function indicatorRowsHtml(model) {
  const perf = model.performance || { config: { indicators: [] }, catalog: [], liftOptions: [], goalOptions: [] };
  const indicators = perf.config?.indicators || [];
  const catalog = new Map((perf.catalog || []).map((entry) => [entry.kind, entry]));
  const rows = indicators.map((indicator, index) => {
    const kindLabel = catalog.get(indicator.kind)?.label || indicator.kind;
    let detail = 'Uses your recorded training data';
    let control = '';
    if (indicator.kind === 'lift') {
      detail = indicator.lift || 'No eligible lift logged yet';
      control = `<label class="dsh-select-label">Lift<select class="dsh-select" data-dsh-change="indicator-lift" data-id="${esc(indicator.id)}" aria-label="Lift for ${esc(kindLabel)} indicator">
        ${(perf.liftOptions || []).map((option) => `<option value="${esc(option.name)}"${option.name === indicator.lift ? ' selected' : ''}>${esc(option.name)}</option>`).join('')}
      </select></label>`;
    } else if (indicator.kind === 'goal') {
      const matched = (perf.goalOptions || []).find((goal) => goal.id === indicator.goalId);
      detail = matched?.label || 'Goal unavailable (removed or not set)';
      control = `<label class="dsh-select-label">Goal<select class="dsh-select" data-dsh-change="indicator-goal" data-id="${esc(indicator.id)}" aria-label="Goal for ${esc(kindLabel)} indicator">
        <option value="">Choose goal</option>
        ${(perf.goalOptions || []).map((goal) => `<option value="${esc(goal.id)}"${goal.id === indicator.goalId ? ' selected' : ''}>${esc(goal.label)}</option>`).join('')}
      </select></label>`;
    }
    return `<div class="dsh-customise-row" data-indicator-id="${esc(indicator.id)}">
      <div class="dsh-customise-row__copy"><b>${esc(kindLabel)}${indicator.hidden ? ' · hidden' : ''}</b><small class="dsh-muted">${esc(detail)}</small>${control}</div>
      <div class="dsh-customise-row__actions">
        <button type="button" class="dsh-mini" data-dsh-action="indicator-move" data-id="${esc(indicator.id)}" data-dir="up" aria-label="Move ${esc(kindLabel)} indicator up"${index === 0 ? ' disabled' : ''}>↑</button>
        <button type="button" class="dsh-mini" data-dsh-action="indicator-move" data-id="${esc(indicator.id)}" data-dir="down" aria-label="Move ${esc(kindLabel)} indicator down"${index === indicators.length - 1 ? ' disabled' : ''}>↓</button>
        <button type="button" class="dsh-mini${indicator.hidden ? '' : ' is-active'}" data-dsh-action="indicator-toggle" data-id="${esc(indicator.id)}" aria-pressed="${!indicator.hidden}" aria-label="${indicator.hidden ? 'Show' : 'Hide'} ${esc(kindLabel)} indicator">${indicator.hidden ? 'Hidden' : 'Shown'}</button>
        <button type="button" class="dsh-mini" data-dsh-action="indicator-remove" data-id="${esc(indicator.id)}" aria-label="Remove ${esc(kindLabel)} indicator">Remove</button>
      </div>
    </div>`;
  }).join('');
  const addOptions = (perf.catalog || []).map((entry) => `<option value="${esc(entry.kind)}"${entry.available ? '' : ' disabled'}>${esc(entry.label)}${entry.available ? '' : ' (unavailable)'}</option>`).join('');
  return `<div class="dsh-transfer-block" data-dsh-indicators>
    <h3>Performance indicators</h3>
    <p class="dsh-muted dsh-small">Add, replace, reorder or hide individual indicators. Today cards and the Analytics selector follow this list — there is no fixed bench-press or 5 km slot.</p>
    <div class="dsh-customise-list">${rows || '<p class="dsh-muted dsh-small">No indicators selected. Add one below or restore the default set.</p>'}</div>
    <div class="dsh-inline-controls">
      <label class="dsh-select-label">Add indicator<select class="dsh-select" id="dshIndicatorKind" aria-label="Performance indicator type to add">${addOptions}</select></label>
      <button type="button" class="dsh-ghost" data-dsh-action="indicator-add">Add indicator</button>
      <button type="button" class="dsh-ghost" data-dsh-action="indicator-reset">Restore defaults</button>
    </div>
  </div>`;
}

function cardRowsHtml() {
  const cards = todayCardPrefs();
  const rows = cards.order.map((id, index) => {
    const meta = /** @type {any} */ (TODAY_CARD_BY_ID.get(id)) || { label: id, note: '' };
    const visible = !cards.hidden.has(id);
    const movable = !meta.pinned;
    return `<div class="dsh-customise-row" data-dsh-card-row="${esc(id)}">
      <div class="dsh-customise-row__copy"><b>${esc(meta.label)}${visible ? '' : ' · hidden'}</b><small class="dsh-muted">${esc(meta.note || '')}</small></div>
      <div class="dsh-customise-row__actions">
        <button type="button" class="dsh-mini" data-dsh-action="card-move" data-id="${esc(id)}" data-dir="up" aria-label="Move ${esc(meta.label)} up"${movable ? '' : ' disabled'}>↑</button>
        <button type="button" class="dsh-mini" data-dsh-action="card-move" data-id="${esc(id)}" data-dir="down" aria-label="Move ${esc(meta.label)} down"${movable ? '' : ' disabled'}>↓</button>
        <button type="button" class="dsh-mini${visible ? ' is-active' : ''}" data-dsh-action="card-toggle" data-id="${esc(id)}" aria-pressed="${visible}" aria-label="${visible ? 'Hide' : 'Show'} ${esc(meta.label)} card">${visible ? 'Shown' : 'Hidden'}</button>
      </div>
    </div>`;
  }).join('');
  return `<div class="dsh-transfer-block" data-dsh-cards>
    <h3>Today cards</h3>
    <p class="dsh-muted dsh-small">Hide or reorder dashboard cards. Today and the readiness context stay visible only when enabled here; safety warnings remain outside layout preferences.</p>
    <div class="dsh-customise-list">${rows}</div>
  </div>`;
}

function goalRowsHtml() {
  const goals = currentGoals();
  const legacy = inspectLegacyPrGoals(appState.prGoals);
  const storedRows = goals.map((goal) => {
    const target = goal.type === 'actual'
      ? `${goal.weightKg} kg × ${goal.reps}`
      : `${goal.weightKg} kg estimated 1RM`;
    return `<div class="dsh-customise-row" data-goal-id="${esc(goal.id)}">
      <div class="dsh-customise-row__copy"><b>${esc(goal.exercise)} · ${esc(target)}</b><small class="dsh-muted">${goal.type === 'actual' ? 'Observed performance at the required reps' : 'Estimated 1RM goal (never satisfies an actual rep goal)'}</small></div>
      <div class="dsh-customise-row__actions"><button type="button" class="dsh-mini" data-dsh-action="goal-remove" data-id="${esc(goal.id)}" aria-label="Remove ${esc(goal.exercise)} goal">Remove</button></div>
    </div>`;
  }).join('');
  const legacyRows = legacy.numericTargets.map((row) => `<div class="dsh-customise-row">
      <div class="dsh-customise-row__copy"><b>${esc(row.rawLift)} · ${esc(row.targetKg)} kg estimated 1RM</b><small class="dsh-muted">Legacy prGoals target · read-only, preserved verbatim</small></div>
    </div>`).join('');
  return `<div class="dsh-transfer-block" data-dsh-goals>
    <h3>Strength goals</h3>
    <p class="dsh-muted dsh-small">Actual rep goals require observed working sets at the target load and required reps. Estimated 1RM is supporting context only and never completes an actual goal. Legacy numeric targets stay preserved as estimated-1RM goals.</p>
    <div class="dsh-customise-list">${storedRows || '<p class="dsh-muted dsh-small">No additive strength goals yet.</p>'}${legacyRows}</div>
    <div class="dsh-goal-form">
      <label class="dsh-select-label">Exercise<input class="dsh-select" id="dshGoalExercise" list="dshLiftList" placeholder="e.g. Barbell Bench Press" autocomplete="off"></label>
      <label class="dsh-select-label">Goal type<select class="dsh-select" id="dshGoalType"><option value="actual">Actual reps (observed)</option><option value="estimated_1rm">Estimated 1RM</option></select></label>
      <label class="dsh-select-label">Weight<input class="dsh-select" id="dshGoalWeight" type="number" min="0.1" step="0.1" inputmode="decimal"></label>
      <label class="dsh-select-label">Unit<select class="dsh-select" id="dshGoalUnit"><option value="kg">kg</option><option value="lbs">lbs</option></select></label>
      <label class="dsh-select-label">Reps (actual only)<input class="dsh-select" id="dshGoalReps" type="number" min="1" max="10000" step="1" inputmode="numeric"></label>
      <button type="button" class="dsh-ghost" data-dsh-action="goal-add">Add goal</button>
    </div>
    <p class="dsh-error" id="dshGoalError" role="alert" hidden></p>
  </div>`;
}

function transferHtml() {
  const status = state.transferStatus || '';
  return `<div class="dsh-transfer-block" data-dsh-transfer>
    <h3>Portable goals &amp; layout</h3>
    <p class="dsh-muted dsh-small">Training backups stay device-local for dashboard layout. Use this explicit transfer only when you want to move goals or presentation preferences to another device. Layout is included only when you choose the layout export and applied only when you opt in on restore.</p>
    <textarea id="dshTransferPayload" class="dsh-transfer" rows="3" spellcheck="false" aria-label="Portable goals or layout JSON">${esc(state.transferPayload || '')}</textarea>
    <div class="dsh-actions">
      <button type="button" class="dsh-ghost" data-dsh-action="transfer-export-goals">Export goals</button>
      <button type="button" class="dsh-ghost" data-dsh-action="transfer-export-layout">Export goals + layout</button>
    </div>
    <div class="dsh-inline-controls">
      <label class="dsh-select-label">Import mode<select class="dsh-select" id="dshTransferMode"><option value="merge">Merge goals (local wins conflicts)</option><option value="restore">Restore goals from file</option></select></label>
      <label class="dsh-check"><input type="checkbox" id="dshTransferLayout"> Apply incoming layout (restore opt-in)</label>
      <button type="button" class="dsh-ghost" data-dsh-action="transfer-import">Import transfer</button>
    </div>
    <p class="${state.transferError ? 'dsh-error' : 'dsh-muted dsh-small'}" id="dshTransferStatus" role="status">${esc(status)}</p>
  </div>`;
}

function openCustomiseDialog() {
  const dashboard = /** @type {any} */ (normalizeDashboardUi(appState.settings?.ui?.dashboard)) || {};
  const prefs = dashboard.presentation || {};
  const style = prefs.todayStyle || 'performance';
  const artwork = prefs.artwork !== false;
  const nav = prefs.nav === 'four' ? 'four' : 'five';
  const btn = (value, label, on, attr) => `<button type="button" class="dsh-chip${on ? ' is-active' : ''}" data-dsh-action="${attr}" data-value="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
  const model = buildProductionDashboard(appState, { area: state.area, range: state.range, anchorOffset: state.anchorOffset, exercise: state.exercise, muscle: state.muscle, recoveryMetric: state.recoveryMetric });
  const liftOptions = model.performance?.liftOptions || [];
  openDialog('Dashboard & appearance', `
    <p class="dsh-muted">Device-local dashboard preferences. Training data and legacy goals are unchanged.</p>
    <div class="dsh-transfer-block">
      <h3>Navigation</h3>
      <div class="dsh-chips">${btn('five', 'Five items · Home, Train, History, Analytics, Plans', nav === 'five', 'nav')}${btn('four', 'Four tabs + History action', nav === 'four', 'nav')}</div>
      <h3>Today composition</h3>
      <div class="dsh-chips">${['performance', 'athletic', 'overview'].map((value) => btn(value, value[0].toUpperCase() + value.slice(1), style === value, 'today-style')).join('')}</div>
      <h3>Artwork</h3>
      <div class="dsh-chips">${btn('on', 'Artwork on', artwork, 'artwork')}${btn('off', 'Artwork off', !artwork, 'artwork')}</div>
      <div class="dsh-actions"><button type="button" class="dsh-ghost" data-dsh-action="open-appearance">Appearance, theme &amp; accent…</button></div>
    </div>
    ${indicatorRowsHtml(model)}
    ${cardRowsHtml()}
    ${goalRowsHtml()}
    ${transferHtml()}
    <datalist id="dshLiftList">${liftOptions.map((option) => `<option value="${esc(option.name)}"></option>`).join('')}</datalist>
    <div class="dsh-transfer-block">
      <h3>Reset &amp; experience</h3>
      <div class="dsh-actions">
        <button type="button" class="dsh-ghost" data-dsh-action="reset-preferences">Reset dashboard layout &amp; indicators</button>
        <button type="button" class="dsh-ghost" data-dsh-action="experience" data-value="classic">Switch back to classic dashboard</button>
      </div>
      <p class="dsh-muted dsh-small">Classic and new dashboard share the same training records, goals and backups. Switching or resetting never deletes training data, goals or legacy targets.</p>
    </div>
  `, 'Personalise');
}

function handleAction(intent, target) {
  if (intent === 'close-dialog') { closeDialog(); return; }
  if (intent === 'open-customise') { openCustomiseDialog(); return; }
  if (intent === 'open-history-day') {
    const date = target.dataset.date || null;
    closeDialogThen(() => document.dispatchEvent(new CustomEvent('app:open-activities', { detail: { date } })));
    return;
  }
  if (intent === 'why') { openWhyDialog(); return; }
  if (intent === 'readiness') { openReadinessDialog(); return; }
  if (intent === 'day') { openDayDialog(target.dataset.date); return; }
  if (intent === 'open-appearance') {
    closeDialog();
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.dataset.action = 'open-settings';
    trigger.dataset.page = 'appearance';
    trigger.hidden = true;
    document.body.appendChild(trigger);
    trigger.click();
    trigger.remove();
    return;
  }
  if (intent === 'experience') {
    const value = target.dataset.value === 'classic' ? 'classic' : 'next';
    closeDialog();
    void setDashboardMode(value).then(() => { if (value === 'classic') restoreClassicMarkup(); });
    return;
  }
  if (intent === 'today-style' || intent === 'artwork' || intent === 'nav') {
    void commitDashboardUiMutation((dashboard) => {
      const presentation = { ...(dashboard.presentation || {}) };
      if (intent === 'today-style') presentation.todayStyle = target.dataset.value;
      else if (intent === 'artwork') presentation.artwork = target.dataset.value === 'on';
      else presentation.nav = target.dataset.value === 'four' ? 'four' : 'five';
      dashboard.presentation = presentation;
    }, { reopen: true }).then((ok) => { if (ok) syncDashboardNavigation(); });
    return;
  }
  if (intent === 'indicator-move') {
    const id = target.dataset.id;
    const dir = target.dataset.dir === 'up' ? -1 : 1;
    const model = buildProductionDashboard(appState);
    const indicators = JSON.parse(JSON.stringify(model.performance?.config?.indicators || []));
    const index = indicators.findIndex((entry) => entry.id === id);
    const next = index + dir;
    if (index < 0 || next < 0 || next >= indicators.length) return;
    const [entry] = indicators.splice(index, 1);
    indicators.splice(next, 0, entry);
    void saveIndicators(indicators);
    return;
  }
  if (intent === 'indicator-toggle') {
    const id = target.dataset.id;
    const model = buildProductionDashboard(appState);
    const indicators = JSON.parse(JSON.stringify(model.performance?.config?.indicators || []));
    const entry = indicators.find((item) => item.id === id);
    if (!entry) return;
    entry.hidden = !entry.hidden;
    void saveIndicators(indicators);
    return;
  }
  if (intent === 'indicator-remove') {
    const id = target.dataset.id;
    const model = buildProductionDashboard(appState);
    const indicators = (model.performance?.config?.indicators || []).filter((item) => item.id !== id).map((item) => ({ ...item }));
    void saveIndicators(indicators);
    return;
  }
  if (intent === 'indicator-add') {
    const select = /** @type {HTMLSelectElement|null} */ (document.getElementById('dshIndicatorKind'));
    const kind = select?.value || '';
    const model = buildProductionDashboard(appState);
    const catalogEntry = (model.performance?.catalog || []).find((entry) => entry.kind === kind);
    if (!catalogEntry?.available) return;
    const indicators = JSON.parse(JSON.stringify(model.performance?.config?.indicators || []));
    const existingIds = new Set(indicators.map((entry) => entry.id));
    let id = `ind-${kind}-${indicators.length + 1}`;
    while (existingIds.has(id)) id = `${id}-x`;
    const entry = { id, kind, hidden: false };
    if (kind === 'lift') {
      const lift = model.performance?.liftOptions?.[0]?.name;
      if (!lift) return;
      entry.lift = lift;
    }
    if (kind === 'goal') {
      const goalId = model.performance?.goalOptions?.[0]?.id;
      if (!goalId) return;
      entry.goalId = goalId;
    }
    indicators.push(entry);
    void saveIndicators(indicators);
    return;
  }
  if (intent === 'indicator-reset') {
    void commitDashboardUiMutation((dashboard) => {
      if (dashboard.performance) delete dashboard.performance;
    }, { reopen: true });
    return;
  }
  if (intent === 'card-toggle' || intent === 'card-move') {
    const id = target.dataset.id;
    const prefs = todayCardPrefs();
    if (intent === 'card-toggle') {
      const hidden = new Set(prefs.hidden);
      if (hidden.has(id)) hidden.delete(id); else hidden.add(id);
      void commitDashboardUiMutation((dashboard) => {
        dashboard.cards = { order: prefs.order, hidden: [...hidden] };
      }, { reopen: true });
      return;
    }
    const meta = /** @type {any} */ (TODAY_CARD_BY_ID.get(id));
    if (!meta || meta.pinned) return;
    const dir = target.dataset.dir === 'up' ? -1 : 1;
    const order = [...prefs.order];
    const index = order.indexOf(id);
    const next = index + dir;
    if (index < 0 || next < 1 || next >= order.length || order[next] === 'brief') return;
    const [entry] = order.splice(index, 1);
    order.splice(next, 0, entry);
    void commitDashboardUiMutation((dashboard) => {
      dashboard.cards = { order, hidden: [...prefs.hidden] };
    }, { reopen: true });
    return;
  }
  if (intent === 'goal-add') {
    const exercise = /** @type {HTMLInputElement|null} */ (document.getElementById('dshGoalExercise'))?.value?.trim() || '';
    const type = /** @type {HTMLSelectElement|null} */ (document.getElementById('dshGoalType'))?.value === 'estimated_1rm' ? 'estimated_1rm' : 'actual';
    const weight = Number(/** @type {HTMLInputElement|null} */ (document.getElementById('dshGoalWeight'))?.value);
    const unit = /** @type {HTMLSelectElement|null} */ (document.getElementById('dshGoalUnit'))?.value === 'lbs' ? 'lbs' : 'kg';
    const reps = Number(/** @type {HTMLInputElement|null} */ (document.getElementById('dshGoalReps'))?.value);
    const errorEl = document.getElementById('dshGoalError');
    const fail = (message) => { if (errorEl) { errorEl.hidden = false; errorEl.textContent = message; } };
    if (!exercise) { fail('Enter an exercise name.'); return; }
    if (!Number.isFinite(weight) || weight <= 0) { fail('Enter a weight greater than zero.'); return; }
    if (type === 'actual' && (!Number.isInteger(reps) || reps < 1)) { fail('Enter a whole number of reps for an actual rep goal.'); return; }
    const existing = currentGoals();
    if (existing.length >= MAX_STRENGTH_GOALS) { fail('Goal limit reached. Remove an existing goal first.'); return; }
    const candidate = { id: nextGoalId(type), exercise, type, weight, unit };
    if (type === 'actual') candidate.reps = reps;
    const normalized = normalizeStrengthGoals([...existing, candidate]);
    const added = normalized.goals[existing.length];
    if (!added || normalized.quarantined.some((entry) => entry.index === existing.length)) {
      fail('That goal could not be saved. Check the exercise, weight and unit.');
      return;
    }
    void commitStrengthGoals(normalized.goals, { reopen: true });
    return;
  }
  if (intent === 'goal-remove') {
    const id = target.dataset.id || '';
    const goals = currentGoals().filter((goal) => goal.id !== id);
    void commitStrengthGoals(goals, { reopen: true });
    return;
  }
  if (intent === 'transfer-export-goals' || intent === 'transfer-export-layout') {
    const includeLayout = intent === 'transfer-export-layout';
    state.transferPayload = exportDashboardTransfer(appState, { includeLayout });
    state.transferStatus = includeLayout
      ? 'Exported goals and device-local layout. Move this text yourself — it is never uploaded and general backups omit layout.'
      : 'Exported goals and legacy targets. Device-local layout is not included.';
    state.transferError = false;
    openCustomiseDialog();
    return;
  }
  if (intent === 'transfer-import') {
    void (async () => {
      const raw = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('dshTransferPayload'))?.value || '';
      const mode = /** @type {HTMLSelectElement|null} */ (document.getElementById('dshTransferMode'))?.value === 'restore' ? 'restore' : 'merge';
      const restoreLayout = /** @type {HTMLInputElement|null} */ (document.getElementById('dshTransferLayout'))?.checked === true;
      const statusEl = document.getElementById('dshTransferStatus');
      const result = importDashboardTransfer(raw, appState, { mode, restoreLayout });
      if (!result.ok) {
        const message = result.error === 'invalid-json' ? 'That transfer text is not valid JSON. Nothing changed.'
          : result.error === 'invalid-contract' ? 'That is not an OpenHybrid dashboard transfer file. Nothing changed.'
          : 'That transfer file is incompatible with this app version. Nothing changed.';
        state.transferStatus = message; state.transferError = true;
        if (statusEl) { statusEl.className = 'dsh-error'; statusEl.textContent = message; }
        return;
      }
      const previous = applyDashboardTransfer(appState, result);
      const ok = await saveStateOrRollback(() => rollbackDashboardTransfer(appState, previous), 'Could not save imported dashboard transfer');
      if (!ok) {
        state.transferError = true;
        state.transferStatus = 'Could not save the imported dashboard transfer; your previous state was restored.';
        if (statusEl) { statusEl.className = 'dsh-error'; statusEl.textContent = state.transferStatus; }
        return;
      }
      state.transferPayload = raw;
      state.transferError = false;
      const conflictCount = result.conflicts?.length || 0;
      const goalCount = result.state?.strengthGoals?.length || 0;
      state.transferStatus = `Imported ${goalCount} goal${goalCount === 1 ? '' : 's'} (${mode}${mode === 'restore' && restoreLayout ? ', layout applied' : ', local layout kept unless applied'}).${conflictCount ? ` ${conflictCount} conflict${conflictCount === 1 ? '' : 's'} resolved with local data preserved.` : ''}`;
      document.dispatchEvent(new CustomEvent('app:dashboard-preference-changed'));
      openCustomiseDialog();
    })();
    return;
  }
  if (intent === 'reset-preferences') {
    void (async () => {
      const previousUi = JSON.stringify(appState.settings?.ui ?? {});
      const ui = normalizeUi(appState.settings?.ui);
      const current = normalizeDashboardUi(ui.dashboard);
      if (current?.experience === 'next') ui.dashboard = { experience: 'next' };
      else delete ui.dashboard;
      appState.settings.ui = ui;
      const ok = await saveStateOrRollback(() => { appState.settings.ui = previousUi ? JSON.parse(previousUi) : {}; });
      if (ok) {
        document.dispatchEvent(new CustomEvent('app:dashboard-preference-changed'));
        syncDashboardNavigation();
        openCustomiseDialog();
      }
    })();
    return;
  }
  if (intent === 'area') { state.area = DASHBOARD_AREAS.includes(target.dataset.area) ? target.dataset.area : 'overview'; state.anchorOffset = 0; renderDashboardAnalytics(); return; }
  if (intent === 'open-area') {
    state.area = DASHBOARD_AREAS.includes(target.dataset.area) ? target.dataset.area : 'overview';
    state.anchorOffset = 0;
    state.preserveAreaOnce = true;
    /** @type {HTMLElement|null} */ (document.querySelector('.bottom-nav .nav-item[data-target="analytics"]'))?.click();
    return;
  }
  if (intent === 'range') {
    const next = target.dataset.range || '30d';
    if (next === 'custom') { openCustomRangeDialog(); return; }
    state.range = next; state.anchorOffset = 0; renderDashboardAnalytics(); return;
  }
  if (intent === 'prev') { state.anchorOffset -= 1; renderDashboardAnalytics(); return; }
  if (intent === 'latest') { state.anchorOffset = 0; renderDashboardAnalytics(); return; }
  if (intent === 'next') { if (state.anchorOffset < 0) state.anchorOffset += 1; renderDashboardAnalytics(); return; }
  if (intent === 'series') { state.chartSeries.set(target.dataset.chart, Number(target.dataset.index) || 0); renderDashboardAnalytics(); return; }
  if (intent === 'point') { state.chartPoint.set(target.dataset.chart, Number(target.dataset.index) || 0); renderDashboardAnalytics(); return; }
  if (intent === 'compare') { const id = target.dataset.chart; state.compare.set(id, state.compare.get(id) === false); renderDashboardAnalytics(); return; }
  if (intent === 'drilldown') { openChartDialog(target.dataset.chart); return; }
  if (intent === 'muscle') { state.muscle = target.dataset.muscle || ''; renderDashboardAnalytics(); return; }
}
function openCustomRangeDialog() {
  openDialog('Custom analytics dates', `
    <div class="dsh-controls"><label class="dsh-select-label">Start<input class="dsh-select" type="date" id="dshRangeStart"></label><label class="dsh-select-label">End<input class="dsh-select" type="date" id="dshRangeEnd"></label></div>
    <p class="dsh-muted dsh-small">Inclusive local calendar dates. The comparison uses the equal-length window immediately before it.</p>
    <p class="dsh-error" id="dshRangeError" role="alert" hidden></p>
    <div class="dsh-actions"><button type="button" class="dsh-cta" data-dsh-action="apply-custom-range">Apply range</button></div>
  `, 'Analytics range');
  const now = new Date();
  const model = buildProductionDashboard(appState, { range: state.range });
  document.getElementById('dshRangeStart')?.setAttribute('value', model.analytics.range.startISO || '');
  document.getElementById('dshRangeEnd')?.setAttribute('value', model.analytics.range.endISO || todayKey());
  void now;
}
function applyCustomRange() {
  const start = /** @type {HTMLInputElement|null} */ (document.getElementById('dshRangeStart'))?.value || '';
  const end = /** @type {HTMLInputElement|null} */ (document.getElementById('dshRangeEnd'))?.value || '';
  const err = document.getElementById('dshRangeError');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) {
    if (err) { err.hidden = false; err.textContent = start > end ? 'Start date must be on or before the end date.' : 'Choose valid start and end dates.'; }
    return;
  }
  state.range = { id: 'custom', startISO: start, endISO: end }; state.anchorOffset = 0; closeDialog(); renderDashboardAnalytics();
}

function onDocumentClick(event) {
  if (!isNextDashboard(appState)) return;
  const target = event.target instanceof Element ? event.target.closest('[data-dsh-action]') : null;
  if (target) {
    const intents = target.getAttribute('data-dsh-action') || '';
    if (intents === 'apply-custom-range') { applyCustomRange(); return; }
    handleAction(intents, /** @type {HTMLElement} */ (target));
    return;
  }
  const dayTarget = event.target instanceof Element ? event.target.closest('.dsh [data-dsh-action]') : null;
  if (dayTarget) return;
  if (event.target instanceof Element && event.target.matches('.dsh-day') && event.target.hasAttribute('data-date')) openDayDialog(/** @type {HTMLElement} */ (event.target).dataset.date || '');
}
function onChange(event) {
  if (!isNextDashboard(appState)) return;
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const kind = target.getAttribute('data-dsh-change');
  if (kind === 'exercise') { state.exercise = target.value; state.strengthRepTarget = 'all'; state.area = 'strength'; renderDashboardAnalytics(); }
  if (kind === 'strength-reps') { state.strengthRepTarget = target.value || 'all'; renderDashboardAnalytics(); }
  if (kind === 'recovery-metric') { state.recoveryMetric = target.value; state.area = 'recovery'; renderDashboardAnalytics(); }
  if (kind === 'indicator-lift' || kind === 'indicator-goal') {
    const id = target.getAttribute('data-id') || '';
    const model = buildProductionDashboard(appState);
    const indicators = JSON.parse(JSON.stringify(model.performance?.config?.indicators || []));
    const entry = indicators.find((item) => item.id === id);
    if (!entry) return;
    if (kind === 'indicator-lift') { entry.lift = target.value; delete entry.liftId; }
    else { entry.goalId = target.value; }
    void saveIndicators(indicators);
  }
}

export function initDashboardExperience() {
  if (bound || typeof document === 'undefined') return;
  bound = true;
  document.addEventListener('click', onDocumentClick, true);
  document.addEventListener('change', onChange, true);
  document.addEventListener('app:dashboard-experience-changed', () => {
    syncDashboardNavigation();
    if (!isNextDashboard(appState)) restoreClassicMarkup();
    // Settings → Appearance toggles the switch while the Settings overlay is
    // open; keep the athlete on that page and let closing Settings re-render.
    if (document.documentElement.classList.contains('settings-route')) return;
    const active = document.querySelector('.view-container.active');
    if (active?.id === 'view-home') /** @type {HTMLElement|null} */ (document.querySelector('.bottom-nav .nav-item[data-target="home"]'))?.click();
    else if (active?.id === 'view-analytics') /** @type {HTMLElement|null} */ (document.querySelector('.bottom-nav .nav-item[data-target="analytics"]'))?.click();
  });
  document.addEventListener('app:dashboard-preference-changed', () => {
    syncDashboardNavigation();
    document.querySelector('.view-container.active')?.id === 'view-home' ? renderDashboardHome() : renderDashboardAnalytics();
  });
  window.addEventListener('popstate', () => {
    const dialog = document.getElementById(SHEET_ID);
    if (dialog && dialogHistoryEntry) {
      dialogHistoryEntry = false;
      if (dialog instanceof HTMLDialogElement && dialog.open) dialog.close();
      else dialog.remove();
      state.dialog = null;
      restoreDialogFocus();
    }
  });
  syncDashboardNavigation();
}

export { DASHBOARD_AREAS };
