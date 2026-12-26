// @ts-check
// ==========================================
// UPGRADED TEMPLATES — HTML SPATIAL BUILDERS
// ==========================================
import { icon } from './ui/icons.js';
import { DAY_NAMES_FULL } from './constants.js';
import { escapeHtml } from './util.js';
import { loadModelForSet, isBodyweightExercise, loadModeShowsWeight, resolvedLoadMode } from './workout/load-mode.js';
import {
  basisLabel, defaultBasisForExercise, isUnilateralExercise, normalizeBasis, perSideRepsLabel, supportsLoadBasis,
} from './workout/load-basis.js';
import { compareWithPrevious, previousSetCompact, setRowNumberLabel } from './workout/set-entry.js';
import { effectiveSetMode } from './workout/set-shape.js';
import { formatDistance, formatDuration, isCompletedSet, isWarmupSet, setConventionLabels, setModeOf } from './set-utils.js';
import { effortCellModel, normalizeEffortMode } from './workout/effort.js';
import { isIndependentSet } from './workout/independent-sides.js';
import { conventionLabelsForModel } from './workout/convention-summary.js';
import { warmupProgressLabel } from './workout/session-progress.js';
// Leaf import: the row template needs the label only. Importing the records
// model here pulled the exercise catalogue and history scan into every render.
import { prKindLabel } from './strength/pr-labels.js';
import { displayWeightString, normalizeWeightUnit } from './metrics/weight-unit.js';
import { buildExerciseFocus } from './workout/exercise-focus.js';


function canonicalRepTargetText(reps) {
  if (!reps || typeof reps !== 'object') return '';
  if (reps.kind === 'fixed') return String(reps.reps);
  if (reps.kind === 'range') return `${reps.min}-${reps.max}`;
  if (reps.kind === 'amrap') return `${reps.min}+`;
  if (reps.kind === 'legacy') return String(reps.text || '');
  return '';
}

function canonicalRepGoalNumber(reps) {
  if (!reps || typeof reps !== 'object') return null;
  if (reps.kind === 'fixed') return Number(reps.reps);
  if (reps.kind === 'range') return Number(reps.max);
  if (reps.kind === 'amrap') return Number(reps.min);
  return null;
}

function segmentTargetSummary(segment, parentShape) {
  if (!segment) return '';
  const repsText = canonicalRepTargetText(segment.reps);
  if (repsText) return repsText;
  if (segment.durationSec != null) return `${segment.durationSec}s`;
  if (segment.distanceM != null) return `${segment.distanceM}m`;
  return parentShape === 'time' ? 'seconds' : parentShape === 'distance' ? 'm' : 'reps';
}

export function buildEmptyWorkoutCard() {
  return `<div class="card-dark empty-state-card empty-workout-card" data-empty-workout>
    <div class="empty-workout-card__icon" aria-hidden="true">${icon('dumbbell', { size: 22 })}</div>
    <div class="empty-workout-card__copy">
      <strong>No strength exercises planned</strong>
      <p>Rest day or a custom session? Add an exercise to log sets — rest timers, previous values and working volume work the same.</p>
    </div>
    <div class="empty-workout-card__actions">
      <button type="button" class="btn-action-block empty-workout-card__primary" data-action="open-add-exercise">+ Add exercise</button>
      <button type="button" class="empty-workout-card__secondary" data-action="start-empty-workout">Start empty workout</button>
    </div>
  </div>`;
}

