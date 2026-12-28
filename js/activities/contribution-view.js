// @ts-check
// =============================================================================
// ACTIVITY CONTRIBUTION VIEW (js/activities/contribution-view.js)
//
// Athlete-facing "How was this calculated?" explanation over the canonical
// contribution model. Plain Studio disclosure markup; no new styles or stores.
// =============================================================================
import { escapeHtml as esc } from '../util.js';

function fmtMinutes(value) {
  const n = Math.max(0, Number(value) || 0);
  if (!n) return '';
  if (n < 60) return `${Math.round(n)} min`;
  const h = Math.floor(n / 60);
  const m = Math.round(n % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

function fmtNumber(value, digits = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  const factor = 10 ** digits;
  return String(Math.round(n * factor) / factor);
}

function fmtDistance(meters) {
  const n = Number(meters);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1000) return `${(n / 1000).toFixed(2)} km`;
  return `${Math.round(n)} m`;
}

function confidenceLabel(confidence) {
  return {
    high: 'Good evidence — duration, effort and sensor physiology present',
    moderate: 'Partial evidence — duration plus effort or physiology',
    limited: 'Limited evidence — duration or physiology only',
    none: 'No usable calculation evidence',
  }[confidence] || 'Limited evidence';
}

/**
 * Render the transparency disclosure for one canonical activity contribution.
 * @param {ReturnType<import('./accounting.js').buildActivityContributionModel>} model
 */
export function renderActivityContributionHTML(model) {
  if (!model) return '';
  if (!model.included) {
    const reason = model.detail || model.reason || 'This record is not counted as a separate physical session.';
    return `<details class="actd-fold actd-contribution" data-activity-contribution>
      <summary>How was this calculated?</summary>
      <p class="actd-note">Not included as a separate session: ${esc(reason)}</p>
    </details>`;
  }
  const m = model.metrics;
  const rows = [];
  const add = (label, value) => { if (value) rows.push(`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`); };
  if (m.strengthMinutes > 0) add('Strength training', fmtMinutes(m.strengthMinutes));
  if (m.runningMinutes > 0) add('Running', [fmtMinutes(m.runningMinutes), fmtDistance(m.distanceM)].filter(Boolean).join(' · '));
  if (m.walkingMinutes > 0) add('Walking', [fmtMinutes(m.walkingMinutes), fmtDistance(m.distanceM)].filter(Boolean).join(' · '));
  if (m.conditioningMinutes > 0) add('Conditioning (F45 / HIIT / functional)', fmtMinutes(m.conditioningMinutes));
  if (m.enduranceMinutes > 0) add('Other endurance', [fmtMinutes(m.enduranceMinutes), fmtDistance(m.distanceM)].filter(Boolean).join(' · '));
  if (m.motorisedMinutes > 0) add('Motorised sport', [fmtMinutes(m.motorisedMinutes), m.recordedDistanceM > 0 ? `${fmtDistance(m.recordedDistanceM)} recorded (not human-powered)` : ''].filter(Boolean).join(' · '));
  if (m.mindBodyMinutes > 0) add('Mind-body', fmtMinutes(m.mindBodyMinutes));
  if (m.otherMinutes > 0) add('Other activity', fmtMinutes(m.otherMinutes));
  if (!rows.length) add('Training duration', 'No duration recorded');
  add('Session-RPE load', m.rpeKnown
    ? `${fmtNumber(m.sRpeLoad, 1)} load points (${fmtNumber(m.rpe, 1)} RPE × ${fmtNumber(m.durationMinutes, 1)} min) · calculated from athlete-entered effort and recorded duration`
    : 'Not calculated — session RPE not recorded, so effort is unknown rather than zero');
  add('High-intensity exposure', m.highIntensityMinutes != null
    ? `${fmtNumber(m.highIntensityMinutes, 1)} min in HR zones 4–5 · device-recorded zones`
    : 'No HR-zone data — unavailable, not zero');
  if (m.providerTrainingLoad != null) add('Provider training load', `${fmtNumber(m.providerTrainingLoad, 0)} · device estimate in owner-specific units, kept separate from sRPE`);
  const duplicateHTML = model.duplicateCandidates?.length
    ? `<p class="actd-note actd-contribution__warning"><strong>Possible duplicate:</strong> ${esc(model.duplicateCandidates.map((entry) => entry.reason).join(' '))} Both records remain counted until you review or link them.</p>`
    : '';
  const reconciledHTML = model.reconciliation?.length
    ? `<p class="actd-note">${esc(model.reconciliation.map((entry) => entry.reason || 'Reconciled to one canonical session.').join(' '))}</p>`
    : '';
  const subtype = model.activitySubtypeLabel ? ` · ${model.activitySubtypeLabel}` : '';
  const originLabel = model.dataOrigin === 'user-entered'
    ? 'User-entered duration/effort'
    : model.dataOrigin === 'recording + user/app metadata'
      ? 'Measured device recording + user/app metadata'
      : 'App-logged session data';
  return `<details class="actd-fold actd-contribution" data-activity-contribution>
    <summary>How was this calculated?</summary>
    <div class="actd-contribution__body">
      <p class="actd-note"><strong>${esc(model.title || 'Activity')}</strong> · ${esc(model.localDate || '')}${esc(subtype)} · counted once as ${esc(String(model.category || 'activity'))}.</p>
      <dl class="actd-facts">${rows.join('')}</dl>
      <p class="actd-note"><strong>Evidence:</strong> ${esc(confidenceLabel(model.confidence))} · ${esc(originLabel)}${model.completenessPct != null ? ` · ${esc(String(model.completenessPct))}% of core fields present` : ''}.</p>
      ${duplicateHTML}
      ${reconciledHTML}
      ${model.missingEvidence?.length ? `<ul class="actd-note">${model.missingEvidence.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
      ${model.limitations?.length ? `<ul class="actd-note">${model.limitations.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
    </div>
  </details>`;
}

export { fmtMinutes as formatContributionMinutes };
