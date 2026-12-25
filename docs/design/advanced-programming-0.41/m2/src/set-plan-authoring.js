// @ts-check
// =============================================================================
// M2 SET PLAN AUTHORING MODEL
// (docs/design/advanced-programming-0.41/m2/src/set-plan-authoring.js)
//
// Pure, dormant, in-memory authoring operations over the canonical v2
// prescription plan from M1. No DOM, storage, network or production imports.
// Operations are immutable: they return a new plan or the original plan with a
// deterministic issue report. IDs remain stable except for newly created rows;
// duplicate/copy operations mint fresh canonical IDs.
// =============================================================================
import {
  DAY_KEYS, STRUCTURE_CLASSES, MAX_SETS_PER_BLOCK, MAX_SEGMENTS_PER_SET,
  MAX_REST_SEC, MAX_TEMPO, MAX_NOTE, MAX_SET_NOTE,
  normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan,
  sanitizeText, normalizeEffortTarget, normalizeLoadTarget,
} from '../../m1/src/prescription/model.js';
import { isValidId, newUniqueId } from '../../m1/src/prescription/identity.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const round2 = (value) => Math.round(Number(value) * 100) / 100;

export const SET_PLAN_TEMPLATES = Object.freeze([
  { id: 'straight', label: 'Straight sets', family: 'core', summary: 'Ordinary working sets; simple sets × reps stays the default.' },
  { id: 'top-backoff', label: 'Top set + back-offs', family: 'core', summary: 'One top anchor followed by support back-offs.' },
  { id: 'double-range', label: 'Range / Double progression', family: 'core', summary: 'Rep range sets that build reps before adding load.' },
  { id: 'warmup-straight', label: 'Warm-ups + working sets', family: 'core', summary: 'Warm-up rows excluded from anchors and volume.' },
  { id: 'drop-chain', label: 'Drop chain', family: 'structure', summary: 'One parent set with ordered drop segments; counts once.' },
  { id: 'rest-pause', label: 'Rest-pause', family: 'structure', summary: 'One parent set with mini-set segments and short rests.' },
  { id: 'myo-reps', label: 'Myo-reps', family: 'structure', summary: 'Activation plus mini-set segments; one set-equivalent.' },
  { id: 'cluster', label: 'Cluster', family: 'structure', summary: 'Clustered pieces inside one parent set; one set-equivalent.' },
  { id: 'amrap', label: 'AMRAP target', family: 'target', summary: 'As many quality reps as possible within an explicit cap.' },
  { id: 'failure', label: 'Failure target', family: 'target', summary: 'Explicit failure-class target; recorded effort still drives guards.' },
  { id: 'timed-hold', label: 'Timed hold', family: 'shape', summary: 'Time-based prescription in seconds.' },
  { id: 'loaded-carry', label: 'Loaded carry', family: 'shape', summary: 'Distance-based carry with external load.' },
  { id: 'bodyweight-pullup', label: 'Bodyweight reps', family: 'mode', summary: 'Reps only with no fabricated external load.' },
  { id: 'assisted-pullup', label: 'Assisted reps', family: 'mode', summary: 'Assistance reduced before reps increase.' },
  { id: 'unilateral', label: 'Unilateral / each side', family: 'mode', summary: 'Independent left/right sides must both complete.' },
]);

export const TEMPLATE_IDS = Object.freeze(SET_PLAN_TEMPLATES.map((item) => item.id));

/** Deterministic injectable id factory for examples/tests. */
export function createDeterministicIdFactory(seed = 'm2') {
  let counter = 0;
  const safe = String(seed || 'm2').replace(/[^A-Za-z0-9]/g, '').slice(0, 24) || 'm2';
  return (prefix) => {
    counter += 1;
    return `${prefix}_0_${safe}${counter.toString(36)}`;
  };
}

function collectUsedIds(value, used = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) collectUsedIds(item, used);
    return used;
  }
  if (!isRecord(value)) return used;
  for (const key of ['blockId', 'setId', 'segmentId', 'performedSetId', 'performedSegmentId']) {
    if (typeof value[key] === 'string' && value[key]) used.add(value[key]);
  }
  for (const nested of Object.values(value)) {
    if (nested && typeof nested === 'object') collectUsedIds(nested, used);
  }
  return used;
}

function allocateId(prefix, used, options = {}) {
  const id = newUniqueId(prefix, used, {
    idFactory: options.idFactory,
    timestamp: options.timestamp ?? 0,
    suffix: options.suffix,
  });
  used.add(id);
  return id;
}

function emptyPlan() {
  return { version: 2, days: Object.fromEntries(DAY_KEYS.map((day) => [day, []])) };
}

function setIssue(code, message, extra = {}) {
  return { code, message, ...extra };
}

/** @param {any[]} errors @param {any} plan @returns {any[]} */
function mapValidationIssues(errors, plan) {
  return (Array.isArray(errors) ? errors : []).map((error) => {
    const day = error?.day && DAY_KEYS.includes(error.day) ? error.day : null;
    let blockId = null;
    if (day && Number.isInteger(error.blockIndex)) {
      blockId = plan?.days?.[day]?.[error.blockIndex]?.blockId ?? null;
    }
    return setIssue(
      String(error?.code || 'invalid-plan'),
      sanitizeText(error?.message || 'Invalid prescription value', 180),
      {
        path: day ? `days.${day}${blockId ? `.${blockId}` : ''}${error?.setId ? `.${error.setId}` : ''}` : 'plan',
        ...(day ? { day } : {}),
        ...(blockId ? { blockId } : {}),
        ...(error?.setId ? { setId: error.setId } : {}),
      },
    );
  });
}

/**
 * Validate a draft plan without mutating it. Empty set blocks are allowed as a
 * draft-only state and reported as an actionable issue so Save stays disabled.
 * @param {any} plan
 */
