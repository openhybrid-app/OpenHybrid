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
import { normalizeUi, normalizeDashboardUi, shouldShowDashboardIntroduction, setDashboardIntroduction, homeCardSize, homeShowGreeting, homeQuickActions } from '../ui/customize.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { DASHBOARD_ART_TOKENS } from '../theme/tokens.js';
import { MAX_STRENGTH_GOALS, inspectLegacyPrGoals, normalizeStrengthGoals } from './persistence-contract.js';
import {
  exportDashboardTransfer, importDashboardTransfer, commitDashboardTransfer,
} from './layout-transfer.js';
import { setDashboardMode, buildProductionDashboard, buildProductionToday, buildProductionAnalytics, isNextDashboard, DASHBOARD_AREAS } from './state.js';
import { moduleEnabled } from '../modules.js';
import { PRIMARY_ANALYTICS_RANGE_IDS, COMPLETED_WEEK_RANGES } from './analytics-model.js';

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
  dialogKind: null,
  introResolved: false,
  lastContext: null,
  preserveAreaOnce: false,
  transferPayload: '',
  transferStatus: '',
  transferError: false,
  transferConfirmRequired: null,
  transferMode: 'merge',
  transferRestoreLayout: false,
  strengthRepTarget: '',
  strengthMetric: '',
  strengthGoalId: null,
  measuredChartWidth: null,
};
let dialogHistoryEntry = false;
let bound = false;

function analyticsViewOptions(extra = {}) {
  const repsValue = state.strengthRepTarget === '' || state.strengthRepTarget == null ? null : Number(state.strengthRepTarget);
  const goalIdValue = state.strengthGoalId == null ? undefined : state.strengthGoalId;
  return {
    area: DASHBOARD_AREAS.includes(state.area) ? state.area : 'overview',
    range: state.range,
    anchorOffset: state.anchorOffset,
    exercise: state.exercise,
    muscle: state.muscle,
    recoveryMetric: state.recoveryMetric,
    metric: state.strengthMetric || '',
    reps: Number.isFinite(repsValue) && repsValue > 0 ? repsValue : null,
    goalId: goalIdValue,
    ...extra,
  };
}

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
  // Classic Home/Analytics DOM is preserved in place and only hidden while the
  // New experience owns a dedicated mount. It is never replaced by markup
  // snapshots, so every legacy detailed view can still render into its real
  // canonical DOM when opened from the New shell.
}
function restoreClassicMarkup() {
  const home = document.getElementById('view-home');
  const analytics = document.getElementById('view-analytics');
  // Canonical classic Home nodes were moved into the New mount; return them to
  // their original parents BEFORE clearing the mount so Classic keeps them.
  const overtraining = document.getElementById('homeOvertrainingCard');
  const alerts = document.getElementById('homeAlerts');
  if (overtraining && alerts && overtraining.parentElement !== alerts) alerts.appendChild(overtraining);
  const modules = document.getElementById('homeModules');
  const layout = document.querySelector('#view-home .hm-layout');
  if (modules && layout && modules.parentElement !== layout) layout.appendChild(modules);
  const nudge = document.getElementById('homeBackupNudge');
  if (nudge && home && nudge.parentElement !== home) home.appendChild(nudge);
  const firstRun = document.getElementById('homeFirstRun');
  if (firstRun && home && firstRun.parentElement !== home) home.appendChild(firstRun);
  if (home) delete home.dataset.dshNext;
  if (analytics) delete analytics.dataset.dshNext;
  const homeMount = document.getElementById('dshHomeRoot');
  if (homeMount) homeMount.innerHTML = '';
  const analyticsMount = document.getElementById('dshAnalyticsRoot');
  if (analyticsMount) analyticsMount.innerHTML = '';
  document.querySelectorAll(`#${SHEET_ID}`).forEach((node) => node.remove());
}
function ensureDashboardMount(viewId, mountId) {
  const root = document.getElementById(viewId);
  if (!root) return null;
  let mount = document.getElementById(mountId);
  if (!mount) {
    mount = document.createElement('div');
    mount.id = mountId;
    mount.className = mountId === 'dshHomeRoot' ? 'dsh-home-root' : 'dsh-analytics-root';
    root.appendChild(mount);
  }
  return mount;
}

