// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — isolated interactive preview app
// -----------------------------------------------------------------------------
// Read-only preview UI over dashboard-model.js. No network, no storage writes,
// no production imports that mutate app state. The shipped app, service worker
// and precache never load this file.
// =============================================================================
import { addDaysISO } from '../../js/dates.js';
import {
  applyStudio3Tokens, STUDIO3_ACCENTS, defaultStudio3Prefs, normalizeHexColor,
} from '../../js/theme/tokens.studio3.js';
import {
  HOME_CARDS, HOME_PINNED_CARD, moveCard,
  orderedCards, resetSurface, setCardVisible,
} from '../../js/ui/customize.js';
import { validateCustomRange } from '../../js/analytics/ranges.js';
import { weekStartOf } from '../../js/analytics/weekly-aggregate.js';
import { readinessBand, READINESS_BANDS } from '../../js/analytics/recovery-overview-model.js';
import { formatEffortPace } from '../../js/analytics/best-efforts.js';
import { rateStatusLabel } from '../../js/metrics/bodyweight.js';
import {
  buildPreviewState, PREVIEW_TODAY, PREVIEW_TIMEZONE, PREVIEW_SCENARIOS,
} from './fixtures.js';
import {
  buildAthleteDashboard, buildActivityDetail, formatDurationMinutes, formatPace,
  formatDistanceKm, CATEGORY_LABELS,
} from './dashboard-model.js';

/* ─────────────────────────────────────────────────────────────────────────────
   Icons — simple inline strokes matching the owner mockup icon language
   ───────────────────────────────────────────────────────────────────────────── */
const PATHS = Object.freeze({
  home: 'M3 10L12 3 21 10V21H15V14H9V21H3Z',
  train: 'M2 12H22 M5 6V18 M8 4V20 M16 4V20 M19 6V18',
  history: 'M3 11A9 9 0 1 1 5 18 M3 5V11H9 M12 7V13L16 15',
  plans: 'M4 5H20V21H4Z M4 10H20 M8 3V7 M16 3V7 M8 14H10 M14 14H16 M8 17H10',
  progress: 'M4 20V13 M10 20V5 M16 20V9 M22 20V2',
  pulse: 'M2 12H7L10 4 14 20 17 12H22',
  walk: 'M14 5A1.5 1.5 0 1 0 13.99 5 M5 14L7 9 12 7 16 12H20 M12 7L10 14L15 17L16 22 M10 14L6 22',
  run: 'M16 5A1.5 1.5 0 1 0 15.99 5 M5 10L9 7 14 9 17 13H21 M14 9L10 14L15 16L12 22 M10 14L7 18H2',
  bike: 'M8 16A3 3 0 1 0 8 16.01 M22 16A3 3 0 1 0 22 16.01 M5 16L9 10H16L12 16H5 M19 16L15 6H12 M4 9L9 10',
  rest: 'M20 15A9 9 0 0 1 9 3A9 9 0 1 0 20 15Z',
  arrow: 'M4 12H20 M14 6L20 12 14 18',
  arrowUpRight: 'M7 17L17 7 M9 7H17V15',
  close: 'M5 5L19 19 M19 5L5 19',
  next: 'M9 6L15 12 9 18',
  prev: 'M15 6L9 12 15 18',
  allow: '',
  check: 'M5 12.5L10 17.5L19 7',
  sliders: 'M4 7H14 M18 7H20 M4 17H10 M14 17H20 M16 4V10 M8 14V20',
  info: 'M12 21A9 9 0 1 0 12 3A9 9 0 0 0 12 21Z M12 11V16 M12 8H12.01',
  dumbbell: 'M2 12H22 M5 6V18 M8 4V20 M16 4V20 M19 6V18',
  search: 'M11 19A8 8 0 1 0 11 3A8 8 0 0 0 11 19Z M17 17L21 21',
  up: 'M6 15L12 9L18 15',
  down: 'M6 9L12 15L18 9',
  external: 'M7 17L17 7 M9 7H17V15',
  refresh: 'M20 11A8 8 0 0 0 6 7 M4 4V9H9 M4 13A8 8 0 0 0 18 17 M20 20V15H15',
  chevron: 'M9 6L15 12 9 18',
  clock: 'M12 21A9 9 0 1 0 12 3A9 9 0 0 0 12 21Z M12 7V12L15 14',
});
function ic(name, cls = '') {
  const key = Object.keys(PATHS).find((entry) => entry.toLowerCase() === String(name || '').toLowerCase()) || 'info';
  const path = PATHS[key] || PATHS.info;
  return `<svg class="ad-ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Small helpers
   ───────────────────────────────────────────────────────────────────────────── */
function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function shortDate(iso) {
  if (!iso) return '';
  const [, m, d] = String(iso).split('-').map(Number);
  return `${d} ${MONTHS[(m || 1) - 1]}`;
}
function longDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${d} ${MONTHS_LONG[(m || 1) - 1]} ${y}`;
}
function clockFromSeconds(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
function formatWeightValue(weight, unit = 'kg') {
  if (weight == null || !Number.isFinite(Number(weight))) return '—';
  return `${Number(weight).toFixed(1).replace(/\.0$/, '')} ${unit === 'lbs' || unit === 'lb' ? 'lb' : 'kg'}`;
}
function formatNumber(value, decimals = 0) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-AU', { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}
function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}
function sessionDurationLabel(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (total < 120) return `${total} min`;
  return formatDurationMinutes(total);
}

const MODALITY = Object.freeze({
  strength: { icon: 'train', color: 'var(--ad-strength)', label: 'Strength' },
  running: { icon: 'run', color: 'var(--ad-running)', label: 'Running' },
  walking: { icon: 'walk', color: 'var(--ad-walking)', label: 'Walking' },
  conditioning: { icon: 'pulse', color: 'var(--ad-conditioning)', label: 'Conditioning' },
  endurance: { icon: 'bike', color: 'var(--ad-running)', label: 'Endurance' },
  motorised: { icon: 'bike', color: 'var(--ad-motorised)', label: 'Motorsport' },
  mindBody: { icon: 'rest', color: 'var(--ad-mobility)', label: 'Mind-body' },
  other: { icon: 'pulse', color: 'var(--ad-faint)', label: 'Other' },
  rest: { icon: 'rest', color: 'var(--ad-muted)', label: 'Rest' },
  planned: { icon: 'plans', color: 'var(--ad-accent)', label: 'Planned' },
});
const MIX_ORDER = ['strength', 'conditioning', 'running', 'walking', 'motorised', 'endurance', 'mindBody', 'other'];
function modalityFor(category) { return MODALITY[category] || MODALITY.other; }

/* ─────────────────────────────────────────────────────────────────────────────
   Preview state, appearance + URL parameters
   ───────────────────────────────────────────────────────────────────────────── */
const params = new URLSearchParams(window.location.search);
const validScreens = ['today', 'week', 'progress'];
const validScenarios = [...PREVIEW_SCENARIOS];
const validRanges = ['7d', '30d', '3m', '1y', 'all'];

let screen = validScreens.includes(params.get('screen')) ? /** @type {any} */ (params.get('screen')) : 'today';
let scenario = validScenarios.includes(params.get('scenario')) ? /** @type {any} */ (params.get('scenario')) : 'experienced';
let embed = params.get('embed') === '1';
let textScale = params.get('text') === '200' ? 200 : 100;
const initialThemeParam = params.get('theme');
let appearance = {
  mode: ['dark', 'light', 'black'].includes(initialThemeParam) ? initialThemeParam : 'dark',
  accent: STUDIO3_ACCENTS.some((entry) => entry.id === params.get('accent'))
    ? params.get('accent')
    : (params.get('accent') === 'custom' ? 'custom' : 'teal'),
  customHex: normalizeHexColor(params.get('custom')) || '#3dd6b4',
  surfaceStyle: 'neutral',
};
let rangeSelection = validRanges.includes(params.get('range')) ? /** @type {any} */ (params.get('range')) : '30d';
let selectedWeekStart = /^\d{4}-\d{2}-\d{2}$/.test(params.get('week') || '') ? params.get('week') : null;
let selectedMetric = typeof params.get('metric') === 'string' && params.get('metric').trim()
  ? String(params.get('metric')).trim()
  : 'load';
let selectedDayDate = null;
let selectedDate = null;
let weekFilter = 'all';
let weekSearch = '';
let previewState = buildPreviewState(scenario);
let modelCache = new Map();
let detailCache = new Map();
let sheetTrigger = null;
let sheetTriggerLookup = null;

function homeUiSignature() {
  return JSON.stringify({
    ui: previewState.settings?.ui || {},
    performance: previewState.settings?.dashboardPerformance || null,
  });
}
function currentModelKey() {
  const rangeKey = typeof rangeSelection === 'string' ? rangeSelection : JSON.stringify(rangeSelection);
  return [scenario, rangeKey, selectedWeekStart || '', homeUiSignature()].join('|');
}
function ensureSelectedMetric(model) {
  const order = model?.progress?.chartMetricOrder || [];
  if (!order.includes(selectedMetric)) selectedMetric = model?.progress?.defaultChartMetric || order[0] || 'load';
}
function getModel() {
  const key = currentModelKey();
  if (!modelCache.has(key)) {
    modelCache.set(key, buildAthleteDashboard(previewState, {
      todayISO: PREVIEW_TODAY,
      tz: PREVIEW_TIMEZONE,
      range: rangeSelection,
      selectedWeekStart: selectedWeekStart || undefined,
    }));
  }
  return modelCache.get(key);
}
function getDetail(sessionId) {
  const key = `${currentModelKey()}|${sessionId}`;
  if (!detailCache.has(key)) {
    detailCache.set(key, buildActivityDetail(previewState, sessionId, { tz: PREVIEW_TIMEZONE }));
  }
  return detailCache.get(key);
}
function resetModelCaches() {
  modelCache = new Map();
  detailCache = new Map();
}

function applyAppearance() {
  const root = document.documentElement;
  const base = defaultStudio3Prefs();
  const prefs = {
    ...base,
    appearance: {
      ...base.appearance,
      mode: appearance.mode,
      accent: appearance.accent,
      customHex: appearance.customHex,
      surfaceStyle: appearance.surfaceStyle,
    },
  };
  const resolvedMode = appearance.mode === 'light' ? 'light' : appearance.mode === 'black' ? 'black' : 'dark';
  applyStudio3Tokens(root, prefs, { resolvedMode });
  root.dataset.theme = appearance.mode === 'light' ? 'light' : 'dark';
  root.style.fontSize = textScale === 200 ? '200%' : '';
}

