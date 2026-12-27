// @ts-check
// =============================================================================
// UNIFIED HYBRID LOAD VIEW (pure HTML builder, Milestone E)
//
// Presentation only over buildHybridTrainingLoad(). Keeps the distinct stress
// dimensions explicit — no single misleading combined score.
// =============================================================================
import { escapeHtml as esc } from '../util.js';

const num = (value, digits = 0) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return digits > 0 ? n.toFixed(digits) : String(Math.round(n));
};

const minutes = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0 min';
  if (n < 60) return `${Math.round(n)} min`;
  const hours = Math.floor(n / 60);
  const mins = Math.round(n % 60);
  return mins ? `${hours} h ${mins} min` : `${hours} h`;
};

function toleranceRow(tolerance) {
  if (!tolerance) return '';
  return `<div class="hl-tolerance-row">
    <span class="hl-tolerance-row__label">${esc(tolerance.label)}</span>
    <span class="hl-tolerance-row__ratio">${tolerance.ratio == null ? 'Building' : `${tolerance.ratio.toFixed(2)}×`}</span>
    <span class="hl-tolerance-row__meta">${esc(tolerance.text)}</span>
  </div>`;
}

function dimensionCard(id, title, value, sub, body = '', tone = 'neutral') {
  return `<article class="hl-dimension hl-dimension--${tone}" data-dimension="${esc(id)}">
    <div class="hl-dimension__head">
      <span class="hl-dimension__label">${esc(title)}</span>
      <span class="hl-dimension__value">${esc(value)}</span>
    </div>
    ${sub ? `<p class="hl-dimension__sub">${esc(sub)}</p>` : ''}
    ${body}
  </article>`;
}

/**
 * Compact card for the Recovery Overview.
 * @param {ReturnType<import('../metrics/hybrid-load.js').buildHybridTrainingLoad>} model
 */
export function renderHybridLoadCompactHTML(model) {
  if (!model) return '';
  const d = model.dimensions;
  const s = model.summary;
  if (!model.hasData) {
    return `<article class="rec-card hl-card" id="hybridLoadOverview">
      <div class="hl-head"><span class="hl-kicker">Training load dimensions</span><span class="hl-meta">No training logged yet</span></div>
      <p class="hl-empty">Log strength, runs or import an activity to see resistance, conditioning, high-intensity and external-sport context separately.</p>
    </article>`;
  }
  const resistanceSub = d.resistance.sessions7
    ? `${minutes(d.resistance.minutes7)} · ${d.resistance.sessions7} session${d.resistance.sessions7 === 1 ? '' : 's'}${d.resistance.unratedMinutes7 > 0 ? ' · no RPE yet' : ''}`
    : 'No strength work this week';
  const cardioSub = [
    d.cardiovascular.runMinutes7 > 0 ? `${minutes(d.cardiovascular.runMinutes7)} running` : '',
    d.cardiovascular.conditioningMinutes7 > 0 ? `${minutes(d.cardiovascular.conditioningMinutes7)} conditioning` : '',
    d.cardiovascular.externalEnduranceMinutes7 > 0 ? `${minutes(d.cardiovascular.externalEnduranceMinutes7)} other endurance` : '',
  ].filter(Boolean).join(' · ') || 'No endurance or conditioning this week';
  const highValue = d.highIntensity.available
    ? `${minutes(d.highIntensity.zoneMinutes7)} in Z4–5`
    : 'No HR-zone data';
  const highSub = d.highIntensity.available
    ? `${d.highIntensity.recordingsWithZones7} recording${d.highIntensity.recordingsWithZones7 === 1 ? '' : 's'} with zones · ${d.highIntensity.hardRpeSessions7} hard-RPE session${d.highIntensity.hardRpeSessions7 === 1 ? '' : 's'}`
    : `${d.highIntensity.hardRpeSessions7} hard-RPE session${d.highIntensity.hardRpeSessions7 === 1 ? '' : 's'} · zones unavailable`;
  const motorSub = d.externalSport.sessions7
    ? `${d.externalSport.sessions7} session${d.externalSport.sessions7 === 1 ? '' : 's'} · separate from running/cycling`
    : 'None in the last 7 days';
  const grid = `<div class="hl-grid">
    ${dimensionCard('resistance', 'Resistance', `${num(d.resistance.load7)} load pts`, resistanceSub)}
    ${dimensionCard('cardiovascular', 'Cardiovascular', `${num(d.cardiovascular.ratedLoad7)} load pts`, cardioSub)}
    ${dimensionCard('high-intensity', 'High intensity', highValue, highSub)}
    ${dimensionCard('external-sport', 'Motocross / external', minutes(d.externalSport.minutes7), motorSub)}
  </div>`;
  return `<article class="rec-card hl-card" id="hybridLoadOverview">
    <div class="hl-head">
      <span class="hl-kicker">Training load dimensions</span>
      <span class="hl-meta">${s.sessions7} session${s.sessions7 === 1 ? '' : 's'} on ${s.activeDays7} day${s.activeDays7 === 1 ? '' : 's'} · last 7 days</span>
    </div>
    ${grid}
    ${model.ambiguousDuplicateCount > 0 ? `<p class="hl-walk" role="note">Possible duplicate activities need review (${esc(String(model.ambiguousDuplicateCount))}). Both stay counted until linked — they are never auto-merged by date alone.</p>` : ''}
    <p class="hl-walk">${esc(model.walking.minutes7 > 0 ? `Walking: ${minutes(model.walking.minutes7)} tracked separately as time on feet — not equated with intervals.` : 'Walking is tracked separately and never treated as an interval session.')}</p>
    <button type="button" class="rec-link hl-more" data-an-tab="stats" aria-label="Open full training load dimensions">
      <span class="rec-link__body"><span class="rec-link__title">Training load details</span><span class="rec-link__sub">Resistance, conditioning, high intensity, effort coverage and tolerance</span></span>
      <span class="rec-link__arrow" aria-hidden="true">›</span>
    </button>
    <p class="hl-note">Different stress types are kept separate — there is no single combined score. Recent-vs-usual context is not an injury prediction.</p>
  </article>`;
}

