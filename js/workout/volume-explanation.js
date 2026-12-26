// @ts-check
// =============================================================================
// VOLUME EXPLANATION (js/workout/volume-explanation.js)
//
// Pure presentation for working-volume explanations shared by the active
// workout sheet, Finish review, History recap and activity details. Accounting
// itself stays owned by `volume-accounting.js` / `canonical-volume.js`; this
// module only formats the model those owners produce.
// =============================================================================
import { escapeHtml, plural } from '../util.js';
import { fromCanonicalWeight, normalizeWeightUnit } from '../metrics/weight-unit.js';

const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;

export function formatVolumeKg(kg, unit) {
  const display = fromCanonicalWeight(kg, unit);
  const value = Math.abs(Number(display) || 0) < 0.05 ? 0 : Number(display) || 0;
  const rounded = Math.round(value * 10) / 10;
  const label = normalizeWeightUnit(unit) === 'lbs' ? 'lbs' : 'kg';
  return `${rounded.toLocaleString('en-AU', { maximumFractionDigits: 1 })} ${label}`;
}

/**
 * Render a transparent breakdown of working volume. Rows can be interactive
 * (active-workout jump buttons) or static (recap / historical activity detail).
 *
 * @param {any} model
 * @param {{ interactive?: boolean, caption?: string }} [options]
 */
export function volumeExplanationHTML(model, options = {}) {
  const unit = model?.unit || 'kg';
  const interactive = options.interactive !== false;
  if (!model?.hasWork) {
    return `<div class="vol-breakdown-empty" data-volume-explanation-empty>
      <p class="vol-breakdown-empty__title">No completed sets yet</p>
      <p class="vol-breakdown-empty__copy">Tick a working set and its volume appears here. Warm-ups, assistance and body mass never count toward working volume.</p>
    </div>`;
  }
  const rows = model.rows.map((row) => {
    const structuredSets = Number(row.structuredSets) || 0;
    const structuredSegments = Number(row.structuredSegments) || 0;
    const workingLabel = structuredSets > 0
      ? `${row.workingSets} working-set ${plural(row.workingSets, 'equivalent')} · ${structuredSets} structured (${structuredSegments} segment${structuredSegments === 1 ? '' : 's'}, counted once)`
      : `${row.workingSets} ${plural(row.workingSets, 'working set')}`;
    const metaBits = [workingLabel];
    if (row.totalReps > 0) metaBits.push(`${row.totalReps} ${plural(row.totalReps, 'rep')}`);
    const extra = [];
    if (row.partialSets > 0) {
      const partialVolume = Number(row.partialVolumeKg) > 0 ? ` · ${formatVolumeKg(row.partialVolumeKg, unit)}` : '';
      extra.push(`${row.partialSets} partial side${row.partialSets === 1 ? '' : 's'}${partialVolume} not counted`);
    }
    if (row.warmupSets > 0) extra.push(`${row.warmupSets} warm-up${row.warmupSets === 1 ? '' : 's'} excluded`);
    const rowVolume = Number(row.workingVolumeKg) > 0 ? formatVolumeKg(row.workingVolumeKg, unit) : 'No external load';
    const copy = `<span class="vol-breakdown-row__copy">
          <strong>${escapeHtml(row.liftName)}</strong>
          <small>${escapeHtml(metaBits.join(' · '))}</small>
          ${extra.length ? `<span class="vol-breakdown-row__extra">${escapeHtml(extra.join(' · '))}</span>` : ''}
        </span>
        <span class="vol-breakdown-row__value">${escapeHtml(rowVolume)}</span>`;
    return `<li class="vol-breakdown-row">
      ${interactive
        ? `<button type="button" class="vol-breakdown-row__btn" data-sheet-action="jump" data-liftname="${escapeHtml(row.liftName)}" aria-label="Go to ${escapeHtml(row.liftName)} in the workout">${copy}</button>`
        : `<div class="vol-breakdown-row__btn vol-breakdown-row__btn--static">${copy}</div>`}
    </li>`;
  }).join('');
  const structuredTotal = Number(model.totals.structuredWorkingSets) || 0;
  const workingSetsLabel = structuredTotal > 0
    ? `${model.totals.workingSets} working-set ${plural(model.totals.workingSets, 'equivalent')}`
    : `${model.totals.workingSets} ${plural(model.totals.workingSets, 'working set')}`;
  const notes = [];
  const partialSets = Number(model.totals.partialSets) || 0;
  if (partialSets > 0) {
    const partialVolume = Number(model.totals.partialVolumeKg) > 0 ? ` (${formatVolumeKg(model.totals.partialVolumeKg, unit)})` : '';
    notes.push(`${partialSets} partial-side set${partialSets === 1 ? '' : 's'}${partialVolume} shown separately — not counted as working volume`);
  }
  const warmupSets = Number(model.totals.warmupSets) || 0;
  if (warmupSets > 0) notes.push(`${warmupSets} warm-up${warmupSets === 1 ? '' : 's'} excluded from working volume`);
  if (structuredTotal > 0) notes.push(`${structuredTotal} structured set${structuredTotal === 1 ? '' : 's'} count once as working-set equivalents; each completed segment's work is summed once`);
  const caption = options.caption
    || 'Working sets count full completed sets; structured sets count once and each completed segment is summed once. Warm-ups, assistance and body mass never add to working volume.';
  return `<div class="vol-breakdown" data-volume-breakdown>
    <div class="vol-breakdown__hero">
      <span class="vol-breakdown__label">Working volume</span>
      <strong class="vol-breakdown__total" data-volume-breakdown-total>${escapeHtml(Number(model.totals.workingVolumeKg) > 0 ? formatVolumeKg(model.totals.workingVolumeKg, unit) : 'No external load')}</strong>
      <span class="vol-breakdown__meta" data-volume-breakdown-meta>${workingSetsLabel}${model.totalReps > 0 ? ` · ${model.totalReps} ${plural(model.totalReps, 'rep')}` : ''}</span>
    </div>
    <ul class="vol-breakdown__list" aria-label="Volume by exercise">${rows}</ul>
    ${notes.length ? `<div class="vol-breakdown__notes">${notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}</div>` : ''}
    <p class="vol-breakdown__caption">${escapeHtml(caption)}</p>
  </div>`;
}

export { round1 as roundVolume1 };