function ensureSelections(model) {
  const days = model.today.last7.days;
  if (!selectedDayDate || !days.some((day) => day.dateISO === selectedDayDate)) {
    const todayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${model.today.dateISO}T12:00:00Z`).getUTCDay()];
    const match = days.find((day) => day.day === todayKey) || days.find((day) => day.sessions.length) || days[0];
    selectedDayDate = match?.dateISO || null;
  }
  if (selectedDate && !model.week.days.some((day) => day.dateISO === selectedDate)) selectedDate = null;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Artwork + chart primitives
   ───────────────────────────────────────────────────────────────────────────── */
function mountainArt() {
  // Owner-approved layered mountain/forest artwork. The deterministic ridge and
  // tree geometry matches the supplied mockup; colours resolve from theme tokens.
  let seed = 233;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let s = `<svg class="ad-hero__art" viewBox="0 0 700 310" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><defs><linearGradient id="adSky" x2="0" y2="1"><stop offset="0" style="stop-color:var(--ad-art-sky-1)"/><stop offset=".65" style="stop-color:var(--ad-art-sky-2)"/></linearGradient></defs><rect width="700" height="310" style="fill:url(#adSky)"/><circle cx="550" cy="94" r="54" style="fill:var(--ad-art-moon)"/>`;
  for (let i = 0; i < 75; i += 1) {
    s += `<circle cx="${(rand() * 700).toFixed(1)}" cy="${(rand() * 115).toFixed(1)}" r="${(rand()).toFixed(2)}" style="fill:var(--ad-art-star)" opacity=".5"/>`;
  }
  const ridges = [
    [95, 115, 90, 152, 122, 94, 130, 97, 150, 128, 154],
    [120, 145, 125, 175, 150, 129, 74, 143, 167, 126, 94],
    [133, 150, 173, 184, 167, 175, 140, 197, 162, 145, 129],
    [156, 173, 195, 180, 196, 219, 210, 199, 183, 191, 160],
    [193, 177, 188, 209, 224, 230, 249, 227, 220, 188, 171],
    [210, 226, 230, 215, 233, 255, 271, 265, 251, 231, 221],
  ];
  ridges.forEach((a, k) => {
    let p = 'M0 330';
    let trees = '';
    for (let x = 0; x < 700; x += 2) {
      const i = Math.floor(x / 70);
      const y = a[i] + (a[i + 1] - a[i]) * ((x % 70) / 70) + 5 * Math.sin(x / 12 + k) + rand() * 6;
      p += `L${x} ${y.toFixed(1)}`;
      if (k >= 3 && rand() < 0.46) {
        const h = ((k - 2) ** 2) * (rand() * 5 + 1) * (1 + Math.max(0, x - 570) / 100);
        for (let j = 0; j < 4; j += 1) {
          trees += `M${x} ${(y - h + j * h * 0.23).toFixed(1)}l${(-h * 0.11).toFixed(1)} ${(0.46 * h).toFixed(1)}h${(0.22 * h).toFixed(1)}Z`;
        }
      }
    }
    s += `<path style="fill:var(--ad-art-ridge-${k + 1})" d="${p}L705 330Z${trees}"/>`;
  });
  return `${s}</svg>`;
}

let chartUid = 0;
function areaSpark(values, color) {
  const nums = (Array.isArray(values) ? values : [])
    .filter((value) => value != null && value !== '')
    .map(Number)
    .filter(Number.isFinite);
  if (nums.length < 2) return '<div class="ad-metric__plot ad-metric__plot--empty" aria-hidden="true"></div>';
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const pts = nums.map((value, index) => [
    Number((2 + (index * 396) / (nums.length - 1)).toFixed(1)),
    Number((87 - 74 * ((value - min) / span)).toFixed(1)),
  ]);
  const d = `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')}`;
  const id = `adGrad${++chartUid}`;
  return `<svg class="ad-metric__plot" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="${id}" x2="0" y2="1"><stop offset="0" style="stop-color:${color};stop-opacity:.27"/><stop offset="1" style="stop-color:${color};stop-opacity:0"/></linearGradient></defs><path d="${d}V100H${pts[0][0]}Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function miniSpark(values, color) {
  const nums = (Array.isArray(values) ? values : [])
    .filter((value) => value != null && value !== '')
    .map(Number)
    .filter(Number.isFinite)
    .slice(-14);
  if (nums.length < 2) return '';
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const pts = nums.map((value, index) => [
    Number((2 + (index * 44) / (nums.length - 1)).toFixed(1)),
    Number((19 - 15 * ((value - min) / span)).toFixed(1)),
  ]);
  const d = `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')}`;
  return `<svg class="ad-spark" viewBox="0 0 48 22" preserveAspectRatio="none" role="img" aria-label="Recent trend"><path d="${d}V22H${pts[0][0]}Z" style="fill:${color};opacity:.15"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function lineChart(points, color, { lowerIsBetter = false, label = 'Trend' } = {}) {
  const values = (Array.isArray(points) ? points : []).map((point) => point && point.value != null ? Number(point.value) : null);
  const finite = values.filter((value) => Number.isFinite(value));
  if (!finite.length) return '';
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const span = max - min || 1;
  const count = points.length;
  const mapped = values.map((value, index) => {
    if (!Number.isFinite(value)) return null;
    const x = count === 1 ? 200 : 2 + (index * 396) / (count - 1);
    const y = 87 - 74 * ((value - min) / span);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), value };
  });
  const segments = [];
  let current = [];
  for (const point of mapped) {
    if (!point) {
      if (current.length) segments.push(current);
      current = [];
    } else current.push(point);
  }
  if (current.length) segments.push(current);
  const id = `adLine${++chartUid}`;
  const grid = `<path d="M0 13H400 M0 50H400 M0 87H400" stroke="var(--ad-line)" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`;
  let body = '';
  for (const segment of segments) {
    if (segment.length === 1) {
      body += `<circle cx="${segment[0].x}" cy="${segment[0].y}" r="3.2" fill="${color}"/>`;
      continue;
    }
    const d = `M${segment.map((point) => `${point.x} ${point.y}`).join(' L')}`;
    const first = segment[0];
    const last = segment[segment.length - 1];
    if (segments.length === 1) {
      body += `<path d="${d}L${last.x} 100L${first.x} 100Z" fill="url(#${id})"/>`;
    }
    body += `<path d="${d}" fill="none" stroke="${color}" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  return `<svg class="ad-trend__plot" viewBox="0 0 400 100" preserveAspectRatio="none" role="img" aria-label="${esc(label)}"><defs><linearGradient id="${id}" x2="0" y2="1"><stop offset="0" style="stop-color:${color};stop-opacity:.27"/><stop offset="1" style="stop-color:${color};stop-opacity:0"/></linearGradient></defs>${grid}${body}</svg>`;
}

function readinessRing(readiness) {
  const score = readiness.score;
  const active = score != null ? Math.round((Math.max(0, Math.min(100, Number(score))) / 100) * 60) : 0;
  const ticks = Array.from({ length: 60 }, (_, index) => {
    const rotation = (-140 + (index * 280) / 59).toFixed(2);
    const on = index < active;
    return `<path transform="rotate(${rotation} 70 70)" d="M70 7V18" stroke="${on ? 'var(--ad-accent)' : 'var(--ad-line-strong)'}" stroke-width="3.2"/>`;
  }).join('');
  let statusText = readiness.status || '';
  if (readiness.baselineBuilding) statusText = 'Baseline';
  else if (/not up to date/i.test(statusText)) statusText = 'Stale';
  else if (/limited/i.test(statusText)) statusText = 'Limited';
  else if (!score && !statusText) statusText = 'No signal';
  const statusSize = statusText.length > 8 ? 10.5 : 15;
  const aria = score != null
    ? `${score} out of 100. ${readiness.status}. ${readiness.confidence} confidence.`
    : `${statusText || 'No readiness score'}.`;
  return `<div class="ad-ring"><svg viewBox="0 0 140 140" role="img" aria-label="${esc(aria)}">${ticks}<text x="70" y="83" style="fill:var(--ad-text)" text-anchor="middle" font-size="47" font-weight="700">${score != null ? esc(score) : '—'}</text><text x="70" y="106" style="fill:${score != null ? 'var(--ad-accent)' : 'var(--ad-muted)'}" text-anchor="middle" font-size="${statusSize}" font-weight="600">${esc(statusText)}</text></svg></div>`;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Shared render blocks
   ───────────────────────────────────────────────────────────────────────────── */
function navButton(label, iconName, active, action, dataset = {}) {
  const attrs = Object.entries(dataset).map(([key, value]) => ` data-${key}="${esc(value)}"`).join('');
  return `<button type="button" class="ad-nav__btn${active ? ' is-active' : ''}" data-action="${action}"${attrs}${active ? ' aria-current="page"' : ''}>${ic(iconName)}<span>${esc(label)}</span></button>`;
}

function renderHeader(model) {
  const initial = String(model.athlete.name || 'A').trim().charAt(0).toUpperCase() || 'A';
  const active = screen === 'progress' ? 'progress' : 'home';
  return `<header class="ad-header"><div class="ad-wrap">
    <a class="ad-brand" href="?screen=today" data-action="set-screen" data-screen="today" aria-label="OpenHybrid — Today"><img src="../../favicon.svg" alt=""><span>open<em>Hybrid</em></span></a>
    <nav class="ad-nav" aria-label="Primary">
      ${navButton('Home', 'home', active === 'home', 'set-screen', { screen: 'today' })}
      ${navButton('Train', 'train', false, 'open-preserved', { surface: 'train' })}
      ${navButton('Progress', 'progress', active === 'progress', 'set-screen', { screen: 'progress' })}
      ${navButton('Plans', 'plans', false, 'open-preserved', { surface: 'plans' })}
    </nav>
    <div class="ad-head-right">
      <small>Synthetic data</small>
      <button type="button" class="ad-history-btn${screen === 'week' ? ' is-active' : ''}" data-action="open-week" aria-label="Open training history"${screen === 'week' ? ' aria-current="page"' : ''}>${ic('history')}<span>History</span></button>
      <button type="button" class="ad-avatar" data-action="open-customise" aria-label="Personalise preview and appearance">${esc(initial)}</button>
    </div>
  </div></header>`;
}

function renderIntro(model) {
  let dateHtml = '';
  let title = '';
  if (screen === 'today') {
    dateHtml = `<div class="ad-tag">${esc(model.today.dateLabel)}</div>`;
    title = model.today.greeting;
  } else if (screen === 'week') {
    const weekKindLabel = model.week.kind === 'current-calendar-week'
      ? 'Current calendar week'
      : model.week.kind === 'previous-calendar-week'
        ? 'Previous calendar week'
        : 'Historical calendar week';
    dateHtml = `<div class="ad-date-nav">
      <button type="button" class="ad-iconbtn" data-action="week-prev" aria-label="Previous week">${ic('prev')}</button>
      <span class="ad-tag">${esc(model.week.label)}</span>
      <button type="button" class="ad-iconbtn" data-action="week-next" aria-label="Next week">${ic('next')}</button>
      ${!model.week.isCurrentWeek ? `<button type="button" class="ad-link" data-action="week-current">This week</button>` : ''}
      <span class="ad-chip">${esc(weekKindLabel)}</span>
    </div>`;
    title = model.week.title;
  } else {
    dateHtml = `<div class="ad-tag">${esc(model.progress.rangeLabel)}</div>`;
    title = 'Your progress';
  }
  const tab = (id, label) => `<button type="button" class="ad-switch__btn${screen === id ? ' is-on' : ''}" data-action="set-screen" data-screen="${id}" aria-pressed="${screen === id}">${label}</button>`;
  return `<div class="ad-intro">
    <div>${dateHtml}<h1 class="ad-title">${esc(title)}</h1></div>
    <div class="ad-switch" role="group" aria-label="Dashboard screens">
      ${tab('today', 'Today')}${tab('week', 'Week')}${tab('progress', 'Progress')}
    </div>
  </div>`;
}

function renderHero(model) {
  const decision = model.today.decision;
  const state = decision.state;
  let pillIcon = 'train';
  let pillLabel = 'Today’s workout';
  let cta = 'View workout';
  let action = 'open-train';
  let heroTitle = decision.title;
  let subtitle = decision.subtitle;
  if (state === 'ready') {
    const isRun = /run/i.test(decision.title || '') || decision.preview.length === 0;
    pillIcon = isRun ? 'run' : 'train';
    pillLabel = 'Today’s workout';
  } else if (state === 'in_progress' || state === 'unresolved') {
    pillIcon = 'clock';
    pillLabel = state === 'unresolved' ? 'Unfinished workout' : 'Workout in progress';
    cta = decision.primary?.label || 'Resume workout';
  } else if (state === 'completed') {
    pillIcon = 'check';
    pillLabel = 'Completed today';
    cta = 'Review workout';
  } else if (state === 'rest') {
    pillIcon = 'rest';
    pillLabel = 'Today’s recovery';
    cta = 'Open recovery';
    action = 'open-readiness';
  } else if (state === 'no_plan') {
    pillIcon = 'plans';
    pillLabel = 'No plan yet';
    cta = 'Choose a plan';
    action = 'open-preserved';
  } else {
    pillIcon = 'rest';
    pillLabel = 'Today';
    cta = 'View plan';
  }
  if (!heroTitle) heroTitle = 'Start training';
  if (!subtitle) subtitle = decision.guidance || 'Choose a plan or start an empty workout.';
  const dataset = action === 'open-preserved' ? ' data-surface="plans"' : '';
  return `<section class="ad-hero" aria-labelledby="adHeroTitle">
    ${mountainArt()}
    <div class="ad-pill ad-hero__eyebrow">${ic(pillIcon)}<span>${esc(pillLabel)}</span></div>
    <h2 id="adHeroTitle">${esc(heroTitle)}</h2>
    <p>${esc(subtitle)}</p>
    <div class="ad-hero__actions">
      <button type="button" class="ad-cta" data-action="${action}"${dataset}>${esc(cta)} ${ic(action === 'open-preserved' ? 'next' : 'arrow')}</button>
    </div>
    ${state === 'no_plan' ? `<p class="ad-hero__empty-note">Everything stays local. Choose a plan, log a past session, or start an empty workout in Train.</p>` : ''}
  </section>`;
}

function renderReadinessPanel(model, { titleId = 'adReadinessTitle' } = {}) {
  const r = model.today.readiness;
  const byId = new Map(r.rows.map((row) => [row.id, row]));
  const signals = [
    { key: 'sleepHours', label: 'Sleep', row: r.signals?.sleep || byId.get('sleepHours'), color: 'var(--ad-running)' },
    { key: 'hrv', label: 'HRV', row: r.signals?.hrv || byId.get('hrv'), color: 'var(--ad-recovery)' },
    { key: 'restingHR', label: 'Resting HR', row: r.signals?.restingHR || byId.get('restingHR'), color: 'var(--ad-motorised)' },
  ];
  const rows = signals.map(({ label, row, color }) => {
    const spark = row?.sparkPoints && row.sparkPoints.length > 1 ? miniSpark(row.sparkPoints, color) : '';
    const value = row && row.valueText ? row.valueText : '—';
    return `<div class="ad-signal__row"${row?.stateText ? ` title="${esc(row.stateText)}"` : ''}>
      <span>${esc(label)}</span>
      ${spark || '<span aria-hidden="true"></span>'}
      <strong>${esc(value)}</strong>
    </div>`;
  }).join('');
  const why = r.hasScore ? `Why ${r.score}? ↗` : 'Why this read? ↗';
  const foot = r.sentence || r.summaryLine || 'Bring recovery readings or a quick check-in into view when you are ready.';
  const provenance = r.hasScore
    ? `Estimated · ${plural(r.inputCount, 'signal')} · ${r.confidence} confidence`
    : r.baselineBuilding
      ? 'Building your load baseline — no score yet'
      : r.status
        ? `${r.status} · ${r.confidence || 'no'} confidence`
        : 'No score yet';
  const missing = !r.hasScore && !r.baselineBuilding;
  return `<section class="ad-panel ad-panel--readiness" aria-labelledby="${titleId}" data-readiness-panel>
    <div class="ad-row"><h2 id="${titleId}">Readiness</h2><button type="button" class="ad-link" data-action="open-readiness">${esc(why)}</button></div>
    <div class="ad-ready">
      ${readinessRing(r)}
      <div class="ad-signal">${rows}</div>
    </div>
    <p class="ad-foot">${esc(foot)}</p>
    <p class="ad-tiny ad-ready__provenance">${esc(provenance)}${missing ? ' · missing stays missing, never zero' : ''}</p>
  </section>`;
}

function renderStrip(model) {
  const last7 = model.today.last7;
  const dayButtons = last7.days.map((day) => {
    const meta = day.sessions.length ? modalityFor(day.modality) : MODALITY.rest;
    const selected = day.dateISO === selectedDayDate;
    const isRest = day.sessions.length === 0;
    const primaryTitle = day.sessions.length
      ? (day.sessions.length > 1 ? `${day.sessions[0].title} +${day.sessions.length - 1}` : day.sessions[0].title)
      : 'Rest';
    const minutesText = day.minutes > 0 ? `${Math.round(day.minutes)}m` : (isRest ? 'Off' : day.sessions[0]?.minutes > 0 ? `${Math.round(day.sessions[0].minutes)}m` : '');
    const aria = `${day.weekday} ${day.dayNumber} ${day.monthShort}: ${isRest ? 'Rest' : day.sessions.map((session) => `${session.title}, ${Math.round(session.minutes)} minutes`).join('; ')}`;
    return `<button type="button" class="ad-day${selected ? ' is-selected' : ''}${isRest ? ' is-rest' : ''}${day.isToday ? ' is-today' : ''}" data-action="open-day" data-date="${day.dateISO}" aria-pressed="${selected}" aria-label="${esc(aria)}" style="--ad-day-color:${meta.color}">
      <span class="ad-day__name">${esc(day.weekday)} <span class="ad-day__date">${day.dayNumber}</span></span>
      <span class="ad-day__icon">${ic(isRest ? 'rest' : meta.icon)}</span>
      <span class="ad-day__title">${esc(primaryTitle)}</span>
      <span class="ad-day__min">${esc(minutesText)}</span>
    </button>`;
  }).join('');
  return `<section class="ad-panel" aria-labelledby="adLast7Title">
    <div class="ad-row"><h2 id="adLast7Title">Last 7 completed days</h2><button type="button" class="ad-link" data-action="open-week">View week →</button></div>
    <div class="ad-week-strip">${dayButtons}</div>
  </section>`;
}

const METRIC_STYLE = Object.freeze({
  load: { color: 'var(--ad-accent)', icon: 'pulse' },
  lift: { color: 'var(--ad-running)', icon: 'train' },
  goal: { color: 'var(--ad-record)', icon: 'plans' },
  running: { color: 'var(--ad-conditioning)', icon: 'run' },
  conditioning: { color: 'var(--ad-conditioning)', icon: 'pulse' },
  cycling: { color: 'var(--ad-running)', icon: 'bike' },
  bodyweight: { color: 'var(--ad-recovery)', icon: 'pulse' },
  recovery: { color: 'var(--ad-accent)', icon: 'rest' },
  consistency: { color: 'var(--ad-accent)', icon: 'progress' },
  motorsport: { color: 'var(--ad-motorised)', icon: 'bike' },
});

function renderMetrics(model) {
  const indicators = model.today.metrics || [];
  if (!indicators.length) {
    return `<section class="ad-panel ad-empty-metrics" aria-label="Performance indicators">
      <div class="ad-empty"><strong>No performance indicators selected</strong>Choose, reorder or hide indicators in Personalise to shape this dashboard. No data is deleted.</div>
      <button type="button" class="ad-btn ad-btn--quiet" data-action="open-customise">Personalise indicators</button>
    </section>`;
  }
  const cards = indicators.map((metric) => {
    const config = METRIC_STYLE[metric.kind] || { color: 'var(--ad-accent)', icon: 'pulse' };
    const hasSpark = metric.hasSpark && Array.isArray(metric.sparkValues) && metric.sparkValues.filter((value) => value != null).length > 1;
    const plot = hasSpark ? areaSpark(metric.sparkValues, config.color) : '<div class="ad-metric__plot ad-metric__plot--empty" aria-hidden="true"></div>';
    const valueLine = `${esc(metric.valueText)}${metric.unit ? ` <small>${esc(metric.unit)}</small>` : ''}`;
    const extra = [metric.goalLabel, metric.detail, metric.estimatedNote].filter(Boolean).join(' · ');
    const aria = `${metric.label}: ${metric.valueText} ${metric.unit || ''}. ${metric.sub}${extra ? `. ${extra}` : ''}${metric.chartId ? ' Open progress detail.' : ''}`;
    return `<button type="button" class="ad-panel ad-metric${metric.kind === 'load' && metric.loadSummary && !metric.loadSummary.hasKnownLoad ? ' ad-metric--unknown' : ''}" data-action="open-progress" data-metric="${esc(metric.chartId || '')}" aria-label="${esc(aria)}">
      <div class="ad-metric__label"><span>${ic(config.icon)}${esc(metric.label)}</span>${ic('arrowUpRight')}</div>
      <span class="ad-num">${valueLine}</span>
      <small class="ad-metric__sub">${esc(metric.sub)}</small>
      ${metric.goalLabel ? `<span class="ad-metric__goal">${esc(metric.goalLabel)}</span>` : ''}
      ${metric.detail && !metric.goalLabel ? `<span class="ad-metric__note">${esc(metric.detail)}</span>` : ''}
      ${plot}
      ${metric.estimatedNote ? `<span class="ad-metric__note">${esc(metric.estimatedNote)}</span>` : ''}
    </button>`;
  }).join('');
  return `<div class="ad-metrics" data-indicator-count="${indicators.length}">${cards}</div>`;
}

function sessionLoadLabel(session) {
  const known = session.loadKnown != null
    ? session.loadKnown
    : (session.rpe != null && Number(session.durationSec) > 0);
  if (known) return `${Math.round(Number(session.load) || 0)} pts`;
  if (session.rpe != null) return 'Effort known · no duration';
  return (Number(session.minutes) > 0 || Number(session.durationSec) > 0) ? 'Unrated' : 'Effort unknown';
}

/* ─────────────────────────────────────────────────────────────────────────────
   Today screen
   ───────────────────────────────────────────────────────────────────────────── */
function renderHomeModule(id, model) {
  const today = model.today;
  if (id === 'insight') {
    const insight = today.insight;
    const reasons = (insight.reasons || []).slice(0, 3).map((reason) => `<div class="ad-reason">
      <span class="ad-reason__dot ad-reason__dot--${reason.tone}"></span>
      <div><strong>${esc(reason.label)} · ${esc(reason.value)}</strong><small>${esc(reason.note)}</small></div>
    </div>`).join('');
    return `<section class="ad-panel ad-module" data-module="insight" aria-labelledby="adInsightTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Training intelligence</div><h2 id="adInsightTitle">${esc(insight.headline)}</h2></div></div>
      ${reasons}
      <button type="button" class="ad-btn ad-btn--quiet" style="margin-top:.65rem" data-action="open-briefing">Open daily briefing</button>
    </section>`;
  }
  if (id === 'recovery') {
    const rows = (today.recovery.rows || []).slice(0, 5);
    const reverse = (row) => row.valueText ? `${row.valueText} · ${row.stateText}` : (row.stateText || 'No recent reading');
    const body = rows.length
      ? rows.map((row) => `<div class="ad-kv ad-kv--wrap"><span>${esc(row.label)}</span><strong>${esc(reverse(row))}</strong></div>`).join('')
      : '<div class="ad-empty"><strong>No recent recovery readings</strong>Connect a service or log a wellness check-in; missing signals are never scored as poor recovery.</div>';
    return `<section class="ad-panel ad-module" data-module="recovery" aria-labelledby="adRecoveryModuleTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Recovery details</div><h2 id="adRecoveryModuleTitle">${esc(today.recovery.updatedText || 'Your recent signals')}</h2></div></div>
      ${body}
      <button type="button" class="ad-link" style="margin-top:.35rem" data-action="open-readiness">All recovery signals ↗</button>
    </section>`;
  }
  if (id === 'recentActivity') {
    const rows = today.recentActivity.rows || [];
    const body = rows.length
      ? `<div class="ad-list">${rows.map((session) => {
        const meta = modalityFor(session.category);
        return `<button type="button" class="ad-list__row" data-action="open-activity" data-id="${esc(session.id)}" style="--ad-row-color:${meta.color}">
          <span class="ad-list__icon">${ic(meta.icon)}</span>
          <span class="ad-list__copy"><b>${esc(session.title)}</b><small>${esc(shortDate(session.localDate))} · ${esc(formatDurationMinutes(session.minutes))} · ${esc(session.sourceLabel)}</small></span>
          <span class="ad-list__meta">${esc(sessionLoadLabel(session))}</span>
          <span class="ad-list__chevron">${ic('chevron')}</span>
        </button>`;
      }).join('')}</div>`
      : '<div class="ad-empty"><strong>Nothing logged yet</strong>Sessions you log, import or record will appear here.</div>';
    return `<section class="ad-panel ad-module" data-module="recentActivity" aria-labelledby="adRecentActivityTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Recent activity</div><h2 id="adRecentActivityTitle">Latest records</h2></div><button type="button" class="ad-link" data-action="open-week">History →</button></div>
      ${body}
    </section>`;
  }
  if (id === 'recentPRs') {
    const events = today.recentPRs.events || [];
    const body = events.length
      ? `<div class="ad-list">${events.map((event) => `<button type="button" class="ad-list__row" data-action="open-more" data-kind="records" style="--ad-row-color:var(--ad-record)">
          <span class="ad-list__icon">${ic('train')}</span>
          <span class="ad-list__copy"><b>${esc(event.lift)}</b><small>${esc(shortDate(event.date))} · est. 1RM${event.previousBest != null ? ` · previous ${event.previousBest} ${esc(event.unit)}` : ''}</small></span>
          <span class="ad-list__meta">${esc(formatWeightValue(event.e1rm, event.unit))} est.</span>
        </button>`).join('')}</div>`
      : '<div class="ad-empty"><strong>No comparable records yet</strong>First-ever lifts set a baseline instead of a PR; e1RM is estimated from valid working sets.</div>';
    return `<section class="ad-panel ad-module" data-module="recentPRs" aria-labelledby="adRecentPRsTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Recent personal records</div><h2 id="adRecentPRsTitle">Genuine progress</h2></div><button type="button" class="ad-link" data-action="open-more" data-kind="records">All records ↗</button></div>
      ${body}
      <p class="ad-note">e1RM is an Epley estimate, not a tested max. First-ever lifts are baseline, not PRs.</p>
    </section>`;
  }
  if (id === 'muscleMap') {
    const muscles = today.muscleMap.muscles || [];
    const max = Math.max(...muscles.map((muscle) => muscle.credits), 1);
    const rows = muscles.map((muscle) => `<div class="ad-modality-row ad-modality-row--bar"><span>${esc(muscle.name)}</span><span class="ad-bar-track"><span class="ad-bar-fill ad-bar-fill--strength" style="width:${Math.round((muscle.credits / max) * 100)}%"></span></span><strong>${esc(muscle.credits)}</strong></div>`).join('');
    return `<section class="ad-panel ad-module" data-module="muscleMap" aria-labelledby="adMuscleMapTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Muscle exposure</div><h2 id="adMuscleMapTitle">${esc(today.muscleMap.label || 'Last completed week')}</h2></div><button type="button" class="ad-link" data-action="open-more" data-kind="muscle">Details ↗</button></div>
      ${muscles.length ? rows : '<div class="ad-empty"><strong>No strength sets logged</strong>Muscle credits come only from logged strength sets, never from heart rate or class type.</div>'}
      <p class="ad-note">Weighted set credits are a heuristic, not measured muscle stimulus.</p>
    </section>`;
  }
  if (id === 'enduranceWeek') {
    const running = today.enduranceWeek.running;
    const conditioning = today.enduranceWeek.conditioning;
    const motorised = today.enduranceWeek.motorised;
    const pace = formatPace(running.paceSecPerKm);
    const hasAny = running.sessions > 0 || conditioning.sessions > 0 || motorised.sessions > 0 || running.walks > 0;
    const rows = [
      ['Running', running.sessions ? `${formatDistanceKm(running.km, 'km')} · ${plural(running.sessions, 'run')}${pace ? ` · ${pace}` : ''}` : 'No runs in the last 7 days'],
      ['Conditioning', conditioning.sessions ? `${formatDurationMinutes(conditioning.minutes)} · ${plural(conditioning.sessions, 'session')}${conditioning.highIntensityMinutes != null ? ` · ${conditioning.highIntensityMinutes} min in HR zones 4–5` : ' · HR zones not recorded'}` : 'No conditioning logged'],
      ['Walking (separate)', running.walks ? `${formatDistanceKm(running.walkKm, 'km')} · ${plural(running.walks, 'walk')}` : 'None logged'],
      ['Motorsport (separate)', motorised.sessions ? `${formatDurationMinutes(motorised.minutes)} · ${plural(motorised.sessions, 'session')}${motorised.recordedDistanceM ? ` · ${(motorised.recordedDistanceM / 1000).toFixed(0)} km recorded (not human-powered)` : ''}` : 'None logged'],
    ].map(([label, value]) => `<div class="ad-kv ad-kv--wrap"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('');
    return `<section class="ad-panel ad-module" data-module="enduranceWeek" aria-labelledby="adEnduranceTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Running &amp; conditioning</div><h2 id="adEnduranceTitle">Last 7 days</h2></div><button type="button" class="ad-link" data-action="open-more" data-kind="running">Details ↗</button></div>
      ${hasAny ? rows : '<div class="ad-empty"><strong>No endurance or conditioning logged</strong>F45/HIIT duration and sRPE count once; motorised sport stays separate.</div>'}
      <p class="ad-note">F45/HIIT contributes duration and sRPE only; motorised distance never inflates human-powered distance or pace.</p>
    </section>`;
  }
  if (id === 'hybridBalance') {
    const balance = today.hybridBalance.balance;
    const totals = today.hybridBalance.totals;
    const hasSplit = balance.hasData && balance.strengthSharePct != null;
    const bar = hasSplit
      ? `<div class="ad-stackbar" role="img" aria-label="Training balance: ${balance.strengthSharePct} percent strength, ${balance.enduranceSharePct} percent endurance">
          <span style="flex:${balance.strengthSharePct};background:var(--ad-strength)"></span>
          <span style="flex:${balance.enduranceSharePct};background:var(--ad-running)"></span>
        </div>
        <div class="ad-row"><span class="ad-small"><b class="ad-strong">${esc(balance.strengthSharePct)}%</b> Strength</span><span class="ad-small"><b class="ad-strong">${esc(balance.enduranceSharePct)}%</b> Endurance</span></div>`
      : '<div class="ad-empty"><strong>No measured split</strong>Both strength and endurance need measured work in the window before a split is shown.</div>';
    return `<section class="ad-panel ad-module" data-module="hybridBalance" aria-labelledby="adBalanceTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Training balance${balance.basisLabel ? ` · ${esc(balance.basisLabel)}` : ''}</div><h2 id="adBalanceTitle">Strength vs endurance</h2></div><button type="button" class="ad-link" data-action="open-more" data-kind="balance">Details ↗</button></div>
      ${bar}
      <div class="ad-kv" style="margin-top:.75rem"><span>Strength</span><strong>${today.hybridBalance.balance.basis === 'srpe'
        ? `${esc(formatNumber(today.hybridBalance.balance.strengthValue || 0))} sRPE pts`
        : `${esc(formatDurationMinutes(today.hybridBalance.balance.strengthValue || totals.strengthMinutes))} on a minutes basis`}</strong></div>
      <div class="ad-kv"><span>Running + conditioning + endurance</span><strong>${esc(formatDurationMinutes(totals.runningMinutes + totals.conditioningMinutes + totals.enduranceMinutes))}</strong></div>
      <p class="ad-note">Split excludes walking and motorised sport; those minutes are reported separately.${today.hybridBalance.balance.basis !== 'srpe' ? ' Minutes are used because rated load is incomplete on at least one side; unrated effort stays unknown.' : ''}</p>
    </section>`;
  }
  if (id === 'bodyweight') {
    const bw = today.bodyweight;
    const spark = bw.points.length > 1 ? areaSpark(bw.points.map((point) => point.weight), 'var(--ad-running)') : '';
    const target = bw.targetWeight ? `Target ${formatWeightValue(bw.targetWeight, bw.unit)}` : 'No target set';
    const rate = bw.rate?.enough ? `${bw.rate.perWeek >= 0 ? '+' : '−'}${Math.abs(bw.rate.perWeek).toFixed(2)} kg/wk (21-day trend)` : 'Trend needs at least 6 weigh-ins across 10 days';
    const statusLabel = bw.latest ? rateStatusLabel(bw.status) : '';
    const body = bw.latest
      ? `<div class="ad-kv"><span>Latest</span><strong>${esc(formatWeightValue(bw.latest.weight, bw.unit))}${bw.latest.date ? ` · ${esc(shortDate(bw.latest.date))}` : ''}</strong></div>
         <div class="ad-kv"><span>7-day average</span><strong>${bw.average7 != null ? esc(formatWeightValue(bw.average7, bw.unit)) : '—'}</strong></div>
         <div class="ad-kv ad-kv--wrap"><span>21-day trend</span><strong>${esc(rate)}${statusLabel ? ` · ${esc(statusLabel)}` : ''}</strong></div>
         <div class="ad-kv"><span>Goal</span><strong>${esc(target)}</strong></div>
         ${spark ? `<div style="margin-top:.65rem" aria-hidden="true">${spark}</div>` : ''}`
      : '<div class="ad-empty"><strong>No weigh-ins yet</strong>Log a weigh-in to see your own 7-day average and trend. Missing days are not zero.</div>';
    return `<section class="ad-panel ad-module" data-module="bodyweight" aria-labelledby="adBodyweightTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Bodyweight &amp; goal</div><h2 id="adBodyweightTitle">${bw.latest ? esc(formatWeightValue(bw.latest.weight, bw.unit)) : 'No data yet'}</h2></div><button type="button" class="ad-link" data-action="open-more" data-kind="bodyweight">Details ↗</button></div>
      ${body}
      <p class="ad-note">Weight fluctuates with water and food; this is not a fat or muscle measurement, and no goal ETA is predicted.</p>
    </section>`;
  }
  if (id === 'volumeGuide') {
    const rows = today.volumeGuide.muscles || [];
    const body = rows.length
      ? `<div class="ad-list">${rows.slice(0, 5).map((muscle) => `<div class="ad-kv ad-kv--wrap"><span>${esc(muscle.name)} <span class="ad-chip">${esc(muscle.priority || 'track')}</span></span><strong>${esc(muscle.credits)} credits · ${esc(muscle.status?.label || '')}</strong></div>`).join('')}</div>`
      : '<div class="ad-empty"><strong>No volume targets yet</strong>Priorities and general reference ranges appear here once muscles are trained or marked Grow/Maintain.</div>';
    return `<section class="ad-panel ad-module" data-module="volumeGuide" aria-labelledby="adVolumeGuideTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Muscle volume</div><h2 id="adVolumeGuideTitle">${esc(today.volumeGuide.label || 'Last completed week')}</h2></div><button type="button" class="ad-link" data-action="open-more" data-kind="muscle">Open ↗</button></div>
      ${body}
      <p class="ad-note">General reference ranges are population heuristics, not personal recovery limits.</p>
    </section>`;
  }
  return '';
}

function renderToday(model) {
  const today = model.today;
  const metricsVisible = orderedCards('home', previewState).some((card) => card.id === 'strengthWeek')
    && !(previewState.settings?.ui?.home?.hidden || []).includes('strengthWeek');
  const weekStripVisible = !(previewState.settings?.ui?.home?.hidden || []).includes('weekStrip');
  const orderedIds = orderedCards('home', previewState)
    .map((card) => card.id)
    .filter((id) => id !== 'weekStrip' && id !== 'strengthWeek')
    .filter((id) => !(previewState.settings?.ui?.home?.hidden || []).includes(id));
  const modules = orderedIds.map((id) => renderHomeModule(id, model)).filter(Boolean).join('');
  return `
    <div class="ad-grid">${renderHero(model)}${renderReadinessPanel(model)}</div>
    ${weekStripVisible ? renderStrip(model) : ''}
    ${metricsVisible ? renderMetrics(model) : ''}
    ${modules ? `<div class="ad-modules" aria-label="More from your training">${modules}</div>` : ''}
    <div style="text-align:center;margin-top:1.25rem"><button type="button" class="ad-link" data-action="open-progress">Explore all analytics →</button></div>
  `;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Week (History) screen
   ───────────────────────────────────────────────────────────────────────────── */
function mixTotalsForWeek(week) {
  return MIX_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    minutes: week.metrics[`${category === 'mindBody' ? 'mindBody' : category === 'motorised' ? 'motorised' : category}Minutes`] ?? 0,
    color: modalityFor(category).color,
  })).filter((row) => row.minutes > 0);
}

function renderWeekScreen(model) {
  const week = model.week;
  const maxMinutes = Math.max(...week.days.map((day) => day.minutes), 1);
  const bars = week.days.map((day) => {
    const hasRecorded = day.sessions.length > 0;
    const pendingish = ['planned', 'in_progress', 'missed', 'skipped', 'moved', 'partial', 'substituted'].includes(day.status);
    const meta = hasRecorded ? modalityFor(day.modality) : (pendingish ? MODALITY.planned : MODALITY.rest);
    const height = day.minutes > 0 ? Math.max(4, Math.round((day.minutes / maxMinutes) * 140)) : (pendingish ? 8 : 3);
    const color = day.minutes > 0 ? meta.color : (pendingish ? 'var(--ad-accent)' : 'var(--ad-line-strong)');
    const selected = day.dateISO === selectedDate;
    const statusText = day.outcome?.label || day.status || '';
    return `<button type="button" class="ad-bar${selected ? ' is-selected' : ''}" data-action="open-day" data-date="${day.dateISO}" style="--ad-bar-color:${color}" aria-label="${esc(`${day.weekdayLong} ${day.dayNumber} ${day.monthShort}: ${day.title || 'No activity'}, ${statusText}, ${Math.round(day.minutes)} minutes`)}" aria-pressed="${selected}">
      <b>${Math.round(day.minutes)}</b>
      <i style="height:${height}px"></i>
      <span>${esc(day.weekday)}</span>
    </button>`;
  }).join('');

  const mix = mixTotalsForWeek(week);
  const mixTotal = mix.reduce((sum, row) => sum + row.minutes, 0);
  const stack = mix.length
    ? `<div class="ad-stackbar" role="img" aria-label="Training mix: ${mix.map((row) => `${row.label} ${Math.round(row.minutes)} minutes`).join(', ')}">${mix.map((row) => `<span style="flex:${row.minutes};background:${row.color}"></span>`).join('')}</div>`
    : '<div class="ad-stackbar" aria-hidden="true"><span style="flex:1;background:var(--ad-panel-3)"></span></div>';
  const mixRows = mix.length
    ? mix.map((row) => `<div class="ad-modality-row"><span><i class="ad-dot" style="background:${row.color}"></i>${esc(row.label)}</span><strong>${Math.round(row.minutes)} min</strong></div>`).join('')
    : '<div class="ad-empty"><strong>No activity in this week</strong>Training minutes by modality will appear here.</div>';

  const dayRows = [];
  for (const day of week.days) {
    const sessions = day.sessions.slice().sort((a, b) => (a.startTs || 0) - (b.startTs || 0) || a.title.localeCompare(b.title));
    for (const session of sessions) {
      const meta = modalityFor(session.category);
      dayRows.push(`<button type="button" class="ad-line" data-action="open-activity" data-id="${esc(session.id)}">
        <span class="ad-list__icon" style="--ad-row-color:${meta.color}">${ic(meta.icon)}</span>
        <span class="ad-line__copy"><b>${esc(session.title)}</b><small>${esc(`${day.weekday} ${day.dayNumber} ${day.monthShort} · ${sessionDurationLabel(session.minutes)}`)}${session.activitySubtypeLabel ? ` · ${esc(session.activitySubtypeLabel)}` : ''}</small></span>
        <span class="ad-line__meta">${esc(sessionLoadLabel(session))}</span>
        <span class="ad-list__chevron">${ic('next')}</span>
      </button>`);
    }
    const plannedRows = (day.plannedItems || []).filter((item) => item.status !== 'completed' || !sessions.length);
    for (const item of plannedRows) {
      const pendingish = item.status === 'planned' || item.status === 'in_progress' || item.status === 'unfinished';
      const color = item.status === 'missed' ? 'var(--ad-warning)'
        : (item.status === 'skipped' || item.status === 'moved') ? 'var(--ad-faint)'
          : pendingish ? 'var(--ad-accent)' : 'var(--ad-running)';
      const subParts = [`${day.weekday} ${day.dayNumber} ${day.monthShort}`, item.kindLabel || 'Planned session', item.statusLabel];
      if (item.status === 'substituted' && item.substitutions.length) {
        subParts.push(item.substitutions.map((sub) => `${sub.replacement} for ${sub.replaced}`).join(', '));
      }
      if (item.status === 'moved' && item.movedTo) subParts.push(`moved to ${shortDate(item.movedTo)}`);
      dayRows.push(`<button type="button" class="ad-line${pendingish ? ' ad-line--planned' : ''}" data-action="open-day" data-date="${day.dateISO}">
        <span class="ad-list__icon" style="--ad-row-color:${color}">${ic('plans')}</span>
        <span class="ad-line__copy"><b>${esc(item.title)}</b><small>${esc(subParts.join(' · '))}</small></span>
        <span class="ad-line__meta">${esc(item.statusLabel)}</span>
        <span class="ad-list__chevron">${ic('next')}</span>
      </button>`);
    }
    if (!sessions.length && !plannedRows.length) {
      const meta = MODALITY.rest;
      const label = day.title || 'Rest';
      dayRows.push(`<button type="button" class="ad-line" data-action="open-day" data-date="${day.dateISO}">
        <span class="ad-list__icon" style="--ad-row-color:${meta.color}">${ic(meta.icon)}</span>
        <span class="ad-line__copy"><b>${esc(label)}</b><small>${esc(`${day.weekday} ${day.dayNumber} ${day.monthShort} · Rest day`)}</small></span>
        <span class="ad-line__meta"></span>
        <span class="ad-list__chevron">${ic('next')}</span>
      </button>`);
    }
  }

  // Unified History list for the selected week.
  const categoriesPresent = new Set(week.sessions.map((session) => session.category));
  const filterCategories = ['all', ...MIX_ORDER.filter((category) => categoriesPresent.has(category))];
  const filterChips = filterCategories.map((category) => `<button type="button" class="ad-filter" data-action="set-week-filter" data-filter="${category}" aria-pressed="${weekFilter === category}">${category === 'all' ? 'All modalities' : esc(CATEGORY_LABELS[category])}</button>`).join('');
  const query = weekSearch.trim().toLowerCase();
  const historyRows = week.sessions
    .filter((session) => weekFilter === 'all' || session.category === weekFilter)
    .filter((session) => !query || `${session.title} ${session.categoryLabel} ${session.sourceLabel} ${session.notes}`.toLowerCase().includes(query))
    .slice()
    .sort((a, b) => String(b.localDate).localeCompare(String(a.localDate)) || (b.startTs || 0) - (a.startTs || 0) || a.title.localeCompare(b.title));
  const historyHtml = historyRows.length
    ? `<div class="ad-list">${historyRows.map((session) => {
      const meta = modalityFor(session.category);
      const distance = session.category === 'motorised' && session.recordedDistanceKm != null
        ? ` · ${session.recordedDistanceKm.toFixed(1)} km recorded (motorised)`
        : (session.distanceKm != null && !session.motorised ? ` · ${formatDistanceKm(session.distanceKm, model.athlete.units.distance)}` : '');
      return `<button type="button" class="ad-list__row" data-action="open-activity" data-id="${esc(session.id)}" style="--ad-row-color:${meta.color}">
        <span class="ad-list__icon">${ic(meta.icon)}</span>
        <span class="ad-list__copy"><b>${esc(session.title)}</b><small>${esc(shortDate(session.localDate))} · ${esc(session.categoryLabel)}${session.activitySubtypeLabel ? ` · ${esc(session.activitySubtypeLabel)}` : ''} · ${esc(formatDurationMinutes(session.minutes))} · ${esc(session.sourceLabel)}${esc(distance)}</small></span>
        <span class="ad-list__meta">${esc(sessionLoadLabel(session))}</span>
        <span class="ad-list__chevron">${ic('next')}</span>
      </button>`;
    }).join('')}</div>`
    : `<div class="ad-empty"><strong>No activities match</strong>${week.sessions.length ? 'Try another modality or clear the search.' : 'Nothing was logged in this week.'}</div>`;
  const duplicateNote = week.duplicates.filter((entry) => entry.ambiguous).length
    ? `<div class="ad-banner ad-banner--warn" style="margin-top:.75rem"><b>${plural(week.duplicates.filter((entry) => entry.ambiguous).length, 'possible duplicate')}</b> flagged for review — never auto-merged. Open History to link or confirm separately.</div>`
    : `<p class="ad-note">One physical session is counted once. Ambiguous same-day manual + imported matches are flagged for review, never auto-merged. Editing, deleting with Undo, repeating, renaming and sharing remain in the shipped History detail.</p>`;

  const change = week.isCurrentWeek
    ? `<button type="button" class="ad-link" data-action="week-prev">View last week</button>`
    : '';

  return `
    <div class="ad-grid">
      <div class="ad-stack">
        <section class="ad-panel" aria-labelledby="adTrainingTimeTitle">
          <div class="ad-row"><h2 id="adTrainingTimeTitle">Training time</h2><button type="button" class="ad-link" data-action="open-mix">${esc(formatDurationMinutes(week.metrics.totalMinutes))}</button></div>
          <div class="ad-bars" role="group" aria-label="Minutes per day">${bars}</div>
          <p class="ad-foot" style="padding-bottom:.4rem">Minutes per day · Select a day for details</p>
        </section>
        <section class="ad-panel" aria-labelledby="adTrainingMixTitle">
          <div class="ad-row"><h2 id="adTrainingMixTitle">Training mix</h2><button type="button" class="ad-link" data-action="open-week-review">${esc(plural(week.metrics.sessions, 'session'))}</button></div>
          ${stack}
          ${mixRows}
          ${mix.length ? `<p class="ad-tiny" style="margin-top:.7rem">Total recorded time ${esc(formatDurationMinutes(mixTotal))}. Walking and motorsport stay separate from human-powered running and conditioning.</p>` : ''}
        </section>
      </div>
      <section class="ad-panel" aria-labelledby="adSessionLoadTitle">
        <div class="ad-row"><h2 id="adSessionLoadTitle">Session load</h2><button type="button" class="ad-link" data-action="open-load" data-scope="week">How it adds up ↗</button></div>
        ${(() => {
          const ld = week.metrics.loadDisplay || week.totals.loadDisplay;
          return `<span class="ad-num">${esc(ld.valueText)}${ld.unit ? ` <small>${esc(ld.unit)}</small>` : ''}</span>
            <p class="ad-load-coverage">${esc(ld.coverageText)}${ld.detail ? ` · ${esc(ld.detail)}` : ''}</p>`;
        })()}
        ${dayRows.join('')}
        ${week.sessions.length ? '' : '<p class="ad-note">No sessions logged in this week. Use the arrows above to look at another week.</p>'}
      </section>
    </div>
    <section class="ad-panel" aria-labelledby="adHistoryTitle">
      <div class="ad-row ad-row--wrap"><h2 id="adHistoryTitle">Unified history</h2><button type="button" class="ad-link" data-action="open-week-review">Week review ↗</button></div>
      <div class="ad-row ad-row--wrap" style="margin-top:.75rem">
        <div class="ad-filters" role="group" aria-label="Filter by modality" style="margin:0">${filterChips}</div>
        <label class="ad-sr" for="adWeekSearch">Search this week's activities</label>
        <input class="ad-search" id="adWeekSearch" type="search" placeholder="Search this week" value="${esc(weekSearch)}" autocomplete="off">
      </div>
      <p class="ad-tiny" style="margin-top:.55rem">Showing ${historyRows.length} of ${week.sessions.length} canonical ${week.sessions.length === 1 ? 'session' : 'sessions'}${weekFilter !== 'all' ? ` · ${esc(CATEGORY_LABELS[weekFilter])}` : ''}${query ? ` · matching “${esc(weekSearch.trim())}”` : ''}.</p>
      ${historyHtml}
      ${duplicateNote}
    </section>
    <div style="text-align:center;margin-top:1rem">${change}</div>
  `;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Progress screen
   ───────────────────────────────────────────────────────────────────────────── */
function chartMetricColor(metric) {
  if (!metric) return 'var(--ad-accent)';
  if (metric.kind === 'lift') return 'var(--ad-running)';
  if (metric.kind === 'running' || metric.kind === 'bodyweight' || metric.kind === 'cycling') return 'var(--ad-conditioning)';
  if (metric.kind === 'motorsport') return 'var(--ad-motorised)';
  if (metric.kind === 'goal') return 'var(--ad-record)';
  if (metric.kind === 'consistency') return 'var(--ad-recovery)';
  return 'var(--ad-accent)';
}
function chartPointDisplay(point) {
  if (!point) return '—';
  if (point.display != null) return String(point.display);
  if (point.value == null || !Number.isFinite(Number(point.value))) return '—';
  return String(point.value);
}
function chartPointLabel(point) {
  return point?.label || point?.dateLabel || point?.date || '';
}

function renderAnalyticalModule(module) {
  const disclosure = module.disclosure || {};
  const metricRows = (module.metrics || []).map((row) => `<div class="ad-module-metric"><small>${esc(row.label)}</small><b>${esc(row.value)}</b>${row.note ? `<span>${esc(row.note)}</span>` : ''}</div>`).join('');
  const comparisonRows = (module.comparisons || []).map((row) => `<div class="ad-kv ad-kv--wrap">
      <span>${esc(row.label)}${row.isComparable === false ? ' <span class="ad-chip">Not comparable</span>' : ''}</span>
      <strong>${esc(row.current ?? '—')}${row.previous != null ? ` <small class="ad-muted">← ${esc(row.previous)}</small>` : ''} · <span class="ad-trend__change--${esc(row.direction || 'none')}">${esc(row.text || '—')}</span></strong>
    </div>`).join('');
  const detailRows = (module.details || []).map((row) => `<div class="ad-kv ad-kv--wrap"><span>${esc(row.label)}</span><strong>${esc(row.value)}${row.note ? ` <small class="ad-muted">· ${esc(row.note)}</small>` : ''}</strong></div>`).join('');
  const limitations = (disclosure.limitations || []).length
    ? `<ul class="ad-ul">${disclosure.limitations.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`
    : '<p class="ad-tiny">No additional limitations flagged for this module.</p>';
  const missing = (disclosure.missing || []).length
    ? `<ul class="ad-ul">${disclosure.missing.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`
    : '<p class="ad-tiny">No missing-data flags for this range.</p>';
  return `<details class="ad-accordion__item${module.partial ? ' is-partial' : ''}" data-module="${esc(module.id)}">
    <summary>
      <span class="ad-accordion__copy">
        <span class="ad-eyebrow">${esc(module.eyebrow)}${module.partial ? ' · Partial period' : ''}</span>
        <b>${esc(module.title)}</b>
        <small>${esc(module.summary)}</small>
      </span>
      <span class="ad-accordion__value"><strong>${esc(module.headline)}</strong><small>${esc(module.headlineLabel)}</small></span>
      <span class="ad-accordion__chev">${ic('chevron')}</span>
    </summary>
    <div class="ad-accordion__body">
      <p class="ad-tiny"><b>Range:</b> ${esc(module.rangeLabel || '—')}${module.previousLabel ? ` · <b>Previous:</b> ${esc(module.previousLabel)}` : ''}</p>
      ${module.partial ? `<p class="ad-tiny ad-partial-note"><b>Partial period:</b> ${esc(module.partialNote || 'Period is incomplete or includes today.')}</p>` : ''}
      ${module.empty
        ? `<div class="ad-empty"><strong>${esc(module.emptyHeadline || 'No data in this range')}</strong>${esc(module.summary)}</div>`
        : `${metricRows ? `<div class="ad-module-metrics">${metricRows}</div>` : ''}
           ${comparisonRows ? `<div class="ad-module-block"><h3>Previous-period comparison</h3>${comparisonRows}</div>` : ''}
           ${detailRows ? `<div class="ad-module-block"><h3>Details</h3>${detailRows}</div>` : ''}`}
      ${(module.notes || []).length ? `<div class="ad-module-block">${module.notes.map((line) => `<p class="ad-note">${esc(line)}</p>`).join('')}</div>` : ''}
      <div class="ad-disclosure">
        <h3>Calculation &amp; disclosure</h3>
        <p><b>Source owners:</b> ${esc(disclosure.source || 'Not stated')}</p>
        <p><b>Calculation:</b> ${esc(disclosure.calculation || 'Not stated')}</p>
        <p><b>Freshness:</b> ${esc(disclosure.freshness || 'Not recorded')}</p>
        <p><b>Coverage:</b> ${esc(disclosure.coverage || 'Not available')}</p>
        <div><b>Limitations:</b>${limitations}</div>
        <div><b>Missing data:</b>${missing}</div>
      </div>
    </div>
  </details>`;
}

function renderAnalyticalModules(modules) {
  if (!modules || !modules.length) return '';
  return `<section class="ad-panel ad-explore" aria-labelledby="adExploreTitle">
    <div class="ad-row ad-row--wrap"><div><div class="ad-eyebrow">Analytical depth</div><h2 id="adExploreTitle">Explore your data</h2></div><span class="ad-tiny">${modules.length} expandable modules</span></div>
    <p class="ad-note">Each module uses the same selected range and previous-period comparison, states partial periods, and discloses its canonical owner, calculation, freshness, coverage, limitations and missing data.</p>
    <div class="ad-accordion">${modules.map(renderAnalyticalModule).join('')}</div>
  </section>`;
}

function renderProgressScreen(model) {
  const progress = model.progress;
  const chart = progress.chartMetrics[selectedMetric]
    || progress.chartMetrics[progress.defaultChartMetric]
    || progress.chartMetrics[progress.chartMetricOrder[0]]
    || progress.chartMetrics.load;
  const activeMetric = chart.id;
  const color = chartMetricColor(chart);
  const rangeId = typeof rangeSelection === 'string' ? rangeSelection : rangeSelection?.id || '30d';
  const presetButtons = [['7d', '7D'], ['30d', '30D'], ['3m', '3M'], ['1y', '1Y'], ['all', 'All']]
    .map(([id, label]) => `<button type="button" class="ad-switch__btn${rangeId === id ? ' is-on' : ''}" data-action="set-range" data-range="${id}" aria-pressed="${rangeId === id}">${label}</button>`).join('');
  const metricButtons = (progress.chartMetricOrder || []).map((id) => progress.chartMetrics[id])
    .filter(Boolean)
    .map((metric) => `<button type="button" class="ad-switch__btn${activeMetric === metric.id ? ' is-on' : ''}" data-action="set-metric" data-metric="${esc(metric.id)}" aria-pressed="${activeMetric === metric.id}">${esc(metric.switchLabel || metric.label)}</button>`).join('');
  const points = chart.points || [];
  const hasChart = chart.hasData && points.some((point) => point.value != null && Number.isFinite(Number(point.value)));
  const chartSvg = hasChart
    ? lineChart(points, color, {
      lowerIsBetter: chart.lowerIsBetter,
      label: `${chart.label} over ${progress.rangeLabel}: ${chart.valueText} ${chart.unit || ''}. ${chart.change?.text || ''}.`,
    })
    : '';
  const valueTicks = points.length && points.length <= 7
    ? points.map((point) => `<span>${esc(chartPointDisplay(point))}</span>`).join('')
    : (points.length > 7 ? [0, Math.floor((points.length - 1) / 2), points.length - 1]
      .map((index) => `<span>${esc(chartPointDisplay(points[index]))}</span>`).join('') : '');
  const hasTopSetColumn = (chart.kind === 'lift' || chart.kind === 'goal') && points.some((point) => point.actual != null);
  const dataTableRows = points.map((point) => `<tr><td>${esc(chartPointLabel(point))}</td><td>${esc(chartPointDisplay(point))}</td>${hasTopSetColumn ? `<td>${point.actual != null ? esc(`${point.actual} ${model.athlete.units.weight} × ${point.reps ?? '—'}`) : '—'}</td>` : ''}</tr>`).join('');
  const chartContent = hasChart
    ? `${chartSvg}
       <div class="ad-ticks">${valueTicks}</div>
       <div class="ad-period-labels"><span>${esc(shortDate(progress.range.startISO) || 'Start')}</span><span>${progress.isPartial ? 'Selected partial period' : 'Selected period'}</span><span>${esc(shortDate(progress.range.endISO) || 'Today')}</span></div>
       ${chart.sub ? `<p class="ad-chart-sub">${esc(chart.sub)}</p>` : ''}
       ${chart.detail ? `<p class="ad-note">${esc(chart.detail)}</p>` : ''}
       <details class="ad-details"><summary>Table &amp; how it is calculated</summary><div class="ad-details__body">
         <p class="ad-note">${esc(chart.note)}</p>
         ${progress.isPartial ? `<p class="ad-tiny ad-partial-note"><b>Partial period:</b> ${esc(progress.periodNote)}</p>` : ''}
         <div class="ad-scroll-x"><table class="ad-table"><thead><tr><th>Period</th><th>Value</th>${hasTopSetColumn ? '<th>Latest top set</th>' : ''}</tr></thead><tbody>${dataTableRows}</tbody></table></div>
       </div></details>`
    : `<div class="ad-empty" style="margin-top:1rem"><strong>${esc(chart.emptyHeadline || `No data for ${chart.label.toLowerCase()} in this range`)}</strong>${chart.sub ? `<span>${esc(chart.sub)}</span><br>` : ''}${esc(chart.note)}</div>`;

  const goalsHtml = progress.strength.goals.length
    ? progress.strength.goals.map((goal) => {
      const isActual = goal.goalType === 'actual';
      const current = isActual
        ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps}` : '—')
        : (goal.currentE1rm != null ? `${Math.round(goal.currentE1rm * 10) / 10} ${goal.unit} est. 1RM` : '—');
      const meta = isActual
        ? `${goal.statusLabel} · target ${goal.targetWeight} ${goal.unit} × ${goal.targetReps}${goal.currentE1rm != null ? ` · est. 1RM ${Math.round(goal.currentE1rm * 10) / 10} ${goal.unit} is context only` : ''}`
        : `${goal.statusLabel} · target ${goal.targetE1rm} ${goal.unit} est. 1RM`;
      return `<button type="button" class="ad-goal" data-action="open-lift" data-goal-id="${esc(goal.id)}" aria-label="${esc(`${goal.label}: ${current}, ${meta}`)}">
        <span class="ad-goal__row"><b>${esc(goal.label)}</b><small>${esc(isActual ? 'Actual rep goal' : 'Estimated 1RM goal')}</small></span>
        <span class="ad-bar-track"><span class="ad-bar-fill" style="width:${Math.max(0, Math.min(100, goal.pct))}%"></span></span>
        <small class="ad-goal__meta">${esc(current)} · ${esc(meta)}</small>
      </button>`;
    }).join('')
    : '<div class="ad-empty"><strong>No strength goals set</strong>Add actual rep-specific goals or estimated 1RM targets when the additive goal editor is approved; existing numeric prGoals are still read as estimated 1RM targets.</div>';

  const summary = progress.summary;
  const unit = model.athlete.units.weight;
  const topRunning = progress.muscle.topMuscles[0];
  const bw = progress.bodyweight;
  const moreCells = [
    [plural(summary.sessionCount, 'session').replace('1 sessions', '1 session'), 'Sessions'],
    [formatDurationMinutes(summary.totalMinutes), 'Training time'],
    [`${formatNumber(summary.volumeKg)} ${unit}`, 'Volume lifted'],
    [formatNumber(summary.workingSets), 'Working sets'],
    [String(summary.activeDays), 'Active days'],
  ].map(([value, label]) => `<div class="ad-more-cell"><b>${esc(value)}</b><span>${esc(label)}</span></div>`).join('');

  const last7Load = model.today.last7.totals.loadDisplay;
  const moreRows = [
    {
      kind: 'running',
      iconName: 'run',
      color: 'var(--ad-running)',
      title: 'Running & conditioning',
      meta: progress.running.runKm > 0 ? formatDistanceKm(progress.running.runKm, model.athlete.units.distance) : '—',
      sub: `${plural(progress.running.runs, 'run')} · ${formatPace(progress.running.paceSecPerKm) || 'No eligible pace'} · Conditioning ${formatDurationMinutes(progress.conditioning.minutes)}${progress.conditioning.highIntensityMinutes != null ? ` · ${progress.conditioning.highIntensityMinutes} min high intensity` : ' · HR zones not recorded'}`,
    },
    {
      kind: 'motorsport',
      iconName: 'bike',
      color: 'var(--ad-motorised)',
      title: 'Motorsport · separate',
      meta: formatDurationMinutes(progress.motorsport.minutes),
      sub: `${plural(progress.motorsport.sessions, 'session')}${progress.motorsport.recordedDistanceM ? ` · ${(progress.motorsport.recordedDistanceM / 1000).toFixed(1)} km recorded (not human-powered)` : ' · no recorded distance'} · physiology retained separately`,
    },
    {
      kind: 'muscle',
      iconName: 'train',
      color: 'var(--ad-strength)',
      title: 'Muscle exposure',
      meta: topRunning ? `${topRunning.credits} credits` : '—',
      sub: topRunning ? `${topRunning.name} leads · ${plural(progress.muscle.topMuscles.length, 'muscle')} with logged sets · heuristic set credits` : 'No logged strength sets in the last completed week',
    },
    {
      kind: 'bodyweight',
      iconName: 'pulse',
      color: 'var(--ad-recovery)',
      title: 'Bodyweight & goal',
      meta: bw.latest ? formatWeightValue(bw.latest.weight, bw.unit) : '—',
      sub: bw.latest ? `7-day avg ${bw.average7 != null ? formatWeightValue(bw.average7, bw.unit) : '—'}${bw.targetWeight ? ` · target ${formatWeightValue(bw.targetWeight, bw.unit)}` : ''}` : 'No weigh-ins yet · no ETA prediction',
    },
    {
      kind: 'recovery',
      iconName: 'rest',
      color: 'var(--ad-accent)',
      title: 'Recovery & load',
      meta: model.today.readiness.hasScore ? `${model.today.readiness.score}/100` : (model.today.readiness.baselineBuilding ? 'Baseline' : 'No score'),
      sub: `${model.today.readiness.status || 'No readiness'} · last 7 completed days load ${last7Load.valueText}${last7Load.unit ? ` ${last7Load.unit}` : ''} (${last7Load.coverageText})`,
    },
    {
      kind: 'balance',
      iconName: 'progress',
      color: 'var(--ad-running)',
      title: 'Training balance',
      meta: progress.balance.hasData ? `${progress.balance.strengthSharePct}% strength` : 'No split',
      sub: progress.balance.hasData ? `${progress.balance.basisLabel} · endurance ${progress.balance.enduranceSharePct}%` : 'Both strength and endurance need measured work in this range',
    },
    {
      kind: 'records',
      iconName: 'plans',
      color: 'var(--ad-record)',
      title: 'Records & data quality',
      meta: `${progress.strength.records.rows.length} tracked bests`,
      sub: `${plural(progress.provenance.unratedSessions, 'unrated session')} · ${progress.provenance.ambiguousDuplicates ? `${progress.provenance.ambiguousDuplicates} possible duplicates` : 'no duplicate flags'} · ${progress.provenance.missingPhysiology} without sensor evidence`,
    },
  ].map((row) => `<button type="button" class="ad-list__row" data-action="open-more" data-kind="${row.kind}" style="--ad-row-color:${row.color}">
      <span class="ad-list__icon">${ic(row.iconName)}</span>
      <span class="ad-list__copy"><b>${esc(row.title)}</b><small>${esc(row.sub)}</small></span>
      <span class="ad-list__meta">${esc(row.meta)}</span>
      <span class="ad-list__chevron">${ic('next')}</span>
    </button>`).join('');

  return `
    <section class="ad-panel ad-mainchart" aria-labelledby="adTrendTitle">
      <div class="ad-chart-controls">
        <div class="ad-switch" role="group" aria-label="Progress metric">${metricButtons}</div>
        <div class="ad-controls-right">
          <div class="ad-switch ad-switch--small" role="group" aria-label="Date range">${presetButtons}</div>
          <button type="button" class="ad-filter" data-action="open-custom-range" aria-pressed="${rangeId === 'custom'}">Custom…</button>
        </div>
      </div>
      <div class="ad-trend">
        <div class="ad-row"><h2 id="adTrendTitle">${esc(chart.label)}</h2><button type="button" class="ad-link" data-action="open-all-values">All values ↗</button></div>
        <span class="ad-value-xl">${esc(chart.valueText)} ${chart.unit ? `<small style="font-size:.42em;letter-spacing:0;font-weight:500;color:var(--ad-muted)">${esc(chart.unit)}</small>` : ''}</span>
        <span class="ad-trend__change ad-trend__change--${esc(chart.change?.direction || 'none')}" style="display:block">${esc(chart.change?.text || '')}</span>
        ${chart.sub ? `<p class="ad-chart-sub">${esc(chart.sub)}</p>` : ''}
        ${chartContent}
      </div>
    </section>
    <div class="ad-grid">
      <section class="ad-panel" aria-labelledby="adGoalsTitle">
        <div class="ad-row"><h2 id="adGoalsTitle">Strength goals</h2><span class="ad-tiny">actual &amp; estimated 1RM (${esc(unit)})</span></div>
        <div class="ad-goals">${goalsHtml}</div>
        <p class="ad-note">Actual rep goals require an observed working set at or above the target load and reps; estimated 1RM never marks an actual goal achieved.</p>
      </section>
      ${renderReadinessPanel(model, { titleId: 'adReadinessProgressTitle' })}
    </div>
    ${renderStrip(model)}
    <section class="ad-panel" style="margin-top:1.125rem" aria-labelledby="adMoreTitle">
      <div class="ad-row"><h2 id="adMoreTitle">More from your training</h2><button type="button" class="ad-link" data-action="open-more" data-kind="summary">Range summary ↗</button></div>
      <div class="ad-more-grid">${moreCells}</div>
      <div class="ad-list">${moreRows}</div>
      <p class="ad-note">${esc(progress.rangeLabel)} · previous period: ${progress.previousRangeLabel ? esc(progress.previousRangeLabel) : 'none (all-time range)'} · every comparison uses an equal-length window.${progress.isPartial ? ' This selected period is partial.' : ''}</p>
    </section>
    ${renderAnalyticalModules(progress.modules)}
  `;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Dialogs / sheets — read-only drill-downs
   ───────────────────────────────────────────────────────────────────────────── */
function sheetBody(title, body, { eyebrow = '', actions = '' } = {}) {
  return `<div class="ad-dialog__head">
    <div>${eyebrow ? `<div class="ad-eyebrow">${esc(eyebrow)}</div>` : ''}<h2 id="adSheetTitle">${esc(title)}</h2></div>
    <button type="button" class="ad-dialog__close" data-action="close-sheet" aria-label="Close">${ic('close')}</button>
  </div>${body}${actions ? `<div class="ad-dialog__actions">${actions}</div>` : ''}`;
}
function showSheet(content, { trigger = null, lookup = null } = {}) {
  const dialog = /** @type {HTMLDialogElement|null} */ (document.getElementById('adSheet'));
  if (!dialog) return;
  dialog.innerHTML = content;
  if (trigger) {
    sheetTrigger = trigger;
    sheetTriggerLookup = null;
  } else if (!dialog.open) {
    sheetTrigger = null;
    sheetTriggerLookup = lookup;
  } else if (lookup) {
    sheetTriggerLookup = lookup;
  }
  if (!dialog.open) {
    try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
  }
}
function closeSheet() {
  const dialog = /** @type {HTMLDialogElement|null} */ (document.getElementById('adSheet'));
  if (dialog?.open) dialog.close();
}
function restoreSheetFocus() {
  const find = (lookup) => {
    if (!lookup) return null;
    const nodes = [...document.querySelectorAll(`[data-action="${lookup.action}"]`)];
    return nodes.find((node) => Object.entries(lookup).every(([key, value]) => key === 'action' || node.dataset[key] === value)) || null;
  };
  const target = (sheetTrigger && sheetTrigger.isConnected) ? sheetTrigger : find(sheetTriggerLookup);
  sheetTrigger = null;
  sheetTriggerLookup = null;
  if (target && typeof target.focus === 'function') target.focus();
}
function lookupFromElement(el) {
  if (!el || !el.dataset || !el.dataset.action) return null;
  const lookup = { action: el.dataset.action };
  for (const key of ['date', 'id', 'metric', 'kind', 'lift', 'goalId', 'indicatorId', 'dir', 'surface', 'range', 'filter']) {
    if (el.dataset[key] != null) lookup[key] = el.dataset[key];
  }
  return lookup;
}

function factGrid(items) {
  return `<div class="ad-facts">${items.map(([label, value]) => `<div class="ad-fact"><small>${esc(label)}</small><b>${esc(value)}</b></div>`).join('')}</div>`;
}
function kvRows(rows) {
  return rows.map(([label, value]) => `<div class="ad-kv ad-kv--wrap"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('');
}

function openBriefingSheet(trigger) {
  const model = getModel();
  const today = model.today;
  const reasons = today.briefing.reasons.map((reason) => `<div class="ad-reason">
    <span class="ad-reason__dot ad-reason__dot--${reason.tone}"></span>
    <div><strong>${esc(reason.label)} · ${esc(reason.value)}</strong><small>${esc(reason.note)}</small><small>${esc(reason.source)} · ${esc(reason.provenance)}</small></div>
  </div>`).join('');
  const missing = today.briefing.missing;
  const missingText = missing?.hasNonLoadSignal
    ? 'Recovery readings and/or check-in are present. Missing values are never treated as poor recovery.'
    : 'No wearable or check-in recovery signals yet. Readiness will stay unscored until enough evidence exists.';
  showSheet(sheetBody('Daily briefing', `
    <p><strong>${esc(today.briefing.headline)}.</strong> ${esc(today.briefing.summary)}</p>
    <div class="ad-dialog__section"><h3>Why today looks like this</h3>${reasons}</div>
    <div class="ad-dialog__section"><h3>What is missing</h3><p>${esc(missingText)}</p><p>${esc(today.briefing.updatedText || 'No recent readings')} · ${esc(today.briefing.readinessText)}</p></div>
    <p class="ad-tiny">Local-first and read-only. Readiness is a product heuristic, not a medical diagnosis; today's plan is owned by the existing coaching decision, not this briefing.</p>
  `, { eyebrow: today.dateLabel, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Continue</button>' }), { trigger });
}

function openReadinessSheet(trigger) {
  const model = getModel();
  const r = model.today.readiness;
  const band = r.score != null ? readinessBand(r.score) : null;
  const bandScale = READINESS_BANDS.map((entry) => `<span class="ad-chip${band && band.key === entry.key ? ' ad-chip--accent' : ''}">${esc(entry.label)} ${entry.from}–${entry.to}</span>`).join(' ');
  const rows = r.rows.map((row) => kvRows([[`${row.label} · ${row.stateText}`, row.valueText || row.stateText || '—']])).join('');
  const changes = (r.changes || []).length
    ? `<ul class="ad-ul">${r.changes.map((change) => `<li><b>${esc(change.label)}</b>: ${esc(change.line)}</li>`).join('')}</ul>`
    : '<p>No meaningful deviations from your own recent range.</p>';
  const gaps = (r.snapshot?.recoveryEvidence?.dataGaps || []);
  const gapList = gaps.length
    ? `<ul class="ad-ul">${gaps.slice(0, 8).map((gap) => `<li><b>${esc(gap.label)}</b>: ${esc(gap.explanation)}</li>`).join('')}</ul>`
    : '<p>No recorded gaps for the configured recovery signals.</p>';
  const updated = r.updatedText || 'No recent readings';
  const sentence = r.sentence || (r.baselineBuilding ? 'Keep logging workouts and check-ins; readiness starts once there is enough history.' : 'No readiness score yet.');
  showSheet(sheetBody('Readiness', `
    <div class="ad-row ad-row--wrap" style="margin-bottom:.5rem">
      <span class="ad-value-xl">${r.score != null ? esc(r.score) : '—'} <small style="font-size:.42em;letter-spacing:0;color:var(--ad-muted)">/ 100</small></span>
      <span class="ad-chip ad-chip--accent">${esc(r.status || 'No score')}</span>
    </div>
    <p>${esc(sentence)}</p>
    <div class="ad-dialog__section"><h3>Scale &amp; confidence</h3><div class="ad-row ad-row--wrap">${bandScale}</div><p>${esc(updated)} · ${esc(r.confidence || 'none')} confidence · ${esc(plural(r.inputCount, 'usable signal'))}${r.limiting ? ` · limiting: ${esc(r.limiting)}` : ''}</p></div>
    <div class="ad-dialog__section"><h3>Your usual range</h3>${r.rows.length ? rows : '<p>No recent readings yet.</p>'}</div>
    <div class="ad-dialog__section"><h3>What changed</h3>${changes}</div>
    <div class="ad-dialog__section"><h3>Missing or stale inputs</h3>${gapList}</div>
    <p class="ad-tiny">Compared with your own recent baseline using robust median/MAD statistics. Consumer wearable values are estimates; this is not a diagnosis, injury prediction or medical clearance. Garmin Connect is preferred over Health Connect and conflicting sources are named, never averaged.</p>
  `, { eyebrow: model.today.dateLabel, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openTrainSheet(trigger) {
  const model = getModel();
  const decision = model.today.decision;
  const preview = decision.preview || [];
  const exercises = preview.length
    ? preview.map((item) => `<div class="ad-kv ad-kv--wrap"><span>${esc(item.name)}</span><strong>${esc(`${item.sets} × ${item.reps}${item.weight ? ` · ${item.weight} kg` : ''}${item.restSec ? ` · ${Math.round(item.restSec / 60)} min rest` : ''}`)}</strong></div>`).join('')
    : `<p>${esc(decision.guidance || decision.subtitle || 'No structured workout is scheduled for today.')}</p>`;
  showSheet(sheetBody('Train · preserved production surface', `
    <p><strong>${esc(decision.title)}</strong>${decision.meta ? ` · ${esc(decision.meta)}` : ''}</p>
    ${decision.subtitle ? `<p>${esc(decision.subtitle)}</p>` : ''}
    <div class="ad-dialog__section"><h3>Today’s prescription from the existing model</h3>${exercises}</div>
    <div class="ad-dialog__section"><h3>Preserved in 0.42</h3><p>The shipped Train logger, active workout cockpit, GPS run/walk logger, manual activity sheet, conditioning timer, FIT import, exercise library, routines and scheduling stay as delivered. This Phase A preview is read-only and does not start or record a session.</p></div>
    <p class="ad-tiny">The production action behind this decision remains <b>${esc(decision.primary?.label || 'Open Train')}</b> with the existing pause/resume, offline save and native Back contracts.</p>
  `, { eyebrow: 'Train', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openPreservedSheet(surface, trigger) {
  const train = surface === 'train';
  const title = train ? 'Train · preserved production surface' : 'Plans · preserved production surface';
  const body = train
    ? `<p><strong>Train</strong> remains the home of today’s prescription, quick starts (Run, Walk, Fast, Conditioning), the active workout logger, rest timers, exercise library and activity recording.</p>
       <ul class="ad-ul">
         <li><b>Active workout</b> — set logging, previous values, suggestions, rest dock, supersets, substitutions, pause/resume and Finish review.</li>
         <li><b>Record without friction</b> — GPS run/walk, manual run logger, manual activity sheet, conditioning timer, FIT/Garmin import.</li>
         <li><b>Library &amp; routines</b> — 5,718 exercise entries, filters, technique guides, custom exercises and reusable routines.</li>
       </ul>
       <p>The dashboard preview links into this flow through Today’s primary action; no production route, logger or data store is replaced.</p>`
    : `<p><strong>Plans</strong> remains the home of your active block, plan calendar, plan analytics, Discover, plan editor, revisions, routines and JSON exchange.</p>
       <ul class="ad-ul">
         <li><b>Plan</b> — activation, start-date anchor, phases/deloads, week overrides, schedule moves/skips and copies.</li>
         <li><b>Progress</b> — planned vs logged sessions/sets/minutes/volume, adherence, modality and muscle projection, reversible revisions.</li>
         <li><b>Library</b> — saved/active/finished plans, archive/restore, routines and folders; no cloud account or sync.</li>
       </ul>
       <p>This preview does not edit or activate plans. Every existing destination and action remains in the shipped Plans surface.</p>`;
  showSheet(sheetBody(title, `
    ${body}
    <p class="ad-tiny">Navigation preserved: Home, Train, Progress and Plans remain the four primary destinations; History opens from Home/Progress links and Settings remains the Home gear.</p>
  `, { eyebrow: train ? 'Train' : 'Plans', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openDaySheet(dateISO, trigger) {
  const model = getModel();
  const day = model.week.days.find((entry) => entry.dateISO === dateISO)
    || model.today.last7.days.find((entry) => entry.dateISO === dateISO);
  if (!day) return;
  const sessions = day.sessions || [];
  const planned = day.plannedItems || [];
  const ld = day.loadSummary || day.totals?.loadDisplay || null;
  const statusLabel = day.outcome?.label || (day.status === 'completed' ? 'Completed' : day.status === 'recorded' ? 'Recorded' : day.status === 'rest' ? 'Rest' : day.status === 'planned' ? 'Planned' : day.status || '');
  const recordedHtml = sessions.length
    ? `<div class="ad-dialog__section"><h3>Recorded sessions</h3><div class="ad-list">${sessions.slice().sort((a, b) => (a.startTs || 0) - (b.startTs || 0) || a.title.localeCompare(b.title)).map((session) => {
      const meta = modalityFor(session.category);
      return `<button type="button" class="ad-list__row" data-action="open-activity" data-id="${esc(session.id)}" style="--ad-row-color:${meta.color}">
        <span class="ad-list__icon">${ic(meta.icon)}</span>
        <span class="ad-list__copy"><b>${esc(session.title)}</b><small>${esc(formatDurationMinutes(session.minutes))} · ${esc(sessionLoadLabel(session))}${session.rpe != null ? ` · RPE ${session.rpe}` : ' · effort unknown'} · ${esc(session.sourceLabel)}</small></span>
        <span class="ad-list__chevron">${ic('next')}</span>
      </button>`;
    }).join('')}</div></div>`
    : '';
  const plannedHtml = planned.length
    ? `<div class="ad-dialog__section"><h3>Planned sessions</h3>${planned.map((item) => {
      const notes = [];
      if (item.kindLabel) notes.push(item.kindLabel);
      if (item.status === 'substituted' && item.substitutions.length) {
        notes.push(item.substitutions.map((sub) => `${sub.replacement} for ${sub.replaced}`).join(', '));
      }
      if (item.status === 'moved' && item.movedTo) notes.push(`moved to ${shortDate(item.movedTo)}`);
      if (item.carryover) notes.push('carried over');
      return `<div class="ad-kv ad-kv--wrap"><span>${esc(item.title)} <span class="ad-chip">${esc(item.statusLabel)}</span></span><strong>${esc(notes.join(' · ') || 'Planned session')}</strong></div>`;
    }).join('')}</div>`
    : '';
  const emptyHtml = !sessions.length && !planned.length
    ? `<div class="ad-empty"><strong>No activity logged</strong>${esc(model.today.decision.state === 'rest' && day.isToday ? 'Planned rest day.' : 'Nothing was logged on this date.')}</div>`
    : '';
  const facts = [
    ['Date', `${day.weekdayLong || day.weekday} ${day.dayNumber} ${day.monthShort}`],
    ['Day state', statusLabel || '—'],
    ['Recorded time', day.minutes > 0 ? formatDurationMinutes(day.minutes) : '—'],
    ['Load', ld && ld.state !== 'empty' ? `${ld.valueText}${ld.unit ? ` ${ld.unit}` : ''}` : '—'],
    ['Rated coverage', ld && ld.state !== 'empty' ? ld.coverageText : 'No sessions'],
    ['Recorded / planned', `${sessions.length} recorded · ${planned.filter((item) => item.isPending).length} outstanding`],
  ];
  showSheet(sheetBody(day.title || sessions[0]?.title || 'Day detail', `
    <div class="ad-dialog__section"><h3>Planned vs recorded</h3>${factGrid(facts)}</div>
    ${recordedHtml}
    ${plannedHtml}
    ${emptyHtml}
    <p class="ad-tiny">Recorded sessions come from canonical activity accounting (one physical session counted once). Planned, missed, skipped, moved and substituted states come from the EffectiveDay owner and explicit substitution metadata; an unrelated recorded activity never hides an outstanding planned session.</p>
  `, { eyebrow: `${day.weekdayLong || day.weekday} · ${shortDate(dateISO)}`, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openActivitySheet(sessionId, trigger) {
  const model = getModel();
  const detail = getDetail(sessionId);
  if (!detail) {
    showSheet(sheetBody('Activity unavailable', '<p>This activity is not present in the canonical accounting window.</p>', {
      eyebrow: 'History', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>',
    }), { trigger });
    return;
  }
  const { session, contribution } = detail;
  const meta = modalityFor(session.category);
  const unit = model.athlete.units.distance;
  const distanceFact = session.category === 'motorised'
    ? (session.recordedDistanceKm != null ? `${session.recordedDistanceKm.toFixed(1)} km recorded` : '—')
    : (session.distanceKm != null ? formatDistanceKm(session.distanceKm, unit) : '—');
  const facts = [
    ['Duration', session.minutes > 0 ? formatDurationMinutes(session.minutes) : 'Not recorded'],
    ['Session RPE', session.rpe != null ? `${session.rpe} / 10` : 'Not recorded'],
    ['sRPE load', session.loadKnown ? `${Math.round(session.load)} pts` : 'Not calculated · effort unknown'],
    ['Source', session.sourceLabel],
    [session.category === 'motorised' ? 'Recorded distance' : 'Distance', distanceFact],
    ['Avg HR', session.avgHR != null ? `${Math.round(session.avgHR)} bpm` : '—'],
    ['HR zones 4–5', session.highIntensityMinutes != null ? `${session.highIntensityMinutes.toFixed(1)} min` : 'Not available'],
    ['Data confidence', contribution.confidence],
  ];
  const metrics = contribution.metrics || {};
  const contributionRows = [
    ['Duration', `${metrics.durationMinutes != null ? Math.round(metrics.durationMinutes * 10) / 10 : 0} min`],
    ['Strength minutes', `${Math.round(metrics.strengthMinutes || 0)} min`],
    ['Running minutes', `${Math.round(metrics.runningMinutes || 0)} min`],
    ['Conditioning minutes', `${Math.round(metrics.conditioningMinutes || 0)} min`],
    ['Walking minutes', `${Math.round(metrics.walkingMinutes || 0)} min`],
    ['Endurance minutes', `${Math.round(metrics.enduranceMinutes || 0)} min`],
    ['Motorised minutes', `${Math.round(metrics.motorisedMinutes || 0)} min`],
    ['Mind-body minutes', `${Math.round(metrics.mindBodyMinutes || 0)} min`],
    ['Provider training load', metrics.providerTrainingLoad != null ? `${metrics.providerTrainingLoad} (provider units)` : 'Not supplied'],
    ['Aerobic / anaerobic TE', metrics.aerobicTrainingEffect != null || metrics.anaerobicTrainingEffect != null
      ? `${metrics.aerobicTrainingEffect ?? '—'} / ${metrics.anaerobicTrainingEffect ?? '—'}` : 'Not supplied'],
  ];
  const missing = (contribution.missingEvidence || []).length
    ? `<ul class="ad-ul">${contribution.missingEvidence.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`
    : '<p>No missing evidence flags for this record.</p>';
  const limitations = (contribution.limitations || []).length
    ? `<ul class="ad-ul">${contribution.limitations.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`
    : '';
  const reconciliation = contribution.reconciliation?.length
    ? `<div class="ad-banner" style="margin-top:.75rem"><b>Reconciled once.</b> ${esc(contribution.reconciliation.map((entry) => entry.reason).join(' '))}</div>`
    : (contribution.needsDuplicateReview
      ? '<div class="ad-banner ad-banner--warn" style="margin-top:.75rem"><b>Possible duplicate — review needed.</b> This same-day manual/imported pair is flagged, never auto-merged.</div>'
      : '');
  showSheet(sheetBody(session.title, `
    <p><span class="ad-chip ad-chip--${esc(session.category)}">${esc(session.categoryLabel)}</span> ${session.activitySubtypeLabel ? `<span class="ad-chip">${esc(session.activitySubtypeLabel)}</span> ` : ''}<span class="ad-chip">${esc(session.sourceLabel)}</span></p>
    ${factGrid(facts)}
    <div class="ad-dialog__section"><h3>Canonical contribution</h3>
      <p>${contribution.included ? 'Included once in training load, history and analytics.' : 'Not counted as a separate physical session.'} ${session.category === 'motorised' ? 'Motorised: recorded distance and physiology stay separate from human-powered metrics.' : ''}</p>
      ${kvRows(contributionRows)}
      ${reconciliation}
    </div>
    <div class="ad-dialog__section"><h3>Missing evidence</h3>${missing}${limitations ? `<h3 style="margin-top:.75rem">Limitations</h3>${limitations}` : ''}</div>
    <div class="ad-dialog__section"><h3>Provenance</h3>${kvRows([
      ['Data origin', contribution.dataOrigin || session.origin],
      ['Confidence', contribution.confidence],
      ['Completeness', `${contribution.completenessPct ?? 0}%`],
      ['RPE source', session.rpeSource || 'Not recorded'],
      ['Supervision / notes', session.notes || 'None'],
    ])}</div>
    <p class="ad-tiny">Read-only preview. Editing, delete with Undo, repeat, share and rename remain in the shipped History detail. Session-RPE load is RPE × minutes only when both are known; device physiology is an estimate.</p>
  `, { eyebrow: `${shortDate(session.localDate)} · ${session.categoryLabel}`, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openLoadSheet(scope, trigger) {
  const model = getModel();
  const week = model.week;
  const isRange = scope === 'range';
  const rawSessions = isRange ? model.progress.totals.sessions : week.sessions;
  const sessions = rawSessions.map((session) => ({
    title: session.title || 'Session',
    localDate: session.localDate || '',
    rpe: session.rpe,
    load: Number(session.load) || 0,
    minutes: session.minutes != null ? Number(session.minutes) : (Number(session.durationSec) || 0) / 60,
    loadKnown: session.loadKnown != null ? session.loadKnown : (session.rpe != null && Number(session.durationSec) > 0),
  }));
  const rated = sessions.filter((session) => session.loadKnown);
  const unknown = sessions.filter((session) => !session.loadKnown);
  const rows = rated.map((session) => kvRows([[`${session.title} · ${shortDate(session.localDate)}`, `${Math.round(session.minutes * 10) / 10} min × RPE ${session.rpe} = ${Math.round(session.load)} pts`]])).join('');
  const unknownRows = unknown.map((session) => kvRows([[`${session.title} · ${shortDate(session.localDate)}`, session.rpe != null
    ? `${Math.round(session.minutes * 10) / 10} min · RPE ${session.rpe} but duration missing — load not calculated`
    : `${Math.round(session.minutes * 10) / 10} min · Unrated (effort unknown, not zero)`]])).join('');
  const ld = isRange ? model.progress.totals.loadDisplay : week.metrics.loadDisplay;
  const total = rated.reduce((sum, session) => sum + session.load, 0);
  showSheet(sheetBody('How load adds up', `
    <span class="ad-value-xl">${esc(ld.state === 'empty' ? '—' : ld.valueText)} ${ld.unit ? `<small style="font-size:.42em;letter-spacing:0;color:var(--ad-muted)">${esc(ld.unit)}</small>` : ''}</span>
    <p>${esc(ld.coverageText)}${ld.detail ? ` · ${esc(ld.detail)}` : ''}</p>
    ${rows || `<div class="ad-empty"><strong>${ld.state === 'unknown' ? 'Load unknown' : 'No rated sessions'}</strong>${ld.state === 'unknown' ? 'No session in this window has both duration and RPE, so load stays unknown rather than zero.' : 'No session has both duration and RPE in this window.'}</div>`}
    ${unknownRows ? `<div class="ad-dialog__section"><h3>Duration only · effort unknown</h3>${unknownRows}</div>` : ''}
    <p class="ad-tiny">Session-RPE load = RPE × minutes, known total ${esc(formatNumber(total))} pts. One physical session counts once across manual, native and imported sources; missing RPE or duration stays unknown, not zero. Provider training load and HR-zone minutes are kept in their own units.</p>
  `, { eyebrow: isRange ? model.progress.rangeLabel : week.label, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openMixSheet(trigger) {
  const model = getModel();
  const week = model.week;
  const rows = MIX_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    minutes: week.metrics[`${category}Minutes`] ?? 0,
    sessions: week.metrics[`${category}Sessions`] ?? 0,
    color: modalityFor(category).color,
  })).filter((row) => row.minutes > 0 || row.sessions > 0);
  const tableRows = rows.map((row) => `<tr><td><i class="ad-dot" style="background:${row.color}"></i>${esc(row.label)}</td><td>${row.sessions}</td><td>${Math.round(row.minutes)} min</td></tr>`).join('');
  showSheet(sheetBody('Training time & mix', `
    <p><strong>${esc(formatDurationMinutes(week.metrics.totalMinutes))}</strong> across ${esc(plural(week.metrics.sessions, 'session'))} in ${esc(week.label)}.</p>
    <div class="ad-dialog__section">
      ${rows.length ? `<table class="ad-table"><thead><tr><th>Modality</th><th>Sessions</th><th>Minutes</th></tr></thead><tbody>${tableRows}</tbody></table>` : '<div class="ad-empty"><strong>No logged activity</strong>Nothing was recorded in this week.</div>'}
    </div>
    <p class="ad-tiny">Modality units stay separate: strength volume is kg, running distance is km, conditioning is minutes/sRPE, and motorised duration/recorded distance never enter human-powered totals.</p>
  `, { eyebrow: week.label, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openWeekReviewSheet(trigger) {
  const model = getModel();
  const week = model.week;
  const m = week.metrics;
  const ld = m.loadDisplay || week.totals.loadDisplay;
  const balance = week.balance;
  const sourceRows = Object.entries(week.sessions.reduce((acc, session) => {
    acc[session.sourceLabel] = (acc[session.sourceLabel] || 0) + 1;
    return acc;
  }, {})).map(([label, count]) => [label, `${count} ${count === 1 ? 'session' : 'sessions'}`]);
  const categoryRows = MIX_ORDER.filter((category) => (m[`${category}Minutes`] || 0) > 0)
    .map((category) => [CATEGORY_LABELS[category], `${Math.round(m[`${category}Minutes`])} min · ${m[`${category}Sessions`] || 0} session${(m[`${category}Sessions`] || 0) === 1 ? '' : 's'}`]);
  const plannedPending = week.days.flatMap((day) => day.plannedItems || []).filter((item) => item.isPending);
  const missed = week.days.flatMap((day) => (day.plannedItems || []).filter((item) => item.status === 'missed').map((item) => `${item.title} (${day.weekday} ${day.dayNumber})`));
  showSheet(sheetBody('Week review', `
    <p><strong>${esc(week.label)}</strong> · ${esc(plural(m.sessions, 'session'))} logged across ${esc(plural(m.activeDays, 'active day'))}.</p>
    ${factGrid([
      ['Rated load', ld.state === 'empty' ? '—' : `${ld.valueText}${ld.unit ? ` ${ld.unit}` : ''}`],
      ['Load coverage', ld.coverageText],
      ['Recorded time', formatDurationMinutes(m.totalMinutes)],
      ['Rated / unrated sessions', `${m.ratedSessions} rated · ${m.unratedSessions} unrated`],
    ])}
    <div class="ad-dialog__section"><h3>Planned vs recorded</h3>
      ${plannedPending.length || missed.length
        ? kvRows([
          ['Outstanding planned', plannedPending.length ? plannedPending.map((item) => `${item.title} (${item.statusLabel.toLowerCase()})`).join(' · ') : 'None'],
          ['Missed planned sessions', missed.length ? missed.join(' · ') : 'None'],
        ])
        : '<p>All due planned sessions in this week are complete or rest days; recorded activities remain listed separately.</p>'}
    </div>
    <div class="ad-dialog__section"><h3>Modality breakdown</h3>${categoryRows.length ? kvRows(categoryRows) : '<p>Nothing logged in this week.</p>'}</div>
    <div class="ad-dialog__section"><h3>Training balance</h3><p>${balance.hasData ? `${balance.strengthSharePct}% strength / ${balance.enduranceSharePct}% endurance (${esc(balance.basisLabel)}).` : 'No split: both strength and endurance need measured work in this window.'}</p><p class="ad-tiny">Walking and motorised sport are excluded from the split and reported separately.</p></div>
    <div class="ad-dialog__section"><h3>Sources</h3>${sourceRows.length ? kvRows(sourceRows) : '<p>No sources yet.</p>'}</div>
    <div class="ad-dialog__section"><h3>Data quality</h3><p>${week.duplicates.length ? `${week.duplicates.length} reconciliation note(s) in this week; ambiguous same-day pairs are flagged for review, never auto-merged.` : 'No duplicate or reconciliation flags in this week.'} Missing RPE stays effort-unknown; missing physiology stays absent.</p></div>
  `, { eyebrow: 'History', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openAllValuesSheet(trigger) {
  const model = getModel();
  const progress = model.progress;
  const chart = progress.chartMetrics[selectedMetric]
    || progress.chartMetrics[progress.defaultChartMetric]
    || progress.chartMetrics.load;
  const points = chart.points || [];
  const hasTopSetColumn = (chart.kind === 'lift' || chart.kind === 'goal') && points.some((point) => point.actual != null);
  const rows = points.map((point) => `<tr>
    <td>${esc(chartPointLabel(point))}</td>
    <td>${esc(chartPointDisplay(point))}</td>
    ${hasTopSetColumn ? `<td>${point.actual != null ? esc(`${point.actual} ${model.athlete.units.weight} × ${point.reps ?? '—'}`) : '—'}</td>` : ''}
  </tr>`).join('');
  showSheet(sheetBody('All values', `
    <p><strong>${esc(chart.label)}</strong> · ${esc(progress.rangeLabel)}</p>
    <span class="ad-value-xl">${esc(chart.valueText)} ${chart.unit ? `<small style="font-size:.42em;letter-spacing:0;color:var(--ad-muted)">${esc(chart.unit)}</small>` : ''}</span>
    <p>${esc(chart.change?.text || '')}</p>
    ${chart.sub ? `<p>${esc(chart.sub)}</p>` : ''}
    ${progress.isPartial ? `<p class="ad-tiny ad-partial-note"><b>Partial period:</b> ${esc(progress.periodNote)}</p>` : ''}
    <div class="ad-dialog__section"><h3>Values</h3>
      ${rows ? `<div class="ad-scroll-x"><table class="ad-table"><thead><tr><th>Period / date</th><th>Value</th>${hasTopSetColumn ? '<th>Latest top set</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="ad-empty"><strong>${esc(chart.emptyHeadline || 'No values')}</strong>Nothing recorded for this metric in the selected range.</div>`}
    </div>
    <div class="ad-dialog__section"><h3>Method &amp; provenance</h3><p>${esc(chart.note)}</p><p class="ad-tiny">${esc(chart.disclosure || 'Canonical owner only; no competing formula is calculated in the preview.')}${chart.kind === 'load' ? ' Missing RPE or duration keeps load unknown, never zero.' : ''}</p></div>
  `, { eyebrow: 'Progress', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openLiftSheet(goalId, legacyLift, trigger) {
  const model = getModel();
  const progress = model.progress;
  const goal = progress.strength.goals.find((entry) => entry.id === goalId
    || (!goalId && (entry.rawLift === legacyLift || entry.lift === legacyLift)));
  if (!goal) return;
  const events = (progress.strength.records.allEvents || []).filter((event) => (
    event.lift === goal.rawLift || event.lift === goal.canonicalLift
    || event.lift === goal.lift
  )).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
  const isActual = goal.goalType === 'actual';
  const current = isActual
    ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps}` : '—')
    : (goal.currentE1rm != null ? `${Math.round(goal.currentE1rm * 10) / 10} ${goal.unit}` : '—');
  const facts = isActual
    ? [
      ['Goal type', 'Actual rep-specific performance'],
      ['Target', `${goal.targetWeight} ${goal.unit} × ${goal.targetReps}`],
      ['Observed best at reps', current],
      ['Status', goal.statusLabel],
      ['Best est. 1RM (context)', goal.currentE1rm != null ? `${Math.round(goal.currentE1rm * 10) / 10} ${goal.unit}` : '—'],
      ['Latest goal lift date', goal.bestDate ? shortDate(goal.bestDate) : '—'],
    ]
    : [
      ['Goal type', goal.legacy ? 'Legacy numeric target · estimated 1RM' : 'Estimated-strength goal'],
      ['Target', `${goal.targetE1rm} ${goal.unit} estimated 1RM`],
      ['Current best est. 1RM', current],
      ['Status', goal.statusLabel],
      ['Best date', goal.bestDate ? shortDate(goal.bestDate) : '—'],
    ];
  showSheet(sheetBody(goal.label, `
    <p><strong>${esc(current)}</strong>${isActual ? ` observed actual performance · target <strong>${esc(goal.targetWeight)} ${esc(goal.unit)} × ${esc(goal.targetReps)}</strong>` : ` estimated best / target <strong>${esc(goal.targetE1rm)} ${esc(goal.unit)} estimated 1RM</strong>`}${goal.hasData ? ` · ${esc(goal.pct)}% of target` : ''}</p>
    <div class="ad-bar-track" style="margin:.75rem 0"><span class="ad-bar-fill" style="width:${Math.max(0, Math.min(100, goal.pct))}%"></span></div>
    ${goal.hasData ? factGrid(facts) : `<div class="ad-empty"><strong>No comparable evidence yet</strong>${isActual ? `No observed working set at ${goal.targetReps} reps has been logged for this lift yet.` : 'This target stays empty until valid comparable working sets exist.'}</div>`}
    ${isActual ? `<div class="ad-dialog__section"><h3>Actual vs estimated</h3><p>${esc(goal.actualNote)}</p>${goal.e1rmNote ? `<p class="ad-tiny">${esc(goal.e1rmNote)}</p>` : ''}<p class="ad-tiny">Observed working sets are compared only within the active comparable setup bucket; estimated 1RM is shown as context and can never satisfy a rep-specific goal.</p></div>` : '<p class="ad-tiny">Epley e1RM is estimated from valid comparable working sets in one setup/convention bucket; it is not a tested 1RM. First-ever performances are baseline, not records.</p>'}
    ${events.length ? `<div class="ad-dialog__section"><h3>Recent record events (estimated 1RM)</h3>${kvRows(events.map((event) => [`${shortDate(event.date)} · previous ${event.previousBest ?? '—'} ${esc(goal.unit)}`, `${event.e1rm} ${esc(goal.unit)} est.`]))}</div>` : ''}
  `, { eyebrow: isActual ? 'Strength goal · actual' : 'Strength goal · estimated', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger });
}

function openMoreSheet(kind, trigger) {
  const model = getModel();
  const progress = model.progress;
  const unit = model.athlete.units.distance;
  let title = 'Details';
  let body = '';
  if (kind === 'summary') {
    title = 'Range summary';
    const s = progress.summary;
    const cats = MIX_ORDER.filter((category) => (progress.totals.categories[category]?.minutes || 0) > 0)
      .map((category) => [CATEGORY_LABELS[category], `${Math.round(progress.totals.categories[category].minutes)} min · ${progress.totals.categories[category].sessions} session${progress.totals.categories[category].sessions === 1 ? '' : 's'}`]);
    body = `<p><strong>${esc(progress.rangeLabel)}</strong> · ${esc(plural(s.sessionCount, 'session'))} · previous period ${esc(progress.previousRangeLabel || 'not available')}</p>
      ${factGrid([
        ['Training time', formatDurationMinutes(s.totalMinutes)],
        ['Volume lifted', `${formatNumber(s.volumeKg)} ${model.athlete.units.weight}`],
        ['Working sets', formatNumber(s.workingSets)],
        ['Active days', String(s.activeDays)],
        ['Rated load', `${s.loadDisplay ? `${s.loadDisplay.valueText}${s.loadDisplay.unit ? ` ${s.loadDisplay.unit}` : ''}` : '—'}`],
        ['Load coverage', s.loadDisplay ? s.loadDisplay.coverageText : '—'],
        ['Run distance', formatDistanceKm(s.runKm, unit)],
      ])}
      <div class="ad-dialog__section"><h3>By modality</h3>${cats.length ? kvRows(cats) : '<p>No recorded activity in this range.</p>'}</div>
      <p class="ad-tiny">Range totals are canonical sums of the selected window. Session count includes every modality once; strength volume and sets come from the canonical strength index; previous-period comparisons use an equal-length window.</p>`;
  } else if (kind === 'running') {
    title = 'Running & conditioning';
    const r = progress.running;
    const c = progress.conditioning;
    const efforts = r.bestEfforts?.targets || [];
    body = `<p><strong>${esc(formatDistanceKm(r.runKm, unit))}</strong> across ${esc(plural(r.runs, 'run'))} · average pace ${esc(formatPace(r.paceSecPerKm) || 'not eligible')}</p>
      ${factGrid([
        ['Run time', formatDurationMinutes(r.runTimeSec / 60)],
        ['Longest run', r.longestRunKm ? formatDistanceKm(r.longestRunKm, unit) : '—'],
        ['Walks (separate)', `${plural(r.walks, 'walk')} · ${formatDistanceKm(r.walkKm, unit)}`],
        ['Conditioning', `${formatDurationMinutes(c.minutes)} · ${plural(c.sessions, 'class')}`],
        ['HR zones 4–5', c.highIntensityMinutes != null ? `${c.highIntensityMinutes} min` : 'Not available'],
        ['Motorised (separate)', `${formatDurationMinutes(progress.motorsport.minutes)} · ${plural(progress.motorsport.sessions, 'session')}`],
      ])}
      <div class="ad-dialog__section"><h3>Best efforts from recorded splits</h3>
        ${efforts.length ? kvRows(efforts.map((effort) => [effort.label, effort.best ? `${effort.timeLabel} · ${formatEffortPace(effort.best.seconds, effort.km)}` : 'No recorded splits'])) : '<p>No recorded run splits yet.</p>'}
        <p class="ad-tiny">${esc(r.bestEfforts?.note || 'Walks never produce best efforts; runs without splits are not guessed.')}</p>
      </div>
      <div class="ad-dialog__section"><h3>Conditioning &amp; motorsport rules</h3>
        <p>F45/HIIT/functional contributes duration and sRPE once, never running distance or fabricated sets. HR-zone minutes are shown only when zone evidence exists; otherwise they are unavailable, not zero. Motorised physiology stays while motorised recorded distance never enters human-powered totals.</p>
      </div>
      <p class="ad-tiny">Race or pace projections are intentionally not shown in this preview; the shipped Running screen owns labelled VDOT/race estimates.</p>`;
  } else if (kind === 'motorsport') {
    title = 'Motorsport · separate';
    const m = progress.motorsport;
    body = `<p><strong>${esc(formatDurationMinutes(m.minutes))}</strong> across ${esc(plural(m.sessions, 'session'))}${m.recordedDistanceM ? ` · ${esc((m.recordedDistanceM / 1000).toFixed(1))} km recorded distance` : ''}.</p>
      ${m.sessionsInRange.length ? `<div class="ad-list">${m.sessionsInRange.map((session) => `<button type="button" class="ad-list__row" data-action="open-activity" data-id="${esc(session.id)}" style="--ad-row-color:var(--ad-motorised)"><span class="ad-list__icon">${ic('bike')}</span><span class="ad-list__copy"><b>${esc(session.title)}</b><small>${esc(shortDate(session.localDate))} · ${esc(formatDurationMinutes(session.minutes))}${session.recordedDistanceKm != null ? ` · ${session.recordedDistanceKm.toFixed(1)} km recorded` : ''}${session.avgHR != null ? ` · ${Math.round(session.avgHR)} bpm avg` : ''}</small></span><span class="ad-list__meta">${esc(sessionLoadLabel(session))}</span></button>`).join('')}</div>` : '<div class="ad-empty"><strong>No motorised sessions in this range</strong>Motocross, motorcycling and enduro stay separate when recorded.</div>'}
      <p class="ad-tiny">Motorised duration, sRPE (when supplied) and physiology are retained. Recorded distance is shown only as motorised evidence and never inflates running, walking or cycling distance or pace.</p>`;
  } else if (kind === 'muscle') {
    title = 'Muscle exposure';
    const m = progress.muscle;
    const maxCredits = Math.max(...(m.topMuscles || []).map((muscle) => muscle.credits), 1);
    body = `<p><strong>${esc(m.label)}</strong> · ${esc(m.summary ? `${m.summary.loggedCredits} total set credits` : '')}</p>
      ${m.topMuscles?.length ? m.topMuscles.map((muscle) => `<div class="ad-modality-row ad-modality-row--bar"><span>${esc(muscle.name)}</span><span class="ad-bar-track"><span class="ad-bar-fill ad-bar-fill--strength" style="width:${Math.round((muscle.credits / maxCredits) * 100)}%"></span></span><strong>${esc(muscle.credits)}</strong></div>`).join('') : '<div class="ad-empty"><strong>No strength sets logged</strong>Muscle credits come only from logged working sets.</div>'}
      ${m.topMuscles?.length ? `<div class="ad-dialog__section"><h3>Status &amp; recovery context</h3>${kvRows(m.topMuscles.map((muscle) => [muscle.name, `${muscle.credits} credits (${muscle.direct} direct, ${muscle.indirect} assisting) · ${muscle.status?.label || muscle.priority || 'tracked'} · ${muscle.daysSince != null ? `${muscle.daysSince} day${muscle.daysSince === 1 ? '' : 's'} since last trained` : 'not recently trained'}`]))}</div>` : ''}
      <p class="ad-tiny">Weighted set credits are a transparent exercise-classification heuristic, not measured muscle damage or stimulus. General volume ranges are population references, not personal limits; HR/class type never fabricates strength volume.</p>`;
  } else if (kind === 'bodyweight') {
    title = 'Bodyweight & goal';
    const bw = progress.bodyweight;
    const rows = bw.points?.length
      ? bw.points.slice(-14).reverse().map((point) => [shortDate(point.date), `${formatWeightValue(point.weight, bw.unit)}`])
      : [];
    body = bw.latest
      ? `<p><strong>${esc(formatWeightValue(bw.latest.weight, bw.unit))}</strong> latest${bw.latest.date ? ` · ${esc(shortDate(bw.latest.date))}` : ''}</p>
         ${factGrid([
           ['7-day average', bw.average7 != null ? formatWeightValue(bw.average7, bw.unit) : '—'],
           ['21-day trend', bw.rate?.enough ? `${bw.rate.perWeek >= 0 ? '+' : '−'}${Math.abs(bw.rate.perWeek).toFixed(2)} ${bw.unit}/wk` : 'Needs 6 weigh-ins over 10 days'],
           ['Target', bw.targetWeight ? formatWeightValue(bw.targetWeight, bw.unit) : 'Not set'],
           ['Corridor status', bw.latest ? (rateStatusLabel(bw.status) || 'No rate goal') : '—'],
         ])}
         ${progress.bodyweight.points?.length > 1 ? `<div style="margin-top:.75rem">${areaSpark(progress.bodyweight.points.map((point) => point.weight), 'var(--ad-running)')}</div>` : ''}
         <div class="ad-dialog__section"><h3>Recent weigh-ins shown in this range</h3>${rows.length ? kvRows(rows) : '<p>No entries in this range.</p>'}</div>`
      : '<div class="ad-empty"><strong>No weigh-ins yet</strong>Log a weigh-in in Progress → Body to see your own 7-day average and 21-day least-squares trend. Missing days are not zero.</div>';
    body += '<p class="ad-tiny">Daily weight fluctuates with water, food and training. This is a weight trend only — not a fat or muscle measurement, and no ETA or tissue-change prediction is made.</p>';
  } else if (kind === 'recovery') {
    title = 'Recovery & load';
    const r = model.today.readiness;
    const hl = model.hybridLoad?.summary || {};
    const baseline = model.dataQuality?.loadBaseline || {};
    body = `<p><strong>${r.hasScore ? `${r.score}/100 · ${esc(r.status)}` : esc(r.status || 'No readiness score')}</strong> · ${esc(r.confidence || 'none')} confidence${r.updatedText ? ` · ${esc(r.updatedText)}` : ''}</p>
      <p>${esc(r.sentence || '')}</p>
      <div class="ad-dialog__section"><h3>Signals &amp; usual range</h3>${r.rows.length ? kvRows(r.rows.map((row) => [`${row.label} · ${row.stateText}`, row.valueText || row.stateText || '—'])) : '<p>No recovery readings yet.</p>'}</div>
      <div class="ad-dialog__section"><h3>Training load context · last 7 completed days</h3>
        ${kvRows([
          ['Rated load (sRPE)', `${model.today.last7.totals.loadDisplay.valueText}${model.today.last7.totals.loadDisplay.unit ? ` ${model.today.last7.totals.loadDisplay.unit}` : ''}`],
          ['Load coverage', model.today.last7.totals.loadDisplay.coverageText],
          ['Resistance load (7 days incl. today)', `${formatNumber(hl.resistanceLoad7)} pts`],
          ['Cardiovascular & conditioning (7 days incl. today)', `${formatNumber(hl.cardiovascularRatedLoad7)} pts`],
          ['Recorded time (last 7 completed days)', formatDurationMinutes(model.today.last7.totals.totalMinutes)],
          ['Sessions', `${model.today.last7.totals.sessionCount} · ${model.today.last7.totals.ratedSessions} rated · ${model.today.last7.totals.unratedSessions} unrated`],
          ['High-intensity zones 4–5', hl.highIntensityAvailable ? `${hl.highIntensityMinutes7} min` : 'Not available (no HR zones)'],
          ['Load baseline', baseline.sufficient ? 'Established' : (baseline.label || 'Building baseline')],
        ])}
      </div>
      <p class="ad-tiny">Readiness combines only available dated signals (HRV, sleep, load, resting HR, wellness) and renormalises weights; stale/missing inputs are excluded, not scored as poor. Load baseline is a product evidence gate, not a diagnosis.</p>`;
  } else if (kind === 'balance') {
    title = 'Training balance';
    const b = progress.balance;
    body = b.hasData
      ? `<p><strong>${esc(b.strengthSharePct)}% strength / ${esc(b.enduranceSharePct)}% endurance</strong> · ${esc(b.basisLabel)}</p>
         <div class="ad-stackbar" role="img" aria-label="Training balance: ${b.strengthSharePct} percent strength, ${b.enduranceSharePct} percent endurance"><span style="flex:${b.strengthSharePct};background:var(--ad-strength)"></span><span style="flex:${b.enduranceSharePct};background:var(--ad-running)"></span></div>
         ${kvRows([
           ['Strength value', `${b.strengthValue} ${b.basis === 'srpe' ? 'sRPE pts' : 'min'}`],
           ['Endurance value', `${b.enduranceValue} ${b.basis === 'srpe' ? 'sRPE pts' : 'min'}`],
           ['Basis', b.basis === 'srpe' ? 'Session RPE load when both sides are rated' : 'Training minutes when rated load is incomplete on either side'],
           ['Previous period strength share', b.previousStrengthSharePct != null ? `${b.previousStrengthSharePct}%` : 'Not available'],
           ['Walking excluded from split', b.excluded?.walkMinutes ? `${b.excluded.walkMinutes} min` : 'None'],
         ])}`
      : '<div class="ad-empty"><strong>No measured split</strong>A split appears only when both strength and endurance have measured work in the selected range.</div>';
    body += '<p class="ad-tiny">Endurance includes running, conditioning and other human-powered endurance; walking, motorised sport and mind-body work stay separate. One basis describes both sides so the comparison is like-for-like.</p>';
  } else if (kind === 'records') {
    title = 'Records & data quality';
    const rec = progress.strength.records;
    const rows = (rec.rows || []).slice(0, 10);
    const events = (rec.allEvents || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)) || Number(b.e1rm) - Number(a.e1rm)).slice(0, 8);
    body = `<p><strong>${rec.rows.length}</strong> tracked comparable bests · ${rec.allEvents.length} e1RM improvement events · every value is an estimate.</p>
      <div class="ad-dialog__section"><h3>All-time best estimated e1RM</h3>${rows.length ? kvRows(rows.map((row) => [`${row.lift}${row.setupLabel ? ` · ${row.setupLabel}` : ''}${row.conventionLabel ? ` · ${row.conventionLabel}` : ''}`, `${row.bestE1rm} ${model.athlete.units.weight} est. · ${shortDate(row.bestDate)}`])) : '<p>No comparable strength sets yet.</p>'}</div>
      <div class="ad-dialog__section"><h3>Recent improvement events</h3>${events.length ? kvRows(events.map((event) => [`${shortDate(event.date)} · ${event.lift}`, `${event.e1rm} ${model.athlete.units.weight} est. (previous ${event.previousBest ?? '—'})`])) : '<p>No improvement events yet. First-ever lifts are baseline, not PRs.</p>'}</div>
      <div class="ad-dialog__section"><h3>Data quality &amp; provenance</h3>${kvRows([
        ['Schema version', String(progress.provenance ? 'v24' : 'unknown')],
        ['Sessions in range', String(progress.summary.sessionCount)],
        ['Unrated (effort unknown)', String(progress.provenance.unratedSessions)],
        ['Missing physiology', String(progress.provenance.missingPhysiology)],
        ['Possible duplicate pairs', String(progress.provenance.ambiguousDuplicates)],
        ['Sources', Object.entries(progress.provenance.sources).map(([key, count]) => `${key} ${count}`).join(' · ') || 'None'],
      ])}</div>
      <p class="ad-tiny">One physical session is counted once across home, history and analytics. Ambiguous same-day manual/imported duplicates are flagged for review, never auto-merged. ${model.dataQuality.notes.map((note) => esc(note)).join(' ')}</p>`;
  } else {
    title = 'Details';
    body = '<p>Nothing to show.</p>';
  }
  showSheet(sheetBody(title, body, {
    eyebrow: model.today.dateLabel,
    actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>',
  }), { trigger });
}

/* ── Customise / appearance sheet ─────────────────────────────────────────── */
function clonePerformanceConfig() {
  const model = getModel();
  return JSON.parse(JSON.stringify(model.performance?.config || { indicators: [] }));
}
function defaultPerformanceConfig() {
  const model = getModel();
  const liftOptions = model.performance?.liftOptions || [];
  const preferred = liftOptions[0] || null;
  return {
    indicators: [
      { id: 'ind-load', kind: 'load', hidden: false },
      ...(preferred ? [{ id: 'ind-lift-bench', kind: 'lift', lift: preferred.name, hidden: false }] : []),
      { id: 'ind-running', kind: 'running', hidden: false },
    ],
  };
}
function updatePerformanceConfig(mutator, focusSelector = null) {
  const config = clonePerformanceConfig();
  mutator(config);
  previewState.settings.dashboardPerformance = config;
  renderCurrent();
  openCustomiseSheet(null, focusSelector);
}
function buildPerformanceIndicatorRows() {
  const model = getModel();
  const perf = model.performance || { config: { indicators: [] }, catalog: [], liftOptions: [], goalOptions: [] };
  const config = perf.config || { indicators: [] };
  const catalogById = new Map((perf.catalog || []).map((entry) => [entry.kind, entry]));
  const rows = (config.indicators || []).map((indicator, index) => {
    const kindLabel = catalogById.get(indicator.kind)?.label || indicator.kind;
    let detail = '';
    if (indicator.kind === 'lift') detail = indicator.lift || 'No eligible lift logged yet';
    else if (indicator.kind === 'goal') detail = (perf.goalOptions || []).find((goal) => goal.id === indicator.goalId)?.label || 'No strength goal set';
    else detail = 'Uses the canonical owner for this metric';
    const total = config.indicators.length;
    const control = indicator.kind === 'lift'
      ? `<label class="ad-field ad-field--inline"><span>Lift</span><select class="ad-select ad-select--small" data-action="set-indicator-lift" data-id="${esc(indicator.id)}" aria-label="Lift for ${esc(kindLabel)} indicator">${(perf.liftOptions || []).map((option) => `<option value="${esc(option.name)}" ${option.name === indicator.lift ? 'selected' : ''}>${esc(option.name)}</option>`).join('')}</select></label>`
      : indicator.kind === 'goal'
        ? `<label class="ad-field ad-field--inline"><span>Goal</span><select class="ad-select ad-select--small" data-action="set-indicator-goal" data-id="${esc(indicator.id)}" aria-label="Goal for ${esc(kindLabel)} indicator">${(perf.goalOptions || []).map((goal) => `<option value="${esc(goal.id)}" ${goal.id === indicator.goalId ? 'selected' : ''}>${esc(goal.label)}</option>`).join('')}</select></label>`
        : '';
    return `<div class="ad-customise-row ad-indicator-row${indicator.hidden ? ' is-hidden-indicator' : ''}" data-indicator-id="${esc(indicator.id)}">
      <div class="ad-customise-row__copy">
        <b>${esc(kindLabel)}${indicator.hidden ? ' · hidden' : ''}</b>
        <small>${esc(detail)}</small>
        ${control}
      </div>
      <div class="ad-customise-row__actions">
        <button type="button" class="ad-mini-btn" data-action="move-indicator" data-id="${esc(indicator.id)}" data-dir="up" aria-label="Move ${esc(kindLabel)} indicator up" ${index === 0 ? 'disabled' : ''}>${ic('up')}</button>
        <button type="button" class="ad-mini-btn" data-action="move-indicator" data-id="${esc(indicator.id)}" data-dir="down" aria-label="Move ${esc(kindLabel)} indicator down" ${index === total - 1 ? 'disabled' : ''}>${ic('down')}</button>
        <label class="ad-check" title="${indicator.hidden ? 'Show' : 'Hide'} ${esc(kindLabel)} indicator"><input type="checkbox" data-action="toggle-indicator" data-id="${esc(indicator.id)}" ${indicator.hidden ? '' : 'checked'} aria-label="Show ${esc(kindLabel)} indicator"></label>
        <button type="button" class="ad-mini-btn" data-action="remove-indicator" data-id="${esc(indicator.id)}" aria-label="Remove ${esc(kindLabel)} indicator">${ic('close')}</button>
      </div>
    </div>`;
  }).join('');
  const addOptions = (perf.catalog || []).map((entry) => `<option value="${esc(entry.kind)}" ${entry.available ? '' : 'disabled'}>${esc(entry.label)}${entry.available ? '' : ' (unavailable)'}</option>`).join('');
  return `<div class="ad-dialog__section">
    <h3>Performance indicators</h3>
    <p class="ad-tiny">Choose, replace, reorder or hide individual indicators. Today cards and the Progress chart follow this list (no fixed bench-press or 5 km slot). This preview stores the layout in memory only; production persistence needs a separate additive settings/schema approval.</p>
    <div class="ad-customise-list">${rows || '<div class="ad-empty"><strong>No indicators selected</strong>Add one below or restore the default set.</div>'}</div>
    <div class="ad-inline-controls" style="margin-top:.75rem">
      <label class="ad-field" for="adIndicatorAdd"><span>Add indicator</span><select class="ad-select" id="adIndicatorAdd" aria-label="Performance indicator type to add">${addOptions}</select></label>
      <button type="button" class="ad-btn ad-btn--quiet" data-action="add-indicator">Add indicator</button>
      <button type="button" class="ad-btn ad-btn--quiet" data-action="reset-performance">Restore defaults</button>
    </div>
  </div>`;
}

function buildCustomiseBody() {
  const prefs = appearance;
  const themeBtns = [['dark', 'Studio dark'], ['light', 'Light'], ['black', 'AMOLED black']]
    .map(([id, label]) => `<button type="button" class="ad-filter" data-action="set-theme" data-value="${id}" aria-pressed="${prefs.mode === id}">${label}</button>`).join('');
  const surfaceBtns = [['neutral', 'Neutral surfaces'], ['tinted', 'Subtle accent tint']]
    .map(([id, label]) => `<button type="button" class="ad-filter" data-action="set-surface" data-value="${id}" aria-pressed="${prefs.surfaceStyle === id}">${label}</button>`).join('');
  const swatches = STUDIO3_ACCENTS.map((accent) => {
    const selected = prefs.accent === accent.id;
    return `<button type="button" class="ad-swatch" data-action="set-accent" data-value="${esc(accent.id)}" aria-pressed="${selected}" aria-label="${esc(accent.name)} accent" title="${esc(accent.name)}"><span style="background:${esc(accent.hex)}">${selected ? '✓' : ''}</span></button>`;
  }).join('') + `<button type="button" class="ad-swatch" data-action="set-accent" data-value="custom" aria-pressed="${prefs.accent === 'custom'}" aria-label="Custom accent" title="Custom accent"><span style="background:${esc(prefs.customHex)}">${prefs.accent === 'custom' ? '✓' : ''}</span></button>`;
  const cards = orderedCards('home', previewState);
  const hidden = new Set(previewState.settings?.ui?.home?.hidden || []);
  const cardRows = cards.map((card, index) => {
    const meta = HOME_CARDS.find((entry) => entry.id === card.id) || card;
    const pinned = card.id === HOME_PINNED_CARD;
    const visible = !hidden.has(card.id);
    const first = index === 0;
    const last = index === cards.length - 1;
    return `<div class="ad-customise-row">
      <div class="ad-customise-row__copy"><b>${esc(meta.label || card.id)}</b><small>${esc(meta.note || '')}${pinned ? ' · pinned first, show/hide only' : ''}</small></div>
      <div class="ad-customise-row__actions">
        <button type="button" class="ad-mini-btn" data-action="move-home-card" data-id="${esc(card.id)}" data-dir="up" aria-label="Move ${esc(meta.label || card.id)} up" ${first || pinned ? 'disabled' : ''}>${ic('up')}</button>
        <button type="button" class="ad-mini-btn" data-action="move-home-card" data-id="${esc(card.id)}" data-dir="down" aria-label="Move ${esc(meta.label || card.id)} down" ${last ? 'disabled' : ''}>${ic('down')}</button>
        <label class="ad-check" title="${visible ? 'Hide' : 'Show'} ${esc(meta.label || card.id)}"><input type="checkbox" data-action="toggle-home-card" data-id="${esc(card.id)}" ${visible ? 'checked' : ''} aria-label="Show ${esc(meta.label || card.id)}"></label>
      </div>
    </div>`;
  }).join('');
  return `
    <div class="ad-dialog__section">
      <h3>Appearance</h3>
      <p class="ad-tiny">Studio theme, surface style and accent come from the existing Studio 3.0 appearance model (same 12 accents + custom colour).</p>
      <div class="ad-inline-controls" style="margin-top:.45rem"><div class="ad-switch ad-switch--small" role="group" aria-label="Theme">${themeBtns}</div></div>
      <div class="ad-inline-controls" style="margin-top:.55rem"><div class="ad-switch ad-switch--small" role="group" aria-label="Surface style">${surfaceBtns}</div></div>
      <div class="ad-swatch-grid" role="group" aria-label="Accent colour" style="margin-top:.75rem">${swatches}</div>
      <div class="ad-inline-controls" style="margin-top:.35rem">
        <label class="ad-field" for="adCustomHex">Custom accent HEX<input id="adCustomHex" type="text" maxlength="7" value="${esc(prefs.customHex || '')}" placeholder="#3dd6b4" autocomplete="off"></label>
        <input id="adCustomColor" type="color" value="${esc(prefs.customHex || '#3dd6b4')}" aria-label="Pick custom accent colour" style="width:54px;height:44px;padding:2px;border-radius:11px;border:1px solid var(--ad-line-strong);background:var(--ad-panel-2)">
        <button type="button" class="ad-btn ad-btn--quiet" data-action="apply-custom-accent">Apply colour</button>
      </div>
    </div>
    ${buildPerformanceIndicatorRows()}
    <div class="ad-dialog__section">
      <h3>Today cards · device-local layout</h3>
      <p class="ad-tiny">Reuses the shipped <code>settings.ui.home</code> order + hidden lists. Today’s decision and Readiness stay protected; weekStrip is pinned first. Hiding a card never deletes data.</p>
      <div class="ad-customise-list">${cardRows}</div>
      <div class="ad-dialog__actions"><button type="button" class="ad-btn ad-btn--quiet" data-action="reset-home-layout">Restore default layout</button></div>
    </div>
    <div class="ad-dialog__section">
      <h3>Settings &amp; Profile preserved</h3>
      <p>The shipped Settings gear on Home, Profile editor, Appearance &amp; Personalisation, Connected services, Data &amp; backup and About pages are unchanged. This preview keeps changes in memory only and never writes device storage.</p>
    </div>`;
}
function openCustomiseSheet(trigger, focusSelector = null) {
  showSheet(sheetBody('Personalise preview', buildCustomiseBody(), {
    eyebrow: 'Appearance & layout',
    actions: '<button type="button" class="ad-cta" data-action="close-sheet">Done</button>',
  }), { trigger, lookup: trigger ? null : { action: 'open-customise' } });
  if (focusSelector) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`#adSheet ${focusSelector}`);
      if (el && typeof el.focus === 'function') el.focus();
    });
  }
}

function openCustomRangeSheet(trigger) {
  const model = getModel();
  const start = model.progress.range.startISO || addDaysISO(PREVIEW_TODAY, -29);
  const end = model.progress.range.endISO || PREVIEW_TODAY;
  showSheet(sheetBody('Custom date range', `
    <p>Choose inclusive local calendar dates. Comparisons use the equal-length window immediately before this range.</p>
    <div class="ad-inline-controls" style="margin-top:.75rem">
      <label class="ad-field" for="adRangeStart">Start date<input id="adRangeStart" type="date" value="${esc(start)}"></label>
      <label class="ad-field" for="adRangeEnd">End date<input id="adRangeEnd" type="date" value="${esc(end)}"></label>
    </div>
    <p class="ad-tiny" id="adRangeError" role="alert" hidden></p>
    <p class="ad-tiny">Existing preset options remain 7D / 30D / 3M / 1Y / All — this adds the same inclusive custom range the shipped Progress screen supports. Future end dates are allowed only if your device clock has moved.</p>
  `, { eyebrow: 'Progress', actions: '<button type="button" class="ad-btn ad-btn--quiet" data-action="close-sheet">Cancel</button><button type="button" class="ad-cta" data-action="apply-custom-range">Apply range</button>' }), { trigger });
}

/* ─────────────────────────────────────────────────────────────────────────────
   App render + interactions
   ───────────────────────────────────────────────────────────────────────────── */
function renderContent(model) {
  if (screen === 'week') return renderWeekScreen(model);
  if (screen === 'progress') return renderProgressScreen(model);
  return renderToday(model);
}

function syncWorkbench() {
  document.querySelectorAll('[data-wb-screen]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.getAttribute('data-wb-screen') === screen));
  });
  const scenarioSelect = /** @type {HTMLSelectElement|null} */ (document.getElementById('wbScenario'));
  if (scenarioSelect) scenarioSelect.value = scenario;
  const themeSelect = /** @type {HTMLSelectElement|null} */ (document.getElementById('wbTheme'));
  if (themeSelect) themeSelect.value = appearance.mode;
  const accentSelect = /** @type {HTMLSelectElement|null} */ (document.getElementById('wbAccent'));
  if (accentSelect) {
    if (accentSelect.options.length === 0) {
      for (const entry of STUDIO3_ACCENTS) {
        const option = document.createElement('option');
        option.value = entry.id;
        option.textContent = entry.name;
        accentSelect.appendChild(option);
      }
      const custom = document.createElement('option');
      custom.value = 'custom';
      custom.textContent = 'Custom…';
      accentSelect.appendChild(custom);
    }
    accentSelect.value = appearance.accent;
  }
  const customInput = /** @type {HTMLInputElement|null} */ (document.getElementById('wbCustom'));
  if (customInput && normalizeHexColor(appearance.customHex)) customInput.value = appearance.customHex;
  const rangeSelect = /** @type {HTMLSelectElement|null} */ (document.getElementById('wbRange'));
  if (rangeSelect) rangeSelect.value = typeof rangeSelection === 'string' ? rangeSelection : 'custom';
  const textSelect = /** @type {HTMLSelectElement|null} */ (document.getElementById('wbText'));
  if (textSelect) textSelect.value = String(textScale);
}

