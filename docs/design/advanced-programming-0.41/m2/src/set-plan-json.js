// @ts-check
// =============================================================================
// M2 STRUCTURED PLAN JSON (v3) + LEGACY v1/v2 READ COMPATIBILITY
// (docs/design/advanced-programming-0.41/m2/src/set-plan-json.js)
//
// Portable plan files only: canonical structured set plans, bounded metadata
// and no personal training-max values/setup stamps/history. Legacy openHybrid
// plan JSON v1/v2 straight-set plans remain readable through the read-only M1
// legacy adapter. All normalizations/drops are reported; nothing is persisted.
// =============================================================================
import {
  DAY_KEYS, normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan, sanitizeText,
} from '../../m1/src/prescription/model.js';
import { normalizeLegacyProgram } from '../../m1/src/prescription/legacy.js';

export const PLAN_JSON_FORMAT = 'openhybrid-plan';
export const PLAN_JSON_VERSION = 3;

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));

const LEGACY_PLAN_KEYS = new Set([
  'name', 'totalWeeks', 'tagline', 'description', 'category', 'difficulty',
  'equipment', 'goals', 'days', 'prescriptions', 'weekOverrides', 'weeklyVolModifiers',
  'progressionStyle', 'progressionModel', 'dossier', 'notes',
]);
const V3_PAYLOAD_KEYS = new Set(['name', 'totalWeeks', 'tagline', 'description', 'prescriptionPlan']);
const ENVELOPE_KEYS = new Set(['format', 'version', 'exportedAt', 'plan']);
const PLAN_KEYS = new Set(['version', 'days', 'progression', 'deloadRule', 'effortTarget', 'defaultRestSec', 'tempo']);
const BLOCK_KEYS = new Set([
  'blockId', 'exerciseId', 'exerciseName', 'sets', 'groupId', 'groupKind', 'notes', 'alternatives',
  'progression', 'deloadRule', 'effortTarget', 'restSec', 'tempo', 'trainingMaxId', 'copiedFrom',
]);
const SET_KEYS = new Set([
  'setId', 'order', 'class', 'shape', 'load', 'reps', 'durationSec', 'distanceM', 'restSec', 'tempo',
  'effort', 'progressionEligible', 'progressionRole', 'segments', 'structureOptions', 'progression', 'note',
]);
const SEGMENT_KEYS = new Set(['segmentId', 'order', 'kind', 'load', 'reps', 'durationSec', 'distanceM', 'restBeforeSec', 'note']);
const LOAD_KEYS = new Set(['kind', 'kg', 'percent', 'refSetId', 'offsetKg', 'offsetPercent', 'assistKg', 'band', 'resistanceKg', 'trainingMaxId', 'fallback']);
const REP_KEYS = new Set(['kind', 'reps', 'min', 'max', 'cap', 'text']);
const EFFORT_KEYS = new Set(['rirMin', 'rirMax', 'rpeMin', 'rpeMax', 'targetRirMin', 'targetRirMax', 'targetRpeMin', 'targetRpeMax', 'min', 'max']);
const STRUCTURE_OPTION_KEYS = new Set(['dropMode', 'restPauseSeconds', 'myoMiniSetTarget', 'clusterRestSec', 'clusterRepsPerSegment']);

function createReport() {
  const adjustments = [];
  let total = 0;
  const add = (path, original, used, reason) => {
    total += 1;
    if (adjustments.length < 200) {
      adjustments.push({
        path,
        original: original === undefined ? '(missing)' : (typeof original === 'object' ? JSON.stringify(original).slice(0, 160) : original),
        used: used === undefined ? null : (typeof used === 'object' ? JSON.stringify(used).slice(0, 160) : used),
        reason,
      });
    }
  };
  const finish = () => ({ adjustments, adjustmentCount: total, adjustmentsTruncated: total > adjustments.length });
  return { add, finish };
}

function noteUnknownKeys(report, basePath, record, allowed, reason = 'unsupported field ignored') {
  if (!isRecord(record)) return;
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) report.add(`${basePath}.${key}`, record[key], null, reason);
  }
}

