// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 Phase A.2 — isolated interactive preview app
// -----------------------------------------------------------------------------
// Read-only preview over the Phase A.1 + A.2 pure models and canonical owners.
// No production imports that mutate app state; no durable writes; no network.
// =============================================================================
import { fromCanonicalWeight } from '../../js/metrics/weight-unit.js';
import { addDaysISO } from '../../js/dates.js';
import {
  applyStudio3Tokens, STUDIO3_ACCENTS, defaultStudio3Prefs, normalizeHexColor,
} from '../../js/theme/tokens.studio3.js';
import {
  HOME_CARDS, HOME_PINNED_CARD, moveCard, orderedCards, resetSurface, setCardVisible,
} from '../../js/ui/customize.js';
import { validateCustomRange } from '../../js/analytics/ranges.js';
import { readinessBand, READINESS_BANDS } from '../../js/analytics/recovery-overview-model.js';
import { formatEffortPace } from '../../js/analytics/best-efforts.js';
import { rateStatusLabel } from '../../js/metrics/bodyweight.js';
import { anatomyFigureHTML } from '../../js/analytics/anatomy.js';
import { SETTINGS_REGISTRY } from '../../js/settings/registry.js';
import { SETTINGS_CATEGORIES } from '../../js/settings/categories.js';
import {
  buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE, A2_SCENARIOS, A2_SCENARIO_LABELS,
} from './fixtures.js';
import {
  buildA2Dashboard, buildActivityDetail, formatDurationMinutes, formatPace,
  formatDistanceKm, formatWeightValue, CATEGORY_LABELS,
} from './a2-model.js';
import { ANALYTICS_AREAS, ANALYTICS_RANGE_OPTIONS } from './analytics-model.js';