/* ── Artwork + readiness helpers ───────────────────────────────────────────── */
let artSequence = 0;
function activityArt(topic = 'strength') {
  const key = ['strength', 'running', 'cycling', 'conditioning', 'recovery', 'enduro'].includes(topic) ? topic : 'strength';
  const labels = {
    strength: 'Strength workout illustration', running: 'Running workout illustration', cycling: 'Cycling workout illustration',
    conditioning: 'Conditioning workout illustration', recovery: 'Recovery illustration', enduro: 'Motorsport illustration',
  };
  const uid = ++artSequence;
  const bg = `dshArtBg${uid}`;
  const rim = `dshRim${uid}`;
  const metal = `dshMetal${uid}`;
  const face = `dshFace${uid}`;
  const lines = `dshLines${uid}`;
  const disc = `dshDisc${uid}`;
  const defs = `<defs><linearGradient id="${bg}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--dsh-art-sky-1)"/><stop offset="1" stop-color="var(--dsh-art-sky-2)"/></linearGradient></defs>`;
  let art = '';
  if (key === 'strength') {
    const stopList = (stops) => stops.map(([offset, color]) => `<stop${offset == null ? '' : ` offset="${offset}"`} stop-color="${color}"/>`).join('');
    const artPalette = DASHBOARD_ART_TOKENS;
    art = `<g transform="translate(54 -7) scale(.55)">
<defs>
<linearGradient id="${rim}" x2=".7" y2="1">${stopList(artPalette.rim)}</linearGradient>
<linearGradient id="${metal}" x2="0" y2="1">${stopList(artPalette.metal)}</linearGradient>
<linearGradient id="${face}" x2="1" y2=".8">${stopList(artPalette.face)}</linearGradient>
<pattern id="${lines}" width="4" height="5" patternUnits="userSpaceOnUse"><path d="M0 0V5" stroke="${artPalette.line}" opacity=".6" stroke-width="2"/></pattern>
<g id="${disc}"><path d="M-77-180H0V180H-77A132 180 0 0 1-77-180" fill="url(#${rim})" stroke="${artPalette.discStroke}" stroke-width="4"/><ellipse rx="133" ry="180" fill="url(#${rim})"/><ellipse rx="130" ry="176" fill="url(#${face})"/><g transform="scale(.73 1)"><circle r="163" fill="none" stroke="${artPalette.ringOuter}" stroke-width="5"/><circle r="159" fill="none" stroke="${artPalette.ringMid}"/><circle r="120" fill="url(#${rim})"/><circle r="115" fill="url(#${face})" stroke="${artPalette.innerStroke}" stroke-width="6"/><circle r="66" fill="${artPalette.innerFill}" stroke="url(#${rim})" stroke-width="9"/><circle r="45" fill="url(#${metal})"/></g></g>
</defs>
<g transform="translate(265 226) rotate(18)"><rect x="-350" y="-12" width="360" height="24" fill="url(#${metal})"/><use href="#${disc}" x="-85"/><use href="#${disc}"/><g transform="scale(.73 1)"><g data-plate-brand="OPENHYBRID 20 KG" fill="none" stroke="${artPalette.brandStroke}" stroke-width="5" stroke-linejoin="round">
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
</g></g><rect x="0" y="-28" width="180" height="56" fill="url(#${metal})"/><rect x="0" y="-28" width="180" height="56" fill="url(#${lines})"/><rect x="131" y="-28" width="6" height="56" fill="${artPalette.barrelBand}"/><ellipse cx="180" rx="20" ry="28" fill="url(#${rim})"/><ellipse cx="180" rx="16" ry="24" fill="${artPalette.barrelEndFill}" stroke="${artPalette.barrelEndStroke}" stroke-width="2"/></g></g>`;
  } else if (key === 'running') {
    art = `<g>
      <circle cx="286" cy="60" r="36" fill="var(--dsh-art-moon)" opacity=".9"/>
      <path d="M-20 220C80 120 160 114 220 150S330 150 400 84" fill="none" stroke="var(--dsh-art-ridge-4)" stroke-width="54" opacity=".65"/>
      <path d="M-20 220C80 120 160 114 220 150S330 150 400 84" fill="none" stroke="var(--dsh-art-moon)" stroke-width="4" stroke-dasharray="10 13" opacity=".8"/>
      <path d="M64 180c36-38 72-38 108 0s72 38 108 0 72-38 108 0" fill="none" stroke="var(--dsh-art-ridge-3)" stroke-width="4" opacity=".85"/>
      <g transform="translate(196 88)" fill="none" stroke="var(--dsh-art-accent)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="24" cy="10" r="7" fill="var(--dsh-art-accent)" stroke="none"/>
        <path d="M20 22l-8 28 14 10-6 24M12 50l20-12 14 12M32 40l14-18M8 28l-10 14M42 24l12 6"/>
      </g>
      <circle cx="80" cy="40" r="3" fill="var(--dsh-art-star)" opacity=".75"/><circle cx="130" cy="64" r="2" fill="var(--dsh-art-star)" opacity=".6"/>
    </g>`;
  } else if (key === 'cycling') {
    art = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="210" cy="52" r="30" fill="var(--dsh-art-moon)" opacity=".85"/>
      <path d="M20 190h320" stroke="var(--dsh-art-ridge-4)" stroke-width="4"/>
      <circle cx="92" cy="150" r="42" stroke="var(--dsh-art-moon)" stroke-width="6"/><circle cx="266" cy="150" r="42" stroke="var(--dsh-art-moon)" stroke-width="6"/>
      <g stroke="var(--dsh-art-ridge-3)" stroke-width="2" opacity=".8"><path d="M92 108v84M50 150h84M62 120l60 60M122 120l-60 60"/><path d="M266 108v84M224 150h84M236 120l60 60M296 120l-60 60"/></g>
      <path d="M92 150l52-68h62l24 68M144 82l36 68h86M206 82l-20-24h-30" stroke="var(--dsh-art-accent)" stroke-width="7"/>
      <path d="M208 58h28" stroke="var(--dsh-art-accent)" stroke-width="8"/>
      <circle cx="180" cy="150" r="10" fill="var(--dsh-art-ridge-4)" stroke="var(--dsh-art-moon)" stroke-width="4"/>
      <path d="M240 40l18 7-18 8z" fill="var(--dsh-art-accent)" stroke="none"/>
    </g>`;
  } else if (key === 'conditioning') {
    art = `<g>
      <circle cx="116" cy="146" r="42" fill="var(--dsh-art-moon)"/>
      <path d="M84 142c0-34 12-52 32-52s32 18 32 52" fill="none" stroke="var(--dsh-art-ridge-4)" stroke-width="12" stroke-linecap="round"/>
      <circle cx="258" cy="164" r="28" fill="var(--dsh-art-ridge-3)" opacity=".9"/>
      <path d="M236 162c0-24 8-36 22-36s22 12 22 36" fill="none" stroke="var(--dsh-art-ridge-5)" stroke-width="9" stroke-linecap="round"/>
      <g stroke="var(--dsh-art-accent)" stroke-width="6" stroke-linecap="round" opacity=".9"><path d="M24 84l48 0M24 108l66 0M24 132l34 0"/><path d="M292 70l36 0M308 94l20 0"/></g>
      <g fill="var(--dsh-art-star)" opacity=".75"><circle cx="184" cy="46" r="3"/><circle cx="228" cy="68" r="2"/><circle cx="302" cy="38" r="2.5"/></g>
      <path d="M24 190h312" stroke="var(--dsh-art-ridge-4)" stroke-width="4" stroke-linecap="round"/>
    </g>`;
  } else if (key === 'enduro') {
    art = `<g>
      <circle cx="290" cy="58" r="30" fill="var(--dsh-art-moon)" opacity=".85"/>
      <path d="M-10 192h380" stroke="var(--dsh-art-ridge-4)" stroke-width="5"/>
      <g transform="translate(48 78)">
        <circle cx="64" cy="84" r="42" fill="none" stroke="var(--dsh-art-moon)" stroke-width="7"/>
        <circle cx="64" cy="84" r="12" fill="var(--dsh-art-ridge-4)"/>
        <path d="M64 42v84M22 84h84M34 54l60 60M94 54l-60 60" stroke="var(--dsh-art-ridge-3)" stroke-width="2" opacity=".85"/>
        <path d="M100 84l34-34h44l22 34M134 50l14 34h52" fill="none" stroke="var(--dsh-art-accent)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M164 50l-8-20h-26" fill="none" stroke="var(--dsh-art-accent)" stroke-width="7" stroke-linecap="round"/>
      </g>
      <g transform="translate(228 26)">
        <path d="M36 56c2-28 20-44 42-44s36 16 38 40c-10-8-20-10-36-10-18 0-30 4-44 14z" fill="var(--dsh-art-moon)"/>
        <path d="M54 54h46l10 28H46z" fill="var(--dsh-art-ridge-4)" opacity=".85"/>
        <path d="M52 34h30l12 16H42z" fill="var(--dsh-art-ridge-3)" opacity=".8"/>
        <g fill="var(--dsh-art-moon)"><rect x="90" y="18" width="10" height="10"/><rect x="110" y="18" width="10" height="10"/><rect x="100" y="28" width="10" height="10"/><rect x="80" y="28" width="10" height="10"/></g>
      </g>
      <path d="M18 120h44M18 142h28" stroke="var(--dsh-art-star)" stroke-width="4" stroke-linecap="round" opacity=".65"/>
    </g>`;
  } else {
    art = `<g>
      <path d="M232 58a56 56 0 1 0 48 86 48 48 0 0 1-48-86z" fill="var(--dsh-art-moon)" opacity=".95"/>
      <path d="M24 190h312" stroke="var(--dsh-art-ridge-4)" stroke-width="4" stroke-linecap="round" opacity=".75"/>
      <path d="M64 176c36-42 78-42 114 0M178 176c28-30 60-30 88 0" fill="none" stroke="var(--dsh-art-ridge-3)" stroke-width="5" stroke-linecap="round" opacity=".85"/>
      <g fill="var(--dsh-art-star)" opacity=".8"><circle cx="92" cy="56" r="3"/><circle cx="146" cy="36" r="2"/><circle cx="184" cy="72" r="2.5"/><circle cx="288" cy="140" r="2"/></g>
      <path d="M34 88c18-22 44-22 62 0M54 124c14-16 34-16 48 0" fill="none" stroke="var(--dsh-art-accent)" stroke-width="5" stroke-linecap="round" opacity=".8"/>
    </g>`;
  }
  return `<svg class="dsh-art dsh-art--${key}" viewBox="0 0 360 220" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(labels[key])}" data-art-topic="${key}">${defs}<rect width="360" height="220" fill="url(#${bg})"/>${art}</svg>`;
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
  if (outcome === 'Recorded') return 'Logged';
  if (outcome === 'Planned') return 'Planned';
  if (outcome === 'In progress') return 'Active';
  if (outcome === 'Unfinished') return 'Open';
  if (outcome === 'Skipped') return 'Skipped';
  if (outcome === 'Moved') return 'Moved';
  if (outcome === 'Missed') return 'Missed';
  if (outcome === 'Rest') return 'Rest';
  return outcome || '';
}

function dayModalityIcon(modality, title = '', outcome = '') {
  if (modality === 'running') return 'run';
  if (modality === 'walking') return 'walk';
  if (modality === 'conditioning') return 'activity';
  if (modality === 'motorised') return 'mountain';
  if (modality === 'cycling' || modality === 'endurance') return 'bolt';
  if (modality === 'mindBody') return 'heart';
  if (modality === 'rest') {
    if (outcome && outcome !== 'Rest') {
      const lower = String(title || '').toLowerCase();
      if (/run|jog|walk|ride|cycle|bike/.test(lower)) {
        if (/walk/.test(lower)) return 'walk';
        if (/ride|cycle|bike/.test(lower)) return 'bolt';
        return 'run';
      }
      return 'dumbbell';
    }
    return 'moon';
  }
  return 'dumbbell';
}

function dayMinutesLabel(minutes) {
  const value = Number(minutes) || 0;
  if (value <= 0) return '';
  return value < 1 ? '<1m' : `${Math.round(value)}m`;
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
    const sessions = Array.isArray(day.sessions) ? day.sessions : [];
    const recorded = sessions.length > 0;
    const sessionCount = sessions.length;
    const outcome = day.outcomeLabel || (recorded ? 'Recorded' : (day.pendingItems?.length ? 'Planned' : 'Rest'));
    const title = recorded
      ? (sessions[0].title || sessions[0].activityTypeLabel || 'Recorded session')
      : (day.pendingItems?.[0]?.title || (outcome === 'Rest' ? 'Rest' : 'Planned'));
    const displayTitle = recorded && sessionCount > 1 ? `${title} +${sessionCount - 1}` : title;
    const mod = day.modality || (recorded ? sessions[0].category : 'rest');
    const iconName = dayModalityIcon(mod, title, outcome);
    const minutesText = dayMinutesLabel(day.minutes);
    const sessionSummary = recorded
      ? `${sessionCount} session${sessionCount === 1 ? '' : 's'}: ${sessions.map((session) => session.title || session.activityTypeLabel || 'Session').join(', ')}`
      : (day.pendingItems?.length
        ? `Planned: ${day.pendingItems.map((item) => item.title || 'Planned session').join(', ')}`
        : 'No recorded or planned session');
    const plannedNote = recorded && day.pendingItems?.length
      ? ` Planned: ${day.pendingItems.map((item) => item.title || 'Planned session').join(', ')}.`
      : '';
    const ariaLabel = `${day.weekday} ${day.dayNumber} ${day.monthShort}: ${outcome}. ${sessionSummary}. ${minutesText ? `${Math.round(Number(day.minutes) || 0)} minutes recorded.` : 'No recorded duration.'}${plannedNote} Open day details.`;
    return `<button type="button" class="dsh-day${day.dateISO === todayKey() ? ' is-today' : ''}${outcome === 'Missed' ? ' is-missed' : ''}${sessionCount > 1 ? ' has-multiple' : ''}" data-dsh-action="day" data-modality="${esc(mod)}" data-date="${esc(day.dateISO)}" data-session-count="${sessionCount}" data-outcome="${esc(outcome)}" aria-haspopup="dialog" aria-label="${esc(ariaLabel)}" title="${esc(`${outcome}${minutesText ? ` · ${minutesText}` : ''} · ${displayTitle}`)}">
      <span class="dsh-day__name">${esc(day.weekday)} <b>${esc(day.dayNumber)}</b></span>
      <span class="dsh-day__icon">${svgIcon(iconName, 18)}${sessionCount > 1 ? `<span class="dsh-day__count" aria-hidden="true">${sessionCount}×</span>` : ''}</span>
      <span class="dsh-day__title">${esc(displayTitle)}</span>
      <span class="dsh-day__meta">${minutesText}${sessionCount > 1 ? `${minutesText ? ' · ' : ''}${sessionCount}×` : ''}</span>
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
  const fasting = stateObj?.fastingSession?.active
    ? `<button type="button" class="dsh-quick-chip dsh-quick-chip--active" data-action="open-fasting-detail">${svgIcon('timer', 16)}<span>Fasting · ${esc(Math.floor(Number(model.today.fasting?.hours) || 0))}h</span></button>`
    : '';
  const cardSize = homeCardSize(stateObj.settings);
  const showGreeting = homeShowGreeting(stateObj.settings);
  const bgMissing = typeof document !== 'undefined' && document.documentElement.dataset.s3Background === 'missing';
  const bgBanner = bgMissing ? `<div class="dsh-banner dsh-banner--warn" role="status"><b>Personal background image is missing on this device.</b> Re-add it or restore a background pack in Appearance → Backgrounds. <button type="button" class="dsh-link" data-dsh-action="open-backgrounds">Open Backgrounds</button></div>` : '';
  return `<div class="dsh dsh-home" data-today-style="${esc(todayStyle)}" data-artwork="${artworkOn ? 'on' : 'off'}" data-card-size="${esc(cardSize)}">
    <header class="dsh-header">
      <div><div class="dsh-eyebrow">${esc(today.dateLabel || todayKey())}</div><h1>${esc(showGreeting ? (model.today.greeting || 'Today') : 'Today')}</h1></div>
      <div class="dsh-header__actions">
        ${navFive ? '' : `<button type="button" class="dsh-iconbtn" data-action="open-activities" aria-label="History">${svgIcon('history')}</button>`}
        <button type="button" class="dsh-iconbtn" data-dsh-action="open-customise" aria-label="Personalise dashboard">${svgIcon('sliders')}</button>
        <button type="button" class="dsh-iconbtn" data-action="open-settings" aria-label="Open Settings">${svgIcon('gear')}</button>
      </div>
    </header>
    ${bgBanner}${resume}${reduced}
    <div class="dsh-home-grid${briefVisible ? '' : ' no-brief'}">
      <section class="dsh-hero${showArt ? ' has-art' : ''} dsh-hero--${esc(todayStyle)}" aria-labelledby="dshHeroTitle">
        ${showArt ? activityArt(today.artworkTopic) : ''}
        <div class="dsh-hero__copy">
          <div class="dsh-pill">${svgIcon(today.artworkTopic === 'running' ? 'run' : today.artworkTopic === 'recovery' ? 'heart' : today.artworkTopic === 'enduro' ? 'mountain' : today.artworkTopic === 'conditioning' ? 'activity' : today.artworkTopic === 'cycling' ? 'bolt' : 'dumbbell', 16)}<span>${esc(decision.state === 'rest' ? 'Recovery day' : today.activeResume?.active ? 'Workout in progress' : today.artworkTopic === 'running' ? 'Running day' : today.artworkTopic === 'cycling' ? 'Endurance day' : today.artworkTopic === 'conditioning' ? 'Conditioning day' : today.artworkTopic === 'enduro' ? 'Motorsport day' : 'Today’s workout')}</span></div>
          <h2 id="dshHeroTitle">${esc(decision.title || 'Today')}</h2>
          <p>${esc(decision.subtitle || decision.guidance || '')}</p>
          ${todayStyle === 'athletic' ? `<div class="dsh-hero__stats"><span><b>${readiness.hasScore ? readiness.score : '—'}</b> Readiness</span><span><b>${esc(programme.split(' · ').pop() || '—')}</b> Phase</span></div>` : ''}
          <div class="dsh-hero__actions">${primaryActionButton(decision, today)}<button type="button" class="dsh-ghost dsh-hero__alt" data-action="open-program-workout-picker">Choose another</button></div>
        </div>
      </section>
      ${briefVisible ? cardHtml.brief : ''}
    </div>
    <div class="dsh-cards-grid">${orderedCards}</div>
    <div class="dsh-quick-actions" aria-label="Quick actions">
      ${homeQuickActions(stateObj.settings).map((entry) => `<button type="button" class="dsh-quick-chip" data-action="${esc(entry.action)}">${svgIcon(entry.icon, 16)}<span>${esc(entry.label)}</span></button>`).join('')}
      ${fasting}
    </div>
    <section class="dsh-home-more" aria-label="More Home modules">
      <div class="dsh-home-alerts" id="dshHomeExtras"></div>
      <div class="dsh-home-more__head">
        <span class="dsh-eyebrow">Classic Home modules</span>
        <button type="button" class="dsh-report-link" data-action="open-customize" data-surface="home">Choose modules &amp; order →</button>
      </div>
      <details class="dsh-details dsh-legacy-modules" id="dshLegacyModules">
        <summary>More Home modules · recent records, activity, muscles, trends &amp; volume</summary>
        <div class="dsh-legacy-modules__grid" id="dshLegacyModulesMount"></div>
      </details>
    </section>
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
function chartDimensions() {
  let viewWidth = 1024;
  if (typeof window !== 'undefined') viewWidth = Number(window.innerWidth) || viewWidth;
  const compact = viewWidth <= 750 || (state.measuredChartWidth != null && state.measuredChartWidth < 580);
  const measured = Number(state.measuredChartWidth);
  if (Number.isFinite(measured) && measured >= 240) {
    return { W: Math.round(Math.min(1600, measured)), compact };
  }
  const W = Math.max(250, Math.round(viewWidth - (compact ? 76 : 150)));
  return { W, compact };
}
function compactAxisNumber(value, span) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1000000) return `${Number((n / 1000000).toFixed(1)).toLocaleString('en-AU')}M`;
  if (Math.abs(n) >= 10000) return `${Number((n / 1000).toFixed(1)).toLocaleString('en-AU')}k`;
  const absSpan = Math.abs(Number(span) || 0);
  const maxDecimals = absSpan > 50 ? 0 : absSpan > 8 ? 1 : absSpan > 1 ? 1 : 2;
  const rounded = Number(n.toFixed(maxDecimals));
  return Object.is(rounded, -0) ? '0' : rounded.toLocaleString('en-AU', { maximumFractionDigits: maxDecimals });
}
function effectivePointIndex(chart, field, points = chart?.points || []) {
  const explicit = state.chartPoint.get(chart.id);
  if (Number.isInteger(explicit) && explicit >= 0 && explicit < points.length) return explicit;
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (chartField(points[index], field) != null) return index;
  }
  return Math.max(0, points.length - 1);
}