function scanPlanUnknownFields(plan, report, reportPath = 'plan.prescriptionPlan') {
  if (!isRecord(plan)) return;
  noteUnknownKeys(report, reportPath, plan, PLAN_KEYS);
  if (!isRecord(plan.days)) return;
  for (const day of Object.keys(plan.days)) {
    if (!DAY_KEYS.includes(day)) continue;
    const blocks = plan.days[day];
    if (!Array.isArray(blocks)) continue;
    blocks.forEach((block, blockIndex) => {
      if (!isRecord(block)) return;
      const blockPath = `${reportPath}.days.${day}[${blockIndex}]`;
      noteUnknownKeys(report, blockPath, block, BLOCK_KEYS);
      if (isRecord(block.load)) noteUnknownKeys(report, `${blockPath}.load`, block.load, LOAD_KEYS);
      if (isRecord(block.effortTarget)) noteUnknownKeys(report, `${blockPath}.effortTarget`, block.effortTarget, EFFORT_KEYS);
      if (!Array.isArray(block.sets)) return;
      block.sets.forEach((set, setIndex) => {
        if (!isRecord(set)) return;
        const setPath = `${blockPath}.sets[${setIndex}]`;
        noteUnknownKeys(report, setPath, set, SET_KEYS);
        if (isRecord(set.load)) noteUnknownKeys(report, `${setPath}.load`, set.load, LOAD_KEYS);
        if (isRecord(set.reps)) noteUnknownKeys(report, `${setPath}.reps`, set.reps, REP_KEYS);
        if (isRecord(set.effort)) noteUnknownKeys(report, `${setPath}.effort`, set.effort, EFFORT_KEYS);
        if (isRecord(set.structureOptions)) noteUnknownKeys(report, `${setPath}.structureOptions`, set.structureOptions, STRUCTURE_OPTION_KEYS);
        if (!Array.isArray(set.segments)) return;
        set.segments.forEach((segment, segIndex) => {
          if (!isRecord(segment)) return;
          const segPath = `${setPath}.segments[${segIndex}]`;
          noteUnknownKeys(report, segPath, segment, SEGMENT_KEYS);
          if (isRecord(segment.load)) noteUnknownKeys(report, `${segPath}.load`, segment.load, LOAD_KEYS);
          if (isRecord(segment.reps)) noteUnknownKeys(report, `${segPath}.reps`, segment.reps, REP_KEYS);
        });
      });
    });
  }
}

function stripPersonalFields(value, path, report, removed = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => stripPersonalFields(item, `${path}[${index}]`, report, removed));
    return value;
  }
  if (!isRecord(value)) return value;
  for (const key of Object.keys(value)) {
    if (key === 'trainingMaxId') {
      if (value[key] != null) {
        report.add(`${path}.${key}`, value[key], null, 'personal training-max reference omitted from portable plan');
        removed.push({ path: `${path}.${key}`, value: value[key] });
      }
      delete value[key];
    } else if (value[key] && typeof value[key] === 'object') {
      stripPersonalFields(value[key], `${path}.${key}`, report, removed);
    }
  }
  return value;
}

/** List portable percentage targets that will require an athlete-owned TM. */
export function deriveTrainingMaxRequirements(plan) {
  const requirements = [];
  if (!isRecord(plan?.days)) return requirements;
  for (const day of DAY_KEYS) {
    const blocks = plan.days[day];
    if (!Array.isArray(blocks)) continue;
    for (const block of blocks) {
      if (!isRecord(block) || !Array.isArray(block.sets)) continue;
      for (const set of block.sets) {
        if (!isRecord(set)) continue;
        const record = (load, suffix, index) => {
          if (!isRecord(load)) return;
          if (load.kind === 'trainingMaxPercent' || load.kind === 'oneRmPercent') {
            requirements.push({
              path: `days.${day}.${block.blockId}.${set.setId}${suffix}`,
              blockId: block.blockId,
              setId: set.setId,
              ...(index != null ? { segmentIndex: index } : {}),
              kind: load.kind,
              percent: load.percent,
              explicitTrainingMaxId: load.trainingMaxId ?? null,
            });
          }
        };
        record(set.load, '', undefined);
        if (Array.isArray(set.segments)) {
          set.segments.forEach((segment, index) => record(segment?.load, `.segments[${index}]`, index));
        }
      }
    }
  }
  return requirements;
}

function normalizeMetadata(source, report, legacy = false) {
  const metadata = {};
  const rawName = source?.name;
  if (typeof rawName !== 'string') return { ok: false, error: { code: 'missing-name', message: 'A plan needs a non-empty name.' }, metadata: null };
  const name = sanitizeText(rawName, 80);
  if (!name) return { ok: false, error: { code: 'missing-name', message: 'A plan needs a non-empty name.' }, metadata: null };
  if (rawName !== name) report.add('plan.name', rawName, name, 'name sanitized/trimmed to 80 characters');
  metadata.name = name;
  let totalWeeks = Math.round(Number(source?.totalWeeks ?? 1));
  if (!Number.isFinite(totalWeeks)) totalWeeks = 1;
  const boundedWeeks = Math.max(1, Math.min(104, totalWeeks));
  if (boundedWeeks !== Number(source?.totalWeeks)) {
    report.add('plan.totalWeeks', source?.totalWeeks, boundedWeeks, 'totalWeeks bounded to 1–104');
  }
  metadata.totalWeeks = boundedWeeks;
  for (const [key, max] of /** @type {Array<[string, number]>} */ ([['tagline', 120], ['description', 500]])) {
    if (source?.[key] == null) continue;
    const clean = sanitizeText(source[key], max);
    if (clean !== source[key]) report.add(`plan.${key}`, source[key], clean, `${key} sanitized to ${max} characters`);
    if (clean) metadata[key] = clean;
  }
  return { ok: true, metadata };
}