/* ── Icons ─────────────────────────────────────────────────────────────────── */
const PATHS = Object.freeze({
  home: 'M3 10L12 3 21 10V21H15V14H9V21H3Z',
  train: 'M2 12H22 M5 6V18 M8 4V20 M16 4V20 M19 6V18',
  history: 'M3 11A9 9 0 1 1 5 18 M3 5V11H9 M12 7V13L16 15',
  plans: 'M4 5H20V21H4Z M4 10H20 M8 3V7 M16 3V7 M8 14H10 M14 14H16 M8 17H10',
  progress: 'M4 20V13 M10 20V5 M16 20V9 M22 20V2',
  settings: 'M12 15A3 3 0 1 0 12 9A3 3 0 0 0 12 15 M19 12A7 7 0 0 0 19 10L21 8.5 19 5 16.8 6.2A7 7 0 0 0 14.5 5L14 2H10L9.5 5A7 7 0 0 0 7.2 6.2L5 5 3 8.5 5 10A7 7 0 0 0 5 14L3 15.5 5 19 7.2 17.8A7 7 0 0 0 9.5 19L10 22H14L14.5 19A7 7 0 0 0 16.8 17.8L19 19 21 15.5Z',
  pulse: 'M2 12H7L10 4 14 20 17 12H22',
  walk: 'M14 5A1.5 1.5 0 1 0 13.99 5 M5 14L7 9 12 7 16 12H20 M12 7L10 14L15 17L16 22 M10 14L6 22',
  run: 'M16 5A1.5 1.5 0 1 0 15.99 5 M5 10L9 7 14 9 17 13H21 M14 9L10 14L15 16L12 22 M10 14L7 18H2',
  bike: 'M8 16A3 3 0 1 0 8 16.01 M22 16A3 3 0 1 0 22 16.01 M5 16L9 10H16L12 16H5 M19 16L15 6H12 M4 9L9 10',
  rest: 'M20 15A9 9 0 0 1 9 3A9 9 0 1 0 20 15Z',
  arrow: 'M4 12H20 M14 6L20 12 14 18',
  arrowUpRight: 'M7 17L17 7 M9 7H17V15',
  close: 'M5 5L19 19 M19 5L5 19',
  next: 'M9 6L15 12L9 18',
  prev: 'M15 6L9 12L15 18',
  check: 'M5 12.5L10 17.5L19 7',
  sliders: 'M4 7H14 M18 7H20 M4 17H10 M14 17H20 M16 4V10 M8 14V20',
  info: 'M12 21A9 9 0 1 0 12 3A9 9 0 0 0 12 21Z M12 11V16 M12 8H12.01',
  search: 'M11 19A8 8 0 1 0 11 3A8 8 0 0 0 11 19Z M17 17L21 21',
  up: 'M6 15L12 9L18 15',
  down: 'M6 9L12 15L18 9',
  chevron: 'M9 6L15 12L9 18',
  clock: 'M12 21A9 9 0 1 0 12 3A9 9 0 0 0 12 21Z M12 7V12L15 14',
  body: 'M12 5A2 2 0 1 0 12 5.01 M8 9H16 M9 9L8 20 M15 9L16 20 M8 14H16',
  log: 'M5 4H19V20H5Z M9 9H15 M9 13H15 M9 17H13',
  spark: 'M12 3L13.8 8.7L20 9L15 12.7L16.7 18.8L12 15.3L7.3 18.8L9 12.7L4 9L10.2 8.7Z',
});
function ic(name, cls = '') {
  const key = Object.keys(PATHS).find((entry) => entry.toLowerCase() === String(name || '').toLowerCase()) || 'info';
  const path = PATHS[key] || PATHS.info;
  return `<svg class="ad-ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
}

/* ── Formatting helpers ────────────────────────────────────────────────────── */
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
function formatNumber(value, decimals = 0) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-AU', { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}
function plural(count, word) { return `${count} ${word}${count === 1 ? '' : 's'}`; }
function sessionDurationLabel(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  return total < 120 ? `${total} min` : formatDurationMinutes(total);
}
function decimal(value, places = 1) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-AU', { maximumFractionDigits: places, minimumFractionDigits: 0 });
}
function formatSleepClock(hours) {
  if (hours == null || !Number.isFinite(Number(hours))) return '—';
  const total = Math.round(Number(hours) * 60);
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`;
}
function formatValueByKind(value, kind, unit = '') {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  switch (kind) {
    case 'minutes': return formatDurationMinutes(value);
    case 'hours': case 'sleep': return formatSleepClock(value);
    case 'distance': return formatDistanceKm(value, unit || 'km');
    case 'pace': return formatPace(value) || '—';
    case 'weight': return formatWeightValue(value, unit || 'kg');
    case 'percent': return `${Math.round(Number(value))}%`;
    case 'signed': return `${value > 0 ? '+' : ''}${decimal(value, 1)}`;
    default: return decimal(value, 1);
  }
}
function sessionLoadLabel(session) {
  const known = session.loadKnown != null ? session.loadKnown : (session.rpe != null && Number(session.durationSec) > 0);
  if (known) return `${Math.round(Number(session.load) || 0)} pts`;
  if (session.rpe != null) return 'Effort known · no duration';
  return (Number(session.minutes) > 0 || Number(session.durationSec) > 0) ? 'Unrated' : 'Effort unknown';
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
const MIX_ORDER = ['strength', 'conditioning', 'running', 'walking', 'endurance', 'motorised', 'mindBody', 'other'];
function modalityFor(category) { return MODALITY[category] || MODALITY.other; }
const METRIC_STYLE = Object.freeze({
  load: { color: 'var(--ad-accent)', icon: 'pulse' },
  lift: { color: 'var(--ad-running)', icon: 'train' },
  goal: { color: 'var(--ad-record)', icon: 'plans' },
  running: { color: 'var(--ad-conditioning)', icon: 'run' },
  conditioning: { color: 'var(--ad-conditioning)', icon: 'pulse' },
  cycling: { color: 'var(--ad-running)', icon: 'bike' },
  bodyweight: { color: 'var(--ad-recovery)', icon: 'body' },
  recovery: { color: 'var(--ad-accent)', icon: 'rest' },
  consistency: { color: 'var(--ad-accent)', icon: 'progress' },
  motorsport: { color: 'var(--ad-motorised)', icon: 'bike' },
});

/* ── URL/state ─────────────────────────────────────────────────────────────── */
const params = new URLSearchParams(window.location.search);
const validScreens = ['today', 'history', 'week', 'analytics', 'progress'];
const validThemes = ['dark', 'light', 'black'];
const validStyles = ['performance', 'athletic', 'overview'];
const validNavs = ['five', 'four'];
const validRanges = ['7d', '30d', '3m', '1y', 'all', '4w', '8w', '12w', '26w', '52w'];
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
function parseRange(raw, start, end) {
  if (validRanges.includes(raw)) return raw;
  if (raw === 'custom') {
    const check = validateCustomRange(start, end);
    if (check.ok) return { id: 'custom', startISO: check.startISO, endISO: check.endISO };
  }
  return '30d';
}
function parseTargetScreen(raw) {
  if (raw === 'progress') return 'analytics';
  if (raw === 'week') return 'history';
  if (raw === 'today' || raw === 'history' || raw === 'analytics') return raw;
  return 'today';
}
const ui = {
  screen: parseTargetScreen(params.get('screen') || 'today'),
  scenario: A2_SCENARIOS.includes(params.get('scenario')) ? params.get('scenario') : 'experienced',
  theme: validThemes.includes(params.get('theme')) ? params.get('theme') : 'dark',
  accent: STUDIO3_ACCENTS.some((entry) => entry.id === params.get('accent'))
    ? params.get('accent') : (params.get('accent') === 'custom' ? 'custom' : 'teal'),
  customHex: normalizeHexColor(params.get('custom')) || '#3dd6b4',
  surfaceStyle: 'neutral',
  textScale: params.get('text') === '200' ? 200 : 100,
  nav: validNavs.includes(params.get('nav')) ? params.get('nav') : 'five',
  todayStyle: validStyles.includes(params.get('todayStyle')) ? params.get('todayStyle') : 'performance',
  artwork: params.get('art') === 'off' ? 'off' : 'on',
  range: parseRange(params.get('range') || '30d', params.get('start'), params.get('end')),
  anchorOffset: Number.parseInt(params.get('offset') || '0', 10) || 0,
  area: ANALYTICS_AREAS.some((entry) => entry.id === params.get('area')) ? params.get('area') : 'overview',
  exercise: params.get('exercise') || '',
  muscle: params.get('muscle') || '',
  recoveryMetric: params.get('recoveryMetric') || 'sleepHours',
  chart: params.get('chart') || '',
  week: validDate(params.get('week')) ? params.get('week') : null,
  date: validDate(params.get('date')) ? params.get('date') : null,
  day: validDate(params.get('day')) ? params.get('day') : null,
  sheet: params.get('sheet') ? {
    type: params.get('sheet'),
    id: params.get('sheetId') || '', date: params.get('sheetDate') || '',
    lift: params.get('sheetLift') || '', chart: params.get('sheetChart') || '',
    point: Number(params.get('sheetPoint') || '-1'), muscle: params.get('sheetMuscle') || '',
    surface: params.get('sheetSurface') || '', scope: params.get('sheetScope') || '',
  } : null,
  entry: params.get('entry') || '',
  weekFilter: params.get('filter') || 'all',
  weekSearch: params.get('q') || '',
};
if (params.get('embed') === '1') ui.embed = true;
let previewState = buildA2State(ui.scenario);
let modelCache = new Map();
let detailCache = new Map();
let sheetTrigger = null;
let sheetTriggerLookup = null;
let sheetPushed = false;
let chartSelections = new Map();
let chartCompare = new Map();
let chartMetricSelections = new Map();
let homeFilter = 'all';
let homeSearch = '';
const lastFocusedKey = { value: '' };
let pendingFocusLookup = null;
let sheetStateDirty = false;

function rangeKey() {
  return typeof ui.range === 'string' ? ui.range : `custom:${ui.range.startISO}:${ui.range.endISO}`;
}
function serialiseRange(p) {
  if (typeof ui.range === 'string') p.set('range', ui.range);
  else { p.set('range', 'custom'); p.set('start', ui.range.startISO); p.set('end', ui.range.endISO); }
}
function currentUrl(includeSheet = true) {
  const p = new URLSearchParams();
  if (ui.embed) p.set('embed', '1');
  if (ui.screen !== 'today') p.set('screen', ui.screen);
  if (ui.scenario !== 'experienced') p.set('scenario', ui.scenario);
  if (ui.theme !== 'dark') p.set('theme', ui.theme);
  if (ui.accent !== 'teal') p.set('accent', ui.accent);
  if (ui.accent === 'custom') p.set('custom', ui.customHex);
  if (ui.textScale === 200) p.set('text', '200');
  if (ui.nav !== 'five') p.set('nav', ui.nav);
  if (ui.todayStyle !== 'performance') p.set('todayStyle', ui.todayStyle);
  if (ui.artwork === 'off') p.set('art', 'off');
  if (rangeKey() !== '30d') serialiseRange(p);
  if (ui.anchorOffset) p.set('offset', String(ui.anchorOffset));
  if (ui.screen === 'analytics') {
    if (ui.area !== 'overview') p.set('area', ui.area);
    if (ui.exercise) p.set('exercise', ui.exercise);
    if (ui.muscle) p.set('muscle', ui.muscle);
    if (ui.recoveryMetric !== 'sleepHours') p.set('recoveryMetric', ui.recoveryMetric);
    if (ui.chart) p.set('chart', ui.chart);
  }
  if (ui.week) p.set('week', ui.week);
  if (ui.date) p.set('date', ui.date);
  if (ui.day) p.set('day', ui.day);
  if (ui.screen === 'history') {
    if (ui.weekFilter && ui.weekFilter !== 'all') p.set('filter', ui.weekFilter);
    if (ui.weekSearch) p.set('q', ui.weekSearch);
  }
  if (includeSheet && ui.sheet) {
    p.set('sheet', ui.sheet.type);
    if (ui.sheet.id) p.set('sheetId', ui.sheet.id);
    if (ui.sheet.date) p.set('sheetDate', ui.sheet.date);
    if (ui.sheet.lift) p.set('sheetLift', ui.sheet.lift);
    if (ui.sheet.chart) p.set('sheetChart', ui.sheet.chart);
    if (Number.isFinite(ui.sheet.point) && ui.sheet.point >= 0) p.set('sheetPoint', String(ui.sheet.point));
    if (ui.sheet.muscle) p.set('sheetMuscle', ui.sheet.muscle);
    if (ui.sheet.surface) p.set('sheetSurface', ui.sheet.surface);
    if (ui.sheet.scope) p.set('sheetScope', ui.sheet.scope);
  }
  const qs = p.toString();
  return `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
}
function writeUrl({ push = false, replace = false, sheetPushedValue = null, scrollY = null } = {}) {
  const url = currentUrl(true);
  const state = {
    sheetPushed: sheetPushedValue == null ? Boolean(history.state?.sheetPushed) : sheetPushedValue,
    scrollY: scrollY == null ? window.scrollY : scrollY,
    key: Math.random().toString(36).slice(2),
  };
  if (push) history.pushState(state, '', url);
  else if (replace) history.replaceState(state, '', url);
  else history.replaceState({ ...(history.state || {}), ...state }, '', url);
}
function readUrlIntoState() {
  const p = new URLSearchParams(window.location.search);
  ui.screen = parseTargetScreen(p.get('screen') || 'today');
  ui.scenario = A2_SCENARIOS.includes(p.get('scenario')) ? p.get('scenario') : 'experienced';
  ui.theme = validThemes.includes(p.get('theme')) ? p.get('theme') : 'dark';
  ui.accent = STUDIO3_ACCENTS.some((e) => e.id === p.get('accent')) ? p.get('accent') : (p.get('accent') === 'custom' ? 'custom' : 'teal');
  ui.customHex = normalizeHexColor(p.get('custom')) || '#3dd6b4';
  ui.textScale = p.get('text') === '200' ? 200 : 100;
  ui.nav = validNavs.includes(p.get('nav')) ? p.get('nav') : 'five';
  ui.todayStyle = validStyles.includes(p.get('todayStyle')) ? p.get('todayStyle') : 'performance';
  ui.artwork = p.get('art') === 'off' ? 'off' : 'on';
  ui.range = parseRange(p.get('range') || '30d', p.get('start'), p.get('end'));
  ui.anchorOffset = Number.parseInt(p.get('offset') || '0', 10) || 0;
  ui.area = ANALYTICS_AREAS.some((entry) => entry.id === p.get('area')) ? p.get('area') : 'overview';
  ui.exercise = p.get('exercise') || '';
  ui.muscle = p.get('muscle') || '';
  ui.recoveryMetric = p.get('recoveryMetric') || 'sleepHours';
  ui.chart = p.get('chart') || '';
  ui.week = validDate(p.get('week')) ? p.get('week') : null;
  ui.date = validDate(p.get('date')) ? p.get('date') : null;
  ui.day = validDate(p.get('day')) ? p.get('day') : null;
  ui.entry = p.get('entry') || '';
  ui.weekFilter = p.get('filter') || 'all';
  ui.weekSearch = p.get('q') || '';
  ui.sheet = p.get('sheet') ? {
    type: p.get('sheet'), id: p.get('sheetId') || '', date: p.get('sheetDate') || '',
    lift: p.get('sheetLift') || '', chart: p.get('sheetChart') || '',
    point: Number(p.get('sheetPoint') || '-1'), muscle: p.get('sheetMuscle') || '',
    surface: p.get('sheetSurface') || '', scope: p.get('sheetScope') || '',
  } : null;
  const scenarioChanged = ui.scenario !== previewState?._a2Scenario;
  if (scenarioChanged) previewState = buildA2State(ui.scenario);
  previewState._a2Scenario = ui.scenario;
}
function rebuildStateForScenario() {
  previewState = buildA2State(ui.scenario);
  previewState._a2Scenario = ui.scenario;
  resetModelCaches();
}

function homeUiSignature() {
  return JSON.stringify({
    ui: previewState.settings?.ui || {},
    performance: previewState.settings?.dashboardPerformance || null,
  });
}
function currentModelKey() {
  return [
    ui.scenario, rangeKey(), String(ui.anchorOffset || 0), ui.area, ui.exercise, ui.muscle, ui.recoveryMetric,
    ui.week || '', ui.date || '', ui.day || '', homeUiSignature(),
  ].join('|');
}
function getModel() {
  const key = currentModelKey();
  if (!modelCache.has(key)) {
    modelCache.set(key, buildA2Dashboard(previewState, {
      todayISO: PREVIEW_TODAY, tz: PREVIEW_TIMEZONE,
      analyticsRange: ui.range, anchorOffset: ui.anchorOffset,
      area: ui.area, exercise: ui.exercise, muscle: ui.muscle, recoveryMetric: ui.recoveryMetric,
      selectedWeekStart: ui.week || undefined, selectedDate: ui.date || undefined,
    }));
  }
  return modelCache.get(key);
}
function getDetail(sessionId) {
  const key = `${currentModelKey()}|${sessionId}`;
  if (!detailCache.has(key)) detailCache.set(key, buildActivityDetail(previewState, sessionId, { tz: PREVIEW_TIMEZONE }));
  return detailCache.get(key);
}
function resetModelCaches() { modelCache = new Map(); detailCache = new Map(); chartSelections = new Map(); chartCompare = new Map(); chartMetricSelections = new Map(); }
function applyAppearance() {
  const root = document.documentElement;
  const base = defaultStudio3Prefs();
  const prefs = {
    ...base,
    appearance: {
      ...base.appearance, mode: ui.theme, accent: ui.accent, customHex: ui.customHex, surfaceStyle: ui.surfaceStyle,
    },
  };
  const resolvedMode = ui.theme === 'light' ? 'light' : ui.theme === 'black' ? 'black' : 'dark';
  applyStudio3Tokens(root, prefs, { resolvedMode });
  root.dataset.theme = ui.theme === 'light' ? 'light' : 'dark';
  root.style.fontSize = ui.textScale === 200 ? '200%' : '';
}
function ensureSelections(model) {
  const days = model.today.last7.days || [];
  if (!ui.day || !days.some((day) => day.dateISO === ui.day)) {
    const latestWithData = [...days].reverse().find((day) => day.sessions.length > 0);
    ui.day = latestWithData?.dateISO || days[days.length - 1]?.dateISO || null;
  }
  if (ui.date && !model.week.days.some((day) => day.dateISO === ui.date)) ui.date = null;
  if (ui.area && !model.analytics.areas[ui.area]) ui.area = 'overview';
  if (!ui.exercise && model.analytics.areas.strength?.selectedExercise) ui.exercise = '';
  if (!ui.muscle && model.analytics.areas.strength?.muscleMap?.selectedId) ui.muscle = '';
}

/* ─────────────────────────────────────────────────────────────────────────────
   Activity artwork, charts and shared presentation primitives
   ───────────────────────────────────────────────────────────────────────────── */
const TOPIC_LABELS = Object.freeze({
  strength: 'Strength session', running: 'Running session', cycling: 'Endurance ride',
  conditioning: 'Conditioning / F45', recovery: 'Recovery day', enduro: 'Motorsport session',
});
function activityArt(topic = 'strength') {
  const key = ['strength', 'running', 'cycling', 'conditioning', 'recovery', 'enduro'].includes(topic) ? topic : 'strength';
  const labels = { strength: 'Strength workout illustration', running: 'Running workout illustration', cycling: 'Cycling workout illustration', conditioning: 'Conditioning workout illustration', recovery: 'Recovery illustration', enduro: 'Motorsport illustration' };
  const defs = `<defs><linearGradient id="adArtBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--ad-art-sky-1)"/><stop offset="1" stop-color="var(--ad-art-sky-2)"/></linearGradient></defs>`;
  let art = '';
  if (key === 'strength') {
    art = `<g transform="translate(54 -7) scale(.55)">
<defs>
<linearGradient id="rim" x2=".7" y2="1"><stop stop-color="#ecffed"/><stop offset=".14" stop-color="#6ce3c3"/><stop offset=".32" stop-color="#255449"/><stop offset=".59" stop-color="#0e2825"/><stop offset="1" stop-color="#030b10"/></linearGradient>
<linearGradient id="metal" x2="0" y2="1"><stop stop-color="#3b6966"/><stop offset=".16" stop-color="#edfefa"/><stop offset=".26" stop-color="#8fadaa"/><stop offset=".4" stop-color="#27433e"/><stop offset=".68" stop-color="#081a1e"/><stop offset=".8" stop-color="#59867d"/><stop offset="1" stop-color="#0a1519"/></linearGradient>
<linearGradient id="face" x2="1" y2=".8"><stop stop-color="#54877f"/><stop offset=".34" stop-color="#203934"/><stop offset=".72" stop-color="#091d1e"/><stop offset="1" stop-color="#34786c"/></linearGradient>
<pattern id="lines" width="4" height="5" patternUnits="userSpaceOnUse"><path d="M0 0V5" stroke="#061718" opacity=".6" stroke-width="2"/></pattern>

<g id="disc"><path d="M-77-180H0V180H-77A132 180 0 0 1-77-180" fill="url(#rim)" stroke="#0d2823" stroke-width="4"/><ellipse rx="133" ry="180" fill="url(#rim)"/><ellipse rx="130" ry="176" fill="url(#face)"/><g transform="scale(.73 1)"><circle r="163" fill="none" stroke="#081413" stroke-width="5"/><circle r="159" fill="none" stroke="#63988c"/><circle r="120" fill="url(#rim)"/><circle r="115" fill="url(#face)" stroke="#071717" stroke-width="6"/><circle r="66" fill="#091a1a" stroke="url(#rim)" stroke-width="9"/><circle r="45" fill="url(#metal)"/></g></g>
</defs>
<g transform="translate(265 226) rotate(18)"><rect x="-350" y="-12" width="360" height="24" fill="url(#metal)"/><use href="#disc" x="-85"/><use href="#disc"/><g transform="scale(.73 1)"><g data-plate-brand="OPENHYBRID 20 KG" fill="none" stroke="#a4daca" stroke-width="5" stroke-linejoin="round">
<path transform="rotate(-45.0) translate(0 -145)" d="M-7-5Q-7-10 0-10T7-5V5Q7 10 0 10T-7 5Z"/>
<path transform="rotate(-35.0) translate(0 -145)" d="M-6 10V-10H1Q7-10 7-4T1 2H-6"/>
<path transform="rotate(-25.0) translate(0 -145)" d="M7-10H-6V10H7M-6 0H4"/>
<path transform="rotate(-15.0) translate(0 -145)" d="M-7 10V-10L7 10V-10"/>
<path transform="rotate(-5.0) translate(0 -145)" d="M-7-10V10M7-10V10M-7 0H7"/>
<path transform="rotate(5.0) translate(0 -145)" d="M-7-10L0 1L7-10M0 1V10"/>
<path transform="rotate(15.0) translate(0 -145)" d="M-6-10H1Q7-10 7-5T1 0H-6M1 0Q7 0 7 5T1 10H-6V-10"/>
<path transform="rotate(25.0) translate(0 -145)" d="M-6 10V-10H1Q7-10 7-4T1 2H-6M0 2L7 10"/>
<path transform="rotate(35.0) translate(0 -145)" d="M0-10V10"/>
<path transform="rotate(45.0) translate(0 -145)" d="M-6-10H0Q7-10 7-3V3Q7 10 0 10H-6Z"/>
<path transform="rotate(160.0) translate(0 -145)" d="M-7-6Q-5-12 3-10Q10-7 3 0L-7 10H7"/>
<path transform="rotate(170.0) translate(0 -145)" d="M-7-5Q-7-10 0-10T7-5V5Q7 10 0 10T-7 5Z"/>
<path transform="rotate(190.0) translate(0 -145)" d="M-7-10V10M7-10L-7 2M-1-3L8 10"/>
<path transform="rotate(200.0) translate(0 -145)" d="M7-7Q2-12-4-9Q-8-7-7 2Q-7 12 6 9V1H0"/>
</g></g><rect x="0" y="-28" width="180" height="56" fill="url(#metal)"/><rect x="0" y="-28" width="180" height="56" fill="url(#lines)"/><rect x="131" y="-28" width="6" height="56" fill="#26393b"/><ellipse cx="180" rx="20" ry="28" fill="url(#rim)"/><ellipse cx="180" rx="16" ry="24" fill="#071815" stroke="#6c9289" stroke-width="2"/></g></g>`;
  } else if (key === 'running') {
    art = `<g>
      <circle cx="286" cy="60" r="36" fill="var(--ad-art-moon)" opacity=".9"/>
      <path d="M-20 220C80 120 160 114 220 150S330 150 400 84" fill="none" stroke="var(--ad-art-ridge-4)" stroke-width="54" opacity=".65"/>
      <path d="M-20 220C80 120 160 114 220 150S330 150 400 84" fill="none" stroke="var(--ad-art-moon)" stroke-width="4" stroke-dasharray="10 13" opacity=".8"/>
      <path d="M64 180c36-38 72-38 108 0s72 38 108 0 72-38 108 0" fill="none" stroke="var(--ad-art-ridge-3)" stroke-width="4" opacity=".85"/>
      <g transform="translate(196 88)" fill="none" stroke="var(--ad-hero-pill)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="24" cy="10" r="7" fill="var(--ad-hero-pill)" stroke="none"/>
        <path d="M20 22l-8 28 14 10-6 24M12 50l20-12 14 12M32 40l14-18M8 28l-10 14M42 24l12 6"/>
      </g>
      <circle cx="80" cy="40" r="3" fill="var(--ad-art-star)" opacity=".75"/><circle cx="130" cy="64" r="2" fill="var(--ad-art-star)" opacity=".6"/>
    </g>`;
  } else if (key === 'cycling') {
    art = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="210" cy="52" r="30" fill="var(--ad-art-moon)" opacity=".85"/>
      <path d="M20 190h320" stroke="var(--ad-art-ridge-4)" stroke-width="4"/>
      <circle cx="92" cy="150" r="42" stroke="var(--ad-art-moon)" stroke-width="6"/><circle cx="266" cy="150" r="42" stroke="var(--ad-art-moon)" stroke-width="6"/>
      <g stroke="var(--ad-art-ridge-3)" stroke-width="2" opacity=".8"><path d="M92 108v84M50 150h84M62 120l60 60M122 120l-60 60"/><path d="M266 108v84M224 150h84M236 120l60 60M296 120l-60 60"/></g>
      <path d="M92 150l52-68h62l24 68M144 82l36 68h86M206 82l-20-24h-30" stroke="var(--ad-hero-pill)" stroke-width="7"/>
      <path d="M208 58h28" stroke="var(--ad-hero-pill)" stroke-width="8"/>
      <circle cx="180" cy="150" r="10" fill="var(--ad-art-ridge-4)" stroke="var(--ad-art-moon)" stroke-width="4"/>
      <path d="M240 40l18 7-18 8z" fill="var(--ad-hero-pill)" stroke="none"/>
    </g>`;
  } else if (key === 'conditioning') {
    art = `<g>
      <circle cx="116" cy="146" r="42" fill="var(--ad-art-moon)"/>
      <path d="M84 142c0-34 12-52 32-52s32 18 32 52" fill="none" stroke="var(--ad-art-ridge-4)" stroke-width="12" stroke-linecap="round"/>
      <circle cx="258" cy="164" r="28" fill="var(--ad-art-ridge-3)" opacity=".9"/>
      <path d="M236 162c0-24 8-36 22-36s22 12 22 36" fill="none" stroke="var(--ad-art-ridge-5)" stroke-width="9" stroke-linecap="round"/>
      <g stroke="var(--ad-hero-pill)" stroke-width="6" stroke-linecap="round" opacity=".9"><path d="M24 84l48 0M24 108l66 0M24 132l34 0"/><path d="M292 70l36 0M308 94l20 0"/></g>
      <g fill="var(--ad-art-star)" opacity=".75"><circle cx="184" cy="46" r="3"/><circle cx="228" cy="68" r="2"/><circle cx="302" cy="38" r="2.5"/></g>
      <path d="M24 190h312" stroke="var(--ad-art-ridge-4)" stroke-width="4" stroke-linecap="round"/>
    </g>`;
  } else if (key === 'enduro') {
    art = `<g>
      <circle cx="290" cy="58" r="30" fill="var(--ad-art-moon)" opacity=".85"/>
      <path d="M-10 192h380" stroke="var(--ad-art-ridge-4)" stroke-width="5"/>
      <g transform="translate(48 78)">
        <circle cx="64" cy="84" r="42" fill="none" stroke="var(--ad-art-moon)" stroke-width="7"/>
        <circle cx="64" cy="84" r="12" fill="var(--ad-art-ridge-4)"/>
        <path d="M64 42v84M22 84h84M34 54l60 60M94 54l-60 60" stroke="var(--ad-art-ridge-3)" stroke-width="2" opacity=".85"/>
        <path d="M100 84l34-34h44l22 34M134 50l14 34h52" fill="none" stroke="var(--ad-hero-pill)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M164 50l-8-20h-26" fill="none" stroke="var(--ad-hero-pill)" stroke-width="7" stroke-linecap="round"/>
      </g>
      <g transform="translate(228 26)">
        <path d="M36 56c2-28 20-44 42-44s36 16 38 40c-10-8-20-10-36-10-18 0-30 4-44 14z" fill="var(--ad-art-moon)"/>
        <path d="M54 54h46l10 28H46z" fill="var(--ad-art-ridge-4)" opacity=".85"/>
        <path d="M52 34h30l12 16H42z" fill="var(--ad-art-ridge-3)" opacity=".8"/>
        <g fill="var(--ad-art-moon)"><rect x="90" y="18" width="10" height="10"/><rect x="110" y="18" width="10" height="10"/><rect x="100" y="28" width="10" height="10"/><rect x="80" y="28" width="10" height="10"/></g>
      </g>
      <path d="M18 120h44M18 142h28" stroke="var(--ad-art-star)" stroke-width="4" stroke-linecap="round" opacity=".65"/>
    </g>`;
  } else {
    art = `<g>
      <path d="M232 58a56 56 0 1 0 48 86 48 48 0 0 1-48-86z" fill="var(--ad-art-moon)" opacity=".95"/>
      <path d="M24 190h312" stroke="var(--ad-art-ridge-4)" stroke-width="4" stroke-linecap="round" opacity=".75"/>
      <path d="M64 176c36-42 78-42 114 0M178 176c28-30 60-30 88 0" fill="none" stroke="var(--ad-art-ridge-3)" stroke-width="5" stroke-linecap="round" opacity=".85"/>
      <g fill="var(--ad-art-star)" opacity=".8"><circle cx="92" cy="56" r="3"/><circle cx="146" cy="36" r="2"/><circle cx="184" cy="72" r="2.5"/><circle cx="288" cy="140" r="2"/></g>
      <path d="M34 88c18-22 44-22 62 0M54 124c14-16 34-16 48 0" fill="none" stroke="var(--ad-hero-pill)" stroke-width="5" stroke-linecap="round" opacity=".8"/>
    </g>`;
  }
  return `<svg class="ad-hero__art ad-hero__art--${key}" data-artwork-topic="${key}" viewBox="0 0 360 220" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(labels[key])}">${defs}<rect width="360" height="220" fill="url(#adArtBg)"/>${art}</svg>`;
}
let chartUid = 0;
function areaSpark(values, color) {
  const nums = (Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite);
  if (nums.length < 2) return '<div class="ad-metric__plot ad-metric__plot--empty" aria-hidden="true"></div>';
  const min = Math.min(...nums); const max = Math.max(...nums); const span = max - min || 1;
  const pts = nums.map((value, index) => [Number((2 + (index * 396) / (nums.length - 1)).toFixed(1)), Number((87 - 74 * ((value - min) / span)).toFixed(1))]);
  const d = `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')}`;
  const id = `adGrad${++chartUid}`;
  return `<svg class="ad-metric__plot" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="${id}" x2="0" y2="1"><stop offset="0" style="stop-color:${color};stop-opacity:.27"/><stop offset="1" style="stop-color:${color};stop-opacity:0"/></linearGradient></defs><path d="${d}V100H${pts[0][0]}Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
function miniSpark(values, color) {
  const nums = (Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite).slice(-14);
  if (nums.length < 2) return '';
  const min = Math.min(...nums); const max = Math.max(...nums); const span = max - min || 1;
  const pts = nums.map((value, index) => [Number((2 + (index * 44) / (nums.length - 1)).toFixed(1)), Number((19 - 15 * ((value - min) / span)).toFixed(1))]);
  const d = `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')}`;
  return `<svg class="ad-spark" viewBox="0 0 48 22" preserveAspectRatio="none" role="img" aria-label="Recent trend"><path d="${d}V22H${pts[0][0]}Z" style="fill:${color};opacity:.15"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
function readinessRing(readiness) {
  const score = readiness.score;
  const active = score != null ? Math.round((Math.max(0, Math.min(100, Number(score))) / 100) * 60) : 0;
  const ticks = Array.from({ length: 60 }, (_, index) => {
    const rotation = (-140 + (index * 280) / 59).toFixed(2);
    return `<path transform="rotate(${rotation} 70 70)" d="M70 7V18" stroke="${index < active ? 'var(--ad-accent)' : 'var(--ad-line-strong)'}" stroke-width="3.2"/>`;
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
   Navigation, header and intro (five-tab vs four-tab + prominent History)
   ───────────────────────────────────────────────────────────────────────────── */
function navButton(label, iconName, active, action, dataset = {}) {
  const attrs = Object.entries(dataset).map(([key, value]) => ` data-${key}="${esc(value)}"`).join('');
  return `<button type="button" class="ad-nav__btn${active ? ' is-active' : ''}" data-action="${action}"${attrs}${active ? ' aria-current="page"' : ''}>${ic(iconName)}<span>${esc(label)}</span></button>`;
}
function renderHeader(model) {
  const initial = String(model.athlete.name || 'A').trim().charAt(0).toUpperCase() || 'A';
  const navItems = ui.nav === 'five'
    ? `${navButton('Home', 'home', ui.screen === 'today', 'set-screen', { screen: 'today' })}
       ${navButton('Train', 'train', false, 'open-preserved', { surface: 'train' })}
       ${navButton('History', 'history', ui.screen === 'history', 'set-screen', { screen: 'history' })}
       ${navButton('Analytics', 'progress', ui.screen === 'analytics', 'set-screen', { screen: 'analytics' })}
       ${navButton('Plans', 'plans', false, 'open-preserved', { surface: 'plans' })}`
    : `${navButton('Home', 'home', ui.screen === 'today', 'set-screen', { screen: 'today' })}
       ${navButton('Train', 'train', false, 'open-preserved', { surface: 'train' })}
       ${navButton('Analytics', 'progress', ui.screen === 'analytics', 'set-screen', { screen: 'progress' })}
       ${navButton('Plans', 'plans', false, 'open-preserved', { surface: 'plans' })}`;
  const historyProminent = ui.nav === 'four'
    ? `<button type="button" class="ad-history-btn${ui.screen === 'history' ? ' is-active' : ''}" data-action="set-screen" data-screen="history" aria-label="Open training history"${ui.screen === 'history' ? ' aria-current="page"' : ''}>${ic('history')}<span>History</span></button>`
    : '';
  return `<header class="ad-header" data-nav-option="${esc(ui.nav)}"><div class="ad-wrap">
    <a class="ad-brand" href="?screen=today" data-action="set-screen" data-screen="today" aria-label="OpenHybrid — Today"><img src="../../favicon.svg" alt=""><span>open<em>Hybrid</em></span></a>
    <nav class="ad-nav" aria-label="Primary" data-nav-option="${esc(ui.nav)}">${navItems}</nav>
    <div class="ad-head-right">
      <small class="ad-head-synthetic">Synthetic data</small>
      ${historyProminent}
      <button type="button" class="ad-iconbtn ad-settings-gear" data-action="open-preserved" data-surface="settings" aria-label="Open Settings">${ic('settings')}</button>
      <button type="button" class="ad-avatar" data-action="open-customise" aria-label="Personalise preview and appearance">${esc(initial)}</button>
    </div>
  </div></header>`;
}
function renderIntro(model) {
  let dateHtml = '';
  let title = '';
  if (ui.screen === 'today') {
    dateHtml = `<div class="ad-tag">${esc(model.today.dateLabel)}</div>`;
    title = model.today.greeting;
  } else if (ui.screen === 'history') {
    const weekKindLabel = model.week.kind === 'current-calendar-week' ? 'Current week'
      : model.week.kind === 'previous-calendar-week' ? 'Previous week' : 'Selected week';
    dateHtml = `<div class="ad-date-nav">
      <button type="button" class="ad-iconbtn" data-action="week-prev" aria-label="Previous week">${ic('prev')}</button>
      <span class="ad-tag">${esc(model.week.label)}</span>
      <button type="button" class="ad-iconbtn" data-action="week-next" aria-label="Next week">${ic('next')}</button>
      ${!model.week.isCurrentWeek ? `<button type="button" class="ad-link" data-action="week-current">This week</button>` : ''}
      <span class="ad-chip">${esc(weekKindLabel)}</span>
    </div>`;
    title = model.week.title;
  } else {
    title = 'Analytics';
  }
  return `<div class="ad-intro">
    <div>${dateHtml}<h1 class="ad-title">${esc(title)}</h1></div>
  </div>`;
}

function renderReadinessPanel(model, { titleId = 'adReadinessTitle' } = {}) {
  const r = model.today.readiness;
  const fallbackRows = [
    { key: 'sleepHours', label: 'Sleep', todayText: r.signals?.sleep?.valueText || '—', baselineText: '—', stateText: r.signals?.sleep?.stateText || '' },
    { key: 'hrv', label: 'HRV', todayText: r.signals?.hrv?.valueText || '—', baselineText: '—', stateText: r.signals?.hrv?.stateText || '' },
    { key: 'restingHR', label: 'Resting heart rate', todayText: r.signals?.restingHR?.valueText || '—', baselineText: '—', stateText: r.signals?.restingHR?.stateText || '' },
  ];
  const rows = (Array.isArray(r.baselineRows) && r.baselineRows.length ? r.baselineRows : fallbackRows).map((row) => `<div class="ad-signal__row" data-signal="${esc(row.key || '')}"${row.stateText ? ` title="${esc(row.stateText)}"` : ''}>
      <span class="ad-signal__label">${esc(row.label)}</span>
      <strong class="ad-signal__today">${esc(row.todayText || '—')}</strong>
      <span class="ad-signal__baseline">${esc(row.baselineText || '—')}</span>
    </div>`).join('');
  const why = r.hasScore ? `Why ${r.score}?` : 'Why this read?';
  const freshness = r.freshnessShort || (r.hasScore ? `${r.updatedText || 'Updated today'} · ${r.primarySourceLabel || r.sourceSummary || 'Recovery readings'}` : (r.baselineBuilding ? 'Building baseline' : (r.status || 'No recent reading')));
  const missingNote = !r.hasScore && !r.baselineBuilding
    ? `<p class="ad-tiny ad-ready__provenance">No recent reading — missing stays missing, never scored as poor recovery.</p>`
    : '';
  return `<section class="ad-panel ad-panel--readiness" aria-labelledby="${titleId}" data-readiness-panel>
    <div class="ad-row ad-row--wrap"><div><h2 id="${titleId}">Readiness</h2><p class="ad-ready__fresh" data-readiness-freshness>${esc(freshness)}</p></div><button type="button" class="ad-link" data-action="open-readiness">${esc(why)} ↗</button></div>
    <div class="ad-ready">
      ${readinessRing(r)}
      <div class="ad-signal" role="table" aria-label="Recovery signals today compared with 28-day baseline">
        <div class="ad-signal__head" role="row"><span role="columnheader">Today</span><span role="columnheader">28-day baseline</span></div>
        ${rows}
      </div>
    </div>
    ${missingNote}
  </section>`;
}

function renderTrainingBrief(model) {
  const today = model.today;
  const brief = today.brief;
  const first = brief.state === 'ready' && today.decision?.preview?.[0];
  const heading = first?.name ? [first.name, first.sets && first.reps ? `${first.sets} × ${first.reps}` : ''].filter(Boolean).join(' · ') : brief.title;
  const mode = today.trainingMode;
  const target = brief.programmeTarget || {};
  const next = target.nextSession;
  const nextLine = next ? `Next: ${next.title} · ${shortDate(next.dateISO)}` : 'No next session scheduled';
  const programme = [target.programName || 'No active plan', target.weekLabel, target.phaseLabel].filter(Boolean).join(' · ');
  const facts = (brief.reasons || []).slice(0, 3).map((reason) => `<span class="ad-brief__fact"><b>${esc(reason.label)}</b> ${esc(reason.value)}</span>`).join('');
  return `<section class="ad-panel ad-brief ad-brief--compact" data-brief-state="${esc(brief.state)}" aria-labelledby="adBriefTitle">
    <div class="ad-row ad-row--wrap"><div><div class="ad-eyebrow">Training Brief</div><h2 id="adBriefTitle">${esc(heading)}</h2></div><button type="button" class="ad-link" data-action="open-briefing">Why this brief ↗</button></div>
    ${mode.reduced ? `<div class="ad-banner ad-banner--reduced"><b>${esc(mode.label)}.</b> ${esc(mode.note)}</div>` : ''}
    <p class="ad-brief__summary">${esc(brief.summary)}</p>
    ${facts ? `<div class="ad-brief__facts">${facts}</div>` : ''}
    <p class="ad-brief__meta"><span>${esc(programme)}</span><span>${esc(nextLine)}</span></p>
    <div class="ad-brief__actions">
      <button type="button" class="ad-btn ad-btn--quiet" data-action="open-preserved" data-surface="plans">Programme</button>
      ${today.activeResume.active ? `<button type="button" class="ad-btn ad-btn--quiet" data-action="open-train">${esc(today.activeResume.cta)}</button>` : ''}
      <button type="button" class="ad-btn ad-btn--quiet" data-action="notification-entry" aria-label="Open reminder entry">Reminders</button>
    </div>
  </section>`;
}

function renderHero(model) {
  const today = model.today;
  const decision = today.decision;
  const state = decision.state;
  const style = ui.todayStyle;
  let pillIcon = 'train';
  let pillLabel = 'Today’s workout';
  let cta = 'View workout';
  let action = 'open-train';
  let dataset = '';
  let heroTitle = decision.title;
  let subtitle = decision.subtitle;
  if (today.activeResume?.active || state === 'in_progress' || state === 'unresolved') {
    pillIcon = 'clock';
    pillLabel = state === 'unresolved' ? 'Unfinished workout' : 'Workout in progress';
    cta = today.activeResume?.cta || decision.primary?.label || 'Resume workout';
  } else if (state === 'completed') {
    pillIcon = 'check'; pillLabel = 'Completed today'; cta = 'Review workout';
  } else if (state === 'rest') {
    pillIcon = 'rest'; pillLabel = 'Recovery day'; cta = 'Open recovery'; action = 'open-readiness';
  } else if (state === 'no_plan') {
    pillIcon = 'plans'; pillLabel = 'No plan yet'; cta = 'Choose a plan'; action = 'open-preserved'; dataset = ' data-surface="plans"';
  } else if (state === 'ready') {
    const isRun = /run/i.test(decision.title || '') || (decision.preview || []).length === 0;
    pillIcon = isRun ? 'run' : 'train'; pillLabel = 'Today’s workout';
  } else if (state === 'reduced' || today.trainingMode?.reduced) {
    pillIcon = 'rest'; pillLabel = 'Reduced training'; cta = 'View adapted session';
  } else {
    pillIcon = 'rest'; pillLabel = 'Today'; cta = 'View plan';
  }
  if (!heroTitle) heroTitle = 'Start training';
  if (!subtitle) subtitle = decision.guidance || 'Choose a plan or start an empty workout.';
  const showArt = ui.artwork === 'on' && style !== 'overview';
  const topic = today.artworkTopic || 'strength';
  const stats = style === 'athletic'
    ? `<div class="ad-hero__stats">
        <span><b>${today.readiness.hasScore ? `${today.readiness.score}` : '—'}</b> Readiness</span>
        <span><b>${esc(today.last7.totals ? formatDurationMinutes(today.last7.totals.totalMinutes) : '—')}</b> Last 7 days</span>
        <span><b>${esc(today.brief?.programmeTarget?.phaseLabel || today.athlete.phaseLabel || '—')}</b> Phase</span>
      </div>`
    : '';
  return `<section class="ad-hero ad-hero--contextual ad-hero--${esc(style)}${showArt ? ' has-art' : ' no-art'}" data-art-topic="${esc(topic)}" data-artwork="${esc(ui.artwork)}" aria-labelledby="adHeroTitle">
    ${showArt ? activityArt(topic) : ''}
    <div class="ad-hero__content">
      <div class="ad-pill ad-hero__eyebrow">${ic(pillIcon)}<span>${esc(pillLabel)}</span></div>
      <h2 id="adHeroTitle">${esc(heroTitle)}</h2>
      <p>${esc(subtitle)}</p>
      ${stats}
      <div class="ad-hero__actions">
        <button type="button" class="ad-cta" data-action="${action}"${dataset}>${esc(cta)} ${ic(action === 'open-preserved' ? 'next' : 'arrow')}</button>
        ${today.activeResume?.active ? `<button type="button" class="ad-btn ad-btn--quiet" data-action="notification-entry" aria-label="Open reminder entry">Reminder</button>` : ''}
      </div>
      ${state === 'no_plan' ? '<p class="ad-hero__empty-note">Everything stays local. Choose a plan, log a past session, or start an empty workout in Train.</p>' : ''}
    </div>
  </section>`;
}

function renderStrip(model) {
  const last7 = model.today.last7;
  const dayButtons = last7.days.map((day) => {
    const hasRecorded = day.sessions.length > 0;
    const pending = day.pendingItems || [];
    const meta = hasRecorded ? modalityFor(day.modality) : (pending.length ? MODALITY.planned : MODALITY.rest);
    const selected = day.dateISO === ui.day;
    const isRest = !hasRecorded && !pending.length;
    const plannedTitle = pending[0]?.title;
    const primaryTitle = hasRecorded
      ? (day.sessions.length > 1 ? `${day.sessions[0].title} +${day.sessions.length - 1}` : day.sessions[0].title)
      : (plannedTitle || 'Rest');
    const minutesText = day.minutes > 0 ? `${Math.round(day.minutes)}m` : (isRest ? 'Off' : (pending.length ? 'Plan' : ''));
    const outcome = day.outcomeLabel || (hasRecorded ? 'Recorded' : isRest ? 'Rest' : 'Planned');
    const tileOutcome = { Completed: 'Done', Recorded: 'Rec', 'In progress': 'Live', Unfinished: 'Open', Missed: 'Miss', Planned: 'Plan', Rest: 'Rest', Skipped: 'Skip', Moved: 'Move' }[outcome] || outcome;
    const aria = `${day.weekday} ${day.dayNumber} ${day.monthShort}: ${outcome}. ${hasRecorded ? day.sessions.map((session) => `${session.title}, ${Math.round(session.minutes)} minutes`).join('; ') : primaryTitle}${pending.length ? `. Planned: ${pending.map((item) => `${item.title} (${item.statusLabel || item.status})`).join(', ')}` : ''}`;
    return `<button type="button" class="ad-day${selected ? ' is-selected' : ''}${isRest ? ' is-rest' : ''}${day.isToday ? ' is-today' : ''}" data-action="open-day" data-date="${day.dateISO}" data-outcome="${esc(day.outcome || '')}" aria-pressed="${selected}" aria-label="${esc(aria)}" style="--ad-day-color:${meta.color}">
      <span class="ad-day__name">${esc(day.weekday)} <span class="ad-day__date">${day.dayNumber}</span></span>
      <span class="ad-day__icon">${ic(isRest ? 'rest' : meta.icon)}</span>
      <span class="ad-day__title">${esc(primaryTitle)}</span>
      <span class="ad-day__min">${esc(minutesText)}</span>
      <span class="ad-day__state" data-state="${esc(day.outcome || 'rest')}">${esc(tileOutcome)}</span>
    </button>`;
  }).join('');
  return `<section class="ad-panel ad-strip-panel" aria-labelledby="adLast7Title">
    <div class="ad-row"><h2 id="adLast7Title">Last 7 completed days</h2><button type="button" class="ad-link" data-action="open-week">View in History →</button></div>
    <div class="ad-week-strip" data-strip-days="${last7.days.length}">${dayButtons}</div>
    <p class="ad-tiny ad-strip-legend">Completed <b>${last7.days.filter((day) => day.sessions.length).length}</b> · Planned/missed days stay visible and are never presented as completed. Missing RPE stays effort-unknown.</p>
  </section>`;
}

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
    return `<button type="button" class="ad-panel ad-metric${metric.kind === 'load' && metric.loadSummary && !metric.loadSummary.hasKnownLoad ? ' ad-metric--unknown' : ''}" data-action="open-progress" data-metric="${esc(metric.chartId || '')}" data-kind="${esc(metric.kind || '')}" aria-label="${esc(aria)}">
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
      : '<div class="ad-empty"><strong>No comparable records yet</strong>First-ever lifts set a baseline instead of a PR; Estimated 1RM is calculated from valid working sets.</div>';
    return `<section class="ad-panel ad-module" data-module="recentPRs" aria-labelledby="adRecentPRsTitle">
      <div class="ad-module__head"><div><div class="ad-eyebrow">Recent personal records</div><h2 id="adRecentPRsTitle">Genuine progress</h2></div><button type="button" class="ad-link" data-action="open-more" data-kind="records">All records ↗</button></div>
      ${body}
      <p class="ad-note">Estimated 1RM is an estimate, not a tested max. First-ever lifts are baseline, not PRs.</p>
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
      ${hasAny ? rows : '<div class="ad-empty"><strong>No endurance or conditioning logged</strong>F45/HIIT duration and session RPE count once; motorised sport stays separate.</div>'}
      <p class="ad-note">F45/HIIT contributes duration and session RPE only; motorised distance never inflates human-powered distance or pace.</p>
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
        ? `${esc(formatNumber(today.hybridBalance.balance.strengthValue || 0))} RPE load pts`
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


function renderModuleGateNotices(model) {
  const m = model.today.modules || {};
  const notices = [];
  if (!m.running) notices.push(['Running', 'Running analytics and running cards are off. Existing running data is preserved, not deleted.', 'running']);
  if (!m.recovery) notices.push(['Recovery', 'Recovery analytics area is gated off. Recovery preferences and readings stay stored locally.', 'recovery']);
  if (!m.health) notices.push(['Health & body', 'Health/body module is off; body measurements and body-fat analytics are unavailable until enabled.', 'body']);
  if (!m.hybridTraining) notices.push(['Hybrid balance', 'Hybrid training balance context is off; modality totals remain separate in History.', 'overview']);
  if (!m.fasting) notices.push(['Fasting', 'Fasting module is off; no fasting cards or targets are shown.', null]);
  if (!notices.length) return '';
  return `<section class="ad-panel ad-gate-notices" aria-labelledby="adGateTitle">
    <div class="ad-row"><div><div class="ad-eyebrow">Disabled modules</div><h2 id="adGateTitle">Feature modules off</h2></div><button type="button" class="ad-link" data-action="open-preserved" data-surface="settings">Settings →</button></div>
    ${notices.map(([label, note]) => `<div class="ad-banner ad-banner--warn"><b>${esc(label)} off.</b> ${esc(note)}</div>`).join('')}
    <p class="ad-tiny">Turning a module off hides its surfaces and gates its analytics; it never deletes data. Re-enable in Settings.</p>
  </section>`;
}

function renderToday(model) {
  const today = model.today;
  const style = ui.todayStyle;
  const hidden = new Set(previewState.settings?.ui?.home?.hidden || []);
  const modules = today.modules || {};
  const metricsVisible = orderedCards('home', previewState).some((card) => card.id === 'strengthWeek') && !hidden.has('strengthWeek');
  const weekStripVisible = !hidden.has('weekStrip');
  const orderedIds = orderedCards('home', previewState).map((card) => card.id)
    .filter((id) => id !== 'weekStrip' && id !== 'strengthWeek')
    .filter((id) => !hidden.has(id))
    .filter((id) => {
      if (id === 'enduranceWeek' && !modules.running && !modules.hybridTraining) return false;
      if (id === 'hybridBalance' && !modules.hybridTraining) return false;
      if (id === 'bodyweight' && !modules.health) return false;
      if (id === 'recovery' && !modules.recovery) return false;
      return true;
    });
  const moduleHtml = orderedIds.map((id) => renderHomeModule(id, model)).filter(Boolean).join('');
  return `<div class="ad-today" data-today-style="${esc(style)}" data-artwork="${esc(ui.artwork)}">
    <div class="ad-today-top">
      ${renderHero(model)}
      ${renderTrainingBrief(model)}
    </div>
    <div class="ad-today-mid">
      ${renderReadinessPanel(model)}
      ${weekStripVisible ? renderStrip(model) : ''}
    </div>
    ${metricsVisible ? renderMetrics(model) : ''}
    ${renderModuleGateNotices(model)}
    ${moduleHtml ? `<div class="ad-modules" aria-label="More from your training">${moduleHtml}</div>` : ''}
    <div style="text-align:center;margin-top:1.25rem"><button type="button" class="ad-link" data-action="open-progress" data-area="overview">Explore all analytics →</button></div>
  </div>`;
}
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
    const selected = day.dateISO === ui.date;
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
  const filterChips = filterCategories.map((category) => `<button type="button" class="ad-filter" data-action="set-week-filter" data-filter="${category}" aria-pressed="${ui.weekFilter === category}">${category === 'all' ? 'All modalities' : esc(CATEGORY_LABELS[category])}</button>`).join('');
  const query = ui.weekSearch.trim().toLowerCase();
  const historyRows = week.sessions
    .filter((session) => ui.weekFilter === 'all' || session.category === ui.weekFilter)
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
        <input class="ad-search" id="adWeekSearch" type="search" placeholder="Search this week" value="${esc(ui.weekSearch)}" autocomplete="off">
      </div>
      <p class="ad-tiny" style="margin-top:.55rem">Showing ${historyRows.length} of ${week.sessions.length} recorded ${week.sessions.length === 1 ? 'session' : 'sessions'}${ui.weekFilter !== 'all' ? ` · ${esc(CATEGORY_LABELS[ui.weekFilter])}` : ''}${query ? ` · matching “${esc(ui.weekSearch.trim())}”` : ''}.</p>
      ${historyHtml}
      ${duplicateNote}
    </section>
    <div style="text-align:center;margin-top:1rem">${change}</div>
  `;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Analytics — nine areas, interactive accessible charts, drilldowns
   ───────────────────────────────────────────────────────────────────────────── */
const SERIES_COLORS = ['var(--ad-accent)', 'var(--ad-running)', 'var(--ad-conditioning)'];
function chartColorFor(chart) {
  if (/strength|e1rm|volume/.test(chart.id)) return 'var(--ad-running)';
  if (/running/.test(chart.id)) return 'var(--ad-conditioning)';
  if (/body/.test(chart.id)) return 'var(--ad-recovery)';
  if (/motorsport/.test(chart.id)) return 'var(--ad-motorised)';
  if (/conditioning/.test(chart.id)) return 'var(--ad-conditioning)';
  if (/consistency/.test(chart.id)) return 'var(--ad-record)';
  return 'var(--ad-accent)';
}
function selectedChartIndex(chart) {
  const count = chart.points?.length || 0;
  if (!count) return -1;
  const stored = chartSelections.get(chart.id);
  if (Number.isInteger(stored) && stored >= 0 && stored < count) return stored;
  for (let i = count - 1; i >= 0; i -= 1) if (chart.points[i].value != null) return i;
  return count - 1;
}
function findCurrentChart(chartId) {
  const area = getModel().analytics.selectedArea;
  return (area.charts || []).find((chart) => chart.id === chartId) || null;
}
function chartSeriesField(series, index) {
  return series?.field || (index === 0 ? 'value' : index === 1 ? 'value2' : 'value3');
}
function chartActiveIndex(chart) {
  const count = (chart.series || []).length || 1;
  const stored = chartMetricSelections.get(chart.id);
  return Number.isInteger(stored) && stored >= 0 && stored < count ? stored : 0;
}
function chartFieldValue(point, field) {
  if (!point) return null;
  const raw = point[field];
  return raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw);
}
function chartFieldDisplay(point, field) {
  if (!point) return '—';
  if (field === 'value') return point.display != null ? String(point.display) : '—';
  if (field === 'value2') return point.display2 != null ? String(point.display2) : '—';
  if (field === 'value3') return point.display3 != null ? String(point.display3) : '—';
  return '—';
}
function chartOverlaySelection(chart, activeIndex = chartActiveIndex(chart)) {
  if (activeIndex !== 0) return null;
  const series = chart.series || [];
  const index = series.findIndex((entry, idx) => idx > 0 && entry.axis === 'primary');
  return index > 0 ? { index, series: series[index], field: chartSeriesField(series[index], index) } : null;
}
function isoDateLong(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
  return longDate(iso);
}
function chartPointDatesText(point) {
  if (!point) return '—';
  if (point.startISO && point.endISO) {
    return point.startISO === point.endISO ? isoDateLong(point.startISO) : `${isoDateLong(point.startISO)} – ${isoDateLong(point.endISO)}`;
  }
  return point.fullLabel || point.label || '—';
}
function chartPointParts(chart, point, { previous = false } = {}) {
  const series = chart.series || [];
  const activeIndex = chartActiveIndex(chart);
  const ordered = series.map((entry, index) => ({ entry, index })).sort((a, b) => (a.index === activeIndex ? -1 : b.index === activeIndex ? 1 : a.index - b.index));
  return ordered.map(({ entry, index }) => {
    const field = chartSeriesField(entry, index);
    const rawValue = chartFieldValue(point, field);
    const display = rawValue == null ? '— (gap, not zero)' : chartFieldDisplay(point, field);
    return { label: entry.label || chart.title, value: display, rawValue, unit: entry.unit || '', gap: rawValue == null, field, active: index === activeIndex };
  });
}
function chartDeltaText(series, delta) {
  if (!Number.isFinite(delta)) return '—';
  if (delta === 0) return 'No change';
  const sign = delta > 0 ? '+' : '−';
  const abs = Math.abs(delta);
  const unit = series?.unit || '';
  switch (series?.format) {
    case 'minutes': return `${sign}${formatDurationMinutes(abs)}`;
    case 'distance': return `${sign}${formatDistanceKm(abs, unit === 'mi' ? 'mi' : 'km')}`;
    case 'weight': return `${sign}${decimal(abs, 2)}${unit ? ` ${unit}` : ''}`;
    case 'percent': return `${sign}${decimal(abs, 1)} pp`;
    case 'pace': return `${sign}${clockFromSeconds(abs)}${unit ? ` ${unit}` : ''}`;
    case 'sleep': return `${sign}${formatSleepClock(abs)}`;
    case 'metres': return `${sign}${decimal(abs, 1)} m`;
    case 'duration': return `${sign}${decimal(abs, 1)} s`;
    default: return `${sign}${decimal(abs, 2)}${unit ? ` ${unit}` : ''}`;
  }
}
function chartComparisonSummary(chart, series, current, previous) {
  if (current == null && previous == null) return { text: 'No value in either period', delta: null, percentText: '' };
  if (current == null) return { text: 'No current value in this period', delta: null, percentText: '' };
  if (previous == null) return { text: 'No previous value for this period', delta: null, percentText: '' };
  const delta = Number(current) - Number(previous);
  const deltaText = chartDeltaText(series, delta);
  const allowPercent = series?.format !== 'percent' && series?.format !== 'signed' && chart.id !== 'load-form' && Math.abs(Number(previous)) > 0;
  const percentText = allowPercent && delta !== 0 ? `${delta > 0 ? '+' : '−'}${decimal(Math.abs((delta / Math.abs(Number(previous))) * 100), 1)}%` : '';
  return {
    delta,
    deltaText,
    percentText,
    text: `${deltaText}${percentText ? ` (${percentText})` : ''}`,
  };
}
function chartReadoutHTML(chart, index, compareEnabled = chartCompare.get(chart.id) !== false) {
  const point = chart.points?.[index];
  if (!point) return '<p class="ad-tiny">No datapoint selected.</p>';
  const series = chart.series || [];
  const activeIndex = chartActiveIndex(chart);
  const primarySeries = series[activeIndex] || series[0] || { label: chart.title, unit: '', format: 'number' };
  const activeField = chartSeriesField(primarySeries, activeIndex);
  const currentValue = chartFieldValue(point, activeField);
  const currentDisplay = currentValue == null ? '— (gap, not zero)' : chartFieldDisplay(point, activeField);
  const rest = chartPointParts(chart, point).filter((part) => !part.active).map((part) => `<span><small>${esc(part.label)}</small> <b>${esc(part.value)}</b></span>`).join('');
  const note = (point.detail?.lines || []).filter(Boolean).slice(0, 2).map((line) => `<span>${esc(line)}</span>`).join('');
  const previousPoint = chart.previous?.points?.[index] || null;
  const previousValue = chartFieldValue(previousPoint, activeField);
  const previousDisplay = previousValue == null ? '—' : chartFieldDisplay(previousPoint, activeField);
  const comparison = chartComparisonSummary(chart, primarySeries, currentValue, previousValue);
  const previousDates = previousPoint
    ? chartPointDatesText(previousPoint)
    : (chart.previous?.startISO && chart.previous?.endISO ? `${isoDateLong(chart.previous.startISO)} – ${isoDateLong(chart.previous.endISO)}` : (chart.previous?.label || 'Previous period'));
  const comparisonHtml = chart.previous
    ? (compareEnabled
      ? `<div class="ad-chart-readout__compare" data-chart-readout-compare>
          <div class="ad-chart-readout__compare-dates"><small>Previous period</small><b data-chart-previous-dates>${esc(previousDates)}</b></div>
          <div class="ad-chart-readout__compare-grid">
            <div><small>Current</small><b data-chart-current-readout>${esc(currentDisplay)}</b></div>
            <div><small>Previous</small><b data-chart-previous-value data-chart-previous-readout>${esc(previousDisplay)}</b></div>
            <div><small>Change</small><b data-chart-change data-chart-change-readout>${esc(comparison.text)}</b></div>
          </div>
        </div>`
      : `<p class="ad-chart-readout__off" data-chart-readout-off>Previous-period series hidden — turn on “Compare previous” to compare.</p>`)
    : '';
  return `<div class="ad-chart-readout__head"><small>Selected period</small><b data-chart-current-dates>${esc(chartPointDatesText(point))}</b></div>
    <div class="ad-chart-readout__value${currentValue == null ? ' is-gap' : ''}"><strong data-chart-current-value>${esc(currentDisplay)}</strong><span>${esc(primarySeries.label || chart.title)}${primarySeries.unit ? ` · ${esc(primarySeries.unit)}` : ''}</span></div>
    ${rest ? `<div class="ad-chart-readout__extra">${rest}</div>` : ''}
    ${comparisonHtml}
    ${note ? `<div class="ad-chart-readout__note">${note}</div>` : ''}`;
}
function chartTableRowsHTML(chart) {
  const points = chart.points || [];
  const previousPoints = chart.previous?.points || [];
  const series = chart.series || [];
  const activeIndex = chartActiveIndex(chart);
  const activeSeries = series[activeIndex] || series[0] || { label: chart.title, format: 'number' };
  const activeField = chartSeriesField(activeSeries, activeIndex);
  return points.map((point, index) => {
    const previousPoint = previousPoints[index] || null;
    const currentValue = chartFieldValue(point, activeField);
    const previousValue = chartFieldValue(previousPoint, activeField);
    const comparison = chartComparisonSummary(chart, activeSeries, currentValue, previousValue);
    const currentCells = series.map((entry, seriesIndex) => {
      const field = chartSeriesField(entry, seriesIndex);
      const value = chartFieldValue(point, field);
      return `<td>${esc(value == null ? '—' : chartFieldDisplay(point, field))}</td>`;
    }).join('');
    const previousText = previousPoint ? (previousValue == null ? '—' : chartFieldDisplay(previousPoint, activeField)) : '—';
    return `<tr data-chart-row-index="${index}"${index === selectedChartIndex(chart) ? ' class="is-selected"' : ''}>
      <td>${esc(chartPointDatesText(point))}${previousPoint ? `<br><small class="ad-muted">vs ${esc(chartPointDatesText(previousPoint))}</small>` : ''}</td>
      ${currentCells}
      <td data-chart-table-previous>${esc(previousText)}</td>
      <td data-chart-table-change>${esc(previousPoint ? comparison.text : '—')}</td>
    </tr>`;
  }).join('');
}
function chartTableHeadHTML(chart) {
  const series = chart.series || [];
  const activeIndex = chartActiveIndex(chart);
  const activeSeries = series[activeIndex] || series[0] || { label: chart.title };
  return `<tr><th>Period</th>${series.map((entry) => `<th>${esc(entry.label)}</th>`).join('')}<th>Previous ${esc(activeSeries.label)}</th><th>Change</th></tr>`;
}
function niceTicks(min, max, count = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1;
    min -= pad; max += pad;
  }
  const raw = (max - min) / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(Math.abs(raw) || 1));
  const norm = raw / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const start = Math.floor(min / step) * step;
  // Both series must fit, even when the closest tick lies inside the data.
  const intervals = Math.max(1, Math.ceil(max / step) - Math.floor(min / step));
  const ticks = Array.from({ length: intervals + 1 }, (_, i) =>
    Number((start + i * step).toPrecision(12)));
  ticks[0] = Math.min(min, ticks[0]);
  ticks[intervals] = Math.max(max, ticks[intervals]);
  return ticks;
}
function renderInteractiveChart(chart) {
  if (!chart) return '';
  const points = chart.points || [];
  const series = chart.series || [];
  const selectedIndex = selectedChartIndex(chart);
  const activeIndex = chartActiveIndex(chart);
  const primarySeries = series[activeIndex] || series[0] || { label: chart.title, unit: chart.unitLabel || '', format: 'number' };
  const primaryField = chartSeriesField(primarySeries, activeIndex);
  const overlay = chartOverlaySelection(chart, activeIndex);
  const color = chartColorFor(chart);
  const overlayColor = /running/i.test(color) ? 'var(--ad-accent)' : 'var(--ad-running)';
  const previousColor = 'var(--ad-chart-previous, var(--text-2))';
  const compareEnabled = chartCompare.get(chart.id) !== false;
  const previousPoints = chart.previous?.points || [];
  const primary = points.map((point) => chartFieldValue(point, primaryField));
  const secondary = overlay ? points.map((point) => chartFieldValue(point, overlay.field)) : points.map(() => null);
  const previousValues = compareEnabled && chart.previous ? points.map((_, index) => chartFieldValue(previousPoints[index], primaryField)) : points.map(() => null);
  const allValues = [...primary, ...secondary, ...previousValues].filter((value) => value != null);
  if (!points.length || !allValues.length) {
    return `<article class="ad-chart" data-chart-wrap data-chart-id="${esc(chart.id)}">
      <div class="ad-chart__head"><div><h3>${esc(chart.title)}</h3></div><span class="ad-chip">No values</span></div>
      <div class="ad-empty"><strong>${esc(chart.emptyHeadline || 'No data in this range')}</strong>${esc(chart.description || '')}</div>
    </article>`;
  }
  const W = 620; const H = 230; const left = 88; const right = 14; const top = 30; const bottom = 34;
  const plotW = W - left - right; const plotH = H - top - bottom;
  const n = points.length;
  const xAt = (index) => n === 1 ? left + plotW / 2 : left + (index * plotW) / (n - 1);
  const rawMin = Math.min(...allValues); const rawMax = Math.max(...allValues);
  const ticks = niceTicks(rawMin, rawMax, 4);
  const yMin = ticks[0]; const yMax = ticks[ticks.length - 1];
  const yAt = (value) => top + plotH - ((Number(value) - yMin) / (yMax - yMin || 1)) * plotH;
  const grid = ticks.map((tick) => `<g><line x1="${left}" y1="${yAt(tick).toFixed(1)}" x2="${W - right}" y2="${yAt(tick).toFixed(1)}" class="ad-chart__grid"/><text x="${left - 8}" y="${(yAt(tick) + 4).toFixed(1)}" text-anchor="end" class="ad-chart__tick">${esc(formatNumber(tick, 1))}</text></g>`).join('');
  const pathFor = (values, colorCss, cls, attrs = '') => {
    const segments = [];
    let current = [];
    values.forEach((value, index) => {
      if (value == null) { if (current.length) segments.push(current); current = []; }
      else current.push([Number(xAt(index).toFixed(1)), Number(yAt(value).toFixed(1))]);
    });
    if (current.length) segments.push(current);
    let markup = '';
    segments.forEach((segment) => {
      if (segment.length === 1) {
        markup += `<circle cx="${segment[0][0]}" cy="${segment[0][1]}" r="4" style="fill:${colorCss}" class="${cls}" ${attrs}/>`;
      } else {
        const d = `M${segment.map(([x, y]) => `${x} ${y}`).join(' L')}`;
        markup += `<path d="${d}" fill="none" stroke="${colorCss}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" class="${cls}" ${attrs}/>`;
      }
    });
    return markup;
  };
  const dots = (values, colorCss, cls, attrs = '') => values.map((value, index) => value == null ? '' : `<circle cx="${xAt(index).toFixed(1)}" cy="${yAt(value).toFixed(1)}" r="2.9" style="fill:${colorCss}" class="${cls}" ${attrs}/>`).join('');
  const gapMarks = primary.map((value, index) => value == null ? `<g class="ad-chart__gap"><line x1="${xAt(index).toFixed(1)}" y1="${top}" x2="${xAt(index).toFixed(1)}" y2="${top + plotH}" class="ad-chart__gap-line"/><circle cx="${xAt(index).toFixed(1)}" cy="${top + plotH - 5}" r="3" class="ad-chart__gap-dot"/></g>` : '').join('');
  const labelIndexes = [...new Set([0, Math.floor((n - 1) / 2), n - 1].filter((index) => index >= 0 && index < n))];
  const xLabels = labelIndexes.map((index) => `<text x="${xAt(index).toFixed(1)}" y="${H - 8}" text-anchor="${index === 0 ? 'start' : index === n - 1 ? 'end' : 'middle'}" class="ad-chart__tick">${esc(points[index].label || '')}</text>`).join('');
  const selectedPoint = selectedIndex >= 0 ? points[selectedIndex] : null;
  const selectedPreviousPoint = selectedIndex >= 0 ? previousPoints[selectedIndex] : null;
  const selectedX = selectedIndex >= 0 ? xAt(selectedIndex) : left;
  const selectedY = selectedIndex >= 0 && primary[selectedIndex] != null ? yAt(primary[selectedIndex]) : null;
  const selectedY2 = selectedIndex >= 0 && secondary[selectedIndex] != null ? yAt(secondary[selectedIndex]) : null;
  const selectedPrevY = selectedIndex >= 0 && previousValues[selectedIndex] != null ? yAt(previousValues[selectedIndex]) : null;
  const previousHasData = previousValues.some((value) => value != null);
  const metricButtons = series.map((entry, index) => `<button type="button" class="ad-filter ad-chart__metric-btn${index === activeIndex ? ' is-active' : ''}" data-action="chart-metric" data-chart="${esc(chart.id)}" data-index="${index}" aria-pressed="${index === activeIndex}">${esc(entry.label)}</button>`).join('');
  const legendItems = [
    `<span class="ad-chart__legend-item"><i style="background:${color}"></i>${esc(primarySeries.label)}${primarySeries.unit ? ` <small>(${esc(primarySeries.unit)})</small>` : ''}</span>`,
    overlay ? `<span class="ad-chart__legend-item"><i style="background:${overlayColor}"></i>${esc(overlay.series.label)}${overlay.series.unit ? ` <small>(${esc(overlay.series.unit)})</small>` : ''}</span>` : '',
    chart.previous ? `<span class="ad-chart__legend-item ad-chart__legend-item--previous${previousHasData && compareEnabled ? '' : ' is-muted'}"><i class="ad-chart__legend-dash"></i>Previous period${chart.previous.label ? ` · ${esc(chart.previous.label)}` : ''}${previousHasData ? '' : ' · no data'} · dashed</span>` : '',
    chart.gaps ? `<span class="ad-chart__legend-gap"><i></i>${plural(chart.gaps, 'gap')} — missing is not zero</span>` : '',
  ].filter(Boolean).join('');
  const pointButtons = points.map((point, index) => `<button type="button" class="ad-chart__xbtn${index === selectedIndex ? ' is-selected' : ''}" data-action="chart-pick" data-chart-pick data-chart="${esc(chart.id)}" data-index="${index}" aria-pressed="${index === selectedIndex}" aria-label="Inspect ${esc(chartPointDatesText(point))}: ${esc(chartFieldValue(point, primaryField) == null ? 'no value' : chartFieldDisplay(point, primaryField))}">${esc(point.label || String(index + 1))}</button>`).join('');
  const readout = chartReadoutHTML(chart, selectedIndex, compareEnabled);
  const rows = chartTableRowsHTML(chart);
  const head = chartTableHeadHTML(chart);
  const previousLegend = `${esc(primarySeries.label)} (previous)`;
  const summaryLabel = `Unit: ${chart.unitLabel || '—'} · ${n} point${n === 1 ? '' : 's'}${chart.gaps ? ` · ${chart.gaps} gap${chart.gaps === 1 ? '' : 's'}` : ''}${chart.previous ? ` · previous ${chart.previous.startISO || ''} to ${chart.previous.endISO || ''}` : ''}`;
  return `<article class="ad-chart" data-chart-wrap data-chart-id="${esc(chart.id)}" data-chart-title="${esc(chart.title)}" data-chart-active-series="${activeIndex}">
    <div class="ad-chart__head"><h3>${esc(chart.title)}</h3>

    </div>
    <div class="ad-chart__metrics" role="group" aria-label="Select supporting metric for ${esc(chart.title)}">${metricButtons}</div>
    <div class="ad-chart__legend" aria-label="Legend">${legendItems}</div>
    <div class="ad-chart__stage">
      <svg class="ad-chart__plot" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${chart.title}. ${primarySeries.label}. ${chart.previous ? `Solid current period and dashed previous period (${chart.previous.startISO || ''} to ${chart.previous.endISO || ''}).` : ''} Use the point buttons or slider below for exact values.`)}" data-chart-plot data-chart-id="${esc(chart.id)}" tabindex="-1">
        <title>${esc(chart.title)}</title>
        ${grid}
        <line x1="${left}" y1="${top}" x2="${left}" y2="${top + plotH}" class="ad-chart__axis"/><line x1="${left}" y1="${top + plotH}" x2="${W - right}" y2="${top + plotH}" class="ad-chart__axis"/>
        <text x="${left + 6}" y="${top - 7}" class="ad-chart__axis-label">${esc(chart.yLabel || chart.unitLabel || '')}</text>
        <g data-chart-series="primary">${pathFor(primary, color, 'ad-chart__line', 'data-chart-primary-line')}${dots(primary, color, 'ad-chart__dot', 'data-chart-dot')}</g>
        ${overlay ? `<g data-chart-series="overlay">${pathFor(secondary, overlayColor, 'ad-chart__line', 'data-chart-overlay-line')}${dots(secondary, overlayColor, 'ad-chart__dot', 'data-chart-overlay-dot')}</g>` : ''}
        ${chart.previous && compareEnabled && previousHasData ? `<g data-chart-series="previous">${pathFor(previousValues, previousColor, 'ad-chart__line ad-chart__line--previous', 'data-chart-previous-line')}${dots(previousValues, previousColor, 'ad-chart__dot ad-chart__dot--previous', 'data-chart-prev-dot')}</g>` : ''}
        ${gapMarks}
        <g data-chart-selected${selectedIndex < 0 ? ' visibility="hidden"' : ''}>
          <line data-chart-selected-line x1="${selectedX.toFixed(1)}" y1="${top}" x2="${selectedX.toFixed(1)}" y2="${top + plotH}" class="ad-chart__crosshair"/>
          ${selectedY != null ? `<circle data-chart-selected-dot cx="${selectedX.toFixed(1)}" cy="${selectedY.toFixed(1)}" r="6" class="ad-chart__selected-dot" style="stroke:${color}"/>` : ''}
          ${selectedY2 != null ? `<circle data-chart-selected-dot2 cx="${selectedX.toFixed(1)}" cy="${selectedY2.toFixed(1)}" r="5" class="ad-chart__selected-dot" style="stroke:${overlayColor}"/>` : ''}
          ${selectedPrevY != null && compareEnabled ? `<circle data-chart-selected-prev-dot cx="${selectedX.toFixed(1)}" cy="${selectedPrevY.toFixed(1)}" r="5" class="ad-chart__selected-dot ad-chart__selected-dot--previous" style="stroke:${previousColor}"/>` : ''}
        </g>
        ${xLabels}
      </svg>
    </div>
      <div class="ad-chart__controls">
        ${chart.previous ? `<button type="button" class="ad-filter ad-chart__compare-btn" data-action="chart-compare" data-chart="${esc(chart.id)}" aria-pressed="${compareEnabled}">${compareEnabled ? 'Compare previous ✓' : 'Compare previous'}</button>` : ''}
        <button type="button" class="ad-filter" data-action="chart-drilldown" data-chart="${esc(chart.id)}">${esc(chart.drilldownLabel || 'Open period detail')}</button>
      </div>
    <div class="ad-chart__slider-row"><label for="adChartSlider-${esc(chart.id)}">Inspect point</label><input id="adChartSlider-${esc(chart.id)}" class="ad-chart__slider" type="range" min="0" max="${Math.max(0, n - 1)}" step="1" value="${Math.max(0, selectedIndex)}" data-chart-slider data-chart="${esc(chart.id)}" aria-label="Inspect ${esc(chart.title)} data point (use arrow keys)" aria-valuetext="${esc(selectedPoint ? `${chartPointDatesText(selectedPoint)}: ${chartFieldValue(selectedPoint, primaryField) == null ? 'no value' : chartFieldDisplay(selectedPoint, primaryField)}` : 'No point')}"></div>
    <div class="ad-chart__xstrip" role="group" aria-label="Data points for ${esc(chart.title)}">${pointButtons}</div>
    <div class="ad-chart-readout" data-chart-readout aria-live="polite">${readout}</div>
    <details class="ad-details" data-chart-table><summary>All values, previous-period table &amp; method</summary><div class="ad-details__body">
      <p class="ad-tiny">${esc(chart.description || '')} A gap means no value existed for that period; gaps are never zero-filled.</p>
      <p class="ad-tiny">${esc(summaryLabel)}</p>
      <div class="ad-scroll-x"><table class="ad-table"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
      <p class="ad-tiny">Click/tap a point, drag horizontally across the chart, or use the slider / point buttons with keyboard. Switch supporting metrics above the chart; previous-period values align by relative period position and the dashed series can be toggled.</p>
    </div></details>
  </article>`;
}

function updateChartSelectionDom(wrapper, chart, index) {
  const points = chart.points || [];
  const point = points[index];
  if (!point) return;
  const series = chart.series || [];
  const activeIndex = chartActiveIndex(chart);
  const primarySeries = series[activeIndex] || series[0] || {};
  const primaryField = chartSeriesField(primarySeries, activeIndex);
  const overlay = chartOverlaySelection(chart, activeIndex);
  const compareEnabled = chartCompare.get(chart.id) !== false;
  const previousPoints = chart.previous?.points || [];
  const primary = points.map((entry) => chartFieldValue(entry, primaryField));
  const secondary = overlay ? points.map((entry) => chartFieldValue(entry, overlay.field)) : points.map(() => null);
  const previousValues = compareEnabled && chart.previous ? points.map((_, idx) => chartFieldValue(previousPoints[idx], primaryField)) : points.map(() => null);
  const readout = wrapper.querySelector('[data-chart-readout]');
  if (readout) readout.innerHTML = chartReadoutHTML(chart, index, compareEnabled);
  wrapper.querySelectorAll('[data-chart-pick]').forEach((button) => {
    const on = Number(button.dataset.index) === index;
    button.classList.toggle('is-selected', on);
    button.setAttribute('aria-pressed', String(on));
  });
  const slider = wrapper.querySelector('[data-chart-slider]');
  if (slider) {
    slider.value = String(index);
    slider.setAttribute('aria-valuetext', `${chartPointDatesText(point)}: ${chartFieldValue(point, primaryField) == null ? 'no value' : chartFieldDisplay(point, primaryField)}`);
  }
  const svg = wrapper.querySelector('[data-chart-plot]');
  const selectedG = svg?.querySelector('[data-chart-selected]');
  if (!svg || !selectedG) return;
  selectedG.removeAttribute('visibility');
  const W = 620; const H = 230; const left = 88; const right = 14; const top = 30; const bottom = 34;
  const plotW = W - left - right; const plotH = H - top - bottom; const n = points.length;
  const x = n === 1 ? left + plotW / 2 : left + (index * plotW) / (n - 1);
  const line = selectedG.querySelector('[data-chart-selected-line]');
  line?.setAttribute('x1', x.toFixed(1)); line?.setAttribute('x2', x.toFixed(1));
  const allValues = [...primary, ...secondary, ...previousValues].filter((value) => value != null);
  if (!allValues.length) return;
  const ticks = niceTicks(Math.min(...allValues), Math.max(...allValues), 4);
  const yMin = ticks[0]; const yMax = ticks[ticks.length - 1];
  const yAt = (value) => top + plotH - ((Number(value) - yMin) / (yMax - yMin || 1)) * plotH;
  const setDot = (selector, value, primaryColor = '') => {
    const dot = selectedG.querySelector(selector);
    if (!dot) return;
    if (value != null) { dot.removeAttribute('visibility'); dot.setAttribute('cx', x.toFixed(1)); dot.setAttribute('cy', yAt(value).toFixed(1)); if (primaryColor) dot.setAttribute('style', `stroke:${primaryColor}`); }
    else dot.setAttribute('visibility', 'hidden');
  };
  setDot('[data-chart-selected-dot]', primary[index] != null ? primary[index] : null);
  setDot('[data-chart-selected-dot2]', secondary[index] != null ? secondary[index] : null);
  setDot('[data-chart-selected-prev-dot]', compareEnabled && previousValues[index] != null ? previousValues[index] : null);
}
function setChartPoint(chartId, index) {
  const chart = findCurrentChart(chartId);
  if (!chart) return;
  const count = chart.points?.length || 0;
  if (!count) return;
  const clamped = Math.max(0, Math.min(count - 1, Math.round(Number(index) || 0)));
  chartSelections.set(chartId, clamped);
  const wrapper = document.querySelector(`[data-chart-wrap][data-chart-id="${String(chartId).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`);
  if (wrapper) updateChartSelectionDom(wrapper, chart, clamped);
}