export function validateSetPlanDraft(plan) {
  const issues = /** @type {any[]} */ ([]);
  if (!isRecord(plan) || plan.version !== 2 || !isRecord(plan.days)) {
    return { ok: false, issues: [setIssue('invalid-plan', 'Plan must be a canonical version 2 prescription plan.', { path: 'plan' })], issueCount: 1 };
  }
  for (const day of DAY_KEYS) {
    const blocks = plan.days[day];
    if (!Array.isArray(blocks)) {
      issues.push(setIssue('invalid-day', `${day} must be an ordered block list.`, { path: `days.${day}`, day }));
      continue;
    }
    blocks.forEach((block, blockIndex) => {
      if (!isRecord(block)) return;
      const blockId = typeof block.blockId === 'string' ? block.blockId : `block-${blockIndex + 1}`;
      if (!Array.isArray(block.sets) || block.sets.length === 0) {
        issues.push(setIssue('empty-set-plan', 'Add at least one set before saving this set plan.', {
          path: `days.${day}.${blockId}.sets`, day, blockId, blockIndex,
        }));
      }
    });
  }
  const validation = validateProgramPrescriptionPlan(plan);
  if (!validation.ok) {
    for (const issue of mapValidationIssues(validation.errors, plan)) {
      if (!issues.some((item) => item.code === issue.code && item.path === issue.path && item.setId === issue.setId)) {
        issues.push(issue);
      }
    }
  }
  return { ok: issues.length === 0, issues, issueCount: issues.length };
}

/** Normalize a validated draft for saving; never repairs an invalid draft. */
export function prepareSetPlanForSave(plan, options = {}) {
  const validation = validateSetPlanDraft(plan);
  if (!validation.ok) return { ok: false, plan: null, issues: validation.issues, errors: validation.issues, adjustments: [] };
  const normalized = normalizeProgramPrescriptionPlan(clone(plan), { idFactory: options.idFactory });
  if (!normalized.ok) {
    return { ok: false, plan: null, issues: mapValidationIssues(normalized.errors, plan), errors: normalized.errors, adjustments: normalized.adjustments || [] };
  }
  const strict = validateProgramPrescriptionPlan(normalized.plan);
  if (!strict.ok) {
    return { ok: false, plan: null, issues: mapValidationIssues(strict.errors, normalized.plan), errors: strict.errors, adjustments: normalized.adjustments || [] };
  }
  return { ok: true, plan: normalized.plan, issues: [], errors: [], adjustments: normalized.adjustments || [] };
}

function findBlock(plan, day, blockId) {
  if (!DAY_KEYS.includes(day)) return { error: setIssue('invalid-day', `Unknown day ${String(day)}.`, { path: 'plan.days', day }) };
  const blocks = plan?.days?.[day];
  if (!Array.isArray(blocks)) return { error: setIssue('invalid-day', `${day} is not an editable day.`, { path: `days.${day}`, day }) };
  const index = blocks.findIndex((block) => block?.blockId === blockId);
  if (index < 0) return { error: setIssue('unknown-block', `Block ${String(blockId)} was not found on ${day}.`, { path: `days.${day}`, day, blockId }) };
  return { block: blocks[index], index };
}

function findSet(block, setId) {
  const sets = Array.isArray(block?.sets) ? block.sets : [];
  const index = sets.findIndex((set) => set?.setId === setId);
  if (index < 0) return { error: setIssue('unknown-set', `Set ${String(setId)} was not found in block ${String(block?.blockId)}.`, { path: `days.${block?.blockId || 'block'}`, blockId: block?.blockId || null, setId }) };
  return { set: sets[index], index };
}

function reindexSets(block) {
  if (!Array.isArray(block?.sets)) return;
  block.sets.forEach((set, index) => { set.order = index; });
  for (const set of block.sets) reindexSegments(set);
}

function reindexSegments(set) {
  if (!Array.isArray(set?.segments)) return;
  set.segments.forEach((segment, index) => { segment.order = index; });
}

function findSegment(set, segmentId) {
  const segments = Array.isArray(set?.segments) ? set.segments : [];
  const index = segments.findIndex((segment) => segment?.segmentId === segmentId);
  if (index < 0) return { error: setIssue('unknown-segment', `Segment ${String(segmentId)} was not found.`, { setId: set?.setId || null, segmentId }) };
  return { segment: segments[index], index };
}

function roundLoad(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? round2(Math.max(0, n)) : fallback;
}

function templateReps(value, fallback = 5) {
  if (isRecord(value)) return clone(value);
  if (Array.isArray(value) && value.length === 2) return { kind: 'range', min: Number(value[0]), max: Number(value[1]) };
  if (typeof value === 'string') {
    const range = value.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (range) return { kind: 'range', min: Number(range[1]), max: Number(range[2]) };
    const amrap = value.match(/^(\d+)\+$/);
    if (amrap) return { kind: 'amrap', min: Number(amrap[1]), cap: null };
    if (/^\d+$/.test(value)) return { kind: 'fixed', reps: Number(value) };
  }
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? { kind: 'fixed', reps: n } : { kind: 'fixed', reps: fallback };
}

function canonicalEffortOrRaw(value) {
  if (value == null) return null;
  const normalized = normalizeEffortTarget(value);
  return normalized ? { rirMin: normalized.rirMin, rirMax: normalized.rirMax } : clone(value);
}

function baseSet(setId, cls, shape, load, reps, extra = {}) {
  return {
    setId, order: 0, class: cls, shape, load,
    reps: shape === 'reps' ? reps : null,
    durationSec: shape === 'time' ? extra.durationSec : null,
    distanceM: shape === 'distance' ? extra.distanceM : null,
    restSec: extra.restSec ?? null,
    tempo: extra.tempo ?? null,
    effort: canonicalEffortOrRaw(extra.effort),
    progressionRole: extra.progressionRole ?? undefined,
    progressionEligible: extra.progressionEligible,
    segments: extra.segments,
    structureOptions: extra.structureOptions,
    progression: extra.progression,
    note: extra.note,
  };
}