// `bodyweight` is null when the athlete has never logged one. It used to
// default to 75 kg and was shown in the weight field as if it were theirs.
export function buildSetRow(sData, sIdx, safeLiftName, historicalSetData = null, weightUnit = 'kg', exerciseName = safeLiftName, bodyweight = null, prescribedReps = null, prescribedRepGoal = null, previousSetData = null, roleTag = null, setMode = null, prescribed = null, options = {}) {
  // `historicalSetData` is the VISUAL ghost for this row: normally the previous
  // set's entered values (see ghostForRow). `prescribed` is the coach's target
  // and stays the adherence baseline even when the ghost follows the athlete's
  // own previous set.
  // ST6: `sData.w`, `historicalSetData.w` and `prescribed.w` are STORED
  // KILOGRAMS. The row is a display surface, so every weight below is converted
  // once, here, and nowhere else in the row.
  const unit = normalizeWeightUnit(weightUnit);
  const ghostWeight = historicalSetData?.w ? displayWeightString(historicalSetData.w, unit) : weightUnit;
  const ghostReps   = historicalSetData?.r || prescribedReps || 'reps';
  const type = sData.type || '';
  const mode = setMode || effectiveSetMode(sData, exerciseName, null);
  const typeClass  = type === 'W' ? 'type-warmup' : type === 'D' ? 'type-dropset' : type === 'F' ? 'type-amrap' : '';
  // Effort context is supplied by the cockpit from the saved global settings.
  // Direct template callers that omit it keep the original five-column row
  // (effort off) rather than inventing an effort column in an isolated fixture.
  const effortMode = normalizeEffortMode(options.mode, 'off');
  const showEffortColumn = effortMode !== 'off';
  const warmupRow = type === 'W' || isWarmupSet(sData);
  const showEffortCell = showEffortColumn && (!warmupRow || options.rateWarmupEffort === true);
  const effortModel = showEffortCell ? effortCellModel(sData, effortMode, sIdx) : null;
  const effortMarkup = !showEffortColumn
    ? ''
    : showEffortCell
      ? `<div class="set-entry set-entry--effort">
        <button type="button" class="set-effort-btn ${escapeHtml(effortModel.toneClass)}" data-action="open-effort-picker" data-liftname="${safeLiftName}" data-sidx="${sIdx}" aria-haspopup="dialog" aria-label="${escapeHtml(effortModel.ariaLabel)}" title="${escapeHtml(effortModel.title)}">${escapeHtml(effortModel.text)}</button>
      </div>`
      : '<div class="set-entry set-entry--effort set-entry--effort-empty" aria-hidden="true"></div>';

  const rowState = options.state || null;
  const model = loadModelForSet(exerciseName, rowState, sData);
  const convention = setConventionLabels(sData, weightUnit);
  const modelLabels = conventionLabelsForModel(model, weightUnit);
  const independent = isIndependentSet(sData, model);
  const bodyweightCapable = !convention && isBodyweightExercise(exerciseName, rowState);
  const loadClass = convention ? sData.calc.loadClass : model.loadClass;
  const basisCapable = !convention && supportsLoadBasis(exerciseName);
  // A legacy COMPLETED set has no basis and was counted once -> show Both.
  // A new/blank dumbbell row defaults to Each and is stamped on completion.
  const basis = basisCapable
    ? normalizeBasis(sData.basis || (sData.c ? 'total' : defaultBasisForExercise(exerciseName)))
    : null;
  const restSeconds = Number(sData.restSec);
  const restLabel = sData.restSec == null
    ? 'Rest default'
    : restSeconds <= 0 ? 'Rest off' : `Rest ${Math.floor(restSeconds / 60)}:${String(restSeconds % 60).padStart(2, '0')}`;
  const directMode = convention ? sData.calc.loadMode : resolvedLoadMode(sData, exerciseName, rowState);
  const loadState = sData.bw ? 'BW' : (sData.band || (directMode === 'assisted' ? 'assisted' : ''));
  const loadCls = loadState === '' ? 'weighted' : loadState === 'BW' ? 'bw' : loadState;
  const showsWeightField = loadModeShowsWeight(directMode, loadClass);
  const showsAssistSummary = directMode === 'assisted';
  // A card with no weighted/assisted rows omits the whole load column. Mixed
  // cards keep the column aligned with a non-editable summary cell for their
  // unweighted or assisted rows; assisted cards use a read-only Assist cell.
  const keepWeightCell = options.keepWeightCell === true;
  const omitWeightCell = !showsWeightField && !showsAssistSummary && !keepWeightCell;
  const assistStored = Number.parseFloat(sData.assistKg);
  const assistDisplay = Number.isFinite(assistStored) && assistStored > 0
    ? displayWeightString(assistStored, unit) : '';
  const weightReadonlyLabel = directMode === 'assisted'
    ? (assistDisplay ? `Assist ${assistDisplay}${unit}` : sData.band ? `Assist · ${String(sData.band)}` : 'Assist')
    : 'Bodyweight';
  const knownBodyweight = Number.isFinite(Number.parseFloat(bodyweight)) && Number.parseFloat(bodyweight) > 0
    ? Number.parseFloat(bodyweight) : null;
  const effectiveValue = bodyweightCapable && directMode === 'bodyweight' && !sData.w && knownBodyweight != null
    ? displayWeightString(knownBodyweight, unit)
    : (sData.w ? displayWeightString(sData.w, unit) : '');

  // Tier-aware role tag (J&T top set / back-off / plus / target / MRS …). The
  // label is derived from the role STORED on the set (stable across row edits)
  // and matches the completed snapshot in history. Warm-up rows never carry one.
  const hasRole = roleTag && type !== 'W';
  const roleTagHtml = hasRole
    ? `<span class="set-role-tag set-role-tag--${escapeHtml(String(roleTag.role))}${roleTag.emphasis ? ' is-emphasis' : ''}" data-set-role="${escapeHtml(String(roleTag.role))}">${escapeHtml(String(roleTag.label))}</span>`
    : '';

  // Block-2 back-off (weeks 7–11): when the day's top set is known, seed the
  // WEIGHT placeholder with the 85%/90% suggestion and show its source line.
  // data-ghost-default preserves the non-suggestion ghost so clearing the top set
  // restores it (no stale calculated load). A row the athlete has filled keeps
  // its value (never overwritten); the suggestion only ever fills a blank.
  const boSrc = hasRole && roleTag.boSrc ? String(roleTag.boSrc) : '';
  const prescribedDisplay = prescribed?.w != null ? displayWeightString(prescribed.w, unit) : null;
  const ghostDefault = String(prescribedDisplay ?? ghostWeight);
  const weightPlaceholder = (hasRole && roleTag.backoffSuggest != null) ? String(roleTag.backoffSuggest) : String(ghostWeight);
  // The adherence baseline: the same value the placeholder used to carry before
  // it started following the previous set. Kept on the row so true-adherence
  // still measures against the prescription, not against the athlete's last set.
  // The coach's target, and ONLY the target. Falling back to ghostDefault here
  // recorded the athlete's own previous set as the prescription, so adherence
  // measured them against themselves.
  const prescribedPlaceholder = (hasRole && roleTag.backoffSuggest != null)
    ? String(roleTag.backoffSuggest)
    : (prescribedDisplay != null ? prescribedDisplay : '');
  const backoffHint = hasRole && roleTag.backoffHint ? String(roleTag.backoffHint) : '';
  const boAttrs = boSrc
    ? ` data-bo-src="${escapeHtml(boSrc)}" data-bo-pct="${escapeHtml(String(roleTag.boPct ?? ''))}"`
    : '';

  // Canonical v2 target fields (0.41): per-set targets stay distinct from the
  // athlete's entered values. They only shape blank ghosts/placeholders.
  const canonicalWeightDisplay = sData.targetLoadKg != null
    && Number.isFinite(Number(sData.targetLoadKg)) && Number(sData.targetLoadKg) > 0 && showsWeightField
    ? displayWeightString(sData.targetLoadKg, unit) : '';
  const canonicalRepText = canonicalRepTargetText(sData.targetReps);
  const canonicalGoal = canonicalRepGoalNumber(sData.targetReps);
  const rowGhostWeight = canonicalWeightDisplay || ghostWeight;
  const rowGhostReps = canonicalRepText || ghostReps;
  const rowWeightPlaceholder = canonicalWeightDisplay || weightPlaceholder;
  const rowPrescribedGoal = canonicalGoal != null ? canonicalGoal : prescribedRepGoal;
  const rowPrescribedWeight = canonicalWeightDisplay || prescribedPlaceholder;
  const canonicalRest = sData.restSec ?? sData.targetRestSec ?? null;
  const canonicalRestNumber = canonicalRest == null || canonicalRest === '' ? null : Number(canonicalRest);
  const rowRestLabel = canonicalRestNumber == null || !Number.isFinite(canonicalRestNumber)
    ? restLabel
    : canonicalRestNumber <= 0 ? 'Rest off' : `Rest ${Math.floor(canonicalRestNumber / 60)}:${String(canonicalRestNumber % 60).padStart(2, '0')}`;
  const targetMetaBits = [];
  if (sData.targetTempo) targetMetaBits.push(`Tempo ${sData.targetTempo}`);
  if (sData.targetRirMin != null) {
    targetMetaBits.push(sData.targetRirMax != null && Number(sData.targetRirMax) !== Number(sData.targetRirMin)
      ? `RIR ${sData.targetRirMin}–${sData.targetRirMax}`
      : `RIR ${sData.targetRirMin}`);
  }
  if (sData.targetNote) targetMetaBits.push(`Plan note: ${sData.targetNote}`);
  if (sData.targetStatus && sData.targetStatus !== 'resolved') targetMetaBits.push(sData.targetStatus.replace(/-/g, ' '));
  const targetMetaHtml = targetMetaBits.length
    ? `<small class="set-target-meta" data-target-meta>${escapeHtml(targetMetaBits.join(' · '))}</small>` : '';
  const segmentDefsRaw = Array.isArray(sData.targetSegments) && sData.targetSegments.length
    ? sData.targetSegments
    : (Array.isArray(sData.segments) ? sData.segments : []);
  const loggedSegmentsForRow = Array.isArray(sData.segments) ? sData.segments : [];
  const segmentsHtml = segmentDefsRaw.length ? `<div class="set-segments-block" data-set-segments data-segment-count="${segmentDefsRaw.length}">
    ${segmentDefsRaw.map((segment, segIdx) => {
      const logged = loggedSegmentsForRow[segIdx] || {};
      const label = ({ drop: 'Drop', miniSet: 'Mini-set', clusterPiece: 'Cluster piece' })[segment.kind] || 'Segment';
      const target = segmentTargetSummary(segment, mode);
      const targetLoadKg = segment.load?.kg != null ? Number(segment.load.kg) : null;
      const targetLoadDisplay = targetLoadKg != null && Number.isFinite(targetLoadKg) && targetLoadKg > 0
        ? displayWeightString(targetLoadKg, unit) : (canonicalWeightDisplay ? displayWeightString(sData.targetLoadKg, unit) : ghostWeight);
      const restBefore = segment.restBeforeSec != null ? Number(segment.restBeforeSec) : null;
      // Stored live segments use w/r/sec/dist; canonical performed snapshots
      // use loadKg/reps/durationSec/distanceM. Read both so reopening a logged
      // structured row shows and preserves the athlete's actual segment values.
      const loggedLoad = logged.loadKg ?? logged.w;
      const loggedReps = logged.reps ?? logged.r;
      const loggedDuration = logged.durationSec ?? logged.sec;
      const loggedDistance = logged.distanceM ?? logged.dist;
      const loggedWeight = loggedLoad != null && loggedLoad !== '' ? displayWeightString(loggedLoad, unit) : '';
      const loggedValue = mode === 'time'
        ? (loggedDuration != null && loggedDuration !== '' ? formatDuration(loggedDuration) : '')
        : mode === 'distance'
          ? (loggedDistance != null && loggedDistance !== '' ? String(loggedDistance) : '')
          : (loggedReps != null && loggedReps !== '' ? String(loggedReps) : '');
      return `<div class="set-segment-row" data-segment-row="${segIdx}" data-segment-kind="${escapeHtml(segment.kind || 'drop')}">
        <span class="set-segment-label">${escapeHtml(label)} ${segIdx + 1}<small>${escapeHtml(target)}${restBefore != null && restBefore > 0 ? ` · ${restBefore}s rest` : ''}</small></span>
        ${showsWeightField
          ? `<input type="number" inputmode="decimal" class="input-seg-weight-node" data-seg-index="${segIdx}" enterkeyhint="next" aria-label="${escapeHtml(`${label} ${segIdx + 1} load for set ${sIdx + 1}`)}" placeholder="${escapeHtml(String(targetLoadDisplay || ''))}" value="${escapeHtml(loggedWeight)}">`
          : ''}
        <input type="${mode === 'reps' ? 'number' : 'text'}" ${mode === 'reps' ? 'inputmode="numeric"' : mode === 'time' ? 'inputmode="text"' : 'inputmode="decimal"'} class="input-seg-value-node" data-seg-index="${segIdx}" enterkeyhint="next" aria-label="${escapeHtml(`${label} ${segIdx + 1} ${mode === 'time' ? 'time' : mode === 'distance' ? 'distance' : 'reps'} for set ${sIdx + 1}`)}" placeholder="${escapeHtml(target)}" value="${escapeHtml(loggedValue)}">
      </div>`;
    }).join('')}
  </div>` : '';

  // PREVIOUS is a COLUMN now, not a line under the row. It shows the real prior
  // set for this set index — never the prescription or a ghost — because the
  // whole point is comparing today against what actually happened. An em dash
  // means there is no prior set; a blank would read as "still loading".
  // The PREVIOUS column and the comparison are display values too: comparing a
  // stored kilogram against a just-typed pound number would report a 2.2× win.
  const priorLoadMode = previousSetData
    ? (previousSetData.calc?.loadMode || resolvedLoadMode(previousSetData, exerciseName, rowState))
    : null;
  const priorLoadClass = previousSetData?.calc?.loadClass || loadClass;
  const priorShowsWeight = previousSetData ? loadModeShowsWeight(priorLoadMode, priorLoadClass) : false;
  const previousDisplay = previousSetData
    ? {
      ...previousSetData,
      loadMode: priorLoadMode,
      w: priorShowsWeight ? displayWeightString(previousSetData.w, unit) : '',
      ...(previousSetData.assistKg != null && previousSetData.assistKg !== ''
        ? { assistKg: displayWeightString(previousSetData.assistKg, unit) } : {}),
      ...(previousSetData.sides && typeof previousSetData.sides === 'object'
        ? {
          sides: Object.fromEntries(['left', 'right'].map((key) => {
            const side = previousSetData.sides[key];
            if (!side || typeof side !== 'object') return [key, side];
            return [key, {
              ...side,
              ...(side.w != null && side.w !== '' ? { w: displayWeightString(side.w, unit) } : {}),
            }];
          })),
        }
        : {}),
    }
    : null;
  const prev = previousSetCompact(previousDisplay, weightUnit);
  const priorWeight = parseFloat(previousDisplay?.w);
  const priorMode = previousSetData ? setModeOf(previousSetData) : null;
  const priorValue = priorMode === 'time' ? Number(previousSetData?.sec) || 0
    : priorMode === 'distance' ? Number(previousSetData?.dist) || 0
    : parseInt(previousSetData?.r, 10) || 0;
  const currentCompareWeight = showsWeightField && sData.w ? displayWeightString(sData.w, unit) : '';
  const compare = independent ? null : compareWithPrevious(
    { ...sData, w: currentCompareWeight },
    previousDisplay,
  );
  const compareHtml = compare
    ? `<span class="set-cmp set-cmp--${compare.tone}" aria-label="${compare.label}" title="${compare.label}">${compare.glyph}</span>`
    : '';
  const fillAttrs = previousSetData
    ? [
      `data-prev-fill-kg="${escapeHtml(previousSetData.w == null ? '' : String(previousSetData.w))}"`,
      `data-prev-fill-r="${escapeHtml(previousSetData.r == null ? '' : String(previousSetData.r))}"`,
      `data-prev-fill-value="${escapeHtml(priorMode === 'time' ? String(previousSetData.sec ?? '') : priorMode === 'distance' ? String(previousSetData.dist ?? '') : '')}"`,
      `data-prev-fill-assist="${escapeHtml(previousSetData.assistKg == null ? '' : String(previousSetData.assistKg))}"`,
      `data-prev-fill-band="${escapeHtml(previousSetData.band == null ? '' : String(previousSetData.band))}"`,
      `data-prev-fill-bw="${previousSetData.bw ? '1' : ''}"`,
      `data-prev-fill-load-mode="${escapeHtml(String(priorLoadMode || ''))}"`,
      `data-prev-fill-basis="${escapeHtml(String(previousSetData.basis || ''))}"`,
      `data-prev-fill-type="${escapeHtml(String(previousSetData.type || previousSetData.class || ''))}"`,
      `data-prev-fill-mode="${escapeHtml(String(priorMode || ''))}"`,
    ].join(' ')
    : '';
  const prevCol = prev
    ? `<button type="button" class="set-prev-col" data-action="open-set-sheet" data-liftname="${safeLiftName}" data-sidx="${sIdx}" aria-label="${escapeHtml(`${prev.label}. Tap to use this previous set`)}" title="${escapeHtml(prev.label)}" data-prev-w="${Number.isFinite(priorWeight) ? priorWeight : ''}" data-prev-r="${Number.isFinite(parseInt(previousSetData?.r, 10)) ? parseInt(previousSetData?.r, 10) : ''}" data-prev-mode="${priorMode || ''}" data-prev-value="${priorValue || ''}" ${fillAttrs}>${escapeHtml(prev.text)}${compareHtml}</button>`
    : `<span class="set-prev-col is-empty" aria-label="No previous set">—</span>`;
  const noteHtml = sData.note
    ? `<div class="set-note">${escapeHtml(String(sData.note))}</div>`
    : '';
  // Stored set fields arrive from imported state (CSV rows, plan/backup JSON),
  // and `rir`/`type` are copied verbatim by an import. Every dynamic value in
  // the row's start tag is therefore escaped — including the ones whose current
  // writers only ever produce a closed vocabulary.
  //
  // `data-rir` is not read by the app: the set sheet renders its active cell
  // from stored state. It stays as a read-only inspection mirror AND as the
  // imported-content contract's canary for hostile stored RIR escaping
  // (tests/imported_content_rendering.test.js), which no other row attribute
  // covers.
  const rirAttr = sData.rir != null ? sData.rir : (sData.rpe != null ? 10 - sData.rpe : '');
  // G2: unilateral work is logged as ONE total (history and 1RM keep meaning the
  // total); the row states the per-side split so a side is never ambiguous.
  // WLC-04: hints render in a dedicated full-width detail line outside input
  // cells, so all controls share the same row height and vertical alignment.
  const unilateral = !independent && !convention && isUnilateralExercise(exerciseName) && mode === 'reps';
  const recordedConvention = convention && [
    directMode === 'weighted' ? convention.weight : null,
    mode === 'reps' ? convention.reps : null,
  ].filter(Boolean).join(' · ');
  const detailHints = [
    recordedConvention ? `<small class="set-per-side">${escapeHtml(recordedConvention)}</small>` : '',
    unilateral ? `<small class="set-per-side" data-per-side aria-live="polite">${escapeHtml(perSideRepsLabel(sData.r) || 'total reps')}</small>` : '',
    boSrc ? `<small class="set-backoff-hint">${escapeHtml(backoffHint)}</small>` : '',
    targetMetaHtml,
  ].filter(Boolean).join('');
  const detailHtml = detailHints ? `<div class="set-row-detail">${detailHints}</div>` : '';

  const sideRowMarkup = (key) => {
    const side = sData.sides && typeof sData.sides === 'object' && sData.sides[key] && typeof sData.sides[key] === 'object'
      ? sData.sides[key] : {};
    const sideLabel = key === 'left' ? 'Left' : 'Right';
    const sideShort = key === 'left' ? 'L' : 'R';
    const sideCompleted = isCompletedSet(side);
    const sideWeightValue = side.w != null && String(side.w).trim() !== '' ? displayWeightString(side.w, unit) : '';
    const sideValue = mode === 'time'
      ? (side.sec ? formatDuration(side.sec) : '')
      : mode === 'distance' ? (side.dist ?? '') : (side.r ?? '');
    const sideEffort = showEffortCell ? effortCellModel(side, effortMode, sIdx) : null;
    const effortButton = sideEffort
      ? `<button type="button" class="set-effort-btn side-effort-btn ${escapeHtml(sideEffort.toneClass)}" data-action="open-effort-picker" data-liftname="${safeLiftName}" data-sidx="${sIdx}" data-side="${key}" aria-haspopup="dialog" aria-label="${escapeHtml(`${sideLabel} ${sideEffort.ariaLabel}`)}" title="${escapeHtml(`${sideLabel}: ${sideEffort.title}`)}">${escapeHtml(sideEffort.text)}</button>`
      : '';
    const weightInput = showsWeightField
      ? `<input type="number" inputmode="decimal" class="input-side-weight-node" data-side="${key}" enterkeyhint="next" data-display-value="${escapeHtml(sideWeightValue)}" aria-label="${escapeHtml(`${sideLabel} ${convention ? convention.weight : modelLabels.weight} for set ${sIdx + 1}`)}" placeholder="${escapeHtml(convention ? '' : rowGhostWeight)}" value="${escapeHtml(sideWeightValue)}">`
      : (showsAssistSummary
        ? `<span class="set-load-readonly" aria-label="${escapeHtml(`${sideLabel} assistance: ${weightReadonlyLabel}`)}">${escapeHtml(weightReadonlyLabel)}</span>`
        : '');
    const valueInput = mode === 'time'
      ? `<input type="text" inputmode="text" autocapitalize="off" spellcheck="false" class="input-side-value-node" data-side="${key}" enterkeyhint="next" aria-label="${escapeHtml(`${sideLabel} time for set ${sIdx + 1} (MM:SS)`)}" placeholder="${sData.targetSec != null ? escapeHtml(formatDuration(sData.targetSec)) : '0:00'}" value="${escapeHtml(sideValue)}">`
      : mode === 'distance'
        ? `<input type="number" inputmode="decimal" class="input-side-value-node" data-side="${key}" enterkeyhint="next" aria-label="${escapeHtml(`${sideLabel} distance for set ${sIdx + 1} (metres)`)}" placeholder="${sData.targetDist != null ? escapeHtml(formatDistance(sData.targetDist)) : 'm'}" value="${escapeHtml(String(sideValue))}">`
        : `<input type="number" inputmode="numeric" class="input-side-value-node" data-side="${key}" enterkeyhint="next" aria-label="${escapeHtml(`${sideLabel} ${convention?.reps || modelLabels.reps || 'Reps'} for set ${sIdx + 1}`)}" placeholder="${escapeHtml(String(rowGhostReps))}" value="${escapeHtml(String(sideValue))}">`;
    return `<div class="set-side-row${sideCompleted ? ' is-complete' : ''}" data-side-row="${key}">
      <span class="set-side-tag" aria-hidden="true">${sideShort}</span>
      ${weightInput}
      ${valueInput}
      <span class="side-effort-cell" aria-hidden="${showEffortCell ? 'false' : 'true'}">${effortButton || (showEffortColumn ? '<span class="set-entry--effort-empty side-effort-empty" aria-hidden="true"></span>' : '')}</span>
      <label class="gym-check-wrap set-side-check-wrap">
        <input type="checkbox" class="side-check" data-action="toggle-side-check" data-side="${key}" aria-label="${escapeHtml(`${sideLabel} side of set ${sIdx + 1} complete`)}" ${sideCompleted ? 'checked' : ''}>
        <span class="gym-check-icon">✓</span>
      </label>
    </div>`;
  };
  const independentMarkup = independent
    ? `<div class="set-sides-block" data-independent-sides>
        <span class="set-sides-head" aria-hidden="true"><span>Side</span><span>Load</span><span>Value</span><span>${showEffortColumn ? (effortMode === 'rpe' ? 'RPE' : 'RIR') : ''}</span><span>Done</span></span>
        ${sideRowMarkup('left')}
        ${sideRowMarkup('right')}
      </div>`
    : '';
  const independentClasses = independent ? ' is-independent-sides' : '';
  const modelWeightAria = convention ? convention.weight : (directMode === 'banded' ? 'Band load' : (loadClass !== 'external-load' && directMode === 'weighted' ? 'Added load' : `Weight (${weightUnit}${modelLabels.weightSuffix || ''})`));
  const modelRepsAria = convention?.reps || modelLabels.reps || 'Reps';

  return `<div class="set-row-shell" data-set-row-shell data-set-index="${sIdx}">
    <div class="cockpit-set-row ${sData.c ? 'is-complete' : ''} ${typeClass} ${sData.isPR ? 'is-pr' : ''}${omitWeightCell ? ' set-row--no-weight' : ''}${showEffortColumn ? ' set-row--has-effort' : ''}${independentClasses}"${hasRole ? ` data-set-role="${escapeHtml(String(roleTag.role))}"` : ''}${boAttrs} data-set-index="${sIdx}" data-set-mode="${escapeHtml(String(mode))}" data-load-mode="${escapeHtml(String(directMode))}" data-effort-mode="${effortMode}"${independent ? ' data-side-logging="independent"' : ''}${sData.tempo ? ` data-tempo="${escapeHtml(String(sData.tempo))}"` : ''}${sData.band ? ` data-band="${escapeHtml(String(sData.band))}"` : ''}${sData.assistKg ? ` data-assist-default="${escapeHtml(String(sData.assistKg))}"` : ''}${showsWeightField ? '' : ' data-weight-field="hidden"'}${basisCapable ? ` data-load-basis="${escapeHtml(basis)}"` : ''} data-set-type="${escapeHtml(String(type))}" data-rest-label="${escapeHtml(rowRestLabel)}" data-load-label="${escapeHtml(loadCls)}" data-basis-label="${escapeHtml(basisCapable ? basisLabel(basis) : '')}" data-failure="${sData.failure ? '1' : ''}" data-rir="${escapeHtml(String(rirAttr))}"${sData.prKind ? ` data-pr-kind="${escapeHtml(String(sData.prKind))}"` : ''}>
    ${roleTagHtml}
    ${sData.isPR ? `<span class="pr-badge">${escapeHtml(prKindLabel(sData.prKind))}</span>` : ''}
    <button type="button" class="set-num-lbl" data-action="open-set-sheet"
         data-liftname="${safeLiftName}" data-sidx="${sIdx}"
         aria-haspopup="dialog"
         aria-label="Set ${sIdx + 1} options: ${escapeHtml(rowRestLabel.toLowerCase())}"
         title="Set type, load, rest, note"><span>${setRowNumberLabel(type, sIdx, options.rowLabels || null)}</span><span class="set-num-chevron" aria-hidden="true">${icon('chevron-right', { size: 12 })}</span></button>
    ${prevCol}
    ${independent ? `${independentMarkup}
    <div class="gym-check-container gym-check-container--swipe-only">
      <button type="button" class="set-row-delete-action" data-action="remove-set" data-liftname="${safeLiftName}" data-sidx="${sIdx}" aria-label="Delete set ${sIdx + 1} of ${escapeHtml(String(exerciseName || safeLiftName))}" aria-hidden="true" tabindex="-1">${icon('trash', { size: 18 })}<span>Delete</span></button>
    </div>` : `${showsWeightField
      ? `<div class="set-entry set-entry--weight">
      <input type="number" inputmode="decimal" class="input-weight-node" enterkeyhint="next" aria-label="${escapeHtml(convention ? `Weight in ${convention.weight}` : `${modelWeightAria} for set ${sIdx + 1}`)}" placeholder="${escapeHtml(rowWeightPlaceholder)}" data-ghost-default="${escapeHtml(canonicalWeightDisplay || ghostDefault)}" data-prescribed="${escapeHtml(rowPrescribedWeight)}" data-display-value="${escapeHtml(effectiveValue)}" value="${escapeHtml(effectiveValue)}">
    </div>`
      : keepWeightCell || showsAssistSummary
        ? `<div class="set-entry set-entry--weight set-entry--readonly"><span class="set-load-readonly"${showsAssistSummary ? ` aria-label="Assistance for set ${sIdx + 1}: ${escapeHtml(weightReadonlyLabel)}"` : ''}>${escapeHtml(weightReadonlyLabel)}</span></div>`
        : ''}
    <div class="set-entry set-entry--value">
      ${mode === 'time'
        ? `<input type="text" inputmode="text" autocapitalize="off" spellcheck="false" class="input-time-node input-set-value-node" enterkeyhint="next" aria-label="Time for set ${sIdx + 1} (MM:SS)" placeholder="${sData.targetSec != null ? escapeHtml(formatDuration(sData.targetSec)) : '0:00'}" value="${sData.sec ? escapeHtml(formatDuration(sData.sec)) : ''}">`
        : mode === 'distance'
          ? `<input type="number" inputmode="decimal" class="input-dist-node input-set-value-node" enterkeyhint="next" aria-label="Distance for set ${sIdx + 1} (metres)" placeholder="${sData.targetDist != null ? escapeHtml(formatDistance(sData.targetDist)) : 'm'}" value="${sData.dist ? escapeHtml(formatDistance(sData.dist)) : ''}">`
          : `<input type="number" inputmode="numeric" class="input-reps-node input-set-value-node" enterkeyhint="next" aria-label="${escapeHtml(modelRepsAria)} for set ${sIdx + 1}" data-target-reps="${escapeHtml(String(rowPrescribedGoal || ''))}" data-ghost-default="${escapeHtml(String(rowGhostReps))}" placeholder="${escapeHtml(String(rowGhostReps))}" value="${escapeHtml(String(sData.r || ''))}">`}
    </div>
    ${effortMarkup}
    <div class="gym-check-container">
      <label class="gym-check-wrap">
        <input type="checkbox" class="gym-check" aria-label="Mark set ${sIdx + 1} complete" ${sData.c ? 'checked' : ''}>
        <span class="gym-check-icon">✓</span>
      </label>
      <button type="button" class="set-row-delete-action" data-action="remove-set" data-liftname="${safeLiftName}" data-sidx="${sIdx}" aria-label="Delete set ${sIdx + 1} of ${escapeHtml(String(exerciseName || safeLiftName))}" aria-hidden="true" tabindex="-1">${icon('trash', { size: 18 })}<span>Delete</span></button>
    </div>`}
    ${detailHtml}
    ${segmentsHtml}
    <div class="set-row-msg" role="status" aria-live="polite" hidden></div>
    ${noteHtml}
    <div class="set-plate-line" data-set-plate hidden></div>
    </div>
  </div>`;
}

