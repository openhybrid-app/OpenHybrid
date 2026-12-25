// @ts-check
// =============================================================================
// M2 PRESCRIPTION EXPANSION / READ-ONLY MATERIALISATION PREVIEW
// (docs/design/advanced-programming-0.41/m2/src/set-plan-expansion.js)
//
// Deterministically expands one canonical plan day into a read-only preview of
// blocks, sets, per-set fields and structured segments. Uses the M1 effective
// resolver for prescription inheritance, loads, rounding, policy and TM dates.
// Writes nothing; no production UI/storage/schema module is imported.
// =============================================================================
import { resolveEffectivePrescription } from '../../m1/src/prescription/resolve.js';
import { resolveLoadNearest } from '../../m1/src/progression/rounding.js';

const ANCHOR_CLASSES = new Set(['working', 'top', 'amrap', 'failure']);
const STRUCTURE_CLASSES = new Set(['drop', 'restPause', 'myoRep', 'cluster']);
const CLASS_LABELS = Object.freeze({
  working: 'Working', warmup: 'Warm-up', top: 'Top set', backoff: 'Back-off', drop: 'Drop chain',
  restPause: 'Rest-pause', myoRep: 'Myo-reps', cluster: 'Cluster', amrap: 'AMRAP', failure: 'Failure',
});

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const round2 = (value) => Math.round(Number(value) * 100) / 100;
const round1 = (value) => Math.round(Number(value) * 10) / 10;

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

/** Human-readable rep target, preserving ranges/AMRAP/legacy prose. */
export function formatRepTarget(target) {
  if (!isRecord(target)) return 'Reps not set';
  if (target.kind === 'fixed') return `${target.reps} reps`;
  if (target.kind === 'range') return `${target.min}–${target.max} reps`;
  if (target.kind === 'amrap') return `${target.min}+ AMRAP${target.cap != null ? ` (cap ${target.cap})` : ''}`;
  if (target.kind === 'legacy') return target.text || 'Legacy rep text';
  return 'Reps not set';
}

/** Human-readable load target plus preview resolution if available. */
export function formatLoadSummary(load, resolved = null) {
  if (!isRecord(load)) return 'Load unspecified';
  if (load.kind === 'absolute') {
    const applied = resolved?.appliedLoadKg ?? resolved?.loadKg;
    const base = `${load.kg} kg`;
    return applied != null && Math.abs(Number(applied) - Number(load.kg)) > 1e-9 ? `${base} → ${applied} kg` : base;
  }
  if (load.kind === 'trainingMaxPercent') {
    return `${load.percent}% of training max${load.trainingMaxId ? ` (${load.trainingMaxId})` : ''}${resolved?.appliedLoadKg != null ? ` → ${resolved.appliedLoadKg} kg` : ''}`;
  }
  if (load.kind === 'oneRmPercent') {
    return `${load.percent}% of 1RM${resolved?.appliedLoadKg != null ? ` → ${resolved.appliedLoadKg} kg` : ''}`;
  }
  if (load.kind === 'percentOfSet') {
    return `${load.percent}% of ${load.refSetId}${resolved?.appliedLoadKg != null ? ` → ${resolved.appliedLoadKg} kg` : ''}`;
  }
  if (load.kind === 'relativeToSet') {
    const delta = load.offsetKg != null ? `${load.offsetKg >= 0 ? '+' : ''}${load.offsetKg} kg` : `${load.offsetPercent >= 0 ? '+' : ''}${load.offsetPercent}%`;
    return `${delta} relative to ${load.refSetId}${resolved?.appliedLoadKg != null ? ` → ${resolved.appliedLoadKg} kg` : ''}`;
  }
  if (load.kind === 'bodyweight') return 'Bodyweight';
  if (load.kind === 'addedLoad') return `+${load.kg} kg added load${resolved?.appliedLoadKg != null ? ` → ${resolved.appliedLoadKg} kg` : ''}`;
  if (load.kind === 'assisted') return load.assistKg != null ? `Assist ${load.assistKg} kg` : `Assist band ${load.band || '—'}`;
  if (load.kind === 'banded') {
    if (load.band && load.resistanceKg != null) return `Band ${load.band} · ${load.resistanceKg} kg`;
    if (load.band) return `Band ${load.band}`;
    return load.resistanceKg != null ? `Band resistance ${load.resistanceKg} kg` : 'Band';
  }
  if (load.kind === 'previous') return 'Previous load';
  return 'Load unspecified';
}