function buildTemplateSets(templateId, meta, parameters = {}, context = {}) {
  const options = context.options || {};
  const used = context.used instanceof Set ? context.used : new Set(context.used || []);
  const nextSetId = () => allocateId('pxs', used, options);
  const nextSegmentId = () => allocateId('pxg', used, options);
  const p = isRecord(parameters) ? parameters : {};
  const loadAbs = (kg) => ({ kind: 'absolute', kg: roundLoad(kg ?? 100) });
  const rest = p.restSec == null ? undefined : Number(p.restSec);
  const effort = p.effort ?? { rirMin: 1, rirMax: 2 };
  const note = p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : null;
  const working = (count, params = {}) => Array.from({ length: Math.max(1, Math.min(MAX_SETS_PER_BLOCK, Number(params.count ?? count) || 1)) }, () => baseSet(
    nextSetId(), params.class || 'working', 'reps', loadAbs(params.loadKg ?? p.loadKg ?? 100),
    templateReps(params.reps ?? p.reps, 5), {
      restSec: params.restSec ?? rest ?? 120,
      tempo: params.tempo ?? p.tempo ?? null,
      effort: clone(params.effort ?? effort),
      note: params.note ?? note,
    },
  ));

  if (templateId === 'straight' || templateId === 'working' || templateId === 'working-set') {
    const count = p.setCount ?? (templateId === 'straight' ? 4 : 1);
    return working(count, { count });
  }
  if (templateId === 'double-range' || templateId === 'squat-double') {
    const reps = templateReps(p.reps ?? { kind: 'range', min: 8, max: 12 }, 8);
    return working(p.setCount ?? 3, { count: p.setCount ?? 3, reps, loadKg: p.loadKg ?? 60, restSec: rest ?? 150 });
  }
  if (templateId === 'top-backoff' || templateId === 'top') {
    const topId = nextSetId();
    const percentKind = p.topLoadKind === 'trainingMaxPercent';
    const topLoad = percentKind
      ? { kind: 'trainingMaxPercent', percent: Number(p.topPercent ?? 87.5) }
      : loadAbs(p.topLoadKg ?? p.loadKg ?? 105);
    const sets = [baseSet(topId, 'top', 'reps', topLoad, templateReps(p.reps ?? 5), {
      restSec: rest ?? 180,
      tempo: p.tempo ?? '2-1-2',
      effort: clone(effort),
      progressionRole: 'anchor',
      note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : null,
    })];
    const count = Math.max(1, Math.min(MAX_SETS_PER_BLOCK - 1, Number(p.backoffCount ?? 3) || 3));
    for (let i = 0; i < count; i += 1) {
      sets.push(baseSet(nextSetId(), 'backoff', 'reps', {
        kind: 'percentOfSet', refSetId: topId, percent: Number(p.backoffPercent ?? 85),
      }, templateReps(p.backoffReps ?? p.reps ?? 5), {
        restSec: p.backoffRestSec ?? 150,
        tempo: p.backoffTempo ?? null,
        effort: clone(p.backoffEffort ?? null),
        progressionRole: 'support',
        note: p.backoffNote ?? null,
      }));
    }
    return sets;
  }
  if (templateId === 'drop-chain' || templateId === 'drop') {
    const setId = nextSetId();
    const parentKg = roundLoad(p.loadKg ?? 100);
    const loads = Array.isArray(p.segmentLoads) && p.segmentLoads.length
      ? p.segmentLoads.map(roundLoad)
      : [parentKg, roundLoad(p.dropPercent1Kg ?? parentKg * 0.8), roundLoad(p.dropPercent2Kg ?? parentKg * 0.6)];
    const reps = templateReps(p.segmentReps ?? p.reps ?? 5);
    const segments = loads.slice(0, MAX_SEGMENTS_PER_SET).map((kg, index) => ({
      segmentId: nextSegmentId(), order: index, kind: 'drop',
      load: { kind: 'absolute', kg },
      reps: templateReps(p.segmentRepsArbitrary?.[index] ?? reps),
      restBeforeSec: index === 0 ? 0 : (p.dropRestSec ?? 10),
      note: null,
    }));
    return [baseSet(setId, 'drop', 'reps', loadAbs(parentKg), templateReps(p.reps ?? 5), {
      restSec: rest ?? 120, effort: clone(p.effort ?? null), progressionRole: 'support', segments,
      note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : null,
    })];
  }
  if (templateId === 'rest-pause') {
    const setId = nextSetId();
    const segments = [
      { segmentId: nextSegmentId(), order: 0, kind: 'miniSet', load: null, reps: templateReps(p.activationReps ?? p.reps ?? 8), restBeforeSec: 0, note: null },
      { segmentId: nextSegmentId(), order: 1, kind: 'miniSet', load: null, reps: templateReps(p.miniReps ?? { kind: 'fixed', reps: 4 }), restBeforeSec: p.restPauseSec ?? 15, note: null },
      { segmentId: nextSegmentId(), order: 2, kind: 'miniSet', load: null, reps: templateReps(p.finalReps ?? { kind: 'amrap', min: 2, cap: 6 }), restBeforeSec: p.restPauseSec ?? 15, note: null },
    ];
    return [baseSet(setId, 'restPause', 'reps', loadAbs(p.loadKg ?? 12), templateReps(p.activationReps ?? p.reps ?? 8), {
      restSec: rest ?? 90, tempo: p.tempo ?? null, effort: clone(p.effort ?? null), progressionRole: 'support', segments,
      note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : (p.defaultNote ?? 'Paused mini-sets; counts as one set-equivalent.'),
    })];
  }
  if (templateId === 'myo-reps' || templateId === 'myoRep') {
    const setId = nextSetId();
    const segments = [
      { segmentId: nextSegmentId(), order: 0, kind: 'miniSet', load: null, reps: templateReps(p.activationReps ?? p.reps ?? 8), restBeforeSec: 0, note: null },
      { segmentId: nextSegmentId(), order: 1, kind: 'miniSet', load: null, reps: templateReps(p.miniReps ?? { kind: 'amrap', min: 2, cap: 6 }), restBeforeSec: p.myoRestSec ?? 15, note: null },
    ];
    return [baseSet(setId, 'myoRep', 'reps', loadAbs(p.loadKg ?? 20), templateReps(p.activationReps ?? p.reps ?? 8), {
      restSec: rest ?? 120, effort: clone(p.effort ?? null), progressionRole: 'support', segments,
      note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : 'Activation plus mini-sets; counts as one set-equivalent.',
    })];
  }
  if (templateId === 'cluster') {
    const setId = nextSetId();
    const count = Math.max(1, Math.min(MAX_SEGMENTS_PER_SET, Number(p.clusterCount ?? 3) || 3));
    const segments = Array.from({ length: count }, (_, index) => ({
      segmentId: nextSegmentId(), order: index, kind: 'clusterPiece', load: null,
      reps: templateReps(p.segmentReps ?? 3), restBeforeSec: index === 0 ? 0 : (p.clusterRestSec ?? 15), note: null,
    }));
    return [baseSet(setId, 'cluster', 'reps', loadAbs(p.loadKg ?? 100), templateReps(p.segmentReps ?? 3), {
      restSec: rest ?? 150, effort: clone(p.effort ?? null), progressionRole: 'support', segments,
      note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : 'Clustered pieces; counts as one set-equivalent.',
    })];
  }
  if (templateId === 'amrap') {
    return [baseSet(nextSetId(), 'amrap', 'reps', loadAbs(p.loadKg ?? 80), { kind: 'amrap', min: Number(p.min ?? 5), cap: Number(p.cap ?? 10) }, {
      restSec: rest ?? 150, tempo: p.tempo ?? null, effort: clone(p.effort ?? null), progressionRole: 'anchor',
      note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : null,
    })];
  }
  if (templateId === 'failure') {
    return [baseSet(nextSetId(), 'failure', 'reps', loadAbs(p.loadKg ?? 100), templateReps(p.reps ?? 5), {
      restSec: rest ?? 180, tempo: p.tempo ?? null, effort: clone(p.effort ?? null), progressionRole: 'anchor',
      note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : null,
    })];
  }
  if (templateId === 'warmup-straight' || templateId === 'warmup') {
    const warmups = Array.from({ length: Math.max(1, Math.min(MAX_SETS_PER_BLOCK, Number(p.warmupCount ?? 2) || 2)) }, (_, index) => baseSet(
      nextSetId(), 'warmup', 'reps', loadAbs(p.warmupLoadKg ?? 40 + index * 15), templateReps(p.warmupReps ?? 10), {
        restSec: p.warmupRestSec ?? 60, progressionRole: 'notEligible', note: null,
      },
    ));
    const work = templateId === 'warmup'
      ? [baseSet(nextSetId(), 'working', 'reps', loadAbs(p.loadKg ?? 105), templateReps(p.reps ?? 5), {
        restSec: rest ?? 150, tempo: p.tempo ?? null, effort: clone(effort), progressionRole: 'anchor', note: note,
      })]
      : Array.from({ length: Number(p.setCount ?? 3) }, () => baseSet(
        nextSetId(), 'working', 'reps', loadAbs(p.loadKg ?? 105), templateReps(p.reps ?? 5), {
          restSec: rest ?? 150, tempo: p.tempo ?? null, effort: clone(effort), progressionRole: 'anchor', note: note,
        },
      ));
    return [...warmups, ...work];
  }
  if (templateId === 'timed-hold' || templateId === 'timed') {
    return [baseSet(nextSetId(), 'working', 'time', { kind: 'bodyweight' }, null, {
      durationSec: Number(p.durationSec ?? 45), restSec: rest ?? 60, progressionRole: 'anchor',
      note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : 'Timed hold; duration is the measured target.',
    })];
  }
  if (templateId === 'loaded-carry' || templateId === 'distance') {
    return [baseSet(nextSetId(), 'working', 'distance', loadAbs(p.loadKg ?? 20), null, {
      distanceM: Number(p.distanceM ?? 40), restSec: rest ?? 90, tempo: p.tempo ?? null,
      progressionRole: 'anchor', note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : 'Loaded carry; distance is the measured target.',
    })];
  }
  if (templateId === 'bodyweight-pullup' || templateId === 'bodyweight') {
    return working(p.setCount ?? 3, {
      count: p.setCount ?? 3, reps: templateReps(p.reps ?? { kind: 'range', min: 6, max: 10 }, 8),
      restSec: rest ?? 120, note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : 'Bodyweight only; no external tonnage or e1RM.',
    }).map((set) => ({ ...set, load: { kind: 'bodyweight' } }));
  }
  if (templateId === 'assisted-pullup' || templateId === 'assisted') {
    const load = p.band
      ? { kind: 'assisted', band: String(p.band) }
      : { kind: 'assisted', assistKg: roundLoad(p.assistKg ?? 20) };
    return working(p.setCount ?? 3, { count: p.setCount ?? 3, reps: templateReps(p.reps ?? 8), restSec: rest ?? 120, note: p.note != null ? sanitizeText(p.note, MAX_SET_NOTE) || null : 'Assistance reduces as an equipment step; no external tonnage.' })
      .map((set) => ({ ...set, load: clone(load) }));
  }
  if (templateId === 'unilateral') {
    return working(p.setCount ?? 3, {
      count: p.setCount ?? 3, reps: templateReps(p.reps ?? { kind: 'range', min: 8, max: 10 }, 8),
      loadKg: p.loadKg ?? 20, restSec: rest ?? 90, tempo: p.tempo ?? '3-1-1',
      note: p.note ?? 'Each side independently; both sides must complete.',
    });
  }
  return working(1, { count: 1 });
}