function openChartPointSheet(chartId, index, trigger = null) {
  const model = getModel();
  const area = model.analytics.selectedArea;
  const chart = (area.charts || []).find((entry) => entry.id === chartId) || null;
  const chartIndex = index >= 0 ? index : chart ? selectedChartIndex(chart) : -1;
  const point = chart?.points?.[chartIndex];
  if (!chart || !point) return;
  const parts = chartPointParts(chart, point);
  const detail = point.detail || {};
  const sessionIds = detail.sessionIds || point.sessionIds || [];
  const rows = (detail.rows || []).map((row, rowIndex) => {
    if (!row || typeof row !== 'object') return { label: String(row || ''), value: '', id: null };
    const id = row.id || row.sessionId || row.activityId || (rowsSessionIds(detail)?.length === (detail.rows || []).length ? rowsSessionIds(detail)[rowIndex] : null);
    return { label: row.label || row.title || 'Row', value: row.value || '', note: row.note || [row.minutes != null ? `${row.minutes} min` : '', row.rpe != null ? `RPE ${row.rpe}` : '', row.date || ''].filter(Boolean).join(' · '), id: id || null };
  });
  const rowsHtml = rows.length
    ? `<div class="ad-list">${rows.map((row) => row.id
      ? `<button type="button" class="ad-list__row" data-action="open-activity" data-id="${esc(row.id)}"><span class="ad-list__icon">${ic('log')}</span><span class="ad-list__copy"><b>${esc(row.label)}</b><small>${esc(row.note || '')}</small></span><span class="ad-list__meta">${esc(row.value)}</span><span class="ad-list__chevron">${ic('next')}</span></button>`
      : `<div class="ad-kv ad-kv--wrap"><span>${esc(row.label)}</span><strong>${esc(row.value)}${row.note ? ` <small>· ${esc(row.note)}</small>` : ''}</strong></div>`).join('')}</div>`
    : '<p>No underlying rows are attached to this point.</p>';
  const linkedIds = new Set(rows.map((row) => row.id).filter(Boolean));
  const extraLinks = sessionIds.filter((id) => !linkedIds.has(id)).map((id) => `<button type="button" class="ad-filter" data-action="open-activity" data-id="${esc(id)}">Open session ${esc(id)}</button>`).join('');
  showSheet(sheetBody(`${chart.title} · ${point.fullLabel || point.label || 'Selected period'}`, `
    <p class="ad-tiny">${esc(chart.description || '')}</p>
    <div class="ad-chart-readout" data-chart-readout>${chartReadoutHTML(chart, chartIndex)}</div>
    ${(detail.lines || []).length ? `<div class="ad-dialog__section"><h3>What this point means</h3><ul class="ad-ul">${detail.lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul></div>` : ''}
    <div class="ad-dialog__section"><h3>Contributing records</h3>${rowsHtml}${extraLinks ? `<div class="ad-inline-controls" style="margin-top:.6rem">${extraLinks}</div>` : ''}</div>
    ${chart.comparison ? `<p class="ad-tiny"><b>Comparison:</b> ${esc(chart.comparison.text || '')}${chart.comparison.isComparable === false ? ' (not comparable)' : ''}</p>` : ''}
    <p class="ad-tiny">Drilldown is read-only. Missing or unrated values stay unknown; the same figures are used across the chart, totals and tables.</p>
  `, { eyebrow: area.label, actions: '<button type="button" class="ad-btn ad-btn--quiet" data-action="chart-all-values" data-chart="' + esc(chartId) + '">All values</button><button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'chart', chart: chartId, point: chartIndex } });
}
function rowsSessionIds(detail) { return detail?.sessionIds || []; }

function openChartAllValuesSheet(chartId, trigger = null) {
  const chart = findCurrentChart(chartId) || (getModel().analytics.selectedArea.charts || []).find((entry) => entry.id === chartId);
  if (!chart) return;
  const rows = chartTableRowsHTML(chart);
  const head = chartTableHeadHTML(chart);
  showSheet(sheetBody(`${chart.title} · all values`, `
    <p class="ad-tiny">${esc(chart.description || '')}</p>
    <p class="ad-tiny">${chart.gaps ? `${plural(chart.gaps, 'gap')} in the current period are shown as — and never zero-filled.` : 'Every current period has a value for the selected metric.'}${chart.previous ? ' Previous-period values are aligned by relative period position.' : ' There is no previous period for this range.'}</p>
    <div class="ad-dialog__section ad-scroll-x"><table class="ad-table"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
    ${chart.comparison ? `<p class="ad-tiny"><b>Overall comparison:</b> ${esc(chart.comparison.text || 'No previous period')}</p>` : ''}
  `, { eyebrow: getModel().analytics.selectedArea.label, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'analytics-all-values', chart: chartId } });
}

function renderMuscleMap(map, area) {
  if (!map) return '';
  if (!map.rows?.length) {
    return `<section class="ad-panel ad-muscle-map" data-muscle-map>
      <div class="ad-row"><div><div class="ad-eyebrow">Direct &amp; indirect muscle exposure</div><h3>Muscle map</h3></div></div>
      <div class="ad-empty"><strong>No strength working sets in this range</strong>Muscles only receive credits from logged working sets; no heat is invented from heart rate, class type or planned sessions.</div>
    </section>`;
  }
  const selected = map.selected || map.rows.find((row) => row.id === map.selectedId) || null;
  const front = anatomyFigureHTML({
    view: 'front', intensities: map.frontIntensities || {}, labels: map.labels || {}, valueText: map.valueText || {},
    selected: map.selectedId, interactive: true, ariaLabel: 'Front interactive muscle map. Select a muscle from the accessible list to inspect direct and indirect credits.',
  });
  const back = anatomyFigureHTML({
    view: 'back', intensities: map.backIntensities || {}, labels: map.labels || {}, valueText: map.valueText || {},
    selected: map.selectedId, interactive: true, ariaLabel: 'Back interactive muscle map. Select a muscle from the accessible list to inspect direct and indirect credits.',
  });
  const selector = map.rows.map((row) => `<button type="button" class="ad-filter ad-muscle-chip${row.id === map.selectedId ? ' is-selected' : ''}" data-action="select-muscle" data-muscle="${esc(row.id)}" aria-pressed="${row.id === map.selectedId}">${esc(row.label)} <small>${esc(row.total)}</small></button>`).join('');
  const selectedRow = selected ? `
    <div class="ad-muscle-detail" data-selected-muscle="${esc(selected.id)}">
      <div class="ad-eyebrow">Selected muscle</div>
      <h3>${esc(selected.label)}</h3>
      <p><b>${esc(selected.total)}</b> total set credits · <b>${esc(selected.direct)}</b> direct · <b>${esc(selected.indirect)}</b> indirect${selected.lastDate ? ` · last trained ${esc(shortDate(selected.lastDate))}` : ''}</p>
      <h4>Contributing exercises</h4>
      ${selected.exercises?.length ? `<div class="ad-list">${selected.exercises.map((exercise) => {
        const badges = [exercise.directSets > 0 ? `${esc(exercise.directSets)} direct credit${exercise.directSets === 1 ? '' : 's'}` : '', exercise.indirectSets > 0 ? `${esc(exercise.indirectSets)} assisting credit${exercise.indirectSets === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
        return `<div class="ad-kv ad-kv--wrap"><span>${esc(exercise.name)} <span class="ad-chip">${badges || (exercise.direct ? 'Direct' : 'Indirect / assisting')}</span></span><strong>${esc(exercise.workingSets)} working set${exercise.workingSets === 1 ? '' : 's'}${exercise.volumeKg ? ` · ${esc(formatNumber(exercise.volumeKg, 1))} kg total volume` : ''}</strong></div>`;
      }).join('')}</div>` : '<p class="ad-tiny">No exercise rows for this muscle in range.</p>'}
      <p class="ad-tiny">Muscle credits come from exercise classification. A muscle gets direct credit when the exercise targets it (credit ≥ 1) and indirect/assisting credit otherwise. Credits are a heuristic, not measured stimulus or damage.</p>
    </div>` : '';
  return `<section class="ad-panel ad-muscle-map" data-muscle-map data-selected-muscle-id="${esc(map.selectedId || '')}">
    <div class="ad-row ad-row--wrap"><div><div class="ad-eyebrow">Direct &amp; indirect muscle exposure</div><h3>Muscle map</h3></div><span class="ad-chip">${esc(area.headlineLabel || '')}</span></div>
    <div class="ad-muscle-map__grid">
      <figure class="ad-muscle-figure"><figcaption>Front</figcaption>${front}</figure>
      <figure class="ad-muscle-figure"><figcaption>Back</figcaption>${back}</figure>
      <div class="ad-muscle-map__side">
        <div class="ad-eyebrow">Accessible muscle selector</div>
        <div class="ad-muscle-chips" role="group" aria-label="Select a muscle">${selector}</div>
        ${selectedRow}
      </div>
    </div>
    <details class="ad-details" data-muscle-table><summary>Accessible muscle table &amp; disclosure</summary><div class="ad-details__body">
      <div class="ad-scroll-x"><table class="ad-table"><thead><tr><th>Muscle</th><th>Total credits</th><th>Direct</th><th>Indirect</th><th>Contributing exercises</th><th>Context</th></tr></thead><tbody>${map.rows.map((row) => `<tr><td>${esc(row.label)}</td><td>${esc(row.total)}</td><td>${esc(row.direct)}</td><td>${esc(row.indirect)}</td><td>${esc(row.exercises.map((ex) => `${ex.name} (${ex.directSets > 0 ? `${ex.directSets} direct` : ''}${ex.directSets > 0 && ex.indirectSets > 0 ? ' + ' : ''}${ex.indirectSets > 0 ? `${ex.indirectSets} assisting` : (!ex.directSets ? 'no credits' : '')})`).join(', ') || '—')}</td><td>${esc(row.lastDate ? `last ${shortDate(row.lastDate)}` : 'not in range')}</td></tr>`).join('')}</tbody></table></div>
      <p class="ad-tiny"><b>Source:</b> ${esc(map.disclosure?.source || '')}</p>
      <p class="ad-tiny"><b>Calculation:</b> ${esc(map.disclosure?.calculation || '')}</p>
      <p class="ad-tiny"><b>Coverage:</b> ${esc(map.disclosure?.coverage || '')} · <b>Freshness:</b> ${esc(map.disclosure?.freshness || '')}</p>
      <ul class="ad-ul">${(map.disclosure?.limitations || []).map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
    </div></details>
    <p class="ad-tiny">Heat intensity is relative to the highest-credit muscle in this range; direct and indirect credit totals stay in the selector, selected detail and accessible table.</p>
  </section>`;
}

function analyticsNormalizeLabel(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function analyticsPrimaryComparison(area) {
  const rows = (area.comparisons || []).filter((row) => row && (row.text || row.label));
  return rows[0] || null;
}
function analyticsIsPrimaryMetric(area, label, primaryChart) {
  const l = analyticsNormalizeLabel(label);
  const primaryLabel = analyticsNormalizeLabel(primaryChart?.series?.[0]?.label || '');
  if (primaryLabel && (l === primaryLabel || l.startsWith(primaryLabel))) return true;
  if (area.id === 'body' && /^latest weight/.test(l)) return true;
  if (area.id === 'load' && /^tsb/.test(l)) return true;
  if (area.id === 'overview' && /^training time/.test(l)) return true;
  return false;
}
function analyticsMatchingSeriesIndex(label, series) {
  const l = analyticsNormalizeLabel(label);
  const lWords = l.split(' ').filter(Boolean);
  return (series || []).findIndex((entry) => {
    const t = analyticsNormalizeLabel(entry.label);
    if (!t) return false;
    const tWords = t.split(' ').filter(Boolean);
    if (l === t || l.startsWith(t) || t.startsWith(l) || l.includes(t) || t.includes(l)) return true;
    if (lWords[0] && lWords[0].length > 2 && lWords[0] === tWords[0]) return true;
    if (lWords.length === 1 && lWords[0].length > 2 && tWords.includes(lWords[0])) return true;
    return false;
  });
}
function renderSupportingMetrics(area, primaryChart) {
  const metrics = (area.metrics || []).filter((row) => !analyticsIsPrimaryMetric(area, row.label, primaryChart));
  if (!metrics.length) return '';
  const activeIndex = primaryChart ? chartActiveIndex(primaryChart) : 0;
  const cards = metrics.map((row) => {
    const seriesIndex = primaryChart ? analyticsMatchingSeriesIndex(row.label, primaryChart.series) : -1;
    const inner = `<small>${esc(row.label)}</small><b>${esc(row.value)}</b>${row.note ? `<span>${esc(row.note)}</span>` : ''}`;
    if (seriesIndex >= 0 && primaryChart) {
      return `<button type="button" class="ad-support-metric${seriesIndex === activeIndex ? ' is-active' : ''}" data-action="chart-metric" data-chart="${esc(primaryChart.id)}" data-index="${seriesIndex}" aria-pressed="${seriesIndex === activeIndex}">${inner}</button>`;
    }
    return `<div class="ad-support-metric ad-support-metric--static">${inner}</div>`;
  }).join('');
  return `<section class="ad-support-metrics" aria-label="Supporting metrics for ${esc(area.label)}">${cards}</section>`;
}
function renderAnalyticsTables(tables) {
  return (tables || []).filter((table) => table && (table.rows?.length || table.empty)).map((table) => `<section class="ad-analytics-table" data-analytics-table="${esc(table.title)}">
    <h3>${esc(table.title)}</h3>
    ${table.rows?.length ? `<div class="ad-table-rows">${table.rows.map((row) => `<div class="ad-kv ad-kv--wrap"><span>${esc(row.label)}</span><strong>${esc(row.value)}${row.note ? ` <small class="ad-muted">· ${esc(row.note)}</small>` : ''}</strong></div>`).join('')}</div>` : `<div class="ad-empty"><strong>${esc(table.empty || 'No rows in this range')}</strong></div>`}
    ${table.title === 'Other supported sports' ? '<p class="ad-tiny">Other sports are listed with their own valid metrics, units and source context; they are never forced into running distance or pace.</p>' : ''}
  </section>`).join('');
}
function renderAnalyticsArea(area, model) {
  const analytics = model.analytics;
  if (!area) return '';
  if (area.disabled) {
    return `<section class="ad-panel ad-analytics-disabled" data-analytics-disabled="${esc(area.id)}">
      <div class="ad-empty"><strong>${esc(area.label)} is gated off</strong>${esc(area.disabledReason || area.summary)}</div>
      <div class="ad-inline-controls"><button type="button" class="ad-btn ad-btn--quiet" data-action="open-preserved" data-surface="settings">Open Settings</button></div>
      <p class="ad-tiny">Turning a module off hides this area only; no readings, workouts or measurements are deleted.</p>
    </section>`;
  }
  const primaryChart = area.chart || (area.charts || [])[0] || null;
  const extraCharts = (area.charts || []).filter((chart) => chart && chart.id !== primaryChart?.id);
  const heroComparison = analyticsPrimaryComparison(area);
  const comparisonDirection = !heroComparison ? 'none' : (heroComparison.isComparable === false ? 'none' : (heroComparison.direction || 'none'));
  const heroControls = [];
  if (area.id === 'strength') {
    const options = (area.exerciseOptions || []).map((option) => `<option value="${esc(option.name)}"${option.name === area.selectedExercise ? ' selected' : ''}>${esc(option.name)}</option>`).join('');
    heroControls.push(`<label class="ad-inline-field" for="anaExercise"><span class="ad-sr">Exercise</span><select id="anaExercise" class="ad-select" data-action="set-analytics-exercise" aria-label="Strength exercise">${options || '<option value="">No eligible lifts in history</option>'}</select></label>`);
  }
  if (area.id === 'recovery') {
    const options = (area.metricOptions || []).map((option) => `<option value="${esc(option.id)}"${option.id === area.selectedMetric ? ' selected' : ''}>${esc(option.label)}</option>`).join('');
    heroControls.push(`<label class="ad-inline-field" for="anaRecoveryMetric"><span class="ad-sr">Recovery metric</span><select id="anaRecoveryMetric" class="ad-select" data-action="set-recovery-metric" aria-label="Recovery metric">${options}</select></label>`);
  }
  const supporting = renderSupportingMetrics(area, primaryChart);
  const primaryChartHtml = primaryChart ? renderInteractiveChart(primaryChart) : '';
  const extraChartsHtml = extraCharts.length
    ? `<details class="ad-depth" data-area-charts><summary>More charts (${extraCharts.length})</summary><div class="ad-depth__body">${extraCharts.map(renderInteractiveChart).join('')}</div></details>`
    : '';
  const tables = (area.tables || []).filter((table) => table && (table.rows?.length || table.empty));
  const detailsList = area.details || [];
  const depthHtml = tables.length || detailsList.length
    ? `<details class="ad-depth" data-area-details><summary>Tables, goals &amp; context (${tables.length + detailsList.length})</summary><div class="ad-depth__body">
        ${detailsList.length ? `<div class="ad-table-rows">${detailsList.map((row) => `<div class="ad-kv ad-kv--wrap"><span>${esc(row.label)}</span><strong>${esc(row.value)}${row.note ? ` <small class="ad-muted">· ${esc(row.note)}</small>` : ''}</strong></div>`).join('')}</div>` : ''}
        ${renderAnalyticsTables(tables)}
      </div></details>`
    : '';
  const otherComparisons = (area.comparisons || []).slice(1).filter((row) => row && (row.text || row.label));
  const comparisonsHtml = otherComparisons.length
    ? `<details class="ad-depth" data-area-comparisons><summary>More period comparisons (${otherComparisons.length})</summary><div class="ad-depth__body"><div class="ad-table-rows">${otherComparisons.map((row) => `<div class="ad-kv ad-kv--wrap ad-comparison" data-direction="${esc(row.direction || 'none')}"><span>${esc(row.label)}${row.isComparable === false ? ' <span class="ad-chip">Not comparable</span>' : ''}</span><strong>${esc(row.text || '—')}</strong></div>`).join('')}</div></div></details>`
    : '';
  const insights = (area.insights || []).length ? `<section class="ad-analytics-insights"><h3>Notes</h3><ul class="ad-ul">${area.insights.map((line) => `<li>${esc(line)}</li>`).join('')}</ul></section>` : '';
  const disclosure = area.disclosure || {};
  const missing = (disclosure.missing || []).length ? `<ul class="ad-ul ad-ul--warn">${disclosure.missing.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : '<p class="ad-tiny">No missing-data flags for this range.</p>';
  const disclosureHtml = `<details class="ad-depth ad-analytics-disclosure" data-area-disclosure><summary>How this is calculated &amp; data notes</summary><div class="ad-depth__body">
      ${area.summary ? `<p class="ad-tiny"><b>Summary:</b> ${esc(area.summary)}</p>` : ''}
      ${insights}
      <h3>Calculation &amp; disclosure</h3>
      <p class="ad-tiny"><b>Sources:</b> ${esc(disclosure.source || 'Not stated')}</p>
      <p class="ad-tiny"><b>Calculation:</b> ${esc(disclosure.calculation || 'Not stated')}</p>
      <p class="ad-tiny"><b>Aggregate:</b> ${esc(disclosure.aggregate || 'Not stated')}</p>
      <p class="ad-tiny"><b>Freshness:</b> ${esc(disclosure.freshness || 'Not recorded')}</p>
      <p class="ad-tiny"><b>Coverage:</b> ${esc(disclosure.coverage || 'Not available')}</p>
      <div class="ad-tiny"><b>Known limitations:</b>${(disclosure.limitations || []).length ? `<ul class="ad-ul">${disclosure.limitations.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : '<span> None flagged.</span>'}</div>
      <div class="ad-tiny"><b>Missing / unavailable:</b>${missing}</div>
    </div></details>`;
  return `<div class="ad-analytics-area" data-area="${esc(area.id)}">
    <section class="ad-area-hero">
      <div class="ad-area-hero__copy"><div class="ad-area-hero__value"><strong>${esc(area.headline)}</strong></div>
        ${heroComparison ? `<div class="ad-area-hero__change ad-change ad-change--${esc(comparisonDirection)}" data-hero-comparison>${esc(heroComparison.text || 'No previous period to compare')}</div>` : ''}
        ${heroControls.length ? `<div class="ad-area-hero__controls">${heroControls.join('')}</div>` : ''}
        ${area.partial ? `<p class="ad-tiny ad-partial-note"><b>Partial period:</b> ${esc(analytics.periodNote || 'This period ends mid-week.')}</p>` : ''}
      </div>
    </section>
    ${area.empty ? `<div class="ad-empty ad-analytics-empty"><strong>No data in this range</strong>Try another range or check what is missing below. Missing data is never replaced with zero.</div>` : ''}
    ${primaryChartHtml}
    ${supporting}
    ${area.id === 'strength' ? renderMuscleMap(area.muscleMap, area) : ''}
    ${extraChartsHtml}
    ${comparisonsHtml}
    ${depthHtml}
    ${disclosureHtml}
  </div>`;
}

function renderAnalyticsScreen(model) {
  const analytics = model.analytics;
  const range = analytics.range;
  const rangeButtons = (analytics.rangeOptions || []).map((option) => {
    const active = (typeof ui.range === 'string' ? ui.range : 'custom') === option.id;
    return `<button type="button" class="ad-switch__btn${active ? ' is-on' : ''}" data-action="set-analytics-range" data-range="${esc(option.id)}" aria-pressed="${active}">${esc(option.label)}</button>`;
  }).join('');
  const areaButtons = (analytics.areaList || []).map((area) => {
    const active = area.id === analytics.selectedAreaId;
    return `<button type="button" class="ad-area-tab${active ? ' is-active' : ''}${area.disabled ? ' is-gated' : ''}" data-action="set-analytics-area" data-area="${esc(area.id)}" aria-pressed="${active}"${area.disabled ? ' aria-disabled="true"' : ''} title="${esc(area.disabled ? area.disabledReason : area.label)}">
      ${ic(area.icon)}<span>${esc(area.label)}</span>
    </button>`;
  }).join('');
  const rangePartial = range.isPartial || analytics.partial;
  return `<div class="ad-analytics" data-selected-area="${esc(analytics.selectedAreaId)}" data-range-id="${esc(range.id)}" data-anchor-offset="${analytics.anchorOffset}">
    <section class="ad-analytics-range" aria-labelledby="adAnalyticsRangeTitle">
      <div class="ad-range-top">
        <div class="ad-range-title"><h2 id="adAnalyticsRangeTitle">${esc(range.label)}</h2><span>${esc(range.spanLabel)}</span>${rangePartial ? '<span class="ad-chip ad-chip--warn" data-partial-label>Partial week</span>' : ''}${analytics.anchorOffset ? `<span class="ad-chip">${Math.abs(analytics.anchorOffset)} period${Math.abs(analytics.anchorOffset) === 1 ? '' : 's'} back</span>` : ''}</div>
        <div class="ad-range-nav" role="group" aria-label="Range period navigation">
          <button type="button" class="ad-iconbtn" data-action="analytics-prev" aria-label="Previous range period">${ic('prev')}</button>
          <button type="button" class="ad-iconbtn" data-action="analytics-next" aria-label="Next range period"${analytics.canGoNext ? '' : ' disabled'}>${ic('next')}</button>
          <button type="button" class="ad-filter" data-action="analytics-latest"${analytics.anchorOffset === 0 ? ' disabled' : ''}>Latest</button>
        </div>
      </div>
      <div class="ad-switch ad-switch--small ad-range-switch" role="group" aria-label="Analytics date range">${rangeButtons}</div>
      ${rangePartial ? `<p class="ad-tiny ad-range-note">${esc(analytics.periodNote || 'The final calendar week is partial.')}</p>` : ''}
    </section>
    <nav class="ad-area-tabs" aria-label="Analytics areas">${areaButtons}</nav>
    ${renderAnalyticsArea(analytics.selectedArea, model)}
  </div>`;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Sheets and read-only drilldowns (URL + Back aware)
   ───────────────────────────────────────────────────────────────────────────── */
function sheetBody(title, body, { eyebrow = '', actions = '' } = {}) {
  return `<div class="ad-dialog__head">
    <div>${eyebrow ? `<div class="ad-eyebrow">${esc(eyebrow)}</div>` : ''}<h2 id="adSheetTitle">${esc(title)}</h2></div>
    <button type="button" class="ad-dialog__close" data-action="close-sheet" aria-label="Close">${ic('close')}</button>
  </div>${body}${actions ? `<div class="ad-dialog__actions">${actions}</div>` : ''}`;
}
function lookupFromElement(el) {
  if (!el || !el.dataset || !el.dataset.action) return null;
  const lookup = { action: el.dataset.action };
  for (const key of ['screen', 'date', 'id', 'kind', 'lift', 'goalId', 'indicatorId', 'dir', 'surface', 'range', 'filter', 'area', 'chart', 'muscle']) {
    if (el.dataset[key] != null) lookup[key] = el.dataset[key];
  }
  return lookup;
}
function showSheet(content, { trigger = null, lookup = null, sheet = null } = {}) {
  const dialog = /** @type {HTMLDialogElement|null} */ (document.getElementById('adSheet'));
  if (!dialog) return;
  const wasOpen = dialog.open;
  dialog.innerHTML = content;
  if (trigger) { sheetTrigger = trigger; sheetTriggerLookup = lookup || lookupFromElement(trigger); }
  else if (!wasOpen) { sheetTrigger = null; sheetTriggerLookup = lookup; }
  else if (lookup) { sheetTriggerLookup = lookup; }
  if (!wasOpen) {
    sheetStateDirty = false;
    // Capture the underlying entry's current scroll before pushing the sheet
    // entry, so Back restores the exact pre-sheet scroll position.
    if (!history.state?.sheetPushed) {
      history.replaceState({ ...(history.state || {}), scrollY: window.scrollY, key: history.state?.key || 'page' }, '', location.href);
    }
    ui.sheet = sheet || ui.sheet || { type: 'detail' };
    writeUrl({ push: !history.state?.sheetPushed, replace: Boolean(history.state?.sheetPushed), sheetPushedValue: true, scrollY: window.scrollY });
    try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
  } else {
    if (sheet) ui.sheet = sheet;
    writeUrl({ replace: true });
  }
}
function closeSheet() {
  const dialog = /** @type {HTMLDialogElement|null} */ (document.getElementById('adSheet'));
  if (dialog?.open) dialog.close();
}
function focusByLookup(lookup) {
  if (!lookup) return null;
  const nodes = [...document.querySelectorAll(`[data-action="${lookup.action}"]`)];
  const target = nodes.find((node) => Object.entries(lookup).every(([key, value]) => key === 'action' || node.dataset[key] === value)) || null;
  if (target && typeof target.focus === 'function') target.focus();
  return target;
}
function restoreSheetFocus() {
  const target = (sheetTrigger && sheetTrigger.isConnected) ? sheetTrigger : focusByLookup(sheetTriggerLookup);
  sheetTrigger = null; sheetTriggerLookup = null;
  if (target && typeof target.focus === 'function') target.focus();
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
  const brief = today.brief;
  const reasons = (brief.reasons || []).map((reason) => `<div class="ad-reason">
    <span class="ad-reason__dot ad-reason__dot--${esc(reason.tone || 'neutral')}"></span>
    <div><strong>${esc(reason.label)} · ${esc(reason.value)}</strong><small>${esc(reason.note)}</small><small>${esc(reason.sourceLabel || reason.label || 'Local training record')}</small></div>
  </div>`).join('');
  const technicalReasons = (brief.reasons || []).map((reason) => `<li><b>${esc(reason.label)}</b> — ${esc(reason.source || 'local owner')} (${esc(reason.provenance || reason.evidenceKind || 'derived')})</li>`).join('');
  const target = brief.programmeTarget || {};
  showSheet(sheetBody('Training Brief · why today', `
    <p><strong>${esc(brief.title)}.</strong> ${esc(brief.summary)}</p>
    <div class="ad-dialog__section"><h3>Why today looks like this</h3>${reasons || '<p>No automatic readiness/load alarms; the local plan and recorded history determine today.</p>'}
      <p class="ad-tiny">Reasons use only dated local evidence. Missing readings are excluded, never treated as poor recovery.</p></div>
    <div class="ad-dialog__section"><h3>Programme target</h3>${kvRows([
      ['Active plan', target.programName || 'No active plan'],
      ['Week / phase', [target.weekLabel, target.phaseLabel].filter(Boolean).join(' · ') || '—'],
      ['Today target', target.todayTarget || brief.title],
      ['Next planned session', target.nextSession ? `${target.nextSession.title} · ${target.nextSession.dateISO}` : 'None in next 10 days'],
    ])}</div>
    <div class="ad-dialog__section"><h3>Data &amp; provenance</h3>${kvRows([
      ['Decision state', brief.state],
      ['Training mode', today.trainingMode?.reduced ? `${today.trainingMode.label} — ${today.trainingMode.note}` : 'Standard training'],
      ['Readiness freshness', today.readiness.updatedText || 'No dated reading'],
      ['Readiness last sync', today.readiness.lastSyncText || 'No provider sync'],
      ['Recovery source', today.readiness.sourceSummary || 'Local wellness check-ins'],
      ['Brief generator', brief.provenance?.source || 'Your local training record'],
      ['AI / cloud', brief.provenance?.noAi || 'None'],
    ])}
    ${technicalReasons ? `<details class="ad-technical"><summary>Technical provenance</summary><p class="ad-tiny">${esc(brief.provenance?.technicalSource || 'Local deterministic briefing only.')}</p><ul class="ad-ul">${technicalReasons}</ul></details>` : ''}</div>
    ${today.activeResume?.active ? `<div class="ad-banner"><b>${esc(today.activeResume.title)}</b> — resume is offered first. ${esc(today.activeResume.detail)}</div>` : ''}
    <p class="ad-tiny">Local-first, deterministic and read-only. Readiness is a product heuristic, not medical advice; today’s plan is owned by the existing coaching decision and never silently rewritten by this brief.</p>
  `, { eyebrow: today.dateLabel, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Continue</button>' }), { trigger, sheet: { type: 'why' } });
}

function openReadinessSheet(trigger) {
  const model = getModel();
  const r = model.today.readiness;
  const band = r.score != null ? readinessBand(r.score) : null;
  const bandScale = READINESS_BANDS.map((entry) => `<span class="ad-chip${band && band.key === entry.key ? ' ad-chip--accent' : ''}">${esc(entry.label)} ${entry.from}–${entry.to}</span>`).join(' ');
  const rows = r.rows.map((row) => kvRows([[`${row.label} · ${row.stateText}`, row.valueText || row.stateText || '—']])).join('');
  const changes = (r.changes || []).length ? `<ul class="ad-ul">${r.changes.map((change) => `<li><b>${esc(change.label)}</b>: ${esc(change.line)}</li>`).join('')}</ul>` : '<p>No meaningful deviations from your own recent range.</p>';
  const gaps = (r.snapshot?.recoveryEvidence?.dataGaps || []);
  const gapList = gaps.length ? `<ul class="ad-ul">${gaps.slice(0, 8).map((gap) => `<li><b>${esc(gap.label)}</b>: ${esc(gap.explanation)}</li>`).join('')}</ul>` : '<p>No recorded gaps for the configured recovery signals.</p>';
  const updated = r.updatedText || 'No recent readings';
  const sentence = r.sentence || (r.baselineBuilding ? 'Keep logging workouts and check-ins; readiness starts once there is enough history.' : 'No readiness score yet.');
  showSheet(sheetBody('Readiness', `
    <div class="ad-row ad-row--wrap" style="margin-bottom:.5rem"><span class="ad-value-xl">${r.score != null ? esc(r.score) : '—'} <small style="font-size:.42em;letter-spacing:0;color:var(--ad-muted)">/ 100</small></span><span class="ad-chip ad-chip--accent">${esc(r.status || 'No score')}</span></div>
    <p>${esc(sentence)}</p>
    <div class="ad-dialog__section"><h3>Scale, freshness &amp; confidence</h3><div class="ad-row ad-row--wrap">${bandScale}</div><p>${esc(updated)} · ${esc(r.confidence || 'none')} confidence · ${esc(plural(r.inputCount, 'usable signal'))}${r.limiting ? ` · limiting: ${esc(r.limiting)}` : ''}</p>${kvRows([
      ['Last provider sync', r.lastSyncText || 'No provider sync'],
      ['Source precedence', r.sourceSummary || 'Local wellness check-ins'],
      ['Missing inputs', 'Excluded and labelled missing; never scored as poor recovery'],
    ])}</div>
    ${(r.baselineRows || []).length ? `<div class="ad-dialog__section"><h3>Today vs 28-day baseline</h3><div class="ad-ready-table">${r.baselineRows.map((row) => `<div class="ad-kv ad-kv--wrap"><span>${esc(row.label)}</span><strong>${esc(row.todayText)} <small class="ad-muted">today · ${esc(row.baselineText)} 28-day baseline</small></strong></div>`).join('')}</div></div>` : ''}
    <div class="ad-dialog__section"><h3>Your usual range</h3>${r.rows.length ? rows : '<p>No recent readings yet.</p>'}</div>
    <div class="ad-dialog__section"><h3>What changed</h3>${changes}</div>
    <div class="ad-dialog__section"><h3>Missing or stale inputs</h3>${gapList}</div>
    <p class="ad-tiny">Compared with your own recent baseline using robust median/MAD statistics. Sleep is shown in hours and minutes where available; consumer wearable values are estimates. This is not a diagnosis, injury prediction or medical clearance. Garmin Connect is preferred over Health Connect; conflicts are named, never averaged.</p>
  `, { eyebrow: model.today.dateLabel, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'readiness' } });
}

function openTrainSheet(trigger, { resume = false } = {}) {
  const model = getModel();
  const decision = model.today.decision;
  const resumeActive = resume || model.today.activeResume?.active;
  const preview = decision.preview || [];
  const exercises = preview.length
    ? preview.map((item) => `<div class="ad-kv ad-kv--wrap"><span>${esc(item.name)}</span><strong>${esc(`${item.sets} × ${item.reps}${item.weight ? ` · ${item.weight} kg` : ''}${item.restSec ? ` · ${Math.round(item.restSec / 60)} min rest` : ''}`)}</strong></div>`).join('')
    : `<p>${esc(decision.guidance || decision.subtitle || 'No structured workout is scheduled for today.')}</p>`;
  showSheet(sheetBody(resumeActive ? 'Train · resume workout' : 'Train · unchanged in this preview', `
    ${resumeActive ? `<div class="ad-banner ad-banner--active"><b>${esc(model.today.activeResume?.title || decision.title)}</b> — resume state offered. ${esc(model.today.activeResume?.detail || 'Existing logger owns pause/resume, rest timers and finish review.')}</div>` : ''}
    <p><strong>${esc(decision.title)}</strong>${decision.meta ? ` · ${esc(decision.meta)}` : ''}</p>
    ${decision.subtitle ? `<p>${esc(decision.subtitle)}</p>` : ''}
    <div class="ad-dialog__section"><h3>Today’s prescription from the existing model</h3>${exercises}</div>
    <div class="ad-dialog__section"><h3>Preserved in 0.42</h3><p>The Train logger, active workout cockpit, GPS run/walk logger, manual activity sheet, conditioning timer, FIT import, exercise library, routines and scheduling stay as delivered. This preview does not start, edit or record a session.</p></div>
    <div class="ad-dialog__section"><h3>Workout return</h3><p>Finishing or leaving the logger returns to Today with the recorded session, updated readiness/load context and the previous scroll position restored. Active resumes always offer Resume first; the preview never mutates workout data.</p></div>
    <p class="ad-tiny">The full app still uses <b>${esc(decision.primary?.label || 'Open Train')}</b> with pause/resume, offline save and native Back.</p>
  `, { eyebrow: resumeActive ? 'Resume workout' : 'Train', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: resumeActive ? 'resume' : 'train' } });
}

function openPreservedSheet(surface, trigger) {
  const settings = surface === 'settings';
  const train = surface === 'train';
  const title = train ? 'Train · unchanged in this preview' : settings ? 'Settings · unchanged in this preview' : 'Plans · unchanged in this preview';
  const body = train
    ? `<p><strong>Train</strong> remains the home of today’s prescription, quick starts (Run, Walk, Fast, Conditioning), the active workout logger, rest timers, exercise library and activity recording.</p>
       <ul class="ad-ul"><li><b>Active workout</b> — set logging, previous values, suggestions, rest dock, supersets, substitutions, pause/resume and Finish review.</li><li><b>Record without friction</b> — GPS run/walk, manual run logger, manual activity sheet, conditioning timer, FIT/Garmin import.</li><li><b>Library &amp; routines</b> — 5,718 exercise entries, filters, technique guides, custom exercises and reusable routines.</li></ul>
       <p>The dashboard preview links into this flow through Today’s primary action; no route, logger or saved data is replaced.</p>`
    : settings
      ? `<p><strong>Settings</strong> remains the Home gear destination. This preview reuses existing Studio 3 appearance preferences in memory and never changes your saved settings.</p>
         ${factGrid([
           ['Registry entries', String(SETTINGS_REGISTRY.length)],
           ['Settings pages', String(new Set(SETTINGS_REGISTRY.map((entry) => entry.page)).size)],
           ['Categories', String(SETTINGS_CATEGORIES.length || 7)],
           ['Modules', '4 shipped gates'],
         ])}
         <div class="ad-dialog__section"><h3>Categories</h3><ul class="ad-ul">${(SETTINGS_CATEGORIES || []).map((category) => `<li><b>${esc(category.label || category.id || category)}</b> — all shipped entries preserved; module toggles hide surfaces without deleting data.</li>`).join('')}</ul></div>
         <p class="ad-tiny">Sex stays a required profile field with male/female values only; no bypass is added by this preview. Connected services, data &amp; backup, units, week start, modules and About remain unchanged.</p>`
      : `<p><strong>Plans</strong> remains the home of your active block, plan calendar, plan analytics, Discover, plan editor, revisions, routines and JSON exchange.</p>
       <ul class="ad-ul"><li><b>Plan</b> — activation, start-date anchor, phases/deloads, week overrides, schedule moves/skips and copies.</li><li><b>Progress</b> — planned vs logged sessions/sets/minutes/volume, adherence, modality and muscle projection, reversible revisions.</li><li><b>Library</b> — saved/active/finished plans, archive/restore, routines and folders; no cloud account or sync.</li></ul>
       <p>This preview does not edit or activate plans. Every existing destination and action remains available in Plans.</p>`;
  showSheet(sheetBody(title, `
    ${body}
    <p class="ad-tiny">Navigation preserved: all existing destination IDs and deep links remain valid; legacy preview links for Progress and History still open Analytics and History.</p>
  `, { eyebrow: train ? 'Train' : settings ? 'Settings' : 'Plans', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'preserved', surface: surface || 'plans' } });
}

function openNotificationEntrySheet(trigger) {
  const model = getModel();
  const state = model.today.decision.state;
  showSheet(sheetBody('Notification entry · local context', `
    <p>A local workout reminder opens Today at the existing coaching decision, not a duplicate logger. Android/browser Back returns to the previous surface; scroll and selected date are restored.</p>
    ${factGrid([
      ['Reminder route', 'Today → existing decision'],
      ['Decision state', state],
      ['Today title', model.today.brief.title],
      ['Active resume', model.today.activeResume?.active ? model.today.activeResume.title : 'None'],
    ])}
    <div class="ad-dialog__section"><h3>What is preserved</h3><ul class="ad-ul"><li>No fake push permission request, no network call and no notification stored by the preview.</li><li>Notification handlers, Android Back and the active workout lifeline are unchanged.</li><li>Opening from a reminder keeps Today’s date and link parameters, and returns focus when closed.</li></ul></div>
  `, { eyebrow: 'Notification entry demo', actions: '<button type="button" class="ad-btn ad-btn--quiet" data-action="close-sheet">Back to Today</button><button type="button" class="ad-cta" data-action="open-train">Open Train</button>' }), { trigger, sheet: { type: 'notification-entry' } });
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
    <p class="ad-tiny">Recorded sessions come from the shared activity record (one physical session counted once). Planned, missed, skipped, moved and substituted states stay distinct; an unrelated recorded activity never hides an outstanding planned session.</p>
  `, { eyebrow: `${day.weekdayLong || day.weekday} · ${shortDate(dateISO)}`, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'day', date: dateISO } });
}

function openActivitySheet(sessionId, trigger) {
  const model = getModel();
  const detail = getDetail(sessionId);
  if (!detail) {
    showSheet(sheetBody('Activity unavailable', '<p>No recorded activity was found for this drilldown in the preview.</p>', {
      eyebrow: 'History', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>',
    }), { trigger, sheet: { type: 'activity', id: sessionId } });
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
    ['RPE load', session.loadKnown ? `${Math.round(session.load)} pts` : 'Not calculated · effort unknown'],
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
    <div class="ad-dialog__section"><h3>Activity contribution</h3>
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
    <p class="ad-tiny">Preview only. Editing, delete with Undo, repeat, share and rename remain in the full History detail. RPE load is RPE × minutes only when both are known; device physiology is an estimate.</p>
  `, { eyebrow: `${shortDate(session.localDate)} · ${session.categoryLabel}`, actions: '<button type="button" class="ad-btn ad-btn--quiet" data-action="open-analytics-activity" data-id="' + esc(session.id) + '">Open analytics context</button><button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'activity', id: sessionId } });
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
    <p class="ad-tiny">Modality units stay separate: strength volume is kg, running distance is km, conditioning is minutes and session RPE, and motorised duration/recorded distance never enter human-powered totals.</p>
  `, { eyebrow: week.label, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'mix' } });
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
  `, { eyebrow: 'History', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'week-review' } });
}

function openLiftSheet(goalId, legacyLift, trigger) {
  const model = getModel();
  const progress = model.progress;
  const goals = ui.screen === 'analytics' ? model.analytics.areas.overview.goals : progress.strength.goals;
  const goal = goals.find((entry) => entry.id === goalId
    || (!goalId && (entry.rawLift === legacyLift || entry.lift === legacyLift)));
  if (!goal) return;
  const events = (progress.strength.records.allEvents || []).filter((event) => event.date <= goal.throughISO && (
    event.lift === goal.rawLift || event.lift === goal.canonicalLift
    || event.lift === goal.lift
  )).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
  const recordWeight = kg => kg == null ? '—' : Number(fromCanonicalWeight(kg, goal.unit).toFixed(goal.unit === 'lbs' ? 1 : 2));
  const isActual = goal.goalType === 'actual';
  const current = isActual
    ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps}` : '—')
    : (goal.currentE1rm != null ? `${goal.currentE1rm} ${goal.unit}` : '—');
  const facts = isActual
    ? [
      ['Goal type', 'Actual rep-specific performance'],
      ['Target', `${goal.targetWeight} ${goal.unit} × ${goal.targetReps}`],
      ['Observed best at reps', current],
      ['Status', goal.statusLabel],
      ['Best est. 1RM (context)', goal.currentE1rm != null ? `${goal.currentE1rm} ${goal.unit}` : '—'],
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
    <p>As of ${esc(goal.throughISO)}${goal.periodNote ? " · " + esc(goal.periodNote) : ""}</p>
    <p><strong>${esc(current)}</strong>${isActual ? ` observed actual performance · target <strong>${esc(goal.targetWeight)} ${esc(goal.unit)} × ${esc(goal.targetReps)}</strong>` : ` estimated best / target <strong>${esc(goal.targetE1rm)} ${esc(goal.unit)} estimated 1RM</strong>`}${goal.hasData ? ` · ${esc(goal.pct)}% of target` : ''}</p>
    <div class="ad-bar-track" style="margin:.75rem 0"><span class="ad-bar-fill" style="width:${Math.max(0, Math.min(100, goal.pct))}%"></span></div>
    ${goal.hasData ? factGrid(facts) : `<div class="ad-empty"><strong>No comparable evidence yet</strong>${isActual ? `No observed working set at ${goal.targetReps} reps has been logged for this lift yet.` : 'This target stays empty until valid comparable working sets exist.'}</div>`}
    ${isActual ? `<div class="ad-dialog__section"><h3>Actual vs estimated</h3><p>${esc(goal.actualNote)}</p>${goal.e1rmNote ? `<p class="ad-tiny">${esc(goal.e1rmNote)}</p>` : ''}<p class="ad-tiny">Observed working sets are compared only within the current exercise setup; estimated 1RM is shown for context and can never satisfy a rep-specific goal.</p></div>` : '<p class="ad-tiny">Estimated 1RM is calculated from valid comparable working sets in one setup and convention; it is not a tested 1RM. First-ever performances are baseline, not records.</p>'}
    ${events.length ? `<div class="ad-dialog__section"><h3>Recent record events (estimated 1RM)</h3>${kvRows(events.map((event) => [`${shortDate(event.date)} · previous ${recordWeight(event.previousBest)} ${esc(goal.unit)}`, `${recordWeight(event.e1rm)} ${esc(goal.unit)} est.`]))}</div>` : ''}
  `, { eyebrow: isActual ? 'Strength goal · actual' : 'Strength goal · estimated', actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'lift', id: goalId || '', lift: legacyLift || '' } });
}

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
  if (ui.sheet) sheetStateDirty = true;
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
    else detail = 'Uses your recorded training data';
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
    <p class="ad-tiny">Choose, replace, reorder or hide individual indicators. Today cards and the Progress chart follow this list (no fixed bench-press or 5 km slot). Changes stay in memory for this preview and reset on reload.</p>
    <div class="ad-customise-list">${rows || '<div class="ad-empty"><strong>No indicators selected</strong>Add one below or restore the default set.</div>'}</div>
    <div class="ad-inline-controls" style="margin-top:.75rem">
      <label class="ad-field" for="adIndicatorAdd"><span>Add indicator</span><select class="ad-select" id="adIndicatorAdd" aria-label="Performance indicator type to add">${addOptions}</select></label>
      <button type="button" class="ad-btn ad-btn--quiet" data-action="add-indicator">Add indicator</button>
      <button type="button" class="ad-btn ad-btn--quiet" data-action="reset-performance">Restore defaults</button>
    </div>
  </div>`;
}


function buildCustomiseBody() {
  const accent = ui.accent;
  const themeBtns = [['dark', 'Studio dark'], ['light', 'Light'], ['black', 'AMOLED black']]
    .map(([id, label]) => `<button type="button" class="ad-filter" data-action="set-theme" data-value="${id}" aria-pressed="${ui.theme === id}">${label}</button>`).join('');
  const swatches = STUDIO3_ACCENTS.map((entry) => {
    const selected = accent === entry.id;
    return `<button type="button" class="ad-swatch" data-action="set-accent" data-value="${esc(entry.id)}" aria-pressed="${selected}" aria-label="${esc(entry.name)} accent" title="${esc(entry.name)}"><span style="background:${esc(entry.hex)}">${selected ? '✓' : ''}</span></button>`;
  }).join('') + `<button type="button" class="ad-swatch" data-action="set-accent" data-value="custom" aria-pressed="${accent === 'custom'}" aria-label="Custom accent" title="Custom accent"><span style="background:${esc(ui.customHex)}">${accent === 'custom' ? '✓' : ''}</span></button>`;
  const navBtns = [['five', 'Five items · Home, Train, History, Analytics, Plans'], ['four', 'Four tabs + prominent History · Home, Train, Analytics, Plans']]
    .map(([id, label]) => `<button type="button" class="ad-filter" data-action="set-nav-style" data-value="${id}" aria-pressed="${ui.nav === id}">${esc(label)}</button>`).join('');
  const styleBtns = [['performance', 'Performance'], ['athletic', 'Athletic'], ['overview', 'Overview']]
    .map(([id, label]) => `<button type="button" class="ad-filter" data-action="set-today-style" data-value="${id}" aria-pressed="${ui.todayStyle === id}">${label}</button>`).join('');
  const artBtns = [['on', 'Artwork on'], ['off', 'Artwork off']]
    .map(([id, label]) => `<button type="button" class="ad-filter" data-action="set-artwork" data-value="${id}" aria-pressed="${ui.artwork === id}">${label}</button>`).join('');
  const cards = orderedCards('home', previewState);
  const hidden = new Set(previewState.settings?.ui?.home?.hidden || []);
  const cardRows = cards.map((card, index) => {
    const meta = HOME_CARDS.find((entry) => entry.id === card.id) || card;
    const pinned = card.id === HOME_PINNED_CARD;
    const visible = !hidden.has(card.id);
    return `<div class="ad-customise-row">
      <div class="ad-customise-row__copy"><b>${esc(meta.label || card.id)}</b><small>${esc(meta.note || '')}${pinned ? ' · pinned first, show/hide only' : ''}</small></div>
      <div class="ad-customise-row__actions">
        <button type="button" class="ad-mini-btn" data-action="move-home-card" data-id="${esc(card.id)}" data-dir="up" aria-label="Move ${esc(meta.label || card.id)} up" ${index === 0 || pinned ? 'disabled' : ''}>${ic('up')}</button>
        <button type="button" class="ad-mini-btn" data-action="move-home-card" data-id="${esc(card.id)}" data-dir="down" aria-label="Move ${esc(meta.label || card.id)} down" ${index === cards.length - 1 ? 'disabled' : ''}>${ic('down')}</button>
        <label class="ad-check" title="${visible ? 'Hide' : 'Show'} ${esc(meta.label || card.id)}"><input type="checkbox" data-action="toggle-home-card" data-id="${esc(card.id)}" ${visible ? 'checked' : ''} aria-label="Show ${esc(meta.label || card.id)}"></label>
      </div>
    </div>`;
  }).join('');
  return `
    <div class="ad-dialog__section">
      <h3>Appearance</h3>
      <p class="ad-tiny">Studio 3.0 appearance model (same 12 accents + custom colour); changes stay in memory for this preview and never touch your saved settings.</p>
      <div class="ad-inline-controls" style="margin-top:.45rem"><div class="ad-switch ad-switch--small" role="group" aria-label="Theme">${themeBtns}</div></div>
      <div class="ad-swatch-grid" role="group" aria-label="Accent colour" style="margin-top:.75rem">${swatches}</div>
      <div class="ad-inline-controls" style="margin-top:.35rem"><label class="ad-field" for="adCustomHex">Custom accent HEX<input id="adCustomHex" type="text" maxlength="7" value="${esc(ui.customHex || '')}" placeholder="#3dd6b4" autocomplete="off"></label><input id="adCustomColor" type="color" value="${esc(ui.customHex || '#3dd6b4')}" aria-label="Pick custom accent colour" style="width:54px;height:44px;padding:2px;border-radius:11px;border:1px solid var(--ad-line-strong);background:var(--ad-panel-2)"><button type="button" class="ad-btn ad-btn--quiet" data-action="apply-custom-accent">Apply colour</button></div>
    </div>
    <div class="ad-dialog__section">
      <h3>Navigation &amp; Today composition</h3>
      <p class="ad-tiny">Both proposals are implemented without assuming the fifth tab is approved. Internal Progress/History destinations and deep links stay intact.</p>
      <div class="ad-inline-controls" style="margin-top:.45rem"><div class="ad-switch ad-switch--small" role="group" aria-label="Navigation proposal">${navBtns}</div></div>
      <div class="ad-inline-controls" style="margin-top:.55rem"><div class="ad-switch ad-switch--small" role="group" aria-label="Today style">${styleBtns}</div></div>
      <div class="ad-inline-controls" style="margin-top:.55rem"><div class="ad-switch ad-switch--small" role="group" aria-label="Activity artwork">${artBtns}</div></div>
    </div>
    ${buildPerformanceIndicatorRows()}
    <div class="ad-dialog__section">
      <h3>Today cards · device-local layout</h3>
      <p class="ad-tiny">Reuses shipped <code>settings.ui.home</code> order + hidden lists. Decision, Training Brief and Readiness stay protected; hiding a card never deletes data.</p>
      <div class="ad-customise-list">${cardRows}</div>
      <div class="ad-dialog__actions"><button type="button" class="ad-btn ad-btn--quiet" data-action="reset-home-layout">Restore default layout</button></div>
    </div>
    <div class="ad-dialog__section"><h3>Settings &amp; Profile preserved</h3><p>The shipped Settings gear on Home, Profile editor, Appearance &amp; Personalisation, Connected services, Data &amp; backup and About pages are unchanged. The preview never writes device storage.</p></div>`;
}
function openCustomiseSheet(trigger, focusSelector = null) {
  showSheet(sheetBody('Personalise preview', buildCustomiseBody(), {
    eyebrow: 'Appearance, navigation & layout',
    actions: '<button type="button" class="ad-cta" data-action="close-sheet">Done</button>',
  }), { trigger, lookup: trigger ? null : { action: 'open-customise' }, sheet: { type: 'customise' } });
  if (focusSelector) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`#adSheet ${focusSelector}`);
      if (el && typeof el.focus === 'function') el.focus();
    });
  }
}

function openAnalyticsCustomRangeSheet(trigger) {
  const model = getModel();
  const range = model.analytics.range;
  const start = range.startISO || addDaysISO(PREVIEW_TODAY, -29);
  const end = range.endISO || PREVIEW_TODAY;
  showSheet(sheetBody('Custom analytics dates', `
    <p>Choose inclusive local calendar dates. Every Analytics area, chart, table, insight and drilldown uses this range; comparisons use the equal-length window immediately before it.</p>
    <div class="ad-inline-controls" style="margin-top:.75rem">
      <label class="ad-field" for="adRangeStart">Start date<input id="adRangeStart" type="date" value="${esc(start)}"></label>
      <label class="ad-field" for="adRangeEnd">End date<input id="adRangeEnd" type="date" value="${esc(end)}"></label>
    </div>
    <p class="ad-tiny ad-partial-note" id="adRangeHint">A range ending mid-week labels its final calendar week as partial. Future end dates are allowed only if the device clock moved.</p>
    <p class="ad-tiny" id="adRangeError" role="alert" hidden></p>
  `, { eyebrow: 'Analytics range', actions: '<button type="button" class="ad-btn ad-btn--quiet" data-action="close-sheet">Cancel</button><button type="button" class="ad-cta" data-action="apply-custom-range">Apply range</button>' }), { trigger, sheet: { type: 'custom-range' } });
}

function openLoadSheet(scope, trigger) {
  const model = getModel();
  const week = model.week;
  const isRange = scope === 'range';
  const area = model.analytics.areas.load;
  const rawSessions = isRange ? model.analytics.totals.sessions : week.sessions;
  const sessions = rawSessions.map((session) => ({
    title: session.title || 'Session', localDate: session.localDate || '', rpe: session.rpe,
    load: Number(session.load) || 0,
    minutes: session.minutes != null ? Number(session.minutes) : (Number(session.durationSec) || 0) / 60,
    loadKnown: session.loadKnown != null ? session.loadKnown : (session.rpe != null && Number(session.durationSec) > 0),
  }));
  const rated = sessions.filter((session) => session.loadKnown);
  const unknown = sessions.filter((session) => !session.loadKnown);
  const rows = rated.map((session) => kvRows([[`${session.title} · ${shortDate(session.localDate)}`, `${Math.round(session.minutes * 10) / 10} min × RPE ${session.rpe} = ${Math.round(session.load)} pts`]])).join('');
  const unknownRows = unknown.map((session) => kvRows([[`${session.title} · ${shortDate(session.localDate)}`, session.rpe != null ? `${Math.round(session.minutes * 10) / 10} min · RPE ${session.rpe} but duration missing — load not calculated` : `${Math.round(session.minutes * 10) / 10} min · Unrated (effort unknown, not zero)`]])).join('');
  const ld = isRange ? model.analytics.totals.loadDisplay : week.metrics.loadDisplay;
  const total = rated.reduce((sum, session) => sum + session.load, 0);
  showSheet(sheetBody('How load adds up', `
    <span class="ad-value-xl">${esc(ld.state === 'empty' ? '—' : ld.valueText)} ${ld.unit ? `<small style="font-size:.42em;letter-spacing:0;color:var(--ad-muted)">${esc(ld.unit)}</small>` : ''}</span>
    <p>${esc(ld.coverageText)}${ld.detail ? ` · ${esc(ld.detail)}` : ''}</p>
    ${rows || `<div class="ad-empty"><strong>${ld.state === 'unknown' ? 'Load unknown' : 'No rated sessions'}</strong>${ld.state === 'unknown' ? 'No session in this window has both duration and RPE, so load stays unknown rather than zero.' : 'No session has both duration and RPE in this window.'}</div>`}
    ${unknownRows ? `<div class="ad-dialog__section"><h3>Duration only · effort unknown</h3>${unknownRows}</div>` : ''}
    ${isRange ? `<div class="ad-dialog__section"><h3>Range context</h3>${kvRows([
      ['Acute load (7-day ATL)', area.metrics.find((m) => /ATL/.test(m.label))?.value || '—'],
      ['Chronic load (28-day CTL)', area.metrics.find((m) => /CTL/.test(m.label))?.value || '—'],
      ['Training balance (TSB)', area.metrics.find((m) => /TSB/.test(m.label))?.value || '—'],
    ])}</div>` : ''}
    <p class="ad-tiny">RPE load = RPE × minutes, known total ${esc(formatNumber(total))} pts. One physical session counts once across manual, native and imported sources; missing RPE or duration stays unknown, not zero. Provider training load and heart-rate-zone minutes stay in their own units.</p>
  `, { eyebrow: isRange ? `${model.analytics.range.label} · ${model.analytics.range.spanLabel}` : week.label, actions: '<button type="button" class="ad-cta" data-action="close-sheet">Close</button>' }), { trigger, sheet: { type: 'load', scope: scope || 'week' } });
}

/* ─────────────────────────────────────────────────────────────────────────────
   App render, URL/Back handling and workbench bindings
   ───────────────────────────────────────────────────────────────────────────── */
function renderContent(model) {
  if (ui.screen === 'history') return renderWeekScreen(model);
  if (ui.screen === 'analytics') return renderAnalyticsScreen(model);
  return renderToday(model);
}
function scenarioLabel(value) {
  return A2_SCENARIO_LABELS?.[value] || value;
}
function populateWorkbenchSelects() {
  const accentSelect = /** @type {HTMLSelectElement|null} */ (document.getElementById('wbAccent'));
  if (accentSelect && accentSelect.options.length === 0) {
    for (const entry of STUDIO3_ACCENTS) {
      const option = document.createElement('option');
      option.value = entry.id; option.textContent = entry.name; accentSelect.appendChild(option);
    }
    const custom = document.createElement('option'); custom.value = 'custom'; custom.textContent = 'Custom…'; accentSelect.appendChild(custom);
  }
  const areaSelect = /** @type {HTMLSelectElement|null} */ (document.getElementById('wbArea'));
  if (areaSelect && areaSelect.options.length === 0) {
    for (const entry of ANALYTICS_AREAS) {
      const option = document.createElement('option');
      option.value = entry.id; option.textContent = entry.label; areaSelect.appendChild(option);
    }
  }
}
function syncWorkbench() {
  populateWorkbenchSelects();
  document.querySelectorAll('[data-wb-screen]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.getAttribute('data-wb-screen') === ui.screen));
  });
  const set = (id, value) => { const el = document.getElementById(id); if (el) el.value = value; };
  set('wbScenario', ui.scenario);
  set('wbTheme', ui.theme);
  set('wbAccent', ui.accent);
  set('wbCustom', normalizeHexColor(ui.customHex) || '#3dd6b4');
  set('wbRange', typeof ui.range === 'string' ? ui.range : 'custom');
  set('wbText', String(ui.textScale));
  set('wbNav', ui.nav);
  set('wbTodayStyle', ui.todayStyle);
  set('wbArt', ui.artwork);
  set('wbArea', ui.area);
}
function renderCurrent({ restoreSearchFocus = false } = {}) {
  const model = getModel();
  ensureSelections(model);
  applyAppearance();
  const root = document.getElementById('adRoot');
  if (!root) return;
  const embedClass = ui.embed ? ' ad-app--embed' : '';
  root.innerHTML = `<div class="ad-app${embedClass}" data-theme="${ui.theme === 'light' ? 'light' : 'dark'}" data-screen="${esc(ui.screen)}" data-nav-option="${esc(ui.nav)}" data-today-style="${esc(ui.todayStyle)}">
    ${renderHeader(model)}
    <main class="ad-main">
      ${renderIntro(model)}
      <div id="adContent">${renderContent(model)}</div>
      <p class="ad-demo">Athlete Dashboard 0.42 Phase A.3 preview · ${esc(scenarioLabel(ui.scenario))} sample athlete · preview only · changes reset on reload · <button type="button" data-action="reset-preview">Reset preview</button></p>
    </main>
  </div>`;
  syncWorkbench();
  if (restoreSearchFocus) {
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById('adWeekSearch'));
    if (input) {
      input.focus();
      const length = input.value.length;
      try { input.setSelectionRange(length, length); } catch { /* noop */ }
    }
  }
}
function scrollTop() {
  try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch { window.scrollTo(0, 0); }
}
function resetScenarioState(value) {
  ui.scenario = A2_SCENARIOS.includes(value) ? value : 'experienced';
  previewState = buildA2State(ui.scenario);
  previewState._a2Scenario = ui.scenario;
  resetModelCaches();
  ui.week = null; ui.date = null; ui.day = null; ui.weekFilter = 'all'; ui.weekSearch = '';
}
function navigate(patch = {}, { push = true, replace = false, top = true } = {}) {
  const previousScroll = window.scrollY;
  if (push) {
    history.replaceState({ ...(history.state || {}), scrollY: previousScroll, key: history.state?.key || 'page' }, '', location.href);
  }
  if (patch.scenario && patch.scenario !== ui.scenario) resetScenarioState(patch.scenario);
  Object.assign(ui, patch);
  if (!ui.area) ui.area = 'overview';
  if (ui.screen === 'week') ui.screen = 'history';
  if (ui.screen === 'progress') ui.screen = 'analytics';
  ui.sheet = null;
  writeUrl({ push, replace, sheetPushedValue: false, scrollY: previousScroll });
  renderCurrent();
  if (top) scrollTop();
}
function closeSheetSilently() {
  const dialog = /** @type {HTMLDialogElement|null} */ (document.getElementById('adSheet'));
  const wasSheet = Boolean(ui.sheet) || Boolean(history.state?.sheetPushed);
  if (dialog?.open) {
    suppressSheetClose = true;
    dialog.close();
    suppressSheetClose = false;
  }
  ui.sheet = null;
  pendingFocusLookup = null;
  sheetStateDirty = false;
  return wasSheet;
}
function navigateAfterSheet(patch = {}, { top = false } = {}) {
  const fromSheet = closeSheetSilently();
  navigate(patch, { push: !fromSheet, replace: fromSheet, top });
}
function resetPreview() {
  closeSheetSilently();
  resetScenarioState('experienced');
  Object.assign(ui, {
    screen: 'today', theme: 'dark', accent: 'teal', customHex: '#3dd6b4', surfaceStyle: 'neutral', textScale: 100,
    nav: 'five', todayStyle: 'performance', artwork: 'on', range: '30d', anchorOffset: 0, area: 'overview',
    exercise: '', muscle: '', recoveryMetric: 'sleepHours', chart: '', week: null, date: null, day: null,
    sheet: null, entry: '', weekFilter: 'all', weekSearch: '',
  });
  writeUrl({ replace: true, sheetPushedValue: false, scrollY: 0 });
  renderCurrent();
  scrollTop();
}
function reopenSheetFromUi() {
  const sheet = ui.sheet;
  if (!sheet) return;
  const type = sheet.type || '';
  if (type === 'why') openBriefingSheet(null);
  else if (type === 'readiness') openReadinessSheet(null);
  else if (type === 'train' || type === 'resume') openTrainSheet(null, { resume: type === 'resume' });
  else if (type === 'preserved') openPreservedSheet(sheet.surface || 'plans', null);
  else if (type === 'notification-entry') openNotificationEntrySheet(null);
  else if (type === 'day') openDaySheet(sheet.date, null);
  else if (type === 'activity') openActivitySheet(sheet.id, null);
  else if (type === 'chart') openChartPointSheet(sheet.chart, Number.isFinite(Number(sheet.point)) ? Number(sheet.point) : -1, null);
  else if (type === 'analytics-all-values') openChartAllValuesSheet(sheet.chart, null);
  else if (type === 'customise') openCustomiseSheet(null);
  else if (type === 'custom-range') openAnalyticsCustomRangeSheet(null);
  else if (type === 'load') openLoadSheet(sheet.scope || 'week', null);
  else if (type === 'lift') openLiftSheet(sheet.id, sheet.lift, null);
  else if (type === 'mix') openMixSheet(null);
  else if (type === 'week-review') openWeekReviewSheet(null);
}

