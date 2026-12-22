// @ts-check
// =============================================================================
// HYBRID SCORE — UI BUILDERS (js/brain/hybrid-score/ui.js)
//
// Pure HTML-string builders for the retained compatibility detail. The Home
// hero is retired; the score calculation and history stay intact.
// =============================================================================
import { PILLAR_META } from './config.js';
import { dailySeries, bucketedTrend } from './history.js';
import { computeDials } from './dials.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The 3 dials the 8 pillars collapse into — the human-holdable default view.
const DIAL_COLOR = { train: '#3b82f6', recover: '#10b981', progress: '#f59e0b' };

// Compact TRAIN / RECOVER / PROGRESS row. Pure; reads the pillars off `r`.
export function dialsRow(r) {
  const dials = computeDials(r);
  return `<div class="hs-dials">${dials.map(d => {
    const shown = d.score == null ? '· ·' : d.score;
    const w = d.score == null ? 0 : d.score;
    const c = DIAL_COLOR[d.id] || 'var(--hs-accent, #94a3b8)';
    return `<div class="hs-dial">
      <div class="hs-dial__val">${esc(shown)}</div>
      <div class="hs-dial__lbl">${esc(d.label)}</div>
      <div class="hs-dial__track"><div class="hs-dial__fill" style="width:${w}%;background:${c}"></div></div>
    </div>`;
  }).join('')}</div>`;
}

// Circular SVG gauge. `size` px. score null → calibrating dashes.
export function gaugeSVG(score, color, size = 132) {
  const r = 52, C = 2 * Math.PI * r;
  const pct = typeof score === 'number' ? Math.max(0, Math.min(100, score)) : 0;
  const offset = C * (1 - pct / 100);
  const shown = typeof score === 'number' ? score : '· ·';
  return `
  <svg class="hs-gauge__svg" width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="Hybrid Score ${esc(shown)} out of 100">
    <circle cx="60" cy="60" r="${r}" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="10"/>
    <circle class="hs-gauge__arc" cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="10"
            stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
            transform="rotate(-90 60 60)"/>
    <text x="60" y="58" text-anchor="middle" class="hs-gauge__num" fill="var(--text-inverse,#f8fafc)">${esc(shown)}</text>
    <text x="60" y="76" text-anchor="middle" class="hs-gauge__den" fill="var(--text-muted,#94a3b8)">/ 100</text>
  </svg>`;
}

function deltaChip(delta) {
  if (delta == null) return `<span class="hs-delta hs-delta--flat">New today</span>`;
  if (delta === 0) return `<span class="hs-delta hs-delta--flat">± 0 today</span>`;
  const up = delta > 0;
  return `<span class="hs-delta hs-delta--${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${up ? '+' : ''}${delta} today</span>`;
}

function momentumChip(m) {
  const icon = m.dir === 'up' ? '↗' : m.dir === 'down' ? '↘' : '→';
  return `<span class="hs-momentum hs-momentum--${m.dir}">${icon} ${esc(m.label)}</span>`;
}

// ---- INSIGHTS DETAIL -------------------------------------------------------
function driverRow(d) {
  const up = d.points > 0;
  return `<li class="hs-driver hs-driver--${d.tone}">
    <span class="hs-driver__pts" style="color:${up ? 'var(--color-green)' : 'var(--color-red)'}">${up ? '+' : ''}${d.points}</span>
    <span class="hs-driver__label">${esc(d.label)}</span>
  </li>`;
}

function pillarBar(key, p) {
  const meta = PILLAR_META[key];
  if (!p || p.score == null) {
    return `<div class="hs-pillar hs-pillar--empty"><span class="hs-pillar__label">${meta.icon} ${meta.label}</span><span class="hs-pillar__na">No data</span></div>`;
  }
  const contrib = p.contribution || 0;
  const chip = contrib === 0 ? '±0' : `${contrib > 0 ? '+' : ''}${contrib}`;
  const chipColor = contrib > 0 ? 'var(--color-green)' : contrib < 0 ? 'var(--color-red)' : 'var(--text-muted)';
  const signals = Array.isArray(p.signals) ? p.signals.filter(Boolean) : [];
  return `
  <details class="hs-pillar">
    <summary class="hs-pillar__summary">
      <span class="hs-pillar__top">
        <span class="hs-pillar__label">${meta.icon} ${meta.label}</span>
        <span class="hs-pillar__score">${p.score}<span class="hs-pillar__chip" style="color:${chipColor}">${chip}</span></span>
      </span>
      <span class="hs-pillar__track"><span class="hs-pillar__fill" style="width:${p.score}%;background:${meta.color}"></span></span>
      ${signals[0] ? `<span class="hs-pillar__sig">${esc(signals[0])} · Tap to explain</span>` : ''}
    </summary>
    <ul class="hs-pillar__signals">${signals.map(signal => `<li>${esc(signal)}</li>`).join('') || '<li>No supporting signal was available.</li>'}</ul>
  </details>`;
}