/**
 * Full dimensions section for Recovery Stats.
 * @param {ReturnType<import('../metrics/hybrid-load.js').buildHybridTrainingLoad>} model
 */
export function renderHybridLoadFullHTML(model) {
  if (!model) return '';
  const d = model.dimensions;
  const s = model.summary;
  if (!model.hasData) {
    return `<article class="rec-card hl-card" id="hybridLoadSection">
      <div class="hl-head"><span class="hl-kicker">Training load</span><span class="hl-meta">No training logged yet</span></div>
      <p class="hl-empty">Log strength, runs or import an activity to see resistance, conditioning, high-intensity and external-sport load separately.</p>
    </article>`;
  }
  const muscleBody = d.resistance.muscleExposure?.muscles?.length
    ? `<ul class="hl-muscles" aria-label="Muscle-specific strength exposure this week">${d.resistance.muscleExposure.muscles.map((m) => `<li><span>${esc(m.label)}</span><strong>${esc(num(m.credits, 1))} set credit${m.credits === 1 ? '' : 's'}</strong></li>`).join('')}</ul>`
    : '<p class="hl-subnote">No logged strength sets this calendar week.</p>';

  const loadBars = [
    ['Strength', d.resistance.load7, d.resistance.load28],
    ['Cardio', d.cardiovascular.ratedLoad7, d.cardiovascular.ratedLoad28],
  ];

  return `<article class="rec-card hl-card" id="hybridLoadSection">
    <div class="hl-head">
      <p class="hl-meta">Your own last 7 days compared with 28-day totals · ${s.sessions7} session${s.sessions7 === 1 ? '' : 's'} on ${s.activeDays7} day${s.activeDays7 === 1 ? '' : 's'}</p>
    </div>
    <p class="hl-lede">Each kind of training stress stays visible on its own terms. The app does not collapse them into one composite score.</p>
    <div class="hl-loadbars">
      ${loadBars.map(([label, week, month]) => `<div class="hl-loadbar">
        <span class="hl-loadbar__label">${esc(label)}</span>
        <span class="hl-loadbar__value">${esc(num(week))} <small>/ 7d</small></span>
        <span class="hl-loadbar__meta">${esc(num(month))} / 28d sRPE load</span>
      </div>`).join('')}
    </div>

    <section class="hl-block">
      <h3 class="hl-block__title">Resistance training</h3>
      <div class="hl-kv">
        <span><strong>${esc(num(d.resistance.load7))}</strong> 7-day sRPE load</span>
        <span><strong>${esc(minutes(d.resistance.minutes7))}</strong> logged duration</span>
        <span><strong>${esc(String(d.resistance.sessions7))}</strong> strength session${d.resistance.sessions7 === 1 ? '' : 's'}</span>
        <span><strong>${esc(String(s.hardSessions7))}</strong> hard-effort session${s.hardSessions7 === 1 ? '' : 's'} (RPE ≥ 8)</span>
      </div>
      ${d.resistance.unratedMinutes7 > 0 ? `<p class="hl-subnote">${esc(minutes(d.resistance.unratedMinutes7))} of strength time has no RPE yet, so it stays outside sRPE load rather than being guessed.</p>` : ''}
      <div class="hl-muscle-block">
        <p class="hl-subhead">Muscle-specific exposure</p>
        ${muscleBody}
      </div>
      ${toleranceRow(d.resistance.tolerance)}
      <p class="hl-subnote">${esc(d.resistance.note)}</p>
    </section>

    <section class="hl-block">
      <h3 class="hl-block__title">Cardiovascular &amp; conditioning</h3>
      <div class="hl-kv">
        <span><strong>${esc(num(d.cardiovascular.ratedLoad7))}</strong> 7-day rated load</span>
        <span><strong>${esc(minutes(d.cardiovascular.runMinutes7))}</strong> logged runs</span>
        <span><strong>${esc(minutes(d.cardiovascular.conditioningMinutes7))}</strong> conditioning${d.cardiovascular.conditioningSessions7 ? ` · ${d.cardiovascular.conditioningSessions7} class${d.cardiovascular.conditioningSessions7 === 1 ? '' : 'es'}` : ''}</span>
        <span><strong>${esc(minutes(d.cardiovascular.externalEnduranceMinutes7))}</strong> other endurance${d.cardiovascular.externalEnduranceSessions7 ? ` · ${d.cardiovascular.externalEnduranceSessions7} session${d.cardiovascular.externalEnduranceSessions7 === 1 ? '' : 's'}` : ''}</span>
      </div>
      ${toleranceRow(d.cardiovascular.tolerance)}
      <p class="hl-subnote">${esc(d.cardiovascular.note)}</p>
    </section>

    <section class="hl-block">
      <h3 class="hl-block__title">High-intensity exposure</h3>
      <div class="hl-kv">
        <span><strong>${esc(d.highIntensity.available ? minutes(d.highIntensity.zoneMinutes7) : 'Unavailable')}</strong> in HR zones 4–5</span>
        <span><strong>${esc(String(d.highIntensity.zoneSessions7))}</strong> recording${d.highIntensity.zoneSessions7 === 1 ? '' : 's'} with zone data</span>
        <span><strong>${esc(String(d.highIntensity.hardRpeSessions7))}</strong> session${d.highIntensity.hardRpeSessions7 === 1 ? '' : 's'} at RPE ≥ 8</span>
        <span><strong>${esc(d.highIntensity.teSessions7 ? `${d.highIntensity.teSessions7} · max anaerobic ${d.highIntensity.maxAnaerobicTe7 ?? '—'}` : 'None')}</strong> training-effect recordings</span>
      </div>
      <p class="hl-subnote">${esc(d.highIntensity.note)}</p>
    </section>

    <section class="hl-block">
      <h3 class="hl-block__title">External sport (motocross · enduro · motorcycling)</h3>
      <div class="hl-kv">
        <span><strong>${esc(minutes(d.externalSport.minutes7))}</strong> last 7 days${d.externalSport.sessions7 ? ` · ${d.externalSport.sessions7} session${d.externalSport.sessions7 === 1 ? '' : 's'}` : ''}</span>
        <span><strong>${esc(minutes(d.externalSport.minutes28))}</strong> last 28 days</span>
      </div>
      ${d.externalSport.recent.length ? `<ul class="hl-external-list">${d.externalSport.recent.map((entry) => `<li>
        <span class="hl-external-list__title">${esc(entry.title || entry.activityType)}</span>
        <span class="hl-external-list__meta">${esc(entry.date)} · ${esc(minutes(entry.durationMin))}${entry.highIntensityMin != null ? ` · ${esc(minutes(entry.highIntensityMin))} Z4–5` : ''}${entry.aerobicTe != null ? ` · TE ${esc(num(entry.aerobicTe, 1))}` : ''}</span>
      </li>`).join('')}</ul>` : '<p class="hl-subnote">No motorised sessions in the last 28 days.</p>'}
      <p class="hl-subnote">${esc(d.externalSport.note)}</p>
    </section>

    <section class="hl-block">
      <h3 class="hl-block__title">Session duration by modality</h3>
      <div class="hl-duration-rows">
        <div><span>Strength</span><strong>${esc(minutes(d.duration.strengthMinutes7))}</strong></div>
        <div><span>Running / logged endurance</span><strong>${esc(minutes(d.duration.nonWalkEnduranceMinutes7))}</strong></div>
        <div><span>Conditioning</span><strong>${esc(minutes(d.duration.conditioningMinutes7))}</strong></div>
        <div><span>Other endurance</span><strong>${esc(minutes(d.duration.externalEnduranceMinutes7))}</strong></div>
        <div><span>Mind-body</span><strong>${esc(minutes(d.duration.mindBodyMinutes7))}</strong></div>
        <div><span>Motorised sport</span><strong>${esc(minutes(d.duration.motorisedMinutes7))}</strong></div>
        <div class="hl-duration-rows__walk"><span>Walking (separate)</span><strong>${esc(minutes(d.duration.walkingMinutes7))}</strong></div>
      </div>
      <p class="hl-subnote">${esc(model.walking.note)}</p>
    </section>

    <section class="hl-block">
      <h3 class="hl-block__title">Internal effort &amp; coverage</h3>
      <div class="hl-kv">
        <span><strong>${esc(num(d.internalEffort.perceivedLoad7))}</strong> 7-day sRPE load</span>
        <span><strong>${esc(d.internalEffort.coveragePct == null ? 'No timed sessions' : `${d.internalEffort.coveragePct}%`)}</strong> of timed work rated</span>
        <span><strong>${esc(String(d.internalEffort.ratedSessions7))}</strong> rated session${d.internalEffort.ratedSessions7 === 1 ? '' : 's'}</span>
        <span><strong>${esc(String(d.internalEffort.hardSessions7))}</strong> at RPE ≥ 8</span>
      </div>
      ${(d.internalEffort.unratedStrengthMinutes7 + d.internalEffort.unratedEnduranceMinutes7 + d.internalEffort.unratedExternalMinutes7) > 0 ? `<p class="hl-subnote">Unrated time: ${esc(minutes(d.internalEffort.unratedStrengthMinutes7))} strength · ${esc(minutes(d.internalEffort.unratedEnduranceMinutes7))} endurance · ${esc(minutes(d.internalEffort.unratedExternalMinutes7))} external. It stays outside sRPE rather than being assigned a guessed RPE.</p>` : ''}
      ${d.internalEffort.providerTrainingLoadSessions7 > 0 ? `<p class="hl-subnote">Provider training load: ${esc(num(d.internalEffort.providerTrainingLoad7, 1))} across ${d.internalEffort.providerTrainingLoadSessions7} recording${d.internalEffort.providerTrainingLoadSessions7 === 1 ? '' : 's'} (separate provider units, not mixed with sRPE).</p>` : ''}
      <p class="hl-subnote">${esc(d.internalEffort.note)}</p>
    </section>

    <section class="hl-block">
      <h3 class="hl-block__title">Density &amp; recent tolerance</h3>
      <div class="hl-kv">
        <span><strong>${esc(String(d.density.sessions7))}</strong> sessions on ${esc(String(d.density.activeDays7))} day${d.density.activeDays7 === 1 ? '' : 's'}</span>
        <span><strong>${esc(String(d.density.sessions28))}</strong> sessions in 28 days</span>
      </div>
      <div class="hl-tolerance-list">
        ${toleranceRow(d.density.tolerance.resistance)}
        ${toleranceRow(d.density.tolerance.cardiovascular)}
        ${toleranceRow(d.density.tolerance.conditioning)}
        ${toleranceRow(d.density.tolerance.sessions)}
      </div>
      <p class="hl-subnote">${esc(d.density.note)}</p>
    </section>

    <ul class="hl-limitations">${model.notes.map((note) => `<li>${esc(note)}</li>`).join('')}</ul>
  </article>`;
}