function mapM1Adjustment(item, report, basePath = 'plan.prescriptionPlan') {
  if (!isRecord(item)) return;
  const kind = String(item.kind || 'adjustment');
  let path = basePath;
  if (item.day) path += `.days.${item.day}`;
  if (Number.isInteger(item.blockIndex)) path += `[${item.blockIndex}]`;
  if (item.blockId) path += `.${item.blockId}`;
  if (item.setId) path += `.${item.setId}`;
  if (item.field) path += `.${item.field}`;
  if (item.entity) path += `.${item.entity}`;
  const original = item.from ?? item.original ?? item.reason ?? item.used ?? null;
  const used = item.to ?? item.used ?? null;
  report.add(path, original, used, `${kind}${item.reason && item.reason !== original ? `: ${item.reason}` : ''}`);
}

function makeProgram(plan, metadata, options = {}) {
  return {
    id: options.programId || 'prog_plan_import',
    name: metadata.name,
    totalWeeks: metadata.totalWeeks,
    ...(metadata.tagline ? { tagline: metadata.tagline } : {}),
    ...(metadata.description ? { description: metadata.description } : {}),
    prescriptionPlan: plan,
  };
}

/**
 * Export a portable v3 plan JSON (structured canonical plan, no personal TM).
 * @param {any} program
 * @param {{ exportedAt?: string, idFactory?: Function }} [options]
 */
export function buildPlanJsonV3(program, options = {}) {
  if (!isRecord(program)) {
    return { ok: false, file: null, json: null, errors: [{ code: 'invalid-program', message: 'Program object required.' }], report: createReport().finish(), requiresTrainingMax: [] };
  }
  const report = createReport();
  let plan;
  let source = 'canonical';
  if (isRecord(program.prescriptionPlan) && program.prescriptionPlan.version === 2) {
    const validation = validateProgramPrescriptionPlan(program.prescriptionPlan);
    if (!validation.ok) {
      return { ok: false, file: null, json: null, errors: validation.errors, report: report.finish(), requiresTrainingMax: [] };
    }
    plan = clone(program.prescriptionPlan);
  } else {
    const adapted = normalizeLegacyProgram(clone(program), { weekKey: '1', idFactory: options.idFactory });
    if (!adapted.ok) {
      return { ok: false, file: null, json: null, errors: adapted.errors || [{ code: 'legacy-adaptation-failed', message: 'Legacy program could not be adapted.' }], report: report.finish(), requiresTrainingMax: [] };
    }
    plan = adapted.plan;
    source = 'legacy-adapter';
    for (const adjustment of adapted.adjustments || []) mapM1Adjustment(adjustment, report, 'plan.prescriptionPlan.legacyAdapter');
  }
  if (source === 'canonical') {
    const normalized = normalizeProgramPrescriptionPlan(plan, { idFactory: options.idFactory });
    if (!normalized.ok) {
      return { ok: false, file: null, json: null, errors: normalized.errors || [{ code: 'invalid-plan', message: 'Canonical plan could not be normalized.' }], report: report.finish(), requiresTrainingMax: [] };
    }
    plan = normalized.plan;
  }
  stripPersonalFields(plan, 'plan.prescriptionPlan', report);
  const metaResult = normalizeMetadata(program, report);
  if (!metaResult.ok) {
    return { ok: false, file: null, json: null, errors: [metaResult.error], report: report.finish(), requiresTrainingMax: [] };
  }
  const requiresTrainingMax = deriveTrainingMaxRequirements(plan);
  const payload = { ...metaResult.metadata, prescriptionPlan: plan };
  const file = {
    format: PLAN_JSON_FORMAT,
    version: PLAN_JSON_VERSION,
    ...(options.exportedAt ? { exportedAt: String(options.exportedAt).slice(0, 40) } : {}),
    plan: payload,
  };
  const json = `${JSON.stringify(file, null, 2)}\n`;
  return {
    ok: true,
    file,
    json,
    source,
    plan,
    metadata: metaResult.metadata,
    program: makeProgram(plan, metaResult.metadata, options),
    errors: [],
    report: report.finish(),
    requiresTrainingMax,
  };
}