function areaForMetric(metricId, kind) {
  const id = String(metricId || '');
  if (/load|balance/.test(id) || kind === 'load') return 'load';
  if (/bench|lift|goal|strength|e1rm/.test(id) || kind === 'lift' || kind === 'goal') return 'strength';
  if (/run/.test(id) || kind === 'running') return 'running';
  if (/conditioning|f45/.test(id) || kind === 'conditioning') return 'conditioning';
  if (/body/.test(id) || kind === 'bodyweight') return 'body';
  if (/recover/.test(id) || kind === 'recovery') return 'recovery';
  if (/moto/.test(id) || kind === 'motorsport') return 'motorsport';
  if (/consist/.test(id) || kind === 'consistency') return 'consistency';
  return 'overview';
}
function areaForMoreKind(kind) {
  if (kind === 'records' || kind === 'muscle') return 'strength';
  if (kind === 'running') return 'running';
  if (kind === 'bodyweight') return 'body';
  if (kind === 'recovery') return 'recovery';
  if (kind === 'motorsport') return 'motorsport';
  if (kind === 'balance' || kind === 'summary') return 'overview';
  return 'overview';
}
function refreshChartWrapper(chartId, focusSelector = '') {
  const chart = findCurrentChart(chartId);
  if (!chart) return;
  const wrapper = document.querySelector(`[data-chart-wrap][data-chart-id="${String(chartId).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`);
  if (!wrapper) return;
  const html = renderInteractiveChart(chart);
  const temp = document.createElement('div');
  temp.innerHTML = html;
  const next = temp.firstElementChild;
  if (next) {
    wrapper.replaceWith(next);
    if (focusSelector) {
      const focus = next.querySelector(focusSelector);
      if (focus && typeof focus.focus === 'function') focus.focus();
    }
  }
}
function updateSheetUi(patch, focusSelector = '') {
  Object.assign(ui, patch);
  if (ui.sheet) {
    sheetStateDirty = true;
    writeUrl({ replace: true });
    renderCurrent();
    openCustomiseSheet(null, focusSelector);
  } else {
    navigate(patch, { push: true, top: false });
  }
}