/** Human-readable shape/measurement target for one set/segment. */
export function formatSetTargetSummary(set) {
  if (!isRecord(set)) return 'Target not set';
  if (set.shape === 'time') return `${set.durationSec ?? '—'} s`;
  if (set.shape === 'distance') return `${set.distanceM ?? '—'} m`;
  return formatRepTarget(set.repsTarget || set.reps || null);
}

function resolvedSetLoad(resolved, appliedLoadKg) {
  const loadMode = resolved?.loadMode || 'weighted';
  const external = loadMode === 'weighted' || loadMode === 'addedLoad';
  return {
    appliedLoadKg: external ? (appliedLoadKg ?? resolved?.appliedLoadKg ?? resolved?.externalLoadKg ?? null) : null,
    requestedLoadKg: resolved?.requestedLoadKg ?? null,
    loadMode,
    loadKg: external ? (resolved?.loadKg ?? resolved?.externalLoadKg ?? null) : null,
    assistKg: resolved?.assistKg ?? null,
    band: resolved?.band ?? null,
  };
}

function roundSegmentLoad(requestedKg, equipment, unit) {
  const requested = round2(Number(requestedKg));
  if (!Number.isFinite(requested) || requested <= 0) {
    return {
      ok: false, requestedKg: Number.isFinite(requested) ? requested : null, appliedKg: null,
      requestedDisplay: null, appliedDisplay: null, rule: 'invalid', equipmentVerified: false, blockedReason: 'invalid-requested-load',
    };
  }
  if (!equipment) {
    return {
      ok: true, requestedKg: requested, appliedKg: requested,
      requestedDisplay: requested, appliedDisplay: requested, rule: 'exact', tiedLower: false, equipmentVerified: true,
    };
  }
  const res = resolveLoadNearest(requested, { ...equipment, unit: equipment.unit || unit || 'kg' });
  return {
    ok: !!res.ok,
    requestedKg: res.requestedKg ?? requested,
    appliedKg: res.ok ? res.appliedKg : null,
    requestedDisplay: res.requestedDisplay ?? null,
    appliedDisplay: res.appliedDisplay ?? null,
    rule: res.rule || 'step',
    tiedLower: !!res.tiedLower,
    equipmentVerified: res.equipmentVerified !== false && !!res.ok,
    blockedReason: res.blockedReason ?? null,
  };
}