/**
 * The active card's "what am I doing next?" block presents one actionable
 * load from the engine. Written technique remains a separate quiet action
 * below the sets, not a competing visual in the logging focus.
 * @param {{ focus: any, safeLiftName: string }} input
 */
function exerciseFocusHTML({ focus, safeLiftName }) {
  if (!focus) return '';
  const why = focus.why
    ? `<span class="cockpit-focus__why">${escapeHtml(focus.why)}</span>`
    : '';
  const weightAttr = focus.weight != null ? ` data-suggest-weight="${escapeHtml(String(focus.weight))}"` : '';
  const repsAttr = focus.reps != null ? ` data-suggest-reps="${escapeHtml(String(focus.reps))}"` : '';
  const action = focus.action
    ? `<button type="button" class="cockpit-focus__use" data-action="${escapeHtml(focus.action)}" data-liftname="${safeLiftName}"${weightAttr}${repsAttr}>${escapeHtml(focus.actionLabel)}</button>`
    : '';
  return `<div class="cockpit-focus" data-focus-kind="${escapeHtml(focus.kind)}">
    <div class="cockpit-focus__main">
      <div class="cockpit-focus__copy">
        <span class="cockpit-focus__kicker">${escapeHtml(focus.kicker)}</span>
        <strong class="cockpit-focus__value">${escapeHtml(focus.value)}</strong>
        ${why}
      </div>
      ${action}
    </div>
    <p class="cockpit-focus__status" role="status" hidden></p>
  </div>`;
}

