// @ts-check
// =============================================================================
// MUSCLES BAND (js/analytics/views/view-muscles.js)
//
// "Is the volume where I need it?" — one stacked chart over the selected window,
// a legend, and the body map. The exact per-muscle rows and tables live in the
// band detail (PG9): the overview answers, the detail proves.
//
// Colour carries GROUP and lightness carries the muscle within it, because 19
// distinguishable hues do not exist on a 390px screen. Six groups are the
// vocabulary the app already browses with.
// =============================================================================
import { plural } from '../../util.js';
import { band, legend, stateBlock } from './band-kit.js';
import { zoneLabel } from '../calculations/volume-landmarks.js';
import { progressDetailFor } from '../progress-sections.js';
import { esc } from './screen-kit.js';

/**
 * Colour carries the GROUP; a SHADE within it carries the muscle.
 *
 * A single hue per group made Quads, Hamstrings and Glutes identical — in the
 * chart their segments were indistinguishable, and in the legend three rows
 * showed the same swatch and read like duplicated entries. The shades are
 * explicit hex rather than `color-mix`, so they render identically on every
 * Android WebView this app supports.
 */
const GROUP_SHADES = Object.freeze({
  chest: ['#22d3ee', '#67e8f9', '#0e7490'],
  back: ['#3b82f6', '#60a5fa', '#93c5fd', '#1d4ed8'],
  shoulders: ['#8b5cf6', '#a78bfa', '#c4b5fd', '#6d28d9'],
  arms: ['#10b981', '#34d399', '#6ee7b7', '#047857'],
  legs: ['#f59e0b', '#fbbf24', '#fcd34d', '#d97706', '#b45309'],
  core: ['#ff6b00', '#fb923c'],
});
const OTHER_COLOR = 'rgba(148,163,184,0.45)';

/**
 * Stable colour per muscle: its group hue, shaded by its rank within that group
 * so two muscles are never drawn in the same colour.
 * @param {Array<{ key: string, group: string }>} muscles ordered by sets
 */
function colourMapFor(muscles) {
  /** @type {Map<string, string>} */
  const colours = new Map();
  /** @type {Record<string, number>} */
  const seen = {};
  for (const muscle of muscles) {
    const shades = GROUP_SHADES[muscle.group] || ['var(--text-secondary)'];
    const index = seen[muscle.group] || 0;
    colours.set(muscle.key, shades[index % shades.length]);
    seen[muscle.group] = index + 1;
  }
  return colours;
}

const MAX_SERIES = 6;

const GROUPING_OPTIONS = Object.freeze([
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
]);

function groupingBar(active) {
  return `<div class="pg-segment" role="group" aria-label="Group by">${GROUPING_OPTIONS.map((option) => `
    <button type="button" class="pg-segment__chip${option.id === active ? ' is-selected' : ''}"
      data-pg-grouping="${esc(option.id)}" aria-pressed="${option.id === active ? 'true' : 'false'}">${esc(option.label)}</button>`).join('')}</div>`;
}

/** One muscle's history, or all muscles when `selected` is 'all'. */
function muscleBar(model, selected) {
  if (!Array.isArray(model.muscles) || model.muscles.length < 2) return '';
  const options = [
    { key: 'all', label: 'All muscles' },
    ...model.muscles.map((muscle) => ({ key: muscle.key, label: muscle.label })),
  ];
  return `<label class="pg-muscle-pick">
    <span>Muscle</span>
    <select class="pg-muscle-select" data-pg-muscle aria-label="Muscle focus">
      ${options.map((option) => `<option value="${esc(option.key)}"${option.key === selected ? ' selected' : ''}>${esc(option.label)}</option>`).join('')}
    </select>
  </label>`;
}

/** @param {number} value */
const round1 = (value) => Math.round(value * 10) / 10;