function resolveSegmentLoad(rawLoad, parent, refs, equipment, unit) {
  if (!rawLoad || rawLoad.kind === 'unspecified') {
    const inherited = resolvedSetLoad(parent.resolved, parent.appliedLoadKg);
    return {
      status: parent.resolved?.status || 'resolved',
      loadMode: inherited.loadMode,
      requestedKg: parent.requestedLoadKg ?? null,
      appliedKg: parent.appliedLoadKg ?? inherited.appliedLoadKg ?? null,
      loadKg: inherited.loadKg ?? parent.appliedLoadKg ?? null,
      assistKg: inherited.assistKg,
      band: inherited.band,
      rounding: null,
      warnings: [],
    };
  }
  if (rawLoad.kind === 'bodyweight') {
    return { status: 'resolved', loadMode: 'bodyweight', requestedKg: null, appliedKg: null, loadKg: null, assistKg: null, band: null, rounding: null, warnings: [] };
  }
  if (rawLoad.kind === 'assisted') {
    return { status: 'resolved', loadMode: 'assisted', requestedKg: null, appliedKg: null, loadKg: null, assistKg: rawLoad.assistKg ?? null, band: rawLoad.band ?? null, rounding: null, warnings: [] };
  }
  if (rawLoad.kind === 'banded') {
    return { status: 'resolved', loadMode: 'banded', requestedKg: null, appliedKg: null, loadKg: null, assistKg: null, band: rawLoad.band ?? null, bandResistanceKg: rawLoad.resistanceKg ?? null, rounding: null, warnings: [] };
  }
  if (rawLoad.kind === 'addedLoad') {
    const rounded = roundSegmentLoad(rawLoad.kg, equipment, unit);
    return {
      status: rounded.ok ? 'resolved' : 'needs-input',
      loadMode: 'addedLoad', requestedKg: rounded.requestedKg, appliedKg: rounded.appliedKg, loadKg: rounded.appliedKg,
      assistKg: null, band: null, rounding: rounded,
      warnings: rounded.ok ? [] : [`equipment:${rounded.blockedReason || 'blocked'}`],
    };
  }
  if (rawLoad.kind === 'absolute') {
    const rounded = roundSegmentLoad(rawLoad.kg, equipment, unit);
    return {
      status: rounded.ok ? 'resolved' : 'needs-input',
      loadMode: 'weighted', requestedKg: rounded.requestedKg, appliedKg: rounded.appliedKg, loadKg: rounded.appliedKg,
      assistKg: null, band: null, rounding: rounded,
      warnings: rounded.ok ? [] : [`equipment:${rounded.blockedReason || 'blocked'}`],
    };
  }
  if (rawLoad.kind === 'percentOfSet' || rawLoad.kind === 'relativeToSet') {
    const ref = refs.get(rawLoad.refSetId);
    const base = ref?.appliedKg;
    if (!(base > 0)) {
      return { status: 'reference-unresolved', loadMode: 'weighted', requestedKg: null, appliedKg: null, loadKg: null, assistKg: null, band: null, rounding: null, warnings: ['segment-reference-unresolved'] };
    }
    const requestedRaw = rawLoad.kind === 'percentOfSet'
      ? base * rawLoad.percent / 100
      : rawLoad.offsetKg != null ? base + rawLoad.offsetKg : base * (1 + rawLoad.offsetPercent / 100);
    const rounded = roundSegmentLoad(requestedRaw, equipment, unit);
    return {
      status: rounded.ok ? 'resolved' : 'needs-input',
      loadMode: 'weighted', requestedKg: rounded.requestedKg, appliedKg: rounded.appliedKg, loadKg: rounded.appliedKg,
      assistKg: null, band: null, rounding: rounded,
      warnings: rounded.ok ? [] : [`equipment:${rounded.blockedReason || 'blocked'}`],
    };
  }
  return { status: 'needs-input', loadMode: 'weighted', requestedKg: null, appliedKg: null, loadKg: null, assistKg: null, band: null, rounding: null, warnings: [`unsupported-segment-load:${String(rawLoad.kind)}`] };
}

function segmentRepsValue(reps) {
  if (!isRecord(reps)) return null;
  if (reps.kind === 'fixed') return reps.reps;
  if (reps.kind === 'range') return reps.min;
  if (reps.kind === 'amrap') return reps.min;
  return null;
}

function segmentLoadSummary(loadTarget, load) {
  if (loadTarget) return formatLoadSummary(loadTarget, { appliedLoadKg: load.appliedKg, loadKg: load.loadKg });
  if (load.loadMode === 'bodyweight') return 'Bodyweight · inherited';
  if (load.loadMode === 'assisted') return load.assistKg != null ? `Assist ${load.assistKg} kg · inherited` : `Assist band ${load.band || '—'} · inherited`;
  if (load.loadMode === 'banded') return `Band ${load.band || '—'} · inherited`;
  return load.appliedKg != null ? `${round2(load.appliedKg)} kg · inherited` : 'Load inherited';
}