const TEMPLATE_ALIASES = new Set(['working', 'working-set', 'top', 'drop', 'timed', 'distance', 'bodyweight', 'assisted', 'myoRep']);

/** Create a canonical repeated/standalone block from a template. */
export function createTemplateBlock(options = {}) {
  const requestedTemplate = String(options.templateId || 'straight');
  const templateId = TEMPLATE_IDS.includes(requestedTemplate) || TEMPLATE_ALIASES.has(requestedTemplate)
    ? requestedTemplate
    : 'straight';
  const used = options.usedIds instanceof Set ? options.usedIds : new Set(options.usedIds || []);
  const idOptions = { idFactory: options.idFactory, timestamp: options.timestamp ?? 0, suffix: options.suffix };
  const blockId = options.blockId || allocateId('pxb', used, idOptions);
  const meta = {
    exerciseId: String(options.exerciseId || 'barbell_bench_press'),
    exerciseName: sanitizeText(options.exerciseName || 'Barbell Bench Press', 80) || 'Barbell Bench Press',
  };
  const sets = buildTemplateSets(templateId, meta, options.parameters || {}, { used, options: idOptions });
  sets.forEach((set, index) => { set.order = index; });
  const block = {
    blockId,
    exerciseId: meta.exerciseId,
    exerciseName: meta.exerciseName,
    sets,
    copiedFrom: options.copiedFrom ?? null,
  };
  if (options.notes != null) block.notes = sanitizeText(options.notes, MAX_NOTE) || null;
  if (options.alternatives) block.alternatives = Array.isArray(options.alternatives) ? options.alternatives.slice(0, 6).map((name) => sanitizeText(name, 80)).filter(Boolean) : undefined;
  if (options.progression) block.progression = options.progression;
  if (options.groupId) block.groupId = String(options.groupId).slice(0, 40);
  if (options.groupKind) block.groupKind = options.groupKind;
  const probe = { ...emptyPlan(), days: { ...emptyPlan().days, mon: [block] } };
  const validation = validateProgramPrescriptionPlan(probe);
  if (!validation.ok) {
    return {
      ok: false, block: null, blockId, sets: [],
      errors: mapValidationIssues(validation.errors, probe),
    };
  }
  return { ok: true, block, blockId, sets: block.sets, errors: [] };
}