// -----------------------------------------------------------------------------
// Shared plain-language training-load summaries for the redesigned Recovery
// overview and Training load detail page. Presentation only.
// -----------------------------------------------------------------------------
export function loadStatusPhrase(tolerance) {
  if (!tolerance || tolerance.ratio == null) return 'Your usual week is still building';
  if (tolerance.status === 'below') return 'Below your usual week';
  if (tolerance.status === 'near') return 'Near your usual week';
  if (tolerance.status === 'above') return 'Above your usual week';
  return 'Well above your usual week';
}

export function formatMinutes(value) {
  const n = Math.max(0, Number(value) || 0);
  if (!n) return '0 min';
  if (n < 60) return `${Math.round(n)} min`;
  const h = Math.floor(n / 60);
  const m = Math.round(n % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function loadHeadline(load) {
  const summary = load?.summary || {};
  if (!summary.sessions7) return 'No training logged in the last 7 days.';
  const days = summary.activeDays7;
  const sessions = `${summary.sessions7} session${summary.sessions7 === 1 ? '' : 's'} across ${days} day${days === 1 ? '' : 's'}`;
  const r = load.dimensions.resistance.tolerance;
  const c = load.dimensions.cardiovascular.tolerance;
  if (r.ratio == null && c.ratio == null) return `${sessions}. Your usual weekly load is still building.`;
  const lower = (text) => `${text[0].toLowerCase()}${text.slice(1)}`;
  if (r.ratio != null && c.ratio != null) {
    return `${sessions}. Resistance is ${lower(loadStatusPhrase(r))}; cardio is ${lower(loadStatusPhrase(c))}.`;
  }
  if (r.ratio != null) return `${sessions}. Resistance is ${lower(loadStatusPhrase(r))}.`;
  return `${sessions}. Cardio is ${lower(loadStatusPhrase(c))}.`;
}

export function durationMix(load) {
  const d = load?.dimensions?.duration || {};
  const segments = [
    { id: 'strength', label: 'Strength', minutes: Number(d.strengthMinutes7) || 0 },
    { id: 'run', label: 'Running', minutes: Number(d.nonWalkEnduranceMinutes7) || 0 },
    { id: 'conditioning', label: 'F45 & conditioning', minutes: Number(d.conditioningMinutes7) || 0 },
    { id: 'external', label: 'Other endurance', minutes: Number(d.externalEnduranceMinutes7) || 0 },
    { id: 'mindbody', label: 'Mind-body', minutes: Number(d.mindBodyMinutes7) || 0 },
    { id: 'motorised', label: 'Motocross & motorised', minutes: Number(d.motorisedMinutes7) || 0 },
  ].filter((segment) => segment.minutes > 0);
  const total = segments.reduce((sum, segment) => sum + segment.minutes, 0);
  return {
    segments: segments.map((segment) => ({
      ...segment, pct: total > 0 ? Math.max(1, Math.round((segment.minutes / total) * 100)) : 0,
    })),
    total,
  };
}