function scenarioLabel(value) {
  return value === 'empty' ? 'empty'
    : value === 'partial' ? 'partial-data'
      : value === 'stale' ? 'stale-signal'
        : value === 'planning' ? 'mixed-plan'
          : value === 'unrated' ? 'unrated-week'
            : 'experienced';
}

function renderCurrent({ restoreSearchFocus = false } = {}) {
  const model = getModel();
  ensureSelections(model);
  ensureSelectedMetric(model);
  applyAppearance();
  const root = document.getElementById('adRoot');
  if (!root) return;
  root.innerHTML = `<div class="ad-app" data-theme="${appearance.mode === 'light' ? 'light' : 'dark'}">
    ${renderHeader(model)}
    <main class="ad-main">
      ${renderIntro(model)}
      <div id="adContent">${renderContent(model)}</div>
      <p class="ad-demo">Athlete Dashboard 0.42 preview · ${esc(scenarioLabel(scenario))} synthetic athlete · read-only · <button type="button" data-action="reset-preview">Reset preview</button></p>
    </main>
  </div>`;
  syncWorkbench();
  if (restoreSearchFocus) {
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById('adWeekSearch'));
    if (input) {
      input.focus();
      const length = input.value.length;
      try { input.setSelectionRange(length, length); } catch { /* search inputs may not support selection */ }
    }
  }
}