function handleActionClick(event) {
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target) {
    // Native muscle-map selection (the accessible selector and table remain the
    // keyboard/native controls; SVG regions are pointer shortcuts).
    const region = event.target instanceof Element ? event.target.closest('[data-pg-anatomy-muscle]') : null;
    const muscle = region?.getAttribute('data-pg-anatomy-muscle') || region?.getAttribute('data-muscle');
    if (muscle) {
      navigate({ muscle }, { replace: true, top: false });
      const wrap = document.querySelector(`[data-chart-wrap][data-chart-id]`);
      void wrap;
    }
    return;
  }
  const action = target.getAttribute('data-action');
  if (!action) return;
  if (target.tagName === 'A') event.preventDefault();
  const lookup = lookupFromElement(target);
  if (target.tagName === 'BUTTON' && target.disabled) return;
  switch (action) {
    case 'set-screen': {
      const raw = target.getAttribute('data-screen');
      const next = parseTargetScreen(raw);
      if (!['today', 'history', 'analytics'].includes(next)) return;
      navigate({ screen: next }, { push: true, top: true });
      return;
    }
    case 'open-week':
      navigate({ screen: 'history', date: null }, { push: true, top: true });
      return;
    case 'open-progress': {
      const current = getModel();
      const metric = target.getAttribute('data-metric') || '';
      const kind = target.getAttribute('data-kind') || '';
      const explicit = target.getAttribute('data-area') || '';
      const area = explicit && current.analytics.areas[explicit] ? explicit : areaForMetric(metric, kind);
      navigate({ screen: 'analytics', area }, { push: true, top: true });
      return;
    }
    case 'open-more':
      navigate({ screen: 'analytics', area: areaForMoreKind(target.getAttribute('data-kind') || 'summary') }, { push: true, top: true });
      return;
    case 'week-prev': {
      const model = getModel();
      navigate({ week: model.week.previousWeekStart, date: null }, { push: true, top: true });
      return;
    }
    case 'week-next': {
      const model = getModel();
      if (model.week.nextWeekStart) navigate({ week: model.week.nextWeekStart, date: null }, { push: true, top: true });
      return;
    }
    case 'week-current': {
      const model = getModel();
      navigate({ week: model.calendar?.currentWeek?.startISO || null, date: null }, { push: true, top: true });
      return;
    }
    case 'set-week-filter': {
      const filter = target.getAttribute('data-filter') || 'all';
      ui.weekFilter = filter === 'all' ? 'all' : (MIX_ORDER.includes(filter) ? filter : 'all');
      renderCurrent();
      writeUrl({ replace: true });
      return;
    }
    case 'open-day': {
      const date = target.getAttribute('data-date');
      if (!date) return;
      if (ui.screen === 'history') ui.date = date; else ui.day = date;
      renderCurrent();
      writeUrl({ replace: true, scrollY: window.scrollY });
      openDaySheet(date, null);
      sheetTriggerLookup = lookup;
      return;
    }
    case 'open-activity': {
      const id = target.getAttribute('data-id');
      if (id) openActivitySheet(id, target.closest('#adSheet') ? null : target);
      return;
    }
    case 'open-briefing': openBriefingSheet(target); return;
    case 'open-readiness': openReadinessSheet(target); return;
    case 'open-train': {
      const model = getModel();
      openTrainSheet(target, { resume: Boolean(model.today.activeResume?.active) });
      return;
    }
    case 'open-preserved': openPreservedSheet(target.getAttribute('data-surface') || 'train', target); return;
    case 'notification-entry': openNotificationEntrySheet(target); return;
    case 'open-customise': openCustomiseSheet(target); return;
    case 'open-load': openLoadSheet(target.getAttribute('data-scope') || 'week', target); return;
    case 'open-mix': openMixSheet(target); return;
    case 'open-week-review': openWeekReviewSheet(target); return;
    case 'open-lift': {
      const goalId = target.getAttribute('data-goal-id');
      const lift = target.getAttribute('data-lift');
      if (goalId || lift) openLiftSheet(goalId, lift, target);
      return;
    }
    case 'set-today-style': {
      const style = target.getAttribute('data-style') || target.getAttribute('data-value') || 'performance';
      if (!validStyles.includes(style)) return;
      if (target.closest('#adSheet')) updateSheetUi({ todayStyle: style }, `[data-action="set-today-style"][data-value="${style}"]`);
      else navigate({ todayStyle: style }, { push: true, top: false });
      return;
    }
    case 'set-nav-style': {
      const value = target.getAttribute('data-value') || target.getAttribute('data-style');
      if (!validNavs.includes(value)) return;
      updateSheetUi({ nav: value }, `[data-action="set-nav-style"][data-value="${value}"]`);
      return;
    }
    case 'set-artwork': {
      const value = target.getAttribute('data-value');
      if (!['on', 'off'].includes(value)) return;
      updateSheetUi({ artwork: value }, `[data-action="set-artwork"][data-value="${value}"]`);
      return;
    }
    case 'set-analytics-range': {
      const range = target.getAttribute('data-range');
      if (range === 'custom') { openAnalyticsCustomRangeSheet(target); return; }
      if (!validRanges.includes(range)) return;
      navigate({ range, anchorOffset: 0 }, { push: true, top: false });
      return;
    }
    case 'analytics-prev':
      navigate({ anchorOffset: (Number(ui.anchorOffset) || 0) - 1 }, { push: true, top: false });
      return;
    case 'analytics-next':
      if ((Number(ui.anchorOffset) || 0) < 0) navigate({ anchorOffset: (Number(ui.anchorOffset) || 0) + 1 }, { push: true, top: false });
      return;
    case 'analytics-latest':
      navigate({ anchorOffset: 0 }, { push: true, top: false });
      return;
    case 'open-analytics-custom-range': openAnalyticsCustomRangeSheet(target); return;
    case 'set-analytics-area': {
      const area = target.getAttribute('data-area');
      if (!area || !getModel().analytics.areas[area]) return;
      navigate({ area }, { push: true, top: false });
      return;
    }
    case 'select-muscle': {
      const muscle = target.getAttribute('data-muscle') || '';
      if (!muscle) return;
      navigate({ muscle }, { replace: true, top: false });
      return;
    }
    case 'chart-pick': {
      const chartId = target.getAttribute('data-chart') || '';
      const index = Number(target.getAttribute('data-index') || '0');
      setChartPoint(chartId, index);
      return;
    }
    case 'chart-compare': {
      const chartId = target.getAttribute('data-chart') || '';
      chartCompare.set(chartId, chartCompare.get(chartId) === false);
      refreshChartWrapper(chartId, `[data-action="chart-compare"][data-chart="${chartId}"]`);
      return;
    }
    case 'chart-metric': {
      const chartId = target.getAttribute('data-chart') || '';
      const index = Number(target.getAttribute('data-index') || '0');
      const chart = findCurrentChart(chartId);
      if (!chart) return;
      chartMetricSelections.set(chartId, Math.max(0, Math.min((chart.series || []).length - 1, index)));
      const previousScroll = window.scrollY;
      const focusMetric = target.closest('.ad-support-metric') ? null : `[data-chart-wrap][data-chart-id="${chartId}"] [data-action="chart-metric"][data-index="${index}"]`;
      refreshChartWrapper(chartId, focusMetric || '');
      document.querySelectorAll(`.ad-support-metric[data-action="chart-metric"][data-chart="${chartId}"]`).forEach((button) => {
        const on = Number(button.getAttribute('data-index')) === index;
        button.classList.toggle('is-active', on);
        button.setAttribute('aria-pressed', String(on));
      });
      if (Math.abs(window.scrollY - previousScroll) > 1) window.scrollTo(0, previousScroll);
      return;
    }
    case 'chart-drilldown': {
      const chartId = target.getAttribute('data-chart') || '';
      const chart = findCurrentChart(chartId);
      if (chart) openChartPointSheet(chartId, selectedChartIndex(chart), target);
      return;
    }
    case 'chart-all-values': {
      const chartId = target.getAttribute('data-chart') || '';
      const fromSheet = Boolean(target.closest('#adSheet'));
      openChartAllValuesSheet(chartId, fromSheet ? null : target);
      return;
    }
    case 'open-analytics-activity': {
      const model = getModel();
      const area = ui.area || 'overview';
      void model;
      navigateAfterSheet({ screen: 'analytics', area }, { top: false });
      return;
    }
    case 'close-sheet': closeSheet(); return;
    case 'apply-custom-range': {
      const startInput = /** @type {HTMLInputElement|null} */ (document.getElementById('adRangeStart'));
      const endInput = /** @type {HTMLInputElement|null} */ (document.getElementById('adRangeEnd'));
      const errorEl = document.getElementById('adRangeError');
      const valid = validateCustomRange(startInput?.value || '', endInput?.value || '');
      if (!valid.ok) {
        if (errorEl) {
          errorEl.hidden = false;
          errorEl.textContent = valid.reason === 'start-after-end' ? 'Start date must be on or before the end date.' : 'Choose valid start and end dates.';
        }
        return;
      }
      navigateAfterSheet({ range: { id: 'custom', startISO: valid.startISO, endISO: valid.endISO }, anchorOffset: 0, screen: 'analytics' }, { top: false });
      return;
    }
    case 'set-theme': {
      const value = target.getAttribute('data-value');
      if (!['dark', 'light', 'black'].includes(value)) return;
      updateSheetUi({ theme: value }, `[data-action="set-theme"][data-value="${value}"]`);
      return;
    }
    case 'set-accent': {
      const value = target.getAttribute('data-value');
      if (value === 'custom') updateSheetUi({ accent: 'custom' }, `[data-action="set-accent"][data-value="custom"]`);
      else if (STUDIO3_ACCENTS.some((entry) => entry.id === value)) updateSheetUi({ accent: value }, `[data-action="set-accent"][data-value="${value}"]`);
      return;
    }
    case 'apply-custom-accent': {
      const hexInput = /** @type {HTMLInputElement|null} */ (document.getElementById('adCustomHex'));
      const hex = normalizeHexColor(hexInput?.value || '');
      if (!hex) {
        if (hexInput) { hexInput.setAttribute('aria-invalid', 'true'); hexInput.style.borderColor = 'var(--ad-danger)'; hexInput.focus(); }
        return;
      }
      updateSheetUi({ customHex: hex, accent: 'custom' }, '[data-action="apply-custom-accent"]');
      return;
    }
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
      updatePerformanceConfig((config) => { config.indicators = config.indicators.filter((entry) => entry.id !== id); }, '[data-action="add-indicator"]');
      return;
    }
    case 'toggle-indicator': {
      const id = target.getAttribute('data-id');
      if (!id) return;
      const visible = /** @type {HTMLInputElement} */ (target).checked;
      updatePerformanceConfig((config) => { const entry = config.indicators.find((item) => item.id === id); if (entry) entry.hidden = !visible; }, `[data-action="toggle-indicator"][data-id="${id}"]`);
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
        const [entry] = config.indicators.splice(index, 1); config.indicators.splice(next, 0, entry);
      }, `[data-action="move-indicator"][data-id="${id}"][data-dir="${dir < 0 ? 'up' : 'down'}"]`);
      return;
    }
    case 'reset-performance': {
      previewState.settings.dashboardPerformance = defaultPerformanceConfig();
      if (ui.sheet) sheetStateDirty = true;
      renderCurrent();
      openCustomiseSheet(null, '[data-action="reset-performance"]');
      return;
    }
    case 'toggle-home-card': {
      const id = target.getAttribute('data-id');
      const visible = /** @type {HTMLInputElement} */ (target).checked;
      if (!id) return;
      setCardVisible(previewState.settings, 'home', id, visible);
      if (ui.sheet) sheetStateDirty = true;
      renderCurrent();
      openCustomiseSheet(null, `[data-action="toggle-home-card"][data-id="${id}"]`);
      return;
    }
    case 'move-home-card': {
      const id = target.getAttribute('data-id');
      const dir = target.getAttribute('data-dir') === 'up' ? -1 : 1;
      if (!id) return;
      moveCard(previewState.settings, id, dir, 'home');
      if (ui.sheet) sheetStateDirty = true;
      renderCurrent();
      openCustomiseSheet(null, `[data-action="move-home-card"][data-id="${id}"][data-dir="${dir < 0 ? 'up' : 'down'}"]`);
      return;
    }
    case 'reset-home-layout': {
      resetSurface(previewState.settings, 'home');
      if (ui.sheet) sheetStateDirty = true;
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

/* ── Change, input, chart drag and keyboard handlers ──────────────────────── */
document.addEventListener('change', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const action = target.getAttribute('data-action');
  if (!action) return;
  if (action === 'set-analytics-exercise') {
    navigate({ exercise: target.value }, { replace: true, top: false });
    return;
  }
  if (action === 'set-recovery-metric') {
    navigate({ recoveryMetric: target.value }, { replace: true, top: false });
    return;
  }
  const id = target.getAttribute('data-id');
  if (!id) return;
  if (action === 'set-indicator-lift') {
    updatePerformanceConfig((config) => { const entry = config.indicators.find((item) => item.id === id); if (entry) entry.lift = target.value; }, `[data-action="set-indicator-lift"][data-id="${id}"]`);
  } else if (action === 'set-indicator-goal') {
    updatePerformanceConfig((config) => { const entry = config.indicators.find((item) => item.id === id); if (entry) entry.goalId = target.value; }, `[data-action="set-indicator-goal"][data-id="${id}"]`);
  }
});

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.id === 'adWeekSearch') {
    ui.weekSearch = target.value;
    renderCurrent({ restoreSearchFocus: true });
    writeUrl({ replace: true });
  } else if (target.matches('[data-chart-slider]')) {
    const chartId = target.getAttribute('data-chart') || '';
    setChartPoint(chartId, Number(target.value));
  } else if (target.id === 'adCustomColor') {
    const hex = normalizeHexColor(target.value);
    const hexInput = /** @type {HTMLInputElement|null} */ (document.getElementById('adCustomHex'));
    if (hex && hexInput) { hexInput.value = hex; hexInput.removeAttribute('aria-invalid'); hexInput.style.borderColor = ''; }
  } else if (target.id === 'adCustomHex') {
    target.removeAttribute('aria-invalid');
    target.style.borderColor = '';
  }
});

