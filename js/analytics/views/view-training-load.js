// @ts-check
// =============================================================================
// TRAINING LOAD DETAIL (analytics/views/view-training-load.js)
//
// Progress detail reached from Recovery's Training load overview. Distinct
// stress dimensions stay separate (no composite score, no stacked incompatible
// units). Load points are labelled as session RPE × minutes; charts are
// interactive with axes, selected-day readouts, usual-week comparison
// references and accessible data tables.
// =============================================================================
import { esc } from './screen-kit.js';
import { todayKey } from '../../dates.js';
import { buildHybridTrainingLoad } from '../../metrics/hybrid-load.js';
import { durationMix, formatMinutes, loadStatusPhrase } from '../hybrid-load-view.js';
import { humanDay, humanLongDay } from '../recovery-overview-model.js';
import { interactiveBarChartHTML, initInteractiveBarCharts } from '../charts/bar-chart.js';

const pointsLabel = (value) => `${Math.round(Number(value) || 0).toLocaleString('en-AU')} load pts`;

function shortDay(iso) {
  const label = humanDay(iso);
  return label || String(iso || '');
}

function weeklyChart(load) {
  const weeks = Array.isArray(load.series?.weeklyTrend) ? load.series.weeklyTrend : [];
  if (!weeks.some((week) => week.sessions > 0)) return '';
  const usualR = load.dimensions.resistance.tolerance?.priorWeekly;
  const usualC = load.dimensions.cardiovascular.tolerance?.priorWeekly;
  const points = weeks.map((week, index) => ({
    label: shortDay(week.weekStart),
    fullLabel: `Week of ${humanDay(week.weekStart, { weekday: true })}`,
    values: { resistance: Number(week.strengthLoad) || 0, cardio: Number(week.cardioLoad) || 0 },
    valueText: { resistance: pointsLabel(week.strengthLoad), cardio: pointsLabel(week.cardioLoad) },
    detailLines: [
      `${week.sessions} session${week.sessions === 1 ? '' : 's'}`,
      Number(week.conditioningMin) > 0 ? `Conditioning ${formatMinutes(week.conditioningMin)}` : '',
      Number(week.motorisedMin) > 0 ? `Motocross ${formatMinutes(week.motorisedMin)}` : '',
      usualR != null ? `Usual week: resistance ${pointsLabel(usualR)}` : '',
      usualC != null ? `Usual week: cardio ${pointsLabel(usualC)}` : '',
    ].filter(Boolean),
    badge: index === weeks.length - 1 ? 'This week' : '',
  }));
  const initial = Math.max(0, points.length - 1);
  return `<section class="tld-section" id="trainingLoadWeekly" aria-labelledby="tldWeeklyTitle">
    <div class="tld-section__head"><h2 id="tldWeeklyTitle">Weekly workload</h2><span>Last 6 weeks · load points</span></div>
    ${interactiveBarChartHTML({
      title: 'Weekly resistance and cardio load',
      subtitle: usualR != null || usualC != null
        ? `Usual week reference: resistance ${usualR != null ? pointsLabel(usualR) : 'building'} · cardio ${usualC != null ? pointsLabel(usualC) : 'building'}`
        : 'Usual-week reference is still building.',
      ariaLabel: 'Weekly resistance and cardio sRPE load over the last six weeks',
      series: [
        { id: 'resistance', label: 'Resistance', note: 'Resistance · sRPE load points' },
        { id: 'cardio', label: 'Cardio', note: 'Cardio & conditioning · sRPE load points' },
      ],
      points,
      unit: 'load pts',
      initialIndex: initial,
      yFormat: (value) => `${Math.round(value)}`,
      periodHeading: 'Week',
      dataSummary: 'Show weekly load data',
      hint: 'Tap a week or use the arrow keys to inspect its load.',
    })}
  </section>`;
}