function resetPreview() {
  screen = 'today';
  scenario = 'experienced';
  rangeSelection = '30d';
  selectedWeekStart = null;
  selectedMetric = 'load';
  selectedDayDate = null;
  selectedDate = null;
  weekFilter = 'all';
  weekSearch = '';
  appearance = { mode: 'dark', accent: 'teal', customHex: '#3dd6b4', surfaceStyle: 'neutral' };
  textScale = 100;
  previewState = buildPreviewState(scenario);
  resetModelCaches();
  closeSheet();
  renderCurrent();
  window.scrollTo(0, 0);
}

function scrollTop() {
  try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch { window.scrollTo(0, 0); }
}

/* ── Event handlers ───────────────────────────────────────────────────────── */
function handleActionClick(event) {
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target) return;
  const action = target.getAttribute('data-action');
  if (!action) return;
  if (target.tagName === 'A') event.preventDefault();
  const lookup = lookupFromElement(target);

  switch (action) {
    case 'set-screen': {
      const next = target.getAttribute('data-screen');
      if (!validScreens.includes(next)) return;
      screen = next;
      if (screen !== 'week') selectedDate = null;
      renderCurrent();
      scrollTop();
      return;
    }
    case 'open-week':
      screen = 'week';
      selectedWeekStart = selectedWeekStart || null;
      selectedDate = null;
      renderCurrent();
      scrollTop();
      return;
    case 'open-progress': {
      screen = 'progress';
      const metric = target.getAttribute('data-metric');
      const current = getModel();
      if (metric && current.progress.chartMetrics[metric]) selectedMetric = metric;
      else selectedMetric = current.progress.defaultChartMetric || 'load';
      selectedWeekStart = selectedWeekStart || null;
      renderCurrent();
      scrollTop();
      return;
    }
    case 'week-prev': {
      const model = getModel();
      selectedWeekStart = model.week.previousWeekStart;
      selectedDate = null;
      renderCurrent();
      return;
    }
    case 'week-next': {
      const model = getModel();
      selectedWeekStart = model.week.nextWeekStart;
      selectedDate = null;
      renderCurrent();
      return;
    }
    case 'week-current':
      selectedWeekStart = weekStartOf(PREVIEW_TODAY);
      selectedDate = null;
      renderCurrent();
      return;
    case 'set-range': {
      const range = target.getAttribute('data-range');
      if (!validRanges.includes(range)) return;
      rangeSelection = range;
      renderCurrent();
      return;
    }
    case 'set-metric': {
      const metric = target.getAttribute('data-metric');
      const current = getModel();
      if (!metric || !current.progress.chartMetrics[metric]) return;
      selectedMetric = metric;
      renderCurrent();
      return;
    }
    case 'set-week-filter': {
      const filter = target.getAttribute('data-filter') || 'all';
      weekFilter = filter === 'all' ? 'all' : (MIX_ORDER.includes(filter) ? filter : 'all');
      renderCurrent();
      return;
    }
    case 'open-day': {
      const date = target.getAttribute('data-date');
      if (!date) return;
      if (screen === 'week') selectedDate = date;
      else selectedDayDate = date;
      renderCurrent();
      openDaySheet(date, null);
      sheetTriggerLookup = lookup;
      return;
    }
    case 'open-activity': {
      const id = target.getAttribute('data-id');
      if (id) openActivitySheet(id, target);
      return;
    }
    case 'open-briefing': openBriefingSheet(target); return;
    case 'open-readiness': openReadinessSheet(target); return;
    case 'open-train': openTrainSheet(target); return;
    case 'open-preserved': openPreservedSheet(target.getAttribute('data-surface') || 'train', target); return;
    case 'open-load': openLoadSheet(target.getAttribute('data-scope') || 'week', target); return;
    case 'open-mix': openMixSheet(target); return;
    case 'open-week-review': openWeekReviewSheet(target); return;
    case 'open-all-values': openAllValuesSheet(target); return;
    case 'open-lift': {
      const goalId = target.getAttribute('data-goal-id');
      const lift = target.getAttribute('data-lift');
      if (goalId || lift) openLiftSheet(goalId, lift, target);
      return;
    }
    case 'open-more': openMoreSheet(target.getAttribute('data-kind') || 'summary', target); return;
    case 'add-indicator': {
      const select = /** @type {HTMLSelectElement|null} */ (document.getElementById('adIndicatorAdd'));
      const kind = select?.value || '';
      const catalogEntry = (getModel().performance.catalog || []).find((entry) => entry.kind === kind);
      if (!catalogEntry || !catalogEntry.available) return;
      updatePerformanceConfig((config) => {
        const existing = new Set(config.indicators.map((entry) => entry.id));
        let id = `ind-${kind}-${config.indicators.length + 1}`;
        while (existing.has(id)) id = `${id}-x`;
        config.indicators.push({ id, kind, hidden: false });
      }, '[data-action="add-indicator"]');
      return;
    }
    case 'remove-indicator': {
      const id = target.getAttribute('data-id');
      if (!id) return;
      updatePerformanceConfig((config) => {
        config.indicators = config.indicators.filter((entry) => entry.id !== id);
      }, '[data-action="add-indicator"]');
      return;
    }
    case 'toggle-indicator': {
      const id = target.getAttribute('data-id');
      if (!id) return;
      const visible = /** @type {HTMLInputElement} */ (target).checked;
      updatePerformanceConfig((config) => {
        const entry = config.indicators.find((item) => item.id === id);
        if (entry) entry.hidden = !visible;
      }, `[data-action="toggle-indicator"][data-id="${id}"]`);
      return;
    }
    case 'move-indicator': {
      const id = target.getAttribute('data-id');
      const dir = target.getAttribute('data-dir') === 'up' ? -1 : 1;
      if (!id) return;
      updatePerformanceConfig((config) => {
        const index = config.indicators.findIndex((entry) => entry.id === id);
        const next = index + dir;
        if (index < 0 || next < 0 || next >= config.indicators.length) return;
        const [entry] = config.indicators.splice(index, 1);
        config.indicators.splice(next, 0, entry);
      }, `[data-action="move-indicator"][data-id="${id}"][data-dir="${dir < 0 ? 'up' : 'down'}"]`);
      return;
    }
    case 'reset-performance': {
      previewState.settings.dashboardPerformance = defaultPerformanceConfig();
      renderCurrent();
      openCustomiseSheet(null, '[data-action="reset-performance"]');
      return;
    }
    case 'open-customise': openCustomiseSheet(target); return;
    case 'open-custom-range': openCustomRangeSheet(target); return;
    case 'close-sheet': closeSheet(); return;
    case 'apply-custom-range': {
      const startInput = /** @type {HTMLInputElement|null} */ (document.getElementById('adRangeStart'));
      const endInput = /** @type {HTMLInputElement|null} */ (document.getElementById('adRangeEnd'));
      const errorEl = document.getElementById('adRangeError');
      const valid = validateCustomRange(startInput?.value || '', endInput?.value || '');
      if (!valid.ok) {
        if (errorEl) {
          errorEl.hidden = false;
          errorEl.textContent = valid.reason === 'start-after-end'
            ? 'Start date must be on or before the end date.'
            : 'Choose valid start and end dates.';
        }
        return;
      }
      rangeSelection = { id: 'custom', startISO: valid.startISO, endISO: valid.endISO };
      closeSheet();
      renderCurrent();
      return;
    }
    case 'set-theme': {
      const value = target.getAttribute('data-value');
      if (!['dark', 'light', 'black'].includes(value)) return;
      appearance.mode = value;
      applyAppearance();
      renderCurrent();
      openCustomiseSheet(null, `[data-action="set-theme"][data-value="${value}"]`);
      return;
    }
    case 'set-surface': {
      const value = target.getAttribute('data-value');
      if (!['neutral', 'tinted'].includes(value)) return;
      appearance.surfaceStyle = value;
      applyAppearance();
      renderCurrent();
      openCustomiseSheet(null, `[data-action="set-surface"][data-value="${value}"]`);
      return;
    }
    case 'set-accent': {
      const value = target.getAttribute('data-value');
      if (value === 'custom') {
        appearance.accent = 'custom';
      } else if (STUDIO3_ACCENTS.some((entry) => entry.id === value)) {
        appearance.accent = value;
      } else return;
      applyAppearance();
      renderCurrent();
      openCustomiseSheet(null, `[data-action="set-accent"][data-value="${value}"]`);
      return;
    }
    case 'apply-custom-accent': {
      const hexInput = /** @type {HTMLInputElement|null} */ (document.getElementById('adCustomHex'));
      const hex = normalizeHexColor(hexInput?.value || '');
      if (!hex) {
        if (hexInput) {
          hexInput.setAttribute('aria-invalid', 'true');
          hexInput.style.borderColor = 'var(--ad-danger)';
          hexInput.focus();
        }
        return;
      }
      appearance.customHex = hex;
      appearance.accent = 'custom';
      applyAppearance();
      renderCurrent();
      openCustomiseSheet(null, '[data-action="apply-custom-accent"]');
      return;
    }
    case 'toggle-home-card': {
      const id = target.getAttribute('data-id');
      const visible = /** @type {HTMLInputElement} */ (target).checked;
      if (!id) return;
      setCardVisible(previewState.settings, 'home', id, visible);
      renderCurrent();
      openCustomiseSheet(null, `[data-action="toggle-home-card"][data-id="${id}"]`);
      return;
    }
    case 'move-home-card': {
      const id = target.getAttribute('data-id');
      const dir = target.getAttribute('data-dir') === 'up' ? -1 : 1;
      if (!id) return;
      moveCard(previewState.settings, id, dir, 'home');
      renderCurrent();
      openCustomiseSheet(null, `[data-action="move-home-card"][data-id="${id}"][data-dir="${dir < 0 ? 'up' : 'down'}"]`);
      return;
    }
    case 'reset-home-layout': {
      resetSurface(previewState.settings, 'home');
      renderCurrent();
      openCustomiseSheet(null, '[data-action="reset-home-layout"]');
      return;
    }
    case 'reset-preview': resetPreview(); return;
    default:
      return;
  }
}

