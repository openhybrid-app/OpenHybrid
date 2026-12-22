// @ts-check
// =============================================================================
// READINESS BAND (js/analytics/views/view-readiness.js)
//
// Presentation only. Every number comes from buildReadinessBandModel, which
// reads the one shared readiness snapshot. The band is TODAY-scoped on purpose
// (like Pulse is the current calendar week), so it names the real date instead
// of borrowing the hub's 30D/3M range.
// =============================================================================
import { band, stateBlock } from './band-kit.js';
import { progressDetailFor } from '../progress-sections.js';
import { esc } from './screen-kit.js';

/**
 * @param {ReturnType<import('../readiness-band.js').buildReadinessBandModel>|null} model
 * @param {{ error?: string|null }} [options]
 */
export function renderReadiness(model, options = {}) {
  if (options.error) {
    return band({
      id: 'readiness',
      detail: progressDetailFor('readiness'),
      eyebrow: 'Readiness',
      title: 'Readiness',
      body: stateBlock('error', {
        message: 'We could not calculate today\'s readiness.',
        detail: options.error,
        retry: { label: 'Try again' },
      }),
    });
  }

  if (!model) {
    return band({
      id: 'readiness',
      detail: progressDetailFor('readiness'),
      eyebrow: 'Readiness',
      title: 'Readiness',
      body: stateBlock('loading', { height: 150 }),
    });
  }

  if (model.baselineBuilding) {
    const message = model.recommendation || 'Keep logging your workouts so we can learn your usual training load.';
    const checkinDone = '<p class="pg-readiness__done">Check-in logged today</p>';
    return band({
      id: 'readiness',
      detail: progressDetailFor('readiness'),
      eyebrow: 'Readiness',
      title: 'Readiness',
      sub: `Today · ${model.dateLabel}`,
      chip: 'Building your baseline',
      body: stateBlock('empty', {
        message,
        ...(model.checkInDone ? {} : { action: { label: 'Log wellness check-in', action: 'open-wellness-checkin' } }),
      }) + (model.checkInDone ? checkinDone : ''),
      ariaLabel: `Today's readiness: Building your baseline. ${message}`,
    });
  }

  if (!model.hasData) {
    return band({
      id: 'readiness',
      detail: progressDetailFor('readiness'),
      eyebrow: 'Readiness',
      title: 'Readiness',
      value: 'No signals',
      sub: `Today · ${model.dateLabel}`,
      // An honest empty state is also the one place Progress can offer the
      // 30-second check-in the score actually needs.
      body: stateBlock('empty', {
        message: 'No recovery signals in the last two days. A 30-second check-in gives today a read.',
        action: { label: 'Log wellness check-in', action: 'open-wellness-checkin' },
      }),
    });
  }

  const hint = model.limiting
    ? ` · <span class="pg-readiness__hint">${esc(model.limiting)} is limiting</span>`
    : '';
  const signals = model.signals.length
    ? `<p class="pg-readiness__signals">${model.signals
      .map((item) => `${esc(item.label)} ${esc(item.value)}`)
      .join(' · ')}</p>`
    : '';
  const checkin = model.checkInDone
    ? '<p class="pg-readiness__done">Check-in logged today</p>'
    : `<div class="pg-band__actions">
        <button type="button" class="pg-band__action" data-action="open-wellness-checkin">Log wellness check-in</button>
      </div>`;

  const body = `
    <p class="pg-readiness__status">${esc(model.status)}${hint}</p>
    ${signals}
    ${checkin}`;

  return band({
    id: 'readiness',
    detail: progressDetailFor('readiness'),
    eyebrow: 'Readiness',
    title: 'Readiness',
    value: String(model.score),
    valueUnit: '/100',
    sub: `Today · ${model.dateLabel}`,
    chip: model.inputCount
      ? `${model.inputCount} signal${model.inputCount === 1 ? '' : 's'}`
      : '',
    ariaLabel: `Today's readiness: ${model.score} out of 100, ${model.status}${model.limiting ? `, ${model.limiting} is limiting` : ''}`,
    body,
  });
}