const LEGACY_DAY_KEYS = new Set(['title', 'badge', 'color', 'desc', 'runs', 'lifts', 'activity', 'progressionStyle']);

function scanLegacyUnknownFields(source, report) {
  if (!isRecord(source?.days)) return;
  for (const day of Object.keys(source.days)) {
    if (!DAY_KEYS.includes(day)) continue;
    const entry = source.days[day];
    if (isRecord(entry)) noteUnknownKeys(report, `plan.days.${day}`, entry, LEGACY_DAY_KEYS, 'unsupported legacy day field ignored');
  }
}

function parseLegacyPlan(parsed, report, version, options) {
  const envelope = isRecord(parsed.plan) ? true : false;
  if (envelope) noteUnknownKeys(report, 'file', parsed, ENVELOPE_KEYS);
  const source = envelope ? parsed.plan : parsed;
  if (!isRecord(source)) return { ok: false, errors: [{ code: 'invalid-plan', message: 'Legacy plan payload must be an object.' }] };
  noteUnknownKeys(report, 'plan', source, LEGACY_PLAN_KEYS);
  scanLegacyUnknownFields(source, report);
  const metaResult = normalizeMetadata(source, report, true);
  if (!metaResult.ok) return { ok: false, errors: [metaResult.error] };
  if (!isRecord(source.days)) return { ok: false, errors: [{ code: 'invalid-plan', message: 'Legacy plan has no day map.' }] };
  const adapted = normalizeLegacyProgram(clone(source), { weekKey: '1', idFactory: options.idFactory });
  if (!adapted.ok) {
    return { ok: false, errors: adapted.errors?.length ? adapted.errors : [{ code: 'legacy-adaptation-failed', message: 'Legacy plan could not be normalized.' }] };
  }
  for (const adjustment of adapted.adjustments || []) mapM1Adjustment(adjustment, report, 'plan.prescriptionPlan.legacyAdapter');
  const plan = adapted.plan;
  stripPersonalFields(plan, 'plan.prescriptionPlan', report);
  const hasBlocks = DAY_KEYS.some((day) => Array.isArray(plan.days?.[day]) && plan.days[day].length > 0);
  if (!hasBlocks) return { ok: false, errors: [{ code: 'empty-plan', message: 'Legacy plan has no valid training blocks.' }] };
  const strict = validateProgramPrescriptionPlan(plan);
  if (!strict.ok) return { ok: false, errors: strict.errors };
  const requiresTrainingMax = deriveTrainingMaxRequirements(plan);
  const warnings = [
    ...(version !== 3 ? [`legacy-v${version}-plan-adapted-to-straight-sets`] : []),
    ...(requiresTrainingMax.length ? [`training-max-required:${requiresTrainingMax.length}`] : []),
  ];
  return {
    ok: true,
    version,
    migratedFromLegacy: true,
    plan,
    metadata: metaResult.metadata,
    program: makeProgram(plan, metaResult.metadata, options),
    report: report.finish(),
    requiresTrainingMax,
    warnings,
    errors: [],
  };
}

/**
 * Validate/sanitize plan JSON (v3 structured or legacy v1/v2 straight sets).
 * @param {string|object} input
 * @param {{ idFactory?: Function, programId?: string }} [options]
 */
