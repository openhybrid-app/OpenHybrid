// @ts-check
// =============================================================================
// EXERCISE LIBRARY DETAIL VIEW (js/exercises/view-library-detail.js)
// — Roadmap §25 / EX2 + Exercise Library 2.0
//
// The pushed face behind a library row. String-builder so catalogue, custom,
// empty, legacy and hostile names are all testable without a browser. Sections
// use progressive disclosure (Overview / Performance / Technique) while all
// canonical facts come from `library-detail-model.js`.
// =============================================================================
import { escapeHtml, plural } from '../util.js';
import {
  canonicalExerciseId, EQUIPMENT, MOVEMENT_PATTERNS, MUSCLES, equipmentLabel, movementLabel,
} from './catalog.js';
import { anatomyFigureHTML } from './anatomy-visual.js';
import { anatomyLabel } from './anatomy-model.js';
import {
  CUSTOM_LOAD_TYPES, CUSTOM_LOAD_TYPE_LABELS, CUSTOM_RECORDING_TYPES, CUSTOM_RECORDING_TYPE_LABELS,
} from './custom-exercises.js';
import { favouriteStarHTML } from './favourites.js';
import { interactiveChartHTML, initInteractiveCharts } from '../analytics/charts/interactive-chart.js';
import { formatDistance, formatDuration } from '../set-utils.js';
import { buildLibraryDetailModel, DETAIL_RANGES } from './library-detail-model.js';

const METRIC_LABELS = Object.freeze({
  e1rm: 'Est. 1RM', weight: 'Top weight', volume: 'Volume', reps: 'Total reps',
  time: 'Hold time', distance: 'Carry distance',
});