document.addEventListener('click', handleActionClick);

function handleIndicatorChange(event) {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const action = target.getAttribute('data-action');
  if (!action) return;
  const id = target.getAttribute('data-id');
  if (!id) return;
  if (action === 'set-indicator-lift') {
    updatePerformanceConfig((config) => {
      const entry = config.indicators.find((item) => item.id === id);
      if (entry) entry.lift = target.value;
    }, `[data-action="set-indicator-lift"][data-id="${id}"]`);
  } else if (action === 'set-indicator-goal') {
    updatePerformanceConfig((config) => {
      const entry = config.indicators.find((item) => item.id === id);
      if (entry) entry.goalId = target.value;
    }, `[data-action="set-indicator-goal"][data-id="${id}"]`);
  }
}
document.addEventListener('change', handleIndicatorChange);

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.id === 'adWeekSearch') {
    weekSearch = target.value;
    renderCurrent({ restoreSearchFocus: true });
  } else if (target.id === 'adCustomColor') {
    const hex = normalizeHexColor(target.value);
    const hexInput = /** @type {HTMLInputElement|null} */ (document.getElementById('adCustomHex'));
    if (hex && hexInput) {
      hexInput.value = hex;
      hexInput.removeAttribute('aria-invalid');
      hexInput.style.borderColor = '';
    }
  } else if (target.id === 'adCustomHex') {
    target.removeAttribute('aria-invalid');
    target.style.borderColor = '';
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.id === 'adCustomHex') {
    const apply = document.querySelector('#adSheet [data-action="apply-custom-accent"]');
    if (apply) apply.click();
  }
});