let chartDrag = null;
function chartIndexFromPointer(event, svg) {
  const chartId = svg.getAttribute('data-chart-id') || '';
  const chart = findCurrentChart(chartId);
  if (!chart?.points?.length) return -1;
  const rect = svg.getBoundingClientRect();
  if (!rect.width) return -1;
  const frac = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const plotLeft = 88 / 620; const plotRight = 1 - 14 / 620;
  const t = Math.max(0, Math.min(1, (frac - plotLeft) / (plotRight - plotLeft)));
  return Math.round(t * (chart.points.length - 1));
}
document.addEventListener('pointerdown', (event) => {
  if (event.button != null && event.button !== 0) return;
  const svg = event.target instanceof Element ? event.target.closest('[data-chart-plot]') : null;
  if (!svg) return;
  const chartId = svg.getAttribute('data-chart-id') || '';
  const index = chartIndexFromPointer(event, svg);
  if (index < 0) return;
  chartDrag = { chartId, pointerId: event.pointerId, svg };
  setChartPoint(chartId, index);
  try { svg.setPointerCapture(event.pointerId); } catch { /* pointer capture optional */ }
});
document.addEventListener('pointermove', (event) => {
  if (!chartDrag || event.pointerId !== chartDrag.pointerId) return;
  const index = chartIndexFromPointer(event, chartDrag.svg);
  if (index >= 0) setChartPoint(chartDrag.chartId, index);
});
for (const type of ['pointerup', 'pointercancel']) {
  document.addEventListener(type, (event) => {
    if (chartDrag && event.pointerId === chartDrag.pointerId) chartDrag = null;
  });
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.id === 'adCustomHex') {
    const apply = document.querySelector('#adSheet [data-action="apply-custom-accent"]');
    if (apply instanceof HTMLElement) apply.click();
    return;
  }
  const pick = event.target instanceof Element ? event.target.closest('[data-chart-pick]') : null;
  if (pick && (event.key === 'ArrowRight' || event.key === 'ArrowLeft' || event.key === 'Home' || event.key === 'End')) {
    const chartId = pick.getAttribute('data-chart') || '';
    const chart = findCurrentChart(chartId);
    if (!chart?.points?.length) return;
    let index = Number(pick.getAttribute('data-index') || '0');
    if (event.key === 'ArrowRight') index = Math.min(chart.points.length - 1, index + 1);
    else if (event.key === 'ArrowLeft') index = Math.max(0, index - 1);
    else if (event.key === 'Home') index = 0;
    else index = chart.points.length - 1;
    event.preventDefault();
    setChartPoint(chartId, index);
    const next = pick.parentElement?.querySelector(`[data-chart-pick][data-index="${index}"]`);
    if (next instanceof HTMLElement) next.focus();
  }
});