function chooseChartXLabels(points, xAt, plotW, fontSize) {
  const n = points.length;
  if (!n) return [];
  if (n === 1) return [0];
  const widthOf = (index) => String(points[index]?.label || '').length * fontSize * 0.62 + 6;
  const maxWidth = Math.max(...points.map((_, index) => widthOf(index)), 28);
  const desired = Math.max(2, Math.min(n, Math.floor(plotW / (maxWidth + 22))));
  const candidates = new Set([0, n - 1]);
  if (n > 2 && desired > 2) {
    for (let k = 1; k < desired; k += 1) candidates.add(Math.round((k * (n - 1)) / (desired - 1)));
  }
  const sorted = [...candidates].filter((index) => index >= 0 && index < n).sort((a, b) => a - b);
  const spanOf = (index) => {
    const x = xAt(index);
    const width = widthOf(index);
    if (index === 0) return [x, x + width];
    if (index === n - 1) return [x - width, x];
    return [x - width / 2, x + width / 2];
  };
  const kept = [];
  for (const index of sorted) {
    const [start, end] = spanOf(index);
    let collides = false;
    for (const prior of kept) {
      const [priorStart, priorEnd] = spanOf(prior);
      if (end + 8 > priorStart && start - 8 < priorEnd) { collides = true; break; }
    }
    if (!collides) kept.push(index);
  }
  if (kept[kept.length - 1] !== n - 1) {
    while (kept.length) {
      const [start, end] = spanOf(kept[kept.length - 1]);
      const [lastStart, lastEnd] = spanOf(n - 1);
      if (end + 8 > lastStart && start - 8 < lastEnd) kept.pop();
      else break;
    }
    kept.push(n - 1);
  }
  return kept;
}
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
  if (!points.length || !all.length) return `<div class="dsh-empty"><strong>${esc(chart.emptyHeadline || 'No data recorded in this range')}</strong>${chart.description ? `<p class="dsh-muted dsh-small">${esc(chart.description)}</p>` : ''}</div>`;
  const { W, compact } = chartDimensions();
  const H = compact ? 178 : 220;
  // Real rendered pixels match viewBox user units closely at both phone and
  // desktop widths, so a 12-unit label is approximately 12 CSS pixels.
  const fontSize = compact ? 11.5 : 12;
  let min = Math.min(...all); let max = Math.max(...all);
  if (min === max) { const pad = Math.abs(min) > 0 ? Math.abs(min) * 0.1 : 1; min -= pad; max += pad; }
  const pad = (max - min) * 0.12 || 1; min -= pad; max += pad;
  const tickValues = Array.from({ length: 4 }, (_, i) => min + ((max - min) * i) / 3);
  const span = max - min;
  const tickLabels = tickValues.map((tick) => compactAxisNumber(tick, span));
  const maxTickChars = Math.max(...tickLabels.map((label) => label.length), 2);
  const left = Math.max(compact ? 34 : 44, Math.ceil(maxTickChars * fontSize * 0.62) + (compact ? 10 : 14));
  const right = compact ? 10 : 16;
  const top = compact ? 10 : 14;
  const bottom = compact ? 30 : 34;
  const plotW = Math.max(60, W - left - right);
  const plotH = Math.max(60, H - top - bottom);
  const xAt = (i) => (points.length === 1 ? left + plotW / 2 : left + 4 + (i * (plotW - 8)) / (points.length - 1));
  const yAt = (v) => top + plotH - ((v - min) / (max - min)) * plotH;
  const grid = tickValues.map((tick, index) => `<line x1="${left}" y1="${yAt(tick).toFixed(1)}" x2="${(W - right).toFixed(1)}" y2="${yAt(tick).toFixed(1)}" class="dsh-grid-line"/><text x="${(left - 6).toFixed(1)}" y="${(yAt(tick) + fontSize * 0.36).toFixed(1)}" text-anchor="end" class="dsh-tick" font-size="${fontSize}">${esc(tickLabels[index])}</text>`).join('');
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
  const dots = (values, cls, attrs = '') => values.map((value, index) => value == null ? '' : `<circle cx="${xAt(index).toFixed(1)}" cy="${yAt(value).toFixed(1)}" r="3.2" class="dsh-dot ${cls}" ${attrs}/>`).join('');
  const selected = effectivePointIndex(chart, field, points);
  const labelIndices = chooseChartXLabels(points, xAt, plotW, fontSize);
  const xLabels = labelIndices.map((i) => {
    const anchor = i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle';
    return `<text x="${xAt(i).toFixed(1)}" y="${(H - 8).toFixed(1)}" text-anchor="${anchor}" class="dsh-tick" font-size="${fontSize}">${esc(points[i].label || '')}</text>`;
  }).join('');
  const gapMarks = primary.map((v, i) => v == null ? `<line x1="${xAt(i).toFixed(1)}" y1="${top}" x2="${xAt(i).toFixed(1)}" y2="${(top + plotH).toFixed(1)}" class="dsh-gap-line"/>` : '').join('');
  const selectedMarker = Number.isInteger(selected) && points[selected] && primary[selected] != null
    ? `<circle cx="${xAt(selected).toFixed(1)}" cy="${yAt(primary[selected]).toFixed(1)}" r="6" class="dsh-dot-selected"/>`
    : '';
  return `<svg class="dsh-chart-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`${chart.title}. ${active.label}. ${chart.previous ? 'Solid current period and dashed previous period.' : ''} Use point buttons for exact values.`)}" data-dsh-chart="${esc(chart.id)}" data-chart-font="${fontSize}" data-chart-height="${H}">
    ${grid}
    <line x1="${left}" y1="${top}" x2="${left}" y2="${(top + plotH).toFixed(1)}" class="dsh-axis"/><line x1="${left}" y1="${(top + plotH).toFixed(1)}" x2="${(W - right).toFixed(1)}" y2="${(top + plotH).toFixed(1)}" class="dsh-axis"/>
    ${overlaySeries ? pathFor(secondary, 'dsh-line--overlay', 'data-series="overlay"') : ''}
    ${pathFor(primary, 'dsh-line--primary', 'data-series="primary"')}${dots(primary, 'dsh-dot--primary')}
    ${selectedMarker}
    ${chart.previous && compare ? pathFor(previous, 'dsh-line--previous', 'data-series="previous"') + dots(previous, 'dsh-dot--previous') : ''}
    ${gapMarks}${xLabels}
  </svg>`;
}