/** One decimal maximum, grouped, so hub and detail state the same total. */
function creditText(value) {
  const number = Number(value) || 0;
  return number.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

/**
 * The charted series: the biggest muscles individually, everything else
 * aggregated into one muted "Other" so the legend can never exceed six entries.
 * A selected muscle is the WHOLE chart, because the question has changed from
 * "where is the volume?" to "what is this muscle doing?".
 * @param {any[]} muscles
 * @param {Map<string, string>} colours
 * @param {string} selected
 */
function seriesFor(muscles, colours, selected = 'all') {
  if (selected !== 'all') {
    const muscle = muscles.find((entry) => entry.key === selected);
    if (muscle) {
      return [{
        key: muscle.key,
        label: muscle.label,
        color: colours.get(muscle.key) || 'var(--text-secondary)',
        muted: false,
      }];
    }
  }
  const top = muscles.slice(0, MAX_SERIES).map((muscle) => ({
    key: muscle.key,
    label: muscle.label,
    color: colours.get(muscle.key) || 'var(--text-secondary)',
    muted: false,
  }));
  const rest = muscles.slice(MAX_SERIES);
  if (rest.length) top.push({ key: '__other', label: 'Other', color: OTHER_COLOR, muted: true });
  return top;
}

/**
 * @param {any} model
 * @param {any[]} series
 */
function stackHTML(model, series) {
  const seriesKeys = new Set(series.filter((entry) => entry.key !== '__other').map((entry) => entry.key));
  const otherKeys = series.some((entry) => entry.key === '__other')
    ? new Set(model.muscles.filter((muscle) => !seriesKeys.has(muscle.key)).map((muscle) => muscle.key))
    : new Set();
  const buckets = model.buckets;
  if (!buckets.length) return '';

  const valueFor = (bucket, entry) => entry.key === '__other'
    ? [...otherKeys].reduce((sum, key) => sum + (Number(bucket.setsByMuscle[key]) || 0), 0)
    : (Number(bucket.setsByMuscle[entry.key]) || 0);
  const totals = buckets.map((bucket) => series.reduce((sum, entry) => sum + valueFor(bucket, entry), 0));
  const previous = Array.isArray(model.previousBuckets) ? model.previousBuckets : [];
  const max = Math.max(...totals, ...previous, 0);
  if (!(max > 0)) return '';

  const columns = buckets.map((bucket, index) => {
    const total = totals[index];
    const ghost = Number(previous[index]) || 0;
    const segments = series.map((entry) => {
      const value = valueFor(bucket, entry);
      if (!(value > 0)) return '';
      const height = (value / max) * 100;
      return `<span class="pg-stack__seg" style="height:${height.toFixed(2)}%;background:${esc(entry.color)}"></span>`;
    }).join('');

    return `<div class="pg-stack__bucket">
      <div class="pg-stack__bar" aria-hidden="true">${segments}${ghost > 0 ? `<span class="pg-stack__ghost" style="bottom:${((ghost / max) * 100).toFixed(2)}%"></span>` : ''}</div>
      <span class="pg-stack__label">${esc(bucket.label)}</span>
      <span class="sr-only">${esc(`${bucket.label}: ${Math.round(total)} weighted sets${ghost > 0 ? `, previous ${Math.round(ghost)}` : ''}`)}</span>
    </div>`;
  }).join('');

  const focused = series.length === 1 && series[0].key !== '__other' ? series[0].label : null;
  const ghostNote = previous.some((value) => value > 0) ? ' The dashed line is the previous equal-length period.' : '';
  const ariaLabel = focused
    ? `${focused} weighted sets, ${buckets.length} ${model.grouping === 'week' ? 'weeks' : model.grouping === 'month' ? 'months' : 'years'}, peak ${Math.round(max)} sets.${ghostNote}`
    : `Weighted sets per muscle, ${buckets.length} ${model.grouping === 'week' ? 'weeks' : model.grouping === 'month' ? 'months' : 'years'}, peak ${Math.round(max)} sets.${ghostNote}`;
  return `<div class="pg-stack" role="img" aria-label="${esc(ariaLabel)}">${columns}</div>
    ${previous.some((value) => value > 0) ? '<p class="pg-stack__ghost-note">Dashed line · previous period</p>' : ''}`;
}

/**
 * @param {ReturnType<import('../muscles.js').buildMuscleModel>|null} model
 * @param {{ error?: string|null, unit?: string, limit?: number, hidden?: string[], selected?: string }} [options]
 */
export function renderMuscles(model, options = {}) {
  if (options.error) {
    return band({
      id: 'muscles',
      detail: progressDetailFor('muscles'),
      eyebrow: 'Muscles',
      title: 'Muscles',
      body: stateBlock('error', {
        message: 'Couldn’t calculate muscle volume.',
        detail: options.error,
        retry: { label: 'Try again' },
      }),
    });
  }

  if (!model) {
    return band({ id: 'muscles', detail: progressDetailFor('muscles'), eyebrow: 'Muscles', title: 'Muscles', body: stateBlock('loading', { height: 230 }) });
  }

  if (!model.hasData) {
    const noSets = Number(model.totalWorkingSets || 0) === 0;
    return band({
      id: 'muscles',
      detail: progressDetailFor('muscles'),
      eyebrow: 'Muscles',
      title: 'Muscles',
      value: noSets ? 'No sets' : 'No breakdown',
      sub: model.range?.spanLabel,
      body: stateBlock('empty', {
        message: noSets
          ? 'No working sets logged in this period.'
          : 'No muscle breakdown for the exercises logged in this period.',
        action: noSets ? { label: 'Start a workout', action: 'switch-tab', target: 'workout' } : undefined,
      }),
    });
  }

  const requested = model.muscles.length > 1 && options.selected && options.selected !== 'all'
    ? options.selected
    : 'all';
  const focused = requested === 'all'
    ? null
    : model.muscles.find((muscle) => muscle.key === requested) || null;
  const selectedKey = focused?.key || 'all';
  const colours = colourMapFor(model.muscles);
  const series = seriesFor(model.muscles, colours, selectedKey);
  const rank = focused ? model.muscles.findIndex((muscle) => muscle.key === focused.key) + 1 : 0;

  const body = `
    ${muscleBar(model, selectedKey)}
    ${groupingBar(model.grouping)}
    ${stackHTML(model, series)}
    ${legend(series.map((entry) => ({ label: entry.label, color: entry.color, muted: entry.muted })))}
    ${focused ? `<p class="pg-muscle-meta">Rank ${rank} of ${model.muscles.length} · ${focused.sharePct}% of weighted sets · ${focused.sessions} session${focused.sessions === 1 ? '' : 's'}${focused.sessionsDelta == null ? '' : ` (${focused.sessionsDelta > 0 ? '+' : ''}${focused.sessionsDelta} vs previous)`}</p>` : ''}
    ${focused?.landmarks ? `<p class="pg-muscle-target"><b>${focused.weeklyAverage}</b> sets/week averaged over this range · typical <b>${focused.landmarks.mev}–${focused.landmarks.mav}</b> · ${esc(zoneLabel(focused.volumeZone))}</p>` : ''}
    ${focused ? '<button type="button" class="pg-band__action pg-muscle-action" data-action="open-analytics" data-context="strength">Review volume guide →</button>' : ''}
    `;

  return band({
    id: 'muscles',
    detail: progressDetailFor('muscles'),
    eyebrow: focused ? `Muscles · ${focused.label}` : 'Muscles',
    title: 'Muscles',
    value: creditText(focused ? focused.sets : model.totalSets),
    valueUnit: Number(focused ? focused.sets : model.totalSets) === 1 ? 'weighted set' : 'weighted sets',
    sub: focused
      ? `${model.range?.spanLabel || 'Selected period'} · ${focused.sharePct}% of total`
      : model.range?.spanLabel,
    ariaLabel: focused
      ? `${model.range?.spanLabel || 'Selected period'} ${focused.label} volume: ${creditText(focused.sets)} weighted sets, ${focused.sharePct}% of total`
      : `${model.range?.spanLabel || 'Selected period'} muscle volume: ${creditText(model.totalSets)} weighted sets across ${model.muscles.length} ${plural(model.muscles.length, 'muscle')}`,
    body,
  });
}
