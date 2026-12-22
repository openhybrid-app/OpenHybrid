// @ts-check
// =============================================================================
// PROGRESS SHARE CARD (js/analytics/share-card.js)
//
// One canvas summary of the visible bands, drawn from the SAME models the bands
// render, so a shared image can never disagree with the screen it came from.
//
// Deliberately a summary rather than eight chart renderers: `shareImageCanvas`
// takes a finished canvas, and re-drawing each chart for an image would be a
// second implementation of every band. The card states each band's headline.
// =============================================================================
import { plural } from '../util.js';
import { shareImageCanvas } from '../brain/pr-share.js';
import { formatVolume, weightUnitOf } from './utils.js';
import { formatRunDistance } from '../workout/run-units.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';

const W = 1080;
const H = 1350; // portrait 4:5, the shape social feeds crop least

// Canvas cannot inherit the CSS stack, so the share card names it explicitly.
const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
// Share images are always painted in the OpenHybrid dark card palette. These
// constants live here once (the canvas cannot inherit CSS custom properties).
const CARD_BG = '#020408';
const CARD_ACCENT = '#22d3ee';
const CARD_TEXT = '#f8fafc';
const CARD_MUTED = '#94a3b8';
const CARD_ROW = 'rgba(255,255,255,0.05)';
const CARD_DIM = '#475569';

const LABEL = {
  pulse: 'This week', balance: 'Training mix', muscles: 'Muscle volume',
  exercises: 'Main exercises', endurance: 'Endurance', body: 'Body', fasting: 'Fasting',
};

/**
 * Bands that deliberately never appear on the range share card.
 *
 * `reviews` is a row of destinations, not a measurement. `readiness` is a TODAY
 * reading: putting it in an image titled with a 30D/3M range would mix time
 * scopes in one picture. The guard test fails if a new band is neither mapped
 * here nor given a row, so a band cannot be silently omitted.
 */
export const NO_SHARE_BANDS = Object.freeze(new Set(['reviews', 'readiness']));

/**
 * Rows for the Progress share card, derived from the SAME dashboard models the
 * hub renders. One row per measured band, no re-derivation.
 *
 * @param {{ bands?: Array<{ id: string, model?: any }> }} dashboard
 * @param {any} state
 */
export function progressShareRows(dashboard, state) {
  /** @type {Array<{ bandId: string, value: string, note: string }>} */
  const rows = [];
  const distanceUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  for (const band of dashboard?.bands || []) {
    if (!band || NO_SHARE_BANDS.has(band.id)) continue;
    const model = band.model || {};
    // A band with nothing in this range renders an honest empty state, but it
    // has no number to share. "undefined %" in a shared image is fabricated.
    if (!model.hasData) continue;
    if (band.id === 'pulse') {
      rows.push({ bandId: 'pulse', value: `${model.sessions || 0} ${plural(model.sessions || 0, 'session')}`, note: `${model.streakWeeks || 0}-week streak` });
    } else if (band.id === 'balance') {
      rows.push({ bandId: 'balance', value: `${model.strengthSharePct}% strength`, note: `${model.enduranceSharePct}% endurance` });
    } else if (band.id === 'muscles') {
      rows.push({ bandId: 'muscles', value: `${model.totalSets} ${plural(model.totalSets, 'set')}`, note: `${model.muscles?.length || 0} ${plural(model.muscles?.length || 0, 'muscle')}` });
    } else if (band.id === 'exercises') {
      const first = model.rows?.[0];
      rows.push({
        bandId: 'exercises',
        value: `${model.rows?.length || 0} exercises`,
        note: first ? `${first.lift}${first.setupLabel ? ` · ${first.setupLabel}` : ''}` : '',
      });
    } else if (band.id === 'endurance') {
      rows.push({
        bandId: 'endurance',
        value: `${formatRunDistance(model.runKm, distanceUnit)} run`,
        note: `${model.runs} ${plural(model.runs, 'run')}`,
      });
    } else if (band.id === 'body') {
      // The band model stores kilograms; an image the athlete shares must not
      // print 102.06 kg beside an "lb" label.
      const display = (kg) => (kg == null ? null : (fromCanonicalWeight(kg, model.unit) ?? 0));
      const latest = display(model.weight?.latest);
      const change = display(model.weight?.change);
      rows.push({
        bandId: 'body',
        value: latest == null ? '—' : `${latest.toFixed(1)} ${model.unit}`,
        note: change == null ? '' : `${change > 0 ? '+' : ''}${change.toFixed(1)} ${model.unit}`,
      });
    } else if (band.id === 'fasting') {
      rows.push({ bandId: 'fasting', value: `${model.averageHours} h average`, note: `${model.adherencePct}% met goal` });
    }
  }
  return rows;
}