const SET_PATCH_KEYS = new Set([
  'class', 'shape', 'load', 'reps', 'durationSec', 'distanceM', 'restSec', 'tempo', 'effort',
  'progressionRole', 'progressionEligible', 'structureOptions', 'progression', 'note',
]);

function sanitizeSetPatch(patch) {
  const out = {};
  for (const key of Object.keys(isRecord(patch) ? patch : {})) {
    if (!SET_PATCH_KEYS.has(key)) continue;
    const value = patch[key];
    if (key === 'note') out.note = value == null ? null : sanitizeText(value, MAX_SET_NOTE) || null;
    else if (key === 'effort') out[key] = canonicalEffortOrRaw(value);
    else if (key === 'load') {
      const normalized = normalizeLoadTarget(value);
      out[key] = normalized || clone(value);
    } else if (key === 'reps' || key === 'structureOptions' || key === 'progression') out[key] = clone(value);
    else out[key] = value;
  }
  return out;
}

function validateOperationPlan(plan, original, op, context = {}) {
  const validation = validateSetPlanDraft(plan);
  if (!validation.ok) {
    return { ok: false, plan: original, issues: validation.issues, issueCount: validation.issueCount, operation: op.type || null, context };
  }
  return { ok: true, plan, issues: [], issueCount: 0, operation: op.type || null, context };
}

function remapLoadRef(target, setMap, segmentMap) {
  if (!isRecord(target) || (target.kind !== 'percentOfSet' && target.kind !== 'relativeToSet')) return;
  if (segmentMap?.has(target.refSetId)) target.refSetId = segmentMap.get(target.refSetId);
  else if (setMap.has(target.refSetId)) target.refSetId = setMap.get(target.refSetId);
}

function blockDuplicate(block, meta, used, options) {
  const idOptions = { idFactory: options.idFactory, timestamp: options.timestamp ?? 0 };
  const blockId = allocateId('pxb', used, idOptions);
  const setMap = new Map();
  const segmentMap = new Map();
  const sourceSets = Array.isArray(block.sets) ? block.sets : [];
  for (const set of sourceSets) {
    const oldSetId = set.setId;
    const nextSetId = allocateId('pxs', used, idOptions);
    setMap.set(oldSetId, nextSetId);
    for (const segment of set.segments || []) {
      if (segment?.segmentId) segmentMap.set(segment.segmentId, allocateId('pxg', used, idOptions));
    }
  }
  const sets = sourceSets.map((set) => {
    const copy = clone(set);
    copy.setId = setMap.get(set.setId);
    remapLoadRef(copy.load, setMap, segmentMap);
    if (Array.isArray(copy.segments)) {
      copy.segments = copy.segments.map((segment) => {
        const nextSegment = { ...segment, segmentId: segmentMap.get(segment.segmentId) || allocateId('pxg', used, idOptions) };
        remapLoadRef(nextSegment.load, setMap, segmentMap);
        return nextSegment;
      });
    }
    return copy;
  });
  sets.forEach((set, index) => { set.order = index; });
  return {
    ...clone(block),
    blockId,
    exerciseId: meta.exerciseId ?? block.exerciseId,
    exerciseName: meta.exerciseName ?? block.exerciseName,
    sets,
    copiedFrom: { kind: 'copy', sourceId: block.blockId },
  };
}

/**
 * Apply one immutable authoring operation.
 * @param {any} plan
 * @param {{ type: string, [key: string]: any }} operation
 * @param {{ idFactory?: Function, timestamp?: number }} [options]
 */
