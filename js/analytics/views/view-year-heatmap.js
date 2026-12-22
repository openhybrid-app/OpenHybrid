// @ts-check
// =============================================================================
// YEAR HEATMAP — presenter for G4 (js/analytics/year-heatmap.js)
//
// Progress 2.0 pairs a compact twelve-month activity strip (the annual shape)
// with quarter tabs over the exact, tappable month grids (the evidence). Every
// past day remains a real History button; future days are inert; a day with
// training but no recorded time is logged-but-unmeasured, never invented.
// =============================================================================
import { esc } from './screen-kit.js';
import { buildYearHeatmap, formatMinutes } from '../year-heatmap.js';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A fixed English date label — never the device locale, so tests are stable. */
function longDayLabel(dateISO) {
  const [year, month, day] = String(dateISO).split('-').map(Number);
  if (!year || !month || !day) return dateISO;
  const weekday = WEEKDAY_LONG[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday} ${day} ${MONTH_NAMES[month - 1]} ${year}`;
}

/** What a day's button says. Minutes are a measurement, never an estimate. */
function dayLabel(cell) {
  const day = longDayLabel(cell.date);
  if (!cell.sessions) return `${day}: no training recorded`;
  const sessions = `${cell.sessions} session${cell.sessions === 1 ? '' : 's'}`;
  if (cell.measured) return `${day}: ${Math.round(cell.minutes)} minutes trained, ${sessions}`;
  return `${day}: training logged, no time recorded, ${sessions}`;
}

function dateKeyUTC(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateKey(dateISO) {
  const [year, month, day] = String(dateISO || '').split('-').map(Number);
  return Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)
    ? { year, month, day } : null;
}

function addDayKey(dateISO, days) {
  const parsed = parseDateKey(dateISO);
  if (!parsed) return dateISO;
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days));
  return dateKeyUTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function weekdayMondayIndex(dateISO, sundayFirst) {
  const parsed = parseDateKey(dateISO);
  if (!parsed) return 0;
  const dow = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
  return sundayFirst ? dow : (dow + 6) % 7;
}

/** Build the compact 53-week annual strip from the model's month cells. */
function annualStrip(model) {
  const sundayFirst = model.weekStartDay === 'sun';
  const cellsByDate = new Map();
  for (const month of model.months) {
    for (const cell of month.cells) {
      if (cell?.date) cellsByDate.set(cell.date, cell);
    }
  }
  const start = model.startISO;
  const end = model.endISO;
  const firstWeekStart = addDayKey(start, -weekdayMondayIndex(start, sundayFirst));
  const weekStarts = [];
  for (let cursor = firstWeekStart; cursor <= end && weekStarts.length < 55; cursor = addDayKey(cursor, 7)) {
    weekStarts.push(cursor);
  }
  const activeDates = [...cellsByDate.values()]
    .filter((cell) => !cell.future && cell.sessions > 0)
    .map((cell) => cell.date)
    .sort();
  const activeWeeks = new Set(activeDates.map((date) => {
    const offset = weekdayMondayIndex(date, sundayFirst);
    return addDayKey(date, -offset);
  })).size;
  let longestStreak = 0;
  let run = 0;
  let lastDate = null;
  for (const date of activeDates) {
    if (lastDate && addDayKey(lastDate, 1) === date) run += 1;
    else run = 1;
    if (run > longestStreak) longestStreak = run;
    lastDate = date;
  }

  const columns = weekStarts.map((weekStart) => {
    const cells = [];
    for (let row = 0; row < 7; row += 1) {
      const date = addDayKey(weekStart, row);
      if (date < start || date > end) {
        cells.push('<span class="pg-year__strip-pad" aria-hidden="true"></span>');
        continue;
      }
      const cell = cellsByDate.get(date);
      if (!cell) {
        cells.push('<span class="pg-year__strip-pad" aria-hidden="true"></span>');
        continue;
      }
      const classes = [
        'pg-year__strip-cell',
        `pg-year__cell--l${cell.level}`,
        cell.sessions ? 'is-logged' : '',
        cell.measured ? 'is-measured' : '',
        cell.future ? 'is-future' : '',
      ].filter(Boolean).join(' ');
      cells.push(`<span class="${classes}" aria-hidden="true"></span>`);
    }
    return `<span class="pg-year__strip-week">${cells.join('')}</span>`;
  }).join('');

  const labels = model.months
    .map((month, index) => ({ label: month.short, index }))
    .filter((entry) => entry.index % 2 === 0)
    .map((entry) => `<span>${esc(entry.label)}</span>`).join('');

  return {
    html: `<div class="pg-year__strip" role="img" aria-label="${esc(`Annual activity shape: ${model.activeDays} active day${model.activeDays === 1 ? '' : 's'} across ${activeWeeks} week${activeWeeks === 1 ? '' : 's'} from ${model.rangeLabel}. Select a day in the month grids below for details.`)}">
        <div class="pg-year__strip-labels" aria-hidden="true">${labels}</div>
        <div class="pg-year__strip-grid" style="--pg-year-weeks:${weekStarts.length}">${columns}</div>
      </div>`,
    activeWeeks,
    longestStreak,
  };
}

/** @param {any} model */
export function yearHeatmapHTML(model) {
  if (!model || !Array.isArray(model.months) || !model.months.length) return '';
  const days = model.activeDays || 0;
  const total = model.totalMinutes
    ? `${formatMinutes(model.totalMinutes)} trained`
    : 'No measured training time';
  const summary = `${total} · ${days} day${days === 1 ? '' : 's'}`;
  const strip = annualStrip(model);
  const unmeasured = model.unmeasuredDays
    ? `<p class="pg-year__note">${model.unmeasuredDays} training day${model.unmeasuredDays === 1 ? '' : 's'} logged without a recorded time.</p>`
    : '';

  // Four consecutive three-month groups. Every month stays in the DOM; tabs
  // only hide inactive groups so the page remains one screen tall.
  const groups = [];
  for (let index = 0; index < model.months.length; index += 3) {
    groups.push(model.months.slice(index, index + 3));
  }
  let activeGroup = groups.length - 1;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    if (groups[index].some((month) => month.cells.some((cell) => cell && cell.sessions > 0))) {
      activeGroup = index;
      break;
    }
  }
  const groupLabels = groups.map((months) => `${months[0].short}–${months[months.length - 1].short}`);
  const tabs = groups.length > 1 ? `<div class="pg-year__tabs" role="group" aria-label="Calendar months">
      ${groups.map((_, index) => `<button type="button" class="pg-year__tab${index === activeGroup ? ' is-selected' : ''}" data-pg-year-group="${index}" aria-pressed="${index === activeGroup ? 'true' : 'false'}">${esc(groupLabels[index])}</button>`).join('')}
    </div>` : '';

  const months = groups.map((group, groupIndex) => group.map((month) => {
    const cells = month.cells.map((cell) => {
      if (!cell) return '<span class="pg-year__pad" aria-hidden="true"></span>';
      if (cell.future) return `<span class="pg-year__cell pg-year__cell--future" aria-hidden="true"><span class="pg-year__num">${cell.day}</span></span>`;
      const classes = [
        'pg-year__cell',
        `pg-year__cell--l${cell.level}`,
        cell.sessions ? 'pg-year__cell--logged' : '',
        cell.measured ? 'pg-year__cell--measured' : '',
      ].filter(Boolean).join(' ');
      return `<button type="button" class="${classes}" data-action="open-activities-day" data-date="${esc(cell.date)}"
        aria-label="${esc(dayLabel(cell))}"><span class="pg-year__num">${cell.day}</span></button>`;
    }).join('');
    return `<section class="pg-year__month" data-pg-year-month="${esc(month.key)}" data-pg-year-group-of="${groupIndex}"${groupIndex === activeGroup ? '' : ' hidden'} aria-label="${esc(month.label)}">
      <h3 class="pg-year__month-name">${esc(month.label)}</h3>
      <div class="pg-year__dow" aria-hidden="true">${model.dayLabels.map((label) => `<span>${esc(label.slice(0, 1))}</span>`).join('')}</div>
      <div class="pg-year__grid">${cells}</div>
    </section>`;
  }).join('')).join('');

  return `<section class="pg-year" aria-label="Training calendar, last twelve months">
    <div class="pg-year__head">
      <div>
        <p class="pg-year__range">${esc(model.rangeLabel)}</p>
        <p class="pg-year__total">${esc(summary)}</p>
      </div>
      <dl class="pg-year__facts">
        <div><dt>Active weeks</dt><dd>${strip.activeWeeks}</dd></div>
        <div><dt>Longest streak</dt><dd>${strip.longestStreak} day${strip.longestStreak === 1 ? '' : 's'}</dd></div>
      </dl>
    </div>
    ${strip.html}
    ${tabs}
    <div class="pg-year__months">${months}</div>
    <div class="pg-year__legend">
      <span class="pg-year__less">Less</span>
      ${[1, 2, 3, 4].map((level) => `<span class="pg-year__swatch pg-year__cell--l${level}" aria-hidden="true"></span>`).join('')}
      <span class="pg-year__less">More</span>
      <span class="pg-year__legend-note">Shaded by time trained. Tap a day to open its History.</span>
    </div>
    ${unmeasured}
  </section>`;
}

/**
 * Mount into Review → Year. A failure here must never blank the rest of the
 * tab, so the caller keeps its own try/catch around this call.
 * @param {any} state
 */
export function renderYearHeatmap(state) {
  const container = document.getElementById('yearHeatmapContainer');
  if (!container) return false;
  const model = buildYearHeatmap(state);
  container.innerHTML = model.hasData
    ? `<h2 class="section-header mt-2">Year at a glance</h2>${yearHeatmapHTML(model)}`
    : '';
  container.hidden = !model.hasData;
  if (model.hasData) {
    container.querySelectorAll('[data-pg-year-group]').forEach((button) => {
      button.addEventListener('click', () => {
        const index = button.getAttribute('data-pg-year-group') || '0';
        container.querySelectorAll('[data-pg-year-group]').forEach((other) => {
          const active = other === button;
          other.classList.toggle('is-selected', active);
          other.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        container.querySelectorAll('[data-pg-year-group-of]').forEach((month) => {
          if (month instanceof HTMLElement) month.hidden = month.getAttribute('data-pg-year-group-of') !== index;
        });
      });
    });
  }
  return model.hasData;
}