function materializeSegments(set, parent, refs, equipment, unit) {
  const rawSegments = Array.isArray(set.segments) ? set.segments : [];
  if (!rawSegments.length) return [];
  return rawSegments.map((segment, index) => {
    const loadTarget = segment.load || null;
    const load = resolveSegmentLoad(loadTarget, parent, refs, equipment, unit);
    const repsTarget = segment.reps ? clone(segment.reps) : null;
    const materialized = {
      segmentId: segment.segmentId,
      order: segment.order ?? index,
      kind: segment.kind,
      status: load.status,
      loadMode: load.loadMode,
      loadTarget: clone(loadTarget),
      requestedLoadKg: load.requestedKg,
      appliedLoadKg: load.appliedKg,
      loadKg: load.appliedKg,
      assistKg: load.assistKg ?? null,
      band: load.band ?? null,
      rounding: load.rounding ?? null,
      equipmentVerified: load.rounding ? load.rounding.equipmentVerified : true,
      repsTarget,
      reps: segmentRepsValue(repsTarget),
      durationSec: segment.durationSec ?? null,
      distanceM: segment.distanceM ?? null,
      restBeforeSec: segment.restBeforeSec ?? null,
      note: segment.note ?? null,
      targetSummary: segmentRepsValue(repsTarget) != null
        ? formatRepTarget(repsTarget)
        : segment.durationSec != null ? `${segment.durationSec} s` : segment.distanceM != null ? `${segment.distanceM} m` : 'Segment target',
      loadSummary: segmentLoadSummary(loadTarget, load),
      warnings: load.warnings,
    };
    refs.set(segment.segmentId, { appliedKg: materialized.appliedLoadKg, loadMode: materialized.loadMode });
    return materialized;
  });
}

function isAnchorCandidate(set) {
  if (set.class === 'warmup' || STRUCTURE_CLASSES.has(set.class)) return false;
  if (set.progressionEligible === false) return false;
  if (set.progressionEligible === true) return true;
  if (set.class === 'backoff') return false;
  return ANCHOR_CLASSES.has(set.class);
}

/**
 * Expand one program/day into a deterministic, deep-frozen preview. No state,
 * storage, DOM or persistence writes occur.
 * @param {{ program:any, weekKey?:string|number, dayKey?:string, sessionDate:string,
 *   unit?:'kg'|'lbs', trainingMaxes?:any[], equipment?:any, context?:any, idFactory?:Function }} input
 */
