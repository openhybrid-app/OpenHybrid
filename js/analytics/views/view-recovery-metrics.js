// @ts-check
// =============================================================================
// ALL RECOVERY METRICS (analytics/views/view-recovery-metrics.js)
//
// Clear secondary route from Recovery's four routine rows (plus dynamic
// exceptions) to every available metric. Each row keeps its sparkline and
// existing metric-detail drilldown; no new data or calculation lives here.
// =============================================================================
import { buildReadinessSnapshot } from '../readiness.js';
import { buildRecoveryBrief, humanLongDay } from '../recovery-overview-model.js';
import { todayKey } from '../../dates.js';
import { metricRowHTML } from './view-recovery.js';

export function recoveryAllMetricsHTML(state, { todayISO = todayKey() } = {}) {
  const today = todayISO;
  const snapshot = buildReadinessSnapshot(state, { todayISO: today });
  const brief = buildRecoveryBrief(snapshot, state, { todayISO: today });
  const rows = Array.isArray(brief.rows) ? brief.rows : [];
  const body = rows.length
    ? `<div class="rc-metrics" id="recoveryAllMetricRows" role="group" aria-label="All recovery metrics compared with your usual range">${rows.map(metricRowHTML).join('')}</div>`
    : `<div class="rc-empty-panel" id="recoveryAllMetricsEmpty"><h2>No recovery metrics yet</h2><p>Connect a service or log a daily check-in to start building your usual range.</p></div>`;
  return `<div class="rc-page rc-metrics-page">
    <header class="rc-head">
      <div>
        <h1 class="rc-title">All recovery metrics</h1>
        <p class="rc-sub">Today · ${escapeText(humanLongDay(today))}</p>
      </div>
    </header>
    <p class="rc-metrics__intro">Every available signal compared with your own recent range. Open a metric for its history, source and method.</p>
    ${body}
    <section class="rc-section rc-more-links" aria-label="More recovery views">
      <button type="button" class="rc-btn rc-btn--quiet" data-action="open-analytics" data-context="recovery-performance" data-parent-context="recovery-metrics">Recovery trends</button>
    </section>
  </div>`;
}

function escapeText(value) {
  return String(value || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function renderRecoveryMetricsList(state) {
  const host = document.getElementById('recoveryMetricsList');
  if (!host) return;
  host.innerHTML = recoveryAllMetricsHTML(state);
}