function dailyChart(load) {
  const days = Array.isArray(load.series?.daily7) ? load.series.daily7 : [];
  if (!days.length) return '';
  const points = days.map((row) => ({
    label: humanDay(row.date).split(' ')[0],
    fullLabel: humanDay(row.date, { weekday: true }),
    values: { resistance: Number(row.strengthLoad) || 0, cardio: Number(row.cardioLoad) || 0 },
    valueText: { resistance: pointsLabel(row.strengthLoad), cardio: pointsLabel(row.cardioLoad) },
    detailLines: [
      Number(row.sessions) > 0 ? `${row.sessions} session${row.sessions === 1 ? '' : 's'}` : 'No session logged',
      Number(row.conditioningMin) > 0 ? `Conditioning ${formatMinutes(row.conditioningMin)}` : '',
      Number(row.walkingMin) > 0 ? `Walking ${formatMinutes(row.walkingMin)} (separate)` : '',
      Number(row.motorisedMin) > 0 ? `Motocross ${formatMinutes(row.motorisedMin)}` : '',
    ].filter(Boolean),
    badge: row.date === days[days.length - 1]?.date ? 'Today' : '',
  }));
  let initial = days.findLastIndex((row) => (Number(row.strengthLoad) || 0) + (Number(row.cardioLoad) || 0) + (Number(row.conditioningMin) || 0) > 0);
  if (initial < 0) initial = days.length - 1;
  return `<section class="tld-section" id="trainingLoadDaily" aria-labelledby="tldDailyTitle">
    <div class="tld-section__head"><h2 id="tldDailyTitle">This week</h2><span>Last 7 days · load points</span></div>
    ${interactiveBarChartHTML({
      title: 'Daily resistance and cardio load',
      subtitle: 'Each bar is sRPE load; conditioning and walking time stay separate in the readout.',
      ariaLabel: 'Daily resistance and cardio sRPE load over the last seven days',
      series: [
        { id: 'resistance', label: 'Resistance', note: 'Resistance · sRPE load points' },
        { id: 'cardio', label: 'Cardio', note: 'Cardio & conditioning · sRPE load points' },
      ],
      points,
      unit: 'load pts',
      initialIndex: initial,
      yFormat: (value) => `${Math.round(value)}`,
      periodHeading: 'Day',
      dataSummary: 'Show daily load data',
    })}
  </section>`;
}

function comparisonHTML(load) {
  const r = load.dimensions.resistance;
  const c = load.dimensions.cardiovascular;
  const row = (label, value, tolerance, usualLabel) => {
    const ratio = tolerance?.ratio;
    const width = ratio == null ? 0 : Math.max(4, Math.min(100, Math.round((ratio / 2) * 100)));
    const state = ratio == null
      ? 'Usual week still building'
      : `${loadStatusPhrase(tolerance)} · ${ratio.toFixed(2)}× your usual week`;
    return `<div class="tld-compare">
      <div class="tld-compare__top"><span>${esc(label)}</span><strong>${esc(String(Math.round(value)))} <small>load pts</small></strong></div>
      <div class="tld-compare__track" role="img" aria-label="${esc(ratio == null ? 'Usual weekly load still building' : `${label} is ${Math.round(ratio * 100)} percent of your usual week (${usualLabel} load points)`)}">
        <span class="tld-compare__usual" style="left:50%"></span>
        ${ratio == null ? '' : `<span class="tld-compare__fill" style="width:${width}%"></span>`}
      </div>
      <p class="tld-compare__state">${esc(state)}<span class="tld-compare__ref">Reference: your usual week = ${esc(pointsLabel(tolerance?.priorWeekly || 0))}</span></p>
    </div>`;
  };
  return `<section class="tld-section" id="trainingLoadCompare" aria-labelledby="tldCompareTitle">
    <div class="tld-section__head"><h2 id="tldCompareTitle">Compared with your usual week</h2><span>Previous 4 weeks</span></div>
    ${row('Resistance', load.summary.resistanceLoad7, r.tolerance, r.tolerance?.priorWeekly)}
    ${row('Cardio & conditioning', load.summary.cardiovascularRatedLoad7, c.tolerance, c.tolerance?.priorWeekly)}
    <p class="tld-note">The marker shows the middle of the bar; your usual week is the average of the previous four weeks before the last seven days. It is context for your own training, not an injury prediction.</p>
  </section>`;
}