export function expandSetPlanForPreview(input = /** @type {any} */ ({})) {
  const resolution = resolveEffectivePrescription(input);
  if (!resolution.ok) {
    return deepFreeze({
      ok: false, readOnly: true, errors: clone(resolution.errors || []), warnings: [],
      blocks: [], summary: null, source: resolution.source || 'invalid',
    });
  }
  const sessionDate = String(input.sessionDate || '');
  const equipment = resolution.equipment || null;
  const unit = resolution.unit || 'kg';
  const dayBlocks = resolution.blocks.map((block, blockIndex) => ({ block, blockIndex }));
  const exerciseCounts = new Map();
  for (const { block } of dayBlocks) exerciseCounts.set(block.exerciseId, (exerciseCounts.get(block.exerciseId) || 0) + 1);
  const exerciseInstances = new Map();
  const blocks = dayBlocks.map(({ block, blockIndex }) => {
    const count = exerciseCounts.get(block.exerciseId) || 1;
    const instance = (exerciseInstances.get(block.exerciseId) || 0) + 1;
    exerciseInstances.set(block.exerciseId, instance);
    const repeated = count > 1;
    const blockLabel = repeated ? `${block.exerciseName} · Block ${instance}` : block.exerciseName;
    const refs = new Map();
    const blockSets = block.sets.map((set) => {
      const resolved = set.resolved || {};
      const loadInfo = resolvedSetLoad(resolved, set.appliedLoadKg);
      const ref = { appliedKg: set.appliedLoadKg ?? loadInfo.appliedLoadKg, loadKg: loadInfo.loadKg, loadMode: loadInfo.loadMode };
      refs.set(set.setId, ref);
      return set;
    });
    const materializedSets = [];
    // Parent sets are registered in order so segment refs can use earlier sets/segments.
    for (let setIndex = 0; setIndex < blockSets.length; setIndex += 1) {
      const set = blockSets[setIndex];
      const resolved = set.resolved || {};
      const loadTarget = set.requested?.load ?? null;
      const loadInfo = resolvedSetLoad(resolved, set.appliedLoadKg);
      const parent = {
        ...set,
        requestedLoadKg: set.requestedLoadKg ?? resolved.requestedLoadKg ?? null,
        appliedLoadKg: set.appliedLoadKg ?? loadInfo.appliedLoadKg ?? null,
        resolved,
      };
      const segments = materializeSegments(set, parent, refs, equipment, unit);
      const repsTarget = resolved.repsTarget ? clone(resolved.repsTarget) : (set.requested?.reps ? clone(set.requested.reps) : null);
      const targetSummary = formatSetTargetSummary({
        shape: set.shape, repsTarget,
        durationSec: set.shape === 'time' ? (resolved.durationSec ?? set.requested?.durationSec) : null,
        distanceM: set.shape === 'distance' ? (resolved.distanceM ?? set.requested?.distanceM) : null,
      });
      const refLabel = loadTarget && (loadTarget.kind === 'percentOfSet' || loadTarget.kind === 'relativeToSet')
        ? (() => {
          const refSet = blockSets.find((candidate) => candidate.setId === loadTarget.refSetId);
          if (!refSet) return loadTarget.refSetId;
          if (refSet.class === 'top') return 'top set';
          return CLASS_LABELS[refSet.class] ? `${CLASS_LABELS[refSet.class].toLowerCase()} set` : loadTarget.refSetId;
        })()
        : null;
      const loadSummary = formatLoadSummary(
        refLabel ? { ...loadTarget, refSetId: refLabel } : loadTarget,
        { appliedLoadKg: parent.appliedLoadKg, loadKg: loadInfo.loadKg },
      );
      const isWarmup = set.class === 'warmup';
      const isStructure = STRUCTURE_CLASSES.has(set.class);
      const role = set.progressionRole || (isWarmup ? 'notEligible' : (set.class === 'backoff' || isStructure) ? 'support' : 'anchor');
      const warnings = [...new Set([...(set.warnings || []), ...segments.flatMap((segment) => segment.warnings || [])])];
      materializedSets.push({
        blockId: block.blockId,
        blockIndex,
        blockLabel,
        setId: set.setId,
        order: set.order ?? setIndex,
        class: set.class,
        classLabel: CLASS_LABELS[set.class] || set.class,
        shape: set.shape,
        role,
        progressionRole: set.progressionRole || null,
        progressionEligible: set.progressionEligible ?? null,
        anchorCandidate: isAnchorCandidate(set),
        isWarmup,
        isStructure,
        status: resolved.status || 'resolved',
        targetSummary,
        loadSummary,
        loadTarget: clone(loadTarget),
        requestedLoadKg: set.requestedLoadKg ?? resolved.requestedLoadKg ?? null,
        appliedLoadKg: parent.appliedLoadKg,
        loadKg: loadInfo.loadKg,
        loadMode: loadInfo.loadMode,
        assistKg: loadInfo.assistKg,
        band: loadInfo.band,
        rounding: clone(set.rounding || null),
        equipmentVerified: set.equipmentVerified !== false && (set.rounding ? set.rounding.equipmentVerified !== false : true),
        trainingMaxId: set.trainingMaxId ?? null,
        referenceSetId: set.referenceSetId ?? null,
        repsTarget,
        reps: resolved.reps ?? segmentRepsValue(repsTarget),
        repsText: set.shape === 'reps' ? formatRepTarget(repsTarget) : null,
        durationSec: set.shape === 'time' ? (resolved.durationSec ?? set.requested?.durationSec ?? null) : null,
        distanceM: set.shape === 'distance' ? (resolved.distanceM ?? set.requested?.distanceM ?? null) : null,
        effort: clone(resolved.effort ?? null),
        effortSource: resolved.effortSource ?? null,
        restSec: resolved.restSec ?? null,
        tempo: resolved.tempo ?? null,
        note: set.note ?? null,
        policy: set.policy ? {
          preset: set.policy.policy?.preset ?? null,
          source: set.policy.source ?? null,
          sourceLabel: set.policy.sourceLabel ?? null,
        } : null,
        warnings,
        segments,
      });
    }
    return {
      blockId: block.blockId,
      order: blockIndex,
      exerciseId: block.exerciseId,
      exerciseName: block.exerciseName,
      blockLabel,
      repeatedBlock: repeated,
      blockInstance: instance,
      sameExerciseBlockCount: count,
      groupId: block.groupId ?? null,
      groupKind: block.groupKind ?? null,
      notes: block.notes ?? null,
      alternatives: block.alternatives ?? null,
      setupId: block.setupId ?? null,
      policy: block.policy ? {
        preset: block.policy.policy?.preset ?? block.policy.policy?.preset ?? null,
        source: block.policy.source ?? null,
        sourceLabel: block.policy.sourceLabel ?? null,
      } : null,
      restSec: block.restSec ?? null,
      tempo: block.tempo ?? null,
      warnings: [...new Set(block.warnings || [])],
      sets: materializedSets,
    };
  });

  const allSets = blocks.flatMap((block) => block.sets);
  const warmupSetCount = allSets.filter((set) => set.isWarmup).length;
  const structuredSets = allSets.filter((set) => set.isStructure);
  const nonWarmSets = allSets.filter((set) => !set.isWarmup);
  const needsTrainingMaxCount = allSets.filter((set) => set.status === 'needs-training-max').length;
  const unresolvedCount = allSets.filter((set) => set.status !== 'resolved').length;
  const warningCount = [...new Set(allSets.flatMap((set) => set.warnings))].length;
  const summary = {
    blockCount: blocks.length,
    distinctExerciseCount: new Set(blocks.map((block) => block.exerciseId)).size,
    repeatedBlockCount: blocks.filter((block) => block.repeatedBlock).length,
    setCount: allSets.length,
    warmupSetCount,
    workingSetCount: nonWarmSets.length,
    plannedWorkingSetEquivalents: nonWarmSets.length,
    structuredSetCount: structuredSets.length,
    segmentCount: structuredSets.reduce((total, set) => total + set.segments.length, 0),
    anchorCandidateCount: allSets.filter((set) => set.anchorCandidate).length,
    externalLoadSetCount: allSets.filter((set) => ['weighted', 'addedLoad'].includes(set.loadMode)).length,
    needsTrainingMaxCount,
    unresolvedCount,
    warningCount,
    deloadApplied: resolution.deloadApplied === true,
    legacySource: resolution.source === 'legacy-adapter',
  };
  return deepFreeze({
    ok: true,
    readOnly: true,
    syntheticPreviewOnly: true,
    source: resolution.source,
    weekKey: resolution.weekKey,
    dayKey: resolution.dayKey,
    sessionDate,
    unit,
    equipmentProfileId: resolution.equipmentProfileId ?? null,
    setupId: resolution.setupId ?? null,
    deloadApplied: resolution.deloadApplied === true,
    deloadRule: clone(resolution.deloadRule ?? null),
    legacyMetadata: clone(resolution.legacyMetadata ?? null),
    warnings: [...new Set(resolution.warnings || [])],
    errors: [],
    blocks,
    summary,
  });
}

export { CLASS_LABELS, STRUCTURE_CLASSES };