export function parsePlanJson(input, options = {}) {
  const report = createReport();
  let parsed = input;
  if (typeof input === 'string') {
    try { parsed = JSON.parse(input); }
    catch { return { ok: false, errors: [{ code: 'invalid-json', message: 'That file is not valid JSON.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] }; }
  }
  if (!isRecord(parsed)) return { ok: false, errors: [{ code: 'invalid-plan', message: 'Plan JSON must be an object.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  if (parsed.format != null && parsed.format !== PLAN_JSON_FORMAT) {
    return { ok: false, errors: [{ code: 'wrong-format', message: 'That JSON is not an openHybrid plan.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  const version = parsed.version == null ? 1 : Number(parsed.version);
  if (!Number.isInteger(version) || version < 1) {
    return { ok: false, errors: [{ code: 'unsupported-version', message: 'That plan file uses an unsupported version.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  if (version > PLAN_JSON_VERSION) {
    return { ok: false, errors: [{ code: 'newer-version', message: 'This plan was exported by a newer version of openHybrid. Update the app, then import it.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  if (![1, 2, 3].includes(version)) {
    return { ok: false, errors: [{ code: 'unsupported-version', message: 'That plan file uses an unsupported version.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  if (version < 3) return parseLegacyPlan(parsed, report, version, options);

  noteUnknownKeys(report, 'file', parsed, ENVELOPE_KEYS);
  if (!isRecord(parsed.plan)) {
    return { ok: false, errors: [{ code: 'invalid-plan', message: 'Plan v3 needs a plan payload.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  noteUnknownKeys(report, 'plan', parsed.plan, V3_PAYLOAD_KEYS);
  const metaResult = normalizeMetadata(parsed.plan, report);
  if (!metaResult.ok) return { ok: false, errors: [metaResult.error], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  if (!isRecord(parsed.plan.prescriptionPlan)) {
    return { ok: false, errors: [{ code: 'missing-prescription-plan', message: 'Plan v3 needs a canonical prescriptionPlan.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  const rawPlan = clone(parsed.plan.prescriptionPlan);
  stripPersonalFields(rawPlan, 'plan.prescriptionPlan', report);
  scanPlanUnknownFields(rawPlan, report);
  const normalized = normalizeProgramPrescriptionPlan(rawPlan, { idFactory: options.idFactory });
  for (const adjustment of normalized.adjustments || []) mapM1Adjustment(adjustment, report, 'plan.prescriptionPlan');
  if (!normalized.ok) {
    return { ok: false, errors: normalized.errors || [{ code: 'invalid-plan', message: 'Canonical plan could not be normalized.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  stripPersonalFields(normalized.plan, 'plan.prescriptionPlan', report);
  const strict = validateProgramPrescriptionPlan(normalized.plan);
  if (!strict.ok) {
    return { ok: false, errors: strict.errors, report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  const hasBlocks = DAY_KEYS.some((day) => Array.isArray(normalized.plan.days?.[day]) && normalized.plan.days[day].length > 0);
  if (!hasBlocks) {
    return { ok: false, errors: [{ code: 'empty-plan', message: 'Structured plan has no training blocks.' }], report: report.finish(), requiresTrainingMax: [], warnings: [] };
  }
  const requiresTrainingMax = deriveTrainingMaxRequirements(normalized.plan);
  const warnings = requiresTrainingMax.length ? [`training-max-required:${requiresTrainingMax.length}`] : [];
  return {
    ok: true,
    version: 3,
    migratedFromLegacy: false,
    plan: normalized.plan,
    metadata: metaResult.metadata,
    program: makeProgram(normalized.plan, metaResult.metadata, options),
    report: report.finish(),
    requiresTrainingMax,
    warnings,
    errors: [],
  };
}

/** Human-readable preview lines for import confirmation (nothing saved). */
export function planJsonPreviewLines(result) {
  if (!result?.ok) {
    return [
      'Plan JSON could not be validated.',
      ...((result?.errors || []).slice(0, 8).map((error) => `• ${error.message || error.code || 'invalid plan'}`)),
      'Nothing was saved.',
    ];
  }
  const lines = [];
  const { metadata, report, requiresTrainingMax, plan } = result;
  const blocks = DAY_KEYS.flatMap((day) => (Array.isArray(plan.days?.[day]) ? plan.days[day] : []));
  const setCount = blocks.reduce((total, block) => total + (Array.isArray(block.sets) ? block.sets.length : 0), 0);
  lines.push(`${metadata.name} · ${metadata.totalWeeks || 1} week${metadata.totalWeeks === 1 ? '' : 's'} · ${blocks.length} block${blocks.length === 1 ? '' : 's'} · ${setCount} set${setCount === 1 ? '' : 's'}`);
  if (result.migratedFromLegacy) lines.push('Legacy straight-set plan converted to canonical v2 structure (read-only preview).');
  if (report.adjustmentCount > 0) {
    lines.push(`${report.adjustmentCount} normalization adjustment${report.adjustmentCount === 1 ? '' : 's'} will be applied:`);
    for (const item of report.adjustments.slice(0, 12)) lines.push(`• ${item.path}: ${item.original} → ${item.used} — ${item.reason}`);
    if (report.adjustmentCount > 12) lines.push(`…and ${report.adjustmentCount - 12} more.`);
  } else {
    lines.push('No normalization changes are needed.');
  }
  if (requiresTrainingMax.length) {
    lines.push(`${requiresTrainingMax.length} percentage target${requiresTrainingMax.length === 1 ? '' : 's'} will require your own training max after import; personal TM values never travel in plan files.`);
  }
  lines.push('Nothing is saved until you confirm Import as draft.');
  return lines;
}