export function applySetPlanOperation(plan, operation, options = {}) {
  const original = plan;
  const op = isRecord(operation) ? operation : {};
  const next = clone(plan);
  if (!isRecord(next) || next.version !== 2 || !isRecord(next.days)) {
    return { ok: false, plan: original, issues: [setIssue('invalid-plan', 'Plan must be a canonical version 2 prescription plan.', { path: 'plan' })], issueCount: 1, operation: op.type || null };
  }
  const used = collectUsedIds(original);
  const idOptions = { idFactory: options.idFactory, timestamp: options.timestamp ?? 0 };
  const day = op.dayKey || op.day || 'mon';
  const type = String(op.type || '');

  if (type === 'add-block') {
    if (!DAY_KEYS.includes(day)) return { ok: false, plan: original, issues: [setIssue('invalid-day', `Unknown day ${String(day)}.`)], issueCount: 1, operation: type };
    const built = createTemplateBlock({
      templateId: op.templateId || 'straight',
      exerciseId: op.exerciseId,
      exerciseName: op.exerciseName,
      parameters: op.parameters || {},
      blockId: op.blockId,
      notes: op.notes,
      alternatives: op.alternatives,
      progression: op.progression,
      usedIds: used,
      ...idOptions,
    });
    if (!built.ok) return { ok: false, plan: original, issues: built.errors, issueCount: built.errors.length, operation: type };
    if (!Array.isArray(next.days[day])) next.days[day] = [];
    const index = Number.isInteger(op.index) ? Math.max(0, Math.min(next.days[day].length, op.index)) : next.days[day].length;
    next.days[day].splice(index, 0, built.block);
    const result = validateOperationPlan(next, original, op, { blockId: built.blockId });
    return result.ok ? { ...result, blockId: built.blockId } : result;
  }

  if (type === 'remove-block' || type === 'move-block' || type === 'duplicate-block' || type === 'update-block' || type === 'replace-block-template' || type === 'add-set' || type === 'duplicate-set' || type === 'remove-set' || type === 'move-set' || type === 'update-set' || type === 'add-segment' || type === 'update-segment' || type === 'remove-segment' || type === 'move-segment') {
    const found = findBlock(next, day, op.blockId);
    if (found.error) return { ok: false, plan: original, issues: [found.error], issueCount: 1, operation: type };
    const block = found.block;

    if (type === 'remove-block') {
      next.days[day].splice(found.index, 1);
      return validateOperationPlan(next, original, op, { blockId: op.blockId });
    }
    if (type === 'move-block') {
      const delta = op.direction === 'up' ? -1 : op.direction === 'down' ? 1 : Number(op.index) - found.index;
      const target = Math.max(0, Math.min(next.days[day].length - 1, found.index + (Number.isFinite(delta) ? delta : 0)));
      if (target !== found.index) {
        const [moved] = next.days[day].splice(found.index, 1);
        next.days[day].splice(target, 0, moved);
      }
      return validateOperationPlan(next, original, op, { blockId: op.blockId });
    }
    if (type === 'duplicate-block') {
      const copy = blockDuplicate(block, { exerciseId: op.exerciseId, exerciseName: op.exerciseName }, used, idOptions);
      next.days[day].splice(found.index + 1, 0, copy);
      const result = validateOperationPlan(next, original, op, { blockId: copy.blockId });
      return result.ok ? { ...result, blockId: copy.blockId, copiedFrom: block.blockId } : result;
    }
    if (type === 'update-block') {
      const patch = isRecord(op.patch) ? op.patch : {};
      if (patch.exerciseName != null) {
        const name = sanitizeText(patch.exerciseName, 80);
        if (!name) return { ok: false, plan: original, issues: [setIssue('invalid-exercise-name', 'Exercise name is required.', { blockId: block.blockId })], issueCount: 1, operation: type };
        block.exerciseName = name;
      }
      if (patch.exerciseId != null) block.exerciseId = String(patch.exerciseId).trim();
      if (patch.notes !== undefined) block.notes = patch.notes == null ? null : sanitizeText(patch.notes, MAX_NOTE) || null;
      if (patch.restSec !== undefined) block.restSec = patch.restSec == null ? null : Number(patch.restSec);
      if (patch.tempo !== undefined) block.tempo = patch.tempo == null ? null : String(patch.tempo);
      if (patch.progression !== undefined) block.progression = clone(patch.progression);
      if (patch.deloadRule !== undefined) block.deloadRule = clone(patch.deloadRule);
      if (patch.effortTarget !== undefined) block.effortTarget = patch.effortTarget == null ? null : canonicalEffortOrRaw(patch.effortTarget);
      if (patch.groupId !== undefined) block.groupId = patch.groupId == null ? null : String(patch.groupId);
      if (patch.groupKind !== undefined) block.groupKind = patch.groupKind == null ? null : String(patch.groupKind);
      if (patch.trainingMaxId !== undefined) block.trainingMaxId = patch.trainingMaxId == null ? null : String(patch.trainingMaxId).trim();
      if (patch.alternatives !== undefined) {
        if (patch.alternatives == null) block.alternatives = null;
        else {
          const list = Array.isArray(patch.alternatives) ? patch.alternatives : String(patch.alternatives).split(/[,;\n]+/);
          const clean = [];
          for (const item of list) {
            const name = sanitizeText(item, 80);
            if (name && !clean.includes(name)) clean.push(name);
            if (clean.length >= 6) break;
          }
          block.alternatives = clean.length ? clean : null;
        }
      }
      return validateOperationPlan(next, original, op, { blockId: block.blockId });
    }
    if (type === 'replace-block-template') {
      const built = createTemplateBlock({
        templateId: op.templateId || 'straight',
        exerciseId: op.exerciseId ?? block.exerciseId,
        exerciseName: op.exerciseName ?? block.exerciseName,
        parameters: op.parameters || {},
        blockId: block.blockId,
        usedIds: used,
        ...idOptions,
      });
      if (!built.ok) return { ok: false, plan: original, issues: built.errors, issueCount: built.errors.length, operation: type };
      const preserved = { ...block, exerciseId: built.block.exerciseId, exerciseName: built.block.exerciseName, sets: built.block.sets };
      next.days[day][found.index] = preserved;
      return validateOperationPlan(next, original, op, { blockId: block.blockId });
    }
    if (type === 'add-set') {
      const built = createTemplateBlock({
        templateId: op.templateId || 'working',
        exerciseId: block.exerciseId,
        exerciseName: block.exerciseName,
        parameters: op.parameters || {},
        usedIds: used,
        ...idOptions,
      });
      if (!built.ok) return { ok: false, plan: original, issues: built.errors, issueCount: built.errors.length, operation: type };
      if (!Array.isArray(block.sets)) block.sets = [];
      if (block.sets.length >= MAX_SETS_PER_BLOCK) {
        return { ok: false, plan: original, issues: [setIssue('too-many-sets', `A block supports at most ${MAX_SETS_PER_BLOCK} sets.`, { blockId: block.blockId })], issueCount: 1, operation: type };
      }
      let insertIndex = block.sets.length;
      if (op.afterSetId != null) {
        const after = findSet(block, op.afterSetId);
        if (after.error) return { ok: false, plan: original, issues: [after.error], issueCount: 1, operation: type };
        insertIndex = after.index + 1;
      }
      const newSets = built.block.sets;
      block.sets.splice(insertIndex, 0, ...newSets);
      reindexSets(block);
      const result = validateOperationPlan(next, original, op, { blockId: block.blockId });
      return result.ok ? { ...result, addedSetIds: newSets.map((set) => set.setId) } : result;
    }
    if (type === 'duplicate-set') {
      const foundSet = findSet(block, op.setId);
      if (foundSet.error) return { ok: false, plan: original, issues: [foundSet.error], issueCount: 1, operation: type };
      if (block.sets.length >= MAX_SETS_PER_BLOCK) {
        return { ok: false, plan: original, issues: [setIssue('too-many-sets', `A block supports at most ${MAX_SETS_PER_BLOCK} sets.`, { blockId: block.blockId })], issueCount: 1, operation: type };
      }
      const copy = clone(foundSet.set);
      const setMap = new Map([[foundSet.set.setId, allocateId('pxs', used, idOptions)]]);
      copy.setId = setMap.get(foundSet.set.setId);
      const segmentMap = new Map();
      if (Array.isArray(copy.segments)) {
        for (const segment of copy.segments) {
          if (segment?.segmentId) segmentMap.set(segment.segmentId, allocateId('pxg', used, idOptions));
        }
        copy.segments = copy.segments.map((segment) => ({
          ...segment,
          segmentId: segmentMap.get(segment.segmentId) || allocateId('pxg', used, idOptions),
        }));
      }
      remapLoadRef(copy.load, setMap, segmentMap);
      for (const segment of copy.segments || []) remapLoadRef(segment.load, setMap, segmentMap);
      delete copy.noteOverride;
      block.sets.splice(foundSet.index + 1, 0, copy);
      reindexSets(block);
      const result = validateOperationPlan(next, original, op, { blockId: block.blockId, setId: copy.setId });
      return result.ok ? { ...result, setId: copy.setId, set: copy } : result;
    }
    if (type === 'remove-set') {
      const foundSet = findSet(block, op.setId);
      if (foundSet.error) return { ok: false, plan: original, issues: [foundSet.error], issueCount: 1, operation: type };
      block.sets.splice(foundSet.index, 1);
      reindexSets(block);
      if (block.sets.length === 0) {
        return {
          ok: true, plan: next, operation: type, blockId: block.blockId, setId: op.setId,
          issues: [setIssue('empty-set-plan', 'Add at least one set before saving this set plan.', { path: `days.${day}.${block.blockId}.sets`, day, blockId: block.blockId })],
          issueCount: 1, draftInvalid: true,
        };
      }
      return validateOperationPlan(next, original, op, { blockId: block.blockId, setId: op.setId });
    }
    if (type === 'move-set') {
      const foundSet = findSet(block, op.setId);
      if (foundSet.error) return { ok: false, plan: original, issues: [foundSet.error], issueCount: 1, operation: type };
      let target;
      if (Number.isInteger(op.toIndex)) target = Math.max(0, Math.min(block.sets.length - 1, op.toIndex));
      else if (op.direction === 'up') target = Math.max(0, foundSet.index - 1);
      else if (op.direction === 'down') target = Math.min(block.sets.length - 1, foundSet.index + 1);
      else target = foundSet.index;
      if (target !== foundSet.index) {
        const [moved] = block.sets.splice(foundSet.index, 1);
        block.sets.splice(target, 0, moved);
      }
      reindexSets(block);
      return validateOperationPlan(next, original, op, { blockId: block.blockId, setId: op.setId, index: target });
    }
    if (type === 'update-set') {
      const foundSet = findSet(block, op.setId);
      if (foundSet.error) return { ok: false, plan: original, issues: [foundSet.error], issueCount: 1, operation: type };
      const set = foundSet.set;
      const oldClass = String(set.class);
      const oldShape = String(set.shape);
      const patch = sanitizeSetPatch(op.patch);
      if (patch.shape && patch.shape !== set.shape) {
        const shape = String(patch.shape);
        if (shape === 'reps') {
          set.durationSec = null; set.distanceM = null;
          if (!('reps' in patch)) set.reps = set.reps ?? { kind: 'fixed', reps: 5 };
        } else if (shape === 'time') {
          set.reps = null; set.distanceM = null;
          if (!('durationSec' in patch)) set.durationSec = 30;
        } else if (shape === 'distance') {
          set.reps = null; set.durationSec = null;
          if (!('distanceM' in patch)) set.distanceM = 20;
        }
      }
      for (const [key, value] of Object.entries(patch)) set[key] = value;
      const nextClass = String(set.class);
      const wasStructured = STRUCTURE_CLASSES.includes(oldClass);
      const isStructured = STRUCTURE_CLASSES.includes(nextClass);
      if (wasStructured && !isStructured) {
        set.segments = null;
        set.structureOptions = null;
      } else if (isStructured) {
        if (!Array.isArray(set.segments) || !set.segments.length) {
          const shape = String(set.shape || 'reps');
          const expectedKind = nextClass === 'drop' ? 'drop' : nextClass === 'cluster' ? 'clusterPiece' : 'miniSet';
          set.segments = [{
            segmentId: allocateId('pxg', used, idOptions),
            order: 0,
            kind: expectedKind,
            load: null,
            reps: shape === 'reps' ? clone(set.reps ?? { kind: 'fixed', reps: 5 }) : null,
            durationSec: shape === 'time' ? Number(set.durationSec ?? 30) : null,
            distanceM: shape === 'distance' ? Number(set.distanceM ?? 20) : null,
            restBeforeSec: 15,
            note: null,
          }];
        } else {
          const expectedKind = nextClass === 'drop' ? 'drop' : nextClass === 'cluster' ? 'clusterPiece' : 'miniSet';
          const shapeChanged = !!patch.shape && patch.shape !== oldShape;
          for (const segment of set.segments) {
            segment.kind = expectedKind;
            if (shapeChanged) {
              if (set.shape === 'reps') {
                segment.durationSec = null; segment.distanceM = null;
                segment.reps = segment.reps || clone(set.reps || { kind: 'fixed', reps: 5 });
              } else if (set.shape === 'time') {
                segment.reps = null; segment.distanceM = null;
                segment.durationSec = Number(set.durationSec ?? 30);
              } else {
                segment.reps = null; segment.durationSec = null;
                segment.distanceM = Number(set.distanceM ?? 20);
              }
            }
          }
        }
      }
      if (set.restSec != null && (Number(set.restSec) < 0 || Number(set.restSec) > MAX_REST_SEC)) {
        return { ok: false, plan: original, issues: [setIssue('invalid-rest', `Rest must be between 0 and ${MAX_REST_SEC} seconds.`, { blockId: block.blockId, setId: set.setId, field: 'restSec' })], issueCount: 1, operation: type };
      }
      if (set.tempo != null && !MAX_TEMPO.test(String(set.tempo))) {
        return { ok: false, plan: original, issues: [setIssue('invalid-tempo', 'Tempo must look like 2-1-2 (digits 0–9 per phase).', { blockId: block.blockId, setId: set.setId, field: 'tempo' })], issueCount: 1, operation: type };
      }
      return validateOperationPlan(next, original, op, { blockId: block.blockId, setId: set.setId });
    }
    if (type === 'add-segment' || type === 'update-segment' || type === 'remove-segment' || type === 'move-segment') {
      const foundSet = findSet(block, op.setId);
      if (foundSet.error) return { ok: false, plan: original, issues: [foundSet.error], issueCount: 1, operation: type };
      const set = foundSet.set;
      if (!STRUCTURE_CLASSES.includes(String(set.class))) {
        return { ok: false, plan: original, issues: [setIssue('not-structured', 'Only drop, rest-pause, myo-rep and cluster parent sets have segments.', { blockId: block.blockId, setId: set.setId })], issueCount: 1, operation: type };
      }
      if (!Array.isArray(set.segments)) set.segments = [];
      const expectedKind = set.class === 'drop' ? 'drop' : set.class === 'cluster' ? 'clusterPiece' : 'miniSet';
      if (type === 'add-segment') {
        if (set.segments.length >= MAX_SEGMENTS_PER_SET) {
          return { ok: false, plan: original, issues: [setIssue('too-many-segments', `A structured set supports at most ${MAX_SEGMENTS_PER_SET} segments.`, { blockId: block.blockId, setId: set.setId })], issueCount: 1, operation: type };
        }
        const segment = {
          segmentId: allocateId('pxg', used, idOptions),
          order: set.segments.length,
          kind: op.segment?.kind || expectedKind,
          load: clone(op.segment?.load ?? null),
          reps: set.shape === 'reps' ? clone(op.segment?.reps ?? { kind: 'fixed', reps: Math.max(1, Number(set.reps?.reps ?? set.reps?.min ?? 5) || 5) }) : null,
          durationSec: set.shape === 'time' ? Number(op.segment?.durationSec ?? set.durationSec ?? 30) : null,
          distanceM: set.shape === 'distance' ? Number(op.segment?.distanceM ?? set.distanceM ?? 20) : null,
          restBeforeSec: op.segment?.restBeforeSec == null ? 15 : Number(op.segment.restBeforeSec),
          note: op.segment?.note == null ? null : sanitizeText(op.segment.note, MAX_SET_NOTE) || null,
        };
        let insertIndex = set.segments.length;
        if (op.afterSegmentId != null) {
          const after = findSegment(set, op.afterSegmentId);
          if (after.error) return { ok: false, plan: original, issues: [after.error], issueCount: 1, operation: type };
          insertIndex = after.index + 1;
        }
        set.segments.splice(insertIndex, 0, segment);
        reindexSegments(set);
        const result = validateOperationPlan(next, original, op, { blockId: block.blockId, setId: set.setId, segmentId: segment.segmentId });
        return result.ok ? { ...result, segmentId: segment.segmentId, segment } : result;
      }
      const foundSegment = findSegment(set, op.segmentId);
      if (foundSegment.error) return { ok: false, plan: original, issues: [foundSegment.error], issueCount: 1, operation: type };
      if (type === 'update-segment') {
        const patch = isRecord(op.patch) ? op.patch : {};
        for (const key of ['kind', 'load', 'reps', 'durationSec', 'distanceM', 'restBeforeSec', 'note']) {
          if (!(key in patch)) continue;
          if (key === 'note') foundSegment.segment.note = patch.note == null ? null : sanitizeText(patch.note, MAX_SET_NOTE) || null;
          else if (key === 'load') {
            if (patch.load == null) foundSegment.segment.load = null;
            else {
              const normalized = normalizeLoadTarget(patch.load);
              foundSegment.segment.load = normalized || clone(patch.load);
            }
          } else foundSegment.segment[key] = key === 'reps' ? clone(patch[key]) : patch[key];
        }
        return validateOperationPlan(next, original, op, { blockId: block.blockId, setId: set.setId, segmentId: op.segmentId });
      }
      if (type === 'remove-segment') {
        set.segments.splice(foundSegment.index, 1);
        reindexSegments(set);
        if (set.segments.length === 0) {
          return {
            ok: true, plan: next, operation: type, blockId: block.blockId, setId: set.setId, segmentId: op.segmentId,
            issues: [setIssue('missing-segments', 'A structured set needs at least one segment before saving.', { blockId: block.blockId, setId: set.setId })],
            issueCount: 1, draftInvalid: true,
          };
        }
        return validateOperationPlan(next, original, op, { blockId: block.blockId, setId: set.setId, segmentId: op.segmentId });
      }
      if (type === 'move-segment') {
        let target;
        if (Number.isInteger(op.toIndex)) target = Math.max(0, Math.min(set.segments.length - 1, op.toIndex));
        else if (op.direction === 'up') target = Math.max(0, foundSegment.index - 1);
        else if (op.direction === 'down') target = Math.min(set.segments.length - 1, foundSegment.index + 1);
        else target = foundSegment.index;
        if (target !== foundSegment.index) {
          const [moved] = set.segments.splice(foundSegment.index, 1);
          set.segments.splice(target, 0, moved);
        }
        reindexSegments(set);
        return validateOperationPlan(next, original, op, { blockId: block.blockId, setId: set.setId, segmentId: op.segmentId });
      }
    }
  }
  return {
    ok: false, plan: original, operation: type || null,
    issues: [setIssue('unsupported-operation', `Unsupported set-plan operation: ${type || '(missing)'}.`, { path: 'operation' })],
    issueCount: 1,
  };
}

/** Stable copy helper for UI cancel/revert and tests. */
export function cloneSetPlan(plan) {
  return clone(plan);
}