/* Workbench controls */
const workbench = document.getElementById('workbench');
if (embed) workbench?.classList.add('wb--hidden');
document.querySelectorAll('[data-wb-screen]').forEach((button) => {
  button.addEventListener('click', () => {
    const next = button.getAttribute('data-wb-screen');
    if (!validScreens.includes(next)) return;
    screen = next;
    const model = getModel();
    if (screen === 'week' && !selectedWeekStart) selectedWeekStart = null;
    selectedDate = null;
    void model;
    renderCurrent();
    scrollTop();
  });
});
document.getElementById('wbScenario')?.addEventListener('change', (event) => {
  const value = /** @type {HTMLSelectElement} */ (event.target).value;
  if (!validScenarios.includes(value)) return;
  scenario = value;
  previewState = buildPreviewState(scenario);
  resetModelCaches();
  selectedWeekStart = null;
  selectedDayDate = null;
  selectedDate = null;
  weekFilter = 'all';
  weekSearch = '';
  selectedMetric = 'load';
  closeSheet();
  renderCurrent();
});
document.getElementById('wbTheme')?.addEventListener('change', (event) => {
  const value = /** @type {HTMLSelectElement} */ (event.target).value;
  if (!['dark', 'light', 'black'].includes(value)) return;
  appearance.mode = value;
  applyAppearance();
  renderCurrent();
});
document.getElementById('wbAccent')?.addEventListener('change', (event) => {
  const value = /** @type {HTMLSelectElement} */ (event.target).value;
  if (value === 'custom') appearance.accent = 'custom';
  else if (STUDIO3_ACCENTS.some((entry) => entry.id === value)) appearance.accent = value;
  applyAppearance();
  renderCurrent();
});
document.getElementById('wbCustom')?.addEventListener('input', (event) => {
  const hex = normalizeHexColor(/** @type {HTMLInputElement} */ (event.target).value);
  if (!hex) return;
  appearance.customHex = hex;
  appearance.accent = 'custom';
  applyAppearance();
  renderCurrent();
});
document.getElementById('wbRange')?.addEventListener('change', (event) => {
  const value = /** @type {HTMLSelectElement} */ (event.target).value;
  if (validRanges.includes(value)) rangeSelection = value;
  renderCurrent();
});
document.getElementById('wbText')?.addEventListener('change', (event) => {
  textScale = /** @type {HTMLSelectElement} */ (event.target).value === '200' ? 200 : 100;
  applyAppearance();
  renderCurrent();
});

const sheet = /** @type {HTMLDialogElement|null} */ (document.getElementById('adSheet'));
sheet?.addEventListener('click', (event) => {
  if (event.target === sheet) closeSheet();
});
sheet?.addEventListener('close', restoreSheetFocus);

// Boot: apply appearance once, load the model, render.
applyAppearance();
resetModelCaches();
renderCurrent();