/**
 * @param {{ bandId?: string, label?: string, value: string, note?: string }[]} rows
 * @param {{ title?: string, subtitle?: string, now?: Date, unit?: string }} [options]
 * @returns {HTMLCanvasElement}
 */
export function drawProgressCard(rows, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = CARD_BG;
  ctx.fillRect(0, 0, W, H);
  // Brand accent rail and a quiet header rule make the card feel designed
  // without adding a second palette.
  ctx.fillStyle = CARD_ACCENT;
  ctx.fillRect(64, 56, 64, 6);
  ctx.fillStyle = CARD_ROW;
  ctx.fillRect(64, 300, W - 128, 2);

  const items = (rows || []).filter((row) => row && row.value).slice(0, 7);

  ctx.fillStyle = CARD_ACCENT;
  ctx.font = `800 26px ${FONT_STACK}`;
  ctx.fillText('OPENHYBRID · PROGRESS', 64, 108);

  ctx.fillStyle = CARD_TEXT;
  ctx.font = `800 76px ${FONT_STACK}`;
  ctx.fillText(options.title || 'Your training', 64, 194);

  if (options.subtitle) {
    ctx.fillStyle = CARD_MUTED;
    ctx.font = `600 30px ${FONT_STACK}`;
    ctx.fillText(options.subtitle, 64, 246);
  }

  let y = 362;
  for (const row of items) {
    ctx.fillStyle = CARD_ROW;
    ctx.fillRect(64, y - 46, W - 128, 122);
    ctx.fillStyle = CARD_ACCENT;
    ctx.fillRect(64, y - 46, 5, 122);

    ctx.fillStyle = CARD_MUTED;
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(String(row.label || LABEL[row.bandId] || row.bandId || '').toUpperCase(), 96, y - 6);

    ctx.fillStyle = CARD_TEXT;
    ctx.font = `800 46px ${FONT_STACK}`;
    ctx.fillText(String(row.value), 96, y + 46);

    if (row.note) {
      ctx.fillStyle = CARD_MUTED;
      ctx.font = `600 24px ${FONT_STACK}`;
      const width = ctx.measureText(String(row.note)).width;
      ctx.fillText(String(row.note), W - 96 - width, y + 46);
    }
    y += 138;
  }

  ctx.fillStyle = CARD_DIM;
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText('Logged locally · no account, no sync', 64, H - 60);

  return canvas;
}

/**
 * Draw an exercise-performance chart share card. Values arrive already in the
 * athlete's display unit from `buildExerciseDetailModel`; this function only
 * paints the model it is handed.
 * @param {any} model
 * @param {{ name?: string, rangeLabel?: string, setupLabel?: string }} [options]
 * @returns {HTMLCanvasElement}
 */