function chartReadout(chart, activeIndex, compare) {
  const points = chart.points || [];
  const series = chart.series || [];
  const active = series[activeIndex] || series[0] || { label: chart.title, field: 'value' };
  const field = seriesField(active, activeIndex);
  const index = effectivePointIndex(chart, field, points);
  const point = points[index] || null;
  const previousPoint = chart.previous?.points?.[index] || null;
  const currentValue = point ? chartField(point, field) : null;
  const previousValue = previousPoint ? chartField(previousPoint, field) : null;
  const delta = currentValue != null && previousValue != null ? currentValue - previousValue : null;
  const allowPct = active.format !== 'percent' && active.format !== 'signed' && chart.id !== 'load-form' && previousValue > 0;
  const deltaUnit = active.format === 'weight' ? ` ${active.unit || ''}` : (active.unit && ['sets', 'reps', 'sessions'].includes(active.unit) ? ` ${active.unit}` : '');
  const currentMissing = point && currentValue == null ? (point.missingText || 'Not recorded for this period') : '';
  const previousMissing = previousPoint && previousValue == null ? (previousPoint.missingText || 'Not recorded for the previous period') : '';
  const deltaText = delta == null
    ? (currentValue == null && previousValue == null ? 'No comparable values recorded'
      : previousValue == null ? 'No previous value recorded' : 'No current value recorded')
    : delta === 0 ? 'No change' : `${delta > 0 ? '+' : '−'}${esc(formatNumber(Math.abs(delta), 2))}${esc(deltaUnit)}${allowPct ? ` (${delta > 0 ? '+' : '−'}${esc(formatNumber(Math.abs((delta / previousValue) * 100), 1))}%)` : ''}`;
  const extra = series.filter((_, i) => i !== activeIndex).map((entry) => {
    const f = seriesField(entry, series.indexOf(entry));
    const value = point ? chartField(point, f) : null;
    return `<span><small>${esc(entry.label)}</small> <b>${esc(value == null ? (point?.missingText || 'Not recorded') : chartDisplay(point, f))}</b></span>`;
  }).join('');
  return `<div class="dsh-readout" data-dsh-readout data-chart="${esc(chart.id)}">
    <div class="dsh-readout__head"><small>Selected period</small><b>${esc(datesLabel(point))}</b></div>
    <strong class="dsh-readout__value">${esc(point ? (currentValue == null ? currentMissing : chartDisplay(point, field)) : 'No period selected')}</strong>
    <span class="dsh-muted dsh-small">${esc(active.label || chart.title)}${active.unit ? ` · ${esc(active.unit)}` : ''}${point?.qualifier ? ` · ${esc(point.qualifier)}` : ''}</span>
    ${extra ? `<div class="dsh-readout__extra">${extra}</div>` : ''}
    ${chart.previous && compare ? `<div class="dsh-compare">
      <div><small>Previous period</small><b>${esc(previousPoint ? datesLabel(previousPoint) : chart.previous.label || '—')}</b></div>
      <div><small>Current</small><b>${esc(currentValue == null ? currentMissing || 'Not recorded' : chartDisplay(point, field))}</b></div>
      <div><small>Previous</small><b>${esc(previousValue == null ? previousMissing || 'Not recorded' : chartDisplay(previousPoint, field))}</b></div>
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
      const value = chartField(point, f);
      return `<td>${esc(value == null ? 'Not recorded' : chartDisplay(point, f))}</td>`;
    }).join('');
    return `<tr><td>${esc(datesLabel(point))}${previous ? `<br><small>vs ${esc(datesLabel(previous))}</small>` : ''}</td>${cells}<td>${esc(prevV == null ? 'Not recorded' : chartDisplay(previous, field))}</td><td>${esc(delta == null ? '—' : `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta), 2)}`)}</td></tr>`;
  }).join('');
}

function renderChart(chart) {
  const series = chart.series || [];
  const stored = state.chartSeries.get(chart.id);
  const activeIndex = Number.isInteger(stored) && stored >= 0 && stored < series.length ? stored : 0;
  const compare = state.compare.get(chart.id) !== false;
  const points = chart.points || [];
  const activeForIndex = series[activeIndex] || series[0] || { field: 'value' };
  const selected = effectivePointIndex(chart, seriesField(activeForIndex, activeIndex), points);
  const seriesButtons = series.map((entry, index) => `<button type="button" class="dsh-chip${index === activeIndex ? ' is-active' : ''}" data-dsh-action="series" data-chart="${esc(chart.id)}" data-index="${index}" aria-pressed="${index === activeIndex}">${esc(entry.label)}</button>`).join('');
  const xButtons = points.map((point, index) => `<button type="button" class="dsh-xbtn${index === selected ? ' is-active' : ''}" data-dsh-action="point" data-chart="${esc(chart.id)}" data-index="${index}" aria-pressed="${index === selected}">${esc(point.label || index + 1)}</button>`).join('');
  const activeField = seriesField(series[activeIndex] || series[0] || { field: 'value' }, activeIndex);
  const legend = `<span class="dsh-legend-item"><i class="dsh-swatch"></i>${esc(activeForIndex.label || chart.title)}${activeForIndex.unit ? ` · ${esc(activeForIndex.unit)}` : ''}</span>${chart.previous && compare ? `<span class="dsh-legend-item"><i class="dsh-swatch dsh-swatch--dashed"></i>Previous period${chart.previous.label ? ` · ${esc(chart.previous.label)}` : ''}${chart.previous.hasData ? '' : ' · no data'}</span>` : ''}${chart.gaps ? `<span class="dsh-legend-item dsh-muted">${chart.gaps} gap${chart.gaps === 1 ? '' : 's'}</span>` : ''}`;
  const head = `<tr><th>Period</th>${series.map((entry) => `<th>${esc(entry.label)}</th>`).join('')}<th>Previous</th><th>Change</th></tr>`;
  return `<article class="dsh-panel dsh-chart" data-dsh-chart-wrap="${esc(chart.id)}">
    <div class="dsh-chart-head">
      <h3 class="dsh-chart-title${series.length > 1 && chart.title === series[activeIndex]?.label ? ' dsh-repeat-title' : ''}">${esc(chart.title)}</h3>
    </div>
    ${series.length > 1 ? `<div class="dsh-chips dsh-chart-series" role="group" aria-label="Select metric">${seriesButtons}</div>` : ''}
    <div class="dsh-legend dsh-chart-legend" aria-label="Legend">${legend}</div>
    <div class="dsh-chart-stage">${renderChartSvg(chart, activeIndex, compare)}</div>
    <div class="dsh-xstrip dsh-chart-x" role="group" aria-label="Data points">${xButtons}</div>
    ${chartReadout(chart, activeIndex, compare)}
      <div class="dsh-actions dsh-chart-actions">
        ${chart.previous ? `<button type="button" class="dsh-chip${compare ? ' is-active' : ''}" data-dsh-action="compare" data-chart="${esc(chart.id)}" aria-pressed="${compare}">${compare ? 'Compare previous ✓' : 'Compare previous'}</button>` : ''}
        <button type="button" class="dsh-chip" data-dsh-action="drilldown" data-chart="${esc(chart.id)}">Open period detail</button>
      </div>
    <details class="dsh-details dsh-chart-details"><summary>All values, previous-period table &amp; method</summary><p class="dsh-muted dsh-small dsh-chart-desc">${esc(chart.description || '')}</p><div class="dsh-scroll-x"><table class="dsh-table"><thead>${head}</thead><tbody>${chartTableRows(chart, activeIndex)}</tbody></table></div></details>
  </article>`;
}