function mixHTML(load) {
  const mix = durationMix(load);
  if (!mix.total) return '';
  const rows = mix.segments.map((segment) => `<li>
      <span class="tld-mix__label"><i class="rc-dot rc-dot--${esc(segment.id)}" aria-hidden="true"></i>${esc(segment.label)}</span>
      <strong>${esc(formatMinutes(segment.minutes))} <small>${segment.pct}%</small></strong>
    </li>`).join('');
  const walking = load.walking.minutes7 > 0
    ? `<p class="tld-note">Walking · ${esc(formatMinutes(load.walking.minutes7))} tracked separately as time on feet, not training load.</p>`
    : '';
  return `<section class="tld-section" id="trainingLoadMix" aria-labelledby="tldMixTitle">
    <div class="tld-section__head"><h2 id="tldMixTitle">Duration by activity</h2><span>Last 7 days · minutes</span></div>
    <div class="rc-mix" role="img" aria-label="${esc(mix.segments.map((segment) => `${segment.label} ${formatMinutes(segment.minutes)}`).join(', '))}">
      ${mix.segments.map((segment) => `<span class="rc-mix__seg rc-mix__seg--${esc(segment.id)}" style="width:${segment.pct}%"></span>`).join('')}
    </div>
    <ul class="tld-mix">${rows}</ul>
    ${walking}
  </section>`;
}

function muscleHTML(load) {
  const exposure = load.dimensions.resistance.muscleExposure;
  const trend = Array.isArray(load.series?.muscleTrend) ? load.series.muscleTrend : [];
  const muscles = exposure?.muscles || [];
  const maxTrend = Math.max(1, ...trend.map((row) => row.credits));
  const trendBars = trend.some((week) => week.credits > 0)
    ? `<div class="tld-muscle-trend" role="img" aria-label="Strength set credits over recent weeks">${trend.map((week) => `<span class="tld-muscle-trend__item" title="${esc(`${humanDay(week.weekStart)} week: ${week.credits} set credits`)}"><i style="height:${Math.round((week.credits / maxTrend) * 100)}%"></i><small>${esc(shortDay(week.weekStart))}</small></span>`).join('')}</div>`
    : '';
  const maxMuscle = Math.max(1, ...muscles.map((item) => item.credits));
  const rows = muscles.length
    ? `<ul class="tld-muscles" aria-label="Muscle set credits this calendar week">${muscles.map((muscle) => `<li><span>${esc(muscle.label)}</span><span class="tld-muscles__track" aria-hidden="true"><i style="width:${Math.round((muscle.credits / maxMuscle) * 100)}%"></i></span><strong>${esc(String(muscle.credits))} <small>credits</small></strong></li>`).join('')}</ul>`
    : '<p class="tld-note">No strength sets logged this calendar week.</p>';
  return `<section class="tld-section" id="trainingLoadMuscles" aria-labelledby="tldMusclesTitle">
    <div class="tld-section__head"><h2 id="tldMusclesTitle">Muscle exposure</h2><span>Strength set credits · this calendar week</span></div>
    ${rows}
    ${trendBars ? `<p class="tld-note">Set credits by week</p>${trendBars}` : ''}
    <p class="tld-note">A compound set credits its primary mover more than assisting muscles. Credits come from logged strength sets only — never inferred from heart rate.</p>
  </section>`;
}

function effortDisclosure(load) {
  const d = load.dimensions;
  const s = load.summary;
  const hi = d.highIntensity;
  const ie = d.internalEffort;
  return `<details class="tld-disclosure" id="trainingLoadEffort">
    <summary>Effort, intensity and sources</summary>
    <div class="tld-disclosure__body">
      <div class="tld-facts">
        <div><span>High-intensity exposure</span><strong>${esc(hi.available ? formatMinutes(hi.zoneMinutes7) : 'No HR-zone data')}</strong><small>${esc(hi.available ? 'HR zones 4–5 on recordings' : 'Zones are unavailable, not zero')}</small></div>
        <div><span>Hard-effort sessions</span><strong>${esc(String(hi.hardRpeSessions7))}</strong><small>Session RPE 8 or higher</small></div>
        <div><span>Rated time</span><strong>${esc(ie.coveragePct == null ? 'No timed work' : `${ie.coveragePct}%`)}</strong><small>RPE × minutes only when RPE was supplied</small></div>
        <div><span>Provider training load</span><strong>${s.providerTrainingLoadSessions7 ? esc(String(Math.round(s.providerTrainingLoad7))) : 'None'}</strong><small>Device units kept separate from sRPE load points</small></div>
      </div>
      <p class="tld-note">Unrated time stays visible as minutes: ${esc(formatMinutes(ie.unratedStrengthMinutes7))} strength · ${esc(formatMinutes(ie.unratedEnduranceMinutes7))} endurance · ${esc(formatMinutes(ie.unratedExternalMinutes7))} external. No guessed RPE is assigned.</p>
    </div>
  </details>`;
}