/* ── Workbench controls ───────────────────────────────────────────────────── */
const workbenchEl = document.getElementById('workbench');
if (ui.embed) workbenchEl?.classList.add('wb--hidden');
document.querySelectorAll('[data-wb-screen]').forEach((button) => {
  button.addEventListener('click', () => {
    const next = parseTargetScreen(button.getAttribute('data-wb-screen'));
    if (!['today', 'history', 'analytics'].includes(next)) return;
    navigate({ screen: next }, { push: true, top: true });
  });
});
const wb = (id) => document.getElementById(id);
wb('wbScenario')?.addEventListener('change', (event) => {
  const value = /** @type {HTMLSelectElement} */ (event.target).value;
  if (!A2_SCENARIOS.includes(value)) return;
  resetScenarioState(value);
  closeSheetSilently();
  navigate({ scenario: value, screen: ui.screen }, { replace: true, top: false });
});
wb('wbTheme')?.addEventListener('change', (event) => navigate({ theme: /** @type {HTMLSelectElement} */ (event.target).value }, { replace: true, top: false }));
wb('wbAccent')?.addEventListener('change', (event) => {
  const value = /** @type {HTMLSelectElement} */ (event.target).value;
  if (value === 'custom' || STUDIO3_ACCENTS.some((entry) => entry.id === value)) navigate({ accent: value }, { replace: true, top: false });
});
wb('wbCustom')?.addEventListener('input', (event) => {
  const hex = normalizeHexColor(/** @type {HTMLInputElement} */ (event.target).value);
  if (!hex) return;
  navigate({ customHex: hex, accent: 'custom' }, { replace: true, top: false });
});
wb('wbRange')?.addEventListener('change', (event) => {
  const value = /** @type {HTMLSelectElement} */ (event.target).value;
  if (value === 'custom') {
    if (ui.screen !== 'analytics') navigate({ screen: 'analytics' }, { replace: true, top: false });
    openAnalyticsCustomRangeSheet(null);
    return;
  }
  if (validRanges.includes(value)) navigate({ range: value, anchorOffset: 0 }, { replace: true, top: false });
});
wb('wbText')?.addEventListener('change', (event) => navigate({ textScale: /** @type {HTMLSelectElement} */ (event.target).value === '200' ? 200 : 100 }, { replace: true, top: false }));
wb('wbNav')?.addEventListener('change', (event) => navigate({ nav: /** @type {HTMLSelectElement} */ (event.target).value }, { replace: true, top: false }));
wb('wbTodayStyle')?.addEventListener('change', (event) => navigate({ todayStyle: /** @type {HTMLSelectElement} */ (event.target).value }, { replace: true, top: false }));
wb('wbArt')?.addEventListener('change', (event) => navigate({ artwork: /** @type {HTMLSelectElement} */ (event.target).value }, { replace: true, top: false }));
wb('wbArea')?.addEventListener('change', (event) => {
  const area = /** @type {HTMLSelectElement} */ (event.target).value;
  if (!getModel().analytics.areas[area]) return;
  if (ui.screen !== 'analytics') navigate({ screen: 'analytics', area }, { replace: true, top: false });
  else navigate({ area }, { replace: true, top: false });
});