function muscleMapHtml(map, displayUnit = 'kg') {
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
        ${(selected.exercises || []).map((ex) => `<div class="dsh-kv"><span>${esc(ex.name)}</span><strong>${esc(ex.workingSets)} set${ex.workingSets === 1 ? '' : 's'}${ex.volumeKg ? ` · ${formatNumber(fromCanonicalWeight(ex.volumeKg, displayUnit), 1)} ${esc(displayUnit)}` : ''}</strong></div>`).join('')}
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
  const heroValue = area.headline;
  const heroLabel = area.headlineLabel || '';
  const heroChange = comparison?.text || '';
  // The model itself keeps the headline, comparison, chart, legend and readout
  // on the selected metric (actual observed performance leads only when its
  // actual goal is selected). This view never substitutes a different metric.
  const controls = [];
  let observedPanel = '';
  let goalsPanel = '';
  if (area.id === 'strength') {
    const options = (area.exerciseOptions || []).map((option) => `<option value="${esc(option.name)}"${option.name === area.selectedExercise ? ' selected' : ''}>${esc(option.name)}</option>`).join('');
    controls.push(`<label class="dsh-select-label dsh-strength-control--exercise">Exercise<select class="dsh-select" data-dsh-change="exercise" aria-label="Strength exercise">${options}</select></label>`);
    const goalOptions = area.goalOptions || [];
    if (goalOptions.length) {
      const selectedGoalId = area.selectedGoalId || 'none';
      controls.push(`<label class="dsh-select-label dsh-strength-control--goal">Goal<select class="dsh-select" data-dsh-change="strength-goal" aria-label="Strength goal">`
        + `<option value="none"${selectedGoalId === 'none' ? ' selected' : ''}>No goal selected</option>`
        + goalOptions.map((goal) => `<option value="${esc(goal.id)}"${goal.id === selectedGoalId ? ' selected' : ''}>${esc(goal.label)}${goal.legacy ? ' (legacy)' : ''}</option>`).join('')
        + `</select></label>`);
    }
    const metricOptions = area.metricOptions || [];
    if (metricOptions.length) {
      controls.push(`<label class="dsh-select-label dsh-strength-control--metric">Metric<select class="dsh-select" data-dsh-change="strength-metric" aria-label="Strength metric">`
        + metricOptions.map((option) => `<option value="${esc(option.id)}"${option.id === area.selectedMetric ? ' selected' : ''}>${esc(option.label)}</option>`).join('')
        + `</select></label>`);
    }
    const observed = area.observed || { targetReps: 5, rows: [], unit: 'kg' };
    const selectedGoalIsActual = goalOptions.some((goal) => goal.id === area.selectedGoalId && goal.goalType === 'actual');
    if (area.strengthShape === 'reps') {
      if (!selectedGoalIsActual) {
        const targets = [...new Set([
          observed.targetReps,
          1, 3, 5, 8, 10, 12,
          ...(area.repRows || []).map((row) => Number(row.reps)),
          ...goalOptions.filter((goal) => goal.goalType === 'actual').map((goal) => Number(goal.targetReps)),
          ...(observed.rows || []).map((row) => Number(row.reps)),
        ].filter((value) => Number.isInteger(value) && value > 0))].sort((a, b) => a - b);
        const repSelect = `<label class="dsh-select-label dsh-strength-control--reps">Observed target<select class="dsh-select" data-dsh-change="strength-reps" aria-label="Observed repetition target">`
          + targets.map((target) => `<option value="${target}"${Number(observed.targetReps) === target ? ' selected' : ''}>${target}+ reps</option>`).join('')
          + `</select></label>`;
        controls.push(repSelect);
      }
    }
    const observedRows = (observed.rows || []).map((row) => `<div class="dsh-kv dsh-observed-row" data-dsh-observed-exact="${row.exact ? 'true' : 'false'}" data-dsh-observed-qualifying="${row.qualifying ? 'true' : 'false'}"><span>${esc(shortDate(row.date))} · ${esc(row.display)}</span><strong>${esc(row.qualifier)}</strong></div>`).join('');
    const bestLine = (label, entry) => `<div class="dsh-kv"><span>${esc(label)}</span><strong>${entry ? `${esc(entry.displayFull || entry.display)}${entry.date ? ` · ${esc(shortDate(entry.date))}` : ''}` : '—'}</strong></div>`;
    observedPanel = `<section class="dsh-panel dsh-observed" data-dsh-observed-reps data-observed-target="${esc(observed.targetReps)}">
        <div class="dsh-row dsh-row--wrap"><div><div class="dsh-eyebrow">Observed performance</div><h3>${esc(observed.targetReps)}-rep observed performance</h3></div><span class="dsh-muted dsh-small">Current period best · exact vs qualifying labelled</span></div>
        <div class="dsh-observed__summary">
          ${bestLine('Current period best', observed.currentBest)}
          ${bestLine('Previous comparable period', observed.previousBest)}
          ${bestLine('Lifetime personal best (through date)', observed.lifetimeBest)}
          ${bestLine('Latest observed performance', observed.latest)}
        </div>
        <p class="dsh-muted dsh-small">${observed.rows?.length ? `${observed.rows.length} qualifying working set${observed.rows.length === 1 ? '' : 's'} in this range: ${observed.exactCount} exact ${observed.targetReps}-rep${observed.exactCount === 1 ? '' : 's'} · ${observed.exceedingCount} exceeding ${observed.targetReps} reps. Sets above the target show their actual observed repetitions.` : `No qualifying ${observed.targetReps}-rep observed working set in this range. Estimated 1RM is supporting context only and is never substituted.`}</p>
        ${observedRows ? `<div class="dsh-observed__rows">${observedRows}</div>` : ''}
        <p class="dsh-muted dsh-small">Compared within the current exercise setup and convention. Warm-ups, partial sides and incomplete sets are excluded; canonical kilograms are compared before display rounding.</p>
      </section>`;
    const goalRows = area.goalRows || [];
    if (goalRows.length) {
      goalsPanel = `<section class="dsh-panel dsh-goals-panel" data-dsh-strength-goals>
        <div class="dsh-row dsh-row--wrap"><div><div class="dsh-eyebrow">Strength goals</div><h3>Actual rep performance leads; estimated 1RM stays separate</h3></div><span class="dsh-muted dsh-small">${goalRows.filter((goal) => goal.achieved).length} of ${goalRows.length} achieved</span></div>
        <div class="dsh-goal-list">${goalRows.map((goal) => {
          const isActual = goal.goalType === 'actual';
          const current = isActual
            ? (goal.currentActual ? `${goal.currentActual.weight} ${goal.unit} × ${goal.currentActual.reps} observed${goal.currentActual.date ? ` on ${shortDate(goal.currentActual.date)}` : ''}` : `No observed working set at ${goal.targetReps}+ reps`)
            : (goal.hasData ? `${goal.currentE1rm} ${goal.unit} estimated 1RM` : 'No comparable working-set evidence');
          return `<div class="dsh-goal-row${goal.id === area.selectedGoalId ? ' is-selected' : ''}" data-dsh-goal="${esc(goal.id)}" data-goal-type="${esc(goal.goalType)}" data-goal-achieved="${goal.achieved ? 'true' : 'false'}">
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
    if (area.id === 'strength') return row.id !== 'selected';
    if (!primaryChart) return true;
    const first = primaryChart.series?.[0]?.label || '';
    return row.label !== first && row.label !== area.headline;
  }).map((row) => `<div class="dsh-panel dsh-support"><span class="dsh-eyebrow">${esc(row.label)}</span><strong>${esc(row.value)}</strong><span class="dsh-muted dsh-small">${esc(row.note || '')}</span></div>`).join('');
  const tables = (area.tables || []).filter((table) => table && (table.rows?.length || table.empty)).map((table) => `<details class="dsh-details"><summary>${esc(table.title)}${table.rows?.length ? ` (${table.rows.length})` : ''}</summary><div class="dsh-table-rows">${(table.rows || []).map((row) => `<div class="dsh-kv"><span>${esc(row.label)}${row.note ? ` <small class="dsh-muted">${esc(row.note)}</small>` : ''}</span><strong>${esc(row.value)}</strong></div>`).join('') || `<p class="dsh-muted">${esc(table.empty || 'No rows in range')}</p>`}</div></details>`).join('');
  const details = (area.details || []).length ? `<details class="dsh-details"><summary>Details &amp; context (${area.details.length})</summary><div class="dsh-table-rows">${area.details.map((row) => `<div class="dsh-kv"><span>${esc(row.label)}${row.note ? ` <small class="dsh-muted">${esc(row.note)}</small>` : ''}</span><strong>${esc(row.value)}</strong></div>`).join('')}</div></details>` : '';
  const moreComparisons = (area.comparisons || []).slice(1).map((row) => `<div class="dsh-kv"><span>${esc(row.label)}</span><strong>${esc(row.text || '—')}</strong></div>`).join('');
  const disclosure = area.disclosure || {};
  const method = `<details class="dsh-details"><summary>How this is calculated &amp; data notes</summary><div class="dsh-method">
    ${area.summary ? `<p><b>Summary:</b> ${esc(area.summary)}</p>` : ''}
    ${(area.periodNote || analytics.periodNote) ? `<p><b>Period:</b> ${esc(area.periodNote || analytics.periodNote)}</p>` : ''}
    ${(area.insights || []).length ? `<ul>${area.insights.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
    <p><b>Sources:</b> ${esc(disclosure.source || 'Not stated')}</p>
    <p><b>Calculation:</b> ${esc(disclosure.calculation || 'Not stated')}</p>
    <p><b>Aggregate:</b> ${esc(disclosure.aggregate || 'Not stated')}</p>
    <p><b>Freshness:</b> ${esc(disclosure.freshness || 'Not recorded')} · <b>Coverage:</b> ${esc(disclosure.coverage || 'Not available')}</p>
    ${(disclosure.limitations || []).length ? `<p><b>Limitations:</b></p><ul>${disclosure.limitations.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
    ${(disclosure.missing || []).length ? `<p><b>Missing:</b></p><ul>${disclosure.missing.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
  </div></details>`;
  const areaTabs = (analytics.areaList || []).map((entry) => {
    const current = entry.id === area.id;
    return `<button type="button" class="dsh-area-tab${current ? ' is-active' : ''}${entry.disabled ? ' is-disabled' : ''}" data-dsh-action="area" data-area="${esc(entry.id)}" data-current="${current ? 'true' : 'false'}" aria-pressed="${current}" aria-current="${current ? 'page' : 'false'}" aria-label="${esc(`${entry.label} analytics${current ? ', current category' : ''}${entry.disabled ? ', unavailable' : ''}`)}"${entry.disabled ? ' disabled' : ''}>${esc(entry.label)}</button>`;
  }).join('');
  const rangeOptions = analytics.rangeOptions || [];
  const primaryRange = new Set(PRIMARY_ANALYTICS_RANGE_IDS);
  const rangeButtons = rangeOptions.filter((option) => primaryRange.has(option.id)).map((option) => `<button type="button" class="dsh-chip${analytics.range.id === option.id ? ' is-active' : ''}" data-dsh-action="range" data-range="${esc(option.id)}" aria-pressed="${analytics.range.id === option.id}">${esc(option.label)}</button>`).join('');
  const completedActive = COMPLETED_WEEK_RANGES.some((entry) => entry.id === analytics.range.id);
  const weekSelect = `<label class="dsh-select-label dsh-range-advanced"><span>Completed weeks</span><select class="dsh-select" data-dsh-change="range-weeks" aria-label="Completed training weeks"><option value="">${completedActive ? '1M' : 'Weeks'}</option><optgroup label="Completed weeks">${COMPLETED_WEEK_RANGES.map((entry) => `<option value="${esc(entry.id)}"${analytics.range.id === entry.id ? ' selected' : ''}>${esc(entry.weeks)} wk</option>`).join('')}</optgroup></select></label>`;
  const areaReports = {
    overview: [['reports-hub','All progress reports'],['weekly-review','Weekly review'],['monthly-report','Monthly report'],['year-review','Annual review']],
    strength: [['strength','Full Strength report'],['strength_pr','Records & all lifts'],['strength-volume','Volume & gym performance'],['muscle-load','Muscle load detail'],['set-effort','Set effort & failure']],
    load: [['training-load','Training load detail'],['recovery','Recovery & load report'],['recovery-metrics','All recovery metrics']],
    conditioning: [['reports-hub','All progress reports'],['weekly-review','Weekly review'],['monthly-report','Monthly report']],
    running: [['running','Full Running report'],['run-performance','Run performance'],['projections','Race projections'],['reports-hub','All progress reports']],
    recovery: [['recovery','Recovery & load report'],['recovery-metrics','All recovery metrics'],['recovery-performance','Recovery trends'],['training-load','Training load detail']],
    body: [['bodyweight','Bodyweight detail'],['measures','Measures & progress photos'],['reports-hub','All progress reports']],
    motorsport: [['weekly-review','Weekly review'],['monthly-report','Monthly report'],['reports-hub','All progress reports']],
    consistency: [['weekly-review','Weekly review'],['monthly-report','Monthly report'],['year-review','Annual review'],['reports-hub','All progress reports']],
  }[area.id] || [['reports-hub','All progress reports']];
  if (area.id === 'body' && moduleEnabled(appState, 'fasting')) {
    areaReports.push(['fasting', 'Fasting history']);
  }
  const reportLinks = areaReports.map(([context,label]) => context === 'reports-hub'
    ? `<button type="button" class="dsh-report-link" data-dsh-action="open-reports-hub">${esc(label)} →</button>`
    : `<button type="button" class="dsh-report-link" data-action="open-analytics" data-context="${esc(context)}">${esc(label)} →</button>`).join('');
  const partial = analytics.partial || analytics.range?.isPartial;
  return `<div class="dsh dsh-analytics" data-selected-area="${esc(area.id)}" data-range-id="${esc(analytics.range.id)}" data-start="${esc(analytics.range.startISO)}" data-end="${esc(analytics.range.endISO)}">
    <header class="dsh-analytics-head">
      <div class="dsh-heading-group">
        <h1>Analytics</h1>
        <button type="button" class="dsh-picker" data-dsh-action="pick-area" aria-controls="dshAreas" aria-expanded="false" aria-label="Change analytics category, ${esc(area.label)}">${esc(area.label)}<span aria-hidden="true"></span></button>
      </div>
      ${!area.disabled && reportLinks ? '<button type="button" class="dsh-report-link dsh-jump" data-dsh-action="jump-reports">Reports ↓</button>' : ''}
    </header>
    <nav id="dshAreas" class="dsh-area-tabs" aria-label="Analytics areas">${areaTabs}</nav>
    <div class="dsh-range-bar">
      <div class="dsh-chips dsh-range-chips" role="group" aria-label="Analytics date range">${rangeButtons}</div>
      <div class="dsh-period-row">
        <div class="dsh-range-title"><b>${esc(analytics.range.label)}</b><span>${esc(analytics.range.spanLabel)}</span>${partial ? '<span class="dsh-partial">Partial week</span>' : ''}</div>
        ${weekSelect}
      <div class="dsh-range-nav">${state.anchorOffset !== 0 ? '<button type="button" class="dsh-ghost" data-dsh-action="latest">Latest</button>' : ''}<button type="button" class="dsh-iconbtn" data-dsh-action="prev" aria-label="Previous range period">${svgIcon('chevron-left')}</button><button type="button" class="dsh-iconbtn" data-dsh-action="next" aria-label="Next range period"${analytics.canGoNext ? '' : ' disabled'}>${svgIcon('chevron-right')}</button></div>
      </div>
    </div>
    ${area.disabled ? `<section class="dsh-panel"><div class="dsh-empty"><strong>${esc(area.label)} is gated off</strong>${esc(area.disabledReason || '')}</div></section>` : `
    <section class="dsh-area-hero">
      <div class="dsh-eyebrow dsh-current-area">${esc(area.label)}</div>
      <strong class="dsh-hero-value">${esc(heroValue)}</strong>
      ${heroLabel ? `<div class="dsh-muted">${esc(heroLabel)}</div>` : ''}
      ${heroChange ? `<div class="dsh-change">${esc(heroChange)}</div>` : ''}
      ${controls.length ? `<div class="${area.id === 'strength' ? `dsh-controls dsh-strength-controls${(area.goalOptions || []).length ? ' has-goal' : ''}` : 'dsh-controls'}"${area.id === 'strength' ? ' role="group" aria-label="Strength exercise, goal and metric controls"' : ''}>${controls.join('')}</div>` : ''}
    </section>
    ${area.empty ? `<div class="dsh-panel dsh-empty"><strong>${esc(area.emptyHeadline || 'No data recorded in this range')}</strong>${esc(area.emptyNote || 'Try another range. Missing data is never replaced with zero.')}</div>` : ''}
    ${primaryChart ? renderChart(primaryChart) : ''}
    ${supporting ? `<section class="dsh-support-grid">${supporting}</section>` : ''}
    ${observedPanel}${goalsPanel}
    ${area.id === 'strength' ? muscleMapHtml(area.muscleMap, area.provenance?.displayUnit || 'kg') : ''}
    ${extraCharts.map(renderChart).join('')}
    <nav class="dsh-report-links" aria-label="${esc(area.label)} detailed reports">${reportLinks}</nav>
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
  const mount = ensureDashboardMount('view-home', 'dshHomeRoot');
  if (!mount) return false;
  const model = buildProductionToday(appState, analyticsViewOptions());
  root.dataset.dshNext = '1';
  mount.innerHTML = renderToday(appState, model);
  syncDashboardNavigation();
  return true;
}

/**
 * The New Analytics surface owns only the top-level hub route. Every explicit
 * legacy detail/report context renders its complete canonical screen inside
 * the New shell instead of being collapsed onto a generic category.
 */
export function syncDashboardAnalyticsContext(context) {
  return context === undefined || context === null || context === 'hub';
}

export function renderDashboardAnalytics(context = undefined) {
  captureClassic();
  const root = document.getElementById('view-analytics');
  if (!root || !isNextDashboard(appState)) return false;
  if (context !== undefined && context !== null && context !== 'hub') {
    root.dataset.dshNext = 'legacy';
    return false;
  }
  if (root.dataset.dshLegacyHub === '1') {
    root.dataset.dshNext = 'legacy';
    return false;
  }
  const mount = ensureDashboardMount('view-analytics', 'dshAnalyticsRoot');
  if (!mount) return false;
  state.lastContext = 'hub';
  const model = buildProductionAnalytics(appState, analyticsViewOptions());
  root.dataset.dshNext = '1';
  mount.innerHTML = renderAnalytics(appState, model);
  const stage = mount.querySelector('.dsh-chart-stage');
  const stageWidth = stage && typeof stage.getBoundingClientRect === 'function' ? Math.round(stage.getBoundingClientRect().width) : 0;
  const targetWidth = Math.max(0, stageWidth - 4);
  if (targetWidth >= 240 && Math.abs(targetWidth - (Number(state.measuredChartWidth) || 0)) > 4) {
    // Re-render charts once with their real container width so SVG viewBox
    // units match rendered CSS pixels (readable 12px labels, no scaling down).
    state.measuredChartWidth = targetWidth;
    mount.innerHTML = renderAnalytics(appState, model);
  }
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
  scheduleIntroCheck();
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

function openDialog(title, body, eyebrow = '', kind = '') {
  let dialog = /** @type {HTMLDialogElement|null} */ (document.getElementById(SHEET_ID));
  const wasOpen = !!dialog && dialog.open;
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = SHEET_ID;
    dialog.className = 'dsh-dialog';
    document.body.appendChild(dialog);
  }
  state.dialogKind = kind || null;
  if (!dialog.dataset.dshBound) {
    dialog.dataset.dshBound = '1';
    dialog.addEventListener('close', () => {
      const wasIntro = state.dialogKind === 'intro';
      const resolved = state.introResolved;
      state.dialogKind = null;
      state.introResolved = false;
      if (dialogHistoryEntry) {
        dialogHistoryEntry = false;
        try { history.back(); } catch { /* no history in tests */ }
      }
      if (state.dialog === dialog) state.dialog = null;
      if (wasIntro && !resolved) {
        // Escape / backdrop / Back respects dismissal; keep Classic and never auto-prompt again.
        void commitDashboardUiMutation((dashboard) => { dashboard.introduction = 'dismissed'; });
      }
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
  const model = buildProductionToday(appState, analyticsViewOptions());
  const brief = model.today.brief;
  const reasons = (brief.reasons || []).map((reason) => `<div class="dsh-reason"><b>${esc(reason.label)} · ${esc(reason.value)}</b><p>${esc(reason.note || '')}</p><small class="dsh-muted">${esc(reason.sourceLabel || '')}</small></div>`).join('');
  const next = brief.programmeTarget?.nextSession;
  const focus = brief.focus || {};
  const focusRows = [
    focus.exercise ? `<div class="dsh-kv"><span>Focus exercise</span><strong>${esc(focus.exercise)}${focus.prescription ? ` · ${esc(focus.prescription)}` : ''}</strong></div>` : '',
    focus.targetText ? `<div class="dsh-kv"><span>Prescribed target</span><strong>${esc(focus.targetText)}</strong></div>` : '',
    focus.previousPerformanceText ? `<div class="dsh-kv"><span>Previous comparable performance</span><strong>${esc(focus.previousPerformanceText)}</strong></div>` : '',
    focus.repDeltaText ? `<div class="dsh-kv"><span>Change vs previous session</span><strong>${esc(focus.repDeltaText)}</strong></div>` : '',
    focus.nextHighlight ? `<div class="dsh-kv"><span>Next up</span><strong>${esc(focus.nextHighlight)}</strong></div>` : '',
    focus.reducedNote ? `<div class="dsh-kv"><span>Training context</span><strong>${esc(focus.reducedNote)}${focus.interruptionNote ? ` — ${esc(focus.interruptionNote)}` : ''}</strong></div>` : '',
  ].filter(Boolean).join('');
  openDialog('Training Brief · why today', `
    <p><strong>${esc(brief.title)}.</strong> ${esc(brief.summary)}</p>
    ${focusRows ? `<h3>Today’s focus</h3>${focusRows}` : ''}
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
  const model = buildProductionToday(appState, analyticsViewOptions());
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
  const model = buildProductionToday(appState, analyticsViewOptions());
  const day = model.today.last7.days.find((entry) => entry.dateISO === date);
  if (!day) return;
  const recorded = Array.isArray(day.sessions) ? day.sessions : [];
  const sessions = recorded.map((session) => `<div class="dsh-kv"><span>${esc(session.title)}${session.categoryLabel ? ` <small class="dsh-muted">${esc(session.categoryLabel)}</small>` : ''}</span><strong>${esc(Math.round(Number(session.minutes) || 0))} min</strong></div>`).join('');
  const plannedItems = Array.isArray(day.plannedItems) ? day.plannedItems : [];
  const planned = plannedItems.map((item) => `<div class="dsh-kv"><span>${esc(item.title)}</span><strong>${esc(item.statusLabel)}</strong></div>`).join('');
  const totalMinutes = Math.round(Number(day.minutes) || 0);
  const recordedHeading = recorded.length
    ? `Recorded sessions (${recorded.length}${totalMinutes ? ` · ${totalMinutes} min total` : ''})`
    : 'Recorded sessions';
  openDialog(`${day.weekdayLong || day.weekday} ${day.dayNumber} ${day.monthShort}`, `
    <div class="dsh-summary-line" role="status">${esc(day.outcomeLabel || 'Day')}${recorded.length > 1 ? ` · ${recorded.length} sessions on this day` : ''}${dayMinutesLabel(day.minutes) ? ` · ${esc(dayMinutesLabel(day.minutes))}` : ''}</div>
    <h3>${esc(recordedHeading)}</h3>${sessions || '<p class="dsh-muted">No recorded activity on this day.</p>'}
    <h3>Planned sessions</h3>${planned || '<p class="dsh-muted">No planned session on this day.</p>'}
    <div class="dsh-actions"><button type="button" class="dsh-ghost" data-dsh-action="open-history-day" data-date="${esc(date)}">Open in History</button></div>
  `, esc(day.outcomeLabel || ''));
}
function openChartDialog(chartId) {
  const model = buildProductionAnalytics(appState, analyticsViewOptions());
  const chart = (model.analytics.selectedArea.charts || []).find((entry) => entry.id === chartId);
  if (!chart) return;
  const activeSeries = chart.series?.[0] || { field: 'value' };
  const index = effectivePointIndex(chart, seriesField(activeSeries, 0), chart.points || []);
  const point = chart.points?.[index];
  const detail = point?.detail || { lines: [], rows: [] };
  const rows = (detail.rows || []).map((row) => `<div class="dsh-kv"><span>${esc(row.label)}</span><strong>${esc(row.value)}</strong>${row.note ? ` <small class="dsh-muted">${esc(row.note)}</small>` : ''}</div>`).join('');
  const sessions = (detail.sessionIds || point?.sessionIds || []);
  const date = detail.date || point?.startISO || '';
  const detailLines = (detail.lines || []).length
    ? detail.lines
    : [point?.missingText || 'No supporting detail recorded for this period.'];
  openDialog(chart.title, `
    ${chartReadout(chart, Number.isInteger(state.chartSeries.get(chartId)) ? state.chartSeries.get(chartId) : 0, state.compare.get(chartId) !== false)}
    <h3>What this point means</h3><ul>${detailLines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
    <h3>Contributing records</h3>${rows || '<p class="dsh-muted">No supporting records were recorded for this period.</p>'}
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
  const displayUnit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const displayGoalWeight = (kg) => formatNumber(fromCanonicalWeight(kg, displayUnit), displayUnit === 'lbs' ? 1 : 2);
  const storedRows = goals.map((goal) => {
    const target = goal.type === 'actual'
      ? `${displayGoalWeight(goal.weightKg)} ${displayUnit} × ${goal.reps}`
      : `${displayGoalWeight(goal.weightKg)} ${displayUnit} estimated 1RM`;
    return `<div class="dsh-customise-row" data-goal-id="${esc(goal.id)}">
      <div class="dsh-customise-row__copy"><b>${esc(goal.exercise)} · ${esc(target)}</b><small class="dsh-muted">${goal.type === 'actual' ? 'Observed performance at the required reps' : 'Estimated 1RM goal (never satisfies an actual rep goal)'}</small></div>
      <div class="dsh-customise-row__actions"><button type="button" class="dsh-mini" data-dsh-action="goal-remove" data-id="${esc(goal.id)}" aria-label="Remove ${esc(goal.exercise)} goal">Remove</button></div>
    </div>`;
  }).join('');
  const legacyRows = legacy.numericTargets.map((row) => `<div class="dsh-customise-row">
      <div class="dsh-customise-row__copy"><b>${esc(row.rawLift)} · ${esc(displayGoalWeight(row.targetKg))} ${esc(displayUnit)} estimated 1RM</b><small class="dsh-muted">Legacy prGoals target · read-only, preserved verbatim</small></div>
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

function transferFeedbackMessage(result, mode) {
  if (!result?.ok) {
    const map = {
      'invalid-json': 'That transfer text is not valid JSON. Nothing changed.',
      'invalid-contract': 'That is not an OpenHybrid dashboard transfer file. Nothing changed.',
      'unsupported-payload-schema': 'That transfer file uses an unsupported schema. Nothing changed.',
      'unsupported-local-schema': 'This device state schema cannot accept that transfer. Nothing changed.',
      'invalid-goal-data': 'The incoming goal data is malformed or incomplete. Nothing changed; your existing goals and history were preserved.',
      'invalid-layout-data': 'The incoming layout is malformed or incomplete. Nothing changed; your local layout and goals were preserved.',
      'clear-goals-confirmation-required': 'This file contains an empty goal list. Confirm explicitly before replacing your existing goals.',
      'save-failed': 'Could not save the imported dashboard transfer. Your previous goals, layout and history were restored.',
    };
    return map[result?.error] || 'The transfer was rejected. Nothing changed.';
  }
  const g = result.goals || {};
  const l = result.layout || {};
  const parts = [];
  if (g.added) parts.push(`${g.added} goal${g.added === 1 ? '' : 's'} added`);
  if (g.replaced) parts.push(`${g.replaced} goal${g.replaced === 1 ? '' : 's'} replaced`);
  if (g.cleared) parts.push(`${g.cleared} existing goal${g.cleared === 1 ? '' : 's'} cleared`);
  if (g.preserved) parts.push(`${g.preserved} goal${g.preserved === 1 ? '' : 's'} preserved`);
  if (g.rejected) parts.push(`${g.rejected} goal${g.rejected === 1 ? '' : 's'} rejected`);
  if (!parts.length) parts.push('No goal changes');
  let layoutText;
  if (l.applied === true) layoutText = 'Incoming layout applied.';
  else if (l.rejected === true) layoutText = 'Incoming layout was rejected; local layout was preserved.';
  else if (l.reason === 'layout-not-in-payload') layoutText = 'The file did not include a layout; local layout was preserved.';
  else if (l.reason === 'restore-layout-not-requested') layoutText = 'Layout was not requested for restore; local layout was preserved.';
  else if (l.reason === 'device-local-layout-preserved' || l.reason === 'device-local-local-preserved') layoutText = 'Device-local layout was preserved.';
  else layoutText = 'Local layout was preserved.';
  const conflicts = (result.conflicts || []).length;
  return `Imported (${mode}): ${parts.join(', ')}. ${layoutText}${conflicts ? ` ${conflicts} conflict${conflicts === 1 ? '' : 's'} reported; local data preserved.` : ''}`;
}

function transferHtml() {
  const status = state.transferStatus || '';
  const confirm = state.transferConfirmRequired;
  const confirmButton = confirm?.type === 'clear-goals'
    ? `<div class="dsh-actions" data-dsh-confirm-clear>
        <button type="button" class="dsh-ghost" data-dsh-action="transfer-confirm-clear">Confirm: replace ${confirm.count} existing goal${confirm.count === 1 ? '' : 's'} with the empty list</button>
      </div>`
    : '';
  return `<div class="dsh-transfer-block" data-dsh-transfer>
    <h3>Portable goals &amp; layout</h3>
    <p class="dsh-muted dsh-small">Training backups stay device-local for dashboard layout. Use this explicit transfer only when you want to move goals or presentation preferences to another device. Layout is included only when you choose the layout export and applied only when you opt in on restore.</p>
    <textarea id="dshTransferPayload" class="dsh-transfer" rows="3" spellcheck="false" aria-label="Portable goals or layout JSON">${esc(state.transferPayload || '')}</textarea>
    <div class="dsh-actions">
      <button type="button" class="dsh-ghost" data-dsh-action="transfer-export-goals">Export goals</button>
      <button type="button" class="dsh-ghost" data-dsh-action="transfer-export-layout">Export goals + layout</button>
    </div>
    <div class="dsh-inline-controls">
      <label class="dsh-select-label">Import mode<select class="dsh-select" id="dshTransferMode"><option value="merge"${state.transferMode !== 'restore' ? ' selected' : ''}>Merge goals (local wins conflicts)</option><option value="restore"${state.transferMode === 'restore' ? ' selected' : ''}>Restore goals from file</option></select></label>
      <label class="dsh-check"><input type="checkbox" id="dshTransferLayout"${state.transferRestoreLayout ? ' checked' : ''}> Apply incoming layout (explicit restore opt-in)</label>
      <button type="button" class="dsh-ghost" data-dsh-action="transfer-import">Import transfer</button>
    </div>
    ${confirmButton}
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
  const model = buildProductionToday(appState, analyticsViewOptions());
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

function openDashboardIntroduction() {
  if (state.dialog) return false;
  if (typeof document !== 'undefined') {
    if (document.querySelector('#onboardingOverlay.active, #sexGateOverlay.active, #settingsOverlay.active, #activitiesScreen.active')) return false;
  }
  if (!shouldShowDashboardIntroduction(appState)) return false;
  state.introResolved = false;
  openDialog('A new way to see your training', `
    <div class="dsh-intro">
      <div class="dsh-intro__visual" aria-hidden="true">${activityArt('strength')}</div>
      <div class="dsh-intro__copy">
        <p><strong>OpenHybrid 0.42 includes a New Athlete Dashboard.</strong> It brings your Today decision, Training Brief, readiness, seven-day training strip, History, and nine Analytics areas into one cohesive experience.</p>
        <ul>
          <li><strong>Your existing setup stays on Classic</strong> until you choose — nothing changes automatically.</li>
          <li><strong>Switching is immediate and reversible</strong> in Settings → Appearance → Dashboard experience.</li>
          <li><strong>Nothing is deleted:</strong> programmes, history, workouts, goals and preferences are shared by both dashboards.</li>
          <li>Active workouts and recordings are never interrupted.</li>
        </ul>
        <div class="dsh-actions">
          <button type="button" class="dsh-cta" data-dsh-action="intro-accept">Try the new dashboard</button>
          <button type="button" class="dsh-ghost" data-dsh-action="intro-keep">Keep Classic</button>
        </div>
        <p class="dsh-muted dsh-small">You can dismiss this introduction or switch later in Settings. Your choice is remembered on this device.</p>
      </div>
    </div>
  `, 'What’s new', 'intro');
  return true;
}

async function resolveDashboardIntroduction(intent) {
  const accept = intent === 'intro-accept';
  state.introResolved = true;
  const ok = await commitDashboardUiMutation((dashboard) => {
    dashboard.experience = accept ? 'next' : 'classic';
    dashboard.introduction = accept ? 'accepted' : 'declined';
  });
  if (!ok) {
    state.introResolved = false;
    return;
  }
  closeDialog();
  document.dispatchEvent(new CustomEvent('app:dashboard-experience-changed', { detail: { experience: accept ? 'next' : 'classic' } }));
  showToast(accept ? 'New dashboard enabled — switch back any time in Settings → Appearance' : 'Classic dashboard kept — switch any time in Settings → Appearance');
}

let introCheckScheduled = false;
export function maybeShowDashboardIntroduction() {
  if (state.dialog) return false;
  if (typeof document === 'undefined') return false;
  if (document.querySelector('#dshIntroDialog[open]')) return false;
  return openDashboardIntroduction();
}
function scheduleIntroCheck() {
  if (introCheckScheduled || typeof setTimeout !== 'function') return;
  introCheckScheduled = true;
  setTimeout(() => { introCheckScheduled = false; maybeShowDashboardIntroduction(); }, 280);
}

function handleAction(intent, target) {
  if (intent === 'close-dialog') { closeDialog(); return; }
  if (intent === 'intro-accept' || intent === 'intro-keep') { void resolveDashboardIntroduction(intent); return; }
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
  if (intent === 'open-backgrounds') {
    closeDialog();
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.dataset.action = 'open-settings-page';
    trigger.dataset.context = 'appearance.backgrounds';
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
    const model = buildProductionToday(appState);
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
    const model = buildProductionToday(appState);
    const indicators = JSON.parse(JSON.stringify(model.performance?.config?.indicators || []));
    const entry = indicators.find((item) => item.id === id);
    if (!entry) return;
    entry.hidden = !entry.hidden;
    void saveIndicators(indicators);
    return;
  }
  if (intent === 'indicator-remove') {
    const id = target.dataset.id;
    const model = buildProductionToday(appState);
    const indicators = (model.performance?.config?.indicators || []).filter((item) => item.id !== id).map((item) => ({ ...item }));
    void saveIndicators(indicators);
    return;
  }
  if (intent === 'indicator-add') {
    const select = /** @type {HTMLSelectElement|null} */ (document.getElementById('dshIndicatorKind'));
    const kind = select?.value || '';
    const model = buildProductionToday(appState);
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
    state.transferConfirmRequired = null;
    state.transferError = false;
    openCustomiseDialog();
    return;
  }
  if (intent === 'transfer-import' || intent === 'transfer-confirm-clear') {
    void (async () => {
      const raw = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('dshTransferPayload'))?.value || state.transferPayload || '';
      const mode = /** @type {HTMLSelectElement|null} */ (document.getElementById('dshTransferMode'))?.value === 'restore' ? 'restore' : (state.transferMode === 'restore' ? 'restore' : 'merge');
      const layoutEl = /** @type {HTMLInputElement|null} */ (document.getElementById('dshTransferLayout'));
      const restoreLayout = layoutEl ? layoutEl.checked === true : state.transferRestoreLayout === true;
      state.transferMode = mode;
      state.transferRestoreLayout = restoreLayout;
      const confirmClearGoals = intent === 'transfer-confirm-clear';
      const result = importDashboardTransfer(raw, appState, { mode, restoreLayout, confirmClearGoals });
      if (!result.ok) {
        state.transferConfirmRequired = result.requiresConfirmation || null;
        state.transferStatus = transferFeedbackMessage(result, mode);
        state.transferError = true;
        if (result.requiresConfirmation) state.transferPayload = raw;
        openCustomiseDialog();
        return;
      }
      // Apply and persist atomically; any storage/quota/save failure rolls back.
      const committed = await commitDashboardTransfer(appState, result, { save: () => saveStateToLocalStorage(true) });
      state.transferConfirmRequired = null;
      if (!committed.ok) {
        state.transferError = true;
        state.transferStatus = transferFeedbackMessage(committed, mode);
        openCustomiseDialog();
        return;
      }
      state.transferPayload = raw;
      state.transferError = false;
      state.transferStatus = transferFeedbackMessage(committed, mode);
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
      if (current?.experience === 'next') {
        ui.dashboard = current.introduction ? { experience: 'next', introduction: current.introduction } : { experience: 'next' };
      } else if (current?.introduction) {
        ui.dashboard = { introduction: current.introduction };
      } else delete ui.dashboard;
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
  if (intent === 'pick-area') {
    const opening = target.getAttribute('aria-expanded') !== 'true';
    if (opening) openAreaPicker(target);
    else {
      target.setAttribute('aria-expanded', 'false');
      document.getElementById('dshAreas')?.classList.remove('is-open');
      target.focus({ preventScroll: true });
    }
    return;
  }
  if (intent === 'jump-reports') {
    const links = document.querySelector('#dshAnalyticsRoot .dsh-report-links');
    if (links instanceof HTMLElement) {
      links.scrollIntoView({ block: 'center' });
      links.querySelector('button')?.focus({ preventScroll: true });
    }
    return;
  }
  if (intent === 'open-reports-hub') {
    // Anchored, 180-day and completed-week windows have no equivalent
    // Progress preset. Pass the exact inclusive dates, without saving a preference.
    const { rangeId, start, end } = target.closest('.dsh-analytics').dataset;
    const reportRange = state.anchorOffset === 0 && ['7d', '30d', '3m', '1y', 'all'].includes(rangeId)
      ? { id: rangeId }
      : { id: 'custom', startISO: start, endISO: end };
    document.dispatchEvent(new CustomEvent('app:open-analytics-context', {
      detail: { context: 'hub', legacyHub: true, reportRange },
    }));
    return;
  }
  if (intent === 'area') {
    state.area = DASHBOARD_AREAS.includes(target.dataset.area) ? target.dataset.area : 'overview';
    renderDashboardAnalytics();
    const picker = document.querySelector('.dsh-picker');
    const focusTarget = picker?.getClientRects().length ? picker : document.querySelector('.dsh-area-tab.is-active');
    if (focusTarget instanceof HTMLElement) focusTarget.focus({ preventScroll: true });
    return;
  }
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
  const model = buildProductionAnalytics(appState, { range: state.range });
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

function areaPickerTabs(nav = document.getElementById('dshAreas')) {
  if (!nav) return [];
  return [...nav.querySelectorAll('.dsh-area-tab:not([disabled])')].filter((tab) => tab instanceof HTMLElement);
}

function openAreaPicker(picker, focusMode = 'current') {
  if (!(picker instanceof HTMLElement)) return;
  picker.setAttribute('aria-expanded', 'true');
  const nav = document.getElementById('dshAreas');
  nav?.classList.add('is-open');
  const tabs = areaPickerTabs(nav);
  const target = focusMode === 'last'
    ? tabs[tabs.length - 1]
    : (nav?.querySelector('.dsh-area-tab[aria-current="page"], .dsh-area-tab.is-active') || tabs[0]);
  if (target instanceof HTMLElement) target.focus({ preventScroll: true });
}

function closeAreaPicker(restoreFocus = false) {
  const picker = document.querySelector('.dsh-picker[aria-expanded="true"]');
  if (!(picker instanceof HTMLElement)) return;
  picker.setAttribute('aria-expanded', 'false');
  document.getElementById('dshAreas')?.classList.remove('is-open');
  if (restoreFocus) picker.focus({ preventScroll: true });
}

function onDocumentClick(event) {
  if (event.target instanceof Element && !event.target.closest('.dsh-picker, #dshAreas')) closeAreaPicker();
  const target = event.target instanceof Element ? event.target.closest('[data-dsh-action]') : null;
  if (target) {
    const intents = target.getAttribute('data-dsh-action') || '';
    const introIntent = intents === 'intro-accept' || intents === 'intro-keep' || (intents === 'close-dialog' && state.dialogKind === 'intro');
    if (!isNextDashboard(appState) && !introIntent) return;
    if (intents === 'apply-custom-range') { applyCustomRange(); return; }
    handleAction(intents, /** @type {HTMLElement} */ (target));
    return;
  }
  if (!isNextDashboard(appState)) return;
  const dayTarget = event.target instanceof Element ? event.target.closest('.dsh [data-dsh-action]') : null;
  if (dayTarget) return;
  if (event.target instanceof Element && event.target.matches('.dsh-day') && event.target.hasAttribute('data-date')) openDayDialog(/** @type {HTMLElement} */ (event.target).dataset.date || '');
}
function onChange(event) {
  if (!isNextDashboard(appState)) return;
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const kind = target.getAttribute('data-dsh-change');
  if (kind === 'exercise') { state.exercise = target.value; state.strengthRepTarget = ''; state.strengthMetric = ''; state.strengthGoalId = null; state.area = 'strength'; renderDashboardAnalytics(); }
  if (kind === 'strength-reps') { state.strengthRepTarget = target.value || ''; renderDashboardAnalytics(); }
  if (kind === 'strength-metric') { state.strengthMetric = target.value || ''; state.area = 'strength'; renderDashboardAnalytics(); }
  if (kind === 'strength-goal') { state.strengthGoalId = target.value === 'none' ? 'none' : (target.value || null); state.strengthMetric = ''; state.strengthRepTarget = ''; state.area = 'strength'; renderDashboardAnalytics(); }
  if (kind === 'recovery-metric') { state.recoveryMetric = target.value; state.area = 'recovery'; renderDashboardAnalytics(); }
  if (kind === 'range-weeks') {
    if (target.value) { state.range = target.value; state.anchorOffset = 0; renderDashboardAnalytics(); }
    else if (state.range !== '30d') { state.range = '30d'; state.anchorOffset = 0; renderDashboardAnalytics(); }
  }
  if (kind === 'indicator-lift' || kind === 'indicator-goal') {
    const id = target.getAttribute('data-id') || '';
    const model = buildProductionToday(appState);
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
  document.addEventListener('keydown', (event) => {
    const nav = document.getElementById('dshAreas');
    const active = document.activeElement;
    if (event.key === 'Escape' && nav?.classList.contains('is-open') && nav.getClientRects().length) {
      event.preventDefault();
      event.stopPropagation();
      closeAreaPicker(true);
      return;
    }
    if (!(active instanceof HTMLElement)) return;
    if (active.classList.contains('dsh-picker')) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openAreaPicker(active, event.key === 'ArrowUp' ? 'last' : 'current');
      }
      return;
    }
    if (!active.classList.contains('dsh-area-tab') || !nav?.contains(active)) return;
    const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const tabs = areaPickerTabs(nav);
    const currentIndex = tabs.indexOf(active);
    if (currentIndex < 0 || !tabs.length) return;
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      tabs[event.key === 'Home' ? 0 : tabs.length - 1].focus({ preventScroll: true });
      return;
    }
    const columns = Math.max(1, (getComputedStyle(nav).gridTemplateColumns || '').trim().split(/\s+/).filter(Boolean).length);
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowDown' ? columns : -columns;
    const nextIndex = Math.min(tabs.length - 1, Math.max(0, currentIndex + delta));
    event.preventDefault();
    if (nextIndex !== currentIndex) tabs[nextIndex].focus({ preventScroll: true });
  }, true);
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
    const active = /** @type {HTMLElement|null} */ (document.querySelector('.view-container.active'));
    if (active?.id === 'view-home') renderDashboardHome();
    else if (active?.id === 'view-analytics' && active.dataset.dshNext !== 'legacy') renderDashboardAnalytics();
  });
  document.addEventListener('appearance:background-status', () => {
    if (!isNextDashboard(appState)) return;
    const active = /** @type {HTMLElement|null} */ (document.querySelector('.view-container.active'));
    if (active?.id === 'view-home') renderDashboardHome();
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
  if (typeof window !== 'undefined') {
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!isNextDashboard(appState)) return;
        const active = /** @type {HTMLElement|null} */ (document.querySelector('.view-container.active'));
        if (active?.id === 'view-analytics' && active.dataset.dshNext === '1') {
          state.measuredChartWidth = null;
          renderDashboardAnalytics();
        }
      }, 160);
    });
  }
}

export { DASHBOARD_AREAS };