export function buildExerciseCard({ displaySafeName, safeLiftName, isCompleted, diagnostic, blueprintLabel, targetLabel = '', targetWhy = '', historicalLineText, historyPanelHTML = '', setsMarkup, groupId = null, ssColor = null, ssMemberCount = 0, ssOrdinal = null, positionLabel = '', weightUnit = 'kg', weightColumnLabel = 'Reps', loadColumnLabel = 'Weight', focus, hasTechnique = false, progress = null, showSetRowsHint = false, showWeightColumn = true, effortMode = 'off', setupLabel = '', conventionSummary = '', volumeSummary = '' }) {
  const foldedIntoFocus = diagnostic?.reasonInFocus === true;
  const stalledBadge = diagnostic.isStalled && !foldedIntoFocus ? `<span class="badge-stall-indicator">PROGRESS CHECK</span>` : '';
  const targetStyle  = diagnostic.isStalled && !foldedIntoFocus ? 'color: var(--color-amber); font-weight: 800;' : '';
  const ssBtnClass   = groupId ? 'btn-ss-link ss-active' : 'btn-ss-link';
  const ssBtnStyle   = groupId ? `style="--ss-color:${ssColor};"` : '';
  // The button carries the group size so an athlete can tell a pair from a
  // three-exercise circuit without opening the panel. The accessible name adds
  // this member's place in the round.
  const memberCount = Number(ssMemberCount) > 0 ? Math.round(Number(ssMemberCount)) : 0;
  const ssBtnLabel   = groupId
    ? `SS ${escapeHtml(String(groupId))}${memberCount > 1 ? ` · ${memberCount}` : ''}`
    : icon('link', { size: 17 });
  const ssBtnAria    = groupId
    ? `Circuit ${escapeHtml(String(groupId))}${memberCount > 1 ? `, ${memberCount} exercises` : ''}${ssOrdinal ? `, exercise ${ssOrdinal.index} of ${ssOrdinal.total}` : ''}. Edit circuit`
    : 'Add this exercise to a superset circuit';

  // One sentence, once. `targetWhy` and the history line can both be the
  // first-time baseline (one with a full stop); the review found the same
  // sentence printed twice. Compare punctuation-insensitively against every
  // explanation line actually shown.
  const sameLine = (a, b) => {
    const norm = (value) => String(value || '').trim().replace(/[.!?]+$/, '').toLowerCase();
    return !!a && !!b && norm(a) === norm(b);
  };
  // Direct template callers (tests, and any future preview) may omit the
  // prebuilt focus object; derive the same presenter from the diagnostic rather
  // than reintroducing a second markup path. Production always passes `focus`
  // explicitly (including null for a completed card).
  const resolvedFocus = focus === undefined
    ? buildExerciseFocus({ progression: diagnostic?.progression, unit: weightUnit })
    : focus;
  const whyLine = targetWhy && targetWhy !== diagnostic?.message && !sameLine(targetWhy, resolvedFocus?.why)
    ? targetWhy
    : '';
  const historyLine = historicalLineText && ![diagnostic?.message, whyLine]
    .some((line) => sameLine(line, historicalLineText))
    ? historicalLineText
    : '';
  const totalSets = Math.max(0, Number(progress?.total) || 0);
  const doneSets = Math.min(totalSets, Math.max(0, Number(progress?.done) || 0));
  const progressPct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;

  return `<div class="cockpit-header">
    <div class="drag-handle-grip">☰</div>
    <div class="cockpit-header-clickzone" data-action="toggle-accordion">
      <div class="header-text-block">
        <div class="cockpit-ex-head-line">
          ${positionLabel ? `<span class="cockpit-ex-position">${escapeHtml(positionLabel)}</span>` : ''}
        </div>
        <div class="title-badge-row" style="display:flex; align-items:center;">
          <span class="cockpit-ex-name">${displaySafeName}</span>
          ${stalledBadge}
        </div>
        ${setupLabel ? `<div class="cockpit-ex-setup" data-exercise-setup>${escapeHtml(setupLabel)}</div>` : ''}
        <div class="cockpit-ex-target" style="${targetStyle}" data-target-label="${escapeHtml(String(targetLabel || blueprintLabel))}">${escapeHtml(blueprintLabel)}</div>
        ${diagnostic?.message && !foldedIntoFocus ? `<div class="cockpit-ex-diagnostic" data-diagnostic-note>${escapeHtml(diagnostic.message)}</div>` : ''}
        ${whyLine ? `<div class="cockpit-ex-diagnostic" data-target-why>${escapeHtml(whyLine)}</div>` : ''}
      </div>
      <div class="cockpit-ex-head-status">
        ${totalSets ? `<span class="cockpit-ex-progress-count" aria-hidden="true">${doneSets}/${totalSets}</span>` : ''}
        <div class="cockpit-ex-status">${isCompleted ? 'DONE' : 'LOG'}</div>
      </div>
    </div>
    ${totalSets ? `<span class="cockpit-ex-progress-bar" aria-hidden="true"><span data-ex-progress-fill style="width:${progressPct}%"></span></span>` : ''}
    <span class="cockpit-ex-head-meta">
      <span class="cockpit-ex-volume" data-ex-volume${volumeSummary ? '' : ' hidden'}>${escapeHtml(volumeSummary)}</span>
      ${Number(progress?.warmupTotal) > 0 ? `<span class="cockpit-ex-warmup-count" data-warmup-progress aria-label="${escapeHtml(warmupProgressLabel(Number(progress.warmupsDone) || 0) || `${Number(progress.warmupsDone) || 0} of ${Number(progress.warmupTotal)} warm-up${Number(progress.warmupTotal) === 1 ? '' : 's'} completed`)}">W ${Math.max(0, Number(progress.warmupsDone) || 0)}/${Number(progress.warmupTotal)}</span>` : ''}
    </span>
    <button class="${ssBtnClass}" ${ssBtnStyle} data-action="show-ss-panel" data-liftname="${safeLiftName}" aria-label="${ssBtnAria}" title="${ssBtnAria}">${ssBtnLabel}</button>
    <button type="button" class="btn-ex-config tactile-scale" data-action="open-exercise-options" data-liftname="${safeLiftName}" aria-label="Settings for ${displaySafeName}" title="Exercise settings">${icon('gear', { size: 17 })}</button>
  </div>
  <div class="cockpit-body">
    ${exerciseFocusHTML({ focus: resolvedFocus, safeLiftName })}
    <div class="local-timer-placeholder"></div>
    ${!historyPanelHTML && historyLine ? `<span class="cockpit-history-line">${historyLine}</span>` : ''}
    ${conventionSummary ? `<div class="cockpit-convention-line" data-convention-summary>${escapeHtml(conventionSummary)}</div>` : ''}
    ${setsMarkup ? `<div class="set-rows">
      ${showSetRowsHint ? `<div class="set-rows-hint" data-set-rows-hint role="note">
        <span class="set-rows-hint__icon" aria-hidden="true">${icon('sliders', { size: 17 })}</span>
        <span class="set-rows-hint__copy">
          <span class="set-rows-hint__touch">Tap set number · Swipe left to delete</span>
          <span class="set-rows-hint__pointer">Select set number · Drag left to delete</span>
        </span>
        <button type="button" class="set-rows-hint__dismiss" data-action="dismiss-set-rows-hint" aria-label="Got it. Dismiss set controls tip">${icon('close', { size: 16 })}</button>
      </div>` : ''}
      <div class="set-rows-head${showWeightColumn ? '' : ' set-rows-head--no-weight'}${effortMode !== 'off' ? ' set-rows-head--has-effort' : ''}" aria-hidden="true" data-has-weight="${showWeightColumn ? 'true' : 'false'}">
        <span class="srh-lbl">Set</span>
        <span class="srh-lbl">Prev</span>
        ${showWeightColumn ? `<span class="srh-lbl">${escapeHtml(loadColumnLabel)}</span>` : ''}
        <span class="srh-lbl">${weightColumnLabel === 'Distance' ? 'Dist' : weightColumnLabel}</span>
        ${effortMode !== 'off' ? `<span class="srh-lbl srh-lbl--effort">${normalizeEffortMode(effortMode, 'off') === 'rpe' ? 'RPE' : 'RIR'}</span>` : ''}
        <span class="srh-lbl">Done</span>
      </div>
      <div class="set-rows-list">${setsMarkup}</div>
    </div>` : ''}
    ${historyPanelHTML}
    ${hasTechnique ? `<button type="button" class="cockpit-technique-link" data-action="el-info" data-exname="${safeLiftName}" aria-label="Open written technique for ${displaySafeName}">Technique &amp; safety <span aria-hidden="true">›</span></button>` : ''}
    <!-- Roadmap 2A, "make add/swap/… contextual instead of equally prominent".
         Adding a WARM-UP stops making sense once working sets are logged — you
         do not warm up after your work, so the has-logged-work class on the
         card hides it. Visibility is CSS-driven from that one class rather than
         a template branch, because ticking a set updates the DOM WITHOUT
         re-rendering the card: a template branch would only ever be right until
         the first tick. The capability is not lost — any row can still be
         re-typed to a warm-up from its dotted menu. -->
    <div class="append-set-row">
      <button class="btn-pad-append btn-append-primary tactile-scale" data-action="append-set" data-liftname="${safeLiftName}">+ Add set</button>
      <div class="append-set-secondary">
        <button class="btn-pad-link tactile-scale btn-append-warmup" data-action="append-warmup-set" data-liftname="${safeLiftName}">+ Warm-up</button>
        <button class="btn-pad-link tactile-scale btn-append-drop" data-action="append-drop-set" data-liftname="${safeLiftName}" aria-label="Add a drop set based on the last working set">+ Drop</button>
        <button class="btn-pad-link tactile-scale btn-append-swap" data-action="swap-exercise" data-liftname="${safeLiftName}" aria-label="Substitute or add an alternative exercise">
          <span class="swap-action-label swap-action-label--swap">⇄ Swap</span>
          <span class="swap-action-label swap-action-label--alt">+ Alternative</span>
        </button>
        <button class="btn-pad-link tactile-scale btn-append-logall" data-action="log-all-target" data-liftname="${safeLiftName}" aria-label="Log every remaining set at the suggested target">Log all at target</button>
      </div>
    </div>
  </div>`;
}