export function drawExerciseProgressCard(model, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const name = options.name || model?.name || 'Exercise';
  const points = Array.isArray(model?.series) ? model.series : [];
  const accent = CARD_ACCENT;
  const text = CARD_TEXT;
  const muted = CARD_MUTED;

  ctx.fillStyle = CARD_BG;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = accent;
  ctx.fillRect(64, 56, 64, 6);

  ctx.fillStyle = accent;
  ctx.font = `800 26px ${FONT_STACK}`;
  ctx.fillText('OPENHYBRID · EXERCISE PROGRESS', 64, 108);

  ctx.fillStyle = text;
  ctx.font = `800 68px ${FONT_STACK}`;
  const title = String(name).length > 30 ? `${String(name).slice(0, 29)}…` : String(name);
  ctx.fillText(title, 64, 192);

  const subtitle = [
    options.rangeLabel,
    options.setupLabel ? `Setup · ${options.setupLabel}` : '',
  ].filter(Boolean).join(' · ');
  if (subtitle) {
    ctx.fillStyle = muted;
    ctx.font = `600 28px ${FONT_STACK}`;
    ctx.fillText(subtitle, 64, 240);
  }

  if (model?.latest) {
    ctx.fillStyle = muted;
    ctx.font = `800 24px ${FONT_STACK}`;
    ctx.fillText(`LATEST · ${String(model.latest.dateLabel || '').toUpperCase()}`, 64, 318);
    ctx.fillStyle = text;
    ctx.font = `800 72px ${FONT_STACK}`;
    ctx.fillText(String(model.latest.top?.text || '—'), 64, 394);
    ctx.fillStyle = muted;
    ctx.font = `600 28px ${FONT_STACK}`;
    const change = model.change ? `${model.change.text} · ${model.latest.sets} working sets` : `${model.latest.sets} working sets`;
    ctx.fillText(change, 64, 440);
  }

  // Chart card.
  ctx.fillStyle = CARD_ROW;
  ctx.fillRect(64, 502, W - 128, 500);
  ctx.fillStyle = accent;
  ctx.fillRect(64, 502, 5, 500);

  ctx.fillStyle = muted;
  ctx.font = `800 24px ${FONT_STACK}`;
  ctx.fillText('PERFORMANCE TREND', 96, 552);

  if (points.length) {
    const values = points.map((point) => Number(point.value) || 0);
    const max = Math.max(...values, 1);
    const min = Math.min(...values, max);
    const top = max + (max - min || max * 0.1) * 0.12;
    const bottom = Math.max(0, min - (max - min || max * 0.1) * 0.18);
    const left = 112;
    const right = W - 112;
    const topY = 604;
    const bottomY = 904;
    const toX = (index) => left + (points.length === 1 ? (right - left) / 2 : (index / (points.length - 1)) * (right - left));
    const toY = (value) => bottomY - ((value - bottom) / ((top - bottom) || 1)) * (bottomY - topY);

    ctx.strokeStyle = CARD_ROW;
    ctx.lineWidth = 2;
    for (const fraction of [0, 0.5, 1]) {
      const gy = bottomY - fraction * (bottomY - topY);
      ctx.beginPath();
      ctx.moveTo(left, gy);
      ctx.lineTo(right, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = toX(index);
      const y = toY(Number(point.value) || 0);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    points.forEach((point, index) => {
      const x = toX(index);
      const y = toY(Number(point.value) || 0);
      ctx.fillStyle = point.isPr ? CARD_TEXT : accent;
      ctx.beginPath();
      ctx.arc(x, y, point.isPr ? 10 : 7, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = muted;
    ctx.font = `600 22px ${FONT_STACK}`;
    ctx.fillText(String(points[0].dateLabel || ''), left, 950);
    ctx.fillText(String(points[points.length - 1].dateLabel || ''), right - 150, 950);
  } else {
    ctx.fillStyle = muted;
    ctx.font = `600 28px ${FONT_STACK}`;
    ctx.fillText('No sessions in this range.', 96, 720);
  }

  const exerciseVolume = Number(model?.totals?.volume) > 0
    ? `${Math.round(Number(model.totals.volume)).toLocaleString('en-AU')} ${model?.unit === 'lbs' ? 'lbs' : 'kg'}`
    : '—';
  const stats = [
    ['SESSIONS', String(model?.totals?.sessions ?? 0)],
    ['BEST SET', String(model?.bestText || '—')],
    ['TOTAL VOLUME', exerciseVolume],
    ['EST. PRs', String(model?.prCount ?? 0)],
  ];
  stats.forEach(([label, value], index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = 64 + col * 500;
    const y = 1074 + row * 110;
    ctx.fillStyle = muted;
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillText(label, x, y);
    ctx.fillStyle = text;
    ctx.font = `700 38px ${FONT_STACK}`;
    ctx.fillText(String(value), x, y + 46);
  });

  ctx.fillStyle = CARD_DIM;
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText('Logged locally · no account, no sync', 64, H - 60);
  return canvas;
}

/**
 * Share one exercise's performance chart as a privacy-conscious PNG.
 * @param {any} model
 * @param {{ name?: string, rangeLabel?: string, setupLabel?: string, toast?: (message: string) => void }} [options]
 */
export function shareExerciseProgress(model, options = {}) {
  const canvas = drawExerciseProgressCard(model, options);
  const slug = String(options.name || model?.name || 'exercise').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'exercise';
  const caption = model?.latest
    ? `My ${options.name || model?.name || 'exercise'} progress on openHybrid: ${model.latest.top.text}${model.change ? `, ${model.change.text}` : ''}.`
    : `My exercise progress on openHybrid.`;
  return shareImageCanvas(canvas, {
    filename: `openhybrid-exercise-${slug}.png`,
    title: `${options.name || model?.name || 'Exercise'} progress`,
    caption,
    toast: options.toast || (() => {}),
    savedMessage: 'Exercise card saved',
  });
}

/**
 * @param {Array<{ bandId: string, value: string, note?: string }>} rows
 * @param {{ title?: string, subtitle?: string, toast?: (message: string) => void }} [options]
 */
export function shareProgressCard(rows, options = {}) {
  const canvas = drawProgressCard(rows, options);
  return shareImageCanvas(canvas, {
    filename: 'openhybrid-progress.png',
    title: options.title || 'My training progress',
    caption: options.subtitle || '',
    toast: options.toast || (() => {}),
    savedMessage: 'Progress card saved',
  });
}

const KM_TO_MI = 0.621371;
const round1 = (value) => Math.round(value * 10) / 10;

/** Distance in the athlete's unit, one decimal — the same reading as the views. */
function shareDistance(distanceKm, unit) {
  return unit === 'mi'
    ? `${round1((Number(distanceKm) || 0) * KM_TO_MI)} mi`
    : `${round1(Number(distanceKm) || 0)} km`;
}

/**
 * Rows for the Training Report card. Every value is a figure the report screen
 * already shows; the card is a summary, not a second calculation.
 * @param {any} report
 * @param {any} state
 */
export function monthlyReportShareRows(report, state) {
  const unit = weightUnitOf(state);
  const distUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const scoreNote = report.hybridScore.delta == null
    ? ''
    : `${report.hybridScore.delta > 0 ? '+' : ''}${report.hybridScore.delta} vs ${report.window.comparisonLabel || 'prior window'}`;
  return [
    { label: 'Sessions', value: String(report.totals.sessions), note: `${report.totals.activeDays} active day${report.totals.activeDays === 1 ? '' : 's'}` },
    { label: 'Lifted', value: formatVolume(report.totals.volume, unit), note: report.window.label },
    { label: 'Run', value: shareDistance(report.totals.distanceKm, distUnit), note: report.window.comparisonLabel ? `vs ${report.window.comparisonLabel}` : '' },
    { label: 'Avg score', value: report.hybridScore.avg == null ? '—' : String(report.hybridScore.avg), note: scoreNote },
    { label: 'Fitness', value: `CTL ${report.fitness.ctl}`, note: report.fitness.trend },
  ];
}

/**
 * Rows for the Year in Review card. Sessions, volume, distance, sets and PRs are
 * the same annual totals the view prints; the best month is the same model row.
 * @param {any} review
 * @param {any} state
 */
export function yearReviewShareRows(review, state) {
  const unit = weightUnitOf(state);
  const distUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const best = review.bestMonth;
  return [
    { label: 'Sessions', value: String(review.totals.sessions), note: review.rangeLabel },
    { label: 'Lifted', value: formatVolume(review.totals.volumeKg, unit), note: `${review.totals.activeDays} active day${review.totals.activeDays === 1 ? '' : 's'}` },
    { label: 'Run', value: shareDistance(review.totals.distanceKm, distUnit), note: `longest training streak ${review.totals.longestStreak} day${review.totals.longestStreak === 1 ? '' : 's'}` },
    { label: 'Working sets', value: String(review.totals.workingSets), note: `${review.totals.activeMonths} active month${review.totals.activeMonths === 1 ? '' : 's'}` },
    { label: 'e1RM PRs', value: String(review.totals.prCount), note: 'est. 1RM records' },
    { label: 'Most trained', value: best ? best.label : '—', note: best ? `${best.sessions} session${best.sessions === 1 ? '' : 's'} · ${formatVolume(best.volumeKg, unit)}` : '' },
  ];
}

/**
 * Rows for the Week in Review card. Adherence and the coaching action exist
 * only for the live week (the model omits them for a historical selection), so
 * the card omits them too rather than inventing a comparison.
 * @param {any} review
 * @param {any} state
 */
export function weeklyReviewShareRows(review, state) {
  const unit = weightUnitOf(state);
  const distUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const rows = [
    { label: 'Sessions', value: String(review.totals.sessions), note: review.label },
    { label: 'Lifted', value: formatVolume(review.totals.volume, unit), note: `${review.totals.sets} working set${review.totals.sets === 1 ? '' : 's'}` },
    { label: 'Run', value: shareDistance(review.totals.distanceKm, distUnit), note: review.isCurrentWeek ? 'this calendar week' : review.label },
    { label: 'e1RM PR lifts', value: String(review.totals.prCount), note: '' },
  ];
  if (review.consistency?.total != null) {
    rows.push({
      label: 'Planned days logged',
      value: `${review.consistency.pct}%`,
      note: `${review.consistency.done} of ${review.consistency.total} planned ${review.consistency.total === 1 ? 'day' : 'days'}`,
    });
  }
  if (review.coaching) {
    rows.push({
      label: 'One thing to review',
      value: review.coaching.action,
      note: review.coaching.evidence,
    });
  }
  return rows;
}

/**
 * The one image-share entry point for report-style cards. It uses the same
 * canvas and `shareImageCanvas` path as Progress and PR cards.
 * @param {Array<{ label: string, value: string, note?: string }>} rows
 * @param {{ title?: string, subtitle?: string, filename?: string, caption?: string,
 *   toast?: (message: string) => void, savedMessage?: string }} [options]
 */
export function shareSummaryCard(rows, options = {}) {
  const canvas = drawProgressCard(rows, { title: options.title, subtitle: options.subtitle });
  return shareImageCanvas(canvas, {
    filename: options.filename || 'openhybrid-summary.png',
    title: options.title || 'Training summary',
    caption: options.caption || options.subtitle || '',
    toast: options.toast || (() => {}),
    savedMessage: options.savedMessage || 'Card saved',
  });
}