/* ── Dialog, history and boot ─────────────────────────────────────────────── */
let suppressSheetClose = false;
const sheetEl = /** @type {HTMLDialogElement|null} */ (document.getElementById('adSheet'));
sheetEl?.addEventListener('click', (event) => { if (event.target === sheetEl) closeSheet(); });
sheetEl?.addEventListener('close', () => {
  if (suppressSheetClose) return;
  const wasPushed = Boolean(history.state?.sheetPushed);
  pendingFocusLookup = (sheetTrigger && sheetTrigger.isConnected) ? lookupFromElement(sheetTrigger) : sheetTriggerLookup;
  const dirty = sheetStateDirty;
  ui.sheet = null;
  restoreSheetFocus();
  if (wasPushed && !dirty) {
    history.back();
  } else {
    // Settings changed inside the sheet: keep the current entry and replace its
    // URL with the new page state rather than stepping back to the stale URL.
    sheetStateDirty = false;
    writeUrl({ replace: true, sheetPushedValue: false });
  }
});
window.addEventListener('popstate', (event) => {
  const dialog = /** @type {HTMLDialogElement|null} */ (document.getElementById('adSheet'));
  let restoreLookup = pendingFocusLookup;
  pendingFocusLookup = null;
  const closingSheetDirty = Boolean(dialog?.open && sheetStateDirty);
  if (closingSheetDirty) {
    // Browser Back closes the sheet but preserves settings changed inside it.
    if (!restoreLookup) restoreLookup = (sheetTrigger && sheetTrigger.isConnected) ? lookupFromElement(sheetTrigger) : sheetTriggerLookup;
    suppressSheetClose = true;
    dialog.close();
    suppressSheetClose = false;
    sheetTrigger = null; sheetTriggerLookup = null; ui.sheet = null; sheetStateDirty = false;
    const yDirty = Number(event.state?.scrollY);
    writeUrl({ replace: true, sheetPushedValue: false, scrollY: Number.isFinite(yDirty) ? yDirty : 0 });
    renderCurrent();
    requestAnimationFrame(() => {
      try { window.scrollTo(0, Number.isFinite(yDirty) ? yDirty : 0); } catch { window.scrollTo(0, 0); }
      if (restoreLookup) focusByLookup(restoreLookup);
    });
    return;
  }
  readUrlIntoState();
  if (dialog?.open) {
    if (!restoreLookup) restoreLookup = (sheetTrigger && sheetTrigger.isConnected) ? lookupFromElement(sheetTrigger) : sheetTriggerLookup;
    suppressSheetClose = true;
    dialog.close();
    suppressSheetClose = false;
  }
  sheetTrigger = null; sheetTriggerLookup = null; sheetStateDirty = false;
  renderCurrent();
  const y = Number(event.state?.scrollY);
  requestAnimationFrame(() => {
    try { window.scrollTo(0, Number.isFinite(y) ? y : 0); } catch { window.scrollTo(0, 0); }
    if (restoreLookup) focusByLookup(restoreLookup);
  });
  if (ui.sheet) {
    const wasPushed = Boolean(event.state?.sheetPushed);
    reopenSheetFromUi();
    if (!wasPushed) history.replaceState({ ...(history.state || {}), sheetPushed: false, scrollY: Number(event.state?.scrollY) || 0 }, '', location.href);
  }
});

applyAppearance();
if (!history.state?.key) history.replaceState({ sheetPushed: false, scrollY: 0, key: 'boot' }, '', location.href);
renderCurrent();
if (ui.sheet) {
  const pendingSheet = { ...ui.sheet };
  ui.sheet = pendingSheet;
  reopenSheetFromUi();
  history.replaceState({ ...(history.state || {}), sheetPushed: false, scrollY: 0 }, '', location.href);
}