function methodDisclosure(load) {
  const duplicateWarning = load.ambiguousDuplicateCount > 0
    ? `<p class="tld-note" role="note"><strong>Possible duplicate activities:</strong> ${esc(String(load.ambiguousDuplicateCount))} same-day manual/imported pair${load.ambiguousDuplicateCount === 1 ? '' : 's'} look similar. Both remain counted until you review or link them in History; they are never auto-merged by date alone.</p>`
    : '';
  const updated = load.lastUpdated
    ? `<p class="tld-note">Last activity accounted: ${esc(load.lastUpdated)}. History, Recovery and Training load read the same canonical accounting path.</p>`
    : '';
  return `<details class="tld-disclosure" id="trainingLoadMethod">
    <summary>How training load is calculated</summary>
    <div class="tld-disclosure__body">
      <p class="tld-note">Load points use session RPE × minutes and appear only when RPE was supplied. Resistance and cardio are shown separately; there is no single combined score. Device training load, heart-rate zones and training effect are kept in their own units when a recording supplies them.</p>
      ${duplicateWarning}
      ${updated}
      <ul class="tld-notes">${load.notes.map((note) => `<li>${esc(note)}</li>`).join('')}</ul>
    </div>
  </details>`;
}

export function trainingLoadDetailHTML(state, { todayISO = todayKey() } = {}) {
  const load = buildHybridTrainingLoad(state, { todayISO });
  const s = load.summary;
  const d = load.dimensions;
  if (!load.hasData) {
    return `<div class="tld-page">
      <header class="tld-head"><h1 class="rc-title">Training load</h1><p class="rc-sub">Today · ${esc(humanLongDay(todayISO))}</p></header>
      <div class="rc-empty-panel" id="trainingLoadEmpty">
        <h2>No training logged yet</h2>
        <p>Log a strength session, a run or sync activities to see how resistance, cardio and conditioning add up over time.</p>
        <div class="rc-empty-panel__actions">
          <button type="button" class="rc-btn rc-btn--quiet" data-action="switch-tab" data-target="workout">Open Train</button>
          <button type="button" class="rc-btn rc-btn--quiet" data-action="open-settings" data-page="connections.integrations">Connected services</button>
        </div>
      </div>
    </div>`;
  }
  const strengthMinutes = formatMinutes(s.strengthMinutes7);
  const runMinutes = formatMinutes(s.nonWalkEnduranceMinutes7);
  const conditioningMinutes = formatMinutes(s.conditioningMinutes7);
  const summaryLine = `${s.sessions7} session${s.sessions7 === 1 ? '' : 's'} across ${s.activeDays7} day${s.activeDays7 === 1 ? '' : 's'}. Load points are session RPE × minutes.`;
  return `<div class="tld-page">
    <header class="tld-head">
      <h1 class="rc-title">Training load</h1>
      <p class="rc-sub">Today · ${esc(humanLongDay(todayISO))} · Last 7 days compared with your previous 4 weeks</p>
    </header>
    <section class="tld-summary" aria-labelledby="tldSummaryTitle">
      <p class="rc-kicker" id="tldSummaryTitle">Last 7 days · sRPE load points</p>
      <div class="tld-summary__figures">
        <div><span>Resistance</span><strong>${esc(String(Math.round(s.resistanceLoad7)))} <small>load pts</small></strong><small>${esc(strengthMinutes)} strength training</small></div>
        <div><span>Cardio &amp; conditioning</span><strong>${esc(String(Math.round(s.cardiovascularRatedLoad7)))} <small>load pts</small></strong><small>${esc(runMinutes)} running${Number(s.conditioningMinutes7) > 0 ? ` · ${esc(conditioningMinutes)} conditioning` : ''}</small></div>
      </div>
      <p class="tld-summary__text">${esc(summaryLine)}</p>
    </section>
    ${weeklyChart(load)}
    ${dailyChart(load)}
    ${comparisonHTML(load)}
    ${mixHTML(load)}
    ${muscleHTML(load)}
    ${effortDisclosure(load)}
    ${methodDisclosure(load)}
  </div>`;
}

export function renderTrainingLoadDetail(state) {
  const container = document.getElementById('trainingLoadDetail');
  if (!container) return;
  container.innerHTML = trainingLoadDetailHTML(state);
  initInteractiveBarCharts(container);
}