export function sparkline(values, color) {
  if (!values || values.length < 2) return '';
  const max = Math.max(...values, 100), min = Math.min(...values, 0);
  const span = max - min || 1;
  const w = 100, h = 28;
  const pts = values.map((v, i) => `${(i / (values.length - 1) * w).toFixed(1)},${(h - ((v - min) / span) * h).toFixed(1)}`).join(' ');
  return `<svg class="hs-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function detailHTML(r, state) {
  const color = r.band.color;
  if (!r.hasData) {
    return `<div class="hs-detail">
      <div class="hs-detail__hero">${gaugeSVG(r.score, color, 150)}<div class="hs-status" style="color:${color}">Calibrating</div></div>
      <p class="hs-calib center">${esc(r.recommendation)}</p>
    </div>`;
  }

  const drivers = r.drivers.slice(0, 6).map(driverRow).join('');
  const pillarKeys = ['consistency', 'recovery', 'strength', 'endurance', 'load', 'momentum', 'body', 'lifestyle'];
  const pillars = pillarKeys
    .filter(k => !r.goalWeights || r.goalWeights[k] > 0)
    .map(k => pillarBar(k, r.pillars[k])).join('');

  const daily = dailySeries(state, 30);
  const weekly = bucketedTrend(state, 'week').slice(-8);
  const weeklyBars = weekly.map(b => `<div class="hs-wk"><div class="hs-wk__bar" style="height:${b.avg}%;background:${color}"></div><span class="hs-wk__lbl">${esc(b.label)}</span></div>`).join('');

  // E7 — "why it changed": the pillars that moved the score since yesterday.
  const whyChanged = (r.delta != null && Array.isArray(r.deltaBreakdown) && r.deltaBreakdown.length)
    ? `<article class="card-dark p-3 mb-3">
         <div class="hs-why__head">
           <span class="hs-why__k">Since yesterday</span>
           <span class="hs-why__total ${r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : ''}">${r.delta > 0 ? '+' : ''}${r.delta}</span>
         </div>
         <ul class="hs-why">${r.deltaBreakdown.slice(0, 5).map(d => `
           <li class="hs-why__row">
             <span class="hs-why__pts" style="color:${d.delta > 0 ? 'var(--color-green)' : 'var(--color-red)'}">${d.delta > 0 ? '+' : ''}${d.delta}</span>
             <span class="hs-why__label">${esc(d.label)} ${d.delta > 0 ? 'improved' : 'slipped'}</span>
           </li>`).join('')}</ul>
       </article>`
    : '';

  return `
  <div class="hs-detail">
    <div class="hs-detail__hero">
      ${gaugeSVG(r.score, color, 150)}
      <div class="hs-detail__meta">
        <div class="hs-status" style="color:${color}">${esc(r.band.status)}</div>
        <div class="muted">${esc(r.goalLabel || 'Hybrid focus')}</div>
        <div class="hs-chips">${deltaChip(r.delta)} ${momentumChip(r.momentum)}</div>
        <div class="hs-confidence__row muted">Confidence ${r.confidence}% · based on the data you've logged</div>
      </div>
    </div>

    ${dialsRow(r)}

    ${whyChanged}
    <div class="hs-action hs-action--detail">
      <span class="hs-action__k">Do this next</span>
      <span class="hs-action__v">${esc(r.recommendation)}</span>
    </div>

    <button class="hs-share-btn" data-action="share-score-card" aria-label="Share your Hybrid Score card">
      <span class="hs-share-btn__icon">↗</span> Share your Score
    </button>

    <h3 class="section-header">Why your score is ${r.score} today</h3>
    <ul class="hs-drivers">${drivers || '<li class="hs-driver hs-driver--neutral">Balanced day — no single factor dominated.</li>'}</ul>

    <details class="hs-underhood">
      <summary class="hs-underhood__summary">Under the hood · goal-weighted pillars</summary>
      <div class="hs-pillars">${pillars}</div>
    </details>

    ${daily.length >= 2 ? `<h3 class="section-header mt-4">Trend</h3>
    <article class="card-dark p-3">
      <div class="hs-trend__label">Last ${daily.length} days</div>
      ${sparkline(daily, color)}
      ${weekly.length >= 2 ? `<div class="hs-weekly">${weeklyBars}</div>` : ''}
    </article>` : ''}
  </div>`;
}