/** @param {number} value */
function fmtNumber(value) {
  const n = Number(value) || 0;
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/** The best card's heading states the quantity, not just "best". */
function bestTitle(best) {
  if (!best) return 'Best';
  if (best.kind === 'e1rm') return 'Best estimated 1RM';
  if (best.kind === 'time') return 'Best hold';
  if (best.kind === 'distance') return 'Best carry';
  return 'Best working set';
}

function bestMetaHTML(model) {
  const best = model.best;
  if (!best) return '';
  const parts = [];
  if (best.dateLabel) parts.push(best.dateLabel);
  if (best.legacy) parts.push('Earlier history · individual sets not stored');
  else if (best.kind === 'reps' && best.e1rm > 0) {
    parts.push(`est. 1RM ${best.e1rm}${model.unit}`);
  }
  return parts.length ? `<p class="exercise-detail-meta">${escapeHtml(parts.join(' · '))}</p>` : '';
}

function bestCardHTML(model) {
  if (!model.best) return '';
  return `<article class="exercise-detail-card" data-exercise-best>
    <p class="exercise-detail-label">${escapeHtml(bestTitle(model.best))}</p>
    <p class="exercise-detail-value">${escapeHtml(model.best.text)}</p>
    ${bestMetaHTML(model)}
  </article>`;
}

function lastCardHTML(model) {
  if (model.last) {
    const sets = Number(model.last.sets) || 0;
    const meta = [model.last.dateLabel, sets ? `${sets} ${plural(sets, 'set')}` : '']
      .filter(Boolean).join(' · ');
    return `<article class="exercise-detail-card" data-exercise-last>
      <p class="exercise-detail-label">Last performed</p>
      <p class="exercise-detail-value">${escapeHtml(model.last.text)}</p>
      ${meta ? `<p class="exercise-detail-meta">${escapeHtml(meta)}</p>` : ''}
    </article>`;
  }
  if (model.hasHistory) {
    // A rescued pre-catalogue best is real, but its individual sets are not in
    // the log. Saying so beats inventing a date or a "last time" to match it.
    return `<article class="exercise-detail-card" data-exercise-last="none">
      <p class="exercise-detail-label">Last performed</p>
      <p class="exercise-detail-value exercise-detail-value--quiet">Not in your logged history</p>
      <p class="exercise-detail-meta">Only your earlier best is preserved.</p>
    </article>`;
  }
  return '';
}

function factsHTML(model) {
  if (model.custom) {
    const profile = model.customProfile;
    const bits = [];
    if (profile?.equipment?.length) bits.push(model.equipmentLabels.join(', '));
    if (model.movementLabel) bits.push(model.movementLabel);
    const suffix = bits.length ? bits.join(' · ') : '';
    return `<p class="exercise-detail-meta">Your own exercise${suffix ? ` · ${escapeHtml(suffix)}` : ''}</p>`;
  }
  // The three vocabularies overlap ("Legs" is a category AND a muscle group;
  // Sled Push has "Conditioning" twice). Repeating a word in a two-line facts
  // block reads like a rendering bug, so the same label appears once.
  const category = model.categoryLabel;
  const movement = model.movementLabel.toLowerCase() === category.toLowerCase()
    ? ''
    : model.movementLabel;
  const muscleGroups = model.muscleGroupLabels
    .filter((label) => label.toLowerCase() !== category.toLowerCase())
    .join(' · ');
  const first = [category, movement].filter(Boolean).join(' · ');
  const second = [muscleGroups, model.equipmentLabels.join(', ')].filter(Boolean).join(' · ');
  return [first, second]
    .filter(Boolean)
    .map((line, index) => `<p class="exercise-detail-meta${index ? ' exercise-detail-meta--quiet' : ''}">${escapeHtml(line)}</p>`)
    .join('');
}

function guideNoteHTML(model) {
  if (model.custom) return '<p class="exercise-detail-note">This is your own exercise, so there is no catalogue form guide.</p>';
  if (model.reviewed) return '';
  return '<p class="exercise-detail-note">Form guide not reviewed yet. Muscles and equipment come from the catalogue; authored steps and safety notes are not available.</p>';
}

function actionsHTML(model) {
  const actions = [];
  if (model.canOpenProgress) {
    const entity = canonicalExerciseId(model.name) || `custom:${model.name}`;
    actions.push(`<button type="button" class="exercise-detail-cta" data-action="open-analytics"
      data-context="exercise" data-entity="${escapeHtml(entity)}" data-entity-name="${escapeHtml(model.name)}"
      data-origin="train"
      aria-label="Open ${escapeHtml(model.name)} in Progress">Open in Progress <span aria-hidden="true">→</span></button>`);
  }
  if (model.reviewed) {
    actions.push(`<button type="button" class="exercise-detail-cta exercise-detail-cta--quiet" data-action="el-info"
      data-exname="${escapeHtml(model.name)}" aria-label="Open the form guide for ${escapeHtml(model.name)}">Open form guide</button>`);
  }
  if (!actions.length) return '';
  return `<div class="exercise-detail-actions">${actions.join('')}</div>`;
}

function anatomyCardHTML(model) {
  const anatomy = model.anatomy;
  if (!anatomy?.hasData) {
    return `<section class="ex-anatomy ex-anatomy--empty" aria-label="Muscles trained">
      <h2>Muscles</h2>
      <p class="exercise-detail-note">${model.custom
        ? 'Add primary and secondary muscles in the custom exercise form below to map this exercise.'
        : 'No muscle mapping is available for this catalogue entry.'}</p>
    </section>`;
  }
  const labels = Object.fromEntries([...anatomy.primary, ...anatomy.secondary, ...anatomy.supporting]
    .map((key) => [key, anatomyLabel(key)]));
  const figure = (view, title) => `<figure class="ex-anatomy__figure">
    <figcaption>${title}</figcaption>
    ${anatomyFigureHTML({
      view, primary: anatomy.primary, secondary: anatomy.secondary, supporting: anatomy.supporting,
      labels, selected: null, ariaLabel: `${model.name} ${title.toLowerCase()} muscle map`,
    })}
  </figure>`;
  const list = (title, keys) => keys.length
    ? `<div class="ex-anatomy__row"><dt>${title}</dt><dd>${keys.map((key) => escapeHtml(anatomyLabel(key))).join(', ')}</dd></div>`
    : '';
  return `<section class="ex-anatomy" aria-label="Muscles trained">
    <div class="ex-anatomy__head">
      <h2>Muscles trained</h2>
      <p class="ex-anatomy__note">Primary movers and assisting muscles · qualitative, not activation percentages.</p>
    </div>
    <div class="ex-anatomy__body">
      <div class="ex-anatomy__views">${figure('front', 'Front')}${figure('back', 'Back')}</div>
      <dl class="ex-anatomy__list">
        ${list('Primary', anatomy.primary)}
        ${list('Secondary', anatomy.secondary)}
        ${list('Supporting', anatomy.supporting)}
      </dl>
    </div>
  </section>`;
}

function statsHTML(model) {
  const p = model.performance.allTime;
  if (!model.hasSetHistory) return '';
  const items = [];
  if (p.sessions) items.push(['Sessions', String(p.sessions)]);
  if (p.bestWeightText) items.push(['Best weight', p.bestWeightText]);
  if (p.bestRepsText) items.push(['Best set by reps', p.bestRepsText]);
  if (p.estimated1RMValid) items.push(['Estimated 1RM', `${p.estimated1RM} (est.)`]);
  if (p.volumeText) items.push(['Total volume', p.volumeText]);
  if (p.prCount) items.push(['PR sessions', String(p.prCount)]);
  if (!items.length) return '';
  return `<dl class="ex-stats" aria-label="All-time performance summary">${items.map(([label, value]) =>
    `<div class="ex-stats__item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`;
}

function characteristicsHTML(model) {
  const c = model.characteristics;
  if (!c) return '';
  const rows = [];
  if (!model.custom) {
    if (c.movementLabel) rows.push(['Movement pattern', c.movementLabel]);
    if (c.traits.length) rows.push(['Characteristics', c.traits.join(' · ')]);
    if (c.difficultyLabel) rows.push(['Difficulty', c.difficultyLabel]);
  } else {
    if (c.movementLabel) rows.push(['Movement pattern', c.movementLabel]);
    if (c.loadClassLabel) rows.push(['Load type', c.loadClassLabel]);
    if (c.recordingTypeLabel) rows.push(['Remembered as', c.recordingTypeLabel]);
    rows.push(['Laterality', c.unilateral ? 'Unilateral' : 'Bilateral']);
  }
  if (c.aliases?.length) rows.push(['Also known as', c.aliases.slice(0, 6).join(', ')]);
  if (!rows.length) return '';
  return `<section class="ex-characteristics" aria-label="Exercise characteristics">
    <h2>Characteristics</h2>
    <dl class="ex-kv">${rows.map(([label, value]) =>
      `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
  </section>`;
}

function alternativesHTML(model) {
  if (model.custom) return '';
  const suggestions = model.alternatives || [];
  if (!suggestions.length) {
    return `<section class="ex-alternatives" aria-label="Alternatives">
      <h2>Alternatives</h2>
      <p class="exercise-detail-note">No similar catalogue exercises were found for this movement.</p>
    </section>`;
  }
  const row = (item) => `<li class="ex-alt-row">
    <div class="ex-alt-row__head">
      <button type="button" class="ex-alt-row__name" data-action="open-exercise-detail" data-exname="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button>
      <span class="ex-alt-row__tier">${item.tier === 'close' ? 'Close match' : 'Broader option'}</span>
    </div>
    <p class="ex-alt-row__reason">${escapeHtml(item.reason || item.reasons?.[0] || '')}</p>
  </li>`;
  const top = suggestions.slice(0, 3);
  const rest = suggestions.slice(3);
  const more = rest.length
    ? `<details class="ex-alt-more">
        <summary>View all alternatives <span class="ex-alt-more__count">${suggestions.length}</span></summary>
        <ol class="ex-alt-list ex-alt-list--more">${rest.map(row).join('')}</ol>
      </details>`
    : '';
  return `<section class="ex-alternatives" aria-label="Alternatives">
    <h2>Alternatives</h2>
    <p class="exercise-detail-note">Similar movements and equipment swaps. Working weights, records and progression are never copied between exercises.</p>
    <ol class="ex-alt-list">${top.map(row).join('')}</ol>
    ${more}
  </section>`;
}

function chartText(model, point) {
  const chart = model.performance.chart;
  if (chart.kind === 'time') return formatDuration(point.value);
  if (chart.kind === 'distance') return `${formatDistance(point.value)}m`;
  if (chart.kind === 'reps') return `${Math.round(point.value)} ${plural(Math.round(point.value), 'rep')}`;
  if (chart.kind === 'e1rm') return `${fmtNumber(point.value)} ${model.unit} (est.)`;
  const suffix = chart.kind === 'volume' ? model.unit : chart.kind === 'weight' ? model.unit : '';
  return `${fmtNumber(point.value)}${suffix ? ` ${suffix}` : ''}`;
}

function chartTitle(model) {
  const kind = model.performance.chart.kind;
  return kind === 'e1rm' ? 'Estimated 1RM'
    : kind === 'weight' ? 'Top weight'
      : kind === 'volume' ? 'Session volume'
        : kind === 'reps' ? 'Total reps'
          : kind === 'time' ? 'Hold time' : 'Carry distance';
}

function performanceChartHTML(model) {
  const perf = model.performance;
  const chart = perf.chart;
  const points = chart.points || [];
  if (!points.length) {
    return `<section class="ex-chart-panel">
      <div class="ex-chart-panel__head"><h2>Performance over time</h2></div>
      <p class="exercise-detail-note">No completed working sets in this range${chart.setupLabel ? ` for ${escapeHtml(chart.setupLabel)}` : ''}.</p>
    </section>`;
  }
  const title = chartTitle(model);
  const chartPoints = points.map((point, index) => {
    const prev = index > 0 ? points[index - 1] : null;
    return {
      label: point.dateLabel || point.date,
      fullLabel: point.dateLabel || point.date,
      value: point.value,
      valueText: chartText(model, point),
      previousText: prev ? `Previous session: ${chartText(model, prev)}` : '',
      pr: point.isPr ? 'New best' : '',
      action: point.activityId
        ? { action: 'open-activity-detail', activityId: point.activityId, label: 'Open this session' }
        : null,
    };
  });
  const last = points[points.length - 1];
  const hasPrevious = chart.previousBest != null && chart.previousBest > 0;
  const previousValues = hasPrevious ? points.map(() => chart.previousBest) : [];
  const chartMarkup = interactiveChartHTML({
    width: 360,
    height: 232,
    padding: { top: 32, right: 14, bottom: 32, left: 48 },
    zeroBaseline: chart.kind !== 'e1rm',
    values: points.map((point) => point.value),
    previousValues,
    points: chartPoints,
    yFormat: (value) => {
      if (chart.kind === 'time') return formatDuration(value);
      if (chart.kind === 'distance') return `${Math.round(value)}m`;
      if (chart.kind === 'reps') return String(Math.round(value));
      return fmtNumber(Math.round(value * 10) / 10);
    },
    title,
    ariaLabel: `${title} across ${points.length} session${points.length === 1 ? '' : 's'}`,
    hideTitle: true,
    showExpand: true,
    gradientId: 'exDetailGradient',
    areaClass: 'an-ex-chart__area',
    areaStyle: 'fill:url(#exDetailGradient)',
    lineClass: 'an-ex-chart__line',
    previousClass: 'an-ex-chart__previous',
    dotClass: 'an-ex-chart__dot',
    activeDotClass: 'an-ex-chart__dot',
    markerClass: 'an-ex-chart__pr-dot',
    markerShape: 'diamond',
    pointAttr: 'data-exercise-point',
    chartClass: 'an-ex-chart-shell',
    svgClass: 'an-ex-chart',
    dataSummary: 'Show chart data',
    dataColumns: ['Session', title],
    dataRows: points.map((point) => [point.dateLabel || point.date, chartText(model, point)]),
    initialIndex: points.length - 1,
    hint: 'Tap or drag across a session to inspect a value.',
    keyboardHint: '← → keys move the selection. Enter or Space opens the selected session.',
  });
  return `<section class="ex-chart-panel an-volume-panel an-ex-chart-panel">
    <div class="ex-chart-panel__head an-volume-panel__head">
      <h2>${escapeHtml(title)}</h2>
      <span class="an-ex-chart__latest">${escapeHtml(chartText(model, last))}</span>
    </div>
    <p class="an-ex-chart__caption">${escapeHtml(`${last.dateLabel || last.date} · ${points.length} session${points.length === 1 ? '' : 's'} in ${perf.rangeLabel}`)}${hasPrevious && chart.previousRange
      ? ` · dashed line · previous period best ${escapeHtml(chartText(model, { ...last, value: chart.previousBest }))}` : ''}</p>
    ${chart.available.length > 1 ? `<nav class="ex-metrics" aria-label="Chart metric">${chart.available.map((metric) =>
      `<button type="button" class="ex-metric-btn${chart.kind === metric ? ' is-active' : ''}" data-action="ex-lib-metric" data-metric="${escapeHtml(metric)}" aria-pressed="${chart.kind === metric}">${escapeHtml(METRIC_LABELS[metric] || metric)}</button>`).join('')}</nav>` : ''}
    ${chartMarkup}
    ${chart.rate ? `<p class="ex-chart-note">Trend: ${escapeHtml(chart.rate.text)} across ${chart.rate.weeks} week${chart.rate.weeks === 1 ? '' : 's'} in range.</p>`
      : chart.change ? `<p class="ex-chart-note">Latest change: ${escapeHtml(chart.change.text)}.</p>` : ''}
    ${chart.comparison ? `<p class="ex-chart-note">${escapeHtml(chart.comparison.message || 'Previous-period comparison available')}${chart.rangeBest ? ` · best in range ${escapeHtml(chartText(model, { ...last, value: chart.rangeBest.value }))}` : ''}</p>` : ''}
  </section>`;
}

function comparabilityHTML(model) {
  const perf = model.performance;
  const c = perf.comparability;
  const chart = perf.chart;
  const summary = [];
  if (chart.setupLabel) summary.push(`Setup: ${chart.setupLabel}`);
  if (chart.cohortLabel) summary.push(`Load convention: ${chart.cohortLabel}`);
  const excluded = [];
  if (c.mixedSetupCount) excluded.push(`${c.mixedSetupCount} session${c.mixedSetupCount === 1 ? '' : 's'} with mixed setups`);
  if (c.otherSetupCount) excluded.push(`${c.otherSetupCount} under another setup`);
  if (c.otherCohortCount) excluded.push(`${c.otherCohortCount} using another load convention`);
  if (!summary.length && !excluded.length) return '';
  const lead = summary.length
    ? `Comparing comparable sessions${chart.setupLabel ? ` for ${escapeHtml(chart.setupLabel)}` : ''}.`
    : 'Some sessions are kept out of this comparison.';
  const methodBits = [];
  if (chart.setupLabel) methodBits.push(`Only sessions using the active setup “${escapeHtml(chart.setupLabel)}” are charted and compared.`);
  if (chart.cohortLabel) methodBits.push(`Sessions recorded with the “${escapeHtml(chart.cohortLabel)}” load convention are compared together; other conventions are kept separate.`);
  if (excluded.length) methodBits.push(`Excluded here: ${escapeHtml(excluded.join('; '))}.`);
  return `<div class="ex-comparability">
    <p class="ex-comparability__summary">${lead}${excluded.length ? ` ${escapeHtml(excluded.length ? `${excluded[0][0].toUpperCase()}${excluded[0].slice(1)}${excluded.length > 1 ? `; ${excluded.slice(1).join('; ')}` : ''} excluded.` : '')}` : ''}</p>
    <details class="ex-method">
      <summary>How this comparison works</summary>
      <p>${methodBits.join(' ')}</p>
    </details>
  </div>`;
}

function recentSetsHTML(model) {
  const perf = model.performance;
  if (!perf.recentSets.length) {
    return `<section class="ex-recent-sets">
      <h2>Recent working sets</h2>
      <p class="exercise-detail-note">No recent working sets are available in this comparison.</p>
    </section>`;
  }
  const rows = perf.recentSets.map((set) => `<li>
    <span class="ex-recent-sets__num">${set.index}</span>
    <span class="ex-recent-sets__value">${escapeHtml(set.text)}</span>
    ${set.effort ? `<span class="ex-recent-sets__effort">${escapeHtml(set.effort)}</span>` : ''}
    ${set.failed ? '<span class="ex-recent-sets__effort">Failure</span>' : ''}
  </li>`).join('');
  return `<section class="ex-recent-sets">
    <div class="ex-section-head"><h2>Recent working sets</h2><span>${escapeHtml(perf.recentSession?.dateLabel || '')}</span></div>
    <ol class="ex-recent-sets__list">${rows}</ol>
    <p class="ex-recent-sets__note">Warm-up sets are excluded from working-set history.</p>
  </section>`;
}

function setupBreakdownHTML(model) {
  const perf = model.performance;
  const rows = perf.setupRows || [];
  if (!rows.length) return '';
  return `<section class="ex-setup-breakdown">
    <h2>Setup-specific performance</h2>
    <p class="exercise-detail-note">Setups group comparable equipment and stack configurations; other setups stay separate.</p>
    <ul class="ex-setup-list">${rows.map((row) => `<li class="ex-setup-row${row.active ? ' is-active' : ''}">
      <div><strong>${escapeHtml(row.name)}</strong>${row.archived ? ' <span class="ex-setup-row__flag">Archived</span>' : ''}${row.active ? ' <span class="ex-setup-row__flag">Active</span>' : ''}</div>
      <span>${row.sessions} session${row.sessions === 1 ? '' : 's'} · Best ${escapeHtml(row.bestText)}${row.lastText ? ` · Last ${escapeHtml(row.lastText)}${row.lastDateLabel ? ` (${escapeHtml(row.lastDateLabel)})` : ''}` : ''}</span>
    </li>`).join('')}</ul>
  </section>`;
}

function prefsHTML(model) {
  const prefs = model.prefs;
  const rows = [];
  if (prefs.note) rows.push(['Note', prefs.note]);
  if (prefs.progressionStyle) rows.push(['Progression style', prefs.progressionStyle]);
  if (prefs.effortTarget) rows.push(['Effort target', prefs.effortTarget]);
  if (prefs.restOverride) rows.push(['Rest override', prefs.restOverride]);
  if (prefs.setupCount || prefs.archivedSetupCount) {
    rows.push(['Saved setups', `${prefs.setupCount} active${prefs.archivedSetupCount ? ` · ${prefs.archivedSetupCount} archived` : ''}${prefs.activeSetup ? ` · Active: ${prefs.activeSetup}` : ''}`]);
  }
  const link = prefs.link
    ? `<p class="ex-prefs__link"><a href="${escapeHtml(prefs.link)}" target="_blank" rel="noopener noreferrer">Open saved reference link</a></p>` : '';
  if (!rows.length && !link) return '';
  return `<section class="ex-prefs">
    <h2>Your notes &amp; preferences</h2>
    <dl class="ex-kv">${rows.map(([label, value]) =>
      `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
    ${link}
  </section>`;
}

function techniqueHTML(model) {
  const t = model.technique;
  const profile = model.customProfile;
  const parts = [];
  if (model.custom) {
    parts.push(`<p class="exercise-detail-note">This is your own exercise, so there is no catalogue form guide.</p>`);
    if (profile?.notes) parts.push(`<section class="ex-technique-block"><h3>Notes</h3><p>${escapeHtml(profile.notes)}</p></section>`);
    if (profile?.setupNotes) parts.push(`<section class="ex-technique-block"><h3>Setup notes</h3><p>${escapeHtml(profile.setupNotes)}</p></section>`);
    return `<div class="ex-technique" data-technique-coverage="unavailable">${parts.join('')}</div>`;
  }
  if (!model.reviewed && t.coverage === 'unavailable') {
    return `<div class="ex-technique" data-technique-coverage="unavailable">
      <p class="exercise-detail-note">Form guide not reviewed yet. Muscles and equipment come from the catalogue; authored steps and safety notes are not available.</p>
    </div>`;
  }
  const paragraph = (text) => text ? `<p>${escapeHtml(text)}</p>` : '';
  const list = (items) => items?.length
    ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '';
  const block = (title, body) => body ? `<section class="ex-technique-block"><h3>${escapeHtml(title)}</h3>${body}</section>` : '';
  const setupBody = [
    paragraph(t.setup),
    paragraph(t.start),
    paragraph(t.setupConsiderations),
  ].join('');
  const returnBody = [paragraph(t.return), paragraph(t.breathing)].join('');
  const coverageLabel = t.coverage === 'complete'
    ? 'Reviewed step-by-step technique'
    : 'Reviewed steps and safety notes — cues not yet authored';
  parts.push(`<p class="ex-technique__coverage">${escapeHtml(coverageLabel)}</p>`);
  parts.push(block('Setup & starting position', setupBody));
  parts.push(`<section class="ex-technique-block"><h3>How to perform it</h3>${
    t.execution.length
      ? `<ol class="exercise-detail__steps">${t.execution.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ol>`
      : '<p class="exercise-detail-note">Form guide not reviewed yet.</p>'
  }</section>`);
  parts.push(block('Return & breathing', returnBody));
  parts.push(block('Key coaching cues', list(t.cues)));
  parts.push(block('Common mistakes', list(t.mistakes)));
  parts.push(block('Safety', list(t.safety)));
  return `<div class="ex-technique" data-technique-coverage="${escapeHtml(t.coverage)}">${parts.join('')}</div>`;
}

function customEditorHTML(model) {
  if (!model.custom) return '';
  const profile = model.customProfile;
  const equipmentOptions = EQUIPMENT.map((key) =>
    `<option value="${escapeHtml(key)}"${profile.equipment.includes(key) ? ' selected' : ''}>${escapeHtml(equipmentLabel(key))}</option>`).join('');
  const primaryMuscleOptions = MUSCLES.map((key) =>
    `<option value="${escapeHtml(key)}"${profile.muscles[key] === 1 ? ' selected' : ''}>${escapeHtml(anatomyLabel(key))}</option>`).join('');
  const supportingMuscleOptions = MUSCLES.map((key) =>
    `<option value="${escapeHtml(key)}"${profile.muscles[key] && profile.muscles[key] < 1 ? ' selected' : ''}>${escapeHtml(anatomyLabel(key))}</option>`).join('');
  const movementOptions = MOVEMENT_PATTERNS.map((key) =>
    `<option value="${escapeHtml(key)}"${profile.movement === key ? ' selected' : ''}>${escapeHtml(movementLabel(key))}</option>`).join('');
  const loadOptions = CUSTOM_LOAD_TYPES.map((key) =>
    `<option value="${escapeHtml(key)}"${profile.loadType === key ? ' selected' : ''}>${escapeHtml(CUSTOM_LOAD_TYPE_LABELS[key] || key)}</option>`).join('');
  const recordingOptions = CUSTOM_RECORDING_TYPES.map((key) =>
    `<option value="${escapeHtml(key)}"${profile.recordingType === key ? ' selected' : ''}>${escapeHtml(CUSTOM_RECORDING_TYPE_LABELS[key] || key)}</option>`).join('');
  return `<details class="ex-custom-editor" open>
    <summary>${profile.archived ? 'Archived custom exercise' : 'Edit custom exercise'}</summary>
    <form class="ex-custom-form" data-ex-custom-form novalidate>
      <p class="exercise-detail-note">Metadata is stored locally with your exercise. Renaming keeps previous names as aliases for history; past workouts are never rewritten.</p>
      <label><span>Name</span><input id="exCustomName" type="text" maxlength="80" value="${escapeHtml(model.name)}" autocomplete="off"></label>
      <label><span>Aliases (comma separated)</span><input id="exCustomAliases" type="text" maxlength="300" value="${escapeHtml(profile.aliases.join(', '))}" autocomplete="off"></label>
      <label><span>Equipment</span><select id="exCustomEquipment" multiple size="3">${equipmentOptions}</select></label>
      <label><span>Primary muscles</span><select id="exCustomPrimaryMuscles" multiple size="3">${primaryMuscleOptions}</select></label>
      <label><span>Secondary / supporting muscles</span><select id="exCustomSupportingMuscles" multiple size="3">${supportingMuscleOptions}</select></label>
      <label><span>Movement pattern</span><select id="exCustomMovement"><option value="">Not set</option>${movementOptions}</select></label>
      <label><span>Load type</span><select id="exCustomLoadType"><option value="">Use app default</option>${loadOptions}</select></label>
      <label><span>Recording type</span><select id="exCustomRecording"><option value="">Use app default</option>${recordingOptions}</select></label>
      <label class="ex-custom-form__check"><input id="exCustomUnilateral" type="checkbox" ${profile.unilateral ? 'checked' : ''}><span>Unilateral / single-side exercise</span></label>
      <label><span>Setup notes</span><textarea id="exCustomSetupNotes" rows="2" maxlength="400">${escapeHtml(profile.setupNotes)}</textarea></label>
      <label><span>Notes</span><textarea id="exCustomNotes" rows="3" maxlength="600">${escapeHtml(profile.notes)}</textarea></label>
      <p class="ex-custom-form__error" data-ex-custom-error role="alert" hidden></p>
      <div class="ex-custom-form__actions">
        <button type="button" class="exercise-detail-cta" data-action="ex-lib-custom-save">Save changes</button>
        ${profile.archived
          ? '<button type="button" class="exercise-detail-cta exercise-detail-cta--quiet" data-action="ex-lib-custom-restore">Restore exercise</button>'
          : '<button type="button" class="exercise-detail-cta exercise-detail-cta--quiet ex-danger-quiet" data-action="ex-lib-custom-archive">Archive exercise</button>'}
      </div>
    </form>
  </details>`;
}

function tabsHTML(tab) {
  const options = [
    ['overview', 'Overview'], ['performance', 'Performance'], ['technique', 'Technique'],
  ];
  return `<nav class="ex-detail-tabs" aria-label="Exercise detail sections">${options.map(([id, label]) =>
    `<button type="button" class="ex-detail-tab${tab === id ? ' is-active' : ''}" data-action="ex-lib-detail-tab" data-tab="${id}" aria-pressed="${tab === id}">${label}</button>`).join('')}</nav>`;
}

function rangeBarHTML(model, range) {
  return `<nav class="ex-range" aria-label="Performance range">${DETAIL_RANGES.map(([id, label]) =>
    `<button type="button" class="ex-range__btn${range === id ? ' is-active' : ''}" data-action="ex-lib-range" data-range="${id}" aria-pressed="${range === id}">${label}</button>`).join('')}</nav>`;
}

/**
 * The whole face. It is one string so the security contract (a hostile custom
 * name never becomes markup) is a unit test, not a browser assertion.
 * @param {any} state
 * @param {string} value
 * @param {{ tab?: string, range?: string, metric?: string }} [options]
 */
export function libraryDetailHTML(state, value, options = {}) {
  /** @type {'overview'|'performance'|'technique'} */
  const tab = options.tab === 'performance' || options.tab === 'technique' ? options.tab : 'overview';
  const range = DETAIL_RANGES.some(([id]) => id === options.range) ? String(options.range) : 'all';
  const model = buildLibraryDetailModel(state, value, { range, metric: options.metric });
  const back = `<button type="button" class="subview-back-btn" data-action="back-to-exercise-library" aria-label="Back to the exercise library">
    <span class="subview-back-arrow" aria-hidden="true">←</span><span class="subview-back-label">Back to Exercises</span>
  </button>`;

  if (!model) {
    return `<div class="library-screen exercise-detail-screen">
      ${back}
      <div class="exercise-detail-empty"><strong>Exercise not found</strong><p>That exercise is no longer available.</p></div>
    </div>`;
  }

  const performanceEmpty = !model.hasSetHistory;
  const summaryBody = model.hasHistory
    ? `${bestCardHTML(model)}${lastCardHTML(model)}`
    : `<div class="exercise-detail-empty" data-exercise-empty>
        <strong>No completed sets yet</strong>
        <p>Log this exercise in a workout and your best and last performed will appear here.</p>
      </div>`;

  const overviewPanel = `<section class="ex-panel" data-ex-panel="overview"${tab === 'overview' ? '' : ' hidden'}>
      <section class="exercise-detail-performance" aria-label="Your recent history with ${escapeHtml(model.name)}">
        <div class="ex-section-head"><h2>Your performance</h2><button type="button" class="ex-section-head__link" data-action="ex-lib-detail-tab" data-tab="performance">Full history →</button></div>
        ${summaryBody}
      </section>
      ${actionsHTML(model)}
      ${anatomyCardHTML(model)}
      ${characteristicsHTML(model)}
      ${alternativesHTML(model)}
      ${prefsHTML(model)}
      ${guideNoteHTML(model)}
    </section>`;

  const performancePanel = `<section class="ex-panel" data-ex-panel="performance"${tab === 'performance' ? '' : ' hidden'}>
      <div class="ex-performance-tools">
        ${rangeBarHTML(model, range)}
        ${comparabilityHTML(model)}
      </div>
      ${performanceEmpty
        ? '<div class="exercise-detail-empty"><strong>No completed sets yet</strong><p>Performance history appears after your first logged working set for this exercise.</p></div>'
        : `${statsHTML(model)}${performanceChartHTML(model)}${recentSetsHTML(model)}${setupBreakdownHTML(model)}`}
    </section>`;

  const techniquePanel = `<section class="ex-panel" data-ex-panel="technique"${tab === 'technique' ? '' : ' hidden'}>
      ${techniqueHTML(model)}
      ${customEditorHTML(model)}
    </section>`;

  return `<div class="library-screen exercise-detail-screen" data-exercise-detail-name="${escapeHtml(model.name)}" data-ex-detail-tab="${tab}">
    <header class="exercise-detail-head">
      ${back}
      <div class="exercise-detail-title-row">
        <div>
          <p class="exercise-detail-eyebrow">${model.custom ? 'CUSTOM EXERCISE' : 'EXERCISE'}</p>
          <h1 class="exercise-detail-title" id="trainExerciseTitle">${escapeHtml(model.name)}</h1>
        </div>
        ${favouriteStarHTML(state, model.name, { action: 'ex-lib-favourite' })}
      </div>
      ${factsHTML(model)}
    </header>
    ${tabsHTML(tab)}
    ${overviewPanel}
    ${performancePanel}
    ${techniquePanel}
  </div>`;
}

/**
 * Paint the pushed face. The screen is loaded on demand with the library, so
 * this module is never on the boot path.
 * @param {HTMLElement|null} container
 * @param {any} state
 * @param {string} value
 * @param {{ tab?: string, range?: string, metric?: string }} [options]
 */
export function paintLibraryDetail(container, state, value, options = {}) {
  if (!container) return;
  container.innerHTML = libraryDetailHTML(state, value, options);
  initInteractiveCharts(container);
}
